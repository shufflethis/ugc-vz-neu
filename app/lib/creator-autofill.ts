import { z } from 'zod';
import {
  buildAiHeaders,
  buildChatRequestBody,
  resolveAiProvider,
  resolveChatModels,
} from '@/app/lib/ai-provider';
import { extractCreatorChannelSignals } from '@/app/lib/creator-social-analyzer';
import {
  CATEGORY_ID_SET,
  CREATOR_TAXONOMY,
  MAX_CATEGORIES_PER_CREATOR,
  classifyCreatorProfileCategories,
  getCategoryLabel,
  type CreatorCategoryId,
} from '@/app/lib/creator-taxonomy';
import { normalizeWebUrls, socialHandle, socialPlatform } from '@/app/lib/creator-registration';
import { extractPdfSignals, type ExtractedPdfSignals } from '@/app/lib/pdf-extract';
import { normalizeSteckbriefGroups, normalizeSteckbriefMotto } from '@/app/lib/creator-steckbrief';
import { sanitizePublicSearchSnippet } from '@/app/lib/search-index';

export const AUTOFILL_FORMAT_OPTIONS = [
  'TikTok',
  'Instagram Reels',
  'YouTube Shorts',
  'YouTube-Videos',
  'LinkedIn-Posts',
  'Produktdemo',
  'Unboxing',
  'Testimonial',
  'Voiceover',
  'Fotos',
] as const;

const VALID_FORMAT_SET = new Set<string>(AUTOFILL_FORMAT_OPTIONS);

const RawAiAutofillSchema = z.object({
  displayName: z.string().default('').transform((s) => sanitizePublicSearchSnippet(s, 80)),
  city: z.string().default('').transform((s) => sanitizePublicSearchSnippet(s, 80)),
  categoryIds: z
    .array(z.string())
    .default([])
    .transform((arr) =>
      arr
        .filter((id): id is CreatorCategoryId => CATEGORY_ID_SET.has(id as CreatorCategoryId))
        .slice(0, MAX_CATEGORIES_PER_CREATOR),
    ),
  formats: z
    .array(z.string())
    .default([])
    .transform((arr) =>
      Array.from(
        new Set(
          arr
            .map((f) => f.trim())
            .filter((f) => VALID_FORMAT_SET.has(f)),
        ),
      ).slice(0, 6),
    ),
  rateText: z.string().default('').transform((s) => sanitizePublicSearchSnippet(s, 240)),
  equipment: z.string().default('').transform((s) => sanitizePublicSearchSnippet(s, 360)),
  industries: z.string().default('').transform((s) => sanitizePublicSearchSnippet(s, 360)),
  reachText: z.string().default('').transform((s) => sanitizePublicSearchSnippet(s, 240)),
  specialTraits: z.string().default('').transform((s) => sanitizePublicSearchSnippet(s, 360)),
  steckbriefMotto: z.string().default('').transform((s) => normalizeSteckbriefMotto(s)),
  steckbriefGroups: z
    .array(z.string())
    .default([])
    .transform((arr) => normalizeSteckbriefGroups(arr).slice(0, 6)),
});

export interface CreatorAutofillResult {
  displayName: string;
  city: string;
  categoryIds: CreatorCategoryId[];
  topicLabels: string[];
  formats: string[];
  rateText: string;
  equipment: string;
  industries: string;
  reachText: string;
  specialTraits: string;
  steckbriefMotto: string;
  steckbriefGroups: string[];
  detectedSocialUrls: string[];
  detectedPortfolioUrls: string[];
  sourcesUsed: string[];
  usedAi: boolean;
}

const SOCIAL_HOSTS = /(?:instagram\.com|tiktok\.com|youtube\.com|youtu\.be|linkedin\.com|facebook\.com|pinterest\.|twitch\.tv|snapchat\.com)/i;

function splitDetectedUrls(urls: string[]): { socialUrls: string[]; portfolioUrls: string[] } {
  const normalized = normalizeWebUrls(urls, 20);
  const socialUrls: string[] = [];
  const portfolioUrls: string[] = [];
  for (const url of normalized) {
    try {
      const host = new URL(url).hostname.toLowerCase();
      if (SOCIAL_HOSTS.test(host)) {
        if (socialUrls.length < 8) socialUrls.push(url);
      } else if (portfolioUrls.length < 10) {
        portfolioUrls.push(url);
      }
    } catch {
      // ignore
    }
  }
  return { socialUrls, portfolioUrls };
}

