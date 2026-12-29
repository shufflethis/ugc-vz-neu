// Zentrale Quelle fuer Maschinen- und MCP-Dokumentation (Resources unter
// ugc-vz://docs/*, MCP-Tool get_platform_docs, REST /api/v1/docs und /auth.md).
// Bewusst env-frei und ohne DB-Seiteneffekte, damit validate-agent-layer.ts
// diese Datei direkt laden kann.
import { AGENT_LAYER_VERSION } from '@/app/lib/agent-version';
import { CREATOR_COUNT_LABEL } from '@/app/lib/creator-count';
import { CREATOR_LIST_WIDGET_URI } from '@/app/lib/mcp-widget';
import {
  CAMPAIGN_FLAT_FEE_EUR,
  STANDARD_BRAND_FEE_RATE,
  getActivePromo,
} from '@/app/lib/platform-pricing';
import { MANAGED_PRICE, VIDEO_PRICE_EUR } from '@/app/lib/production-offer';

export type AgentDocTopic = 'all' | 'pricing' | 'overview' | 'auth' | 'api';

const BASE_URL = 'https://ugc-vz.de';

export const MCP_DOC_RESOURCES = [
  {
    name: 'docs-pricing',
    uri: 'ugc-vz://docs/pricing',
    topic: 'pricing' as const,
    title: 'UGC VZ Pricing & Fee Model',
    description: 'Aktuelles zweistufiges Preismodell (0 € Fixpreis-Direktvermittlung, 149 € / 15 % Views & Affiliate, Creator 0 %, USt., famefact).',
    mimeType: 'text/markdown',
  },
  {
    name: 'docs-overview',
    uri: 'ugc-vz://docs/overview',
    topic: 'overview' as const,
    title: 'UGC VZ Platform Overview',
    description: 'Produktmodelle, DACH-Fokus, Datenschutzregeln und empfohlener Agent-Workflow.',
    mimeType: 'text/markdown',
  },
  {
    name: 'docs-api',
    uri: 'ugc-vz://docs/api',
    topic: 'api' as const,
    title: 'UGC VZ Developer & Agent API Docs',
    description: 'MCP-Tools, MCP-Resources, REST /api/v1, OpenAPI 3.1, WebMCP, A2A, UCP, Rate-Limits und Fehlerformat.',
    mimeType: 'text/markdown',
  },
  {
    name: 'docs-auth',
    uri: 'ugc-vz://docs/auth',
    topic: 'auth' as const,
    title: 'UGC VZ Authentication & Machine Access',
    description: 'Oeffentlicher Lesezugriff, Web Bot Auth (RFC 9421 Ed25519), OTP-Sessions und Shop-Webhooks.',
    mimeType: 'text/markdown',
  },
] as const;

