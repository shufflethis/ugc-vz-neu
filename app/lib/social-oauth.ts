import crypto from 'node:crypto';
import type { getDatabase } from '@/app/lib/database';

type DatabaseClient = ReturnType<typeof getDatabase>;

export const SOCIAL_OAUTH_STATE_COOKIE = 'ugcvz_social_oauth_state';
const STATE_TTL_MS = 30 * 60 * 1000;
const TOKEN_CIPHER_VERSION = 'v1';
const TOKEN_AAD = Buffer.from('ugcvz-social-token-v1', 'utf8');

export type SocialOAuthProvider = 'tiktok' | 'instagram';

export interface SocialOAuthAvailability {
  tiktok: boolean;
  instagram: boolean;
  youtube?: boolean;
}

export const isTikTokOAuthConfigured = () =>
  Boolean(process.env.TIKTOK_CLIENT_KEY?.trim() && process.env.TIKTOK_CLIENT_SECRET?.trim());

export const isTikTokOAuthPublic = () =>
  isTikTokOAuthConfigured() && process.env.TIKTOK_OAUTH_PUBLIC?.trim().toLowerCase() === 'true';

export const isInstagramOAuthConfigured = () =>
  Boolean(process.env.INSTAGRAM_APP_ID?.trim() && process.env.INSTAGRAM_APP_SECRET?.trim());

export const isInstagramOAuthPublic = () =>
  isInstagramOAuthConfigured() && process.env.INSTAGRAM_OAUTH_PUBLIC?.trim().toLowerCase() === 'true';

export const isYouTubeApiConfigured = () =>
  Boolean(process.env.YOUTUBE_API_KEY?.trim());

export const getOAuthPreviewEmails = (): string[] => {
  const raw = [
    process.env.TIKTOK_OAUTH_PREVIEW_EMAILS || '',
    process.env.TIKTOK_OAUTH_PREVIEW_EMAIL || '',
    process.env.INSTAGRAM_OAUTH_PREVIEW_EMAILS || '',
    process.env.INSTAGRAM_OAUTH_PREVIEW_EMAIL || '',
    process.env.OAUTH_PREVIEW_EMAILS || '',
    process.env.APP_REVIEW_TEST_EMAIL || '',
    process.env.UGC_INTERNAL_EMAIL || '',
  ]
    .join(',')
    .split(/[\s,;]+/)
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.includes('@'));
  return [...new Set(raw)];
};

export const isOAuthPreviewEmail = (email: string | null | undefined): boolean => {
  const normalized = (email || '').trim().toLowerCase();
  if (!normalized || !normalized.includes('@')) return false;
  return getOAuthPreviewEmails().includes(normalized);
};

export const getSocialOAuthAvailability = (options?: {
  preview?: boolean;
  creatorEmail?: string | null;
}): SocialOAuthAvailability => {
  const previewAllowed = Boolean(options?.preview) || isOAuthPreviewEmail(options?.creatorEmail);
  return {
    tiktok: previewAllowed ? isTikTokOAuthConfigured() : isTikTokOAuthPublic(),
    instagram: previewAllowed ? isInstagramOAuthConfigured() : isInstagramOAuthPublic(),
    youtube: isYouTubeApiConfigured(),
  };
};

export const canCreatorUseTikTokOAuth = (options?: {
  preview?: boolean;
  creatorEmail?: string | null;
}): boolean => getSocialOAuthAvailability(options).tiktok;

export const canCreatorUseInstagramOAuth = (options?: {
  preview?: boolean;
  creatorEmail?: string | null;
}): boolean => getSocialOAuthAvailability(options).instagram;

export async function loadCreatorEmailById(
  sql: DatabaseClient,
  creatorId: string,
): Promise<string | null> {
  try {
    const [row] = (await sql.query(
      `SELECT email FROM creator_private_contacts WHERE creator_id = $1 LIMIT 1`,
      [creatorId],
    )) as unknown as Array<{ email?: string | null }>;
    const email = (row?.email || '').trim().toLowerCase();
    return email || null;
  } catch {
    return null;
  }
}

export const getMetaGraphApiVersion = (): string =>
  (process.env.META_GRAPH_API_VERSION || 'v22.0').trim();

export const getInstagramLoginConfigId = (): string =>
  (process.env.INSTAGRAM_LOGIN_CONFIG_ID || '').trim();

export const isInstagramFacebookBusinessLogin = (): boolean =>
  Boolean(getInstagramLoginConfigId()) || process.env.INSTAGRAM_AUTH_MODE === 'facebook_business';

export const getTikTokOAuthScopes = (): string =>
  (process.env.TIKTOK_OAUTH_SCOPES || 'user.info.basic,user.info.profile,user.info.stats,video.list').trim();

export const getInstagramOAuthScopes = (): string =>
  (process.env.INSTAGRAM_OAUTH_SCOPES || 'instagram_business_basic,instagram_business_manage_insights').trim();

export const getInstagramFacebookBusinessScopes = (): string =>
  (process.env.INSTAGRAM_FB_SCOPES || 'instagram_basic,instagram_manage_insights').trim();

export function buildInstagramAuthorizeUrl(input: {
  redirectUri: string;
  stateNonce: string;
}): string {
  const appId = process.env.INSTAGRAM_APP_ID!.trim();

  if (isInstagramFacebookBusinessLogin()) {
    const version = getMetaGraphApiVersion();
    const configId = getInstagramLoginConfigId();
    const authorizeUrl = new URL(`https://www.facebook.com/${version}/dialog/oauth`);
    authorizeUrl.searchParams.set('client_id', appId);
    authorizeUrl.searchParams.set('redirect_uri', input.redirectUri);
    authorizeUrl.searchParams.set('response_type', 'code');
    authorizeUrl.searchParams.set('state', input.stateNonce);
    if (configId) {
      authorizeUrl.searchParams.set('config_id', configId);
      authorizeUrl.searchParams.set('override_default_response_type', 'true');
      // Always display both Instagram and Facebook login options in Meta Unified Login
      authorizeUrl.searchParams.set('prompt', 'login');
    } else {
      authorizeUrl.searchParams.set('scope', getInstagramFacebookBusinessScopes());
    }
    return authorizeUrl.toString();
  }

  const authorizeUrl = new URL('https://www.instagram.com/oauth/authorize');
  authorizeUrl.searchParams.set('client_id', appId);
  authorizeUrl.searchParams.set('redirect_uri', input.redirectUri);
  authorizeUrl.searchParams.set('response_type', 'code');
  authorizeUrl.searchParams.set('scope', getInstagramOAuthScopes());
  authorizeUrl.searchParams.set('state', input.stateNonce);
  return authorizeUrl.toString();
}

const getOAuthStateSecret = () => {
  const secret = process.env.BRAND_SESSION_SECRET || process.env.CREATOR_SESSION_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error('CREATOR_SESSION_SECRET or BRAND_SESSION_SECRET must be set.');
  }
  return secret;
};

