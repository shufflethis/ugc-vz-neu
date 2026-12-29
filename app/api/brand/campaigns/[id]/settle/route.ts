import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { BRAND_SESSION_COOKIE, isTrustedSameOrigin, verifyBrandSession } from '@/app/lib/brand-session';
import { cleanText, getBrandCampaignDetail } from '@/app/lib/brand-workspace';
import {
  buildCreatorPayoutApprovedNotification,
  sendCampaignNotificationEmail,
} from '@/app/lib/campaign-notification-email';
import {
  closeCampaignReservation,
  settleCountedSubmission,
} from '@/app/lib/payments-ledger';
import { resolveCampaignOwnerBrandId } from '@/app/lib/brand-superadmin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/**
 * Rechnet freigegebene View-Submissions (TKP / Hybrid) idempotent am Stichtag gegen die
 * aktive campaign_reservations ab (settleCountedSubmission) und schliesst optional
 * die Reservierung inkl. cent-genauer Rueckbuchung des Restguthabens ins Marken-Wallet.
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
  const publicId = cleanText(params.id, 30);
  const access = await resolveCampaignOwnerBrandId(sql, sessionBrandId, publicId);
  if (!access) {
    return NextResponse.json({ success: false, error: 'Kampagne nicht gefunden.' }, { status: 404 });
  }
  const brandId = access.ownerBrandId;
  const targetSubmissionId = cleanText(body.submissionId, 60) || null;
  const closeReservation = Boolean(body.closeReservation);
  const reviewNote = cleanText(body.reviewNote, 400);

  let camp: any;
  try {
    const [row] = (await sql.query(
      `SELECT id, public_id, title, brand_display_name, status, compensation_model,
              tkp_eur_cents, max_payout_per_creator_cents
       FROM brand_campaigns
       WHERE brand_id = $1 AND public_id = $2
       LIMIT 1`,
      [brandId, publicId],
    )) as unknown as Array<any>;
    camp = row;
  } catch (err: any) {
    if (err?.code !== '42703') throw err;
    const [row] = (await sql.query(
      `SELECT id, public_id, title, brand_display_name, status, compensation_model, tkp_eur_cents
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

  const tkpCents = camp.tkp_eur_cents == null ? 0 : Number(camp.tkp_eur_cents);
  const isViewSettlementModel = camp.compensation_model === 'tkp' || camp.compensation_model === 'hybrid';
  if (!isViewSettlementModel || tkpCents <= 0) {
    if (closeReservation) {
      const closed = await closeCampaignReservation(sql, String(camp.id));
      await sql.query(
        `UPDATE brand_campaigns SET status = 'completed', updated_at = now() WHERE id = $1`,
        [camp.id],
      );
      const detail = await getBrandCampaignDetail(sql, brandId, publicId);
      return NextResponse.json({
        success: true,
        settledCount: 0,
        alreadySettledCount: 0,
        totalGrantedCreatorCents: 0,
        totalGrantedFeeCents: 0,
        results: [],
        closedReservation: closed,
        ...(detail || {}),
      });
    }
    return NextResponse.json(
      { success: false, error: 'Diese Kampagne hat keinen positiven View-Satz für eine TKP-Abrechnung.' },
      { status: 400 },
    );
  }

  const subParams: unknown[] = [camp.id];
  const subFilter = targetSubmissionId ? 'AND s.id = $2' : '';
  if (targetSubmissionId) subParams.push(targetSubmissionId);

  const submissions = (await sql.query(
    `SELECT s.id, s.creator_id, s.views, s.review_note,
            COALESCE(NULLIF(p.display_name, ''), 'Creator') AS creator_name,
            pc.email AS creator_email
     FROM brand_campaign_submissions s
     JOIN creator_profiles p ON p.id = s.creator_id
     LEFT JOIN creator_private_contacts pc ON pc.creator_id = p.id
     WHERE s.campaign_id = $1
       AND s.status = 'approved'
       ${subFilter}
     ORDER BY s.created_at ASC`,
    subParams,
  )) as unknown as Array<any>;

  if (targetSubmissionId && submissions.length === 0) {
    return NextResponse.json(
      { success: false, error: 'Freigegebene Einreichung nicht gefunden.' },
      { status: 404 },
    );
  }

  const maxCreatorCapCents =
    camp.max_payout_per_creator_cents != null && Number(camp.max_payout_per_creator_cents) > 0
      ? Number(camp.max_payout_per_creator_cents)
      : null;

  const results: Array<{
    submissionId: string;
    settledNow: boolean;
    countedThousands: number;
    grantedCreatorCents: number;
    grantedFeeCents: number;
    remainingReservedCents: number;
  }> = [];

  try {
    for (const sub of submissions) {
      const res = await settleCountedSubmission(sql, {
        campaignId: String(camp.id),
        submissionId: String(sub.id),
        creatorId: String(sub.creator_id),
        viewsAtCutoff: Number(sub.views || 0),
        ratePer1000Cents: tkpCents,
        maxPayoutPerCreatorCents: maxCreatorCapCents,
        reviewNote: reviewNote || String(sub.review_note || ''),
        finalizeZeroViews: closeReservation || Boolean(targetSubmissionId),
      });
      results.push({ submissionId: String(sub.id), ...res });

      if (res.settledNow && res.grantedCreatorCents > 0 && sub.creator_email) {
        try {
          const mail = buildCreatorPayoutApprovedNotification({
            creatorName: String(sub.creator_name || 'Creator'),
            brandName: String(camp.brand_display_name || 'Brand'),
            campaignTitle: String(camp.title),
            creditedCents: res.grantedCreatorCents,
            reasonLabel: `${res.countedThousands.toLocaleString('de-DE')}.000 geprüfte Views abgerechnet`,
          });
          await sendCampaignNotificationEmail({
            to: String(sub.creator_email),
            ...mail,
            category: 'tkp_views_settled_payout',
            audience: 'creator',
          });
        } catch (mailErr) {
          console.error('TKP settlement payout email failed:', mailErr instanceof Error ? mailErr.message : 'unknown');
        }
      }
    }

    let closedReservation: { closedNow: boolean; brandId: string; returnedCents: number } | null = null;
    if (closeReservation) {
      closedReservation = await closeCampaignReservation(sql, String(camp.id));
      await sql.query(
        `UPDATE brand_campaigns SET status = 'completed', updated_at = now() WHERE id = $1`,
        [camp.id],
      );
    }

    const detail = await getBrandCampaignDetail(sql, brandId, publicId);
    const settledNowItems = results.filter((r) => r.settledNow);

    return NextResponse.json({
      success: true,
      settledCount: settledNowItems.length,
      alreadySettledCount: results.length - settledNowItems.length,
      totalGrantedCreatorCents: settledNowItems.reduce((sum, r) => sum + r.grantedCreatorCents, 0),
      totalGrantedFeeCents: settledNowItems.reduce((sum, r) => sum + r.grantedFeeCents, 0),
      results,
      closedReservation,
      ...(detail || {}),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Abrechnung fehlgeschlagen.';
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}
