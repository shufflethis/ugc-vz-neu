const ALLOWED_HOSTS = new Set([
  'www.instagram.com',
  'instagram.com',
  'www.tiktok.com',
  'tiktok.com',
  'www.youtube.com',
  'youtube.com',
]);

const MAX_HTML_CHARS = 1_500_000;
const LOGIN_OR_CHALLENGE_PATH = /^\/(accounts\/login|login|challenge|checkpoint)/i;

export type BioVerifyResult =
  | { status: 'found'; via: 'direct' | 'geonode' }
  | { status: 'not_found'; via: 'direct' | 'geonode' }
  | { status: 'blocked' }
  | { status: 'invalid_url' }
  | { status: 'invalid_redirect' };

export interface VerifyPublicBioCodeInput {
  platform: string;
  url: string;
  handle?: string;
  code: string;
  geonodeApiKey?: string;
  directTimeoutMs?: number;
  geonodeTimeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export function htmlContainsCode(html: string, code: string): boolean {
  const needle = code.trim().toUpperCase();
  if (!needle) return false;
  return html.toUpperCase().includes(needle);
}

export function isInstagramProfileHtml(html: string, handle?: string): boolean {
  if (!html) return false;

  const hasOgProfileType =
    /<meta[^>]+property=["']og:type["'][^>]+content=["']profile["']/i.test(html)
    || /<meta[^>]+content=["']profile["'][^>]+property=["']og:type["']/i.test(html);
  const hasOnInstagramMeta = /on Instagram:/i.test(html);

  let hasHandleMeta = false;
  const cleanHandle = (handle || '').trim().replace(/^@+/, '').toLowerCase();
  if (cleanHandle) {
    const escaped = cleanHandle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const metaDescRegex = new RegExp(
      `<meta[^>]+(?:property=["']og:description["']|name=["']description["'])[^>]+(?:@|&#0?64;)${escaped}\\b`
      + `|<meta[^>]+(?:@|&#0?64;)${escaped}\\b[^>]+(?:property=["']og:description["']|name=["']description["'])`,
      'i',
    );
    hasHandleMeta = metaDescRegex.test(html);
  }

  const hasProfileMetadata = hasOgProfileType || hasOnInstagramMeta || hasHandleMeta;
  if (!hasProfileMetadata) return false;

  const looksLikeLoginPage =
    /<title[^>]*>\s*Login\b/i.test(html) || /\/accounts\/login/i.test(html);
  if (looksLikeLoginPage && !hasProfileMetadata) return false;

  return true;
}

/**
 * Checks a public social profile page for the temporary bio verification code.
 * Detects login walls/rate-limits and uses Geonode as an Instagram fallback.
 */
export async function verifyPublicBioCode(
  input: VerifyPublicBioCodeInput,
): Promise<BioVerifyResult> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(String(input.url));
    if (parsedUrl.protocol !== 'https:' || !ALLOWED_HOSTS.has(parsedUrl.hostname.toLowerCase())) {
      return { status: 'invalid_url' };
    }
  } catch {
    return { status: 'invalid_url' };
  }

  const normalizedPlatform = input.platform.trim().toLowerCase();
  const fetcher = input.fetchImpl || fetch;
  let directBlocked = false;

  try {
    const res = await fetcher(parsedUrl.toString(), {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; UGC-VZ-Verify/1.0; +https://ugc-vz.de)',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9,de;q=0.8',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(input.directTimeoutMs ?? 6_000),
    });

    const finalUrl = new URL(res.url || parsedUrl.toString());
    if (!ALLOWED_HOSTS.has(finalUrl.hostname.toLowerCase())) {
      return { status: 'invalid_redirect' };
    }

    if (!res.ok || LOGIN_OR_CHALLENGE_PATH.test(finalUrl.pathname)) {
      directBlocked = true;
    } else {
      const html = (await res.text()).slice(0, MAX_HTML_CHARS);
      if (htmlContainsCode(html, input.code)) {
        return { status: 'found', via: 'direct' };
      }
      if (normalizedPlatform === 'instagram' && !isInstagramProfileHtml(html, input.handle)) {
        directBlocked = true;
      }
    }
  } catch {
    directBlocked = true;
  }

  const geonodeKey = input.geonodeApiKey?.trim();
  if (normalizedPlatform === 'instagram' && geonodeKey) {
    try {
      const geoRes = await fetcher('https://scraper.geonode.io/v1/extract', {
        method: 'POST',
        headers: {
          'X-Api-Key': geonodeKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: parsedUrl.toString(),
          formats: ['html'],
          processing_mode: 'sync',
          country_code: 'de',
        }),
        signal: AbortSignal.timeout(input.geonodeTimeoutMs ?? 20_000),
      });

      if (geoRes.ok) {
        const json = (await geoRes.json().catch(() => null)) as { data?: { html?: unknown } } | null;
        const geoHtml = typeof json?.data?.html === 'string'
          ? json.data.html.slice(0, MAX_HTML_CHARS)
          : '';
        if (geoHtml && htmlContainsCode(geoHtml, input.code)) {
          return { status: 'found', via: 'geonode' };
        }
        if (geoHtml.length > 0 && isInstagramProfileHtml(geoHtml, input.handle)) {
          return { status: 'not_found', via: 'geonode' };
        }
      }
    } catch {
      // Fall through: directBlocked decides between 'blocked' and 'not_found'.
    }
  }

  if (directBlocked) {
    return { status: 'blocked' };
  }

  return { status: 'not_found', via: 'direct' };
}
