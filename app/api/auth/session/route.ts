import { NextRequest, NextResponse } from 'next/server';
import { CREATOR_SESSION_COOKIE, verifySession } from '@/app/lib/creator-session';
import { BRAND_SESSION_COOKIE, verifyBrandSession } from '@/app/lib/brand-session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Lightweight stateless session status check (HMAC cookie verification only, zero DB queries)
 * so the global SiteHeader can hide "Anmelden" / "Creator anmelden" when logged in without
 * opting static public pages out of Next.js static generation.
 */
export async function GET(request: NextRequest) {
  const creatorId = verifySession(request.cookies.get(CREATOR_SESSION_COOKIE)?.value);
  const brandId = verifyBrandSession(request.cookies.get(BRAND_SESSION_COOKIE)?.value);

  return NextResponse.json(
    {
      creator: Boolean(creatorId),
      brand: Boolean(brandId),
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
