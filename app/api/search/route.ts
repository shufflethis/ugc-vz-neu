import { normalizeGenderValue } from '@/app/lib/normalize-gender';
import {
  castingFilters,
  directorySearchWords,
  matchCasting,
  relatedCasting,
  type CastingEvidence,
  type CastingFilter,
} from '@/app/lib/casting';
import { portfolioForCasting, reviewedCapHash, reviewedCapImage } from '@/app/lib/casting-portfolio';
import { deriveVerificationLevel } from '@/app/lib/agent-verification';
import {
  analyzeQueryDeterministically,
  calculateTotalReach,
  detectTopicsInText,
  evaluateCreatorRelevance,
  extractMeaningfulKeywords,
  generateReasoning,
  parsePriceValue,
  TOPIC_RULES,
  type CreatorRelevanceEvaluation,
  type QueryAnalysis,
  type SearchableCreatorProfile,
} from '@/app/lib/search-scoring';
import {
  buildAiHeaders,
  buildChatRequestBody,
  isAiProviderConfigured,
  resolveAiProvider,
  resolveChatModels,
} from '@/app/lib/ai-provider';
import {
  embedSingleText,
  loadIndexedSearchData,
  queryFullTextRanks,
} from '@/app/lib/search-index';
import {
  buildRerankPayload,
  fuseHybridCandidates,
  rerankCandidatesWithLLM,
  SEMANTIC_EXACT_SIMILARITY,
} from '@/app/lib/search-rerank';
import {
  cleanCreatorCity,
  isConcreteMatchReason,
  normalizeCreatorDisplayName,
  normalizeCreatorPrice,
} from '@/app/lib/creator-display';
import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { isValidInternalSearchToken } from '@/app/lib/internal-search-token';
import { logSearchWithFunnel } from '@/app/lib/search-log';
import { isUsableCustomImageUrl } from '@/app/lib/social-avatar';
import {
  CATEGORY_ID_SET,
  classifyCreatorProfileCategories,
  detectCategoriesFromQuery,
  detectStylesInText,
  getCategoryLabel,
  type CreatorCategoryId,
} from '@/app/lib/creator-taxonomy';
import {
  formatTikTokShopSetupLabel,
  normalizeTikTokShopSetup,
  type TikTokShopSetup,
} from '@/app/lib/creator-public';
import { diversifyAndRotateCandidates } from '@/app/lib/search-diversify';

type ProcessedCreator = {
  id: string;
  name: string;
  image: string;
  reach: string;
  totalReach: number;
  hasCustomImage: boolean;
  networks: string[];
  priceRange: string;
  contactReachable: boolean;
  city: string;
  topics: string;
  preferredContent: string;
  primaryCategory: CreatorCategoryId | null;
  categoryIds: CreatorCategoryId[];
  categories: string[];
  verifiedSocial: boolean;
  isTiktokShopModerator?: boolean;
  tiktokShopHourlyRateEur?: number | null;
  tiktokShopCommissionOpen?: boolean;
  tiktokShopSetup?: TikTokShopSetup | null;
  gender: string | undefined;
  score: number;
  relevanceScore: number;
  evidence?: CastingEvidence[];
  matchReason?: string;
  relatedPriority: number;
  verificationLevel: 0 | 1;
  topicSearchText: string;
};

type CachedSearchPool = {
  records: Array<
    SearchableCreatorProfile & {
      primaryCategory: CreatorCategoryId | null;
      categoryIds: CreatorCategoryId[];
      categoryLabels: string[];
      specialistBonus: number;
      isGeneralist: boolean;
      detectedStyles: string[];
      isTiktokShopModerator: boolean;
      tiktokShopHourlyRateEur: number | null;
      tiktokShopCommissionOpen: boolean;
      tiktokShopSetup: TikTokShopSetup | null;
    }
  >;
  embeddings: Map<string, number[]>;
};

export const maxDuration = 30;
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_SEARCH_BODY_BYTES = 8_192;
const MAX_QUERY_CHARS = 500;
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const CACHE_DURATION = 300_000; // 5 minutes
const MAX_RERANK_CANDIDATES = 20;

type RateLimitEntry = { count: number; resetAt: number };

const globalSearchState = globalThis as typeof globalThis & {
  __ugcSearchRateLimit?: Map<string, RateLimitEntry>;
};

const searchRateLimitStore = globalSearchState.__ugcSearchRateLimit
  ?? (globalSearchState.__ugcSearchRateLimit = new Map<string, RateLimitEntry>());

let cachedSearchPool: CachedSearchPool | null = null;
let lastNeonFetch = 0;
let localCreatorImageIds: Set<string> | null = null;

const BLOCKED_CREATOR_IMAGE_RECORD_IDS = new Set([
  // Cached image does not match the creator profile (Nadine).
  'recBkIwtksvVWVeaL',
]);

function getLocalCreatorImageSet(): Set<string> {
  if (localCreatorImageIds) return localCreatorImageIds;
  try {
    const dir = path.join(process.cwd(), 'public', 'creator-images');
    const files = fs.readdirSync(dir);
    localCreatorImageIds = new Set(
      files
        .filter((f) => f.endsWith('.jpg'))
        .map((f) => f.slice(0, -4)),
    );
  } catch {
    localCreatorImageIds = new Set();
  }
  return localCreatorImageIds;
}

const getLocalCreatorImage = (recordId: string): string | null => {
  if (BLOCKED_CREATOR_IMAGE_RECORD_IDS.has(recordId)) return null;
  return getLocalCreatorImageSet().has(recordId) ? `/creator-images/${recordId}.jpg` : null;
};

function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  return (forwarded?.split(',')[0] || req.headers.get('x-real-ip') || 'unknown').trim().slice(0, 80);
}

function consumeSearchRateLimit(ip: string): { allowed: boolean; retryAfter: number } {
  const now = Date.now();
  if (searchRateLimitStore.size > 5_000) {
    for (const [key, entry] of searchRateLimitStore.entries()) {
      if (entry.resetAt <= now) searchRateLimitStore.delete(key);
    }
  }

  const current = searchRateLimitStore.get(ip);
  if (!current || current.resetAt <= now) {
    searchRateLimitStore.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true, retryAfter: 0 };
  }

  if (current.count >= RATE_LIMIT_MAX_REQUESTS) {
    return {
      allowed: false,
      retryAfter: Math.max(1, Math.ceil((current.resetAt - now) / 1_000)),
    };
  }

  current.count += 1;
  return { allowed: true, retryAfter: 0 };
}

