import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { CREATOR_SESSION_COOKIE, verifySession } from '@/app/lib/creator-session';
import { isTrustedCreatorRequest } from '@/app/lib/creator-request-guard';
import { normalizeSteckbriefGroups, normalizeSteckbriefMotto } from '@/app/lib/creator-steckbrief';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST(request: NextRequest) {
  if (!isTrustedCreatorRequest(request)) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ success: false, error: 'Steckbrief-Einstellungen sind gerade nicht verfügbar.' }, { status: 503 });
  }

  const creatorId = verifySession(request.cookies.get(CREATOR_SESSION_COOKIE)?.value);
  if (!creatorId) {
    return NextResponse.json({ success: false, error: 'Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.' }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: 'Ungültige Eingabe.' }, { status: 400 });
  }

  const publicEnabled = typeof body.publicSteckbriefEnabled === 'boolean' ? body.publicSteckbriefEnabled : undefined;
  const motto = body.steckbriefMotto !== undefined ? normalizeSteckbriefMotto(body.steckbriefMotto) : undefined;
  const groups = body.steckbriefGroups !== undefined ? normalizeSteckbriefGroups(body.steckbriefGroups) : undefined;

  if (publicEnabled === undefined && motto === undefined && groups === undefined) {
    return NextResponse.json({ success: false, error: 'Keine Änderungen übergeben.' }, { status: 400 });
  }

  try {
    const sql = getDatabase();
    const [existing] = (await sql.query(
      `SELECT public_id, public_steckbrief_enabled, steckbrief_motto, steckbrief_groups
       FROM creator_profiles
       WHERE id = $1
       LIMIT 1`,
      [creatorId],
    )) as unknown as Array<any>;

    if (!existing) {
      return NextResponse.json({ success: false, error: 'Profil nicht gefunden.' }, { status: 404 });
    }

    const nextEnabled = publicEnabled ?? existing.public_steckbrief_enabled === true;
    const nextMotto = motto !== undefined ? (motto || null) : existing.steckbrief_motto ?? null;
    const nextGroups = groups !== undefined
      ? groups
      : Array.isArray(existing.steckbrief_groups)
        ? existing.steckbrief_groups.map(String)
        : [];

    await sql.query(
      `UPDATE creator_profiles
       SET public_steckbrief_enabled = $2,
           steckbrief_motto = $3,
           steckbrief_groups = $4::text[],
           updated_at = now()
       WHERE id = $1`,
      [creatorId, nextEnabled, nextMotto, nextGroups],
    );

    return NextResponse.json({
      success: true,
      publicId: String(existing.public_id),
      publicSteckbriefEnabled: nextEnabled,
      steckbriefMotto: nextMotto || '',
      steckbriefGroups: nextGroups,
      publicUrl: nextEnabled ? `/c/${existing.public_id}` : null,
      message: nextEnabled
        ? 'Dein öffentlicher UGC-VZ-Steckbrief ist aktiv und teilbar.'
        : 'Steckbrief-Einstellungen gespeichert (öffentliche Seite deaktiviert).',
    });
  } catch (err: any) {
    if (err?.code === '42703') {
      return NextResponse.json(
        {
          success: false,
          error: 'Die Steckbrief-Migration (028) ist in dieser Datenbank noch nicht eingespielt.',
        },
        { status: 503 },
      );
    }
    console.error('Creator steckbrief save failed:', err instanceof Error ? err.message : 'unknown');
    return NextResponse.json({ success: false, error: 'Speichern fehlgeschlagen.' }, { status: 500 });
  }
}
