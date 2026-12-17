import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { CREATOR_SESSION_COOKIE, verifySession } from '@/app/lib/creator-session';
import {
  buildInstagramAuthorizeUrl,
  canCreatorUseInstagramOAuth,
  isInstagramOAuthConfigured,
  isInstagramOAuthPublic,
  loadCreatorEmailById,
  signOAuthState,
  SOCIAL_OAUTH_STATE_COOKIE,
} from '@/app/lib/social-oauth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const creatorId = verifySession(request.cookies.get(CREATOR_SESSION_COOKIE)?.value);
  if (!creatorId) {
    return NextResponse.redirect(new URL('/konto', request.url), 303);
  }
  if (!isInstagramOAuthConfigured()) {
    return NextResponse.redirect(new URL('/konto?oauth=instagram_unconfigured#social-verify', request.url), 303);
  }

  const previewParam = request.nextUrl.searchParams.get('oauth_preview') === '1';
  if (!isInstagramOAuthPublic() && !previewParam) {
    const creatorEmail = isDatabaseConfigured()
      ? await loadCreatorEmailById(getDatabase(), creatorId)
      : null;
    if (!canCreatorUseInstagramOAuth({ creatorEmail })) {
      return NextResponse.redirect(new URL('/konto?oauth=instagram_private#social-verify', request.url), 303);
    }
  }

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || request.nextUrl.origin;
  const redirectUri = new URL('/api/auth/instagram/callback', baseUrl).toString();
  const nonce = crypto.randomBytes(16).toString('base64url');
  const signedState = signOAuthState({
    creatorId,
    provider: 'instagram',
    nonce,
    preview: previewParam || undefined,
  });

  const authorizeUrl = buildInstagramAuthorizeUrl({ redirectUri, stateNonce: signedState });

  const response = NextResponse.redirect(authorizeUrl, 303);
  response.cookies.set(SOCIAL_OAUTH_STATE_COOKIE, signedState, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 1800,
  });
  return response;
}