const fetchNeonCreatorPool = async (withWorkSamples = false): Promise<CachedSearchPool> => {
  const sql = getDatabase();
  const [rows, indexedData, taxonomyRows, b2bRows, tsmRows] = await Promise.all([
    sql.query(`
      SELECT
        public_id, display_name, stage_name, birth_year, gender, city, height_cm,
        special_traits, experience_since, industries, topics, skin_type,
        pet_context, children_context, preferred_content, equipment, rate_text,
        reach_text, total_reach, profile_image_url, social_links, portfolio_links,
        networks, has_social_avatar, contact_reachable,
        ${withWorkSamples ? portfolioForCasting : "'[]'::jsonb"} AS works,
        ${withWorkSamples ? reviewedCapHash : 'NULL'} AS cap_hash
      FROM creator_search_public p
      ORDER BY profile_quality_score DESC, total_reach DESC, display_name ASC
    `),
    loadIndexedSearchData(sql),
    sql
      .query(
        `SELECT public_id, primary_category, secondary_categories
         FROM creator_profiles
         WHERE status = 'active' AND primary_category IS NOT NULL`,
      )
      .catch(() => [] as any[]),
    sql
      .query(
        `SELECT public_id, is_b2b_creator, b2b_role, b2b_icp_audience, linkedin_post_rate_eur
         FROM creator_profiles
         WHERE status = 'active' AND (is_b2b_creator = true OR b2b_role IS NOT NULL OR b2b_icp_audience IS NOT NULL)`,
      )
      .catch(() => [] as any[]),
    sql
      .query(
        `SELECT public_id, is_tiktok_shop_moderator, tiktok_shop_hourly_rate_eur,
                tiktok_shop_commission_open, tiktok_shop_setup,
                tiktok_shop_languages, tiktok_shop_niches
         FROM creator_profiles
         WHERE status = 'active' AND is_tiktok_shop_moderator = true`,
      )
      .catch(() => [] as any[]),
  ]);
  const taxonomyByPublicId = new Map<string, { primary: string | null; secondary: string[] }>();
  for (const t of taxonomyRows as any[]) {
    taxonomyByPublicId.set(String(t.public_id), {
      primary: t.primary_category ? String(t.primary_category) : null,
      secondary: Array.isArray(t.secondary_categories) ? t.secondary_categories.map(String) : [],
    });
  }
  const b2bByPublicId = new Map<
    string,
    { isB2b: boolean; role: string; icp: string; postRateEur: number | null }
  >();
  for (const b of b2bRows as any[]) {
    b2bByPublicId.set(String(b.public_id), {
      isB2b: b.is_b2b_creator === true,
      role: String(b.b2b_role || '').trim(),
      icp: String(b.b2b_icp_audience || '').trim(),
      postRateEur: b.linkedin_post_rate_eur ? Number(b.linkedin_post_rate_eur) : null,
    });
  }
  const tsmByPublicId = new Map<
    string,
    {
      isModerator: boolean;
      hourlyRateEur: number | null;
      commissionOpen: boolean;
      setup: TikTokShopSetup | null;
      languages: string;
      niches: string;
    }
  >();
  for (const m of tsmRows as any[]) {
    tsmByPublicId.set(String(m.public_id), {
      isModerator: m.is_tiktok_shop_moderator === true,
      hourlyRateEur: m.tiktok_shop_hourly_rate_eur ? Number(m.tiktok_shop_hourly_rate_eur) : null,
      commissionOpen: m.tiktok_shop_commission_open === true,
      setup: normalizeTikTokShopSetup(m.tiktok_shop_setup),
      languages: String(m.tiktok_shop_languages || '').trim(),
      niches: String(m.tiktok_shop_niches || '').trim(),
    });
  }
  const currentYear = new Date().getFullYear();

  const records = rows.map((row: any) => {
    const id = String(row.public_id);
    const fullName = String(row.display_name || '').trim();
    const stageName = String(row.stage_name || '').trim();
    const gender = String(row.gender || '').trim();
    const normalizedGender = normalizeGenderValue(gender);
    const socialLinks = String(row.social_links || '').trim();
    const socialLower = socialLinks.toLowerCase();
    const networksList = socialLinks.split('\n').filter(Boolean);
    const firstName = normalizeCreatorDisplayName({
      displayName: fullName,
      stageName,
      networks: networksList,
    });
    const reachText = String(row.reach_text || '').trim();
    const parsedReach = calculateTotalReach(reachText);
    const totalReach = parsedReach > 0 ? parsedReach : Math.max(0, Number(row.total_reach) || 0);
    const priceRange = String(row.rate_text || '').trim();
    const rawAge = row.birth_year ? currentYear - Number(row.birth_year) : null;
    const age = rawAge !== null && rawAge >= 16 && rawAge <= 80 ? rawAge : null;
    const location = String(row.city || '').trim();
    const petContext = String(row.pet_context || '').trim();
    const childrenContext = String(row.children_context || '').trim();
    const skinType = String(row.skin_type || '').trim();
    const experienceSince = String(row.experience_since || '').trim();
    const heightCm = row.height_cm ? Number(row.height_cm) : null;
    const topicsText = [row.topics, row.industries, row.special_traits]
      .map((v) => String(v || '').trim())
      .filter(Boolean)
      .join(' · ');
    const formatsText = String(row.preferred_content || '').trim();
    const portfolioText = String(row.portfolio_links || '').trim();
    const equipmentText = String(row.equipment || '').trim();
    const cachedImageUrl = String(row.profile_image_url || '').trim();
    const hasSocialAvatar = Boolean(row.has_social_avatar);
    const works = Array.isArray(row.works) ? row.works : [];
    const workTitles = works.map((w: any) => String(w?.title || '').trim()).filter(Boolean).join(' ');
    const aiProfile = indexedData.aiProfiles.get(id);

    let finalImage: string;
    let hasCustomImage: boolean;

    if (isUsableCustomImageUrl(cachedImageUrl) && !BLOCKED_CREATOR_IMAGE_RECORD_IDS.has(id)) {
      finalImage = cachedImageUrl;
      hasCustomImage = true;
    } else if (hasSocialAvatar) {
      finalImage = `/api/avatar/${id}`;
      hasCustomImage = true;
    } else {
      const localCreatorImage = getLocalCreatorImage(id);
      if (localCreatorImage) {
        finalImage = localCreatorImage;
        hasCustomImage = true;
      } else {
        finalImage = normalizedGender === 'female' ? '/female-placeholder.webp' : '/placeholder.jpg';
        hasCustomImage = false;
      }
    }

    // Topic-focused text intentionally excludes display_name and rate_text so creator names
    // (e.g. "Carina") or price descriptions ("Preise auf Anfrage") never cause false topic hits.
    const b2bMeta = b2bByPublicId.get(id);
    const tsmMeta = tsmByPublicId.get(id);
    const topicSearchText = [
      topicsText,
      formatsText,
      equipmentText,
      petContext,
      childrenContext,
      skinType,
      experienceSince,
      workTitles,
      b2bMeta?.isB2b ? 'b2b linkedin creator' : '',
      b2bMeta?.role || '',
      b2bMeta?.icp || '',
      tsmMeta?.isModerator
        ? 'tiktok shop live moderator host live shopping livestream moderation'
        : '',
      tsmMeta?.niches || '',
      tsmMeta?.languages || '',
      tsmMeta?.setup ? formatTikTokShopSetupLabel(tsmMeta.setup) || '' : '',
      aiProfile?.summary || '',
      aiProfile?.niches?.join(' ') || '',
      aiProfile?.visualSignalsText || '',
    ].filter(Boolean).join(' · ').toLowerCase();

    const searchableText = [
      fullName,
      stageName,
      location,
      topicSearchText,
      socialLinks,
      portfolioText,
    ].filter(Boolean).join(' ').toLowerCase();

    const verificationLevel = deriveVerificationLevel({
      portfolioCount: portfolioText ? 1 : 0,
      socialCount: networksList.length,
    }).level;

    const storedTax = taxonomyByPublicId.get(id);
    const classified = classifyCreatorProfileCategories({
      primaryCategory: storedTax?.primary,
      secondaryCategories: storedTax?.secondary,
      topics: row.topics,
      industries: row.industries,
      specialTraits: row.special_traits,
      preferredContent: formatsText,
      petContext,
      childrenContext,
      aiSummary: aiProfile?.summary,
      aiNiches: aiProfile?.niches,
    });
    const detectedStyles = detectStylesInText(`${formatsText} ${aiProfile?.summary || ''}`);

    return {
      id,
      fullName,
      firstName,
      stageName,
      gender,
      normalizedGender,
      socialLinks,
      networksList,
      platforms: {
        tiktok: socialLower.includes('tiktok') || Boolean(tsmMeta?.isModerator),
        instagram: socialLower.includes('instagram'),
        youtube: socialLower.includes('youtube') || socialLower.includes('youtu.be'),
        linkedin: socialLower.includes('linkedin') || Boolean(b2bMeta?.isB2b),
        facebook: socialLower.includes('facebook'),
        twitch: socialLower.includes('twitch'),
        snapchat: socialLower.includes('snapchat'),
      },
      reachText,
      totalReach,
      priceRange,
      priceValue: parsePriceValue(priceRange),
      age,
      location,
      locationLower: location.toLowerCase(),
      topicsText,
      formatsText,
      portfolioText,
      works,
      capAvatar: reviewedCapImage(id, row.cap_hash),
      equipmentText,
      petContext,
      childrenContext,
      skinType,
      experienceSince,
      heightCm,
      aiSummary: aiProfile?.summary,
      aiNiches: aiProfile?.niches,
      aiVisualSignalsText: aiProfile?.visualSignalsText,
      topicSearchText,
      searchableText,
      contactReachable: Boolean(row.contact_reachable),
      finalImage,
      hasCustomImage,
      verificationLevel,
      primaryCategory: classified.primary,
      categoryIds: classified.categories.map((c) => c.id),
      categoryLabels: classified.categories.map((c) => c.label),
      specialistBonus: classified.specialistBonus,
      isGeneralist: classified.isGeneralist,
      detectedStyles,
      isTiktokShopModerator: Boolean(tsmMeta?.isModerator),
      tiktokShopHourlyRateEur: tsmMeta?.hourlyRateEur ?? null,
      tiktokShopCommissionOpen: Boolean(tsmMeta?.commissionOpen),
      tiktokShopSetup: tsmMeta?.setup ?? null,
    };
  });

  return { records, embeddings: indexedData.embeddings };
};

