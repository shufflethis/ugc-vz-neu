// Markdown-Varianten zentraler Seiten (Content-Negotiation, acceptmarkdown.com):
// src/middleware.ts rewritet GET-Requests mit "Accept: text/markdown" hierher.
// Wissensartikel werden aus contentHtml konvertiert (turndown, memoisiert),
// Marketing-Seiten sind kompakte, handgepflegte Zusammenfassungen.
// X-Robots-Tag: noindex - die Markdown-Variante darf nicht als Duplicate
// Content neben der HTML-Seite ranken.
import { NextRequest, NextResponse } from 'next/server';
import TurndownService from 'turndown';
import { getContentPost, getPublishedPosts } from '@/app/lib/content-repository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BASE = 'https://ugc-vz.de';

const turndown = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced' });
turndown.remove(['script', 'style', 'iframe']);

// Konvertierte Artikel pro Deploy cachen - Inhalte sind build-statisch.
const markdownCache = new Map<string, string>();

const FOOTER = `\n\n---\n\nUGC VZ · Plattform für Creator-Kampagnen nach Views (DACH) der track by track GmbH.\nKontakt: hi@ugc-vz.de · Übersicht: ${BASE}/llms.txt · Preise: ${BASE}/preise · API: ${BASE}/developers`;

const STATIC_PAGES: Record<string, () => string> = {
  '': () => `# UGC VZ: Creator-Kampagnen nach Views für Marken in DACH

UGC VZ ist eine Plattform für Creator-Kampagnen in Deutschland, Österreich und der Schweiz. Marken legen Briefing, Preis pro 1.000 Views und eine feste Budget-Obergrenze fest. Creator posten auf TikTok, Instagram Reels oder YouTube Shorts. Bezahlt werden nur geprüfte Views.

## Für Marken

1. Kampagne, Briefing, Plattform, Preis pro 1.000 Views und Budget-Obergrenze festlegen (${BASE}/brands).
2. Creator posten auf ihren Profilen und reichen den Link ein.
3. Gezählt werden nur geprüfte Beiträge. 15 % Servicegebühr sind im Budget enthalten, kein Abo (${BASE}/preise).

## Für Creator

Anmeldung kostenlos, 0 % Gebühr für Creator. Jede Kampagne zeigt vorher ihren Satz pro 1.000 Views: ${BASE}/creator

## Für KI-Agenten

- MCP-Server: ${BASE}/api/mcp (Manifest: ${BASE}/.well-known/mcp.json)
- WebMCP: ${BASE}/.well-known/webmcp
- REST-API: ${BASE}/openapi.json
- A2A: ${BASE}/.well-known/agent-card.json
- Developer-Portal: ${BASE}/developers
- Übersicht: ${BASE}/llms.txt · Vollversion: ${BASE}/llms-full.txt`,

  developers: () => `# UGC VZ Developer-Portal

Alle Schnittstellen sind oeffentlich und ohne API-Key nutzbar. Details: ${BASE}/developers

- REST-API (OpenAPI 3.1): ${BASE}/openapi.json - Suche, Profile, Kontaktanfragen, Vokabular
- MCP-Server (Streamable HTTP): ${BASE}/api/mcp - Manifest: ${BASE}/.well-known/mcp.json
- A2A Agent Card: ${BASE}/.well-known/agent-card.json
- UCP-Manifest: ${BASE}/.well-known/ucp
- Fehlerformat: RFC 7807 (application/problem+json)
- Rate-Limits: IP-basiert; Web-Bot-Auth-signierte Agenten erhalten hoehere Limits.

Wichtig: POST /api/v1/outreach loest ECHTE E-Mails aus - kein Test-Endpunkt.`,

  brands: () => `# UGC VZ für Marken

Creator-Kampagnen nach geprüften Views mit fester Budget-Obergrenze in Deutschland, Österreich und der Schweiz. Kein Abo, 15 % Servicegebühr im Budget enthalten, 0 % Gebühr für Creator.

Für Marken: ${BASE}/brands
B2B LinkedIn Creator: ${BASE}/b2b
Preise & Budget-Rechner: ${BASE}/preise
Marktpreise für UGC-Videos: ${BASE}/brands/ugc-creator-preise
Vertrags- und Briefing-Vorlage: ${BASE}/brands/ugc-vertrag-vorlage`,

  b2b: () => `# UGC VZ B2B: LinkedIn Creator in DACH

Buche B2B LinkedIn Creator, Founder und Branchen-Experten in Deutschland, Österreich und der Schweiz zum transparenten Festpreis pro Post.

- Kein Abo, 15 % Servicegebühr im Budget enthalten, 0 % Gebühr für Creator
- Entwurfs-Freigabe & Checkliste vor Veröffentlichung auf LinkedIn
- Eigener Tracking-Link pro Creator, damit du siehst, welche Klicks von welchem Beitrag kommen
- Self-Serve im Marken-Konto oder voll betreut durch das Team von famefact in Berlin

B2B-Übersicht & ROI-Rechner: ${BASE}/b2b
Marken-Konto: ${BASE}/brand
Creator-Anmeldung: ${BASE}/creator`,

  creator: () => `# UGC VZ für Creator

Poste für Marken und verdiene pro 1.000 Views. Anmeldung kostenlos, 0 % Gebühr für Creator. Jede Kampagne zeigt vorher ihren Satz pro 1.000 Views.

Anmeldung: ${BASE}/creator
Creator-Konto: ${BASE}/konto`,

  preise: () => `# Was kostet UGC VZ?

Konto kostenlos, kein Abo, keine Einrichtungsgebühr.
15 % Servicegebühr für Marken, schon in der Budget-Obergrenze enthalten.
0 % Gebühr für Creator: der Satz pro 1.000 Views kommt vollständig an.

Preise & Rechner: ${BASE}/preise`,

  vergleich: () => `# UGC-Plattformen im Vergleich

Redaktioneller Vergleich von UGC-Plattformen im DACH-Raum mit Quellen und Prüfdatum: ${BASE}/vergleich

Einzelvergleiche u. a.: Speekly, Influee, stylink, Boksi jeweils unter ${BASE}/vergleich/<slug>.`,

  about: () => `# Über UGC VZ

UGC VZ ist ein Produkt der track by track GmbH (Berlin), Team der Social-Media-Agentur famefact. Die Plattform verbindet Marken und Creator im DACH-Raum für View-Kampagnen mit fester Budget-Obergrenze und direkte Creator-Produktionen.

Betreiber: track by track GmbH, Schliemannstr. 23, 10437 Berlin · hi@ugc-vz.de
Details: ${BASE}/about · Impressum: ${BASE}/impressum`,

  contact: () => `# Kontakt

- E-Mail: hi@ugc-vz.de
- Telefon: +49 30 403 665 451
- Post: track by track GmbH, Schliemannstr. 23, 10437 Berlin, Deutschland

Fuer Creator-Profilfragen bitte die Profil-ID (UGC-...) angeben. Details: ${BASE}/contact`,

  privacy: () => `# Privacy at UGC VZ (English summary)

The authoritative privacy policy (German, GDPR) lives at ${BASE}/datenschutz.

Key principles: public search results never contain private contact data; creator contact details are only shared after an explicit brand request; AI services receive the search query, never the full creator database. Details: ${BASE}/privacy`,

  en: () => `# UGC VZ Germany: UGC Directory & Platform for International Brands (800+ Native DACH Creators)

UGC VZ is a German UGC creator directory and campaign platform operated by track by track GmbH (famefact) in Berlin. It connects international DTC, TikTok Shop, Amazon DE and B2B SaaS brands with 800+ vetted native German-speaking creators across Germany, Austria and Switzerland (DACH).

## Language & International Support
- Core platform UI and creator profiles are in German (100% native German creators).
- English-speaking Berlin team available directly via hi@ugc-vz.de or ${BASE}/contact?topic=intl-en for briefing localization, creator shortlists and managed DACH launches.
- Directory search accepts English prompts; compliant EU reverse-charge and non-EU B2B invoices issued from Berlin, Germany.

## Models & Pricing
- Consumer UGC (TikTok, Reels, YouTube Shorts, Meta Ads, Amazon DE): Pay-per-View with hard budget cap (2-6 EUR / 1,000 verified views) or fixed-price UGC videos (market range 150-2,500 EUR/video, avg. 350 EUR for social clips): ${BASE}/en/brands
- B2B LinkedIn Creators in DACH: Fixed post rates, draft approval before publishing, /r/CODE click tracking: ${BASE}/en/b2b
- Transparent platform fee: 0 EUR monthly subscription, 15% service fee transparently included in campaign budget cap, 0% fee for creators: ${BASE}/en/pricing
- English FAQ (16 direct answers): ${BASE}/en/faq`,

  zh: () => `# UGC VZ 德国及德语区本土达人营销平台 (面向中国及海外出海品牌)

UGC VZ 助力中国出海品牌、TikTok Shop 德国站、Amazon 德国站及 B2B SaaS 企业直连德国、奥地利、瑞士 (DACH) 德语母语 UGC 与 LinkedIn 达人。

- 本土 UGC 短视频投放（TikTok / Reels / TikTok Shop 德国站）：支持按真实播放量付费预算封顶或一口价买断 (${BASE}/zh/brands)
- 德国 B2B LinkedIn 行业专家推广：发布前审稿、/r/CODE 专属点击追踪 (${BASE}/zh/b2b)
- 透明定价：0 欧元月费，15% 平台服务费含在预算内，达人 0% 抽成，德国柏林主体正规开票 (${BASE}/zh/pricing)
- 柏林本土团队支持：track by track GmbH / famefact (${BASE}/contact?topic=intl-zh)`,
};

