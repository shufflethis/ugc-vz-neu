/**
 * Zentrale Anzeige-Normalisierung fuer Creator-Karten, Suche und Steckbrief.
 * Alle Funktionen sind rein deterministisch und veraendern niemals Datenbank-Eintraege.
 */

export type PlatformKey =
  | 'instagram'
  | 'tiktok'
  | 'youtube'
  | 'linkedin'
  | 'facebook'
  | 'twitch'
  | 'snapchat'
  | 'x';

export interface PlatformReachItem {
  platform: PlatformKey;
  label: string;
  reach?: number;
  reachLabel?: string;
}

export interface PlatformReachSummary {
  items: PlatformReachItem[];
  totalReach?: number;
  totalReachLabel?: string;
}

const PLATFORM_LABELS: Record<PlatformKey, string> = {
  instagram: 'Instagram',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
  facebook: 'Facebook',
  twitch: 'Twitch',
  snapchat: 'Snapchat',
  x: 'X',
};

const BARE_PLACEHOLDER_NAME_RE =
  /^(?:ugc(?:\s*[-/|·.,:]?\s*(?:creator|content|germany|de|dach|berlin|deutschland))?|creator|content\s*creator|user|account|profil|unbekannt|n\/a|none|test|[-_./|\\·\s]+|\d+)$/i;

const PLACEHOLDER_CITY_RE =
  /^(?:k\.?\s*a\.?|keine\s*angabe|nicht\s*angegeben|unbekannt|n\/a|none|nein|no|remote|online|überall|ueberall|[-_./|\\?,;\s]+)$/i;

const TYPO_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\bprodutkdemo(s)?\b/gi, 'Produktdemo$1'],
  [/\bprodutk(e|en|es|s|video|videos|test|tests|vorstellung)?\b/gi, 'Produkt$1'],
  [/\bringricht\b/gi, 'Ringlicht'],
  [/\bringleicht\b/gi, 'Ringlicht'],
  [/\bfasion\b/gi, 'Fashion'],
  [/\bfaszhion\b/gi, 'Fashion'],
  [/\bfahion\b/gi, 'Fashion'],
  [/\bvideiqualität\b/gi, 'Videoqualität'],
  [/\bvideiqualitaet\b/gi, 'Videoqualität'],
  [/\bvideoqualiät\b/gi, 'Videoqualität'],
  [/\bvideoqualtät\b/gi, 'Videoqualität'],
  [/\bbeuty\b/gi, 'Beauty'],
  [/\bbeautiy\b/gi, 'Beauty'],
  [/\blifestlye\b/gi, 'Lifestyle'],
  [/\blifstyle\b/gi, 'Lifestyle'],
  [/\bskincrae\b/gi, 'Skincare'],
  [/\bsincare\b/gi, 'Skincare'],
  [/\bunboxxing\b/gi, 'Unboxing'],
  [/\binstgram\b/gi, 'Instagram'],
  [/\binstragram\b/gi, 'Instagram'],
  [/\btiktock\b/gi, 'TikTok'],
  [/\btikok\b/gi, 'TikTok'],
  [/\bernärung\b/gi, 'Ernährung'],
  [/\bkosmetick\b/gi, 'Kosmetik'],
  [/\bkammara\b/gi, 'Kamera'],
  [/\bkamara\b/gi, 'Kamera'],
  [/\bmikrofonn\b/gi, 'Mikrofon'],
  [/\bstatif\b/gi, 'Stativ'],
  [/\bautentisch(e|en|er|es)?\b/gi, 'authentisch$1'],
  [/\bprofisionell(e|en|er|es)?\b/gi, 'professionell$1'],
  [/\bproffessionell(e|en|er|es)?\b/gi, 'professionell$1'],
  [/\berfahung(en)?\b/gi, 'Erfahrung$1'],
  [/\bzusammarbeit\b/gi, 'Zusammenarbeit'],
  [/\bzusamemnarbeit\b/gi, 'Zusammenarbeit'],
  [/\bkoorperation(en)?\b/gi, 'Kooperation$1'],
  [/\bkoperation(en)?\b/gi, 'Kooperation$1'],
];

/**
 * Glaettet offensichtliche Tippfehler in Creator-Angaben, ohne Inhalte zu verfaelschen.
 */