const getTokenEncryptionKey = (): Buffer => {
  const secret =
    process.env.SOCIAL_TOKEN_ENCRYPTION_KEY?.trim()
    || process.env.CREATOR_SESSION_SECRET?.trim()
    || process.env.BRAND_SESSION_SECRET?.trim();
  if (!secret || secret.length < 16) {
    throw new Error('SOCIAL_TOKEN_ENCRYPTION_KEY (or CREATOR_SESSION_SECRET / BRAND_SESSION_SECRET) must be set.');
  }
  return crypto.createHash('sha256').update(secret, 'utf8').digest();
};

export function encryptSocialToken(plaintext: string): string {
  const trimmed = plaintext.trim();
  if (!trimmed) throw new Error('Cannot encrypt empty social token.');
  const key = getTokenEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(TOKEN_AAD);
  const encrypted = Buffer.concat([cipher.update(trimmed, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    TOKEN_CIPHER_VERSION,
    iv.toString('base64url'),
    tag.toString('base64url'),
    encrypted.toString('base64url'),
  ].join('.');
}

export function decryptSocialToken(ciphertext: string | null | undefined): string | null {
  if (!ciphertext || typeof ciphertext !== 'string') return null;
  const parts = ciphertext.split('.');
  if (parts.length !== 4 || parts[0] !== TOKEN_CIPHER_VERSION) return null;
  try {
    const key = getTokenEncryptionKey();
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const encrypted = Buffer.from(parts[3], 'base64url');
    if (iv.length !== 12 || tag.length !== 16 || encrypted.length === 0) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(TOKEN_AAD);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function createPkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  return { codeVerifier, codeChallenge };
}

export interface SignedOAuthState {
  creatorId: string;
  provider: SocialOAuthProvider;
  nonce: string;
  codeVerifier?: string;
  preview?: boolean;
  exp: number;
}

export function signOAuthState(input: Omit<SignedOAuthState, 'exp'>): string {
  const payload: SignedOAuthState = {
    ...input,
    exp: Date.now() + STATE_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getOAuthStateSecret())
    .update(`social_oauth.${encoded}`)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyOAuthState(raw: string | undefined, expectedProvider: SocialOAuthProvider): SignedOAuthState | null {
  if (!raw || !raw.includes('.')) return null;
  const [encoded, sig] = raw.split('.');
  if (!encoded || !sig) return null;
  try {
    const expected = crypto
      .createHmac('sha256', getOAuthStateSecret())
      .update(`social_oauth.${encoded}`)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SignedOAuthState;
    if (parsed.provider !== expectedProvider || !parsed.creatorId || !parsed.nonce) return null;
    if (!Number.isFinite(parsed.exp) || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function resolveOAuthCallbackState(input: {
  cookieValue: string | undefined;
  stateParam: string;
  expectedProvider: SocialOAuthProvider;
  sessionCreatorId: string | null;
}): SignedOAuthState | null {
  const fromCookie = verifyOAuthState(input.cookieValue, input.expectedProvider);
  if (
    fromCookie
    && input.stateParam
    && (fromCookie.nonce === input.stateParam || input.cookieValue === input.stateParam)
  ) {
    return fromCookie;
  }

  // Fallback when cross-domain redirect (e.g. www -> apex) or browser privacy strips the short-lived state cookie:
  // still 100% CSRF-safe because stateParam itself carries an HMAC-SHA256 signature AND must match the active creator session.
  const fromParam = verifyOAuthState(input.stateParam, input.expectedProvider);
  if (fromParam && input.sessionCreatorId && fromParam.creatorId === input.sessionCreatorId) {
    return fromParam;
  }
  return null;
}

function isUndefinedColumnError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: string }).code;
  if (code === '42703') return true;
  const message = (err as { message?: string }).message || '';
  return (
    message.includes('oauth_access_token_enc')
    || message.includes('oauth_profile_meta')
    || message.includes('does not exist')
  );
}

export const TIKTOK_USER_INFO_FIELDS =
  'open_id,username,display_name,avatar_url,bio_description,profile_deep_link,is_verified,follower_count,following_count,likes_count,video_count';

export const TIKTOK_VIDEO_LIST_FIELDS =
  'id,title,video_description,cover_image_url,share_url,create_time,view_count,like_count,comment_count,share_count';

export interface TikTokProfileDetails {
  openId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string;
  profileDeepLink: string;
  isVerified: boolean | null;
  followerCount: number | null;
  followingCount: number | null;
  likesCount: number | null;
  videoCount: number | null;
  syncedAt: string;
}

export interface TikTokRecentVideo {
  id: string;
  title: string;
  coverImageUrl: string | null;
  shareUrl: string;
  createTime: string | null;
  views: number;
  likes: number;
  comments: number;
  shares: number;
}

export interface TikTokShowcaseData {
  profile: TikTokProfileDetails;
  videos: TikTokRecentVideo[];
  source: 'live' | 'cached';
  videosError?: string | null;
}

type FetchFn = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

function safeHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function toOptionalCount(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n);
}

function toCount(value: unknown): number {
  return toOptionalCount(value) ?? 0;
}

export async function fetchTikTokUserProfile(
  accessToken: string,
  fetchFn: FetchFn = fetch,
): Promise<TikTokProfileDetails | null> {
  const token = accessToken.trim();
  if (!token) return null;

  const queryFields = async (fields: string) => {
    const res = await fetchFn(`https://open.tiktokapis.com/v2/user/info/?fields=${fields}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8_000),
    });
    const json = (await res.json().catch(() => null)) as {
      data?: {
        user?: {
          open_id?: string;
          username?: string;
          display_name?: string;
          avatar_url?: string;
          bio_description?: string;
          profile_deep_link?: string;
          is_verified?: boolean;
          follower_count?: number;
          following_count?: number;
          likes_count?: number;
          video_count?: number;
        };
      };
      error?: { code?: string; message?: string };
    } | null;
    if (!res.ok || !json?.data?.user) {
      return { ok: false as const, code: json?.error?.code || `http_${res.status}` };
    }
    if (json.error?.code && json.error.code !== 'ok') {
      return { ok: false as const, code: json.error.code };
    }
    return { ok: true as const, user: json.data.user };
  };

  let fetched = await queryFields(TIKTOK_USER_INFO_FIELDS);
  if (!fetched.ok) {
    // Graceful fallback if an older token only has basic scopes
    fetched = await queryFields('open_id,display_name,avatar_url');
  }
  if (!fetched.ok) return null;

  const u = fetched.user;
  const username = String(u.username || '').trim().replace(/^@+/, '');
  const displayName = String(u.display_name || '').trim() || (username ? `@${username}` : 'TikTok Creator');
  const fallbackProfileUrl = username ? `https://www.tiktok.com/@${username}` : 'https://www.tiktok.com/';
  const profileDeepLink = safeHttpsUrl(u.profile_deep_link) || fallbackProfileUrl;

  return {
    openId: String(u.open_id || '').trim(),
    username,
    displayName,
    avatarUrl: safeHttpsUrl(u.avatar_url),
    bio: String(u.bio_description || '').trim().slice(0, 400),
    profileDeepLink,
    isVerified: typeof u.is_verified === 'boolean' ? u.is_verified : null,
    followerCount: toOptionalCount(u.follower_count),
    followingCount: toOptionalCount(u.following_count),
    likesCount: toOptionalCount(u.likes_count),
    videoCount: toOptionalCount(u.video_count),
    syncedAt: new Date().toISOString(),
  };
}

export async function fetchTikTokRecentVideos(
  accessToken: string,
  options: { maxCount?: number; username?: string; fetchFn?: FetchFn } = {},
): Promise<{ ok: true; videos: TikTokRecentVideo[] } | { ok: false; error: string }> {
  const token = accessToken.trim();
  if (!token) return { ok: false, error: 'tiktok_token_missing' };
  const maxCount = Math.min(Math.max(Math.round(options.maxCount ?? 5), 1), 20);
  const fetchFn = options.fetchFn || fetch;

  try {
    const res = await fetchFn(
      `https://open.tiktokapis.com/v2/video/list/?fields=${TIKTOK_VIDEO_LIST_FIELDS}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ max_count: maxCount }),
        signal: AbortSignal.timeout(8_000),
      },
    );
    if (!res.ok) {
      return { ok: false, error: `tiktok_video_list_http_${res.status}` };
    }
    const json = (await res.json().catch(() => null)) as {
      data?: {
        videos?: Array<{
          id?: string;
          title?: string;
          video_description?: string;
          cover_image_url?: string;
          share_url?: string;
          create_time?: number;
          view_count?: number;
          like_count?: number;
          comment_count?: number;
          share_count?: number;
        }>;
      };
      error?: { code?: string; message?: string };
    } | null;

    if (!json) return { ok: false, error: 'tiktok_video_list_invalid_json' };
    if (json.error?.code && json.error.code !== 'ok') {
      return { ok: false, error: `tiktok_api_${json.error.code}` };
    }

    const rawVideos = Array.isArray(json.data?.videos) ? json.data.videos : [];
    const cleanUser = (options.username || '').trim().replace(/^@+/, '');
    const videos: TikTokRecentVideo[] = rawVideos
      .slice(0, maxCount)
      .filter((v) => Boolean(v?.id))
      .map((v) => {
        const id = String(v.id);
        const titleCandidate = String(v.title || '').trim() || String(v.video_description || '').trim();
        const createSec = typeof v.create_time === 'number' && Number.isFinite(v.create_time) && v.create_time > 0
          ? v.create_time
          : null;
        const fallbackShare = cleanUser
          ? `https://www.tiktok.com/@${cleanUser}/video/${id}`
          : `https://www.tiktok.com/video/${id}`;
        return {
          id,
          title: (titleCandidate || 'TikTok-Video').slice(0, 140),
          coverImageUrl: safeHttpsUrl(v.cover_image_url),
          shareUrl: safeHttpsUrl(v.share_url) || fallbackShare,
          createTime: createSec ? new Date(createSec * 1000).toISOString() : null,
          views: toCount(v.view_count),
          likes: toCount(v.like_count),
          comments: toCount(v.comment_count),
          shares: toCount(v.share_count),
        };
      });

    return { ok: true, videos };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message.slice(0, 120) : 'tiktok_video_list_failed' };
  }
}

async function refreshTikTokTokenInternal(
  refreshToken: string,
  fetchFn: FetchFn = fetch,
): Promise<{ accessToken: string; refreshToken?: string; expiresInSeconds: number } | null> {
  if (!isTikTokOAuthConfigured() || !refreshToken.trim()) return null;
  try {
    const res = await fetchFn('https://open.tiktokapis.com/v2/oauth/token/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_key: process.env.TIKTOK_CLIENT_KEY!.trim(),
        client_secret: process.env.TIKTOK_CLIENT_SECRET!.trim(),
        grant_type: 'refresh_token',
        refresh_token: refreshToken.trim(),
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (!json.access_token) return null;
    return {
      accessToken: json.access_token,
      refreshToken: json.refresh_token,
      expiresInSeconds: typeof json.expires_in === 'number' && json.expires_in > 0 ? json.expires_in : 86400,
    };
  } catch {
    return null;
  }
}

export async function revokeTikTokOAuthToken(
  token: string | null | undefined,
  fetchFn: FetchFn = fetch,
): Promise<boolean> {
  if (!isTikTokOAuthConfigured() || !token?.trim()) return false;
  try {
    const res = await fetchFn('https://open.tiktokapis.com/v2/oauth/revoke/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_key: process.env.TIKTOK_CLIENT_KEY!.trim(),
        client_secret: process.env.TIKTOK_CLIENT_SECRET!.trim(),
        token: token.trim(),
      }),
      signal: AbortSignal.timeout(6_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function parseCachedTikTokShowcase(
  row: {
    handle?: string | null;
    canonical_handle?: string | null;
    url?: string | null;
    provider_account_id?: string | null;
    followers?: number | null;
    last_synced_at?: string | null;
    oauth_profile_meta?: Record<string, unknown> | null;
  },
): TikTokShowcaseData {
  const meta = (row.oauth_profile_meta && typeof row.oauth_profile_meta === 'object'
    ? row.oauth_profile_meta
    : {}) as Record<string, unknown>;
  const rawProfile = (meta.profile && typeof meta.profile === 'object'
    ? meta.profile
    : meta) as Record<string, unknown>;

  const username = String(rawProfile.username || row.canonical_handle || row.handle || '')
    .trim()
    .replace(/^@+/, '');
  const displayName = String(rawProfile.displayName || '').trim() || (username ? `@${username}` : 'TikTok Creator');
  const fallbackUrl = safeHttpsUrl(row.url) || (username ? `https://www.tiktok.com/@${username}` : 'https://www.tiktok.com/');

  const rawVideos = Array.isArray(meta.videos) ? meta.videos : [];
  const videos: TikTokRecentVideo[] = rawVideos
    .slice(0, 5)
    .filter((v): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && (v as Record<string, unknown>).id))
    .map((v) => ({
      id: String(v.id),
      title: String(v.title || 'TikTok-Video').slice(0, 140),
      coverImageUrl: safeHttpsUrl(v.coverImageUrl),
      shareUrl: safeHttpsUrl(v.shareUrl) || fallbackUrl,
      createTime: typeof v.createTime === 'string' && v.createTime ? v.createTime : null,
      views: toCount(v.views),
      likes: toCount(v.likes),
      comments: toCount(v.comments),
      shares: toCount(v.shares),
    }));

  return {
    profile: {
      openId: String(rawProfile.openId || row.provider_account_id || ''),
      username,
      displayName,
      avatarUrl: safeHttpsUrl(rawProfile.avatarUrl),
      bio: String(rawProfile.bio || '').trim(),
      profileDeepLink: safeHttpsUrl(rawProfile.profileDeepLink) || fallbackUrl,
      isVerified: typeof rawProfile.isVerified === 'boolean' ? rawProfile.isVerified : null,
      followerCount: toOptionalCount(rawProfile.followerCount) ?? toOptionalCount(row.followers),
      followingCount: toOptionalCount(rawProfile.followingCount),
      likesCount: toOptionalCount(rawProfile.likesCount),
      videoCount: toOptionalCount(rawProfile.videoCount),
      syncedAt:
        typeof rawProfile.syncedAt === 'string' && rawProfile.syncedAt
          ? rawProfile.syncedAt
          : row.last_synced_at
            ? new Date(row.last_synced_at).toISOString()
            : new Date().toISOString(),
    },
    videos,
    source: 'cached',
  };
}

/**
 * Loads the logged-in creator's connected TikTok profile details (user.info.*)
 * and latest 5 public videos (video.list) live from TikTok Display API v2,
 * refreshing expired tokens automatically and falling back to cached metadata if needed.
 */
export async function loadCreatorTikTokShowcase(
  sql: DatabaseClient,
  creatorId: string,
  options: { fetchFn?: FetchFn } = {},
): Promise<TikTokShowcaseData | null> {
  const fetchFn = options.fetchFn || fetch;
  let row: {
    id: string;
    handle: string | null;
    canonical_handle: string | null;
    url: string | null;
    provider_account_id: string | null;
    followers: number | null;
    oauth_access_token_enc: string | null;
    oauth_refresh_token_enc: string | null;
    oauth_token_expires_at: string | null;
    last_synced_at: string | null;
    oauth_profile_meta?: Record<string, unknown> | null;
  } | undefined;

  let hasMetaColumn = true;
  try {
    const [found] = (await sql.query(
      `SELECT id, handle, canonical_handle, url, provider_account_id, followers,
              oauth_access_token_enc, oauth_refresh_token_enc, oauth_token_expires_at,
              last_synced_at, oauth_profile_meta
       FROM creator_social_accounts
       WHERE creator_id = $1
         AND lower(platform) = 'tiktok'
         AND verification_method = 'oauth'
         AND verified_at IS NOT NULL
       ORDER BY verified_at DESC NULLS LAST, last_synced_at DESC NULLS LAST
       LIMIT 1`,
      [creatorId],
    )) as unknown as Array<NonNullable<typeof row>>;
    row = found;
  } catch (err) {
    if (!isUndefinedColumnError(err)) throw err;
    hasMetaColumn = false;
    try {
      const [found] = (await sql.query(
        `SELECT id, handle, canonical_handle, url, provider_account_id, followers,
                oauth_access_token_enc, oauth_refresh_token_enc, oauth_token_expires_at,
                last_synced_at
         FROM creator_social_accounts
         WHERE creator_id = $1
           AND lower(platform) = 'tiktok'
           AND verification_method = 'oauth'
           AND verified_at IS NOT NULL
         ORDER BY verified_at DESC NULLS LAST, last_synced_at DESC NULLS LAST
         LIMIT 1`,
        [creatorId],
      )) as unknown as Array<NonNullable<typeof row>>;
      row = found;
    } catch (err2) {
      if (isUndefinedColumnError(err2)) return null;
      throw err2;
    }
  }

  if (!row) return null;

  const cached = parseCachedTikTokShowcase(row);
  let accessToken = decryptSocialToken(row.oauth_access_token_enc);
  const refreshToken = decryptSocialToken(row.oauth_refresh_token_enc);
  const isExpired =
    row.oauth_token_expires_at != null
    && Number.isFinite(Date.parse(row.oauth_token_expires_at))
    && Date.parse(row.oauth_token_expires_at) <= Date.now() + 60_000;

  if ((!accessToken || isExpired) && refreshToken) {
    const refreshed = await refreshTikTokTokenInternal(refreshToken, fetchFn);
    if (refreshed) {
      accessToken = refreshed.accessToken;
      const nextAccessEnc = encryptSocialToken(refreshed.accessToken);
      const nextRefreshEnc = refreshed.refreshToken ? encryptSocialToken(refreshed.refreshToken) : null;
      const nextExpiresAt = new Date(Date.now() + refreshed.expiresInSeconds * 1000).toISOString();
      try {
        await sql.query(
          `UPDATE creator_social_accounts
           SET oauth_access_token_enc = $2,
               oauth_refresh_token_enc = COALESCE($3, oauth_refresh_token_enc),
               oauth_token_expires_at = $4::timestamptz,
               oauth_last_error = '',
               last_synced_at = now()
           WHERE id = $1`,
          [row.id, nextAccessEnc, nextRefreshEnc, nextExpiresAt],
        );
      } catch {
        // non-fatal
      }
    }
  }

  if (!accessToken) {
    return cached;
  }

  const [liveProfile, liveVideosRes] = await Promise.all([
    fetchTikTokUserProfile(accessToken, fetchFn),
    fetchTikTokRecentVideos(accessToken, {
      maxCount: 5,
      username: cached.profile.username,
      fetchFn,
    }),
  ]);

  if (!liveProfile && !liveVideosRes.ok) {
    return {
      ...cached,
      videosError: liveVideosRes.error,
    };
  }

  const mergedProfile: TikTokProfileDetails = liveProfile
    ? {
        ...liveProfile,
        username: liveProfile.username || cached.profile.username,
        profileDeepLink: liveProfile.profileDeepLink || cached.profile.profileDeepLink,
      }
    : cached.profile;
  const mergedVideos = liveVideosRes.ok ? liveVideosRes.videos : cached.videos;
  const metaPayload = { profile: mergedProfile, videos: mergedVideos };

  // Best-effort cache update so subsequent loads stay fast and resilient
  try {
    if (hasMetaColumn) {
      await sql.query(
        `UPDATE creator_social_accounts
         SET followers = COALESCE($2, followers),
             oauth_profile_meta = $3::jsonb,
             last_synced_at = now()
         WHERE id = $1`,
        [row.id, mergedProfile.followerCount, JSON.stringify(metaPayload)],
      );
    } else if (mergedProfile.followerCount !== null) {
      await sql.query(
        `UPDATE creator_social_accounts
         SET followers = $2, last_synced_at = now()
         WHERE id = $1`,
        [row.id, mergedProfile.followerCount],
      );
    }
  } catch {
    // non-fatal cache write
  }

  return {
    profile: mergedProfile,
    videos: mergedVideos,
    source: 'live',
    videosError: liveVideosRes.ok ? null : liveVideosRes.error,
  };
}

export type InstagramLoginMode = 'unified' | 'facebook_business' | 'instagram_direct';

export interface InstagramProfileDetails {
  igUserId: string;
  clientBusinessId: string | null;
  username: string;
  name: string;
  avatarUrl: string | null;
  bio: string;
  profileUrl: string;
  followerCount: number | null;
  mediaCount: number | null;
  loginMode: InstagramLoginMode;
  syncedAt: string;
}

export interface InstagramRecentMedia {
  id: string;
  caption: string;
  mediaType: string;
  thumbnailUrl: string | null;
  permalink: string;
  timestamp: string | null;
  views: number | null;
  likes: number;
  comments: number;
  shares: number | null;
}

export interface InstagramShowcaseData {
  profile: InstagramProfileDetails;
  media: InstagramRecentMedia[];
  source: 'live' | 'cached';
  mediaError?: string | null;
}

interface RawMetaInstagramAccount {
  id?: string;
  user_id?: string;
  username?: string;
  name?: string;
  followers_count?: number;
  media_count?: number;
  profile_picture_url?: string;
  biography?: string;
}

function buildInstagramProfileFromRaw(
  raw: RawMetaInstagramAccount,
  options: {
    fallbackId?: string;
    clientBusinessId?: string | null;
    loginMode: InstagramLoginMode;
  },
): InstagramProfileDetails {
  const igUserId = String(raw.id || raw.user_id || options.fallbackId || '').trim();
  const username = String(raw.username || '').trim().replace(/^@+/, '');
  const name = String(raw.name || '').trim() || (username ? `@${username}` : 'Instagram Creator');
  const profileUrl = username ? `https://www.instagram.com/${username}/` : 'https://www.instagram.com/';
  return {
    igUserId,
    clientBusinessId: options.clientBusinessId ?? null,
    username,
    name,
    avatarUrl: safeHttpsUrl(raw.profile_picture_url),
    bio: String(raw.biography || '').trim().slice(0, 400),
    profileUrl,
    followerCount: toOptionalCount(raw.followers_count),
    mediaCount: toOptionalCount(raw.media_count),
    loginMode: options.loginMode,
    syncedAt: new Date().toISOString(),
  };
}

export async function fetchInstagramProfile(
  igUserId: string,
  accessToken: string,
  options: {
    mode?: InstagramLoginMode;
    clientBusinessId?: string | null;
    graphVersion?: string;
    fetchFn?: FetchFn;
  } = {},
): Promise<InstagramProfileDetails | null> {
  const token = accessToken.trim();
  const id = igUserId.trim();
  if (!token) return null;

  const mode = options.mode || 'unified';
  const fetchFn = options.fetchFn || fetch;
  const version = options.graphVersion || getMetaGraphApiVersion();
  const baseUrl =
    mode === 'instagram_direct'
      ? 'https://graph.instagram.com/me'
      : `https://graph.facebook.com/${version}/${encodeURIComponent(id)}`;

  if (mode !== 'instagram_direct' && !id) return null;

  const queryProfile = async (fields: string) => {
    const url = new URL(baseUrl);
    url.searchParams.set('fields', fields);
    url.searchParams.set('access_token', token);
    const res = await fetchFn(url.toString(), { signal: AbortSignal.timeout(8_000) });
    const json = (await res.json().catch(() => null)) as
      | (RawMetaInstagramAccount & { error?: { message?: string; code?: number } })
      | null;
    if (!res.ok || !json || json.error) return null;
    return json;
  };

  let raw = await queryProfile(
    mode === 'instagram_direct'
      ? 'user_id,username,name,followers_count,media_count,profile_picture_url,biography'
      : 'id,username,name,followers_count,media_count,profile_picture_url,biography',
  );
  if (!raw) {
    raw = await queryProfile(
      mode === 'instagram_direct' ? 'user_id,username,followers_count' : 'id,username,name,followers_count',
    );
  }
  if (!raw) return null;

  return buildInstagramProfileFromRaw(raw, {
    fallbackId: id,
    clientBusinessId: options.clientBusinessId ?? null,
    loginMode: mode,
  });
}

/**
 * Resolves the authorized Instagram professional account(s) for Meta Unified Login
 * via GET /me/assigned_instagram_accounts (no Facebook Page required) and falls back
 * gracefully to legacy Facebook Login for Business via GET /me/accounts.
 */
export async function resolveUnifiedInstagramAccounts(
  accessToken: string,
  options: { graphVersion?: string; fetchFn?: FetchFn } = {},
): Promise<
  | {
      ok: true;
      mode: 'unified' | 'facebook_business';
      clientBusinessId: string | null;
      account: InstagramProfileDetails;
    }
  | { ok: false; reason: 'no_business_account' | 'api_error'; error?: string }
> {
  const token = accessToken.trim();
  if (!token) return { ok: false, reason: 'api_error', error: 'missing_token' };

  const version = options.graphVersion || getMetaGraphApiVersion();
  const fetchFn = options.fetchFn || fetch;

  // Step 1: Best-effort capture of client_business_id (required by Meta for Unified Login token management)
  let clientBusinessId: string | null = null;
  try {
    const meUrl = new URL(`https://graph.facebook.com/${version}/me`);
    meUrl.searchParams.set('fields', 'client_business_id');
    meUrl.searchParams.set('access_token', token);
    const meRes = await fetchFn(meUrl.toString(), { signal: AbortSignal.timeout(6_000) });
    if (meRes.ok) {
      const meJson = (await meRes.json().catch(() => null)) as { client_business_id?: string } | null;
      if (meJson?.client_business_id) {
        clientBusinessId = String(meJson.client_business_id).trim() || null;
      }
    }
  } catch {
    // non-fatal
  }

  // Step 2: Meta Unified Login — GET /me/assigned_instagram_accounts
  const queryAssigned = async (fields: string) => {
    const url = new URL(`https://graph.facebook.com/${version}/me/assigned_instagram_accounts`);
    url.searchParams.set('fields', fields);
    url.searchParams.set('limit', '50');
    url.searchParams.set('access_token', token);
    const res = await fetchFn(url.toString(), { signal: AbortSignal.timeout(8_000) });
    const json = (await res.json().catch(() => null)) as {
      data?: RawMetaInstagramAccount[];
      error?: { message?: string; code?: number };
    } | null;
    if (!res.ok || !json || json.error) {
      return { ok: false as const, error: json?.error?.message || `http_${res.status}` };
    }
    return { ok: true as const, data: Array.isArray(json.data) ? json.data : [] };
  };

  let assigned = await queryAssigned('id,username,name,followers_count,media_count,profile_picture_url,biography');
  if (!assigned.ok) {
    assigned = await queryAssigned('id,username');
  }

  if (assigned.ok && assigned.data.length > 0) {
    const valid = assigned.data.filter((item) => Boolean(item?.id));
    if (valid.length > 0) {
      valid.sort((a, b) => (b.followers_count || 0) - (a.followers_count || 0));
      const picked = valid[0];
      const needsHydration =
        picked.followers_count === undefined
        || picked.profile_picture_url === undefined
        || picked.media_count === undefined;
      const hydrated = needsHydration
        ? await fetchInstagramProfile(String(picked.id), token, {
            mode: 'unified',
            clientBusinessId,
            graphVersion: version,
            fetchFn,
          })
        : null;
      const account =
        hydrated
        || buildInstagramProfileFromRaw(picked, {
          clientBusinessId,
          loginMode: 'unified',
        });
      return { ok: true, mode: 'unified', clientBusinessId, account };
    }
  }

  // Step 3: Graceful fallback for legacy Facebook Login for Business (Page-linked IG accounts)
  try {
    const accountsUrl = new URL(`https://graph.facebook.com/${version}/me/accounts`);
    accountsUrl.searchParams.set(
      'fields',
      'id,name,instagram_business_account{id,username,name,followers_count,media_count,profile_picture_url,biography}',
    );
    accountsUrl.searchParams.set('limit', '50');
    accountsUrl.searchParams.set('access_token', token);
    const accountsRes = await fetchFn(accountsUrl.toString(), { signal: AbortSignal.timeout(8_000) });
    const accountsJson = (await accountsRes.json().catch(() => null)) as {
      data?: Array<{ instagram_business_account?: RawMetaInstagramAccount }>;
      error?: { message?: string };
    } | null;

    if (accountsRes.ok && accountsJson && !accountsJson.error) {
      const igAccounts = (Array.isArray(accountsJson.data) ? accountsJson.data : [])
        .map((page) => page.instagram_business_account)
        .filter((ig): ig is RawMetaInstagramAccount => Boolean(ig?.id));

      if (igAccounts.length > 0) {
        igAccounts.sort((a, b) => (b.followers_count || 0) - (a.followers_count || 0));
        return {
          ok: true,
          mode: 'facebook_business',
          clientBusinessId,
          account: buildInstagramProfileFromRaw(igAccounts[0], {
            clientBusinessId,
            loginMode: 'facebook_business',
          }),
        };
      }
      return { ok: false, reason: 'no_business_account' };
    }

    if (assigned.ok) {
      return { ok: false, reason: 'no_business_account' };
    }
    return {
      ok: false,
      reason: 'api_error',
      error: accountsJson?.error?.message || assigned.error || `http_${accountsRes.status}`,
    };
  } catch (err) {
    if (assigned.ok) return { ok: false, reason: 'no_business_account' };
    return {
      ok: false,
      reason: 'api_error',
      error: err instanceof Error ? err.message.slice(0, 120) : 'instagram_resolve_failed',
    };
  }
}

export async function fetchInstagramRecentMedia(
  igUserId: string,
  accessToken: string,
  options: {
    maxCount?: number;
    mode?: InstagramLoginMode;
    graphVersion?: string;
    fetchFn?: FetchFn;
  } = {},
): Promise<{ ok: true; media: InstagramRecentMedia[] } | { ok: false; error: string }> {
  const token = accessToken.trim();
  const id = igUserId.trim();
  if (!token) return { ok: false, error: 'instagram_token_missing' };

  const mode = options.mode || 'unified';
  const maxCount = Math.min(Math.max(Math.round(options.maxCount ?? 5), 1), 12);
  const version = options.graphVersion || getMetaGraphApiVersion();
  const fetchFn = options.fetchFn || fetch;
  const apiBase =
    mode === 'instagram_direct'
      ? 'https://graph.instagram.com'
      : `https://graph.facebook.com/${version}`;

  if (mode !== 'instagram_direct' && !id) {
    return { ok: false, error: 'instagram_account_id_missing' };
  }

  try {
    const mediaPath =
      mode === 'instagram_direct'
        ? `${apiBase}/me/media`
        : `${apiBase}/${encodeURIComponent(id)}/media`;
    const listUrl = new URL(mediaPath);
    listUrl.searchParams.set(
      'fields',
      'id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count',
    );
    listUrl.searchParams.set('limit', String(maxCount));
    listUrl.searchParams.set('access_token', token);

    const listRes = await fetchFn(listUrl.toString(), { signal: AbortSignal.timeout(8_000) });
    if (!listRes.ok) {
      return { ok: false, error: `instagram_media_http_${listRes.status}` };
    }
    const listJson = (await listRes.json().catch(() => null)) as {
      data?: Array<{
        id?: string;
        caption?: string;
        media_type?: string;
        media_product_type?: string;
        media_url?: string;
        thumbnail_url?: string;
        permalink?: string;
        timestamp?: string;
        like_count?: number;
        comments_count?: number;
      }>;
      error?: { code?: number; message?: string };
    } | null;

    if (!listJson) return { ok: false, error: 'instagram_media_invalid_json' };
    if (listJson.error) return { ok: false, error: `instagram_api_${listJson.error.code || 'error'}` };

    const rawItems = (Array.isArray(listJson.data) ? listJson.data : [])
      .filter((item) => Boolean(item?.id))
      .slice(0, maxCount);

    const readMediaInsights = async (mediaId: string): Promise<{ views: number | null; shares: number | null }> => {
      const fetchMetric = async (metrics: string) => {
        const u = new URL(`${apiBase}/${encodeURIComponent(mediaId)}/insights`);
        u.searchParams.set('metric', metrics);
        u.searchParams.set('access_token', token);
        const r = await fetchFn(u.toString(), { signal: AbortSignal.timeout(6_000) });
        if (!r.ok) return null;
        const body = (await r.json().catch(() => null)) as {
          data?: Array<{ name?: string; values?: Array<{ value?: number }> }>;
        } | null;
        return Array.isArray(body?.data) ? body.data : null;
      };

      try {
        let data = await fetchMetric('views,shares');
        if (!data || data.length === 0) {
          data = await fetchMetric('views');
        }
        if (!data || data.length === 0) {
          data = await fetchMetric('plays');
        }
        if (!data) return { views: null, shares: null };
        let views: number | null = null;
        let shares: number | null = null;
        for (const metric of data) {
          const val = toOptionalCount(metric.values?.[0]?.value);
          if ((metric.name === 'views' || metric.name === 'plays') && val !== null) {
            views = val;
          } else if (metric.name === 'shares' && val !== null) {
            shares = val;
          }
        }
        return { views, shares };
      } catch {
        return { views: null, shares: null };
      }
    };

    const media = await Promise.all(
      rawItems.map(async (item): Promise<InstagramRecentMedia> => {
        const mediaId = String(item.id);
        const insights = await readMediaInsights(mediaId);
        const mediaType = String(item.media_product_type || item.media_type || 'POST').toUpperCase();
        const rawType = String(item.media_type || '').toUpperCase();
        const thumb =
          safeHttpsUrl(item.thumbnail_url)
          || (rawType !== 'VIDEO' ? safeHttpsUrl(item.media_url) : null);
        const caption = String(item.caption || '').trim().replace(/\s+/g, ' ');
        return {
          id: mediaId,
          caption: (caption || (mediaType === 'REELS' ? 'Instagram Reel' : 'Instagram-Beitrag')).slice(0, 140),
          mediaType,
          thumbnailUrl: thumb,
          permalink: safeHttpsUrl(item.permalink) || 'https://www.instagram.com/',
          timestamp: typeof item.timestamp === 'string' && item.timestamp ? item.timestamp : null,
          views: insights.views,
          likes: toCount(item.like_count),
          comments: toCount(item.comments_count),
          shares: insights.shares,
        };
      }),
    );

    return { ok: true, media };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message.slice(0, 120) : 'instagram_media_failed',
    };
  }
}

function detectInstagramLoginModeFromRow(row: {
  oauth_scope?: string | null;
  provider_account_id?: string | null;
}): InstagramLoginMode {
  const scope = (row.oauth_scope || '').toLowerCase();
  if (scope.startsWith('unified:')) return 'unified';
  if (scope.startsWith('facebook_business:') || scope.includes('instagram_manage_insights')) {
    return 'facebook_business';
  }
  if (isInstagramFacebookBusinessLogin() && row.provider_account_id) {
    return 'unified';
  }
  return 'instagram_direct';
}

function parseCachedInstagramShowcase(row: {
  handle?: string | null;
  canonical_handle?: string | null;
  url?: string | null;
  provider_account_id?: string | null;
  followers?: number | null;
  oauth_scope?: string | null;
  last_synced_at?: string | null;
  oauth_profile_meta?: Record<string, unknown> | null;
}): InstagramShowcaseData {
  const meta = (row.oauth_profile_meta && typeof row.oauth_profile_meta === 'object'
    ? row.oauth_profile_meta
    : {}) as Record<string, unknown>;
  const rawProfile = (meta.profile && typeof meta.profile === 'object'
    ? meta.profile
    : meta) as Record<string, unknown>;

  const loginMode = detectInstagramLoginModeFromRow(row);
  const username = String(rawProfile.username || row.canonical_handle || row.handle || '')
    .trim()
    .replace(/^@+/, '');
  const name = String(rawProfile.name || '').trim() || (username ? `@${username}` : 'Instagram Creator');
  const fallbackUrl =
    safeHttpsUrl(row.url) || (username ? `https://www.instagram.com/${username}/` : 'https://www.instagram.com/');

  const rawMedia = Array.isArray(meta.media) ? meta.media : [];
  const media: InstagramRecentMedia[] = rawMedia
    .slice(0, 5)
    .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object' && (m as Record<string, unknown>).id))
    .map((m) => ({
      id: String(m.id),
      caption: String(m.caption || 'Instagram-Beitrag').slice(0, 140),
      mediaType: String(m.mediaType || 'POST'),
      thumbnailUrl: safeHttpsUrl(m.thumbnailUrl),
      permalink: safeHttpsUrl(m.permalink) || fallbackUrl,
      timestamp: typeof m.timestamp === 'string' && m.timestamp ? m.timestamp : null,
      views: toOptionalCount(m.views),
      likes: toCount(m.likes),
      comments: toCount(m.comments),
      shares: toOptionalCount(m.shares),
    }));

  return {
    profile: {
      igUserId: String(rawProfile.igUserId || row.provider_account_id || ''),
      clientBusinessId:
        typeof rawProfile.clientBusinessId === 'string'
          ? rawProfile.clientBusinessId
          : typeof meta.clientBusinessId === 'string'
            ? meta.clientBusinessId
            : null,
      username,
      name,
      avatarUrl: safeHttpsUrl(rawProfile.avatarUrl),
      bio: String(rawProfile.bio || '').trim(),
      profileUrl: safeHttpsUrl(rawProfile.profileUrl) || fallbackUrl,
      followerCount: toOptionalCount(rawProfile.followerCount) ?? toOptionalCount(row.followers),
      mediaCount: toOptionalCount(rawProfile.mediaCount),
      loginMode,
      syncedAt:
        typeof rawProfile.syncedAt === 'string' && rawProfile.syncedAt
          ? rawProfile.syncedAt
          : row.last_synced_at
            ? new Date(row.last_synced_at).toISOString()
            : new Date().toISOString(),
    },
    media,
    source: 'cached',
  };
}

/**
 * Loads the logged-in creator's connected Instagram profile (instagram_basic)
 * and latest 5 posts/Reels with live insights views & shares (instagram_manage_insights),
 * supporting Meta Unified Login, Facebook Login for Business, and Direct Instagram Login.
 */
export async function loadCreatorInstagramShowcase(
  sql: DatabaseClient,
  creatorId: string,
  options: { fetchFn?: FetchFn; graphVersion?: string } = {},
): Promise<InstagramShowcaseData | null> {
  const fetchFn = options.fetchFn || fetch;
  let row: {
    id: string;
    handle: string | null;
    canonical_handle: string | null;
    url: string | null;
    provider_account_id: string | null;
    followers: number | null;
    oauth_scope: string | null;
    oauth_access_token_enc: string | null;
    last_synced_at: string | null;
    oauth_profile_meta?: Record<string, unknown> | null;
  } | undefined;

  let hasMetaColumn = true;
  try {
    const [found] = (await sql.query(
      `SELECT id, handle, canonical_handle, url, provider_account_id, followers,
              oauth_scope, oauth_access_token_enc, last_synced_at, oauth_profile_meta
       FROM creator_social_accounts
       WHERE creator_id = $1
         AND lower(platform) = 'instagram'
         AND verification_method = 'oauth'
         AND verified_at IS NOT NULL
       ORDER BY verified_at DESC NULLS LAST, last_synced_at DESC NULLS LAST
       LIMIT 1`,
      [creatorId],
    )) as unknown as Array<NonNullable<typeof row>>;
    row = found;
  } catch (err) {
    if (!isUndefinedColumnError(err)) throw err;
    hasMetaColumn = false;
    try {
      const [found] = (await sql.query(
        `SELECT id, handle, canonical_handle, url, provider_account_id, followers,
                oauth_scope, oauth_access_token_enc, last_synced_at
         FROM creator_social_accounts
         WHERE creator_id = $1
           AND lower(platform) = 'instagram'
           AND verification_method = 'oauth'
           AND verified_at IS NOT NULL
         ORDER BY verified_at DESC NULLS LAST, last_synced_at DESC NULLS LAST
         LIMIT 1`,
        [creatorId],
      )) as unknown as Array<NonNullable<typeof row>>;
      row = found;
    } catch (err2) {
      if (isUndefinedColumnError(err2)) return null;
      throw err2;
    }
  }

  if (!row) return null;

  const cached = parseCachedInstagramShowcase(row);
  const accessToken = decryptSocialToken(row.oauth_access_token_enc);
  if (!accessToken) return cached;

  const mode = cached.profile.loginMode;
  const igUserId = cached.profile.igUserId;

  const [liveProfile, liveMediaRes] = await Promise.all([
    fetchInstagramProfile(igUserId, accessToken, {
      mode,
      clientBusinessId: cached.profile.clientBusinessId,
      graphVersion: options.graphVersion,
      fetchFn,
    }),
    fetchInstagramRecentMedia(igUserId, accessToken, {
      maxCount: 5,
      mode,
      graphVersion: options.graphVersion,
      fetchFn,
    }),
  ]);

  if (!liveProfile && !liveMediaRes.ok) {
    return {
      ...cached,
      mediaError: liveMediaRes.error,
    };
  }

  const mergedProfile: InstagramProfileDetails = liveProfile
    ? {
        ...liveProfile,
        username: liveProfile.username || cached.profile.username,
        profileUrl: liveProfile.profileUrl || cached.profile.profileUrl,
        clientBusinessId: liveProfile.clientBusinessId || cached.profile.clientBusinessId,
      }
    : cached.profile;
  const mergedMedia = liveMediaRes.ok ? liveMediaRes.media : cached.media;
  const metaPayload = {
    profile: mergedProfile,
    media: mergedMedia,
    clientBusinessId: mergedProfile.clientBusinessId,
  };

  try {
    if (hasMetaColumn) {
      await sql.query(
        `UPDATE creator_social_accounts
         SET followers = COALESCE($2, followers),
             oauth_profile_meta = $3::jsonb,
             last_synced_at = now()
         WHERE id = $1`,
        [row.id, mergedProfile.followerCount, JSON.stringify(metaPayload)],
      );
    } else if (mergedProfile.followerCount !== null) {
      await sql.query(
        `UPDATE creator_social_accounts
         SET followers = $2, last_synced_at = now()
         WHERE id = $1`,
        [row.id, mergedProfile.followerCount],
      );
    }
  } catch {
    // non-fatal cache write
  }

  return {
    profile: mergedProfile,
    media: mergedMedia,
    source: 'live',
    mediaError: liveMediaRes.ok ? null : liveMediaRes.error,
  };
}

export async function upsertVerifiedOAuthSocialAccount(
  sql: DatabaseClient,
  input: {
    creatorId: string;
    platform: SocialOAuthProvider;
    handle: string;
    url: string;
    providerAccountId: string;
    followers?: number | null;
    scope?: string;
    accessToken?: string | null;
    refreshToken?: string | null;
    expiresInSeconds?: number | null;
    profileMeta?: Record<string, unknown> | null;
  },
): Promise<void> {
  const canonical = input.handle.toLowerCase().replace(/^@/, '').replace(/[^a-z0-9._-]/g, '').slice(0, 60);
  const displayHandle = canonical ? `@${canonical}` : input.handle.slice(0, 60);
  const followers = typeof input.followers === 'number' && Number.isFinite(input.followers) && input.followers >= 0
    ? Math.round(input.followers)
    : null;
  const accessTokenEnc = input.accessToken?.trim() ? encryptSocialToken(input.accessToken) : null;
  const refreshTokenEnc = input.refreshToken?.trim() ? encryptSocialToken(input.refreshToken) : null;
  const tokenExpiresAt =
    typeof input.expiresInSeconds === 'number' && Number.isFinite(input.expiresInSeconds) && input.expiresInSeconds > 0
      ? new Date(Date.now() + Math.round(input.expiresInSeconds) * 1000).toISOString()
      : null;
  const profileMetaJson = input.profileMeta ? JSON.stringify(input.profileMeta) : null;

  const [existing] = (await sql.query(
    `SELECT id FROM creator_social_accounts
     WHERE creator_id = $1 AND lower(platform) = lower($2)
       AND (
         provider_account_id = $3
         OR ($4 <> '' AND lower(coalesce(canonical_handle, '')) = $4)
         OR ($4 <> '' AND lower(ltrim(coalesce(handle, ''), '@')) = $4)
         OR lower(rtrim(replace(url, '://www.', '://'), '/')) = lower(rtrim(replace($5, '://www.', '://'), '/'))
       )
     ORDER BY verified_at DESC NULLS LAST, created_at ASC
     LIMIT 1`,
    [input.creatorId, input.platform, input.providerAccountId, canonical, input.url],
  )) as unknown as Array<{ id: string }>;

  if (existing) {
    try {
      await sql.query(
        `UPDATE creator_social_accounts
         SET handle = $2,
             canonical_handle = NULLIF($3, ''),
             url = $4,
             provider_account_id = $5,
             followers = COALESCE($6, followers),
             oauth_scope = $7,
             oauth_access_token_enc = COALESCE($8, oauth_access_token_enc),
             oauth_refresh_token_enc = COALESCE($9, oauth_refresh_token_enc),
             oauth_token_expires_at = COALESCE($10::timestamptz, oauth_token_expires_at),
             oauth_last_error = '',
             verification_code = NULL,
             verification_method = 'oauth',
             verified_at = now(),
             last_synced_at = now()
         WHERE id = $1`,
        [
          existing.id,
          displayHandle,
          canonical,
          input.url,
          input.providerAccountId,
          followers,
          input.scope || '',
          accessTokenEnc,
          refreshTokenEnc,
          tokenExpiresAt,
        ],
      );
    } catch (err) {
      if (!isUndefinedColumnError(err)) throw err;
      await sql.query(
        `UPDATE creator_social_accounts
         SET handle = $2,
             canonical_handle = NULLIF($3, ''),
             url = $4,
             provider_account_id = $5,
             followers = COALESCE($6, followers),
             oauth_scope = $7,
             verification_code = NULL,
             verification_method = 'oauth',
             verified_at = now(),
             last_synced_at = now()
         WHERE id = $1`,
        [existing.id, displayHandle, canonical, input.url, input.providerAccountId, followers, input.scope || ''],
      );
    }

    if (profileMetaJson) {
      try {
        await sql.query(
          `UPDATE creator_social_accounts SET oauth_profile_meta = $2::jsonb WHERE id = $1`,
          [existing.id, profileMetaJson],
        );
      } catch (metaErr) {
        if (!isUndefinedColumnError(metaErr)) throw metaErr;
      }
    }

    // Clean up any stale unverified duplicate entries for the same handle/platform
    if (canonical) {
      await sql.query(
        `DELETE FROM creator_social_accounts
         WHERE creator_id = $1 AND lower(platform) = lower($2) AND id <> $3
           AND verified_at IS NULL
           AND (
             lower(coalesce(canonical_handle, '')) = $4
             OR lower(ltrim(coalesce(handle, ''), '@')) = $4
             OR lower(rtrim(replace(url, '://www.', '://'), '/')) = lower(rtrim(replace($5, '://www.', '://'), '/'))
           )`,
        [input.creatorId, input.platform, existing.id, canonical, input.url],
      );
    }
    return;
  }

  let insertedId: string | null = null;
  try {
    const [inserted] = (await sql.query(
      `INSERT INTO creator_social_accounts (
         creator_id, platform, handle, canonical_handle, url, provider_account_id,
         followers, oauth_scope, oauth_access_token_enc, oauth_refresh_token_enc,
         oauth_token_expires_at, oauth_last_error, verification_method, verified_at, last_synced_at
       ) VALUES ($1, $2, $3, NULLIF($4, ''), $5, $6, $7, $8, $9, $10, $11::timestamptz, '', 'oauth', now(), now())
       RETURNING id`,
      [
        input.creatorId,
        input.platform,
        displayHandle,
        canonical,
        input.url,
        input.providerAccountId,
        followers,
        input.scope || '',
        accessTokenEnc,
        refreshTokenEnc,
        tokenExpiresAt,
      ],
    )) as unknown as Array<{ id: string }>;
    insertedId = inserted?.id ? String(inserted.id) : null;
  } catch (err) {
    if (!isUndefinedColumnError(err)) throw err;
    const [inserted] = (await sql.query(
      `INSERT INTO creator_social_accounts (
         creator_id, platform, handle, canonical_handle, url, provider_account_id,
         followers, oauth_scope, verification_method, verified_at, last_synced_at
       ) VALUES ($1, $2, $3, NULLIF($4, ''), $5, $6, $7, $8, 'oauth', now(), now())
       RETURNING id`,
      [input.creatorId, input.platform, displayHandle, canonical, input.url, input.providerAccountId, followers, input.scope || ''],
    )) as unknown as Array<{ id: string }>;
    insertedId = inserted?.id ? String(inserted.id) : null;
  }

  if (insertedId && profileMetaJson) {
    try {
      await sql.query(
        `UPDATE creator_social_accounts SET oauth_profile_meta = $2::jsonb WHERE id = $1`,
        [insertedId, profileMetaJson],
      );
    } catch (metaErr) {
      if (!isUndefinedColumnError(metaErr)) throw metaErr;
    }
  }
}
