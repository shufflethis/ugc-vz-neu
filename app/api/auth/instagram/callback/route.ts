import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { CREATOR_SESSION_COOKIE, verifySession } from '@/app/lib/creator-session';
import {
  fetchInstagramProfile,
  fetchInstagramRecentMedia,
  getInstagramFacebookBusinessScopes,
  getInstagramOAuthScopes,
  getMetaGraphApiVersion,
  isInstagramFacebookBusinessLogin,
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

async function handleUnifiedOrFacebookBusinessCallback(
  request: NextRequest,
  creatorId: string,
  code: string,
  redirectUri: string,
  preview: boolean,
): Promise<NextResponse> {
  const appId = process.env.INSTAGRAM_APP_ID!.trim();
  const appSecret = process.env.INSTAGRAM_APP_SECRET!.trim();
  const version = getMetaGraphApiVersion();

  // 1. Exchange authorization code for Access Token via Meta Graph API.
  //    In Meta Unified Login this returns a Business Integration System User Access Token
  //    (potentially never-expiring); in legacy Facebook Login it returns a User Access Token.
  const tokenUrl = new URL(`https://graph.facebook.com/${version}/oauth/access_token`);
  tokenUrl.searchParams.set('client_id', appId);
  tokenUrl.searchParams.set('redirect_uri', redirectUri);
  tokenUrl.searchParams.set('client_secret', appSecret);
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

  // 2. If token has a short TTL (< 7 days), attempt exchange for a 60-day long-lived token.
  //    Never-expiring Unified Login System User tokens omit expires_in and do not need exchange.
  let finalAccessToken = tokenData.access_token;
  let expiresInSeconds: number | null =
    typeof tokenData.expires_in === 'number' && tokenData.expires_in > 0
      ? tokenData.expires_in
      : null;

  if (expiresInSeconds !== null && expiresInSeconds < 7 * 24 * 3600) {
    try {
      const exchangeUrl = new URL(`https://graph.facebook.com/${version}/oauth/access_token`);
      exchangeUrl.searchParams.set('grant_type', 'fb_exchange_token');
      exchangeUrl.searchParams.set('client_id', appId);
      exchangeUrl.searchParams.set('client_secret', appSecret);
      exchangeUrl.searchParams.set('fb_exchange_token', tokenData.access_token);
      const exchangeRes = await fetch(exchangeUrl.toString(), { signal: AbortSignal.timeout(8_000) });
      if (exchangeRes.ok) {
        const longLived = (await exchangeRes.json().catch(() => null)) as {
          access_token?: string;
          expires_in?: number;
        } | null;
        if (longLived?.access_token) {
          finalAccessToken = longLived.access_token;
          expiresInSeconds =
            typeof longLived.expires_in === 'number' && longLived.expires_in > 0
              ? longLived.expires_in
              : 60 * 24 * 3600;
        }
      }
    } catch {
      // Graceful fallback to initial token
    }
  }

  // 3. Resolve Instagram Professional Account via Unified Login (/me/assigned_instagram_accounts)
  //    with automatic fallback to legacy Facebook Page lookup (/me/accounts).
  const resolved = await resolveUnifiedInstagramAccounts(finalAccessToken, { graphVersion: version });
  if (!resolved.ok) {
    if (resolved.reason === 'no_business_account') {
      return redirectWithStatus(request, 'instagram_no_business_account', preview);
    }
    console.error('Meta Unified Login account lookup failed', resolved.error || 'unknown');
    return redirectWithStatus(request, 'instagram_error', preview);
  }

  const profile = resolved.account;
  const mediaRes = await fetchInstagramRecentMedia(profile.igUserId, finalAccessToken, {
    maxCount: 5,
    mode: resolved.mode,
    graphVersion: version,
  });
  const media = mediaRes.ok ? mediaRes.media : [];
  const scopePrefix = resolved.mode === 'unified' ? 'unified' : 'facebook_business';

  await upsertVerifiedOAuthSocialAccount(getDatabase(), {
    creatorId,
    platform: 'instagram',
    handle: profile.username || profile.name || profile.igUserId,
    url: profile.profileUrl,
    providerAccountId: profile.igUserId,
    followers: profile.followerCount,
    scope: `${scopePrefix}:${getInstagramFacebookBusinessScopes()}`,
    accessToken: finalAccessToken,
    expiresInSeconds,
    profileMeta: {
      profile,
      media,
      clientBusinessId: resolved.clientBusinessId,
    },
  });

  return redirectWithStatus(request, 'instagram_ok', preview);
}

export async function GET(request: NextRequest) {
  if (!isInstagramOAuthConfigured() || !isDatabaseConfigured()) {
    return redirectWithStatus(request, 'instagram_error');
  }

  const providerError = request.nextUrl.searchParams.get('error') || '';
  if (providerError) {
    const reason = request.nextUrl.searchParams.get('error_reason') || '';
    console.warn('Instagram OAuth returned provider error', providerError, reason);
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

    if (isInstagramFacebookBusinessLogin()) {
      return await handleUnifiedOrFacebookBusinessCallback(
        request,
        state.creatorId,
        code,
        redirectUri,
        preview,
      );
    }

    // Legacy Direct Instagram Login path (only used when INSTAGRAM_LOGIN_CONFIG_ID is unset).
    const tokenRes = await fetch('https://api.instagram.com/oauth/access_token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: process.env.INSTAGRAM_APP_ID!.trim(),
        client_secret: process.env.INSTAGRAM_APP_SECRET!.trim(),
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
        code,
      }),
      signal: AbortSignal.timeout(8_000),
    });
    const tokenData = (await tokenRes.json().catch(() => null)) as {
      access_token?: string;
      user_id?: string | number;
      permissions?: string | string[];
    } | null;
    if (!tokenRes.ok || !tokenData?.access_token) {
      return redirectWithStatus(request, 'instagram_error', preview);
    }

    let finalAccessToken = tokenData.access_token;
    let expiresInSeconds = 3600;
    try {
      const exchangeUrl = new URL('https://graph.instagram.com/access_token');
      exchangeUrl.searchParams.set('grant_type', 'ig_exchange_token');
      exchangeUrl.searchParams.set('client_secret', process.env.INSTAGRAM_APP_SECRET!.trim());
      exchangeUrl.searchParams.set('access_token', tokenData.access_token);
      const exchangeRes = await fetch(exchangeUrl.toString(), { signal: AbortSignal.timeout(8_000) });
      if (exchangeRes.ok) {
        const longLived = (await exchangeRes.json().catch(() => null)) as {
          access_token?: string;
          expires_in?: number;
        } | null;
        if (longLived?.access_token) {
          finalAccessToken = longLived.access_token;
          expiresInSeconds =
            typeof longLived.expires_in === 'number' && longLived.expires_in > 0
              ? longLived.expires_in
              : 60 * 24 * 3600;
        }
      }
    } catch {
      // Fallback gracefully to short-lived token in test/sandbox mode.
    }

    const [profile, mediaRes] = await Promise.all([
      fetchInstagramProfile(String(tokenData.user_id || ''), finalAccessToken, { mode: 'instagram_direct' }),
      fetchInstagramRecentMedia(String(tokenData.user_id || ''), finalAccessToken, {
        maxCount: 5,
        mode: 'instagram_direct',
      }),
    ]);

    const providerAccountId = String(profile?.igUserId || tokenData.user_id || '').trim();
    if (!providerAccountId) {
      return redirectWithStatus(request, 'instagram_error', preview);
    }

    const grantedScope = Array.isArray(tokenData.permissions)
      ? tokenData.permissions.join(',')
      : typeof tokenData.permissions === 'string' && tokenData.permissions.trim()
        ? tokenData.permissions.trim()
        : getInstagramOAuthScopes();

    await upsertVerifiedOAuthSocialAccount(getDatabase(), {
      creatorId: state.creatorId,
      platform: 'instagram',
      handle: profile?.username || providerAccountId,
      url: profile?.profileUrl || 'https://www.instagram.com/',
      providerAccountId,
      followers: profile?.followerCount ?? null,
      scope: grantedScope,
      accessToken: finalAccessToken,
      expiresInSeconds,
      profileMeta: profile ? { profile, media: mediaRes.ok ? mediaRes.media : [] } : null,
    });

    return redirectWithStatus(request, 'instagram_ok', preview);
  } catch (err) {
    console.error('Instagram OAuth callback failed', err instanceof Error ? err.message : 'unknown');
    return redirectWithStatus(request, 'instagram_error', preview);
  }
}
