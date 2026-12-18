import crypto from 'node:crypto';
import type { getDatabase } from '@/app/lib/database';

type DatabaseClient = ReturnType<typeof getDatabase>;

export const INTERNAL_TIKTOK_REVIEW_BRAND_EMAIL = 'review-internal@ugc-vz.de';
export const INTERNAL_TIKTOK_REVIEW_BRAND_NAME = 'UGC VZ (Interner Test)';
export const INTERNAL_TIKTOK_REVIEW_CAMPAIGN_TITLE = 'Interne TikTok-Review-Testkampagne (ohne Auszahlung)';

export interface InternalTikTokReviewCampaign {
  id: string;
  publicId: string;
  title: string;
  status: string;
  applicationStatus: string;
  created: boolean;
}

const sourceMarkerForCreator = (creatorId: string) => `tiktok_review:${creatorId}`;

function generateCampaignPublicId(): string {
  return `CMP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

export async function findInternalTikTokReviewCampaignForCreator(
  sql: DatabaseClient,
  creatorId: string,
): Promise<Omit<InternalTikTokReviewCampaign, 'created'> | null> {
  try {
    const [row] = (await sql.query(
      `SELECT c.id, c.public_id, c.title, c.status, a.status AS application_status
       FROM brand_campaigns c
       JOIN brand_accounts b ON b.id = c.brand_id
       JOIN brand_campaign_applications a ON a.campaign_id = c.id AND a.creator_id = $2
       WHERE lower(b.email) = lower($1)
         AND (c.source_lead_public_id = $3 OR c.title = $4)
       ORDER BY c.created_at DESC
       LIMIT 1`,
      [
        INTERNAL_TIKTOK_REVIEW_BRAND_EMAIL,
        creatorId,
        sourceMarkerForCreator(creatorId),
        INTERNAL_TIKTOK_REVIEW_CAMPAIGN_TITLE,
      ],
    )) as unknown as Array<{
      id: string;
      public_id: string;
      title: string;
      status: string;
      application_status: string;
    }>;

    if (!row) return null;
    return {
      id: String(row.id),
      publicId: String(row.public_id),
      title: String(row.title),
      status: String(row.status),
      applicationStatus: String(row.application_status),
    };
  } catch {
    return null;
  }
}

async function ensureInternalReviewBrandAccount(sql: DatabaseClient): Promise<string> {
  const [existing] = (await sql.query(
    `SELECT id FROM brand_accounts WHERE lower(email) = lower($1) LIMIT 1`,
    [INTERNAL_TIKTOK_REVIEW_BRAND_EMAIL],
  )) as unknown as Array<{ id: string }>;
  if (existing?.id) return String(existing.id);

  try {
    const [inserted] = (await sql.query(
      `INSERT INTO brand_accounts (email, contact_name, company_name, website, email_verified_at)
       VALUES ($1, $2, $3, 'https://ugc-vz.de', now())
       RETURNING id`,
      [
        INTERNAL_TIKTOK_REVIEW_BRAND_EMAIL,
        'UGC VZ Review',
        INTERNAL_TIKTOK_REVIEW_BRAND_NAME,
      ],
    )) as unknown as Array<{ id: string }>;
    return String(inserted.id);
  } catch (err: any) {
    if (err?.code !== '23505') throw err;
    const [afterConflict] = (await sql.query(
      `SELECT id FROM brand_accounts WHERE lower(email) = lower($1) LIMIT 1`,
      [INTERNAL_TIKTOK_REVIEW_BRAND_EMAIL],
    )) as unknown as Array<{ id: string }>;
    if (!afterConflict?.id) throw err;
    return String(afterConflict.id);
  }
}

/**
 * Creates (or reuses) a strictly private, invite-only Pay-per-View (TKP) TikTok test campaign
 * scoped exclusively to the given creator account with 0 EUR budget / 0 EUR payout.
 *
 * Guarantees:
 * - visibility = 'invite_only' -> never appears in openCampaigns for any creator.
 * - brand_campaign_applications row exists ONLY for `creatorId` -> invisible to all other creators.
 * - total_budget_eur = 0, tkp_eur_cents = 0, no campaign_reservations -> zero real payout possible,
 *   while TikTok Display API view/like/comment/share syncing still runs identically to live TKP campaigns.
 */
export async function ensureInternalTikTokReviewCampaign(
  sql: DatabaseClient,
  creatorId: string,
): Promise<InternalTikTokReviewCampaign> {
  const existingForCreator = await findInternalTikTokReviewCampaignForCreator(sql, creatorId);
  if (existingForCreator) {
    // Ensure campaign remains active & invite_only with 0 budget, and creator can submit immediately
    await sql.query(
      `UPDATE brand_campaigns
       SET visibility = 'invite_only',
           status = 'active',
           compensation_model = 'tkp',
           tkp_eur_cents = 0,
           total_budget_eur = 0,
           platforms = ARRAY['tiktok', 'instagram']::text[],
           updated_at = now()
       WHERE id = $1`,
      [existingForCreator.id],
    );
    await sql.query(
      `UPDATE brand_campaign_applications
       SET status = CASE WHEN status IN ('delivered', 'approved') THEN status ELSE 'selected' END,
           selected_at = COALESCE(selected_at, now()),
           updated_at = now()
       WHERE campaign_id = $1 AND creator_id = $2`,
      [existingForCreator.id, creatorId],
    );
    return {
      ...existingForCreator,
      status: 'active',
      applicationStatus:
        existingForCreator.applicationStatus === 'delivered' || existingForCreator.applicationStatus === 'approved'
          ? existingForCreator.applicationStatus
          : 'selected',
      created: false,
    };
  }

  const brandId = await ensureInternalReviewBrandAccount(sql);
  const marker = sourceMarkerForCreator(creatorId);

  // Check if campaign already exists by source marker (e.g. application row was deleted)
  let [campaign] = (await sql.query(
    `SELECT id, public_id, title, status
     FROM brand_campaigns
     WHERE brand_id = $1 AND source_lead_public_id = $2
     ORDER BY created_at DESC
     LIMIT 1`,
    [brandId, marker],
  )) as unknown as Array<{ id: string; public_id: string; title: string; status: string }>;

  let created = false;
  if (!campaign) {
    const publicId = generateCampaignPublicId();
    const [inserted] = (await sql.query(
      `INSERT INTO brand_campaigns (
         public_id, brand_id, title, brand_display_name, description, niche,
         platforms, deliverables, compensation_model, budget_per_video_eur,
         total_budget_eur, tkp_eur_cents, usage_rights, deadline,
         visibility, status, source_lead_public_id
       ) VALUES (
         $1, $2, $3, $4, $5, $6,
         ARRAY['tiktok', 'instagram']::text[], $7, 'tkp', NULL,
         0, 0, $8, $9,
         'invite_only', 'active', $10
       )
       RETURNING id, public_id, title, status`,
      [
        publicId,
        brandId,
        INTERNAL_TIKTOK_REVIEW_CAMPAIGN_TITLE,
        INTERNAL_TIKTOK_REVIEW_BRAND_NAME,
        'Interne Pay-per-View-Testkampagne für das TikTok- und Instagram-App-Review. Sichtbar ausschließlich für dein eigenes Creator-Konto. Es erfolgt keine echte Auszahlung (0 € Budget / 0 € TKP) – eingereichte öffentliche TikTok-Clips und Instagram-Reels synchronisieren echte Aufrufzahlen über die offiziellen Plattform-APIs.',
        'Interner Test · App Review (TikTok & Instagram)',
        '1 öffentlicher TikTok-Clip oder Instagram-Reel zur Demonstration der offiziellen View-Messung',
        'Interner Funktionstest ohne Nutzungsrechte und ohne Vergütung',
        'Interner Test (ohne Auszahlung)',
        marker,
      ],
    )) as unknown as Array<{ id: string; public_id: string; title: string; status: string }>;
    campaign = inserted;
    created = true;
  }

  await sql.query(
    `INSERT INTO brand_campaign_applications (
       campaign_id, creator_id, source, status, brand_note, invited_at, responded_at, selected_at
     ) VALUES (
       $1, $2, 'invited', 'selected',
       'Automatisch für dein Konto freigeschaltet (interner TikTok-Review-Test ohne Auszahlung).',
       now(), now(), now()
     )
     ON CONFLICT (campaign_id, creator_id) DO UPDATE
       SET status = CASE
             WHEN brand_campaign_applications.status IN ('delivered', 'approved')
               THEN brand_campaign_applications.status
             ELSE 'selected'
           END,
           selected_at = COALESCE(brand_campaign_applications.selected_at, now()),
           updated_at = now()`,
    [campaign.id, creatorId],
  );

  return {
    id: String(campaign.id),
    publicId: String(campaign.public_id),
    title: String(campaign.title),
    status: String(campaign.status),
    applicationStatus: 'selected',
    created,
  };
}