export const AUTH_MARKDOWN = `# Authentication & Machine Access — UGC VZ (ugc-vz.de)

This document explains how AI agents, MCP clients, integrations, and human users authenticate against **UGC VZ** (\`${BASE_URL}\`).

- Protected Resource Metadata (RFC 9728): \`${BASE_URL}/.well-known/oauth-protected-resource\`
- MCP Manifest: \`${BASE_URL}/.well-known/mcp.json\`
- WebMCP Manifest: \`${BASE_URL}/.well-known/webmcp\`
- OpenAPI 3.1 Spec: \`${BASE_URL}/openapi.json\`

## 1. Public Read-Only Access (No Authentication Required)

The following discovery capabilities are publicly accessible without tokens or OAuth credentials:

- **MCP Tools:** \`search_creators\`, \`get_creator\`, \`get_vocab\`, \`get_outreach_status\`, \`estimate_campaign_cost\`, \`get_platform_docs\` via \`POST ${BASE_URL}/api/mcp\`
- **MCP Resources:** \`ugc-vz://docs/pricing\`, \`ugc-vz://docs/overview\`, \`ugc-vz://docs/api\`, \`ugc-vz://docs/auth\`
- **REST API:** \`POST /api/v1/creators/search\`, \`GET /api/v1/creators/{publicId}\`, \`GET /api/v1/vocab\`, \`POST /api/v1/estimate\`, \`GET /api/v1/docs\`
- **WebMCP Browser Tools:** Registered on public pages via \`navigator.modelContext\` / \`document.modelContext\` (read-only & human-in-the-loop selection; no automated email sending)
- **Rate Limit (unsigned):** 30 weighted requests / minute per IP (\`search\` = cost 3, \`read\` = cost 1).

## 2. Verified AI Agent Identity (Web Bot Auth — RFC 9421)

Machine clients calling \`POST /api/mcp\` or \`POST /a2a\` can cryptographically authenticate using **Web Bot Auth** (RFC 9421 HTTP Message Signatures with \`alg="ed25519"\` and \`tag="web-bot-auth"\`):

- Required headers:
  - \`Signature-Agent\`: HTTPS origin or JWKS URI hosting the agent's Ed25519 public key (RFC 7638 / RFC 8037 JWK thumbprint)
  - \`Signature-Input\`: \`sig1=("@authority" ...);created=...;expires=...;keyid="...";alg="ed25519";tag="web-bot-auth"\`
  - \`Signature\`: \`sig1=:<base64-ed25519-signature>:\`
- Verified agents receive **120 weighted requests / minute** keyed by \`Signature-Agent\`.

## 3. Brand & Creator Workspace Sessions (Human-in-the-Loop)

Write operations inside the UGC VZ SaaS Portal (creating campaigns, reserving Stripe budgets, approving clips, sending portal messages, requesting payouts) require an authenticated human session:

- **Brands:** Passwordless 6-digit email OTP or Magic Link at \`${BASE_URL}/brand\` (sets \`HttpOnly; Secure; SameSite=Lax\` session cookie).
- **Creators:** Passwordless 6-digit email OTP or Magic Link at \`${BASE_URL}/konto\`.
- Browser WebMCP tools deliberately omit \`request_outreach\` and budget release actions to guarantee human confirmation before spending funds or triggering emails.

## 4. Shop Affiliate Webhook Authentication

E-commerce systems (Shopify, Shopware, WooCommerce, Custom) reporting confirmed affiliate sales to \`POST ${BASE_URL}/api/webhooks/affiliate/{campaignPublicId}\` authenticate via:

- Header: \`X-UGCVZ-Affiliate-Secret: <campaign-specific-secret>\` (generated per campaign inside the Brand Workspace, verified with constant-time comparison).

## 5. Error Format & Rate Limits

- \`400 Bad Request\`: JSON \`{ "success": false, "error": "<human-readable message>" }\` or RFC 7807 \`application/problem+json\` on \`/api/v1/*\`.
- \`401 Unauthorized\`: Missing/invalid session cookie, CSRF origin, or webhook secret.
- \`403 Forbidden\`: Action restricted (e.g. Stripe blocked for High-Risk / Restricted Businesses).
- \`429 Too Many Requests\`: Includes \`Retry-After\` header in seconds.

Contact: \`hi@ugc-vz.de\` · Operator: track by track GmbH, Berlin.
`;

export function buildPricingDocMarkdown(now: Date = new Date()): string {
  const promo = getActivePromo(now);
  const standardPct = Math.round(STANDARD_BRAND_FEE_RATE * 100);
  const promoLine = promo.active
    ? `- **Aktive Aktion (${promo.name}):** ${Math.round(promo.rate * 100)} % statt regulär ${standardPct} % bis ${promo.endsAtIso}.`
    : `- **Aktive Aktion:** Keine (es gelten die regulären Konditionen).`;

  return `# UGC VZ Preismodell (Stand ${now.toISOString().slice(0, 10)})

Kein Monatsabo, keine Einrichtungsgebühr. Für Marken gilt ein klares zweistufiges Self-Service-Modell:

## 1. Reine Festpreis-Videos ohne Affiliate-Tracking
- **Plattformgebühr / Netzwerk-Fee:** **0 €** (**0 %**) — Direktvermittlung zwischen Marke und Creator.
- **Vorab-Reservierung:** Nicht erforderlich (sofort aktiv nach E-Mail-Verifizierung im Marken-Konto).
- **Abrechnung:** Direkt zwischen Marke und Creator (freiwillige Wallet-Reservierung optional weiter mit 0 % Gebühr möglich).
- **Ausnahme:** Sobald Affiliate-Tracking aktiviert wird (oder eine High-Risk-Branche vorliegt), gilt Modell 2.

## 2. Pay-per-View (TKP), Hybrid, Retainer, Affiliate & Barter (inkl. Festpreis + Affiliate)
- **Netzwerk-Fee:** **${CAMPAIGN_FLAT_FEE_EUR} € netto Flat-Fee** je Kampagne bis **1.000 €** Kampagnenvolumen.
- **Ab 1.000 € Kampagnenvolumen:** **${standardPct} %** Servicegebühr (im Kampagnenbudget enthalten, nicht oben drauf).
- **Vorab-Reservierung:** Pflicht vor Aktivierung (mind. ${CAMPAIGN_FLAT_FEE_EUR} € netto im Marken-Wallet).
- **Erstattung:** Die ${CAMPAIGN_FLAT_FEE_EUR} € Netzwerk-Fee ist nach Aktivierung nicht erstattbar; **100 %** des nicht genutzten Creator-Budgets werden bei Kampagnenabschluss ins Marken-Wallet zurückgebucht.
${promoLine}

## 3. Creator
- **Plattformgebühr:** **0 %** (100 % der Netto-Vergütung kommen beim Creator an).
- **Standard-SEPA-Auszahlung:** 0 % Gebühr (ab 25 € Guthaben, mit Steuerprofil & KYC/DAC7).
- **Optionale Sofortauszahlung (Instant Payout DE/AT):** 1 % Stripe-Gebühr (mind. 0,40 €).

## 4. Betreute Produktion (famefact)
- **Preis:** **${MANAGED_PRICE}** (3 Videos ab ${(VIDEO_PRICE_EUR * 3).toLocaleString('de-DE')} € netto, 5 Videos ab ${(VIDEO_PRICE_EUR * 5).toLocaleString('de-DE')} € netto, ab 10 individuell).
- **Leistung:** Casting, Briefing, Konzept, Dreh, Schnitt, Qualitätskontrolle, 1 Korrekturrunde, 90 Tage Paid-Ads-Nutzungsrechte.
- **Plattformgebühr:** Keine zusätzliche Self-Service-Fee.
- **Anfrage:** ${BASE_URL}/preise#videopakete

## 5. Zahlungsarten & Umsatzsteuer (Marken-Wallet)
- **SEPA-Lastschrift & Banküberweisung (virtuelle DE-IBAN):** 0 % Aufschlag.
- **Kreditkarte / Apple Pay / Google Pay:** +3 % Zahlungsanbietergebühr netto.
- **USt. Deutschland (DE):** 19 % USt.
- **USt. EU (außerhalb DE):** 0 % Reverse Charge mit gültiger EU-USt-IdNr. (ohne gültige EU-USt-IdNr.: 19 % deutsche USt.).
- **USt. Drittland (z. B. CH, UK, US):** 0 % (nicht steuerbare Drittlandsleistung).

Live-Kalkulation für Agenten: Tool \`estimate_campaign_cost\` oder \`POST ${BASE_URL}/api/v1/estimate\`.
Webseite: ${BASE_URL}/preise · Kostenrechner: ${BASE_URL}/brands/ugc-kosten-rechner · AGB: ${BASE_URL}/agb
`;
}