function inferFormatsFromSignals(text: string, socialUrls: string[]): string[] {
  const lower = text.toLowerCase();
  const out = new Set<string>();
  const platforms = socialUrls.map((u) => {
    try {
      return socialPlatform(u);
    } catch {
      return 'other';
    }
  });
  if (platforms.includes('tiktok') || /\btiktok\b/.test(lower)) out.add('TikTok');
  if (platforms.includes('instagram') || /\b(instagram|reels?)\b/.test(lower)) out.add('Instagram Reels');
  if (platforms.includes('youtube') || /\byoutube\s*shorts\b/.test(lower)) out.add('YouTube Shorts');
  if (/\byoutube\b/.test(lower) && !out.has('YouTube Shorts')) out.add('YouTube-Videos');
  if (platforms.includes('linkedin') || /\blinkedin\b/.test(lower)) out.add('LinkedIn-Posts');
  if (/\b(produktdemo|demo|tutorial|how-?to|anleitung)\b/.test(lower)) out.add('Produktdemo');
  if (/\b(unboxing|haul|auspacken)\b/.test(lower)) out.add('Unboxing');
  if (/\b(testimonial|review|erfahrung|bewertung)\b/.test(lower)) out.add('Testimonial');
  if (/\b(voiceover|voice-over|off-stimme)\b/.test(lower)) out.add('Voiceover');
  if (/\b(foto|fotos|fotografie|produktfoto)\b/.test(lower)) out.add('Fotos');
  if (out.size === 0) {
    out.add('TikTok');
    out.add('Instagram Reels');
  }
  return Array.from(out).slice(0, 6);
}

function extractDeterministicRate(text: string): string {
  const match = text.match(/(?:ab\s*)?(\d{2,4}(?:\s*[-–]\s*\d{2,4})?)\s*(?:€|eur|euro)\b/i);
  if (!match) return '';
  return `Ab ${match[1].replace(/\s+/g, '')} €`;
}

function buildDeterministicAutofill(input: {
  combinedText: string;
  socialUrls: string[];
  portfolioUrls: string[];
  sourcesUsed: string[];
}): CreatorAutofillResult {
  const classified = classifyCreatorProfileCategories({
    topics: input.combinedText,
    industries: input.combinedText,
    preferredContent: input.combinedText,
    aiSummary: input.combinedText,
  });

  const categoryIds = classified.categories.slice(0, MAX_CATEGORIES_PER_CREATOR).map((c) => c.id);
  const topicLabels = categoryIds.map((id) => getCategoryLabel(id)).filter(Boolean);
  const formats = inferFormatsFromSignals(input.combinedText, input.socialUrls);
  const rateText = extractDeterministicRate(input.combinedText);

  const primaryHandle = input.socialUrls[0] ? socialHandle(input.socialUrls[0]) || '' : '';
  const groups = normalizeSteckbriefGroups([
    ...topicLabels,
    ...formats.slice(0, 2),
  ]).slice(0, 6);

  return {
    displayName: primaryHandle,
    city: '',
    categoryIds,
    topicLabels,
    formats,
    rateText,
    equipment: '',
    industries: '',
    reachText: '',
    specialTraits: '',
    steckbriefMotto: '',
    steckbriefGroups: groups,
    detectedSocialUrls: input.socialUrls,
    detectedPortfolioUrls: input.portfolioUrls,
    sourcesUsed: input.sourcesUsed,
    usedAi: false,
  };
}

