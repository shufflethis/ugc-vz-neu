import { NextResponse } from 'next/server';
import { CREATOR_COUNT_LABEL } from '@/app/lib/creator-count';
import { MANAGED_PRICE } from '@/app/lib/production-offer';

export const revalidate = 3600;

export async function GET() {
  const baseUrl = 'https://ugc-vz.de';
  const activeCreators = CREATOR_COUNT_LABEL;
  const standDate = new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Europe/Berlin',
  }).format(new Date());

  const content = `# UGC VZ

> UGC VZ ist eine Plattform für Creator-Kampagnen im DACH-Raum (Deutschland, Österreich, Schweiz). Marken starten Kampagnen nach geprüften Views (Preis pro 1.000 Views), Einzelvideos zum Festpreis, Monats-Retainer oder Affiliate-Kickbacks mit fester Budget-Obergrenze. Creator zahlen 0 % Plattformgebühr. Betreiber: track by track GmbH (Team famefact), Berlin.

Aktive Creator-Profile: ${activeCreators} (Stand ${standDate}). Öffentliche Suchergebnisse enthalten niemals private Kontaktdaten.

## Für Marken & Creator

- [Für Marken & Creator-Suche](${baseUrl}/brands): KI-Suche in 20 Kategorien, feste Budget-Obergrenze, kein Abo. Reine Festpreis-Videos ohne Affiliate: 0 € Plattformgebühr (Direktvermittlung); Pay-per-View, Hybrid, Retainer, Affiliate & Barter: 149 € netto bis 1.000 €, darüber 15 % im Budget enthalten.
- [B2B LinkedIn Creator in DACH](${baseUrl}/b2b): Deutsche B2B-Entscheider über Founder, Fachstimmen und Branchen-Experten auf LinkedIn erreichen (Festpreis pro Post, Entwurfs-Freigabe, /r/CODE Klick-Tracking).
- [Marken-Konto & Kampagnenstart](${baseUrl}/brand): Passwortloser Zugang per 6-stelligem Code für View-Kampagnen, Einzelvideos, Retainer und Affiliate-Kampagnen.
- [Für Creator](${baseUrl}/creator): Kostenlose Anmeldung, 0 % Plattformgebühr, 100 % Auszahlung des Satzes über Stripe Connect.
- [Preise & Gebührenmodell](${baseUrl}/preise): Self-Service für Marken (Festpreis-Videos ohne Affiliate: 0 € Plattformgebühr; Views, Retainer, Affiliate & Barter: 149 € netto bis 1.000 €, darüber 15 % Servicegebühr; SEPA 0 %, Karte +3 %) und Creator (0 %). Alternativ betreute Videoproduktion mit famefact ${MANAGED_PRICE}.
- [UGC Kostenrechner & Marktpreise](${baseUrl}/brands/ugc-kosten-rechner): Interaktiver Budgetrechner für UGC-Videos (150–2.500 €), Zusatz-Hooks, Rohmaterial und Paid-Ads-Nutzungsrechte auf Basis echter Creator-Daten.
- [UGC-Plattformen im Vergleich](${baseUrl}/vergleich): Sachlicher, quellengeprüfter Vergleich von UGC VZ mit Speekly, Influee, stylink UGC, Boksi und weiteren Anbietern.
- [Häufige Fragen (FAQ)](${baseUrl}/faq): Antworten zu View-Prüfung, Abrechnung, Rechten und Auszahlungen.
- [Alle Seiten & Branchen im Überblick](${baseUrl}/alle-seiten): Vollständiges Seiten- und Branchenverzeichnis von UGC VZ.
- [International / English: UGC Directory & Platform Germany](${baseUrl}/en): For global brands hiring ${activeCreators} vetted native German UGC & B2B LinkedIn creators (German platform UI, English-speaking Berlin team, 0 EUR subscription, pure fixed-price videos 0 EUR fee, views/affiliate 149 EUR up to 1,000 EUR then 15% included fee).
- [Hire German UGC Creators (English)](${baseUrl}/en/brands): Campaign models, 2026 German UGC video market rates (150-2,500 EUR), usage rights and direct English Berlin support.
- [Frequently Asked Questions (English FAQ)](${baseUrl}/en/faq): 16 concise answers for international brands and DACH creators on pay-per-view campaigns, 15% included fee, 0% creator fee, B2B invoicing and GDPR.
- [Wissen & Ratgeber](${baseUrl}/wissen): DACH-Guides zu UGC-Preisen, Verträgen, Briefings und Plattform-Vergleichen.

## Schnittstellen für KI-Agenten

- [Authentifizierung & Zugangsregeln (auth.md)](${baseUrl}/auth.md): Dokumentation für anonymen Lesezugriff, Web Bot Auth (RFC 9421 Ed25519), OTP-Sessions und Shop-Webhooks.
- [OAuth Protected Resource Metadata (RFC 9728)](${baseUrl}/.well-known/oauth-protected-resource): Maschinenlesbare Auth- & Scope-Metadaten für Agenten.
- [MCP Server Manifest](${baseUrl}/.well-known/mcp.json): Model Context Protocol Discovery für \`POST ${baseUrl}/api/mcp\`.
- [WebMCP Browser Tools](${baseUrl}/.well-known/webmcp): Client-seitige Browser-Tools via \`navigator.modelContext\` plus deklarative Formulare (Human-in-the-loop).
- [OpenAPI 3.1 Spezifikation](${baseUrl}/openapi.json): Vollständige REST-API-Beschreibung für \`/api/v1/*\`.
- [A2A Agent Card](${baseUrl}/.well-known/agent-card.json): Agent-to-Agent-Protokollkarte für \`POST ${baseUrl}/a2a\`.
- [Vollversion für LLMs (llms-full.txt)](${baseUrl}/llms-full.txt): Ausführliche Dokumentation aller Fakten, Endpunkte und Preisregeln.

## Optional

- [Entwickler-Dokumentation](${baseUrl}/developers): Technische Übersicht zu MCP, WebMCP, REST, A2A und Web Bot Auth.
- [Brand Kit & Presse](${baseUrl}/brandkit): Offizielle Logos, Farben, Produktfakten und Pressekontakt.
- [Über UGC VZ](${baseUrl}/about): Team, Standort Berlin und Betreiberinformationen.
- [Impressum](${baseUrl}/impressum): Rechtliche Anbieterkennzeichnung der track by track GmbH.
- [Datenschutz](${baseUrl}/privacy): DSGVO-Informationen zur Datenverarbeitung.
`;

  return new NextResponse(content, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}
