import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { BRAND_SESSION_COOKIE, isTrustedSameOrigin, verifyBrandSession } from '@/app/lib/brand-session';
import { cleanText, getBrandAccount, getBrandCampaignDetail } from '@/app/lib/brand-workspace';
import { dispatchPendingCampaignInvitations } from '@/app/lib/campaign-invitations';
import {
  CAMPAIGN_FLAT_FEE_EUR,
  calculateMinimumBudgetForCreatorPayoutCents,
  formatEuroFromCents,
  isFreeDirectFixedCampaign,
  STANDARD_BRAND_FEE_BPS,
} from '@/app/lib/platform-pricing';
import { reserveCampaignBudget, splitBudgetCapCents } from '@/app/lib/payments-ledger';
import { recordBudgetReservedFunnelStage } from '@/app/lib/funnel-tracking';
import { resolveCampaignOwnerBrandId } from '@/app/lib/brand-superadmin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/**
 * Reserviert das Kampagnen-Budget atomar aus dem Brand-Wallet (campaign_reservations),
 * aktiviert einen Entwurf ('draft' -> 'active') und versendet erst danach vorgemerkte Creator-Einladungen.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  if (!isTrustedSameOrigin(request)) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const sessionBrandId = verifyBrandSession(request.cookies.get(BRAND_SESSION_COOKIE)?.value);
  if (!sessionBrandId) {
    return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ success: false, error: 'Datenbank nicht verfügbar.' }, { status: 503 });
  }

  let body: Record<string, unknown> = {};
  try {
    const raw = await request.text();
    if (raw.trim()) body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: 'Ungültige Anfrage.' }, { status: 400 });
  }

  const sql = getDatabase();
  const actingBrand = await getBrandAccount(sql, sessionBrandId);
  if (!actingBrand) {
    return NextResponse.json({ success: false, error: 'Konto nicht gefunden.' }, { status: 401 });
  }
  if (!actingBrand.emailVerifiedAt) {
    return NextResponse.json(
      {
        success: false,
        code: 'email_not_verified',
        error: 'Bitte bestätige zuerst deine geschäftliche E-Mail-Adresse, bevor du Budget reservierst.',
      },
      { status: 403 },
    );
  }

  const publicId = cleanText(params.id, 30);
  const access = await resolveCampaignOwnerBrandId(sql, sessionBrandId, publicId);
  if (!access) {
    return NextResponse.json({ success: false, error: 'Kampagne nicht gefunden.' }, { status: 404 });
  }
  const brandId = access.ownerBrandId;

  let camp: any;
  try {
    const [row] = (await sql.query(
      `SELECT id, public_id, status, compensation_model, total_budget_eur,
              budget_per_video_eur, platform_fee_bps, affiliate_enabled, requires_high_risk_billing
       FROM brand_campaigns
       WHERE brand_id = $1 AND public_id = $2
       LIMIT 1`,
      [brandId, publicId],
    )) as unknown as Array<any>;
    camp = row;
  } catch (err: any) {
    if (err?.code !== '42703') throw err;
    const [row] = (await sql.query(
      `SELECT id, public_id, status, compensation_model, total_budget_eur, budget_per_video_eur
       FROM brand_campaigns
       WHERE brand_id = $1 AND public_id = $2
       LIMIT 1`,
      [brandId, publicId],
    )) as unknown as Array<any>;
    camp = row;
  }

  if (!camp) {
    return NextResponse.json({ success: false, error: 'Kampagne nicht gefunden.' }, { status: 404 });
  }

  const isFreeFixed = isFreeDirectFixedCampaign({
    compensationModel: String(camp.compensation_model || ''),
    affiliateEnabled: Boolean(camp.affiliate_enabled),
    requiresHighRiskBilling: Boolean(camp.requires_high_risk_billing),
  });
  const feeBps = isFreeFixed
    ? 0
    : camp.platform_fee_bps != null
      ? Number(camp.platform_fee_bps)
      : STANDARD_BRAND_FEE_BPS;
  const flatFeeCents = feeBps === 0 ? 0 : undefined;
  const isFlatDefaultModel = camp.compensation_model === 'affiliate' || camp.compensation_model === 'barter';
  const rawRequestedBudgetEur =
    body.budgetCapEur != null && Number.isFinite(Number(body.budgetCapEur)) && Number(body.budgetCapEur) > 0
      ? Math.round(Number(body.budgetCapEur))
      : camp.total_budget_eur != null && Number(camp.total_budget_eur) > 0
        ? Math.round(Number(camp.total_budget_eur))
        : 0;
  const requestedBudgetEur =
    rawRequestedBudgetEur > 0 ? rawRequestedBudgetEur : isFlatDefaultModel ? CAMPAIGN_FLAT_FEE_EUR : 0;

  if (requestedBudgetEur <= 0) {
    return NextResponse.json(
      {
        success: false,
        error: feeBps === 0
          ? 'Bitte hinterlege zuerst eine Budget-Obergrenze in Euro.'
          : `Bitte hinterlege zuerst eine Budget-Obergrenze (mindestens ${CAMPAIGN_FLAT_FEE_EUR} € netto).`,
      },
      { status: 400 },
    );
  }

  const budgetCapCents = requestedBudgetEur * 100;

  // Bei Fixpreis- und Hybrid-Kampagnen Unterdeckung blockieren (Creator-Pool muss mind. 1 Video decken)
  if (
    (camp.compensation_model === 'fixed' || camp.compensation_model === 'hybrid')
    && camp.budget_per_video_eur
    && Number(camp.budget_per_video_eur) > 0
  ) {
    const videoCents = Math.round(Number(camp.budget_per_video_eur) * 100);
    const { creatorPoolCapCents } = splitBudgetCapCents(budgetCapCents, feeBps, flatFeeCents);
    if (creatorPoolCapCents < videoCents) {
      const minCents = calculateMinimumBudgetForCreatorPayoutCents(videoCents, feeBps, flatFeeCents);
      return NextResponse.json(
        {
          success: false,
          code: 'budget_underfunded',
          error: feeBps === 0
            ? `Budget reicht nicht für 1 Video à ${Number(camp.budget_per_video_eur)} €. Mindestbudget: ${formatEuroFromCents(minCents)}.`
            : `Budget reicht nicht für 1 Video à ${Number(camp.budget_per_video_eur)} € zzgl. 149 € Netzwerk-Fee. Mindestbudget: ${formatEuroFromCents(minCents)}.`,
        },
        { status: 400 },
      );
    }
  }

  if (feeBps > 0 && requestedBudgetEur < CAMPAIGN_FLAT_FEE_EUR) {
    return NextResponse.json(
      {
        success: false,
        code: 'budget_below_flat_fee',
        error: `Die einmalige Netzwerk-Fee pro Kampagne beträgt ${CAMPAIGN_FLAT_FEE_EUR} € netto (inkl. bis zu 1.000 € Volumen). Bitte hinterlege mindestens ${CAMPAIGN_FLAT_FEE_EUR} €.`,
      },
      { status: 400 },
    );
  }

  try {
    const reservation = await reserveCampaignBudget(sql, {
      brandId,
      campaignId: String(camp.id),
      budgetCapCents,
      platformFeeBps: feeBps,
      flatFeeCents,
    });

    await recordBudgetReservedFunnelStage(sql, {
      brandId,
      campaignId: String(camp.id),
      campaignPublicId: publicId,
      budgetCapCents: reservation.budgetCapCents,
      platformFeeBps: reservation.platformFeeBps,
    });

    const shouldActivate = String(camp.status) === 'draft';
    if (shouldActivate || Number(camp.total_budget_eur || 0) !== requestedBudgetEur) {
      await sql.query(
        `UPDATE brand_campaigns
         SET status = CASE WHEN status = 'draft' THEN 'active' ELSE status END,
             total_budget_eur = $2,
             updated_at = now()
         WHERE id = $1`,
        [camp.id, requestedBudgetEur],
      );
    }

    const inviteDispatch = await dispatchPendingCampaignInvitations(sql, String(camp.id));
    const detail = await getBrandCampaignDetail(sql, brandId, publicId);

    return NextResponse.json({
      success: true,
      reservation,
      activated: shouldActivate,
      invitationsDispatched: inviteDispatch.claimedCount,
      invitedNotificationsSent: inviteDispatch.notifiedCount,
      ...(detail || {}),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Budget-Reservierung fehlgeschlagen.';
    const isInsufficient = /Nicht genügend verfügbares Guthaben/i.test(message);
    return NextResponse.json(
      {
        success: false,
        code: isInsufficient ? 'insufficient_wallet_balance' : 'reservation_failed',
        error: message,
      },
      { status: isInsufficient ? 402 : 400 },
    );
  }
}
