import crypto from 'node:crypto';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { getInternalSearchToken } from '@/app/lib/internal-search-token';
import { deriveVerificationLevel, VERIFICATION_LEVELS } from './agent-verification';
import { CREATOR_STYLE_OPTIONS, CREATOR_TAXONOMY } from './creator-taxonomy';

const CREATOR_PUBLIC_ID_RE = /^UGC-[A-F0-9]{10}$/;

function gatewayError(code: string, message: string) {
  const error: any = new Error(message);
  error.code = code;
  return error;
}

// ---------- Lifecycle (pure, testbar) ----------
// Zwei Quellen fuer email_events.event_type bei audience='brand':
// 1) Sendezeitpunkt (app/api/submit-request/route.ts persistInitialDelivery,
//    DeliveryResult['status']): unpraefigiert -- 'queued' | 'failed' |
//    'not_configured'. 'failed' und 'not_configured' sind beides
//    Sende-Fehlschlaege ohne Aussicht auf einen spaeteren Webhook (bei
//    'not_configured' wurde nie ein Versand versucht) und zaehlen deshalb als
//    Failure. 'queued' ist kein Failure/Completed-Event und faellt bewusst
//    durch auf den 'working'-Zweig unten.
// 2) Resend-Webhook (app/api/webhooks/resend/route.ts persistEmailEvent):
//    praefigiert mit 'email.'.
const FAILURE_EVENTS = new Set(['failed', 'not_configured', 'email.bounced', 'email.failed', 'email.suppressed']);
const COMPLETED_EVENTS = new Set(['email.delivered']);
const STALE_MS = 48 * 60 * 60 * 1000;

export function mapOutreachState(input: { createdAt: string; brandEvents: string[]; now: Date }): 'submitted' | 'working' | 'completed' | 'failed' {
  const { brandEvents } = input;
  if (brandEvents.some((e) => FAILURE_EVENTS.has(e))) return 'failed';
  if (brandEvents.some((e) => COMPLETED_EVENTS.has(e))) return 'completed';
  const age = input.now.getTime() - new Date(input.createdAt).getTime();
  if (brandEvents.length > 0) return 'working';
  return age > STALE_MS ? 'failed' : 'submitted';
}

