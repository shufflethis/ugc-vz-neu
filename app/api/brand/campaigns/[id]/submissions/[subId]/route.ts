import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { BRAND_SESSION_COOKIE, isTrustedSameOrigin, verifyBrandSession } from '@/app/lib/brand-session';
import { cleanText, toPositiveIntOrNull, type SubmissionStatus } from '@/app/lib/brand-workspace';
import {
  calculateCountedTkpCents,
  isFreeDirectFixedCampaign,
  STANDARD_BRAND_FEE_BPS,
} from '@/app/lib/platform-pricing';
import { settleFixedVideoSubmission } from '@/app/lib/payments-ledger';
import {
  buildCreatorPayoutApprovedNotification,
  buildCreatorRevisionNotification,
  sendCampaignNotificationEmail,
} from '@/app/lib/campaign-notification-email';
import { sendPlausibleServerEvent } from '@/app/lib/plausible-server';
import { resolveCampaignOwnerBrandId } from '@/app/lib/brand-superadmin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_SUB_STATUSES = new Set<SubmissionStatus>(['submitted', 'revision_requested', 'approved', 'rejected']);

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string; subId: string } },
) {
  if (!isTrustedSameOrigin(request)) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  const sessionBrandId = verifyBrandSession(request.cookies.get(BRAND_SESSION_COOKIE)?.value);
  if (!sessionBrandId) return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  if (!isDatabaseConfigured()) return NextResponse.json({ success: false, error: 'Datenbank nicht verfügbar.' }, { status: 503 });

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Ungültige Anfrage.' }, { status: 400 });
  }

  const sql = getDatabase();
  const publicId = cleanText(params.id, 30);
  const access = await resolveCampaignOwnerBrandId(sql, sessionBrandId, publicId);
  if (!access) {
    return NextResponse.json({ success: false, error: 'Einreichung nicht gefunden.' }, { status: 404 });
  }
  const brandId = access.ownerBrandId;

  let existing: any;
  try {
    const [row] = (await sql.query(
      `SELECT s.id, s.campaign_id, s.application_id, s.creator_id, s.status,
              s.views, s.likes, s.comments, s.shares, s.spend_eur_cents,
              s.review_note, s.checklist_passed,
              c.title AS campaign_title, c.brand_display_name, c.compensation_model,
              c.tkp_eur_cents, c.budget_per_video_eur, c.total_budget_eur,
              c.platform_fee_bps, c.affiliate_enabled, c.requires_high_risk_billing,
              c.max_payout_per_creator_cents,
              r.campaign_id AS active_reservation_campaign_id,
              r.creator_pool_cap_cents,
              COALESCE(NULLIF(p.display_name, ''), 'Creator') AS creator_name,
              pc.email AS creator_email
       FROM brand_campaign_submissions s
       JOIN brand_campaigns c ON c.id = s.campaign_id
       LEFT JOIN campaign_reservations r ON r.campaign_id = c.id AND r.status = 'active'
       JOIN creator_profiles p ON p.id = s.creator_id
       LEFT JOIN creator_private_contacts pc ON pc.creator_id = p.id
       WHERE c.brand_id = $1 AND c.public_id = $2 AND s.id = $3
       LIMIT 1`,
      [brandId, publicId, cleanText(params.subId, 60)],
    )) as unknown as Array<any>;
    existing = row;
  } catch (err: any) {
    if (err?.code !== '42703' && err?.code !== '42P01') throw err;
    try {
      const [row] = (await sql.query(
        `SELECT s.id, s.campaign_id, s.application_id, s.creator_id, s.status,
                s.views, s.likes, s.comments, s.shares, s.spend_eur_cents,
                s.review_note, s.checklist_passed,
                c.title AS campaign_title, c.brand_display_name, c.compensation_model,
                c.tkp_eur_cents, c.budget_per_video_eur, c.total_budget_eur,
                c.max_payout_per_creator_cents,
                COALESCE(NULLIF(p.display_name, ''), 'Creator') AS creator_name,
                pc.email AS creator_email
         FROM brand_campaign_submissions s
         JOIN brand_campaigns c ON c.id = s.campaign_id
         JOIN creator_profiles p ON p.id = s.creator_id
         LEFT JOIN creator_private_contacts pc ON pc.creator_id = p.id
         WHERE c.brand_id = $1 AND c.public_id = $2 AND s.id = $3
         LIMIT 1`,
        [brandId, cleanText(params.id, 30), cleanText(params.subId, 60)],
      )) as unknown as Array<any>;
      existing = row;
    } catch (err2: any) {
      if (err2?.code !== '42703') throw err2;
      const [row] = (await sql.query(
        `SELECT s.id, s.campaign_id, s.application_id, s.creator_id, s.status,
                s.views, s.likes, s.comments, s.shares, s.spend_eur_cents,
                s.review_note, s.checklist_passed,
                c.title AS campaign_title, c.brand_display_name, c.compensation_model,
                c.tkp_eur_cents, c.budget_per_video_eur, c.total_budget_eur,
                COALESCE(NULLIF(p.display_name, ''), 'Creator') AS creator_name,
                pc.email AS creator_email
         FROM brand_campaign_submissions s
         JOIN brand_campaigns c ON c.id = s.campaign_id
         JOIN creator_profiles p ON p.id = s.creator_id
         LEFT JOIN creator_private_contacts pc ON pc.creator_id = p.id
         WHERE c.brand_id = $1 AND c.public_id = $2 AND s.id = $3
         LIMIT 1`,
        [brandId, cleanText(params.id, 30), cleanText(params.subId, 60)],
      )) as unknown as Array<any>;
      existing = row;
    }
  }

  if (!existing) {
    return NextResponse.json({ success: false, error: 'Einreichung nicht gefunden.' }, { status: 404 });
  }

  const nextStatus = body.status !== undefined && ALLOWED_SUB_STATUSES.has(cleanText(body.status, 30) as SubmissionStatus)
    ? (cleanText(body.status, 30) as SubmissionStatus)
    : (existing.status as SubmissionStatus);

  const views = body.views !== undefined ? (toPositiveIntOrNull(body.views, 500_000_000) ?? Number(existing.views)) : Number(existing.views);
  const likes = body.likes !== undefined ? (toPositiveIntOrNull(body.likes, 100_000_000) ?? Number(existing.likes)) : Number(existing.likes);
  const comments = body.comments !== undefined ? (toPositiveIntOrNull(body.comments, 10_000_000) ?? Number(existing.comments)) : Number(existing.comments);
  const shares = body.shares !== undefined ? (toPositiveIntOrNull(body.shares, 50_000_000) ?? Number(existing.shares)) : Number(existing.shares);
  const tkpCents = existing.tkp_eur_cents === null ? 0 : Number(existing.tkp_eur_cents);
  const autoTkpCents = tkpCents > 0 ? calculateCountedTkpCents(views, tkpCents) : 0;

  let spendEurCents = Number(existing.spend_eur_cents);
  let usedAutoTkp = false;
  if (body.autoCalculateTkp === true && tkpCents > 0) {
    spendEurCents = Math.min(100_000_000, autoTkpCents);
    usedAutoTkp = true;
  } else if (body.spendEur !== undefined) {
    spendEurCents = Math.max(0, Math.min(100_000_000, Math.round((Number(body.spendEur) || 0) * 100)));
  } else if (existing.compensation_model === 'tkp' && tkpCents > 0 && views !== Number(existing.views)) {
    spendEurCents = Math.min(100_000_000, autoTkpCents);
    usedAutoTkp = true;
  } else if (
    (existing.compensation_model === 'fixed' || existing.compensation_model === 'hybrid' || existing.compensation_model === 'retainer')
    && spendEurCents === 0
    && existing.budget_per_video_eur
  ) {
    spendEurCents = Number(existing.budget_per_video_eur) * 100;
  }

  if (usedAutoTkp && spendEurCents > 0) {
    const totalBudgetCap =
      existing.total_budget_eur !== null && existing.total_budget_eur !== undefined
        ? Math.round(Number(existing.total_budget_eur) * 100)
        : null;
    const reservationPoolCap =
      existing.creator_pool_cap_cents !== null && existing.creator_pool_cap_cents !== undefined
        ? Math.round(Number(existing.creator_pool_cap_cents))
        : null;
    const capCents =
      reservationPoolCap !== null && totalBudgetCap !== null
        ? Math.min(reservationPoolCap, totalBudgetCap)
        : reservationPoolCap ?? totalBudgetCap;
    if (capCents !== null) {
      const [other] = (await sql.query(
        `SELECT COALESCE(SUM(spend_eur_cents), 0)::bigint AS other_spend
         FROM brand_campaign_submissions
         WHERE campaign_id = $1 AND id <> $2 AND status <> 'rejected'`,
        [existing.campaign_id, existing.id],
      )) as unknown as Array<{ other_spend: string | number }>;
      spendEurCents = Math.min(spendEurCents, Math.max(0, capCents - Number(other?.other_spend || 0)));
    }
    if (existing.max_payout_per_creator_cents != null && Number(existing.max_payout_per_creator_cents) > 0) {
      const creatorCapCents = Math.round(Number(existing.max_payout_per_creator_cents));
      const [creatorOther] = (await sql.query(
        `SELECT COALESCE(SUM(spend_eur_cents), 0)::bigint AS other_spend
         FROM brand_campaign_submissions
         WHERE campaign_id = $1 AND creator_id = $2 AND id <> $3 AND status <> 'rejected'`,
        [existing.campaign_id, existing.creator_id, existing.id],
      )) as unknown as Array<{ other_spend: string | number }>;
      spendEurCents = Math.min(spendEurCents, Math.max(0, creatorCapCents - Number(creatorOther?.other_spend || 0)));
    }
  }

  const metricsChanged =
    views !== Number(existing.views)
    || likes !== Number(existing.likes)
    || comments !== Number(existing.comments)
    || shares !== Number(existing.shares);

  const reviewNote = body.reviewNote !== undefined ? cleanText(body.reviewNote, 400) : String(existing.review_note || '');
  const checklistPassed = body.checklistPassed !== undefined
    ? Boolean(body.checklistPassed)
    : nextStatus === 'approved'
      ? true
      : Boolean(existing.checklist_passed);

  // Pay-per-Video Escrow-Settlement bei Freigabe einer Fixpreis-/Hybrid-/Retainer-Einreichung.
  // Reine Festpreis-Direktvermittlungen ohne aktive Wallet-Reservierung werden direkt zwischen Marke & Creator (0 % Fee) abgerechnet.
  const isFreeDirectFixed = isFreeDirectFixedCampaign({
    compensationModel: String(existing.compensation_model || ''),
    affiliateEnabled: Boolean(existing.affiliate_enabled),
    requiresHighRiskBilling: Boolean(existing.requires_high_risk_billing),
  });
  const hasActiveReservation = Boolean(existing.active_reservation_campaign_id);
  let directSettlement = false;
  let settlement: { settledNow: boolean; grantedCreatorCents: number; grantedFeeCents: number; fundingSource: string } | null = null;
  let settlementWarning: string | null = null;
  if (
    nextStatus === 'approved'
    && (existing.compensation_model === 'fixed' || existing.compensation_model === 'hybrid' || existing.compensation_model === 'retainer')
    && spendEurCents > 0
  ) {
    if (isFreeDirectFixed && !hasActiveReservation) {
      directSettlement = true;
    } else {
      try {
        const res = await settleFixedVideoSubmission(sql, {
          brandId,
          campaignId: String(existing.campaign_id),
          submissionId: String(existing.id),
          creatorId: String(existing.creator_id),
          fixedAmountCents: spendEurCents,
          platformFeeBps: isFreeDirectFixed
            ? 0
            : existing.platform_fee_bps != null
              ? Number(existing.platform_fee_bps)
              : STANDARD_BRAND_FEE_BPS,
          reviewNote,
        });
        settlement = {
          settledNow: res.settledNow,
          grantedCreatorCents: res.grantedCreatorCents,
          grantedFeeCents: res.grantedFeeCents,
          fundingSource: res.fundingSource,
        };
      } catch (err: any) {
        const pgCode = err?.code;
        const msg = err instanceof Error ? err.message : 'Budget-Freigabe ausstehend.';
        // Nur wenn die Ledger-Tabellen (Mig 024/026) in einer Legacy-Umgebung noch nicht existieren, weich weiterlaufen
        if ((pgCode === '42P01' || pgCode === '42703') && body.releasePayout !== true) {
          settlementWarning = msg;
        } else {
          const isInsufficient = /Nicht genügend Guthaben|Wallet/i.test(msg);
          return NextResponse.json(
            {
              success: false,
              code: isInsufficient ? 'insufficient_wallet_balance' : 'settlement_failed',
              error: msg,
            },
            { status: isInsufficient ? 402 : 400 },
          );
        }
      }
    }
  }

  await sql.query(
    `UPDATE brand_campaign_submissions
     SET status = $2, views = $3, likes = $4, comments = $5, shares = $6,
         spend_eur_cents = $7, last_tracked_at = CASE WHEN $8 THEN now() ELSE last_tracked_at END,
         review_note = $9, checklist_passed = $10, updated_at = now()
     WHERE id = $1`,
    [existing.id, nextStatus, views, likes, comments, shares, spendEurCents, metricsChanged, reviewNote, checklistPassed],
  );

  if (metricsChanged) {
    await sql.query(
      `INSERT INTO brand_campaign_metric_snapshots (submission_id, views, likes, comments, shares)
       VALUES ($1, $2, $3, $4, $5)`,
      [existing.id, views, likes, comments, shares],
    );
  }

  if (nextStatus === 'approved') {
    await sql.query(
      `UPDATE brand_campaign_applications SET status = 'approved', updated_at = now() WHERE id = $1`,
      [existing.application_id],
    );
  }

  // CI-Status-E-Mails an den Creator (Freigabe mit Guthaben ODER Korrektur-Hinweis)
  if (existing.creator_email) {
    if (settlement?.settledNow && settlement.grantedCreatorCents > 0) {
      const mail = buildCreatorPayoutApprovedNotification({
        creatorName: String(existing.creator_name || 'Creator'),
        brandName: String(existing.brand_display_name || 'Brand'),
        campaignTitle: String(existing.campaign_title),
        creditedCents: settlement.grantedCreatorCents,
        reasonLabel:
          existing.compensation_model === 'retainer'
            ? 'Retainer-Meilenstein freigegeben · Guthaben gutgeschrieben'
            : 'Video freigegeben · Fixpreis gutgeschrieben',
      });
      await sendCampaignNotificationEmail({
        to: String(existing.creator_email),
        ...mail,
        category: 'fixed_video_approved_payout',
        audience: 'creator',
      });
    } else if (nextStatus === 'revision_requested' && existing.status !== 'revision_requested') {
      const mail = buildCreatorRevisionNotification({
        creatorName: String(existing.creator_name || 'Creator'),
        brandName: String(existing.brand_display_name || 'Brand'),
        campaignTitle: String(existing.campaign_title),
        reviewNote,
      });
      await sendCampaignNotificationEmail({
        to: String(existing.creator_email),
        ...mail,
        category: 'submission_revision_requested',
        audience: 'creator',
      });
    }
  }

  if (nextStatus === 'approved' && existing.status !== 'approved') {
    await sendPlausibleServerEvent({
      name: 'clip_approved',
      path: '/brand/kampagnen',
      props: {
        model: String(existing.compensation_model || 'fixed'),
        settled: Boolean(settlement?.settledNow),
      },
      userAgent: request.headers.get('user-agent'),
      clientIp: request.headers.get('x-forwarded-for'),
    });
  }

  return NextResponse.json({
    success: true,
    submission: { id: existing.id, status: nextStatus, views, likes, comments, shares, spendEurCents },
    directSettlement,
    settlement,
    settlementWarning,
  });
}
