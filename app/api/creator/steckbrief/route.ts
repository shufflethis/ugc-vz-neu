import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { CREATOR_SESSION_COOKIE, verifySession } from '@/app/lib/creator-session';
import { isTrustedCreatorRequest } from '@/app/lib/creator-request-guard';
import { normalizeSteckbriefGroups, normalizeSteckbriefMotto } from '@/app/lib/creator-steckbrief';
import { normalizeTikTokShopSetup, safePortfolioUrl, type TikTokShopSetup } from '@/app/lib/creator-public';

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
  const isB2bCreator = typeof body.isB2bCreator === 'boolean' ? body.isB2bCreator : undefined;
  const b2bRole = body.b2bRole !== undefined ? normalizeSteckbriefMotto(body.b2bRole).slice(0, 100) : undefined;
  const b2bIcpAudience = body.b2bIcpAudience !== undefined ? normalizeSteckbriefMotto(body.b2bIcpAudience).slice(0, 140) : undefined;
  const parseOptionalInt = (raw: unknown, max: number): number | null | undefined => {
    if (raw === undefined) return undefined;
    if (raw === null || raw === '') return null;
    const n = Math.round(Number(raw));
    return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
  };
  const linkedinPostRateEur = parseOptionalInt(body.linkedinPostRateEur, 50_000);
  const linkedinFollowers = parseOptionalInt(body.linkedinFollowers, 50_000_000);

  const isTiktokShopModerator =
    typeof body.isTiktokShopModerator === 'boolean' ? body.isTiktokShopModerator : undefined;
  const tiktokShopHourlyRateEur = parseOptionalInt(body.tiktokShopHourlyRateEur, 5_000);
  const tiktokShopCommissionOpen =
    typeof body.tiktokShopCommissionOpen === 'boolean' ? body.tiktokShopCommissionOpen : undefined;
  const tiktokShopSetup: TikTokShopSetup | null | undefined =
    body.tiktokShopSetup === undefined
      ? undefined
      : body.tiktokShopSetup === null || body.tiktokShopSetup === ''
        ? null
        : normalizeTikTokShopSetup(body.tiktokShopSetup);
  const tiktokShopLanguages =
    body.tiktokShopLanguages !== undefined
      ? normalizeSteckbriefMotto(body.tiktokShopLanguages).slice(0, 120)
      : undefined;
  const tiktokShopNiches =
    body.tiktokShopNiches !== undefined
      ? normalizeSteckbriefMotto(body.tiktokShopNiches).slice(0, 160)
      : undefined;
  let tiktokShopShowreelUrl: string | null | undefined;
  if (body.tiktokShopShowreelUrl !== undefined) {
    const rawUrl = String(body.tiktokShopShowreelUrl || '').trim();
    if (!rawUrl) {
      tiktokShopShowreelUrl = null;
    } else {
      const normalizedUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
      const safe = safePortfolioUrl(normalizedUrl);
      if (!safe) {
        return NextResponse.json(
          { success: false, error: 'Bitte gib einen gültigen Link (https://…) für dein Showreel an.' },
          { status: 400 },
        );
      }
      tiktokShopShowreelUrl = safe.slice(0, 500);
    }
  }

  const hasB2bPatch =
    isB2bCreator !== undefined ||
    b2bRole !== undefined ||
    b2bIcpAudience !== undefined ||
    linkedinPostRateEur !== undefined ||
    linkedinFollowers !== undefined;

  const hasTikTokShopPatch =
    isTiktokShopModerator !== undefined ||
    tiktokShopHourlyRateEur !== undefined ||
    tiktokShopCommissionOpen !== undefined ||
    tiktokShopSetup !== undefined ||
    tiktokShopLanguages !== undefined ||
    tiktokShopNiches !== undefined ||
    tiktokShopShowreelUrl !== undefined;

  if (publicEnabled === undefined && motto === undefined && groups === undefined && !hasB2bPatch && !hasTikTokShopPatch) {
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

    let nextIsB2bCreator = isB2bCreator;
    let nextB2bRole: string | null | undefined = b2bRole;
    let nextB2bIcpAudience: string | null | undefined = b2bIcpAudience;
    let nextLinkedinPostRateEur: number | null | undefined = linkedinPostRateEur;
    let nextLinkedinFollowers: number | null | undefined = linkedinFollowers;

    if (hasB2bPatch) {
      try {
        const [b2bCur] = (await sql.query(
          `SELECT is_b2b_creator, b2b_role, b2b_icp_audience, linkedin_post_rate_eur, linkedin_followers
           FROM creator_profiles WHERE id = $1 LIMIT 1`,
          [creatorId],
        )) as unknown as Array<any>;
        nextIsB2bCreator = isB2bCreator ?? b2bCur?.is_b2b_creator === true;
        nextB2bRole = b2bRole !== undefined ? (b2bRole || null) : b2bCur?.b2b_role ?? null;
        nextB2bIcpAudience = b2bIcpAudience !== undefined ? (b2bIcpAudience || null) : b2bCur?.b2b_icp_audience ?? null;
        nextLinkedinPostRateEur = linkedinPostRateEur !== undefined ? linkedinPostRateEur : b2bCur?.linkedin_post_rate_eur ?? null;
        nextLinkedinFollowers = linkedinFollowers !== undefined ? linkedinFollowers : b2bCur?.linkedin_followers ?? null;
        await sql.query(
          `UPDATE creator_profiles
           SET is_b2b_creator = $2,
               b2b_role = $3,
               b2b_icp_audience = $4,
               linkedin_post_rate_eur = $5,
               linkedin_followers = $6,
               updated_at = now()
           WHERE id = $1`,
          [
            creatorId,
            nextIsB2bCreator,
            nextB2bRole,
            nextB2bIcpAudience,
            nextLinkedinPostRateEur,
            nextLinkedinFollowers,
          ],
        );
      } catch (b2bErr: any) {
        if (b2bErr?.code !== '42703') throw b2bErr;
      }
    }

    let nextIsTiktokShopModerator = isTiktokShopModerator;
    let nextTiktokShopHourlyRateEur: number | null | undefined = tiktokShopHourlyRateEur;
    let nextTiktokShopCommissionOpen = tiktokShopCommissionOpen;
    let nextTiktokShopSetup: TikTokShopSetup | null | undefined = tiktokShopSetup;
    let nextTiktokShopLanguages: string | null | undefined = tiktokShopLanguages;
    let nextTiktokShopNiches: string | null | undefined = tiktokShopNiches;
    let nextTiktokShopShowreelUrl: string | null | undefined = tiktokShopShowreelUrl;

    if (hasTikTokShopPatch) {
      try {
        const [tsmCur] = (await sql.query(
          `SELECT is_tiktok_shop_moderator, tiktok_shop_hourly_rate_eur, tiktok_shop_commission_open,
                  tiktok_shop_setup, tiktok_shop_languages, tiktok_shop_niches, tiktok_shop_showreel_url
           FROM creator_profiles WHERE id = $1 LIMIT 1`,
          [creatorId],
        )) as unknown as Array<any>;
        nextIsTiktokShopModerator = isTiktokShopModerator ?? tsmCur?.is_tiktok_shop_moderator === true;
        nextTiktokShopHourlyRateEur =
          tiktokShopHourlyRateEur !== undefined
            ? tiktokShopHourlyRateEur
            : tsmCur?.tiktok_shop_hourly_rate_eur != null
              ? Number(tsmCur.tiktok_shop_hourly_rate_eur)
              : null;
        nextTiktokShopCommissionOpen =
          tiktokShopCommissionOpen ?? tsmCur?.tiktok_shop_commission_open === true;
        nextTiktokShopSetup =
          tiktokShopSetup !== undefined
            ? tiktokShopSetup
            : normalizeTikTokShopSetup(tsmCur?.tiktok_shop_setup);
        nextTiktokShopLanguages =
          tiktokShopLanguages !== undefined ? (tiktokShopLanguages || null) : tsmCur?.tiktok_shop_languages ?? null;
        nextTiktokShopNiches =
          tiktokShopNiches !== undefined ? (tiktokShopNiches || null) : tsmCur?.tiktok_shop_niches ?? null;
        nextTiktokShopShowreelUrl =
          tiktokShopShowreelUrl !== undefined ? tiktokShopShowreelUrl : tsmCur?.tiktok_shop_showreel_url ?? null;

        await sql.query(
          `UPDATE creator_profiles
           SET is_tiktok_shop_moderator = $2,
               tiktok_shop_hourly_rate_eur = $3,
               tiktok_shop_commission_open = $4,
               tiktok_shop_setup = $5,
               tiktok_shop_languages = $6,
               tiktok_shop_niches = $7,
               tiktok_shop_showreel_url = $8,
               updated_at = now()
           WHERE id = $1`,
          [
            creatorId,
            nextIsTiktokShopModerator,
            nextTiktokShopHourlyRateEur,
            nextTiktokShopCommissionOpen,
            nextTiktokShopSetup,
            nextTiktokShopLanguages,
            nextTiktokShopNiches,
            nextTiktokShopShowreelUrl,
          ],
        );
      } catch (tsmErr: any) {
        if (tsmErr?.code !== '42703') throw tsmErr;
      }
    }

    return NextResponse.json({
      success: true,
      publicId: String(existing.public_id),
      publicSteckbriefEnabled: nextEnabled,
      steckbriefMotto: nextMotto || '',
      steckbriefGroups: nextGroups,
      isB2bCreator: nextIsB2bCreator,
      b2bRole: nextB2bRole ?? '',
      b2bIcpAudience: nextB2bIcpAudience ?? '',
      linkedinPostRateEur: nextLinkedinPostRateEur ?? null,
      linkedinFollowers: nextLinkedinFollowers ?? null,
      isTiktokShopModerator: nextIsTiktokShopModerator,
      tiktokShopHourlyRateEur: nextTiktokShopHourlyRateEur ?? null,
      tiktokShopCommissionOpen: nextTiktokShopCommissionOpen,
      tiktokShopSetup: nextTiktokShopSetup ?? null,
      tiktokShopLanguages: nextTiktokShopLanguages ?? '',
      tiktokShopNiches: nextTiktokShopNiches ?? '',
      tiktokShopShowreelUrl: nextTiktokShopShowreelUrl ?? '',
      publicUrl: nextEnabled ? `/c/${existing.public_id}` : null,
      message: nextEnabled
        ? 'Dein öffentlicher UGC VZ Steckbrief ist aktiv und teilbar.'
        : 'Steckbrief-Einstellungen gespeichert.',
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
