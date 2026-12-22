export type SharedPlatformHint = 'tiktok' | 'instagram' | 'youtube' | 'linkedin' | 'other';

export interface SharedClipPayload {
  url: string;
  platform: SharedPlatformHint;
  title: string;
}

const HTTPS_URL_RE = /https:\/\/[^\s<>"'`]+/i;

const cleanTrailingPunctuation = (raw: string): string =>
  raw.replace(/[.,!?;:)\]]+$/g, '').trim();

export function detectSharedPlatform(url: string): SharedPlatformHint {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host.includes('tiktok.com')) return 'tiktok';
    if (host.includes('instagram.com') || host === 'instagr.am') return 'instagram';
    if (host.includes('youtube.com') || host === 'youtu.be') return 'youtube';
    if (host.includes('linkedin.com')) return 'linkedin';
    return 'other';
  } catch {
    return 'other';
  }
}

export function normalizeSafeHttpsUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = cleanTrailingPunctuation(raw.trim());
  if (!cleaned) return null;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Extrahiert einen sicheren HTTPS-Clip-Link aus den Android Share-Target-Parametern.
 * TikTok/Instagram/YouTube senden die URL unter Android oft im `text`-Feld statt in `url`.
 */
export function extractSharedClipUrl(input: {
  url?: string | null;
  text?: string | null;
  title?: string | null;
}): SharedClipPayload | null {
  const direct = normalizeSafeHttpsUrl(input.url);
  let resolved = direct;

  if (!resolved && input.text) {
    const match = input.text.match(HTTPS_URL_RE);
    if (match?.[0]) {
      resolved = normalizeSafeHttpsUrl(match[0]);
    }
  }

  if (!resolved) return null;

  const cleanTitle = String(input.title || '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);

  return {
    url: resolved,
    platform: detectSharedPlatform(resolved),
    title: cleanTitle,
  };
}

const SHA256_FINGERPRINT_RE = /^[0-9A-F]{2}(:[0-9A-F]{2}){31}$/;

export function parseAssetlinksFingerprints(raw: string | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(/[\s,;]+/)) {
    const normalized = part.trim().toUpperCase();
    if (!normalized) continue;
    if (SHA256_FINGERPRINT_RE.test(normalized) && !seen.has(normalized)) {
      seen.add(normalized);
      result.push(normalized);
    }
  }
  return result;
}

export function buildAssetlinksPayload(options?: {
  packageName?: string;
  fingerprintsRaw?: string;
}) {
  const packageName = (options?.packageName || 'de.ugcvz.creator').trim() || 'de.ugcvz.creator';
  const fingerprints = parseAssetlinksFingerprints(options?.fingerprintsRaw);
  if (fingerprints.length === 0) {
    return [];
  }
  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: packageName,
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ];
}
