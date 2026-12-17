import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { CREATOR_SESSION_COOKIE, verifySession } from '@/app/lib/creator-session';
import {
  fetchInstagramRecentMedia,
  getInstagramFacebookBusinessScopes,
  getMetaGraphApiVersion,
  isInstagramOAuthConfigured,
  resolveOAuthCallbackState,
  resolveUnifiedInstagramAccounts,
  SOCIAL_OAUTH_STATE_COOKIE,
  upsertVerifiedOAuthSocialAccount,
} from '@/app/lib/social-oauth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const redirectWithStatus = (request: NextRequest, status: string, preview = false) => {
  const url = new URL('/konto', request.url);
  url.searchParams.set('oauth', status);
  if (preview) {
    url.searchParams.set('oauth_preview', '1');
  }
  url.hash = 'social-verify';
  const res = NextResponse.redirect(url, 303);
  res.cookies.delete(SOCIAL_OAUTH_STATE_COOKIE);
  return res;
};

export async function GET(request: NextRequest) {
  if (!isInstagramOAuthConfigured() || !isDatabaseConfigured()) {
    return redirectWithStatus(request, 'instagram_error');
  }

  const providerError = request.nextUrl.searchParams.get('error') || '';
  if (providerError) {
    const reason = request.nextUrl.searchParams.get('error_reason') || '';
    console.warn('Instagram Unified Login returned provider error', providerError, reason);
    return redirectWithStatus(request, providerError === 'access_denied' ? 'instagram_denied' : 'instagram_error');
  }

  const code = request.nextUrl.searchParams.get('code') || '';
  const stateParam = request.nextUrl.searchParams.get('state') || '';
  const sessionCreatorId = verifySession(request.cookies.get(CREATOR_SESSION_COOKIE)?.value);
  const state = resolveOAuthCallbackState({
    cookieValue: request.cookies.get(SOCIAL_OAUTH_STATE_COOKIE)?.value,
    stateParam,
    expectedProvider: 'instagram',
    sessionCreatorId,
  });
  if (!code || !state) {
    return redirectWithStatus(request, 'instagram_invalid');
  }

  const preview = Boolean(state.preview);

  try {
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || request.nextUrl.origin;
    const redirectUri = new URL('/api/auth/instagram/callback', baseUrl).toString();
    const appId = process.env.INSTAGRAM_APP_ID!.trim();
    const appSecret = process.env.INSTAGRAM_APP_SECRET!.trim();
    const version = getMetaGraphApiVersion();

    // 1. Exchange authorization code server-side for the non-expiring Business Integration System User token.
    const tokenUrl = new URL(`https://graph.facebook.com/${version}/oauth/access_token`);
    tokenUrl.searchParams.set('client_id', appId);
    tokenUrl.searchParams.set('client_secret', appSecret);
    tokenUrl.searchParams.set('redirect_uri', redirectUri);
    tokenUrl.searchParams.set('code', code);

    const tokenRes = await fetch(tokenUrl.toString(), { signal: AbortSignal.timeout(8_000) });
    const tokenData = (await tokenRes.json().catch(() => null)) as {
      access_token?: string;
      expires_in?: number;
      error?: { message?: string };
    } | null;
    if (!tokenRes.ok || !tokenData?.access_token) {
      console.error('Meta Unified Login token exchange failed', tokenData?.error?.message || tokenRes.status);
      return redirectWithStatus(request, 'instagram_error', preview);
    }

    const systemUserAccessToken = tokenData.access_token;

    // 2. Fetch assigned Instagram account via GET graph.facebook.com/v27.0/me/assigned_instagram_accounts,
    //    then read username, followers_count, and profile fields via GET /{ig-user-id}.
    const resolved = await resolveUnifiedInstagramAccounts(systemUserAccessToken, { graphVersion: version });
    if (!resolved.ok) {
      if (resolved.reason === 'no_business_account') {
        return redirectWithStatus(request, 'instagram_no_business_account', preview);
      }
      console.error('Meta Unified Login account lookup failed', resolved.error || 'unknown');
      return redirectWithStatus(request, 'instagram_error', preview);
    }

    const profile = resolved.account;
    const mediaRes = await fetchInstagramRecentMedia(profile.igUserId, systemUserAccessToken, {
      maxCount: 5,
      graphVersion: version,
    });
    const media = mediaRes.ok ? mediaRes.media : [];

    // System user token does not expire -> store encrypted with expiresInSeconds = null
    await upsertVerifiedOAuthSocialAccount(getDatabase(), {
      creatorId: state.creatorId,
      platform: 'instagram',
      handle: profile.username || profile.name || profile.igUserId,
      url: profile.profileUrl,
      providerAccountId: profile.igUserId,
      followers: profile.followerCount,
      scope: `unified:${getInstagramFacebookBusinessScopes()}`,
      accessToken: systemUserAccessToken,
      expiresInSeconds: null,
      profileMeta: {
        profile,
        media,
        clientBusinessId: resolved.clientBusinessId,
      },
    });

    return redirectWithStatus(request, 'instagram_ok', preview);
  } catch (err) {
    console.error('Instagram Unified Login callback failed', err instanceof Error ? err.message : 'unknown');
    return redirectWithStatus(request, 'instagram_error', preview);
  }
}