// ---------- Kanonischer Hash (AP2-Vorbereitung) ----------
// Sortiert nur Top-Level-Keys. Payloads, die ueber diese Funktion gehasht
// werden (lead_agent_events.payload), muessen deshalb flach bleiben -- keine
// verschachtelten Objekte, nur Primitives/Arrays als Werte. Arrays sind davon
// nicht betroffen, weil Object.keys() auf einem Array ohnehin aufsteigend
// sortierte Indizes liefert.
export function canonicalHash(value: unknown): string {
  const canonical = JSON.stringify(value, Object.keys(value as object).sort());
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

// ---------- searchCreators ----------
type SearchCreatorsParams = {
  query: string;
  maxResults?: number;
  humanVerificationLevelMin?: number;
  city?: string;
  topics?: string[];
};

type SearchCreatorsCtx = { origin: string; requestId: string };

type PublicCreatorResult = {
  id: string;
  name: string;
  reach: string;
  totalReach: number;
  networks: string[];
  priceRange: string;
  city: string;
  categories?: string[];
  matchReason?: string;
  humanVerification: { level: 0 | 1; name: string };
};

export async function searchCreators(params: SearchCreatorsParams, ctx: SearchCreatorsCtx) {
  const response = await fetch(`${ctx.origin}/api/search`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Request-ID': ctx.requestId,
      'X-Search-Source': 'agent',
      'X-Internal-Search-Token': getInternalSearchToken(),
    },
    // city/topics/humanVerificationLevelMin filtert /api/search selbst, VOR seiner 24er-Kappung.
    body: JSON.stringify({
      query: params.query,
      city: params.city,
      topics: params.topics,
      ...(params.humanVerificationLevelMin !== undefined
        ? { humanVerificationLevelMin: params.humanVerificationLevelMin }
        : {}),
    }),
  });

  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || data.error || 'Creator search failed');
  }

  const rawCreators: any[] = Array.isArray(data.creators) ? data.creators : [];
  // Niemals andere Felder aus der Such-API durchreichen als die hier gelisteten.
  let enriched: Array<PublicCreatorResult & { __topics: string }> = rawCreators.map((creator) => ({
    id: String(creator.id),
    name: creator.name,
    reach: creator.reach,
    totalReach: creator.totalReach,
    networks: creator.networks || [],
    priceRange: creator.priceRange || '',
    city: '',
    ...(Array.isArray(creator.categories) && creator.categories.length
      ? { categories: creator.categories.map(String) }
      : {}),
    ...(typeof creator.matchReason === 'string' && creator.matchReason
      ? { matchReason: creator.matchReason }
      : {}),
    humanVerification: { level: 0, name: VERIFICATION_LEVELS[0].name },
    __topics: '',
  }));

  if (enriched.length) {
    const sql = getDatabase();
    const ids = enriched.map((c) => c.id);
    // Dynamische Platzhalter statt ANY($1) -- gleiches Muster wie
    // app/api/submit-request/route.ts:337 (fetchSelectedCreators), das
    // einzige im Repo bereits gegen die echte Neon-Verbindung erprobte
    // Mehrfach-ID-Query-Muster.
    const placeholders = ids.map((_, index) => `$${index + 1}`).join(', ');
    const rows = await sql.query(
      `SELECT
         p.public_id,
         p.city,
         p.topics,
         p.total_reach,
         COALESCE(portfolio.cnt, 0) AS portfolio_count,
         COALESCE(social.cnt, 0) AS social_count
       FROM creator_profiles p
       LEFT JOIN LATERAL (
         SELECT count(*)::int AS cnt FROM creator_portfolio_items WHERE creator_id = p.id
       ) portfolio ON true
       LEFT JOIN LATERAL (
         SELECT count(*)::int AS cnt FROM creator_social_accounts WHERE creator_id = p.id
       ) social ON true
       WHERE p.public_id IN (${placeholders}) AND p.status = 'active'`,
      ids,
    );

    const byId = new Map((rows as any[]).map((row) => [String(row.public_id), row]));
    enriched = enriched
      .filter((creator) => byId.has(creator.id))
      .map((creator) => {
        const row = byId.get(creator.id);
        const verification = deriveVerificationLevel({
          portfolioCount: Number(row.portfolio_count) || 0,
          socialCount: Number(row.social_count) || 0,
        });
        return {
          ...creator,
          // /api/search entfernt totalReach aus finalCreators (siehe dortiges
          // finalCreators-Mapping) -- die kanonische Zahl kommt deshalb aus
          // creator_profiles statt aus der Such-API-Antwort.
          totalReach: Number(row.total_reach) || 0,
          city: String(row.city || ''),
          __topics: String(row.topics || ''),
          humanVerification: { level: verification.level, name: verification.name },
        };
      });
  }

  const filtered = enriched.filter((creator) => {
    if (params.city && !creator.city.toLowerCase().includes(params.city.toLowerCase())) return false;
    if (params.topics && params.topics.length) {
      const topicsLower = creator.__topics.toLowerCase();
      if (!params.topics.some((topic) => topicsLower.includes(topic.toLowerCase()))) return false;
    }
    if (params.humanVerificationLevelMin !== undefined && creator.humanVerification.level < params.humanVerificationLevelMin) {
      return false;
    }
    return true;
  });

  const rawMax = Number(params.maxResults);
  const maxResults = Number.isFinite(rawMax) ? Math.min(Math.max(rawMax, 1), 24) : 6;
  const creators: PublicCreatorResult[] = filtered.slice(0, maxResults).map(({ __topics, ...rest }) => rest);

  // Regressions-Fix (Re-Review nach Blocker 1c): totalCount hat zwei Faelle.
  // Ohne aktive Post-Filter (city/topics/humanVerificationLevelMin) ist
  // `filtered` nur um inaktive/status<>'active'-Profile bereinigt, aber
  // `enriched`/`rawCreators` selbst kommt bereits GEKAPPT aus /api/search
  // (dessen eigenes internes Limit) -- filtered.length waere dann ein
  // Nachkapp-Wert, nicht die tatsaechliche Gesamttrefferzahl. Deshalb in
  // diesem Fall data.totalCount von /api/search selbst uebernehmen (Fallback
  // auf filtered.length, falls das Feld dort fehlen sollte). MIT aktivem
  // Post-Filter ist ein Vor-Kapp-Wert dagegen falsch, weil sich der Filter
  // nur auf die bereits gekappte Kandidatenmenge anwenden laesst -- dort
  // bleibt filtered.length die einzig korrekte Zahl.
  const hasActiveFilter = Boolean(params.city) || Boolean(params.topics && params.topics.length) || params.humanVerificationLevelMin !== undefined;
  const totalCount = hasActiveFilter ? filtered.length : Number.isFinite(Number(data.totalCount)) ? Number(data.totalCount) : filtered.length;

  return {
    query: params.query,
    totalCount,
    returnedCount: creators.length,
    creators,
    // Text fuer das aufrufende Sprachmodell: mehrere Creator zeigen und am Ende
    // zur Kontaktanfrage fuehren (sonst endet der Dialog nach der Trefferliste).
    hint: [
      'If your client shows this result as a selectable list with a request form, add only a one-line summary and let the user pick there. Otherwise present the top 3-5 creators as a short comparison (name, city, rate, why they fit) - never just one.',
      params.city && creators.length < 3
        ? `Only ${creators.length} creator(s) list "${params.city}" as their city. Most creators list no city and UGC is usually produced remotely - search again without city and add those as remote options.`
        : '',
      'Then close by offering to start a campaign or contact them: ask which creators the user wants and for their brand name and e-mail, then call request_outreach with all chosen creator IDs at once (up to 10; a message containing [Name] is personalised per creator).',
      'UGC VZ has no subscription and 0% fee for creators: pure fixed-price video campaigns without affiliate have 0 EUR platform fee (direct settlement, no upfront reservation); pay-per-view, hybrid, retainer, affiliate & barter have a 149 EUR net flat fee up to 1,000 EUR volume and 15% included above 1,000 EUR. Use estimate_campaign_cost for live budget calculations. See https://ugc-vz.de/preise and https://ugc-vz.de/llms.txt.',
    ].filter(Boolean).join(' '),
  };
}

