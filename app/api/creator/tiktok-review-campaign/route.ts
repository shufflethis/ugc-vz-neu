import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { CREATOR_SESSION_COOKIE, verifySession } from '@/app/lib/creator-session';
import { isTrustedSameOrigin } from '@/app/lib/brand-session';
import { isOAuthPreviewEmail, loadCreatorEmailById } from '@/app/lib/social-oauth';
import {
  ensureInternalTikTokReviewCampaign,
  findInternalTikTokReviewCampaignForCreator,
} from '@/app/lib/tiktok-review-campaign';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const creatorId = verifySession(request.cookies.get(CREATOR_SESSION_COOKIE)?.value);
  if (!creatorId) {
    return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ success: false, error: 'Datenbank nicht verfügbar.' }, { status: 503 });
  }

  const sql = getDatabase();
  const creatorEmail = await loadCreatorEmailById(sql, creatorId);
  if (!isOAuthPreviewEmail(creatorEmail)) {
    return NextResponse.json({ success: false, error: 'Nicht berechtigt.' }, { status: 403 });
  }

  const campaign = await findInternalTikTokReviewCampaignForCreator(sql, creatorId);
  return NextResponse.json({ success: true, campaign }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(request: NextRequest) {
  if (!isTrustedSameOrigin(request)) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const creatorId = verifySession(request.cookies.get(CREATOR_SESSION_COOKIE)?.value);
  if (!creatorId) {
    return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ success: false, error: 'Datenbank nicht verfügbar.' }, { status: 503 });
  }

  const sql = getDatabase();
  const creatorEmail = await loadCreatorEmailById(sql, creatorId);
  if (!isOAuthPreviewEmail(creatorEmail)) {
    return NextResponse.json(
      { success: false, error: 'Nur für interne Review-Konten (TIKTOK_OAUTH_PREVIEW_EMAILS) freigegeben.' },
      { status: 403 },
    );
  }

  try {
    const campaign = await ensureInternalTikTokReviewCampaign(sql, creatorId);
    return NextResponse.json({ success: true, campaign }, { status: campaign.created ? 201 : 200 });
  } catch (err) {
    console.error('Internal TikTok review campaign setup failed', err instanceof Error ? err.message : 'unknown');
    return NextResponse.json(
      { success: false, error: 'Testkampagne konnte nicht angelegt werden.' },
      { status: 500 },
    );
  }
}