export async function POST(req: Request) {
  const startedAt = Date.now();
  const requestId = req.headers.get('x-request-id') || startedAt.toString();
  const isTestRequest = req.headers.get('x-test-request') === 'true';
  const isInternalAgentCall = isValidInternalSearchToken(req.headers.get('x-internal-search-token'));

  const contentLength = Number(req.headers.get('content-length') || 0);
  if (contentLength > MAX_SEARCH_BODY_BYTES) {
    return NextResponse.json({
      success: false,
      error: 'Request body too large',
      message: 'Die Suchanfrage ist zu lang.',
    }, { status: 413 });
  }

  if (!isInternalAgentCall && !isTestRequest) {
    const rateLimit = consumeSearchRateLimit(getClientIp(req));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: 'Rate limit exceeded',
          message: 'Zu viele Suchanfragen in kurzer Zeit. Bitte warte einen Moment und versuche es erneut.',
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rateLimit.retryAfter) },
        },
      );
    }
  }

  try {
    const TIMEOUT_MS = 25_000;
    let query: string;
    let reqBody: Record<string, any>;

    try {
      const rawText = await req.text();
      if (Buffer.byteLength(rawText, 'utf8') > MAX_SEARCH_BODY_BYTES) {
        return NextResponse.json({
          success: false,
          error: 'Request body too large',
          message: 'Die Suchanfrage ist zu lang.',
        }, { status: 413 });
      }
      reqBody = JSON.parse(rawText);
      const rawQuery = typeof reqBody?.query === 'string' ? reqBody.query.trim() : '';
      if (!reqBody || (!rawQuery && reqBody.tiktokShopModeratorOnly !== true)) {
        throw new Error('Invalid query parameter');
      }
      query = (rawQuery || 'TikTok Shop Live-Moderator').slice(0, MAX_QUERY_CHARS);
    } catch (parseError) {
      return NextResponse.json({
        success: false,
        error: 'Invalid request body',
        message: 'Could not parse request body',
        details: parseError instanceof Error ? parseError.message : String(parseError),
      }, { status: 400 });
    }

    if (isTestRequest || reqBody.isTest) {
      return NextResponse.json({
        success: true,
        message: 'Test request received successfully',
        query,
        timestamp: new Date().toISOString(),
        requestId,
      });
    }

    if (Date.now() - startedAt > TIMEOUT_MS) {
      return NextResponse.json({
        success: false,
        error: 'Request timeout',
        message: 'Request took too long to process',
      }, { status: 504 });
    }

    if (!isDatabaseConfigured()) {
      console.error(`[${requestId}] Creator database is not configured`);
      return NextResponse.json({
        success: false,
        error: 'Creator database unavailable',
        message: 'Die Creator-Suche ist vorübergehend nicht verfügbar.',
      }, { status: 503 });
    }

    const requestedFilters = castingFilters(query);
    const removedFilters: CastingFilter[] = Array.isArray(reqBody.removedFilters)
      ? reqBody.removedFilters.filter((f: unknown): f is CastingFilter => typeof f === 'string')
      : [];
    const fullyUnderstood = requestedFilters.length > 0 && directorySearchWords(query).length === 0;

    let initialAnalysis: QueryAnalysis;
    if (!fullyUnderstood && isAiProviderConfigured()) {
      try {
        initialAnalysis = await analyzeQueryWithOpenRouter(query, requestId);
      } catch (openRouterError) {
        console.warn(`[${requestId}] LLM query analysis failed, using deterministic fallback:`, openRouterError instanceof Error ? openRouterError.message : openRouterError);
        initialAnalysis = analyzeQueryDeterministically(query);
      }
    } else {
      initialAnalysis = analyzeQueryDeterministically(query);
    }

    const deterministicTopics = detectTopicsInText(query);
    const validTopics = new Set<string>(deterministicTopics);
    const extraKeywords: string[] = [];
    for (const rawTopic of initialAnalysis.topics) {
      const normalizedTopic = String(rawTopic || '').trim().toLowerCase();
      if (normalizedTopic in TOPIC_RULES) validTopics.add(normalizedTopic);
      else if (normalizedTopic.length >= 3) extraKeywords.push(normalizedTopic);
    }
    for (const removed of removedFilters) {
      if (removed in TOPIC_RULES) validTopics.delete(removed);
    }
    initialAnalysis.topics = [...validTopics];
    initialAnalysis.keywords = [...new Set([...initialAnalysis.keywords, ...extraKeywords])];

    const filters = requestedFilters.filter((filter) => !removedFilters.includes(filter));
    const genderWasRemoved = removedFilters.includes('male') || removedFilters.includes('female');
    const castingGender = filters.find((filter) => filter === 'male' || filter === 'female');
    const aiGender = initialAnalysis.gender === 'male' || initialAnalysis.gender === 'female' ? initialAnalysis.gender : null;
    const effectiveGender: 'male' | 'female' | 'any' = genderWasRemoved ? 'any' : (castingGender || aiGender || 'any');
    initialAnalysis.gender = effectiveGender;

    const effectiveCastingFilters: CastingFilter[] = [...filters];
    if (effectiveGender !== 'any' && !effectiveCastingFilters.includes(effectiveGender)) {
      effectiveCastingFilters.unshift(effectiveGender);
    }

    const hasNonGenderCasting = effectiveCastingFilters.some((f) => f !== 'male' && f !== 'female');
    const meaningfulKeywords = extractMeaningfulKeywords(query, initialAnalysis, requestedFilters, removedFilters);
    const hasThematicQuery = !fullyUnderstood && (initialAnalysis.topics.length > 0 || meaningfulKeywords.length > 0);
    const reasoning = generateReasoning(initialAnalysis, meaningfulKeywords);

    const now = Date.now();
    const bypassCache = hasNonGenderCasting || Boolean(process.env.DATABASE_URL?.includes('.invalid'));
    let pool: CachedSearchPool;
    try {
      if (bypassCache) {
        pool = await fetchNeonCreatorPool(hasNonGenderCasting);
      } else {
        if (!cachedSearchPool || now - lastNeonFetch > CACHE_DURATION) {
          cachedSearchPool = await fetchNeonCreatorPool(false);
          lastNeonFetch = now;
        }
        pool = cachedSearchPool;
      }
    } catch (databaseError) {
      console.error(`[${requestId}] Neon creator search failed`, databaseError);
      return NextResponse.json({
        success: false,
        error: 'Creator database unavailable',
        message: 'Die Creator-Suche ist vorübergehend nicht verfügbar.',
      }, { status: 503 });
    }

    const searchRecords = pool.records;

    // Stage A: Hard casting/gender filter + deterministic relevance evaluation
    let droppedGenderFilter = 0;
    let droppedEvidenceFilter = 0;
    let droppedRelevanceFilter = 0;
    let droppedLowScore = 0;
    let droppedError = 0;

    type EnrichedProfile = CachedSearchPool['records'][number];
    type EvaluatedEntry = {
      profile: EnrichedProfile;
      exactCasting: CastingEvidence[] | null;
      relatedCastingMatch: { priority: number; evidence: CastingEvidence[] } | null;
      evidence: CastingEvidence[];
      evaluation: CreatorRelevanceEvaluation;
    };

    const explicitCategory =
      typeof reqBody.category === 'string' && CATEGORY_ID_SET.has(reqBody.category.trim())
        ? (reqBody.category.trim() as CreatorCategoryId)
        : null;
    const detectedQueryCategories = detectCategoriesFromQuery(query);
    const primaryQueryCategory: CreatorCategoryId | null =
      explicitCategory ||
      (detectedQueryCategories[0] && detectedQueryCategories[0].confidence >= 0.7
        ? detectedQueryCategories[0].id
        : null);
    const primaryQueryCategoryLabel = primaryQueryCategory ? getCategoryLabel(primaryQueryCategory) : null;

    const platformFilter = typeof reqBody.platform === 'string' ? reqBody.platform.trim().toLowerCase() : '';
    const formatFilter = typeof reqBody.format === 'string' ? reqBody.format.trim().toLowerCase() : '';
    const verifiedOnly = reqBody.verifiedOnly === true;
    const tiktokShopModeratorOnly = reqBody.tiktokShopModeratorOnly === true;
    const isTikTokShopQuery =
      tiktokShopModeratorOnly ||
      /\b(tiktok\s*shop|live[-\s]?shopping|live[-\s]?host|live[-\s]?moderator|livestream[-\s]?moderator|shop[-\s]?moderator)\b/i.test(query);
    const minReachFilter = typeof reqBody.minReach === 'number' && Number.isFinite(reqBody.minReach) ? reqBody.minReach : null;
    const maxReachFilter = typeof reqBody.maxReach === 'number' && Number.isFinite(reqBody.maxReach) ? reqBody.maxReach : null;
    const sessionSeed =
      typeof reqBody.sessionSeed === 'string' && reqBody.sessionSeed.trim()
        ? reqBody.sessionSeed.trim().slice(0, 64)
        : req.headers.get('x-search-session') || 'default-session';

    const castingPassed: EvaluatedEntry[] = [];

    for (const profile of searchRecords) {
      try {
        if (tiktokShopModeratorOnly && !profile.isTiktokShopModerator) {
          droppedRelevanceFilter += 1;
          continue;
        }
        const exact = matchCasting(profile, effectiveCastingFilters);
        const related = exact ? null : relatedCasting(profile, effectiveCastingFilters);
        const evidence = exact || related?.evidence;
        if (!evidence) {
          if (effectiveGender !== 'any' && profile.normalizedGender !== effectiveGender) droppedGenderFilter++;
          else droppedEvidenceFilter++;
          continue;
        }

        const evaluation = evaluateCreatorRelevance(
          profile,
          initialAnalysis,
          meaningfulKeywords,
          hasNonGenderCasting && Boolean(exact),
        );

        // Age exclusion always remains hard
        if (evaluation.hardExcluded && evaluation.exclusionReason === 'age') {
          droppedLowScore += 1;
          continue;
        }

        castingPassed.push({
          profile,
          exactCasting: exact,
          relatedCastingMatch: related,
          evidence,
          evaluation,
        });
      } catch (error) {
        droppedError += 1;
        console.error(`[${requestId}] Error scoring creator ${profile.id}:`, error);
      }
    }

    // Stage B: Hybrid retrieval (Postgres German Full-Text + Vector Embeddings via RRF)
    const sql = getDatabase();
    let ftsRanks = new Map<string, number>();
    let queryEmbedding: number[] | null = null;
    if (hasThematicQuery && castingPassed.length > 0) {
      const ftsQueryText = [
        query,
        ...meaningfulKeywords.slice(0, 6),
      ].join(' ');
      const [ftsRes, embRes] = await Promise.all([
        queryFullTextRanks(sql, ftsQueryText, 80),
        pool.embeddings.size > 0 ? embedSingleText(query) : Promise.resolve(null),
      ]);
      ftsRanks = ftsRes;
      queryEmbedding = embRes;
    }

    const hybridEntries = fuseHybridCandidates({
      entries: castingPassed.map((e) => ({ profile: e.profile, evaluation: e.evaluation })),
      ftsRanks,
      embeddings: pool.embeddings,
      queryEmbedding,
    });
    const hybridById = new Map(hybridEntries.map((h) => [h.profile.id, h]));

    // Build candidate list eligible for reranking or direct deterministic+hybrid output
    const candidatesForRanking: Array<EvaluatedEntry & {
      ftsRank: number;
      vectorSimilarity: number;
      rrfScore: number;
      hybridPromoted: boolean;
      prelimScore: number;
    }> = [];

    for (const entry of castingPassed) {
      const hybrid = hybridById.get(entry.profile.id)!;
      const profile = entry.profile;
      const hasPrimaryCategoryMatch = Boolean(primaryQueryCategory && profile.primaryCategory === primaryQueryCategory);
      const hasSecondaryCategoryMatch = Boolean(
        primaryQueryCategory && !hasPrimaryCategoryMatch && profile.categoryIds.includes(primaryQueryCategory),
      );

      // Spec 8.6 Step 2 ("Kategorie hart wenn confidence >= 0.7"):
      // Profile ohne die erkannte Zielkategorie (und ohne starken semantischen Match)
      // duerfen niemals als Primaertreffer durchrutschen; nur explizite Nebengebiet-/Related-Matches
      // bleiben fuer `alternatives` erhalten.
      const hasCategoryOrSemanticMatch =
        !primaryQueryCategory ||
        hasPrimaryCategoryMatch ||
        hasSecondaryCategoryMatch ||
        (hybrid.hybridPromoted && hybrid.vectorSimilarity >= SEMANTIC_EXACT_SIMILARITY);
      if (!hasCategoryOrSemanticMatch && !entry.evaluation.hasRelatedThematicMatch) {
        droppedRelevanceFilter += 1;
        continue;
      }

      const categoryPromoted = hasPrimaryCategoryMatch || hasSecondaryCategoryMatch;
      const moderatorPromoted = Boolean(tiktokShopModeratorOnly && profile.isTiktokShopModerator);
      const keep = !entry.evaluation.hardExcluded || hybrid.hybridPromoted || categoryPromoted || moderatorPromoted;
      if (!keep) {
        droppedRelevanceFilter += 1;
        continue;
      }

      const categoryBoost = hasPrimaryCategoryMatch
        ? 60 + profile.specialistBonus
        : hasSecondaryCategoryMatch
          ? 24 + Math.max(0, profile.specialistBonus)
          : 0;
      const moderatorBoost = isTikTokShopQuery && profile.isTiktokShopModerator ? 80 : 0;

      const prelimScore =
        entry.evaluation.totalScore +
        categoryBoost +
        moderatorBoost +
        Math.round(hybrid.rrfScore * 3_500) +
        (hybrid.vectorSimilarity > 0 ? Math.round(hybrid.vectorSimilarity * 120) : 0);

      candidatesForRanking.push({
        ...entry,
        ftsRank: hybrid.ftsRank,
        vectorSimilarity: hybrid.vectorSimilarity,
        rrfScore: hybrid.rrfScore,
        hybridPromoted: hybrid.hybridPromoted || categoryPromoted || moderatorPromoted,
        prelimScore,
      });
    }

    candidatesForRanking.sort((a, b) => b.prelimScore - a.prelimScore);

    // Pre-filter hard constraints (category, platform, city, format, reach, verification) BEFORE rerank & 24-cap
    const cityFilter = typeof reqBody.city === 'string' ? reqBody.city.trim().toLowerCase() : '';
    const topicFilter: string[] = Array.isArray(reqBody.topics)
      ? reqBody.topics.filter((t: unknown) => typeof t === 'string' && t.trim()).map((t: string) => t.trim().toLowerCase())
      : [];
    const minVerificationLevel =
      typeof reqBody.humanVerificationLevelMin === 'number' && Number.isFinite(reqBody.humanVerificationLevelMin)
        ? reqBody.humanVerificationLevelMin
        : verifiedOnly
          ? 1
          : undefined;

    const agentFiltered = candidatesForRanking.filter(({ profile }) => {
      if (tiktokShopModeratorOnly && !profile.isTiktokShopModerator) return false;
      if (explicitCategory && !profile.categoryIds.includes(explicitCategory)) return false;
      if (platformFilter) {
        const pMap = profile.platforms as Record<string, boolean>;
        if (platformFilter in pMap && !pMap[platformFilter]) return false;
      }
      if (formatFilter && !profile.detectedStyles.includes(formatFilter) && !profile.formatsText.toLowerCase().includes(formatFilter)) {
        return false;
      }
      if (minReachFilter !== null && profile.totalReach < minReachFilter) return false;
      if (maxReachFilter !== null && profile.totalReach > maxReachFilter) return false;
      if (cityFilter && !profile.locationLower.includes(cityFilter)) return false;
      if (
        topicFilter.length &&
        !topicFilter.some(
          (t) =>
            profile.topicSearchText.includes(t) ||
            profile.topicsText.toLowerCase().includes(t) ||
            profile.categoryIds.includes(t as CreatorCategoryId) ||
            profile.categoryLabels.some((l) => l.toLowerCase().includes(t)),
        )
      ) {
        return false;
      }
      if (minVerificationLevel !== undefined && profile.verificationLevel < minVerificationLevel) return false;
      return true;
    });

    // Stage C: Grounded LLM Reranking on Top N candidates (only for thematic searches, with strict timeout & fallback)
    let rerankVerdicts: Map<string, { fit: 'exact' | 'related' | 'reject'; score: number; reason: string }> | null = null;
    if (hasThematicQuery && !hasNonGenderCasting && !tiktokShopModeratorOnly && agentFiltered.length > 0 && Date.now() - startedAt < TIMEOUT_MS - 6_000) {
      const topCandidates = agentFiltered.slice(0, MAX_RERANK_CANDIDATES);
      rerankVerdicts = await rerankCandidatesWithLLM({
        query,
        analysis: initialAnalysis,
        candidates: topCandidates.map((c) => buildRerankPayload(c.profile)),
        requestId,
        timeoutMs: 8_000,
      });
    }

    const buildExplainReason = (
      profile: EnrichedProfile,
      fallbackReason?: string,
    ): string | undefined => {
      if (fallbackReason && isConcreteMatchReason(fallbackReason)) return fallbackReason;
      const parts: string[] = [];
      if (profile.isTiktokShopModerator && isTikTokShopQuery) {
        const setupText = formatTikTokShopSetupLabel(profile.tiktokShopSetup);
        const rateText = profile.tiktokShopHourlyRateEur ? `ab ${profile.tiktokShopHourlyRateEur} €/Std.` : '';
        const details = [rateText, setupText].filter(Boolean).join(' · ');
        parts.push(details ? `TikTok Shop Live-Moderator (${details})` : 'TikTok Shop Live-Moderator');
      }
      if (primaryQueryCategory && profile.primaryCategory === primaryQueryCategory) {
        parts.push(`${getCategoryLabel(primaryQueryCategory)} als Hauptthema`);
      } else if (profile.primaryCategory && (!primaryQueryCategory || profile.categoryIds.includes(primaryQueryCategory))) {
        const label = primaryQueryCategory ? getCategoryLabel(primaryQueryCategory) : getCategoryLabel(profile.primaryCategory);
        parts.push(`${label} als Hauptthema`);
      }
      if (
        initialAnalysis.location &&
        profile.location &&
        profile.locationLower.includes(initialAnalysis.location.toLowerCase())
      ) {
        parts.push(`wohnhaft in ${profile.location}`);
      }
      if (initialAnalysis.platforms.length > 0) {
        const platMap = profile.platforms as Record<string, boolean | undefined>;
        const plat = initialAnalysis.platforms.find((p) => Boolean(platMap[p.toLowerCase()]));
        if (plat) {
          parts.push(`aktiv auf ${plat.charAt(0).toUpperCase() + plat.slice(1)}`);
        }
      }
      const combined = parts.join(', ');
      return isConcreteMatchReason(combined) ? combined : undefined;
    };

    const validCreators: ProcessedCreator[] = [];

    for (const item of agentFiltered) {
      const { profile, evaluation, relatedCastingMatch, evidence } = item;
      const verdict = rerankVerdicts?.get(profile.id);
      const hasPrimaryCat = Boolean(primaryQueryCategory && profile.primaryCategory === primaryQueryCategory);
      const hasSecondaryCat = Boolean(primaryQueryCategory && !hasPrimaryCat && profile.categoryIds.includes(primaryQueryCategory));
      const tiktokShopFields = profile.isTiktokShopModerator
        ? {
            isTiktokShopModerator: true,
            ...(profile.tiktokShopHourlyRateEur ? { tiktokShopHourlyRateEur: profile.tiktokShopHourlyRateEur } : {}),
            ...(profile.tiktokShopCommissionOpen ? { tiktokShopCommissionOpen: true } : {}),
            ...(profile.tiktokShopSetup ? { tiktokShopSetup: profile.tiktokShopSetup } : {}),
          }
        : {};

      if (verdict) {
        if (verdict.fit === 'reject') {
          droppedRelevanceFilter += 1;
          continue;
        }
        const isAlternative = Boolean(relatedCastingMatch) || verdict.fit === 'related';
        const relatedPriority = relatedCastingMatch
          ? relatedCastingMatch.priority + 10
          : isAlternative
            ? 1
            : 0;
        const score =
          verdict.score * 10 +
          Math.round(evaluation.qualityScore) +
          (hasPrimaryCat ? 35 + profile.specialistBonus : hasSecondaryCat ? 15 : 0) +
          (isTikTokShopQuery && profile.isTiktokShopModerator ? 40 : 0);
        const explain = buildExplainReason(
          profile,
          verdict.reason || (isAlternative ? evaluation.relatedReason : evaluation.matchReason),
        );
        validCreators.push({
          id: profile.id,
          name: profile.firstName,
          image: profile.finalImage,
          reach: profile.reachText,
          totalReach: profile.totalReach,
          hasCustomImage: profile.hasCustomImage,
          networks: profile.networksList,
          priceRange: normalizeCreatorPrice(profile.priceRange),
          contactReachable: profile.contactReachable,
          city: cleanCreatorCity(profile.location),
          topics: profile.topicsText,
          preferredContent: profile.formatsText,
          primaryCategory: profile.primaryCategory,
          categoryIds: profile.categoryIds,
          categories: profile.categoryLabels,
          verifiedSocial: profile.verificationLevel >= 1,
          gender: profile.gender,
          ...tiktokShopFields,
          ...(evidence.length ? { evidence } : {}),
          ...(explain ? { matchReason: explain } : {}),
          relatedPriority,
          score,
          relevanceScore: verdict.score * 10,
          verificationLevel: profile.verificationLevel,
          topicSearchText: profile.topicSearchText,
        });
        continue;
      }

      const strongSemanticExact =
        !rerankVerdicts &&
        item.hybridPromoted &&
        item.vectorSimilarity >= SEMANTIC_EXACT_SIMILARITY;
      const passesCategoryGate =
        !primaryQueryCategory || hasPrimaryCat || hasSecondaryCat || strongSemanticExact;
      const isPrimaryMatch =
        Boolean(item.exactCasting) &&
        passesCategoryGate &&
        (!evaluation.hasThematicRequirement ||
          evaluation.hasThematicMatch ||
          strongSemanticExact ||
          hasPrimaryCat ||
          (hasSecondaryCat && !profile.isGeneralist) ||
          (tiktokShopModeratorOnly && profile.isTiktokShopModerator));

      if (rerankVerdicts && !isPrimaryMatch) {
        continue;
      }

      const isAlternative = Boolean(relatedCastingMatch) || !isPrimaryMatch;
      const relatedPriority = relatedCastingMatch
        ? relatedCastingMatch.priority + 10
        : isAlternative
          ? 1
          : 0;

      const explain = buildExplainReason(
        profile,
        isAlternative ? evaluation.relatedReason : evaluation.matchReason,
      );

      validCreators.push({
        id: profile.id,
        name: profile.firstName,
        image: profile.finalImage,
        reach: profile.reachText,
        totalReach: profile.totalReach,
        hasCustomImage: profile.hasCustomImage,
        networks: profile.networksList,
        priceRange: normalizeCreatorPrice(profile.priceRange),
        contactReachable: profile.contactReachable,
        city: cleanCreatorCity(profile.location),
        topics: profile.topicsText,
        preferredContent: profile.formatsText,
        primaryCategory: profile.primaryCategory,
        categoryIds: profile.categoryIds,
        categories: profile.categoryLabels,
        verifiedSocial: profile.verificationLevel >= 1,
        gender: profile.gender,
        ...tiktokShopFields,
        ...(evidence.length ? { evidence } : {}),
        ...(explain ? { matchReason: explain } : {}),
        relatedPriority,
        score: item.prelimScore,
        relevanceScore: evaluation.relevanceScore + Math.round(item.rrfScore * 3_500),
        verificationLevel: profile.verificationLevel,
        topicSearchText: profile.topicSearchText,
      });
    }

    validCreators.sort((a, b) => {
      if (a.relatedPriority !== b.relatedPriority) return b.relatedPriority - a.relatedPriority;
      if (a.score !== b.score) return b.score - a.score;
      if (a.relevanceScore !== b.relevanceScore) return b.relevanceScore - a.relevanceScore;
      if (a.hasCustomImage !== b.hasCustomImage) return a.hasCustomImage ? -1 : 1;
      return b.totalReach - a.totalReach;
    });

    const rawMatchedCreators = validCreators.filter((creator) => creator.relatedPriority === 0);
    const matchedCreators = diversifyAndRotateCandidates(rawMatchedCreators, {
      sessionSeed,
      limit: 24,
    });
    const alternatives = validCreators.filter((creator) => creator.relatedPriority > 0);
    const publicCard = ({
      hasCustomImage,
      score,
      relevanceScore,
      relatedPriority,
      verificationLevel,
      topicSearchText,
      categoryIds,
      ...rest
    }: ProcessedCreator) => rest;
    const finalCreators = matchedCreators.slice(0, 24).map(publicCard);
    const processingTime = Date.now() - startedAt;

    console.log(
      `[${requestId}] Search done in ${processingTime}ms: matched=${rawMatchedCreators.length}/${searchRecords.length} alt=${alternatives.length} returned=${finalCreators.length} cat=${primaryQueryCategory || 'none'} hybrid=${Boolean(queryEmbedding || ftsRanks.size)} reranked=${Boolean(rerankVerdicts)}`,
    );

    const { searchLogId, funnelId } = await logSearchWithFunnel(
      query,
      rawMatchedCreators.length,
      req.headers.get('x-search-source') === 'agent' ? 'agent' : 'web',
      primaryQueryCategory,
    );

    return NextResponse.json({
      success: true,
      creators: finalCreators,
      totalCount: rawMatchedCreators.length,
      lowMatchCount: rawMatchedCreators.length < 3,
      detectedCategory: primaryQueryCategory,
      detectedCategoryLabel: primaryQueryCategoryLabel,
      searchLogId,
      funnelId,
      alternatives: alternatives.slice(0, 6).map(publicCard),
      pool: {
        size: searchRecords.length,
        scored: validCreators.length,
        droppedLowScore,
        droppedRelevanceFilter,
        droppedError,
        droppedGenderFilter,
        droppedEvidenceFilter,
        hybridUsed: Boolean(queryEmbedding || ftsRanks.size > 0),
        reranked: Boolean(rerankVerdicts),
      },
      query,
      reasoning,
      analysis: {
        gender: initialAnalysis.gender,
        castingFilters: effectiveCastingFilters,
        platforms: initialAnalysis.platforms,
        topics: initialAnalysis.topics,
        location: initialAnalysis.location,
        priceRange: initialAnalysis.priceRange,
        followerRange: {
          min: initialAnalysis.minFollowers,
          max: initialAnalysis.maxFollowers,
        },
        ageRange: initialAnalysis.ageRange,
        keywords: meaningfulKeywords,
      },
      timestamp: new Date().toISOString(),
      processingTime,
    });
  } catch (error: any) {
    console.error(`[${requestId}] Search error:`, error);

    return NextResponse.json({
      success: false,
      error: 'Search failed',
      message: error.message || 'Unknown error',
      timestamp: new Date().toISOString(),
      requestId,
    }, {
      status: 500,
    });
  }
}

