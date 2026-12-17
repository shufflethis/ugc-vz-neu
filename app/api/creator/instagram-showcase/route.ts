import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { CREATOR_SESSION_COOKIE, verifySession } from '@/app/lib/creator-session';
import { loadCreatorInstagramShowcase } from '@/app/lib/social-oauth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 25;

export async function GET(request: NextRequest) {
  const creatorId = verifySession(request.cookies.get(CREATOR_SESSION_COOKIE)?.value);
  if (!creatorId) {
    return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ success: false, error: 'Datenbank nicht verfügbar.' }, { status: 503 });
  }

  try {
    const showcase = await loadCreatorInstagramShowcase(getDatabase(), creatorId);
    return NextResponse.json(
      { success: true, showcase },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (err) {
    console.error('Instagram showcase fetch failed', err instanceof Error ? err.message : 'unknown');
    return NextResponse.json(
      { success: false, error: 'Instagram-Profildaten konnten gerade nicht aktualisiert werden.' },
      { status: 502 },
    );
  }
}
