import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { BRAND_SESSION_COOKIE, verifyBrandSession } from '@/app/lib/brand-session';
import { loadAllBrandsAdminOverview, requireBrandSuperAdmin } from '@/app/lib/brand-superadmin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Serverseitig geschuetzte Super-Admin-Uebersicht aller Brand-Konten, Wallets und Kampagnen.
 * Nur fuer verifizierte Team-Konten aus BRAND_SUPERADMIN_EMAILS (Standard: Gorden & Flo).
 */
export async function GET(request: NextRequest) {
  const sessionBrandId = verifyBrandSession(request.cookies.get(BRAND_SESSION_COOKIE)?.value);
  if (!sessionBrandId) {
    return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ success: false, error: 'Datenbank nicht verfügbar.' }, { status: 503 });
  }

  try {
    const sql = getDatabase();
    const adminBrand = await requireBrandSuperAdmin(sql, sessionBrandId);
    if (!adminBrand) {
      return NextResponse.json(
        { success: false, error: 'Kein Zugriff auf die interne Marken-Übersicht.' },
        { status: 403 },
      );
    }

    const overview = await loadAllBrandsAdminOverview(sql);
    return NextResponse.json(
      {
        success: true,
        adminEmail: adminBrand.email,
        ...overview,
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (err) {
    console.error('Brand admin overview failed:', err instanceof Error ? err.message : 'unknown error');
    return NextResponse.json(
      { success: false, error: 'Die Marken-Übersicht konnte gerade nicht geladen werden.' },
      { status: 500 },
    );
  }
}
