// MCP-Discovery-Manifest unter /.well-known/mcp.json. Beschreibt den
// Streamable-HTTP-Server unter /api/mcp (Registrierung/Tools in
// app/api/mcp/route.ts bzw. app/lib/agent-tools.ts). Tool-Liste wird aus
// MCP_TOOLS abgeleitet - kann nicht vom Server abweichen.
import { NextResponse } from 'next/server';
import { MCP_TOOLS } from '@/app/lib/agent-tools';
import { MCP_DOC_RESOURCES } from '@/app/lib/agent-docs';
import { AGENT_LAYER_VERSION } from '@/app/lib/agent-version';

export const dynamic = 'force-static';

const BASE = 'https://ugc-vz.de';

const manifest = {
  name: 'ugc-vz',
  displayName: 'UGC VZ Creator-Plattform',
  description: [
    'Plattform für Creator-Kampagnen im DACH-Raum (DE, AT, CH) mit Portfolio- und Social-Nachweisen.',
    'Kein Abo, 0 % für Creator. Reine Festpreis-Videos ohne Affiliate: 0 € Plattformgebühr (Direktvermittlung); Pay-per-View, Hybrid, Retainer, Affiliate & Barter: 149 € netto bis 1.000 €, darüber 15 % im Budget enthalten.',
    'Inkl. Live-Budgetrechner (estimate_campaign_cost) und eingebetteter Markdown-Doku (get_platform_docs & ugc-vz://docs/*).',
  ].join(' '),
  version: AGENT_LAYER_VERSION,
  endpoint: `${BASE}/api/mcp`,
  transport: 'streamable-http',
  protocolVersion: '2026-07-28',
  authentication: { type: 'none', note: 'Web-Bot-Auth-signierte Agenten erhalten hoehere Rate-Limits.' },
  tools: MCP_TOOLS.map((tool) => ({
    name: tool.name,
    description: tool.description,
    schema: `${BASE}/api/agent-schemas/${tool.name}.json`,
  })),
  resources: MCP_DOC_RESOURCES.map((doc) => ({
    uri: doc.uri,
    name: doc.name,
    title: doc.title,
    description: doc.description,
    mimeType: doc.mimeType,
  })),
  documentation: `${BASE}/developers`,
  // Ohne API-Key und ohne Registrierung greift "Zustimmung durch Nutzung" nur,
  // wenn die Bedingungen ueberhaupt auffindbar sind -- deshalb hier und in
  // SERVER_INSTRUCTIONS, nicht nur auf der Website. Feldname wie in
  // app/openapi.json/route.ts (OpenAPI info.termsOfService).
  termsOfService: `${BASE}/agb`,
  openapi: `${BASE}/openapi.json`,
  related: {
    a2a: `${BASE}/.well-known/agent-card.json`,
    ucp: `${BASE}/.well-known/ucp`,
    llms: `${BASE}/llms.txt`,
  },
  contact: 'hi@ugc-vz.de',
};

export function GET() {
  return NextResponse.json(manifest, {
    headers: {
      'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
      'Access-Control-Allow-Origin': '*',
    },
  });
}
