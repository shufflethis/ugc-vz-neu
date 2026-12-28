import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { CREATOR_SESSION_COOKIE, verifySession } from '@/app/lib/creator-session';
import { isTrustedSameOrigin } from '@/app/lib/brand-session';
import { safePortfolioUrl } from '@/app/lib/creator-public';
import {
  cleanText,
  detectSubmissionPlatform,
  toPositiveIntOrNull,
  type SubmissionAiDisclosureStatus,
} from '@/app/lib/brand-workspace';
import {
  buildBrandSubmissionNotification,
  sendCampaignNotificationEmail,
} from '@/app/lib/campaign-notification-email';
import { sendPlausibleServerEvent } from '@/app/lib/plausible-server';
import {
  isInstagramOAuthConfigured,
  isTikTokOAuthConfigured,
  isYouTubeApiConfigured,
} from '@/app/lib/social-oauth';
import { syncActiveCampaignSubmissionViews } from '@/app/lib/social-view-sync';
import { INTERNAL_TIKTOK_REVIEW_BRAND_EMAIL } from '@/app/lib/tiktok-review-campaign';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  if (!isTrustedSameOrigin(request)) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  const creatorId = verifySession(request.cookies.get(CREATOR_SESSION_COOKIE)?.value);
  if (!creatorId) return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  if (!isDatabaseConfigured()) return NextResponse.json({ success: false, error: 'Datenbank nicht verfügbar.' }, { status: 503 });

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Ungültige Anfrage.' }, { status: 400 });
  }

  const contentUrl = safePortfolioUrl(cleanText(body.contentUrl, 500));
  if (!contentUrl || !contentUrl.startsWith('https://')) {
    return NextResponse.json({ success: false, error: 'Bitte gib eine gültige HTTPS-URL (TikTok, Instagram, YouTube oder Drive) ein.' }, { status: 400 });
  }

  const sql = getDatabase();
  let app: any;
  try {
    const [row] = (await sql.query(
      `SELECT a.id, a.campaign_id, a.status, a.proposed_fee_eur,
              c.public_id, c.status AS campaign_status, c.title AS campaign_title, c.compensation_model, c.tkp_eur_cents,
              c.budget_per_video_eur, c.total_budget_eur,
              c.max_payout_per_creator_cents, c.counting_ends_at,
              b.email AS brand_email, b.contact_name AS brand_contact_name,
              COALESCE(NULLIF(p.display_name, ''), 'Creator') AS creator_name
       FROM brand_campaign_applications a
       JOIN brand_campaigns c ON c.id = a.campaign_id
       JOIN brand_accounts b ON b.id = c.brand_id
       JOIN creator_profiles p ON p.id = a.creator_id
       WHERE c.public_id = $1 AND a.creator_id = $2
       LIMIT 1`,
      [cleanText(params.id, 30), creatorId],
    )) as unknown as Array<any>;
    app = row;
  } catch (err: any) {
    if (err?.code !== '42703') throw err;
    const [row] = (await sql.query(
      `SELECT a.id, a.campaign_id, a.status, a.proposed_fee_eur,
              c.public_id, c.status AS campaign_status, c.title AS campaign_title, c.compensation_model, c.tkp_eur_cents,
              c.budget_per_video_eur, c.total_budget_eur,
              b.email AS brand_email, b.contact_name AS brand_contact_name,
              COALESCE(NULLIF(p.display_name, ''), 'Creator') AS creator_name
       FROM brand_campaign_applications a
       JOIN brand_campaigns c ON c.id = a.campaign_id
       JOIN brand_accounts b ON b.id = c.brand_id
       JOIN creator_profiles p ON p.id = a.creator_id
       WHERE c.public_id = $1 AND a.creator_id = $2
       LIMIT 1`,
      [cleanText(params.id, 30), creatorId],
    )) as unknown as Array<any>;
    app = row;
  }

  if (!app || !['selected', 'delivered', 'approved'].includes(String(app.status))) {
    return NextResponse.json(
      { success: false, error: 'Content kann eingereicht werden, sobald dich die Brand für diese Kampagne ausgewählt hat.' },
      { status: 403 },
    );
  }
  if (String(app.campaign_status) !== 'active') {
    return NextResponse.json(
      { success: false, error: 'Content kann nur für aktive Kampagnen eingereicht werden.' },
      { status: 403 },
    );
  }

  if (app.counting_ends_at) {
    const cutoffMs = Date.parse(String(app.counting_ends_at));
    if (Number.isFinite(cutoffMs) && Date.now() > cutoffMs) {
      const formattedCutoff = new Intl.DateTimeFormat('de-DE', {
        timeZone: 'Europe/Berlin',
        dateStyle: 'medium',
      }).format(new Date(cutoffMs));
      return NextResponse.json(
        {
          success: false,
          error: `Der Zählzeitraum dieser Kampagne ist am ${formattedCutoff} abgelaufen. Neue Einreichungen sind nicht mehr möglich.`,
        },
        { status: 400 },
      );
    }
  }

  if (body.authenticityConfirmed !== true) {
    return NextResponse.json(
      {
        success: false,
        error: 'Bitte bestätige, dass es sich um echten Creator-Content handelt und etwaige KI-Elemente offengelegt wurden.',
      },
      { status: 400 },
    );
  }

  const aiDisclosureStatus: SubmissionAiDisclosureStatus =
    body.aiDisclosureStatus === 'ai_assisted' || body.containsAiElements === true
      ? 'ai_assisted'
      : 'human_only';
  const aiDisclosureNote = aiDisclosureStatus === 'ai_assisted' ? cleanText(body.aiDisclosureNote, 240) : '';
  if (aiDisclosureStatus === 'ai_assisted' && !aiDisclosureNote) {
    return NextResponse.json(
      {
        success: false,
        error: 'Bitte gib kurz an, welche KI-generierten oder KI-manipulierten Elemente im Beitrag verwendet wurden.',
      },
      { status: 400 },
    );
  }

  const platform = detectSubmissionPlatform(contentUrl);
  const title = cleanText(body.title, 140) || `Clip (${platform.toUpperCase()})`;
  const views = toPositiveIntOrNull(body.views, 500_000_000) ?? 0;
  const likes = toPositiveIntOrNull(body.likes, 100_000_000) ?? 0;
  const comments = toPositiveIntOrNull(body.comments, 10_000_000) ?? 0;
  const shares = toPositiveIntOrNull(body.shares, 50_000_000) ?? 0;
  const tkpCents = app.tkp_eur_cents === null ? 0 : Number(app.tkp_eur_cents);
  let spendCents =
    app.compensation_model === 'tkp' && tkpCents > 0
      ? Math.floor((views * tkpCents) / 1000)
      : app.proposed_fee_eur
        ? Number(app.proposed_fee_eur) * 100
        : app.budget_per_video_eur
          ? Number(app.budget_per_video_eur) * 100
          : 0;

  if (app.compensation_model === 'tkp' && tkpCents > 0 && spendCents > 0) {
    if (app.total_budget_eur !== null && app.total_budget_eur !== undefined) {
      const capCents = Math.round(Number(app.total_budget_eur) * 100);
      const [other] = (await sql.query(
        `SELECT COALESCE(SUM(spend_eur_cents), 0)::bigint AS other_spend
         FROM brand_campaign_submissions
         WHERE campaign_id = $1 AND status <> 'rejected'`,
        [app.campaign_id],
      )) as unknown as Array<{ other_spend: string | number }>;
      spendCents = Math.min(spendCents, Math.max(0, capCents - Number(other?.other_spend || 0)));
    }
    if (app.max_payout_per_creator_cents != null && Number(app.max_payout_per_creator_cents) > 0) {
      const creatorCapCents = Math.round(Number(app.max_payout_per_creator_cents));
      const [creatorOther] = (await sql.query(
        `SELECT COALESCE(SUM(spend_eur_cents), 0)::bigint AS other_spend
         FROM brand_campaign_submissions
         WHERE campaign_id = $1 AND creator_id = $2 AND status <> 'rejected'`,
        [app.campaign_id, creatorId],
      )) as unknown as Array<{ other_spend: string | number }>;
      spendCents = Math.min(spendCents, Math.max(0, creatorCapCents - Number(creatorOther?.other_spend || 0)));
    }
  }

  let created: any;
  try {
    const [row] = (await sql.query(
      `INSERT INTO brand_campaign_submissions (
         campaign_id, application_id, creator_id, platform, content_url, title,
         status, views, likes, comments, shares, spend_eur_cents, metrics_source, last_tracked_at,
         ai_disclosure_status, ai_disclosure_note, ai_confirmed_at
       ) VALUES ($1, $2, $3, $4, $5, $6, 'submitted', $7, $8, $9, $10, $11, 'manual', now(), $12, $13, now())
       RETURNING id, platform, content_url, title, status, views, likes, comments, shares,
                 ai_disclosure_status, ai_disclosure_note, ai_confirmed_at, created_at`,
      [
        app.campaign_id,
        app.id,
        creatorId,
        platform,
        contentUrl,
        title,
        views,
        likes,
        comments,
        shares,
        spendCents,
        aiDisclosureStatus,
        aiDisclosureNote,
      ],
    )) as unknown as Array<any>;
    created = row;
  } catch (err: any) {
    // Graceful degradation falls Migration 030 in einer Umgebung noch aussteht
    if (err?.code !== '42703') throw err;
    const [row] = (await sql.query(
      `INSERT INTO brand_campaign_submissions (
         campaign_id, application_id, creator_id, platform, content_url, title,
         status, views, likes, comments, shares, spend_eur_cents, metrics_source, last_tracked_at
       ) VALUES ($1, $2, $3, $4, $5, $6, 'submitted', $7, $8, $9, $10, $11, 'manual', now())
       RETURNING id, platform, content_url, title, status, views, likes, comments, shares, created_at`,
      [app.campaign_id, app.id, creatorId, platform, contentUrl, title, views, likes, comments, shares, spendCents],
    )) as unknown as Array<any>;
    created = {
      ...row,
      ai_disclosure_status: aiDisclosureStatus,
      ai_disclosure_note: aiDisclosureNote,
      ai_confirmed_at: new Date().toISOString(),
    };
  }

  await sql.query(
    `INSERT INTO brand_campaign_metric_snapshots (submission_id, views, likes, comments, shares)
     VALUES ($1, $2, $3, $4, $5)`,
    [created.id, views, likes, comments, shares],
  );

  await sql.query(
    `UPDATE brand_campaign_applications SET status = 'delivered', updated_at = now() WHERE id = $1 AND status = 'selected'`,
    [app.id],
  );

  if (
    app.brand_email
    && String(app.brand_email).trim().toLowerCase() !== INTERNAL_TIKTOK_REVIEW_BRAND_EMAIL
  ) {
    try {
      const mail = buildBrandSubmissionNotification({
        brandContactName: String(app.brand_contact_name || 'Team'),
        campaignPublicId: String(app.public_id),
        campaignTitle: String(app.campaign_title),
        creatorName: String(app.creator_name || 'Creator'),
        submissionTitle: title,
        platform,
      });
      await sendCampaignNotificationEmail({
        to: String(app.brand_email),
        ...mail,
        category: 'brand_new_submission',
        audience: 'brand',
      });
    } catch {
      // non-fatal
    }
  }

  const canAutoSyncPlatform =
    (platform === 'tiktok' && isTikTokOAuthConfigured())
    || (platform === 'instagram' && isInstagramOAuthConfigured())
    || (platform === 'youtube' && isYouTubeApiConfigured());

  if (canAutoSyncPlatform) {
    try {
      await syncActiveCampaignSubmissionViews(sql, {
        campaignId: String(app.campaign_id),
        limit: 10,
      });
      const [refreshed] = (await sql.query(
        `SELECT views, likes, comments, shares, metrics_source, last_tracked_at
         FROM brand_campaign_submissions
         WHERE id = $1
         LIMIT 1`,
        [created.id],
      )) as unknown as Array<any>;
      if (refreshed) {
        created = {
          ...created,
          views: Number(refreshed.views) || created.views,
          likes: Number(refreshed.likes) || created.likes,
          comments: Number(refreshed.comments) || created.comments,
          shares: Number(refreshed.shares) || created.shares,
          metrics_source: refreshed.metrics_source || created.metrics_source,
          last_tracked_at: refreshed.last_tracked_at || created.last_tracked_at,
        };
      }
    } catch {
      // non-fatal: cron job /api/cron/sync-views retries hourly
    }
  }

  await sendPlausibleServerEvent({
    name: 'clip_submitted',
    path: '/konto/kampagnen',
    props: { platform, model: String(app.compensation_model || 'fixed') },
    userAgent: request.headers.get('user-agent'),
    clientIp: request.headers.get('x-forwarded-for'),
  });

  return NextResponse.json({ success: true, submission: created }, { status: 201 });
}
