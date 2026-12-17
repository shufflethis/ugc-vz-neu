import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { CREATOR_SESSION_COOKIE, verifySession } from '@/app/lib/creator-session';
import { isTrustedSameOrigin } from '@/app/lib/brand-session';
import { cleanText, listCreatorSocialConnections, normalizeSocialHandle } from '@/app/lib/brand-workspace';
import { verifyPublicBioCode } from '@/app/lib/social-bio-verify';
import { decryptSocialToken, revokeTikTokOAuthToken } from '@/app/lib/social-oauth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 45;

const ALLOWED_PLATFORMS = new Set(['instagram', 'tiktok', 'youtube']);

export async function GET(request: NextRequest) {
  const creatorId = verifySession(request.cookies.get(CREATOR_SESSION_COOKIE)?.value);
  if (!creatorId) return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  if (!isDatabaseConfigured()) return NextResponse.json({ success: false, error: 'Datenbank nicht verfügbar.' }, { status: 503 });

  const accounts = await listCreatorSocialConnections(getDatabase(), creatorId);
  return NextResponse.json({ success: true, accounts }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(request: NextRequest) {
  if (!isTrustedSameOrigin(request)) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  const creatorId = verifySession(request.cookies.get(CREATOR_SESSION_COOKIE)?.value);
  if (!creatorId) return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  if (!isDatabaseConfigured()) return NextResponse.json({ success: false, error: 'Datenbank nicht verfügbar.' }, { status: 503 });

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Ungültige Anfrage.' }, { status: 400 });
  }

  const sql = getDatabase();
  const action = cleanText(body.action, 20);

  if (action === 'start') {
    const platform = cleanText(body.platform, 20).toLowerCase();
    if (!ALLOWED_PLATFORMS.has(platform)) {
      return NextResponse.json({ success: false, error: 'Unterstützt werden Instagram, TikTok und YouTube.' }, { status: 400 });
    }
    const normalized = normalizeSocialHandle(platform, String(body.handle || ''));
    if (!normalized) {
      return NextResponse.json({ success: false, error: 'Bitte gib einen gültigen Benutzernamen oder Profil-Link ein.' }, { status: 400 });
    }

    const code = `UGCVZ-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const [existing] = (await sql.query(
      `SELECT id FROM creator_social_accounts
       WHERE creator_id = $1 AND lower(platform) = lower($2)
         AND (
           lower(coalesce(canonical_handle, '')) = $3
           OR lower(ltrim(coalesce(handle, ''), '@')) = $3
           OR lower(rtrim(replace(url, '://www.', '://'), '/')) = lower(rtrim(replace($4, '://www.', '://'), '/'))
         )
       ORDER BY verified_at DESC NULLS LAST, created_at ASC
       LIMIT 1`,
      [creatorId, platform, normalized.handle, normalized.url],
    )) as unknown as Array<any>;

    let accountId: string;
    if (existing) {
      accountId = String(existing.id);
      await sql.query(
        `UPDATE creator_social_accounts
         SET handle = $2, canonical_handle = $3, url = $4, verification_code = $5, verification_method = 'bio_code'
         WHERE id = $1`,
        [accountId, `@${normalized.handle}`, normalized.handle, normalized.url, code],
      );
      await sql.query(
        `DELETE FROM creator_social_accounts
         WHERE creator_id = $1 AND lower(platform) = lower($2) AND id <> $3
           AND verified_at IS NULL
           AND (
             lower(coalesce(canonical_handle, '')) = $4
             OR lower(ltrim(coalesce(handle, ''), '@')) = $4
             OR lower(rtrim(replace(url, '://www.', '://'), '/')) = lower(rtrim(replace($5, '://www.', '://'), '/'))
           )`,
        [creatorId, platform, accountId, normalized.handle, normalized.url],
      );
    } else {
      const [inserted] = (await sql.query(
        `INSERT INTO creator_social_accounts (creator_id, platform, handle, canonical_handle, url, verification_code, verification_method)
         VALUES ($1, $2, $3, $4, $5, $6, 'bio_code')
         RETURNING id`,
        [creatorId, platform, `@${normalized.handle}`, normalized.handle, normalized.url, code],
      )) as unknown as Array<any>;
      accountId = String(inserted.id);
    }

    const accounts = await listCreatorSocialConnections(sql, creatorId);
    return NextResponse.json({ success: true, accountId, code, url: normalized.url, accounts });
  }

  if (action === 'remove') {
    const accountId = cleanText(body.accountId, 60);
    if (!accountId) {
      return NextResponse.json({ success: false, error: 'Ungültige Kanal-ID.' }, { status: 400 });
    }
    await sql.query(
      `DELETE FROM creator_social_accounts WHERE id = $1 AND creator_id = $2 AND verified_at IS NULL`,
      [accountId, creatorId],
    );
    const accounts = await listCreatorSocialConnections(sql, creatorId);
    return NextResponse.json({ success: true, accounts });
  }

  if (action === 'disconnect') {
    const accountId = cleanText(body.accountId, 60);
    if (!accountId) {
      return NextResponse.json({ success: false, error: 'Ungültige Kanal-ID.' }, { status: 400 });
    }

    let existing: { id: string; platform: string; oauth_access_token_enc?: string | null } | undefined;
    try {
      const [row] = (await sql.query(
        `SELECT id, platform, oauth_access_token_enc
         FROM creator_social_accounts
         WHERE id = $1 AND creator_id = $2
         LIMIT 1`,
        [accountId, creatorId],
      )) as unknown as Array<{ id: string; platform: string; oauth_access_token_enc?: string | null }>;
      existing = row;
    } catch (err: any) {
      if (err?.code !== '42703') throw err;
      const [row] = (await sql.query(
        `SELECT id, platform FROM creator_social_accounts WHERE id = $1 AND creator_id = $2 LIMIT 1`,
        [accountId, creatorId],
      )) as unknown as Array<{ id: string; platform: string }>;
      existing = row;
    }

    if (!existing) {
      return NextResponse.json({ success: false, error: 'Kanal nicht gefunden.' }, { status: 404 });
    }

    if (existing.platform.toLowerCase() === 'tiktok' && existing.oauth_access_token_enc) {
      const accessToken = decryptSocialToken(existing.oauth_access_token_enc);
      await revokeTikTokOAuthToken(accessToken);
    }

    try {
      await sql.query(
        `UPDATE creator_social_accounts
         SET verification_method = NULL,
             verified_at = NULL,
             verification_code = NULL,
             provider_account_id = NULL,
             oauth_scope = NULL,
             oauth_access_token_enc = NULL,
             oauth_refresh_token_enc = NULL,
             oauth_token_expires_at = NULL,
             oauth_last_error = '',
             oauth_profile_meta = '{}'::jsonb
         WHERE id = $1 AND creator_id = $2`,
        [accountId, creatorId],
      );
    } catch (err: any) {
      if (err?.code !== '42703') throw err;
      try {
        await sql.query(
          `UPDATE creator_social_accounts
           SET verification_method = NULL,
               verified_at = NULL,
               verification_code = NULL,
               provider_account_id = NULL,
               oauth_scope = NULL,
               oauth_access_token_enc = NULL,
               oauth_refresh_token_enc = NULL,
               oauth_token_expires_at = NULL,
               oauth_last_error = ''
           WHERE id = $1 AND creator_id = $2`,
          [accountId, creatorId],
        );
      } catch (err2: any) {
        if (err2?.code !== '42703') throw err2;
        await sql.query(
          `UPDATE creator_social_accounts
           SET verification_method = NULL,
               verified_at = NULL,
               verification_code = NULL,
               provider_account_id = NULL,
               oauth_scope = NULL
           WHERE id = $1 AND creator_id = $2`,
          [accountId, creatorId],
        );
      }
    }

    const accounts = await listCreatorSocialConnections(sql, creatorId);
    return NextResponse.json({ success: true, disconnected: true, accounts });
  }

  if (action === 'check') {
    const accountId = cleanText(body.accountId, 60);
    const [account] = (await sql.query(
      `SELECT id, platform, url, canonical_handle, verification_code
       FROM creator_social_accounts
       WHERE id = $1 AND creator_id = $2
       LIMIT 1`,
      [accountId, creatorId],
    )) as unknown as Array<any>;

    if (!account || !account.verification_code) {
      return NextResponse.json({ success: false, error: 'Kein offener Verifizierungscode gefunden.' }, { status: 404 });
    }

    const result = await verifyPublicBioCode({
      platform: String(account.platform || ''),
      url: String(account.url || ''),
      handle: account.canonical_handle ? String(account.canonical_handle) : undefined,
      code: String(account.verification_code),
      geonodeApiKey: process.env.GEONODE_SCRAPER_API_KEY,
    });

    if (result.status === 'invalid_url') {
      return NextResponse.json({ success: false, error: 'Profil-URL nicht zulässig.' }, { status: 400 });
    }
    if (result.status === 'invalid_redirect') {
      return NextResponse.json({ success: false, error: 'Unerwartete Weiterleitung beim Profilabruf.' }, { status: 400 });
    }
    if (result.status === 'blocked') {
      return NextResponse.json(
        {
          success: false,
          error: 'Die öffentliche Profilseite konnte gerade nicht automatisch abgerufen werden (Plattform-Schutz). Dein Code bleibt gespeichert – versuche es gleich erneut oder schreib uns kurz an hi@ugc-vz.de.',
        },
        { status: 502 },
      );
    }
    if (result.status === 'not_found') {
      return NextResponse.json(
        {
          success: false,
          error: `Code „${account.verification_code}“ wurde auf der öffentlichen Profilseite noch nicht gefunden. Bitte prüfe, ob dein Profil öffentlich ist und der Code gespeichert wurde, und versuche es nach 1 Minute erneut.`,
        },
        { status: 422 },
      );
    }

    await sql.query(
      `UPDATE creator_social_accounts
       SET verified_at = now(), verification_method = 'bio_code', last_synced_at = now()
       WHERE id = $1`,
      [account.id],
    );

    const accounts = await listCreatorSocialConnections(sql, creatorId);
    return NextResponse.json({ success: true, verified: true, accounts });
  }

  return NextResponse.json({ success: false, error: 'Unbekannte Aktion.' }, { status: 400 });
}
