import type { getDatabase } from '@/app/lib/database';
import {
  buildCreatorInvitedNotification,
  sendCampaignNotificationEmail,
} from '@/app/lib/campaign-notification-email';

type DatabaseClient = ReturnType<typeof getDatabase>;

export interface CampaignCompensationMeta {
  compensationModel: string;
  tkpEurCents?: number | null;
  budgetPerVideoEur?: number | null;
  retainerMonthlyEur?: number | null;
  affiliateEnabled?: boolean;
  affiliateType?: string | null;
  affiliateRateBps?: number | null;
  affiliateFixedCents?: number | null;
}

export function buildCampaignCompensationSummary(meta: CampaignCompensationMeta): string {
  const parts: string[] = [];
  if (meta.tkpEurCents && meta.tkpEurCents > 0) {
    parts.push(`${(meta.tkpEurCents / 100).toFixed(2).replace('.', ',')} € / 1.000 Views`);
  }
  if (meta.compensationModel === 'retainer' && meta.retainerMonthlyEur && meta.retainerMonthlyEur > 0) {
    parts.push(`${meta.retainerMonthlyEur.toLocaleString('de-DE')} € / Monat Retainer`);
  } else if (meta.budgetPerVideoEur && meta.budgetPerVideoEur > 0) {
    parts.push(`${meta.budgetPerVideoEur} € Fixpreis / Video`);
  }
  if (meta.affiliateEnabled || meta.compensationModel === 'affiliate') {
    parts.push(
      meta.affiliateType === 'fixed_per_sale'
        ? `${((meta.affiliateFixedCents ?? 1500) / 100).toFixed(2).replace('.', ',')} € / Sale Affiliate`
        : `${((meta.affiliateRateBps ?? 1000) / 100).toFixed(0)} % Affiliate-Kickback`,
    );
  }
  return parts.join(' + ') || 'Vergütung laut Briefing';
}

/**
 * Aktiviert vorgemerkte Creator-Einladungen einer Kampagne genau einmal (idempotent ueber invited_at IS NULL)
 * und sendet die zugehoerigen CI-Benachrichtigungen erst nach Aktivierung / Budgetreservierung.
 */
export async function dispatchPendingCampaignInvitations(
  sql: DatabaseClient,
  campaignId: string,
): Promise<{ claimedCount: number; notifiedCount: number }> {
  let campRow: any;
  try {
    const [row] = (await sql.query(
      `SELECT id, status, title, brand_display_name, description, deliverables, deadline,
              compensation_model, budget_per_video_eur, tkp_eur_cents,
              max_payout_per_creator_cents, affiliate_enabled, affiliate_type,
              affiliate_rate_bps, affiliate_fixed_cents, retainer_monthly_eur
       FROM brand_campaigns
       WHERE id = $1
       LIMIT 1`,
      [campaignId],
    )) as unknown as Array<any>;
    campRow = row;
  } catch (err: any) {
    if (err?.code !== '42703') throw err;
    const [row] = (await sql.query(
      `SELECT id, status, title, brand_display_name, description, deliverables, deadline,
              compensation_model, budget_per_video_eur, tkp_eur_cents
       FROM brand_campaigns
       WHERE id = $1
       LIMIT 1`,
      [campaignId],
    )) as unknown as Array<any>;
    campRow = row;
  }

  if (!campRow || String(campRow.status) !== 'active') {
    return { claimedCount: 0, notifiedCount: 0 };
  }

  const claimed = (await sql.query(
    `UPDATE brand_campaign_applications
     SET invited_at = now(), updated_at = now()
     WHERE campaign_id = $1
       AND source = 'invited'
       AND status = 'invited'
       AND invited_at IS NULL
     RETURNING creator_id`,
    [campaignId],
  )) as unknown as Array<{ creator_id: string }>;

  if (claimed.length === 0) {
    return { claimedCount: 0, notifiedCount: 0 };
  }

  const creatorIds = claimed.map((r) => String(r.creator_id));
  const compensationSummary = buildCampaignCompensationSummary({
    compensationModel: String(campRow.compensation_model || 'fixed'),
    tkpEurCents: campRow.tkp_eur_cents == null ? null : Number(campRow.tkp_eur_cents),
    budgetPerVideoEur: campRow.budget_per_video_eur == null ? null : Number(campRow.budget_per_video_eur),
    retainerMonthlyEur: campRow.retainer_monthly_eur == null ? null : Number(campRow.retainer_monthly_eur),
    affiliateEnabled: Boolean(campRow.affiliate_enabled),
    affiliateType: campRow.affiliate_type ? String(campRow.affiliate_type) : null,
    affiliateRateBps: campRow.affiliate_rate_bps == null ? null : Number(campRow.affiliate_rate_bps),
    affiliateFixedCents: campRow.affiliate_fixed_cents == null ? null : Number(campRow.affiliate_fixed_cents),
  });
  const maxPayoutPerCreatorEur =
    campRow.max_payout_per_creator_cents != null && Number(campRow.max_payout_per_creator_cents) > 0
      ? Math.round(Number(campRow.max_payout_per_creator_cents) / 100)
      : null;

  let notifiedCount = 0;
  try {
    const invitedRows = (await sql.query(
      `SELECT COALESCE(NULLIF(p.display_name, ''), 'Creator') AS name, pc.email
       FROM creator_profiles p
       JOIN creator_private_contacts pc ON pc.creator_id = p.id
       WHERE p.id = ANY($1::uuid[])
         AND pc.email IS NOT NULL AND pc.email <> ''
         AND pc.project_notifications_enabled = true
         AND pc.notification_paused_at IS NULL`,
      [creatorIds],
    )) as unknown as Array<{ name: string; email: string }>;

    const results = await Promise.allSettled(
      invitedRows.map((c) => {
        const mail = buildCreatorInvitedNotification({
          creatorName: String(c.name || 'Creator'),
          brandName: String(campRow.brand_display_name || 'Brand'),
          campaignTitle: String(campRow.title || 'UGC-Kampagne'),
          compensationSummary,
          deliverables: String(campRow.deliverables || ''),
          maxPayoutPerCreatorEur,
          deadline: String(campRow.deadline || ''),
          descriptionPreview: String(campRow.description || ''),
        });
        return sendCampaignNotificationEmail({
          to: String(c.email),
          ...mail,
          category: 'creator_campaign_invited',
          audience: 'creator',
        });
      }),
    );
    notifiedCount = results.filter((r) => r.status === 'fulfilled' && r.value === true).length;
  } catch (notifyErr) {
    console.error(
      'Pending campaign invite notifications failed:',
      notifyErr instanceof Error ? notifyErr.message : 'unknown',
    );
  }

  return { claimedCount: claimed.length, notifiedCount };
}
