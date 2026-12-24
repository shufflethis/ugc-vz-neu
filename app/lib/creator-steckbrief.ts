import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { deriveVerificationLevel } from '@/app/lib/agent-verification';
import { getCategoryLabel, type CreatorCategoryId } from '@/app/lib/creator-taxonomy';
import { humanizeCreatorText, type PublicCreatorProfile } from '@/app/lib/creator-public';
import { dedupeSteckbriefGroups } from '@/app/lib/creator-display';

const CREATOR_PUBLIC_ID_RE = /^UGC-[A-F0-9]{10}$/;

const cleanTag = (value: string): string =>
  value
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);

export function normalizeSteckbriefGroups(raw: unknown): string[] {
  const items = Array.isArray(raw)
    ? raw.map((v) => String(v || ''))
    : typeof raw === 'string'
      ? raw.split(/[\n,;]+/)
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const cleaned = cleanTag(item);
    if (cleaned.length < 2) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= 10) break;
  }
  return out;
}

export function normalizeSteckbriefMotto(raw: unknown): string {
  return String(raw || '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

/**
 * Leitet sinnvolle "Meine Gruppen"-Chips ab, wenn der Creator noch keine eigenen
 * Gruppen gepflegt hat (z. B. aus 20er-Kategorien, Content-Stilen & Hauptthemen).
 */
export function deriveSteckbriefGroups(input: {
  explicitGroups?: string[] | null;
  categories?: string[] | null;
  approvedNiches?: string[] | null;
  formats?: string[] | null;
  topics?: string | null;
  city?: string | null;
}): string[] {
  const explicit = normalizeSteckbriefGroups(input.explicitGroups || []);
  if (explicit.length > 0) return explicit;

  const candidates: string[] = [];
  if (Array.isArray(input.categories)) candidates.push(...input.categories);
  if (Array.isArray(input.approvedNiches)) candidates.push(...input.approvedNiches.slice(0, 4));
  if (Array.isArray(input.formats)) {
    const formatMap: Record<string, string> = {
      talking_head: 'Talking Head',
      voiceover: 'Voiceover',
      unboxing: 'Unboxing',
      tutorial: 'Produktdemo & Tutorial',
      vorher_nachher: 'Vorher/Nachher',
      comedy: 'Humor & Storytelling',
      asmr: 'ASMR & Ästhetik',
    };
    for (const f of input.formats.slice(0, 3)) {
      candidates.push(formatMap[f.toLowerCase()] || f);
    }
  }
  if (candidates.length < 4 && input.topics) {
    const cleanTopics = humanizeCreatorText(input.topics)
      .split(/[,;•\n/]+/)
      .map((t) => cleanTag(t))
      .filter((t) => t.length >= 3 && t.length <= 36);
    candidates.push(...cleanTopics.slice(0, 5));
  }
  if (input.city && cleanTag(input.city).length >= 2 && candidates.length < 8) {
    candidates.push(`Creator aus ${cleanTag(input.city)}`);
  }

  return dedupeSteckbriefGroups(normalizeSteckbriefGroups(candidates)).slice(0, 8);
}

export async function loadPublicSteckbrief(
  publicId: string,
  options: { requirePublicOptIn?: boolean } = {},
): Promise<PublicCreatorProfile | null> {
  if (!CREATOR_PUBLIC_ID_RE.test(publicId) || !isDatabaseConfigured()) return null;

  const sql = getDatabase();
  let row: any = null;

  try {
    const rows = (await sql.query(
      `SELECT
         p.id,
         p.public_id,
         p.display_name,
         p.stage_name,
         p.city,
         p.country_code,
         p.topics,
         p.industries,
         p.preferred_content,
         p.equipment,
         p.special_traits,
         p.experience_since,
         p.rate_text,
         p.reach_text,
         p.pet_context,
         p.children_context,
         p.public_steckbrief_enabled,
         p.steckbrief_motto,
         p.steckbrief_groups,
         COALESCE(social.accounts, '[]'::json) AS socials,
         COALESCE(portfolio.items, '[]'::json) AS portfolio
       FROM creator_profiles p
       LEFT JOIN LATERAL (
         SELECT json_agg(json_build_object(
           'platform', a.platform,
           'handle', a.handle,
           'url', a.url,
           'verified', (a.verified_at IS NOT NULL)
         ) ORDER BY (a.verified_at IS NOT NULL) DESC, a.is_primary DESC, a.created_at) AS accounts
         FROM creator_social_accounts a
         WHERE a.creator_id = p.id
       ) social ON true
       LEFT JOIN LATERAL (
         SELECT json_agg(f.url ORDER BY f.sort_order, f.created_at) AS items
         FROM creator_portfolio_items f
         WHERE f.creator_id = p.id
       ) portfolio ON true
       WHERE p.public_id = $1 AND p.status = 'active'
       LIMIT 1`,
      [publicId],
    )) as unknown as Array<any>;
    row = rows[0] || null;
  } catch (err: any) {
    // Fallback fuer DBs vor Migration 018 (verified_at) oder 028 (steckbrief columns)
    if (err?.code !== '42703') throw err;
    const rows = (await sql.query(
      `SELECT
         p.id,
         p.public_id,
         p.display_name,
         p.stage_name,
         p.city,
         p.country_code,
         p.topics,
         p.industries,
         p.preferred_content,
         p.equipment,
         p.special_traits,
         p.experience_since,
         p.rate_text,
         p.reach_text,
         p.pet_context,
         p.children_context,
         COALESCE(social.accounts, '[]'::json) AS socials,
         COALESCE(portfolio.items, '[]'::json) AS portfolio
       FROM creator_profiles p
       LEFT JOIN LATERAL (
         SELECT json_agg(json_build_object(
           'platform', a.platform,
           'handle', a.handle,
           'url', a.url
         ) ORDER BY a.is_primary DESC, a.created_at) AS accounts
         FROM creator_social_accounts a
         WHERE a.creator_id = p.id
       ) social ON true
       LEFT JOIN LATERAL (
         SELECT json_agg(f.url ORDER BY f.sort_order, f.created_at) AS items
         FROM creator_portfolio_items f
         WHERE f.creator_id = p.id
       ) portfolio ON true
       WHERE p.public_id = $1 AND p.status = 'active'
       LIMIT 1`,
      [publicId],
    )) as unknown as Array<any>;
    row = rows[0] || null;
  }

  if (!row) return null;

  const publicEnabled = row.public_steckbrief_enabled === true;
  if (options.requirePublicOptIn && !publicEnabled) {
    return null;
  }

  const creatorId = String(row.id);

  // Best-effort enrichment: freigegebenes KI-Kurzprofil, 20er-Kategorien & abgeschlossene Jobs
  let approvedSummary: string | null = null;
  let approvedNiches: string[] = [];
  let contentStyle: PublicCreatorProfile['content_style'] = null;
  try {
    const aiRows = (await sql.query(
      `SELECT approved_summary, approved_niches, content_style
       FROM creator_ai_profiles
       WHERE creator_id = $1 AND status = 'approved'
       LIMIT 1`,
      [creatorId],
    )) as unknown as Array<any>;
    const ai = aiRows[0];
    if (ai) {
      approvedSummary = typeof ai.approved_summary === 'string' && ai.approved_summary.trim()
        ? ai.approved_summary.trim()
        : null;
      approvedNiches = Array.isArray(ai.approved_niches) ? ai.approved_niches.map(String) : [];
      if (ai.content_style && typeof ai.content_style === 'object') {
        contentStyle = {
          formats: Array.isArray(ai.content_style.formats) ? ai.content_style.formats.map(String) : [],
          tone: String(ai.content_style.tone || ''),
          setting: String(ai.content_style.setting || ''),
          productionQuality: String(ai.content_style.productionQuality || ''),
        };
      }
    }
  } catch {
    // creator_ai_profiles optional
  }

  let categories: string[] = [];
  try {
    const catRows = (await sql.query(
      `SELECT primary_category, secondary_categories
       FROM creator_profiles
       WHERE id = $1
       LIMIT 1`,
      [creatorId],
    )) as unknown as Array<{ primary_category?: string | null; secondary_categories?: string[] | null }>;
    const catRow = catRows[0];
    if (catRow) {
      const catIds = [
        ...(catRow.primary_category ? [catRow.primary_category] : []),
        ...(Array.isArray(catRow.secondary_categories) ? catRow.secondary_categories : []),
      ];
      categories = Array.from(
        new Set(
          catIds
            .map((id) => getCategoryLabel(id as CreatorCategoryId))
            .filter((label): label is string => Boolean(label)),
        ),
      );
    }
  } catch {
    // primary_category / secondary_categories optional (pre-023)
  }

  let completedJobsCount = 0;
  try {
    const jobRows = (await sql.query(
      `SELECT count(*)::int AS cnt
       FROM brand_campaign_submissions
       WHERE creator_id = $1 AND status = 'approved'`,
      [creatorId],
    )) as unknown as Array<{ cnt: number }>;
    completedJobsCount = Number(jobRows[0]?.cnt) || 0;
  } catch {
    // brand_campaign_submissions optional
  }

  let b2b: {
    is_b2b_creator: boolean;
    b2b_role: string | null;
    b2b_icp_audience: string | null;
    linkedin_post_rate_eur: number | null;
    linkedin_followers: number | null;
  } = {
    is_b2b_creator: false,
    b2b_role: null,
    b2b_icp_audience: null,
    linkedin_post_rate_eur: null,
    linkedin_followers: null,
  };
  try {
    const b2bRows = (await sql.query(
      `SELECT is_b2b_creator, b2b_role, b2b_icp_audience, linkedin_post_rate_eur, linkedin_followers
       FROM creator_profiles
       WHERE id = $1
       LIMIT 1`,
      [creatorId],
    )) as unknown as Array<any>;
    if (b2bRows[0]) {
      b2b = {
        is_b2b_creator: b2bRows[0].is_b2b_creator === true,
        b2b_role: b2bRows[0].b2b_role || null,
        b2b_icp_audience: b2bRows[0].b2b_icp_audience || null,
        linkedin_post_rate_eur: b2bRows[0].linkedin_post_rate_eur != null ? Number(b2bRows[0].linkedin_post_rate_eur) : null,
        linkedin_followers: b2bRows[0].linkedin_followers != null ? Number(b2bRows[0].linkedin_followers) : null,
      };
    }
  } catch {
    // Migration 029 optional
  }

  let tiktokShop: {
    is_tiktok_shop_moderator: boolean;
    tiktok_shop_hourly_rate_eur: number | null;
    tiktok_shop_commission_open: boolean;
    tiktok_shop_setup: import('@/app/lib/creator-public').TikTokShopSetup | null;
    tiktok_shop_languages: string | null;
    tiktok_shop_niches: string | null;
    tiktok_shop_showreel_url: string | null;
  } = {
    is_tiktok_shop_moderator: false,
    tiktok_shop_hourly_rate_eur: null,
    tiktok_shop_commission_open: false,
    tiktok_shop_setup: null,
    tiktok_shop_languages: null,
    tiktok_shop_niches: null,
    tiktok_shop_showreel_url: null,
  };
  try {
    const tsmRows = (await sql.query(
      `SELECT is_tiktok_shop_moderator, tiktok_shop_hourly_rate_eur, tiktok_shop_commission_open,
              tiktok_shop_setup, tiktok_shop_languages, tiktok_shop_niches, tiktok_shop_showreel_url
       FROM creator_profiles
       WHERE id = $1
       LIMIT 1`,
      [creatorId],
    )) as unknown as Array<any>;
    if (tsmRows[0]) {
      const rawSetup = String(tsmRows[0].tiktok_shop_setup || '').trim().toLowerCase();
      tiktokShop = {
        is_tiktok_shop_moderator: tsmRows[0].is_tiktok_shop_moderator === true,
        tiktok_shop_hourly_rate_eur:
          tsmRows[0].tiktok_shop_hourly_rate_eur != null ? Number(tsmRows[0].tiktok_shop_hourly_rate_eur) : null,
        tiktok_shop_commission_open: tsmRows[0].tiktok_shop_commission_open === true,
        tiktok_shop_setup:
          rawSetup === 'remote' || rawSetup === 'studio' || rawSetup === 'both' ? rawSetup : null,
        tiktok_shop_languages: tsmRows[0].tiktok_shop_languages || null,
        tiktok_shop_niches: tsmRows[0].tiktok_shop_niches || null,
        tiktok_shop_showreel_url: tsmRows[0].tiktok_shop_showreel_url || null,
      };
    }
  } catch {
    // Migration 036 optional
  }

  const socials = (typeof row.socials === 'string' ? JSON.parse(row.socials) : row.socials || []) as Array<{
    platform: string;
    url: string;
    handle?: string;
    verified?: boolean;
  }>;
  const portfolio = (typeof row.portfolio === 'string' ? JSON.parse(row.portfolio) : row.portfolio || []) as string[];

  const verification = deriveVerificationLevel({
    portfolioCount: Array.isArray(portfolio) ? portfolio.length : 0,
    socialCount: Array.isArray(socials) ? socials.length : 0,
  });

  const explicitGroups = Array.isArray(row.steckbrief_groups) ? row.steckbrief_groups.map(String) : [];
  const groups = deriveSteckbriefGroups({
    explicitGroups,
    categories,
    approvedNiches,
    formats: contentStyle?.formats,
    topics: row.topics,
    city: row.city,
  });

  return {
    public_id: String(row.public_id),
    display_name: String(row.display_name || 'Creator'),
    stage_name: row.stage_name || null,
    city: row.city || null,
    country_code: row.country_code || null,
    topics: row.topics || null,
    industries: row.industries || null,
    preferred_content: row.preferred_content || null,
    equipment: row.equipment || null,
    special_traits: row.special_traits || null,
    experience_since: row.experience_since || null,
    rate_text: row.rate_text || null,
    reach_text: row.reach_text || null,
    pet_context: row.pet_context || null,
    children_context: row.children_context || null,
    steckbrief_motto: row.steckbrief_motto || null,
    steckbrief_groups: groups,
    public_steckbrief_enabled: publicEnabled,
    is_b2b_creator: b2b.is_b2b_creator,
    b2b_role: b2b.b2b_role,
    b2b_icp_audience: b2b.b2b_icp_audience,
    linkedin_post_rate_eur: b2b.linkedin_post_rate_eur,
    linkedin_followers: b2b.linkedin_followers,
    ...tiktokShop,
    approved_summary: approvedSummary,
    categories,
    content_style: contentStyle,
    completed_jobs_count: completedJobsCount,
    avatar_url: `/api/avatar/${encodeURIComponent(String(row.public_id))}`,
    socials: Array.isArray(socials) ? socials : [],
    portfolio: Array.isArray(portfolio) ? portfolio : [],
    humanVerification: { level: verification.level, name: verification.name },
  };
}
