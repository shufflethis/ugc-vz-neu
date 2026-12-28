import { NextRequest, NextResponse } from 'next/server';
import { CREATOR_SESSION_COOKIE, verifySession } from '@/app/lib/creator-session';
import { BRAND_SESSION_COOKIE, verifyBrandSession } from '@/app/lib/brand-session';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { requireBrandSuperAdmin } from '@/app/lib/brand-superadmin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Lightweight session status check so the global SiteHeader can adapt login/account buttons
 * without opting static public pages out of Next.js static generation.
 * Zero DB queries for anonymous visitors or creators; only checks Super-Admin allowlist
 * when a valid brand session cookie is present.
 */
export async function GET(request: NextRequest) {
  const creatorId = verifySession(request.cookies.get(CREATOR_SESSION_COOKIE)?.value);
  const brandId = verifyBrandSession(request.cookies.get(BRAND_SESSION_COOKIE)?.value);

  let brandAdmin = false;
  if (brandId && isDatabaseConfigured()) {
    try {
      brandAdmin = Boolean(await requireBrandSuperAdmin(getDatabase(), brandId));
    } catch {
      brandAdmin = false;
    }
  }

  return NextResponse.json(
    {
      creator: Boolean(creatorId),
      brand: Boolean(brandId),
      brandAdmin,
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