export function fixCreatorTypos(raw: string | null | undefined): string {
  let text = String(raw ?? '');
  if (!text.trim()) return '';
  for (const [pattern, replacement] of TYPO_REPLACEMENTS) {
    text = text.replace(pattern, (match, ...args) => {
      // Preserve initial capitalization when target starts lowercase (e.g. "Autentisch" -> "Authentisch")
      const filled = replacement.replace(/\$(\d)/g, (_, idx) => String(args[Number(idx) - 1] ?? ''));
      if (match[0] && match[0] === match[0].toUpperCase() && filled[0] && filled[0] !== filled[0].toUpperCase()) {
        return filled[0].toUpperCase() + filled.slice(1);
      }
      return filled;
    });
  }
  return text.replace(/[ \t]{2,}/g, ' ').trim();
}

function humanizePlain(raw: string | null | undefined): string {
  let text = String(raw ?? '').replace(/\r/g, '');
  if (/\|\s*:?-{3,}/.test(text)) {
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

const INVALID_GENERIC_HANDLES = new Set([
  'c',
  'channel',
  'user',
  'watch',
  'shorts',
  'playlist',
  'feed',
  'results',
  'featured',
  'videos',
  'video',
  'live',
  'about',
  'embed',
  'v',
  't',
  'p',
  's',
  'reel',
  'reels',
  'stories',
  'story',
  'explore',
  'tv',
  'accounts',
  'direct',
  'share',
  'invite',
  'in',
  'company',
  'pub',
  'posts',
  'pulse',
  'school',
  'mwlite',
  'foryou',
  'discover',
  'music',
  'tag',
  'instagram',
  'tiktok',
  'youtube',
  'linkedin',
  'facebook',
  'twitter',
  'snapchat',
  'twitch',
  'home',
  'profile',
  'index',
  'www',
  'http',
  'https',
]);

// TikTok shortlinks like vm.tiktok.com/ZGd9gMCkn or tiktok.com/t/ZGd9gMCkn produce random Z-prefixed base62 tokens.
const TIKTOK_SHORTLINK_HOST_RE = /(?:^|\.)(?:vm|vt)\.tiktok\.com$/i;
const TIKTOK_SHORTLINK_CODE_RE = /^Z[A-Za-z0-9_-]{7,13}$/;
const YOUTUBE_CHANNEL_ID_RE = /^UC[A-Za-z0-9_-]{20,26}$/;

/**
 * Validiert und bereinigt einen Social-Handle (mit fuehrendem "@").
 * Gibt undefined zurueck fuer kaputte Kurzlink-Codes (z. B. "@ZGd9gMCkn") oder Pfadsegmente (z. B. YouTube "@c").
 */
export function cleanSocialHandle(
  platform: string | null | undefined,
  rawHandle?: string | null,
  rawUrl?: string | null,
): string | undefined {
  const plat = String(platform || '').toLowerCase();
  const urlStr = String(rawUrl || '').trim();

  if (urlStr) {
    try {
      const parsed = new URL(/^https?:\/\//i.test(urlStr) ? urlStr : `https://${urlStr}`);
      const host = parsed.hostname.toLowerCase();
      const pathLower = parsed.pathname.toLowerCase();
      if (TIKTOK_SHORTLINK_HOST_RE.test(host)) return undefined;
      if (host.includes('tiktok.com') && /^\/(?:t|video|v|discover|tag|music|embed)\b/.test(pathLower)) {
        return undefined;
      }
      if (host.includes('instagram.com') && /^\/(?:p|reel|reels|stories|explore|tv|s|share)\b/.test(pathLower)) {
        return undefined;
      }
      if (host.includes('youtube.com') && /^\/(?:watch|shorts|playlist|feed|results|embed|redirect)\b/.test(pathLower)) {
        return undefined;
      }
    } catch {
      // ignore invalid URL, validate rawHandle directly
    }
  }

  let candidate = String(rawHandle || '').trim();
  if (!candidate && urlStr) {
    try {
      const parsed = new URL(/^https?:\/\//i.test(urlStr) ? urlStr : `https://${urlStr}`);
      const segments = parsed.pathname.split('/').filter(Boolean);
      if (segments.length > 0) {
        const first = segments[0];
        if (first.toLowerCase() === 'in' && segments[1] && parsed.hostname.toLowerCase().includes('linkedin.com')) {
          candidate = segments[1];
        } else if (first.toLowerCase() === 'c' && segments[1] && parsed.hostname.toLowerCase().includes('youtube.com')) {
          candidate = segments[1];
        } else if (first.toLowerCase() === 'user' && segments[1] && parsed.hostname.toLowerCase().includes('youtube.com')) {
          candidate = segments[1];
        } else {
          candidate = first;
        }
      }
    } catch {
      return undefined;
    }
  }

  candidate = candidate.replace(/^@+/, '').replace(/[/?#].*$/, '').trim();
  if (!candidate || candidate.length < 2 || candidate.length > 50) return undefined;
  if (/^(?:https?|www\.|mailto:)/i.test(candidate)) return undefined;
  if (/\s/.test(candidate)) return undefined;

  const lower = candidate.toLowerCase();
  if (INVALID_GENERIC_HANDLES.has(lower)) return undefined;

  if (plat.includes('tiktok') || urlStr.toLowerCase().includes('tiktok')) {
    if (TIKTOK_SHORTLINK_CODE_RE.test(candidate) && /[A-Z].*[a-z]|[a-z].*[A-Z]/.test(candidate) && /\d/.test(candidate)) {
      return undefined;
    }
    if (/^\d{6,}$/.test(candidate)) return undefined;
  }

  if (plat.includes('youtube') || urlStr.toLowerCase().includes('youtu')) {
    if (YOUTUBE_CHANNEL_ID_RE.test(candidate)) return undefined;
  }

  if (/^[^a-zA-Z0-9ÄÖÜäöüß]+$/.test(candidate)) return undefined;

  return `@${candidate}`;
}

function cleanNameCandidate(raw: string | null | undefined): string {
  let name = String(raw ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!name) return '';
  // Strip wrapping quotes and leading @ handles in title line
  name = name.replace(/^["'„“‚‘]+|["'„“‚‘]+$/g, '').trim();
  name = name.replace(/^@+/, '').trim();
  // Strip stray leading/trailing separators
  name = name.replace(/^[/|·•\-–—:\s]+|[/|·•\-–—:\s]+$/g, '').trim();
  if (!name || BARE_PLACEHOLDER_NAME_RE.test(name)) return '';
  return name;
}

/**
 * Stellt Creator-Namen vollstaendig und sauber dar:
 * - schneidet mehrteilige Namen ("Next Door Diva", "Neuv Beauty") NICHT ab
 * - entfernt fuehrendes "@" in der Titelzeile
 * - ersetzt reines "UGC" / Platzhalter ueber Kuenstlernamen oder gueltigen Social-Handle
 */
export function normalizeCreatorDisplayName(input: {
  displayName?: string | null;
  stageName?: string | null;
  socials?: Array<{ platform?: string | null; handle?: string | null; url?: string | null }>;
  networks?: string[];
}): string {
  const fromDisplay = cleanNameCandidate(input.displayName);
  if (fromDisplay) return fromDisplay;

  const fromStage = cleanNameCandidate(input.stageName);
  if (fromStage) return fromStage;

  if (Array.isArray(input.socials)) {
    for (const s of input.socials) {
      const h = cleanSocialHandle(s.platform, s.handle, s.url);
      if (h) {
        const cleaned = cleanNameCandidate(h);
        if (cleaned) return cleaned;
      }
    }
  }

  if (Array.isArray(input.networks)) {
    for (const entry of input.networks) {
      if (!/^https?:\/\//i.test(entry)) continue;
      const h = cleanSocialHandle('', undefined, entry);
      if (h) {
        const cleaned = cleanNameCandidate(h);
        if (cleaned) return cleaned;
      }
    }
  }

  return 'Creator';
}

/**
 * Liefert eine saubere Stadt oder "DACH / Remote", wenn keine Stadt gepflegt ist.
 */
export function cleanCreatorCity(rawCity: string | null | undefined): string {
  const cleaned = String(rawCity ?? '')
    .replace(/[\r\n]+/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/^[,;/|·•\-–—:\s]+|[,;/|·•\-–—:\s]+$/g, '')
    .trim();
  if (!cleaned || PLACEHOLDER_CITY_RE.test(cleaned)) return 'DACH / Remote';
  return fixCreatorTypos(cleaned);
}

/**
 * Normalisiert beliebige Preis-Freitexte auf kurze, einheitliche Werte:
 * z. B. "ab 150 €", "150 bis 250 €", "200 €" oder "Auf Anfrage".
 */
export function normalizeCreatorPrice(raw: string | null | undefined): string {
  const text = humanizePlain(raw);
  if (!text) return 'Auf Anfrage';

  // Reine Ablehnungen / Floskeln ohne Zahlen
  if (!/\d/.test(text)) return 'Auf Anfrage';

  // Entferne reine Barter-/Ablehnungs-Einleitungen ("Nein, ...", "No - ...")
  const cleaned = text
    .replace(/^(?:nein|no|nope)\s*[,.:;\-–—/]+\s*/i, '')
    .replace(/^\/\s*/, '')
    .trim();

  if (!cleaned || !/\d/.test(cleaned)) return 'Auf Anfrage';

  // Wenn ausschliesslich View-/TKP-Saetze oder Prozentangaben enthalten sind ohne Video-Honorar
  // Bereinige non-price Zahlen (Zeitraeume, Aufloesungen, Seitenverhaeltnisse, Follower, Prozente, Jahre)
  const sanitizeForPriceExtraction = (segment: string): string =>
    segment
      .replace(/\b(?:19|20)\d{2}\b/g, ' ') // Jahre (2024, 2025)
      .replace(/\b\d+\s*:\s*\d+\b/g, ' ') // 9:16, 16:9
      .replace(/\b\d+(?:[.,]\d+)?\s*(?:%|prozent|percent)\b/gi, ' ')
      .replace(/\b\d+(?:[.,]\d+)?\s*(?:k|mio|m|tsd)\b/gi, ' ')
      .replace(/\b\d+(?:[.,]\d+)?\s*(?:sek|sekunden|sec|min|minuten|std|stunden|tage|tagen|wochen|monate|monaten|jahre|jahren|views|aufrufe|follower|videos?|clips?|reels?|hooks?|bilder|fotos?|stories?|storys?|revisionen|korrekturen)\b/gi, ' ')
      .replace(/\b\d+\s*x\b/gi, ' ');

  const parseAmount = (rawNum: string): number | null => {
    // Handle German thousands (1.500) and decimals (150,00 or 150.00)
    let normalized = rawNum.trim().replace(/,-$/, '');
    if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(normalized)) {
      normalized = normalized.replace(/\./g, '').replace(',', '.');
    } else if (/^\d+,\d{1,2}$/.test(normalized)) {
      normalized = normalized.replace(',', '.');
    } else if (/^\d{1,3}(?:,\d{3})+$/.test(normalized)) {
      normalized = normalized.replace(/,/g, '');
    }
    const val = Math.round(Number(normalized));
    if (!Number.isFinite(val) || val < 20 || val > 10000) return null;
    return val;
  };

  // Expand ranges with trailing currency: "150-250 €" or "150 bis 250 EUR" -> "150 € 250 €"
  const extractCurrencyAmounts = (segment: string): number[] => {
    const safe = sanitizeForPriceExtraction(segment)
      .replace(
        /(\d{2,4}(?:[.,]\d{3})?(?:,\d{1,2}|,-)?)\s*(?:[-–—]|bis|to)\s*(\d{2,4}(?:[.,]\d{3})?(?:,\d{1,2}|,-)?)\s*(€|eur\b|euro\b|chf\b)/gi,
        '$1 € $2 $3',
      );
    const found: number[] = [];
    const rx =
      /(\d{1,3}(?:[.,]\d{3})+|\d{2,5})(?:,\d{1,2}|,-)?\s*(?:€|eur\b|euro\b|chf\b)|(?:€|eur\b|euro\b|chf\b)\s*(\d{1,3}(?:[.,]\d{3})+|\d{2,5})(?:,\d{1,2}|,-)?/gi;
    for (const m of safe.matchAll(rx)) {
      const val = parseAmount(m[1] || m[2] || '');
      if (val !== null) found.push(val);
    }
    return found;
  };

  // Pruefe einzelne saubere Zahl oder Spanne ohne Waehrungszeichen (z. B. "150", "ab 180", "150-250")
  const bareRangeMatch = cleaned.match(
    /^(?:ca\.?\s*|circa\s*)?(?:ab\s+|from\s+|starting\s+at\s+)?(\d{2,4})(?:\s*(?:[-–—]|bis|to)\s*(\d{2,4}))?\s*(?:€|eur|euro|,-)?\s*\+?\s*$/i,
  );
  if (bareRangeMatch) {
    const first = parseAmount(bareRangeMatch[1]);
    const second = bareRangeMatch[2] ? parseAmount(bareRangeMatch[2]) : null;
    if (first !== null) {
      if (second !== null && second > first) {
        return `${first.toLocaleString('de-DE')} bis ${second.toLocaleString('de-DE')} €`;
      }
      return `ab ${first.toLocaleString('de-DE')} €`;
    }
  }

  // Segmentiere mehrzeilige / zusammengesetzte Preislisten und bevorzuge Video/UGC-Zeilen
  const segments = cleaned
    .split(/[\n|;]+|(?:\s+•\s+)/)
    .map((s) => s.trim())
    .filter(Boolean);

  const videoSegments = segments.filter((s) =>
    /video|reel|ugc|clip|tiktok|short|produktion|videoerstellung|basis|paket/i.test(s) &&
    !/^(?:nur\s*)?(?:foto|bild|story|stories|rohmaterial|raw|hook|nutzungsrecht|usage)/i.test(s),
  );

  const videoAmounts = videoSegments.flatMap(extractCurrencyAmounts);
  const allAmounts = extractCurrencyAmounts(cleaned);
  const chosen = videoAmounts.length > 0 ? videoAmounts : allAmounts;

  if (chosen.length === 0) {
    // Fallback: "ab 150" / "Video: 200" ohne €-Zeichen, aber mit eindeutigem Preiskontext
    const contextFallback = sanitizeForPriceExtraction(cleaned);
    const m = contextFallback.match(
      /(?:ab|from|starting(?:\s+at)?|preis|honorar|video(?:erstellung)?|ugc|reel|clip|rate)\s*[:=]?\s*(\d{2,4})(?:\s*(?:[-–—]|bis)\s*(\d{2,4}))?/i,
    );
    if (m) {
      const a = parseAmount(m[1]);
      const b = m[2] ? parseAmount(m[2]) : null;
      if (a !== null) {
        if (b !== null && b > a && segments.length === 1) {
          return `${a.toLocaleString('de-DE')} bis ${b.toLocaleString('de-DE')} €`;
        }
        return `ab ${a.toLocaleString('de-DE')} €`;
      }
    }
    return 'Auf Anfrage';
  }

  const uniqueSorted = [...new Set(chosen)].sort((a, b) => a - b);
  const min = uniqueSorted[0];
  const max = uniqueSorted[uniqueSorted.length - 1];

  // Wenn genau 2 Werte in einem kurzen einzeiligen Bereich stehen (z. B. "150-250 € pro Video")
  const isSimpleSingleRange =
    segments.length === 1 &&
    uniqueSorted.length === 2 &&
    /\d\s*(?:[-–—]|bis|to)\s*\d/i.test(cleaned) &&
    !/\b(?:ab|from|starting)\b/i.test(cleaned);

  if (isSimpleSingleRange && max > min) {
    return `${min.toLocaleString('de-DE')} bis ${max.toLocaleString('de-DE')} €`;
  }

  return `ab ${min.toLocaleString('de-DE')} €`;
}

/**
 * Formatiert Reichweiten kompakt auf Deutsch (z. B. 850, 2,4k, 12k, 1,2 Mio.).
 */
export function formatCompactReach(reach: number): string {
  if (!Number.isFinite(reach) || reach <= 0) return '';
  if (reach >= 1_000_000) {
    const m = reach / 1_000_000;
    const str = m >= 10 ? Math.round(m).toString() : m.toFixed(1).replace(/\.0$/, '').replace('.', ',');
    return `${str} Mio.`;
  }
  if (reach >= 100_000) {
    return `${Math.round(reach / 1_000)}k`;
  }
  if (reach >= 1_000) {
    const k = reach / 1_000;
    return `${k.toFixed(1).replace(/\.0$/, '').replace('.', ',')}k`;
  }
  return Math.round(reach).toLocaleString('de-DE');
}

function parseReachNumberToken(numRaw: string, unitRaw?: string): number | null {
  const unit = String(unitRaw || '').toLowerCase();
  let s = numRaw.trim();
  if (!s) return null;
  if (unit === 'k' || unit === 'tsd') {
    s = s.replace(',', '.');
    const val = Math.round(Number(s) * 1_000);
    return Number.isFinite(val) && val > 0 && val <= 100_000_000 ? val : null;
  }
  if (unit === 'm' || unit === 'mio') {
    s = s.replace(',', '.');
    const val = Math.round(Number(s) * 1_000_000);
    return Number.isFinite(val) && val > 0 && val <= 100_000_000 ? val : null;
  }
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(s)) {
    const val = Number(s.replace(/[.,]/g, ''));
    return Number.isFinite(val) && val >= 50 && val <= 100_000_000 ? val : null;
  }
  const val = Math.round(Number(s.replace(',', '.')));
  return Number.isFinite(val) && val >= 50 && val <= 100_000_000 ? val : null;
}

function detectPlatformKey(raw: string): PlatformKey | null {
  const s = raw.toLowerCase();
  if (/instagram|\binsta\b|\big\b/.test(s)) return 'instagram';
  if (/tiktok|\btt\b/.test(s)) return 'tiktok';
  if (/youtube|youtu\.be|\byt\b/.test(s)) return 'youtube';
  if (/linkedin/.test(s)) return 'linkedin';
  if (/facebook|fb\.com|\bfb\b/.test(s)) return 'facebook';
  if (/twitch/.test(s)) return 'twitch';
  if (/snapchat/.test(s)) return 'snapchat';
  if (/twitter|x\.com/.test(s)) return 'x';
  return null;
}

/**
 * Extrahiert Plattformen inklusive gepflegter Reichweite pro Plattform (oder Gesamtreichweite als Fallback).
 * Erfindet niemals Reichweiten, die nicht in den Daten stehen.
 */
export function extractPlatformReaches(input: {
  reachText?: string | null;
  totalReach?: number | null;
  networks?: string[] | null;
  socials?: Array<{ platform?: string | null; url?: string | null }>;
}): PlatformReachSummary {
  const platformOrder: PlatformKey[] = [];
  const addPlatform = (p: PlatformKey | null) => {
    if (p && !platformOrder.includes(p)) platformOrder.push(p);
  };

  for (const entry of input.networks || []) {
    addPlatform(detectPlatformKey(entry));
  }
  for (const s of input.socials || []) {
    addPlatform(detectPlatformKey(`${s.platform || ''} ${s.url || ''}`));
  }

  const reachByPlatform = new Map<PlatformKey, number>();
  const reachText = String(input.reachText || '');

  if (reachText.trim()) {
    const platformRegexes: Array<[PlatformKey, string]> = [
      ['instagram', '(?:instagram|insta|ig)'],
      ['tiktok', '(?:tiktok|tik\\s*tok|tt)'],
      ['youtube', '(?:youtube|yt)'],
      ['linkedin', '(?:linkedin)'],
      ['facebook', '(?:facebook|fb)'],
      ['twitch', '(?:twitch)'],
      ['snapchat', '(?:snapchat)'],
      ['x', '(?:twitter|x\\.com)'],
    ];

    // Zerlege nach Zeilen, Kommas, Semikolons, Slashes, Pipes, Punkten mit Leerzeichen
    const chunks = reachText
      .split(/[\n;|/•]+|,(?=\s*[A-Za-zÄÖÜäöü])/)
      .map((c) => c.trim())
      .filter(Boolean);

    for (const chunk of chunks) {
      for (const [key, pat] of platformRegexes) {
        // Pattern 1: "TikTok: 12,5k" oder "Instagram ca. 4.200 Follower"
        const afterRx = new RegExp(
          `\\b${pat}\\b[^\\d\\n]{0,20}(\\d{1,3}(?:[.,]\\d{3})+|\\d+(?:[.,]\\d+)?)\\s*(k|tsd|mio|m)?\\b(?!\\s*(?:€|eur|euro|%))`,
          'i',
        );
        // Pattern 2: "12,5k auf TikTok" oder "4.200 Instagram"
        const beforeRx = new RegExp(
          `(\\d{1,3}(?:[.,]\\d{3})+|\\d+(?:[.,]\\d+)?)\\s*(k|tsd|mio|m)?\\s*(?:follower|abonnenten|abo|fans|views|auf)?\\s*\\b${pat}\\b`,
          'i',
        );

        const mAfter = chunk.match(afterRx);
        const mBefore = mAfter ? null : chunk.match(beforeRx);
        const m = mAfter || mBefore;
        if (m) {
          const val = parseReachNumberToken(m[1], m[2]);
          if (val !== null) {
            addPlatform(key);
            const existing = reachByPlatform.get(key) ?? 0;
            if (val > existing) reachByPlatform.set(key, val);
          }
        } else if (new RegExp(`\\b${pat}\\b`, 'i').test(chunk)) {
          addPlatform(key);
        }
      }
    }
  }

  const parsedSum = [...reachByPlatform.values()].reduce((acc, n) => acc + n, 0);
  const rawTotal = Number(input.totalReach) || 0;
  // Wenn nur 1 Plattform bekannt ist und totalReach vorliegt, koennen wir diese Zahl direkt dort zeigen
  if (platformOrder.length === 1 && !reachByPlatform.has(platformOrder[0]) && rawTotal > 0) {
    reachByPlatform.set(platformOrder[0], rawTotal);
  }

  const items: PlatformReachItem[] = platformOrder.slice(0, 4).map((platform) => {
    const reach = reachByPlatform.get(platform);
    return {
      platform,
      label: PLATFORM_LABELS[platform],
      ...(reach ? { reach, reachLabel: formatCompactReach(reach) } : {}),
    };
  });

  const effectiveTotal = Math.max(rawTotal, parsedSum);
  const hasAllPerPlatform = items.length > 0 && items.every((item) => Boolean(item.reachLabel));
  const showTotalSeparately = effectiveTotal > 0 && !hasAllPerPlatform && reachByPlatform.size === 0;

  return {
    items,
    ...(effectiveTotal > 0 ? { totalReach: effectiveTotal } : {}),
    ...(showTotalSeparately ? { totalReachLabel: formatCompactReach(effectiveTotal) } : {}),
  };
}

/**
 * Liefert maximal 2 bis 3 schlanke Themen-Tags fuer eine Profilkarte.
 * Vermeidet Doppelung aus Kategorie-Chips und langen Freitext-Themenlisten.
 */
export function extractCardTags(input: {
  categories?: string[] | null;
  topics?: string | null;
  max?: number;
}): string[] {
  const max = input.max ?? 3;
  const out: string[] = [];
  const seen = new Set<string>();

  const pushTag = (rawTag: string) => {
    const cleaned = fixCreatorTypos(rawTag)
      .replace(/^[\s•\-–—·*#]+|[\s•\-–—·*#.,:;!?]+$/g, '')
      .trim();
    if (!cleaned || cleaned.length < 2 || cleaned.length > 28) return;
    if (/^(?:ugc|creator|usw|etc|alles|alle|diverse|verschiedene|und mehr|hauptgebiet|nebengebiet)$/i.test(cleaned)) {
      return;
    }
    const key = cleaned.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(cleaned);
  };

  if (Array.isArray(input.categories) && input.categories.length > 0) {
    for (const cat of input.categories) {
      pushTag(cat);
      if (out.length >= max) return out;
    }
    return out;
  }

  const topicsStr = String(input.topics || '');
  if (!topicsStr.trim()) return out;

  const rawTokens = topicsStr
    .replace(/\b(?:hauptgebiet|nebengebiete?|themen|interessen|branchen)\s*:/gi, ',')
    .split(/[,;\n·|•/]+|\s+&\s+(?=[A-ZÄÖÜ][a-zäöüß]{6,})/)
    .map((t) => t.trim())
    .filter(Boolean);

  for (const tok of rawTokens) {
    if (tok.split(/\s+/).length > 3) continue;
    pushTag(tok);
    if (out.length >= max) break;
  }

  return out;
}

const GENERIC_MATCH_REASON_RE =
  /^(?:treffer\s+für|semantisch\s+passendes\s+profil|thematisch\s+verwandtes\s+profil|passendes\s+profil|guter\s+treffer|relevantes\s+profil)/i;

/**
 * Prueft, ob eine "Warum passt das?"-Begruendung konkret genug fuer die Karte ist.
 * Filtert generische Keyword-Wiederholungen wie 'Treffer fuer "skincare", "beauty"' aus.
 */
export function isConcreteMatchReason(reason: string | null | undefined): boolean {
  const text = String(reason ?? '').trim();
  if (!text || text.length < 10) return false;
  if (GENERIC_MATCH_REASON_RE.test(text)) return false;
  if (/treffer\s+für\s+[„"']/i.test(text)) return false;
  if (/^(?:nebengebiet|verwandter\s+bereich)\b/i.test(text)) return false;
  return true;
}

const EXPERIENCE_OR_BRAND_SENTENCE_RE =
  /\b(?:ich\s|wir\s|habe\s|arbeite|drehe|erstelle|mache|seit\s+\d|jahre[n]?\s+erfahrung|monate[n]?\s+erfahrung|zusammengearbeitet|kooperiert|kooperationen\s+mit|marken\s+wie|referenzen|kunden\s+wie|u\.?\s*a\.?\s+für|bereits\s+für|bisher\s+für|über\s+\d+\s+(?:marken|kunden|projekte|videos|aufträge))\b/i;

const KNOWN_BRAND_PREFIX_RE =
  /^(?:z\.?\s*b\.?\s*|wie\s+|für\s+|mit\s+)?(?:nike|adidas|zalando|douglas|dm|rossmann|l['’]?oréal|loreal|nivea|rituals|sephora|amazon|lidl|aldi|rewe|edeka|apple|samsung|dyson|snocks|holy|esn|more\s+nutrition|waterdrop|yfood|gymshark|oceansapart|hellofresh|koRo|fabletics)\b/i;

/**
 * Bereinigt das Steckbrief-Feld "Branchen": entfernt Erfahrungssaetze, lange Prosa
 * und Markennamen-Aufzaehlungen; glaettet Tippfehler und dedupliziert.
 */
export function cleanIndustriesField(raw: string | null | undefined): string {
  const text = fixCreatorTypos(humanizePlain(raw));
  if (!text) return '';

  // Wenn das gesamte Feld ein einziger Erfahrungssatz ist -> ausblenden
  if (EXPERIENCE_OR_BRAND_SENTENCE_RE.test(text) && !/[,;\n•|]/.test(text)) {
    return '';
  }

  const rawItems = text
    .split(/[\n;|•,]+/)
    .map((item) => item.replace(/^[\s\-–—·*]+|[\s\-–—·*.!?]+$/g, '').trim())
    .filter(Boolean);

  const clean: string[] = [];
  const seen = new Set<string>();

  for (const item of rawItems) {
    if (item.length < 2 || item.length > 42) continue;
    if (item.split(/\s+/).length > 4) continue;
    if (EXPERIENCE_OR_BRAND_SENTENCE_RE.test(item)) continue;
    if (KNOWN_BRAND_PREFIX_RE.test(item)) continue;
    if (/^(?:keine|noch\s+keine|alle|offen\s+für\s+alles|diverse|verschiedene|alles|usw|etc|k\.?\s*a\.?|n\/a)$/i.test(item)) {
      continue;
    }
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push(item);
    if (clean.length >= 8) break;
  }

  return clean.join(', ');
}

const PROMO_OR_PRIVATE_CLAUSE_RE =
  /(?:https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.\w{2,}|(?:\+49|01[567]\d)\s*[\d\s/-]{6,}|\b(?:buch\s+mich|schreib\s+mir|dm\s+für|melde\s+dich|kontakt(?:iere)?|preise?\s+ab|honorar|rabatt|angebot|paketpreis|100\s*%\s*zuverlässig|schnelle\s+lieferung\s+garantiert|depression|therapie|diagnose|medikament|psychisch|schulden|geschieden|scheidung|privatadresse|hausnummer)\b)/i;

/**
 * Bereinigt "Alltag & Besonderes": entfernt Werbetexte, Kontaktdaten, Preise
 * und zu private Details; glaettet offensichtliche Tippfehler.
 */
export function cleanSpecialTraitsField(raw: string | null | undefined): string {
  const text = fixCreatorTypos(humanizePlain(raw));
  if (!text) return '';

  const parts = text
    .split(/(?:\n+|(?<=[.!?])\s+)/)
    .map((p) => p.replace(/^[•\-–—*\s]+/, '').trim())
    .filter(Boolean)
    .filter((p) => !PROMO_OR_PRIVATE_CLAUSE_RE.test(p))
    .filter((p) => !/^(?:nein|no|keine|nichts|k\.?\s*a\.?|n\/a|-+)$/i.test(p));

  if (parts.length === 0) return '';
  const joined = parts.join(' ').replace(/\s+/g, ' ').trim();
  if (joined.length <= 240) return joined;
  const sliced = joined.slice(0, 237);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 160 ? sliced.slice(0, lastSpace) : sliced).replace(/[,;:\s]+$/, '')}…`;
}

/**
 * Dedupliziert Steckbrief-Gruppen (inkl. Tippfehler-Glaettung und Entfernung
 * redundanter Einzelwoerter, die bereits in einer Doppelgruppe stehen).
 */
export function dedupeSteckbriefGroups(groups: string[] | null | undefined): string[] {
  if (!Array.isArray(groups) || groups.length === 0) return [];
  const cleaned = groups
    .map((g) => fixCreatorTypos(String(g || '')).replace(/^[\s•\-–—·*#]+|[\s•\-–—·*#.,:;]+$/g, '').trim())
    .filter((g) => g.length >= 2 && g.length <= 48);

  const exactDedup: string[] = [];
  const seen = new Set<string>();
  for (const g of cleaned) {
    const k = g.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    exactDedup.push(g);
  }

  // Entferne Einzelwort-Duplikate, wenn eine spezifischere Gruppe dasselbe Wort enthaelt
  // z. B. "Beauty" weg, wenn "Beauty & Pflege" schon da ist; "Reels" weg, wenn "Instagram Reels" schon da ist.
  const result = exactDedup.filter((candidate) => {
    const cLower = candidate.toLowerCase();
    if (cLower.includes(' ') || cLower.includes('&')) return true;
    const isCovered = exactDedup.some((other) => {
      if (other === candidate) return false;
      const oLower = other.toLowerCase();
      if (oLower.length <= cLower.length) return false;
      const tokens = oLower.split(/[\s&/,+-]+/).filter(Boolean);
      return tokens.includes(cLower);
    });
    return !isCovered;
  });

  return result.slice(0, 8);
}
