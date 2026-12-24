export type TikTokShopSetup = 'remote' | 'studio' | 'both';

export function normalizeTikTokShopSetup(raw: unknown): TikTokShopSetup | null {
  if (typeof raw !== 'string') return null;
  const v = raw.trim().toLowerCase();
  if (v === 'remote' || v === 'studio' || v === 'both') return v;
  return null;
}

export function formatTikTokShopSetupLabel(setup: TikTokShopSetup | string | null | undefined): string {
  switch (setup) {
    case 'remote':
      return 'Remote (eigenes Setup)';
    case 'studio':
      return 'Vor Ort im Studio';
    case 'both':
      return 'Remote & vor Ort im Studio';
    default:
      return '';
  }
}

/** Public fields only; private contacts never belong in search or profile UI. */
export interface SearchCreator {
  id: string;
  name: string;
  image: string;
  reach: string;
  totalReach?: number;
  networks: string[];
  priceRange: string;
  /** Nur ein Flag (per Projekt-Mail erreichbar), nie die Adresse. */
  contactReachable?: boolean;
  gender?: string;
  city?: string;
  topics?: string;
  preferredContent?: string;
  primaryCategory?: string | null;
  categories?: string[];
  verifiedSocial?: boolean;
  isTiktokShopModerator?: boolean;
  tiktokShopHourlyRateEur?: number | null;
  tiktokShopCommissionOpen?: boolean;
  tiktokShopSetup?: TikTokShopSetup | null;
  evidence?: import('./casting').CastingEvidence[];
  matchReason?: string;
}

export interface PublicCreatorProfile {
  public_id: string;
  display_name: string;
  stage_name?: string | null;
  city: string | null;
  country_code?: string | null;
  topics: string | null;
  industries?: string | null;
  preferred_content: string | null;
  equipment: string | null;
  special_traits?: string | null;
  experience_since?: string | null;
  rate_text: string | null;
  reach_text?: string | null;
  pet_context?: string | null;
  children_context?: string | null;
  steckbrief_motto?: string | null;
  steckbrief_groups?: string[];
  public_steckbrief_enabled?: boolean;
  is_b2b_creator?: boolean;
  b2b_role?: string | null;
  b2b_icp_audience?: string | null;
  linkedin_post_rate_eur?: number | null;
  linkedin_followers?: number | null;
  is_tiktok_shop_moderator?: boolean;
  tiktok_shop_hourly_rate_eur?: number | null;
  tiktok_shop_commission_open?: boolean;
  tiktok_shop_setup?: TikTokShopSetup | null;
  tiktok_shop_languages?: string | null;
  tiktok_shop_niches?: string | null;
  tiktok_shop_showreel_url?: string | null;
  approved_summary?: string | null;
  categories?: string[];
  content_style?: {
    formats: string[];
    tone: string;
    setting: string;
    productionQuality: string;
  } | null;
  completed_jobs_count?: number;
  avatar_url?: string;
  portfolio: string[];
  socials: Array<{ platform: string; url: string; handle?: string; verified?: boolean }>;
  humanVerification: { level: 0 | 1; name: string };
}

export function safePortfolioUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password
      ? url.href : null;
  } catch {
    return null;
  }
}

/** Creator-Freitexte enthalten oft Markdown (Tabellen, **fett**, Listen); hier als lesbarer Klartext. */
export function humanizeCreatorText(raw: string | null | undefined): string {
  let text = (raw ?? '').replace(/\r/g, '');
  if (/\|\s*:?-{3,}/.test(text)) {
    // ponytail: nur 2-spaltige Tabellen (Leistung | Preis), Kopfzeile entfällt
    const rows = [...text.matchAll(/\|([^|\n]+)\|([^|\n]+)\|/g)]
      .map(([, a, b]) => [a.trim(), b.trim()])
      .filter(([a, b]) => !/^:?-{3,}:?$/.test(a) && !/^:?-{3,}:?$/.test(b));
    if (rows.length > 1) text = rows.slice(1).map(([a, b]) => `${a}: ${b}`).join('\n');
  }
  return text
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1 ($2)')
    .trim();
}

/**
 * Bereinigt Altlasten aus dem frueheren Google-Formular in Preisvorstellungen
 * (z. B. "Nein, ab 180 €", "Nein, Ihr?!", "nein", nackte Zahlen wie "250").
 */
export function humanizePriceText(raw: string | null | undefined): string {
  let text = humanizeCreatorText(raw);
  if (!text) return '';

  // Reine Ablehnungen / Platzhalter ohne jede Preisangabe -> sauber leer ("Auf Anfrage")
  if (/^(?:nein|no|nope|n\/a|keine angabe|nicht angegeben|[-–—.?!,\s]+)(?:[,\s.!?\-–—]+(?:ihr\??!?|danke|leider|nicht))?[?!.\s]*$/i.test(text)) {
    return '';
  }

  // Fuehrendes "Nein, ..." / "Nein- ..." / "Nein. ..." aus der alten Barter-Frage entfernen
  const stripped = text.replace(/^(?:nein|no)\s*[,.:;\-–—]+\s*/i, '').trim();
  if (stripped !== text) {
    if (!stripped || /^(?:ihr\??!?|nicht|danke)[?!.\s]*$/i.test(stripped)) return '';
    text = stripped.charAt(0).toUpperCase() + stripped.slice(1);
  }

  // Nackte Zahl ("250" oder "150-250") mit Euro-Zeichen lesbar machen
  if (/^\d{2,4}(?:\s*[–-]\s*\d{2,4})?$/.test(text)) {
    return `${text} €`;
  }

  return text;
}

export {
  cleanCreatorCity,
  cleanIndustriesField,
  cleanSocialHandle,
  cleanSpecialTraitsField,
  dedupeSteckbriefGroups,
  extractCardTags,
  extractPlatformReaches,
  fixCreatorTypos,
  formatCompactReach,
  isConcreteMatchReason,
  normalizeCreatorDisplayName,
  normalizeCreatorPrice,
  type PlatformKey,
  type PlatformReachItem,
  type PlatformReachSummary,
} from './creator-display';