export function buildOverviewDocMarkdown(): string {
  return `# UGC VZ Plattform-Überblick

UGC VZ (${BASE_URL}) ist die DACH-Plattform (Deutschland, Österreich, Schweiz) für echte UGC-Creator mit Portfolio- und Social-Nachweisen — kein KI-Avatar-Content. Betreiber: track by track GmbH (Team der Social-Media-Agentur famefact), Schliemannstr. 23, 10437 Berlin.

- **Aktive Creator-Profile:** ${CREATOR_COUNT_LABEL}
- **Schwerpunkte:**
  - **UGC-Kampagnen & Produktvideos** (TikTok, Instagram Reels, YouTube Shorts, reine Ad-Dateien)
  - **B2B LinkedIn Creator** (${BASE_URL}/b2b)
  - **TikTok Shop Live-Moderatoren** (${BASE_URL}/tiktok-shop-moderatoren)
- **Kampagnenmodelle:** Festpreis-Videos (ohne Affiliate: 0 € Gebühr), Pay-per-View / TKP, Hybrid, Monats-Retainer, Affiliate / Kickback (mit \`/r/CODE\`-Tracking & Shop-Webhook) sowie Produkt-Seeding / Barter.
- **Datenschutz:** Öffentliche Suchergebnisse, Profile und API-Antworten enthalten **niemals** private E-Mail-Adressen, Telefonnummern oder Klarnamen. Kontaktdaten werden erst nach bewusster \`request_outreach\`-Anfrage per E-Mail an die Marke übermittelt.

## Empfohlener Agent-Workflow
1. \`get_vocab\` — gültige Kategorien, Städte und Verifikationsstufen prüfen.
2. \`search_creators\` — passende Creator per Freitext + optionalen Filtern suchen.
3. \`get_creator\` — öffentliches Profil, Honorarrahmen und Portfolio-Links prüfen.
4. \`estimate_campaign_cost\` — exaktes Budget inkl. aktueller Gebührenlogik, USt. und Zahlungsart berechnen.
5. \`request_outreach\` — **nur** bei echter Marken-Anfrage auslösen (versendet echte E-Mails).
6. \`get_outreach_status\` — Zustellstatus per \`request_id\` abrufen.
`;
}