// ---------- getCreator ----------
export async function getCreator(publicId: string) {
  if (!CREATOR_PUBLIC_ID_RE.test(publicId)) {
    throw gatewayError('invalid_public_id', 'Creator-ID hat ein ungueltiges Format');
  }

  const sql = getDatabase();
  let row: any = null;
  try {
    const rows = await sql.query(
      `SELECT
         p.id,
         p.public_id,
         p.display_name,
         p.stage_name,
         p.city,
         p.country_code,
         p.gender,
         p.topics,
         p.industries,
         p.preferred_content,
         p.equipment,
         p.special_traits,
         p.experience_since,
         p.rate_text,
         p.reach_text,
         p.total_reach,
         p.profile_image_url,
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
    );
    row = (rows as any[])[0] || null;
  } catch (err: any) {
    if (err?.code !== '42703') throw err;
    const rows = await sql.query(
      `SELECT
         p.id,
         p.public_id,
         p.display_name,
         p.stage_name,
         p.city,
         p.country_code,
         p.gender,
         p.topics,
         p.industries,
         p.preferred_content,
         p.equipment,
         p.special_traits,
         p.experience_since,
         p.rate_text,
         p.reach_text,
         p.total_reach,
         p.profile_image_url,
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
    );
    row = (rows as any[])[0] || null;
  }

  if (!row) {
    throw gatewayError('not_found', 'Creator-Profil nicht gefunden');
  }

  const socials = typeof row.socials === 'string' ? JSON.parse(row.socials) : row.socials || [];
  const portfolio = typeof row.portfolio === 'string' ? JSON.parse(row.portfolio) : row.portfolio || [];

  const verification = deriveVerificationLevel({
    portfolioCount: Array.isArray(portfolio) ? portfolio.length : 0,
    socialCount: Array.isArray(socials) ? socials.length : 0,
  });

  // Best-effort Steckbrief-Anreicherung (niemals private Kontaktdaten!)
  const { deriveSteckbriefGroups } = await import('@/app/lib/creator-steckbrief');
  const { getCategoryLabel } = await import('@/app/lib/creator-taxonomy');

  let approvedSummary: string | null = null;
  let approvedNiches: string[] = [];
  let contentStyle: { formats: string[]; tone: string; setting: string; productionQuality: string } | null = null;
  let categories: string[] = [];
  let completedJobsCount = 0;

  if (row.id) {
    try {
      const aiRows = (await sql.query(
        `SELECT approved_summary, approved_niches, content_style
         FROM creator_ai_profiles
         WHERE creator_id = $1 AND status = 'approved'
         LIMIT 1`,
        [row.id],
      )) as any[];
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
      // optional table
    }
    try {
      const catRows = (await sql.query(
        `SELECT primary_category, secondary_categories FROM creator_profiles WHERE id = $1 LIMIT 1`,
        [row.id],
      )) as Array<{ primary_category?: string | null; secondary_categories?: string[] | null }>;
      const catRow = catRows[0];
      if (catRow) {
        const catIds = [
          ...(catRow.primary_category ? [catRow.primary_category] : []),
          ...(Array.isArray(catRow.secondary_categories) ? catRow.secondary_categories : []),
        ];
        categories = Array.from(new Set(catIds.map((id) => getCategoryLabel(id as any)).filter(Boolean)));
      }
    } catch {
      // optional columns (pre-023)
    }
    try {
      const jobRows = (await sql.query(
        `SELECT count(*)::int AS cnt FROM brand_campaign_submissions WHERE creator_id = $1 AND status = 'approved'`,
        [row.id],
      )) as Array<{ cnt: number }>;
      completedJobsCount = Number(jobRows[0]?.cnt) || 0;
    } catch {
      // optional table
    }
  }

  let b2bFields = {
    is_b2b_creator: false,
    b2b_role: null as string | null,
    b2b_icp_audience: null as string | null,
    linkedin_post_rate_eur: null as number | null,
    linkedin_followers: null as number | null,
  };
  if (row.id) {
    try {
      const b2bRows = (await sql.query(
        `SELECT is_b2b_creator, b2b_role, b2b_icp_audience, linkedin_post_rate_eur, linkedin_followers
         FROM creator_profiles WHERE id = $1 LIMIT 1`,
        [row.id],
      )) as Array<any>;
      if (b2bRows[0]) {
        b2bFields = {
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
  }

  let tiktokShopFields = {
    is_tiktok_shop_moderator: false,
    tiktok_shop_hourly_rate_eur: null as number | null,
    tiktok_shop_commission_open: false,
    tiktok_shop_setup: null as 'remote' | 'studio' | 'both' | null,
    tiktok_shop_languages: null as string | null,
    tiktok_shop_niches: null as string | null,
    tiktok_shop_showreel_url: null as string | null,
  };
  if (row.id) {
    try {
      const tsmRows = (await sql.query(
        `SELECT is_tiktok_shop_moderator, tiktok_shop_hourly_rate_eur, tiktok_shop_commission_open,
                tiktok_shop_setup, tiktok_shop_languages, tiktok_shop_niches, tiktok_shop_showreel_url
         FROM creator_profiles WHERE id = $1 LIMIT 1`,
        [row.id],
      )) as Array<any>;
      if (tsmRows[0]) {
        const rawSetup = String(tsmRows[0].tiktok_shop_setup || '').trim().toLowerCase();
        tiktokShopFields = {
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
  }

  const steckbriefGroups = deriveSteckbriefGroups({
    explicitGroups: Array.isArray(row.steckbrief_groups) ? row.steckbrief_groups.map(String) : [],
    categories,
    approvedNiches,
    formats: contentStyle?.formats,
    topics: row.topics,
    city: row.city,
  });

  // Ausdruecklich nicht: legal_name, birth_year, import_key, alles aus
  // creator_private_contacts -- diese Tabelle wird von dieser Funktion nicht
  // gelesen.
  return {
    public_id: row.public_id,
    display_name: row.display_name,
    stage_name: row.stage_name,
    city: row.city,
    country_code: row.country_code,
    gender: row.gender,
    topics: row.topics,
    industries: row.industries,
    preferred_content: row.preferred_content,
    equipment: row.equipment,
    special_traits: row.special_traits,
    experience_since: row.experience_since,
    rate_text: row.rate_text,
    reach_text: row.reach_text,
    total_reach: row.total_reach,
    profile_image_url: row.profile_image_url,
    pet_context: row.pet_context ?? null,
    children_context: row.children_context ?? null,
    steckbrief_motto: row.steckbrief_motto ?? null,
    steckbrief_groups: steckbriefGroups,
    public_steckbrief_enabled: row.public_steckbrief_enabled === true,
    ...b2bFields,
    ...tiktokShopFields,
    approved_summary: approvedSummary,
    categories,
    content_style: contentStyle,
    completed_jobs_count: completedJobsCount,
    avatar_url: `/api/avatar/${encodeURIComponent(String(row.public_id))}`,
    socials,
    portfolio,
    humanVerification: { level: verification.level, name: verification.name },
  };
}

// ---------- mapFlatOutreachParams ----------
// Blocker 1b (Fix-Wave-Review): die A2A-Card wirbt fuer
// /api/agent-schemas/request_outreach.json (MCP-foermig, flach):
// {name, email, message?, search_query?, creator_public_ids}.
// ugc.submit_creator_request akzeptierte bisher nur die verschachtelte Form
// {creatorIds, clientInfo:{...}}. Reine Mapping-Funktion (kein I/O), damit
// sie env-frei in scripts/validate-agent-layer.ts pruefbar ist. Greift nur,
// wenn creator_public_ids vorhanden UND creatorIds abwesend ist -- die
// bestehende verschachtelte Form gewinnt sonst unveraendert (kein
// stillschweigendes Ueberschreiben, falls ein Aufrufer beide Formen mischt).
export function mapFlatOutreachParams(
  params: any,
): { creatorIds: unknown; clientInfo: Record<string, unknown> } | null {
  if (!params || typeof params !== 'object') return null;
  if (params.creatorIds !== undefined) return null;
  if (!Array.isArray(params.creator_public_ids)) return null;

  return {
    creatorIds: params.creator_public_ids,
    clientInfo: {
      name: params.name,
      email: params.email,
      message: params.message,
      searchQuery: params.search_query,
    },
  };
}

// ---------- requestOutreach ----------
type RequestOutreachParams = {
  creatorPublicIds: string[];
  brand: { name: string; email: string; message?: string; searchQuery?: string };
};

// client: User-Agent des aufrufenden Agenten (z. B. "openai-mcp/1.0.0"). Vom
// Client frei waehlbar, also nur ein Hinweis fuer die interne Zuordnung.
type RequestOutreachCtx = { origin: string; protocol: 'mcp' | 'a2a' | 'rest'; client?: string | null };

// Datengeneratoren (z. B. "Toucan-Datagen/1.0") spielen den Server mit
// erfundenen Brands durch: jede Anfrage kostet eine interne Mail und einen
// Bounce. Lesen duerfen sie, echte Anfragen ausloesen nicht.
const SYNTHETIC_CLIENT_RE = /datagen/i;

export async function requestOutreach(params: RequestOutreachParams, ctx: RequestOutreachCtx): Promise<{ requestId: string; note?: string }> {
  if (ctx.client && SYNTHETIC_CLIENT_RE.test(ctx.client)) {
    throw gatewayError(
      'synthetic_client_not_allowed',
      'request_outreach triggers real e-mails to real people and is not available to data-generation or test clients. Searching and reading profiles remains allowed. Genuine requests: https://ugc-vz.de/brands or hi@ugc-vz.de.',
    );
  }
  // Gleiche Deckelung wie app/a2a/route.ts:271 (submitCreatorRequest).
  const creatorPublicIds = (Array.isArray(params.creatorPublicIds) ? params.creatorPublicIds : []).slice(0, 10);
  if (!creatorPublicIds.length || creatorPublicIds.some((id) => !CREATOR_PUBLIC_ID_RE.test(id))) {
    throw gatewayError('invalid_creator_public_ids', 'creatorPublicIds muss 1-10 gueltige UGC-IDs enthalten');
  }

  const sourcePath = ctx.protocol === 'mcp' ? '/api/mcp' : ctx.protocol === 'rest' ? '/api/v1' : '/a2a';
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Referer: `${ctx.origin}/brands?source=${ctx.protocol}`,
  };
  if (process.env.SUBMIT_REQUEST_API_KEY) {
    headers['x-api-key'] = process.env.SUBMIT_REQUEST_API_KEY;
  }

  // Gleiche Feldlaengen wie app/a2a/route.ts:298-301 (submitCreatorRequest).
  const brandName = String(params.brand.name || '').slice(0, 100);
  const brandEmail = String(params.brand.email || '').slice(0, 120);
  const defaultMessage = `${ctx.protocol.toUpperCase()} Agent Anfrage ueber UGC VZ`;
  const brandMessageForApi = String(params.brand.message || defaultMessage).slice(0, 1000);
  const brandSearchQuery = String(params.brand.searchQuery || '').slice(0, 500);

  const response = await fetch(`${ctx.origin}/api/submit-request`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      creatorIds: creatorPublicIds,
      clientInfo: {
        name: brandName,
        email: brandEmail,
        message: brandMessageForApi,
        searchQuery: brandSearchQuery,
        sourcePath,
        // Landet in brand_leads.source_url und als "Quelle" in interner Mail + Slack.
        sourceUrl: `${ctx.origin}${sourcePath}${ctx.client ? `?client=${encodeURIComponent(ctx.client.slice(0, 200))}` : ''}`,
      },
    }),
  });

  const data = await response.json();
  if (!response.ok || !data.success) {
    // Gate-Ablehnungen (unlock_required, email_undeliverable) mit Code und
    // erklaerender Nachricht an Agenten durchreichen.
    if (data.code) throw gatewayError(String(data.code), String(data.message_en || data.message || data.error));
    throw new Error(data.error || data.message || 'Submit request failed');
  }

  const leadId = String(data.leadId);
  const agentRequestId = `${ctx.protocol}_${leadId}`;

  // Kanonisches Brief-Objekt ohne E-Mail-Adresse im Klartext -- die E-Mail
  // fliesst nur als sha256-Hash in das unveraenderliche Log.
  const payload = {
    requestId: leadId,
    protocol: ctx.protocol,
    creatorPublicIds: [...creatorPublicIds].sort(),
    brandName,
    brandEmailHash: crypto.createHash('sha256').update(brandEmail.toLowerCase()).digest('hex'),
    message: params.brand.message ? brandMessageForApi : null,
    searchQuery: params.brand.searchQuery ? brandSearchQuery : null,
  };
  const payloadHash = canonicalHash(payload);

  if (isDatabaseConfigured()) {
    try {
      const sql = getDatabase();
      await sql.query(
        `UPDATE brand_leads SET agent_request_id = $2, brief_hash = $3 WHERE public_id = $1`,
        [leadId, agentRequestId, payloadHash],
      );
      await sql.query(
        `INSERT INTO lead_agent_events (lead_id, event_type, payload, payload_hash)
         SELECT id, 'outreach.submitted', $2::jsonb, $3
         FROM brand_leads WHERE public_id = $1`,
        [leadId, JSON.stringify(payload), payloadHash],
      );
    } catch (error) {
      // Additiv: das Metadaten-Log darf den erfolgreich erstellten Lead nicht
      // rueckwirkend zu einem Fehlschlag machen.
      console.error(`[${agentRequestId}] Konnte Agent-Layer-Metadaten nicht persistieren`, error);
    }
  }

  // Reines Affiliate-Angebot: angenommen, aber ohne Creator-Kontakt (siehe isUnpaidOffer).
  if (data.heldForReview) {
    return {
      requestId: leadId,
      note: 'Held for personal review: the message offers only affiliate/commission/product-for-video terms without a fee. UGC VZ creators work for a fee, so no creator was contacted and no contact details are sent. The brand receives an e-mail with a link to book a short call with UGC VZ to set up a model together (e.g. fixed fee per video plus affiliate on top): https://book.agentifizierung.de/gorden/intro-call. Tell the user exactly this.',
    };
  }
  return { requestId: leadId };
}

// ---------- getOutreachStatus ----------
type OutreachStatus = {
  requestId: string;
  state: 'submitted' | 'working' | 'completed' | 'failed';
  submittedAt: string;
  updatedAt: string;
};

export async function getOutreachStatus(requestId: string): Promise<OutreachStatus> {
  const sql = getDatabase();
  const leadRows = await sql.query(
    `SELECT id, created_at, updated_at FROM brand_leads WHERE public_id = $1 LIMIT 1`,
    [requestId],
  );
  const lead = (leadRows as any[])[0];
  if (!lead) {
    throw gatewayError('not_found', 'Keine Anfrage mit dieser requestId gefunden');
  }

  const eventRows = await sql.query(
    `SELECT event_type FROM email_events WHERE lead_id = $1 AND audience = 'brand' ORDER BY occurred_at ASC`,
    [lead.id],
  );
  const brandEvents = (eventRows as any[]).map((row) => String(row.event_type));

  const createdAtIso = new Date(lead.created_at).toISOString();
  const state = mapOutreachState({ createdAt: createdAtIso, brandEvents, now: new Date() });

  // Kein DESC im Index (lead_id, occurred_at) -- deshalb hier explizit sortieren.
  const lastLoggedRows = await sql.query(
    `SELECT payload FROM lead_agent_events
     WHERE lead_id = $1 AND event_type = 'status.observed'
     ORDER BY occurred_at DESC
     LIMIT 1`,
    [lead.id],
  );
  const lastLoggedRow = (lastLoggedRows as any[])[0];
  const lastLoggedPayload = lastLoggedRow
    ? (typeof lastLoggedRow.payload === 'string' ? JSON.parse(lastLoggedRow.payload) : lastLoggedRow.payload)
    : null;

  if (!lastLoggedPayload || lastLoggedPayload.state !== state) {
    const payload = { requestId, state };
    const payloadHash = canonicalHash(payload);
    try {
      await sql.query(
        `INSERT INTO lead_agent_events (lead_id, event_type, payload, payload_hash) VALUES ($1, 'status.observed', $2::jsonb, $3)`,
        [lead.id, JSON.stringify(payload), payloadHash],
      );
    } catch (error) {
      console.error(`[${requestId}] Konnte status.observed nicht loggen`, error);
    }
  }

  return {
    requestId,
    state,
    submittedAt: createdAtIso,
    updatedAt: new Date(lead.updated_at).toISOString(),
  };
}

// ---------- getVocab ----------
const VOCAB_TTL_MS = 60 * 60 * 1000;
let vocabCache: { data: Record<string, unknown>; expiresAt: number } | null = null;

function splitFreeText(value: unknown): string[] {
  return String(value || '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function topN(counts: Map<string, number>, n: number): string[] {
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([value]) => value);
}

export async function getVocab() {
  const now = Date.now();
  if (vocabCache && vocabCache.expiresAt > now) {
    return vocabCache.data;
  }

  const sql = getDatabase();
  const rows = await sql.query(
    `SELECT city FROM creator_profiles WHERE status = 'active'`,
  );

  const cityCounts = new Map<string, number>();

  for (const row of rows as any[]) {
    const city = String(row.city || '').trim();
    if (city && city.length >= 2 && city.length <= 50 && !/^(?:etc\.?|noch keine|\.{2,})$/i.test(city)) {
      cityCounts.set(city, (cityCounts.get(city) || 0) + 1);
    }
  }

  const categories = CREATOR_TAXONOMY.map((cat) => ({
    id: cat.id,
    label: cat.label,
    synonyms: cat.synonyms.slice(0, 12),
  }));

  const data = {
    categories,
    topics: CREATOR_TAXONOMY.map((cat) => cat.label),
    industries: CREATOR_TAXONOMY.map((cat) => cat.label),
    styles: CREATOR_STYLE_OPTIONS.map((style) => ({ id: style.id, label: style.label })),
    cities: topN(cityCounts, 100),
    humanVerificationLevels: VERIFICATION_LEVELS,
    pricing: 'Konto kostenlos, kein Abo, 0 % für Creator. Reine Festpreis-Videos ohne Affiliate: 0 € Plattformgebühr (Direktvermittlung, keine Vorkasse); Pay-per-View, Hybrid, Retainer, Affiliate & Barter: 149 € netto bis 1.000 €, darüber 15 % im Marken-Budget enthalten. Betreute Produktion mit famefact ab 700 € netto/Video. Live-Rechner: estimate_campaign_cost. Details: https://ugc-vz.de/preise',
  };

  vocabCache = { data, expiresAt: now + VOCAB_TTL_MS };
  return data;
}
