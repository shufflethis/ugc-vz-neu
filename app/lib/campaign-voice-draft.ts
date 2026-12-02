import * as cheerio from 'cheerio';
import { z } from 'zod';
import {
  buildAiHeaders,
  buildChatRequestBody,
  resolveAiProvider,
  resolveChatModels,
  transcribeAudioWithOpenAI,
} from '@/app/lib/ai-provider';
import {
  ALLOWED_CAMPAIGN_PLATFORMS,
  cleanMultiline,
  cleanText,
  type CompensationModel,
} from '@/app/lib/brand-workspace';
import {
  calculateBriefingQualityScore,
  type BriefingScoreResult,
  type CampaignVoiceDraft,
} from '@/app/lib/campaign-brief-score';

export { calculateBriefingQualityScore, type BriefingScoreResult, type CampaignVoiceDraft };

export type VoiceAudioFormat = 'webm' | 'mp4' | 'ogg' | 'wav' | 'mp3';

const RawCampaignDraftSchema = z.object({
  transcript: z.string().default('').transform((s) => cleanMultiline(s, 2_000)),
  title: z.string().default('').transform((s) => cleanText(s, 140)),
  niche: z.string().default('').transform((s) => cleanText(s, 80)),
  compensationModel: z
    .enum(['fixed', 'tkp', 'hybrid', 'affiliate', 'retainer', 'barter'])
    .default('fixed'),
  platforms: z
    .array(z.string())
    .default([])
    .transform((arr) =>
      Array.from(new Set(arr.map((p) => p.toLowerCase().trim()).filter((p) => ALLOWED_CAMPAIGN_PLATFORMS.has(p)))),
    ),
  deliverables: z.string().default('').transform((s) => cleanText(s, 240)),
  budgetPerVideoEur: z.number().int().min(0).max(50_000).nullable().optional().default(null),
  tkpEur: z.number().min(0).max(500).nullable().optional().default(null),
  totalBudgetEur: z.number().int().min(0).max(1_000_000).nullable().optional().default(null),
  retainerMonthlyEur: z.number().int().min(0).max(100_000).nullable().optional().default(null),
  retainerVideosPerMonth: z.number().int().min(1).max(200).nullable().optional().default(null),
  retainerMinMonths: z.number().int().min(1).max(36).nullable().optional().default(null),
  affiliateEnabled: z.boolean().default(false),
  affiliateRatePercent: z.number().min(1).max(80).nullable().optional().default(null),
  discountCode: z.string().default('').transform((s) => cleanText(s, 160)),
  usageRights: z.string().default('').transform((s) => cleanText(s, 160)),
  deadline: z.string().default('').transform((s) => cleanText(s, 120)),
  requiresProductChoice: z.boolean().default(false),
  productChoicePrompt: z.string().default('').transform((s) => cleanText(s, 240)),
  requiredMention: z.string().default('').transform((s) => cleanText(s, 120)),
  requiredHashtags: z.string().default('').transform((s) => cleanText(s, 240)),
  briefingChecklist: z
    .array(z.string())
    .default([])
    .transform((arr) => arr.map((item) => cleanText(item, 140)).filter(Boolean).slice(0, 8)),
  description: z.string().default('').transform((s) => cleanMultiline(s, 2_400)),
  visibility: z.enum(['open', 'invite_only']).default('open'),
  summaryNote: z.string().default('').transform((s) => cleanText(s, 220)),
});

function isBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.arpa') ||
    host === 'metadata.google.internal'
  ) {
    return true;
  }
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  if (host.includes(':')) return true; // block IPv6 literals for SSRF safety
  return false;
}