async function analyzeQueryWithOpenRouter(query: string, requestId: string): Promise<QueryAnalysis> {
  const resolved = resolveAiProvider();
  if (!resolved) {
    throw new Error('AI provider key is not configured');
  }

  let lastError: unknown;
  const models = resolveChatModels(resolved, 'query_analysis');

  for (const model of models) {
    try {
      const response = await fetch(`${resolved.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: buildAiHeaders(resolved, { title: 'UGC VZ Creator Search', requestId }),
        body: JSON.stringify(
          buildChatRequestBody(resolved, {
            model,
            messages: [
              {
                role: 'system',
                content: `Du bist ein Experte für Creator-Suche. Analysiere die Suchanfrage und extrahiere strukturierte Informationen.

Antworte NUR mit einem JSON-Objekt in diesem exakten Format (keine zusätzlichen Erklärungen):
{
  "gender": "male" | "female" | "any",
  "platforms": ["tiktok", "instagram", "youtube", "facebook", "twitch", "snapchat"],
  "topics": ["beauty", "fashion", "travel", "fitness", "food", "lifestyle", "tech", "family", "gaming", "business", "finance", "health", "home", "pets", "automotive"],
  "minFollowers": 0,
  "maxFollowers": null,
  "ageRange": {"min": null, "max": null},
  "location": null,
  "priceRange": {"min": null, "max": null},
  "keywords": ["relevante", "fachbegriffe", "synonyme"]
}

Regeln:
- Erkenne Synonyme: "Insta" = "instagram", "YT" = "youtube"
- Geschlecht nur aus ausdrücklichen oder eindeutigen Angaben (z. B. "Mama" = "female", "Papa" = "male", "Creatorin" = "female"); sonst "any"
- Wähle topics NUR aus der obigen Liste und NUR wenn inhaltlich wirklich passend
- Gib in "keywords" die wichtigsten konkreten Fachbegriffe / Nischenwörter (ohne Füllwörter wie "ich", "suche", "creator", "video") zurück
- Extrahiere Reichweiten intelligent: "10k" = 10000, "1m" = 1000000
- Extrahiere Alter des Creators (nicht der Kinder): "ab 30" = {"min":30,"max":null}, "unter 25" = {"min":null,"max":25}
- Extrahiere Orte: "Berlin", "Hamburg", "NRW", "Wien"
- Extrahiere Budget/Preis in Euro: "bis 500 Euro" = {"min":null,"max":500}`,
              },
              {
                role: 'user',
                content: `Analysiere diese Creator-Suchanfrage: "${query}"`,
              },
            ],
            temperature: 0.2,
            maxTokens: 300,
            expectJson: true,
          }),
        ),
        signal: AbortSignal.timeout(12_000),
      });

      if (!response.ok) {
        throw new Error(`${resolved.provider} API failed with status ${response.status}`);
      }

      const data = await response.json();
      const content = data?.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) {
        throw new Error('OpenRouter returned empty content');
      }

      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('No JSON found in response');
      }

      const parsed = JSON.parse(jsonMatch[0]);
      return {
        gender: parsed.gender === 'male' || parsed.gender === 'female' ? parsed.gender : 'any',
        platforms: Array.isArray(parsed.platforms)
          ? parsed.platforms.map((p: unknown) => String(p).toLowerCase()).filter(Boolean)
          : [],
        topics: Array.isArray(parsed.topics)
          ? parsed.topics.map((t: unknown) => String(t).toLowerCase()).filter(Boolean)
          : [],
        minFollowers: Number(parsed.minFollowers) || 0,
        maxFollowers: parsed.maxFollowers ? Number(parsed.maxFollowers) : null,
        ageRange: {
          min: parsed.ageRange?.min ? Number(parsed.ageRange.min) : null,
          max: parsed.ageRange?.max ? Number(parsed.ageRange.max) : null,
        },
        location: typeof parsed.location === 'string' && parsed.location.trim() ? parsed.location.trim().toLowerCase() : null,
        priceRange: {
          min: parsed.priceRange?.min ? Number(parsed.priceRange.min) : null,
          max: parsed.priceRange?.max ? Number(parsed.priceRange.max) : null,
        },
        keywords: Array.isArray(parsed.keywords)
          ? parsed.keywords.map((k: unknown) => String(k).trim().toLowerCase()).filter(Boolean)
          : [],
      };
    } catch (error) {
      lastError = error;
      console.error(`[${requestId}] OpenRouter analysis failed for ${model}:`, error instanceof Error ? error.message : error);
    }
  }

  throw lastError || new Error('OpenRouter analysis failed for all models');
}
