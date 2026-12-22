import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { CREATOR_SESSION_COOKIE, verifySession } from '@/app/lib/creator-session';
import { COLLAB_SESSION_COOKIE } from '@/app/lib/collaborations/model';
import { isTrustedSameOrigin } from '@/app/lib/brand-session';
import {
  executeCreatorDeletion,
  inspectCreatorDeletion,
} from '@/app/lib/creator-account-deletion';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const CONFIRM_VALUES = new Set(['loeschen', 'löschen']);

export async function GET(request: NextRequest) {
  const creatorId = verifySession(request.cookies.get(CREATOR_SESSION_COOKIE)?.value);
  if (!creatorId) {
    return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ success: false, error: 'Datenbank nicht verfügbar.' }, { status: 503 });
  }

  try {
    const preview = await inspectCreatorDeletion(getDatabase(), creatorId);
    if (!preview) {
      return NextResponse.json({ success: false, error: 'Konto nicht gefunden oder bereits gelöscht.' }, { status: 404 });
    }
    return NextResponse.json(
      { success: true, preview },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    console.error('Inspect creator deletion failed', error instanceof Error ? error.message : 'unknown');
    return NextResponse.json({ success: false, error: 'Kontostatus konnte nicht geladen werden.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  if (!isTrustedSameOrigin(request)) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ success: false, error: 'Datenbank nicht verfügbar.' }, { status: 503 });
  }

  const creatorId = verifySession(request.cookies.get(CREATOR_SESSION_COOKIE)?.value);
  if (!creatorId) {
    return NextResponse.json(
      { success: false, error: 'Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.' },
      { status: 401 },
    );
  }

  let body: { confirm?: unknown };
  try {
    body = (await request.json()) as { confirm?: unknown };
  } catch {
    return NextResponse.json({ success: false, error: 'Ungültige Anfrage.' }, { status: 400 });
  }

  const confirm = String(body.confirm || '').trim().toLowerCase();
  if (!CONFIRM_VALUES.has(confirm)) {
    return NextResponse.json(
      { success: false, error: 'Bitte tippe zur Bestätigung genau LOESCHEN ein.' },
      { status: 400 },
    );
  }

  try {
    const result = await executeCreatorDeletion(getDatabase(), creatorId);
    if (!result) {
      return NextResponse.json(
        { success: false, error: 'Konto nicht gefunden oder bereits gelöscht.' },
        { status: 404 },
      );
    }

    const response = NextResponse.json(
      {
        success: true,
        mode: result.mode,
        deletedAt: result.deletedAt,
        hasRetentionObligation: result.preview.hasRetentionObligation,
        hasOpenBalance: result.preview.hasOpenBalance,
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );

    const cookieOpts = {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax' as const,
      path: '/',
      maxAge: 0,
    };
    response.cookies.set(CREATOR_SESSION_COOKIE, '', cookieOpts);
    response.cookies.set(COLLAB_SESSION_COOKIE, '', cookieOpts);
    return response;
  } catch (error) {
    console.error('Creator account deletion failed', error instanceof Error ? error.message : 'unknown');
    return NextResponse.json(
      { success: false, error: 'Konto konnte nicht gelöscht werden. Bitte wende dich an hi@ugc-vz.de.' },
      { status: 500 },
    );
  }
}
