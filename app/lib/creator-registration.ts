import { isSocialPageUrl, rewriteToDirectImageUrl } from './social-avatar';

export type CreatorRegistrationPayload = {
  name: string;
  stageName: string;
  email: string;
  birthYear: number | null;
  gender: string;
  city: string;
  profileImageUrl: string | null;
  topics: string;
  preferredContent: string;
  industries: string;
  rateText: string;
  reachText: string;
  equipment: string;
  specialTraits: string;
  childrenContext: string;
  petContext: string;
  socialLinks: string[];
  portfolioLinks: string[];
  steckbriefMotto?: string;
  steckbriefGroups?: string[];
  platformConsent: true;
  projectConsent: true;
  newsletterConsent: boolean;
  consentTextVersion: 'native-creator-v1-2026-07-16';
};

export const CREATOR_CONSENT_TEXT_VERSION = 'native-creator-v1-2026-07-16' as const;

/**
 * Normalisiert eine einzelne Bild-URL. Akzeptiert nur http(s), laesst Query-Parameter
 * (Bildgroesse etc.) bewusst stehen und liefert null bei leerer/ungueltiger Eingabe.
 *
 * Links auf Social-Media-SEITEN (instagram.com/..., tiktok.com/...) werden
 * verworfen: das sind HTML-Seiten, keine Bilder. null heisst hier "kein eigenes
 * Bild" - dann greift die automatische Uebernahme des Social-Profilbilds
 * (app/lib/social-avatar.ts).
 */
export const normalizeImageUrl = (value: unknown): string | null => {
  let candidate = String(value || '').trim();
  if (!candidate) return null;
  if (/^www\./i.test(candidate)) candidate = `https://${candidate}`;
  try {
    const url = new URL(rewriteToDirectImageUrl(candidate));
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    if (isSocialPageUrl(url.toString())) return null;
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
};

export const normalizeWebUrls = (value: unknown, max = 8): string[] => {
  const source = Array.isArray(value) ? value.join('\n') : String(value || '');
  const candidates = source
    .split(/[\n,\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  const urls: string[] = [];

  for (let candidate of candidates) {
    if (/^www\./i.test(candidate)) candidate = `https://${candidate}`;
    if (/^(?:(?:instagram|tiktok|youtube|facebook|linkedin|pinterest|drive\.google)\.|youtu\.be\/)/i.test(candidate)) {
      candidate = `https://${candidate}`;
    }
    try {
      const url = new URL(candidate);
      if (!['http:', 'https:'].includes(url.protocol)) continue;
      url.protocol = 'https:';
      url.hash = '';
      if (['instagram.com', 'www.instagram.com', 'tiktok.com', 'www.tiktok.com'].includes(url.hostname.toLowerCase())) {
        url.search = '';
      }
      const normalized = url.toString();
      if (!urls.includes(normalized)) urls.push(normalized);
    } catch {
      // Ignore malformed links; the route reports if no usable social link remains.
    }
    if (urls.length >= max) break;
  }

  return urls;
};

export type RegistrationSocialPlatform = 'tiktok' | 'instagram' | 'youtube' | 'linkedin';

/** Baut aus Plattformwahl und Handle bzw. Profil-Link eine kanonische HTTPS-URL. */
export const buildSocialProfileUrl = (platform: string, rawHandle: string): string => {
  const trimmed = rawHandle.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^(?:www\.|tiktok\.|instagram\.|youtube\.|youtu\.be\/|linkedin\.)/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  const clean = trimmed.replace(/^@+/, '').replace(/\s+/g, '');
  if (!clean) return '';

  switch (platform.trim().toLowerCase()) {
    case 'instagram':
      return `https://instagram.com/${encodeURIComponent(clean)}`;
    case 'youtube':
      return `https://www.youtube.com/@${encodeURIComponent(clean)}`;
    case 'linkedin':
      return `https://www.linkedin.com/in/${encodeURIComponent(clean.replace(/^in\//i, ''))}`;
    default:
      return `https://tiktok.com/@${encodeURIComponent(clean)}`;
  }
};

export const socialPlatform = (url: string) => {
  const host = new URL(url).hostname.toLowerCase();
  if (host.includes('instagram')) return 'instagram';
  if (host.includes('tiktok')) return 'tiktok';
  if (host.includes('youtube') || host.includes('youtu.be')) return 'youtube';
  if (host.includes('facebook')) return 'facebook';
  if (host.includes('linkedin')) return 'linkedin';
  if (host.includes('pinterest')) return 'pinterest';
  if (host.includes('twitch')) return 'twitch';
  if (host.includes('snapchat')) return 'snapchat';
  return 'other';
};

export const socialHandle = (url: string) => {
  try {
    const segments = new URL(url).pathname.split('/').filter(Boolean);
    if (segments.length === 0) return null;
    const raw = segments.length >= 2 && ['channel', 'c', 'user'].includes(segments[0].toLowerCase())
      ? segments[1]
      : segments[0];
    return raw.replace(/^@/, '').slice(0, 120) || null;
  } catch {
    return null;
  }
};

export const calculateReach = (value: string) => {
  let total = 0;
  for (const match of value.toLowerCase().matchAll(/\b(\d{1,3}(?:[.]\d{3})+|\d+(?:[.,]\d+)?)\s*(k|tsd|mio|m)?\b/g)) {
    let number = match[1];
    const suffix = match[2] || '';
    if (!suffix && /^\d{1,3}(?:\.\d{3})+$/.test(number)) number = number.replace(/\./g, '');
    else number = number.replace(',', '.');
    let parsed = Number(number);
    if (!Number.isFinite(parsed)) continue;
    if (suffix === 'k' || suffix === 'tsd') parsed *= 1_000;
    if (suffix === 'm' || suffix === 'mio') parsed *= 1_000_000;
    if (parsed > 0 && parsed < 100_000_000) total += Math.round(parsed);
  }
  return Math.min(total, 2_000_000_000);
};