export async function fetchBrandWebsiteContext(rawUrl: string): Promise<string> {
  let candidate = rawUrl.trim();
  if (!candidate) return '';
  if (!/^https?:\/\//i.test(candidate)) candidate = `https://${candidate}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return '';
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return '';
  if (isBlockedHost(parsed.hostname)) return '';

  try {
    const response = await fetch(parsed.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; UGC-VZ-Brief-Helper/1.0; +https://ugc-vz.de)',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) return '';
    const ct = (response.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('text/html') && !ct.includes('application/xhtml')) return '';

    const html = (await response.text()).slice(0, 220_000);
    const $ = cheerio.load(html);
    $('script, style, noscript, svg, nav, footer').remove();
    const title = cleanText($('title').first().text(), 140);
    const desc = cleanText(
      $('meta[name="description"]').attr('content') || $('meta[property="og:description"]').attr('content') || '',
      320,
    );
    const h1 = cleanText($('h1').first().text(), 140);
    const h2s = $('h2')
      .slice(0, 5)
      .map((_, el) => cleanText($(el).text(), 100))
      .get()
      .filter(Boolean);

    return [
      `Website: ${parsed.hostname}`,
      title ? `Titel: ${title}` : '',
      desc ? `Beschreibung: ${desc}` : '',
      h1 ? `Hauptüberschrift: ${h1}` : '',
      h2s.length ? `Themen: ${h2s.join(' | ')}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  } catch {
    return '';
  }
}

export function buildDeterministicCampaignDraft(input: {
  text: string;
  brandName?: string;
  websiteContext?: string;
}): CampaignVoiceDraft {
  const source = [input.text, input.websiteContext].filter(Boolean).join('\n').trim();
  const lower = source.toLowerCase();

  // Detect compensation model
  let compensationModel: CompensationModel = 'fixed';
  if (/\b(retainer|stamm-?creator|monatlich|monats-?fixum|dauerhaft)\b/.test(lower)) {
    compensationModel = 'retainer';
  } else if (/\b(tkp|pay.?per.?view|pro\s*1\.?000\s*views|nach\s*views)\b/.test(lower)) {
    compensationModel = 'tkp';
  } else if (/\b(nur\s*affiliate|reines?\s*affiliate|provision\s*pro\s*sale)\b/.test(lower)) {
    compensationModel = 'affiliate';
  } else if (/\b(hybrid|fix\s*\+\s*views)\b/.test(lower)) {
    compensationModel = 'hybrid';
  } else if (/\b(barter|seeding|gegen\s*produkt)\b/.test(lower)) {
    compensationModel = 'barter';
  }

  // Detect platforms
  const platforms: string[] = [];
  if (/\btiktok\s*shop\b/.test(lower)) platforms.push('tiktok_shop');
  if (/\btiktok\b/.test(lower)) platforms.push('tiktok');
  if (/\b(instagram|reels?|insta)\b/.test(lower)) platforms.push('instagram');
  if (/\b(youtube|shorts?)\b/.test(lower)) platforms.push('youtube');
  if (/\blinkedin\b/.test(lower)) platforms.push('linkedin');
  if (/\b(meta\s*ads|paid\s*ads|facebook\s*ads|werbeanzeige)\b/.test(lower)) platforms.push('meta_ads');
  if (/\b(nur\s*video|videodatei|rohdatei|ohne\s*posting|1-?off)\b/.test(lower)) platforms.push('files_only');
  if (platforms.length === 0) {
    platforms.push('tiktok', 'instagram');
  }

  // Detect budgets & rates
  const tkpMatch = source.match(/(\d+(?:[.,]\d{1,2})?)\s*(?:€|eur|euro)\s*(?:pro|\/)\s*1\.?000/i)
    || source.match(/tkp\s*(?:von\s*)?(\d+(?:[.,]\d{1,2})?)/i);
  const tkpEur = tkpMatch ? Number(tkpMatch[1].replace(',', '.')) : compensationModel === 'tkp' ? 2 : null;

  const totalMatch = source.match(/(?:budget|limit|obergrenze|gesamt|insgesamt)\s*(?:von\s*|ca\.?\s*)?(\d{2,6}(?:[.,]\d{3})?)\s*(?:€|eur|euro)?/i)
    || source.match(/(\d{3,6})\s*(?:€|eur|euro)\s*(?:budget|gesamt|limit)/i);
  const totalBudgetEur = totalMatch
    ? Number(totalMatch[1].replace(/\./g, '').replace(',', '.'))
    : compensationModel === 'tkp'
      ? 500
      : compensationModel === 'retainer'
        ? 3000
        : 1000;

  const perVideoMatch = source.match(/(\d{2,4})\s*(?:€|eur|euro)\s*(?:pro|\/|je)\s*(?:video|clip|post)/i);
  const budgetPerVideoEur = perVideoMatch
    ? Number(perVideoMatch[1])
    : compensationModel === 'fixed' || compensationModel === 'hybrid'
      ? 250
      : null;

  const countMatch = source.match(/(\d{1,2})\s*(?:x|×)?\s*(?:ugc[- ]?)?(?:videos?|clips?|reels?|tiktoks?|posts?)/i);
  const videoCount = countMatch ? Number(countMatch[1]) : null;

  const affiliateMatch = source.match(/(\d{1,2})\s*%\s*(?:affiliate|provision|kickback|beteiligung)/i)
    || source.match(/(?:affiliate|provision|kickback)\s*(?:von\s*)?(\d{1,2})\s*%/i);
  const affiliateEnabled = compensationModel === 'affiliate' || Boolean(affiliateMatch) || /\b(affiliate|kickback|provision)\b/.test(lower);
  const affiliateRatePercent = affiliateMatch ? Number(affiliateMatch[1]) : affiliateEnabled ? 10 : null;

  // Detect niche
  const nichePatterns: Array<[RegExp, string]> = [
    [/\b(skincare|beauty|kosmetik|serum|creme|haar|makeup)\b/, 'Beauty & Pflege'],
    [/\b(protein|fitness|gym|sport|supplement|workout|whey)\b/, 'Fitness & Supplements'],
    [/\b(food|snack|kaffee|tee|drink|getränk|ernährung|vegan)\b/, 'Food & Getränke'],
    [/\b(saas|software|b2b|ki|ai|crm|app|tool|startup)\b/, 'Software, Apps & B2B'],
    [/\b(fashion|mode|streetwear|schmuck|sneaker|kleidung|cap)\b/, 'Mode & Schmuck'],
    [/\b(hund|katze|haustier|tierfutter|pet)\b/, 'Haustiere'],
    [/\b(baby|kind|familie|eltern|spielzeug)\b/, 'Familie & Kinder'],
    [/\b(home|möbel|küche|wohnen|garten|haushalt|putzen)\b/, 'Home & Living'],
    [/\b(finanz|versicherung|steuern|bank|business)\b/, 'Finanzen & Business'],
  ];
  const matchedNiche = nichePatterns.find(([re]) => re.test(lower))?.[1] || '';

  const requiresProductChoice = /\b(versand|muster|produktpaket|größe|variante|zuschicken|testen)\b/.test(lower);

  const firstSentence = cleanText(input.text.split(/[.!?\n]/)[0] || '', 85);
  const title = firstSentence.length >= 8
    ? firstSentence
    : `${matchedNiche || input.brandName || 'UGC'} Kampagne (${platforms.includes('linkedin') ? 'LinkedIn' : 'Short-Video'})`;

  const deliverables = videoCount
    ? `${videoCount}x 30s UGC-Videos (9:16) inkl. 2 Hooks`
    : platforms.includes('linkedin')
      ? '1x authentischer LinkedIn-Fachbeitrag inkl. Entwurfs-Freigabe'
      : compensationModel === 'tkp'
        ? '1 bis 3 authentische Short-Videos (TikTok / Reels / Shorts)'
        : '3x 30s UGC-Videos (9:16) inkl. 2 Hooks';

  return {
    transcript: cleanMultiline(input.text, 2_000),
    title,
    niche: matchedNiche,
    compensationModel,
    platforms,
    deliverables,
    budgetPerVideoEur,
    tkpEur,
    totalBudgetEur: Number.isFinite(totalBudgetEur) && totalBudgetEur > 0 ? Math.round(totalBudgetEur) : 500,
    retainerMonthlyEur: compensationModel === 'retainer' ? 1000 : null,
    retainerVideosPerMonth: compensationModel === 'retainer' ? 4 : null,
    retainerMinMonths: compensationModel === 'retainer' ? 3 : null,
    affiliateEnabled,
    affiliateRatePercent,
    discountCode: '',
    usageRights: platforms.includes('files_only') || platforms.includes('meta_ads')
      ? '12 Monate Paid Ads & Organisch'
      : 'Organische Nutzung + 6 Monate Repost-Rechte',
    deadline: 'Lieferung innerhalb von 14 Tagen',
    requiresProductChoice,
    productChoicePrompt: requiresProductChoice ? 'Welches Produkt / welche Variante möchtest du testen?' : '',
    requiredMention: '',
    requiredHashtags: '#werbung',
    briefingChecklist: [
      'Produkt oder Lösung in den ersten 3 Sekunden klar sichtbar',
      'Konkreter Nutzen im Alltag und klarer Call-to-Action genannt',
      'Werbekennzeichnung (Werbung / Anzeige) gut sichtbar markiert',
    ],
    description: cleanMultiline(
      [input.text, input.websiteContext ? `\nProduktkontext:\n${input.websiteContext}` : ''].filter(Boolean).join('\n'),
      2_000,
    ),
    visibility: 'open',
    summaryNote: 'Kampagnen-Entwurf aus deinen Angaben vorbefüllt. Prüfe die Schritte und passe Details bei Bedarf an.',
    usedAi: false,
    websiteUsed: Boolean(input.websiteContext),
  };
}

export async function generateCampaignDraftFromVoiceOrText(input: {
  audio?: { base64: string; format: VoiceAudioFormat };
  promptText?: string;
  websiteUrl?: string;
  brandName?: string;
  skipNetwork?: boolean;
  skipAi?: boolean;
}): Promise<CampaignVoiceDraft> {
  const websiteContext = !input.skipNetwork && input.websiteUrl
    ? await fetchBrandWebsiteContext(input.websiteUrl)
    : '';

  const resolved = input.skipAi ? null : resolveAiProvider();
  let effectivePrompt = cleanMultiline(input.promptText || '', 2_000);

  if (input.audio && !resolved) {
    throw new Error('Spracherkennung ist gerade nicht konfiguriert. Bitte tippe dein Kampagnenziel kurz ein.');
  }

  // OpenAI: transcribe first via Whisper, then extract structured JSON
  if (input.audio && resolved?.provider === 'openai') {
    const transcript = await transcribeAudioWithOpenAI(resolved, input.audio, 20_000);
    effectivePrompt = [effectivePrompt, transcript].filter(Boolean).join('\n');
  }

  const fallback = buildDeterministicCampaignDraft({
    text: effectivePrompt || 'UGC Produktvideos im Alltag',
    brandName: input.brandName,
    websiteContext,
  });

  if (!resolved) {
    return fallback;
  }

  const [model] = resolveChatModels(resolved, 'voice_refine');
  const userContent: Array<Record<string, unknown>> = [
    {
      type: 'text',
      text: `Erstelle aus diesen Marken-Angaben einen strukturierten Kampagnen-Entwurf für ugc-vz.de.

MARKE: ${input.brandName || 'Unbekannt'}
${effectivePrompt ? `BRIEFING / SPRACH-NOTIZ:\n${effectivePrompt}` : 'Höre dir die angehängte deutsche Sprachnachricht der Marke an, transkribiere sie wörtlich und fülle daraus den Kampagnen-Entwurf aus.'}
${websiteContext ? `\nWEBSITE-KONTEXT:\n${websiteContext}` : ''}`,
    },
  ];

  if (input.audio && resolved.provider === 'openrouter') {
    userContent.push({
      type: 'input_audio',
      input_audio: {
        data: input.audio.base64,
        format: input.audio.format,
      },
    });
  }

  const systemPrompt = `Du bist ein erfahrener UGC-Kampagnen-Assistent für Marken auf ugc-vz.de.
Deine Aufgabe: Wandle eine gesprochene oder getippte Kampagnen-Idee (und optional Website-Infos) in ein klares, sofort startbares Kampagnen-Briefing um.

Antworte AUSSCHLIESSLICH mit validem JSON:
{
  "transcript": "Wörtliches Transkript der Sprachaufnahme oder der Eingabetext",
  "title": "Knackiger Kampagnentitel auf Deutsch (max. 90 Zeichen, ohne Gedankenstriche)",
  "niche": "Branche / Nische (z. B. Fitness & Supplements, Skincare, SaaS B2B)",
  "compensationModel": "fixed | tkp | hybrid | affiliate | retainer | barter",
  "platforms": ["mindestens 1 aus: tiktok, instagram, youtube, linkedin, tiktok_shop, meta_ads, files_only"],
  "deliverables": "Konkrete Deliverables (z. B. '4x 30s UGC-Videos (9:16) inkl. 2 Hooks')",
  "budgetPerVideoEur": 200,
  "tkpEur": null,
  "totalBudgetEur": 1000,
  "retainerMonthlyEur": null,
  "retainerVideosPerMonth": null,
  "retainerMinMonths": null,
  "affiliateEnabled": false,
  "affiliateRatePercent": null,
  "discountCode": "",
  "usageRights": "z. B. '12 Monate Paid Ads & Organisch'",
  "deadline": "z. B. 'Lieferung innerhalb von 14 Tagen'",
  "requiresProductChoice": false,
  "productChoicePrompt": "",
  "requiredMention": "",
  "requiredHashtags": "#werbung",
  "briefingChecklist": ["3 bis 5 klare, prüfbare Pflichtpunkte für Creator"],
  "description": "Klares, gut lesbares Briefing (Produkt-USP, Zielgruppe, 2 konkrete Hook-Ideen, Do's & Don'ts)",
  "visibility": "open",
  "summaryNote": "1 kurzer Satz, was erkannt und vorausgefüllt wurde"
}

REGELN:
- Übernimm genannte Zahlen (Budget, Stückzahl, TKP, Affiliate-%) exakt.
- Keine KI-Floskeln (wie 'tauche ein', 'revolutionär', 'nahtlos') und keine Gedankenstriche (– oder —).
- Bei Pay-per-View (tkp) muss totalBudgetEur eine positive Zahl sein (Standard 500) und tkpEur z. B. 2.0.
- Wenn reine Videodateien für Ads gewünscht sind, nutze 'files_only' und 'meta_ads'.`;

  try {
    const response = await fetch(`${resolved.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: buildAiHeaders(resolved, { title: 'UGC VZ Campaign Voice Draft' }),
      body: JSON.stringify(
        buildChatRequestBody(resolved, {
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userContent },
          ],
          temperature: 0.25,
          maxTokens: 1_100,
          expectJson: true,
        }),
      ),
      signal: AbortSignal.timeout(24_000),
    });

    if (!response.ok) {
      throw new Error(`${resolved.provider} campaign draft HTTP ${response.status}`);
    }
    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      throw new Error('Empty campaign draft response');
    }
    const match = content.match(/\{[\s\S]*\}/);
    if (!match) throw new Error('No JSON object in campaign draft response');

    const parsed = RawCampaignDraftSchema.parse(JSON.parse(match[0]));
    const platforms = parsed.platforms.length > 0 ? parsed.platforms : fallback.platforms;
    const checklist = parsed.briefingChecklist.length > 0 ? parsed.briefingChecklist : fallback.briefingChecklist;

    return {
      ...parsed,
      transcript: parsed.transcript || effectivePrompt,
      title: parsed.title || fallback.title,
      niche: parsed.niche || fallback.niche,
      platforms,
      deliverables: parsed.deliverables || fallback.deliverables,
      budgetPerVideoEur: parsed.budgetPerVideoEur ?? null,
      tkpEur: parsed.tkpEur ?? null,
      totalBudgetEur: parsed.totalBudgetEur ?? fallback.totalBudgetEur,
      retainerMonthlyEur: parsed.retainerMonthlyEur ?? null,
      retainerVideosPerMonth: parsed.retainerVideosPerMonth ?? null,
      retainerMinMonths: parsed.retainerMinMonths ?? null,
      affiliateRatePercent: parsed.affiliateRatePercent ?? null,
      usageRights: parsed.usageRights || fallback.usageRights,
      deadline: parsed.deadline || fallback.deadline,
      briefingChecklist: checklist,
      description: parsed.description || fallback.description,
      summaryNote: parsed.summaryNote || 'Kampagne per KI aus deiner Eingabe vorbefüllt.',
      usedAi: true,
      websiteUsed: Boolean(websiteContext),
    };
  } catch (err) {
    console.error('Campaign voice draft fallback triggered:', err instanceof Error ? err.message : 'unknown');
    if (input.audio && !effectivePrompt) {
      throw new Error('Deine Sprachaufnahme konnte gerade nicht transkribiert werden. Bitte versuche es erneut oder tippe dein Briefing ein.');
    }
    return fallback;
  }
}