export function buildApiDocMarkdown(): string {
  return `# UGC VZ Developer & Agent API Dokumentation (v${AGENT_LAYER_VERSION})

Alle öffentlichen Lese-Endpunkte funktionieren **ohne API-Key**.

## 1. MCP-Server (Streamable HTTP)
- **Endpoint:** \`POST ${BASE_URL}/api/mcp\`
- **Manifest:** \`${BASE_URL}/.well-known/mcp.json\`
- **Schemas:** \`${BASE_URL}/api/agent-schemas/<tool>.json\`
- **Tools (7):**
  - \`search_creators\` (read-only, Kosten 3) — Creator-Suche im DACH-Verzeichnis
  - \`get_creator\` (read-only, Kosten 1) — öffentliches Creator-Profil
  - \`get_vocab\` (read-only, Kosten 1) — Taxonomie, Städte, Verifikationsstufen & Preishinweis
  - \`estimate_campaign_cost\` (read-only, Kosten 1) — Live-Budget- & Gebührenrechner
  - \`get_platform_docs\` (read-only, Kosten 1) — diese Dokumentation direkt im MCP
  - \`request_outreach\` (schreibend, sendet echte E-Mails!) — bewusste Brand-Anfrage
  - \`get_outreach_status\` (read-only, Kosten 1) — Status einer Outreach-Anfrage
- **Resources (5):**
  - \`${CREATOR_LIST_WIDGET_URI}\` — interaktive MCP-Apps-Auswahlliste
  - \`ugc-vz://docs/pricing\` — Preismodell (Markdown)
  - \`ugc-vz://docs/overview\` — Plattform-Überblick (Markdown)
  - \`ugc-vz://docs/api\` — API-/MCP-Doku (Markdown)
  - \`ugc-vz://docs/auth\` — Authentifizierung & Web Bot Auth (Markdown)

## 2. REST-API (OpenAPI 3.1)
- **Spezifikation:** \`${BASE_URL}/openapi.json\`
- \`POST /api/v1/creators/search\`
- \`GET /api/v1/creators/{publicId}\`
- \`POST /api/v1/estimate\`
- \`GET /api/v1/docs?topic=all|pricing|overview|api|auth\` (JSON oder \`Accept: text/markdown\`)
- \`GET /api/v1/vocab\`
- \`POST /api/v1/outreach\` (sendet echte E-Mails)
- \`GET /api/v1/outreach/{requestId}\`

## 3. Weitere Protokolle & Discovery
- **WebMCP (Browser):** \`${BASE_URL}/.well-known/webmcp\` (7 Site-Tools, Human-in-the-loop)
- **A2A v1.0:** \`${BASE_URL}/.well-known/agent-card.json\` (Endpoint: \`${BASE_URL}/a2a\`)
- **UCP:** \`${BASE_URL}/.well-known/ucp\`
- **LLMs:** \`${BASE_URL}/llms.txt\` und \`${BASE_URL}/llms-full.txt\`
- **Developer-Portal:** ${BASE_URL}/developers

## 4. Rate-Limits, Fehlerformat & Bedingungen
- **Unsigned:** 30 gewichtete Requests/Minute pro IP (\`search\` = 3, \`read\` = 1).
- **Web Bot Auth (RFC 9421 Ed25519):** 120 gewichtete Requests/Minute pro \`Signature-Agent\`.
- **Fehlerformat (REST v1):** RFC 7807 \`application/problem+json\` (\`type\`, \`title\`, \`status\`, \`detail\`, \`code\`, \`resolution\`).
- **Nutzungsbedingungen:** ${BASE_URL}/agb (Ziffer 10 regelt den maschinellen Zugriff).
`;
}

export function getPlatformDocs(topic: AgentDocTopic = 'all', now: Date = new Date()) {
  const safeTopic: AgentDocTopic = ['all', 'pricing', 'overview', 'auth', 'api'].includes(topic)
    ? topic
    : 'all';

  const pricing = buildPricingDocMarkdown(now);
  const overview = buildOverviewDocMarkdown();
  const api = buildApiDocMarkdown();
  const auth = AUTH_MARKDOWN;

  const markdown =
    safeTopic === 'pricing'
      ? pricing
      : safeTopic === 'overview'
        ? overview
        : safeTopic === 'api'
          ? api
          : safeTopic === 'auth'
            ? auth
            : [overview, pricing, api, auth].join('\n\n---\n\n');

  return {
    topic: safeTopic,
    version: AGENT_LAYER_VERSION,
    updatedAtIso: now.toISOString(),
    availableTopics: ['all', 'pricing', 'overview', 'api', 'auth'] as const,
    resources: MCP_DOC_RESOURCES.map(({ uri, title, topic: t, mimeType }) => ({
      uri,
      title,
      topic: t,
      mimeType,
    })),
    urls: {
      developers: `${BASE_URL}/developers`,
      pricing: `${BASE_URL}/preise`,
      openapi: `${BASE_URL}/openapi.json`,
      authMd: `${BASE_URL}/auth.md`,
      llmsTxt: `${BASE_URL}/llms.txt`,
      llmsFullTxt: `${BASE_URL}/llms-full.txt`,
      agb: `${BASE_URL}/agb`,
    },
    markdown,
  };
}