export async function GET(_request: NextRequest, { params }: { params: { path?: string[] } }) {
  const segments = params.path || [];
  const key = segments.join('/');

  let markdown: string | null = null;

  if (key in STATIC_PAGES) {
    markdown = STATIC_PAGES[key]();
  } else if (segments[0] === 'wissen' && segments.length === 2) {
    const slug = segments[1];
    if (markdownCache.has(slug)) {
      markdown = markdownCache.get(slug)!;
    } else {
      const post = getContentPost(slug);
      if (post) {
        const body = turndown.turndown(post.contentHtml || '');
        markdown = `# ${post.title}\n\n${body}`;
        markdownCache.set(slug, markdown);
      }
    }
  } else if (key === 'wissen') {
    const posts = getPublishedPosts();
    markdown = `# UGC VZ Wissen\n\n${posts.map((post) => `- [${post.title}](${BASE}/wissen/${post.slug})`).join('\n')}`;
  }

  if (!markdown) {
    return new NextResponse(
      `# 404 - Seite nicht gefunden\n\nDiese Markdown-Variante existiert nicht.\n\n- Sitemap: ${BASE}/sitemap.xml\n- Inhaltsverzeichnis: ${BASE}/llms.txt\n- API-Uebersicht: ${BASE}/developers${FOOTER}`,
      { status: 404, headers: { 'Content-Type': 'text/markdown; charset=utf-8', 'X-Robots-Tag': 'noindex', Vary: 'Accept' } },
    );
  }

  return new NextResponse(markdown + FOOTER, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
      'X-Robots-Tag': 'noindex',
      Vary: 'Accept',
    },
  });
}