export async function autofillCreatorSteckbrief(input: {
  socialUrls?: string[];
  portfolioUrls?: string[];
  pdfBuffer?: Buffer;
  pdfFilename?: string;
  skipNetwork?: boolean;
  skipAi?: boolean;
}): Promise<CreatorAutofillResult> {
  const sourcesUsed: string[] = [];
  let pdfSignals: ExtractedPdfSignals | null = null;

  if (input.pdfBuffer) {
    pdfSignals = extractPdfSignals(input.pdfBuffer);
    sourcesUsed.push(
      `PDF-Portfolio (${pdfSignals.pageCountEstimate} ${pdfSignals.pageCountEstimate === 1 ? 'Seite' : 'Seiten'}, ${pdfSignals.urls.length} Links)`,
    );
  }

  const mergedRawUrls = [
    ...(input.socialUrls || []),
    ...(input.portfolioUrls || []),
    ...(pdfSignals?.urls || []),
  ];
  const { socialUrls, portfolioUrls } = splitDetectedUrls(mergedRawUrls);

  if (socialUrls.length === 0 && portfolioUrls.length === 0 && !pdfSignals) {
    throw new Error('Bitte gib mindestens einen Social-Link, Portfolio-Link oder ein PDF-Portfolio an.');
  }

  let channelSnapshots: Array<{ platform: string; url: string; title: string; bio: string; captions: string[] }> = [];
  let imageDataUrls: string[] = [];

  if (!input.skipNetwork && (socialUrls.length > 0 || portfolioUrls.length > 0)) {
    try {
      const extracted = await extractCreatorChannelSignals({
        socialLinks: socialUrls,
        portfolioLinks: portfolioUrls,
        allowGeonode: false,
        skipNetwork: false,
      });
      channelSnapshots = extracted.snapshots.map((c) => ({
        platform: c.platform,
        url: c.url,
        title: c.title,
        bio: c.bioOrDescription,
        captions: c.captions.slice(0, 6),
      }));
      imageDataUrls = extracted.imageDataUrls.slice(0, 3);
      for (const ch of extracted.snapshots) {
        if (ch.title || ch.bioOrDescription || ch.captions.length > 0) {
          sourcesUsed.push(`${ch.platform.toUpperCase()}-Profil`);
        }
      }
    } catch {
      // Best-effort network scraping: continue cleanly with URLs & PDF text
    }
  }

  const combinedText = [
    pdfSignals?.text || '',
    ...channelSnapshots.map((c) => [c.title, c.bio, ...c.captions].filter(Boolean).join('\n')),
    ...socialUrls,
    ...portfolioUrls,
  ]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 14_000);

  const fallback = buildDeterministicAutofill({
    combinedText,
    socialUrls,
    portfolioUrls,
    sourcesUsed: Array.from(new Set(sourcesUsed)),
  });

  if (input.skipAi) {
    return fallback;
  }

  const resolved = resolveAiProvider();
  if (!resolved) {
    return fallback;
  }

  const taxonomyList = CREATOR_TAXONOMY.map((c) => `${c.id}: ${c.label}`).join('\n');
  const formatList = AUTOFILL_FORMAT_OPTIONS.join(', ');

  const textPrompt = `Extrahiere aus den folgenden Creator-Signalen einen sauberen Steckbrief-Entwurf für ugc-vz.de.

ERLAUBTE KATEGORIE-IDS (wähle 1 bis 3 passendste):
${taxonomyList}

ERLAUBTE FORMATE (wähle nur aus dieser Liste):
${formatList}

VERLINKTE KANÄLE & PORTFOLIO:
Social-URLs: ${socialUrls.join(', ') || 'keine'}
Portfolio-URLs: ${portfolioUrls.join(', ') || 'keine'}

AUSGELESENE KANAL-SIGNALE:
${channelSnapshots.length > 0 ? JSON.stringify(channelSnapshots, null, 2) : 'Keine externen Metadaten abrufbar'}

EXTRAHIERTER PDF-PORTFOLIO-TEXT:
${pdfSignals?.text ? pdfSignals.text.slice(0, 8_000) : 'Kein PDF-Text vorhanden'}`;

  const systemPrompt = `Du füllst einen modernen Creator-Steckbrief für UGC VZ aus echten Social-Profil- und PDF-Portfolio-Signalen vor.

Antworte AUSSCHLIESSLICH mit validem JSON:
{
  "displayName": "Vorname oder Creator-Handle, falls klar erkennbar, sonst leer",
  "city": "Stadt oder Region im DACH-Raum, NUR wenn explizit genannt, sonst leer",
  "categoryIds": ["maximal 3 erlaubte category_id Werte"],
  "formats": ["1 bis 5 Werte aus der erlaubten Formate-Liste"],
  "rateText": "Honorar/Paketpreis NUR wenn explizit im Portfolio genannt (z. B. 'Einzelvideo ab 200 €'), sonst leer",
  "equipment": "Kamera/Mikrofon/Licht NUR wenn explizit genannt, sonst leer",
  "industries": "Bisherige Branchen oder Referenz-Themen, falls genannt, sonst leer",
  "reachText": "Follower/Reichweite NUR wenn explizit genannt (z. B. 'TikTok 12k, IG 8k'), sonst leer",
  "specialTraits": "Sprachen, Stil-Besonderheiten oder Dreh-Umfeld (z. B. 'Deutsch & Englisch, Hund, Homeoffice'), sonst leer",
  "steckbriefMotto": "1 kurzer, sachlicher Einzeiler ohne Werbefloskeln (max. 110 Zeichen, keine Gedankenstriche)",
  "steckbriefGroups": ["3 bis 6 knackige Gruppen-Tags für 'Meine Gruppen', z. B. 'Skincare & Beauty', 'Starke 3-Sekunden-Hooks', 'Talking Head'"]
}

STRENGE REGELN:
- Erfinde NIEMALS Preise, Städte, Follower-Zahlen, Equipment, Haustiere oder Kunden. Wenn etwas nicht belegt ist, lass das Feld leer ("").
- Übernimm NIEMALS E-Mail-Adressen, Telefonnummern oder Privatadressen.
- Keine Gesichtserkennung und keine Schätzung sensibler Merkmale (Alter, Ethnie, Religion, Gesundheit).
- Keine Gedankenstriche (– oder —) und keine KI-Floskeln.`;

  const callProvider = async (includePdfFilePart: boolean) => {
    const [model] = resolveChatModels(resolved, 'vision_analyzer');
    const userContent: Array<Record<string, unknown>> = [{ type: 'text', text: textPrompt }];

    // Gemini via OpenRouter kann auch bildlastige Canva-PDFs nativ lesen (<= 4 MB)
    if (
      includePdfFilePart &&
      resolved.provider === 'openrouter' &&
      input.pdfBuffer &&
      input.pdfBuffer.length <= 4 * 1024 * 1024
    ) {
      userContent.push({
        type: 'file',
        file: {
          filename: input.pdfFilename || 'portfolio.pdf',
          file_data: `data:application/pdf;base64,${input.pdfBuffer.toString('base64')}`,
        },
      });
    } else {
      for (const dataUrl of imageDataUrls) {
        userContent.push({ type: 'image_url', image_url: { url: dataUrl } });
      }
    }

    const response = await fetch(`${resolved.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: buildAiHeaders(resolved, { title: 'UGC VZ Creator Steckbrief Autofill' }),
      body: JSON.stringify(
        buildChatRequestBody(resolved, {
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userContent },
          ],
          temperature: 0.2,
          maxTokens: 900,
          expectJson: true,
        }),
      ),
      signal: AbortSignal.timeout(22_000),
    });

    if (!response.ok) {
      throw new Error(`${resolved.provider} autofill HTTP ${response.status}`);
    }
    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      throw new Error('Empty autofill response');
    }
    const match = content.match(/\{[\s\S]*\}/);
    if (!match) throw new Error('No JSON in autofill response');
    return RawAiAutofillSchema.parse(JSON.parse(match[0]));
  };

  try {
    let parsed: z.infer<typeof RawAiAutofillSchema>;
    try {
      parsed = await callProvider(true);
    } catch {
      // Retry without native PDF attachment (falls Text-Fallback noetig ist)
      parsed = await callProvider(false);
    }

    const effectiveCategoryIds = parsed.categoryIds.length > 0 ? parsed.categoryIds : fallback.categoryIds;
    const topicLabels = effectiveCategoryIds.map((id) => getCategoryLabel(id)).filter(Boolean);
    const effectiveFormats = parsed.formats.length > 0 ? parsed.formats : fallback.formats;
    const effectiveGroups = parsed.steckbriefGroups.length > 0
      ? parsed.steckbriefGroups
      : normalizeSteckbriefGroups([...topicLabels, ...effectiveFormats.slice(0, 2)]).slice(0, 6);

    return {
      displayName: parsed.displayName || fallback.displayName,
      city: parsed.city || fallback.city,
      categoryIds: effectiveCategoryIds,
      topicLabels,
      formats: effectiveFormats,
      rateText: parsed.rateText || fallback.rateText,
      equipment: parsed.equipment,
      industries: parsed.industries,
      reachText: parsed.reachText,
      specialTraits: parsed.specialTraits,
      steckbriefMotto: parsed.steckbriefMotto,
      steckbriefGroups: effectiveGroups,
      detectedSocialUrls: socialUrls,
      detectedPortfolioUrls: portfolioUrls,
      sourcesUsed: Array.from(new Set([...sourcesUsed, 'KI-Steckbrief-Analyse'])),
      usedAi: true,
    };
  } catch (err) {
    console.error('Creator autofill AI fallback triggered:', err instanceof Error ? err.message : 'unknown');
    return fallback;
  }
}
