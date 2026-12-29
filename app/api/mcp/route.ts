// MCP-Server (Streamable HTTP, stateless) auf Basis des Agent-Gateways aus
// app/lib/agent-gateway.ts. Werkzeug-Registry (Namen, Beschreibungen,
// zod-Schemas, Handler-Bindungen) liegt in app/lib/agent-tools.ts -- diese
// Route registriert daraus nur noch, siehe dortige Kommentare zur
// Begruendung (keine Modul-Ebenen-Seiteneffekte, Wiederverwendung durch den
// Schema-Endpunkt aus Task 5 und scripts/validate-agent-layer.ts).
//
// mcp-handler-Version: 2.1.1 (gepinnt), aufbauend auf
// @modelcontextprotocol/server@2 -- spricht die MCP-Spezifikation
// 2026-07-28 nativ (mit Fallback auf die 2025er Streamable-HTTP-Aera fuer
// aeltere Clients). Das urspruenglich im Task-Briefing skizzierte
// Route-Skeleton ging von mcp-handler 1.x aus (3-Parameter-Signatur,
// variadic server.tool(...), drittes config-Objekt mit basePath/maxDuration)
// -- diese API existiert in 2.1.1 nicht mehr. Siehe
// .superpowers/sdd/2026-08-15-agent-layer/task-3-report.md fuer den vollen
// Befund und die Controller-Entscheidung fuer 2.x.
import { createMcpHandler } from 'mcp-handler';
import { MCP_TOOLS } from '@/app/lib/agent-tools';
import { MCP_DOC_RESOURCES, getPlatformDocs } from '@/app/lib/agent-docs';
import { CREATOR_LIST_WIDGET_DESCRIPTION, CREATOR_LIST_WIDGET_HTML, CREATOR_LIST_WIDGET_URI } from '@/app/lib/mcp-widget';
import { verifyWebBotAuth, checkRateLimit, peekRateLimit, getRateLimitKey } from '@/app/lib/web-bot-auth';
import { AGENT_LAYER_VERSION } from '@/app/lib/agent-version';
import { handleEventRequest, advertiseEvents } from '@/app/lib/mcp-events';

export const runtime = 'nodejs';
export const maxDuration = 60;

// Fallback nur fuer den (im Streamable-HTTP-Stateless-Betrieb praktisch nie
// eintretenden) Fall, dass ctx.http.req fehlt -- gleiche kanonische Domain
// wie an anderen Stellen im Repo (z. B. app/layout.tsx, app/llms.txt/route.ts).
const FALLBACK_ORIGIN = 'https://ugc-vz.de';

const SERVER_INSTRUCTIONS = [
  'UGC VZ ist die deutsche Creator-Kampagnen-Plattform (DACH) fuer echte UGC-Creator mit Portfolio- und',
  'Social-Nachweisen, kein KI-Avatar-Content. Kein Monatsabo, 0 % Plattformgebuehr fuer Creator.',
  'Zweistufiges Preismodell fuer Marken: Reine Festpreis-Videos ohne Affiliate-Tracking kosten 0 EUR',
  'Plattformgebuehr (Direktvermittlung, keine Vorkasse); fuer Pay-per-View (TKP), Hybrid, Retainer,',
  'Affiliate, Barter sowie Festpreis mit Affiliate gilt eine einmalige Netzwerk-Fee von 149 EUR netto',
  'bis 1.000 EUR Kampagnenvolumen, darueber 15 % im Budget enthalten (ungenutztes Creator-Budget 100 % zurueck).',
  'Betreute Produktion mit famefact ab 700 EUR netto pro Video.',
  'Nutze estimate_campaign_cost fuer exakte Live-Kalkulationen und get_platform_docs (oder die Resources',
  'ugc-vz://docs/pricing, ugc-vz://docs/overview, ugc-vz://docs/api, ugc-vz://docs/auth) fuer aktuelle Doku.',
  'Typischer Ablauf: get_vocab -> search_creators -> get_creator -> estimate_campaign_cost -> request_outreach -> get_outreach_status.',
  'Preise & Konditionen: https://ugc-vz.de/preise. Nutzungsbedingungen: https://ugc-vz.de/agb (Ziffer 10 regelt den maschinellen Zugriff).',
  'Verantwortlich fuer Aufrufe ist, wer den Agenten betreibt.',
].join(' ');

const handler = createMcpHandler(
  (server) => {
    // Auswahl-Liste fuer search_creators (MCP Apps / ChatGPT), siehe app/lib/mcp-widget.ts.
    server.registerResource('creator-list', CREATOR_LIST_WIDGET_URI, {}, async () => ({
      contents: [
        {
          uri: CREATOR_LIST_WIDGET_URI,
          mimeType: 'text/html;profile=mcp-app',
          text: CREATOR_LIST_WIDGET_HTML,
          _meta: {
            ui: {
              prefersBorder: true,
              // Eigene Origin ist fuer eingereichte ChatGPT-Apps mit UI Pflicht
              // (eindeutig pro App). Leere CSP: das Widget laedt nichts nach.
              domain: FALLBACK_ORIGIN,
              csp: { connectDomains: [], resourceDomains: [] },
            },
            'openai/widgetDomain': FALLBACK_ORIGIN,
            'openai/widgetDescription': CREATOR_LIST_WIDGET_DESCRIPTION,
          },
        },
      ],
    }));

    for (const doc of MCP_DOC_RESOURCES) {
      server.registerResource(
        doc.name,
        doc.uri,
        { title: doc.title, description: doc.description, mimeType: doc.mimeType },
        async () => ({
          contents: [
            {
              uri: doc.uri,
              mimeType: doc.mimeType,
              text: getPlatformDocs(doc.topic).markdown,
            },
          ],
        }),
      );
    }

    for (const tool of MCP_TOOLS) {
      server.registerTool(
        tool.name,
        {
          title: tool.name,
          description: tool.description,
          inputSchema: tool.inputSchema,
          annotations: tool.annotations,
          _meta: tool._meta,
        },
        async (args, ctx) => {
          const req = ctx.http?.req;
          // Blocker 2 (Fix-Wave-Review): NICHT mehr getPublicOrigin() aus
          // mcp-handler -- die vertraut X-Forwarded-Host/-Proto, die ein
          // Client beliebig setzen kann. Diese Origin bestimmt, wohin
          // requestOutreach() (app/lib/agent-gateway.ts) den internen Fetch
          // inkl. SUBMIT_REQUEST_API_KEY schickt -- ein manipulierter
          // Forwarded-Host wuerde diesen Key an einen fremden Host senden.
          // Gleiches Muster wie app/a2a/route.ts:184 (getOrigin): new
          // URL(request.url).origin ist auf Vercel plattformgebunden (Next.js
          // setzt die Request-URL selbst korrekt), nicht aus einem vom Client
          // kontrollierbaren Header abgeleitet. AGENT_INTERNAL_ORIGIN als
          // expliziter Override, falls eine Deployment-Umgebung das je
          // braucht; FALLBACK_ORIGIN bleibt der letzte Ausweg fuer den
          // (praktisch nie eintretenden) Fall ohne ctx.http.req.
          const origin = process.env.AGENT_INTERNAL_ORIGIN || (req ? new URL(req.url).origin : FALLBACK_ORIGIN);
          const requestId = `mcp:${String(ctx.mcpReq.id)}`;
          return tool.handler(args, { origin, requestId, client: req?.headers.get('user-agent') });
        },
      );
    }
  },
  {
    serverInfo: { name: 'ugc-vz', version: AGENT_LAYER_VERSION },
    instructions: SERVER_INSTRUCTIONS,
    // subscriptions/listen sofort ablehnen: sonst haelt jeder verbundene Client
    // einen SSE-Stream bis maxDuration (60 s) offen, die Fluid-Instanz laeuft
    // dauerhaft (Kosten). Tool-Liste aendert sich zur Laufzeit nicht; Events
    // laufen separat ueber Webhooks (app/lib/mcp-events.ts).
    maxSubscriptions: 0,
  },
);

// ---------- Task 6: Web Bot Auth + Rate-Limit, VOR dem Handler ----------
// Spec §4.4: "differenzieren, nie blockieren". Jede Anfrage bekommt ein
// Verdikt (verified/invalid/unsigned aus app/lib/web-bot-auth.ts), das ihr
// Rate-Limit-Tier bestimmt -- ein Mensch-aehnlicher, unsignierter Client
// funktioniert unveraendert weiter, nur mit dem niedrigeren Tier.
//
// Bei Ueberschreitung antworten wir mit HTTP 429 VOR dem eigentlichen
// mcp-handler-Aufruf, statt einen JSON-RPC-Fehler mit der passenden
// Request-id ueber den Handler-Pfad zu schleusen: an dieser Stelle ist die
// id nur durch Body-Parsing bekannt, und mcp-handler (server-seitig,
// Streamable HTTP) erwartet den Original-Request-Stream unangetastet. Ein
// HTTP-429-Pre-Handler-Response ist laut Briefing ausdruecklich zulaessig
// ("wenn die Transport-Schicht das erlaubt") -- hier trifft das zu, weil
// `handler` schlicht eine `(Request) => Promise<Response>`-Funktion ist
// (siehe mcp-handler/dist/index.d.ts), also ohnehin an der Next.js-
// Route-Handler-Grenze abgefangen werden kann, ohne den mcp-handler-internen
// JSON-RPC-Envelope nachzubauen. Der Fehlerkoerper ist trotzdem JSON-RPC-
// foermig (jsonrpc/id/error), damit MCP-Clients ihn als solchen erkennen,
// nur mit id: null, da wir den Body bewusst nicht zusaetzlich parsen wollen,
// nur um eine id zu extrahieren, die der Client bei einem 429 ohnehin selbst
// aus dem HTTP-Status ableiten kann.
//
// Fix-Runde (Sicherheitsreview nach Task 6, Finding B -- SSRF/Fetch-
// Amplification): verifyWebBotAuth() kann fuer signierte Anfragen einen
// ausgehenden JWKS-Fetch ausloesen (siehe app/lib/web-bot-auth.ts). Vorher
// lief hier IMMER erst die Verifikation, DANACH das Rate-Limit -- eine
// bereits gesperrte IP konnte also durch beliebig viele (oder wiederholte,
// noch nicht negativ gecachte) Signature-Agent-URLs beliebig viele Fetches
// ausloesen, ganz ohne je eine Antwort zu bekommen. Jetzt zweiphasig:
// Phase A prueft NUR (peekRateLimit, keine Mutation) den IP-Key gegen das
// unsigned-Tier -- blockiert, BEVOR verifyWebBotAuth ueberhaupt aufgerufen
// wird, also bevor irgendein Fetch passieren kann. Phase B verifiziert erst
// danach. Phase C belastet (checkRateLimit, mutierend) den nach dem Verdikt
// tatsaechlich zutreffenden Key/Tier genau einmal -- ein verifizierter Agent
// wird dadurch NICHT doppelt (einmal in Phase A als "unsigned", einmal in
// Phase C als "verified") verbucht, weil Phase A nur peekt statt zu
// verbrauchen ("check-only, dann einmal abrechnen", siehe Fix-Report).

const SEARCH_TOOL_NAMES = new Set(['search_creators']);

// Ermittelt die Rate-Limit-Kosten (Suche zaehlt 3x, Lesen 1x), OHNE den
// Original-Request-Body fuer den nachfolgenden Handler zu verbrauchen --
// request.clone() dupliziert den Stream, das Original bleibt fuer
// createMcpHandler() lesbar.
async function costForRequest(request: Request): Promise<number> {
  if (request.method !== 'POST') return 1;
  try {
    const body = await request.clone().json();
    // Methode + Tool loggen: Vercel-Timeouts (60 s) auf dieser Route waren
    // sonst nicht zuordenbar -- der Body ist im Runtime-Log nicht sichtbar.
    console.log('[mcp:request]', { method: body?.method, tool: body?.params?.name, id: body?.id });
    if (body?.method === 'tools/call' && SEARCH_TOOL_NAMES.has(body?.params?.name)) {
      return 3;
    }
  } catch {
    // Kaputtes/kein JSON -- der eigentliche Handler beantwortet das ohnehin
    // als JSON-RPC-Parse-Fehler; hier zaehlen wir es als normale Kosten (1).
  }
  return 1;
}

function rateLimitResponse(verdict: string, retryAfterSeconds: number | undefined): Response {
  return new Response(
    JSON.stringify({
      jsonrpc: '2.0',
      id: null,
      error: {
        code: -32029,
        message: 'Rate limit exceeded',
        data: { verdict, retryAfterSeconds },
      },
    }),
    {
      status: 429,
      headers: {
        'Content-Type': 'application/json',
        'Retry-After': String(retryAfterSeconds ?? 60),
      },
    },
  );
}

// Streamable-HTTP verlangt "Accept: application/json, text/event-stream" --
// naive Clients und Discovery-Scanner schicken das oft nicht und bekaemen vom
// SDK ein 406 ("kein MCP-Server hier"). Der Shim ergaenzt fehlende Accept-
// Werte, bevor der SDK-Handler prueft; spec-konforme Clients bleiben unberuehrt.
async function withCompatibleAccept(request: Request): Promise<Request> {
  // Exakt der SDK-Check (server/dist: handlePostRequest): verlangt BEIDE
  // Literale im Accept-Header - "*/*" (curl-Default!) genuegt dem SDK nicht.
  const accept = (request.headers.get('accept') || '').toLowerCase();
  if (accept.includes('application/json') && accept.includes('text/event-stream')) return request;
  const headers = new Headers(request.headers);
  headers.set('accept', 'application/json, text/event-stream');
  // Body puffern statt Stream durchreichen: new Request(request, init) verlangt
  // in undici sonst die duplex-Option und ist versionsabhaengig fragil.
  const body = request.method === 'GET' || request.method === 'HEAD'
    ? undefined
    : await request.arrayBuffer();
  return new Request(request.url, { method: request.method, headers, body });
}

async function withWebBotAuthGate(request: Request): Promise<Response> {
  const cost = await costForRequest(request);

  // Phase A: nur peeken, NICHT verbrauchen -- IP-Key, immer 'unsigned'-Tier,
  // weil wir das Verdikt an dieser Stelle noch nicht kennen (und es noch
  // nicht ermitteln wollen, siehe Kopfkommentar oben).
  const ipKey = getRateLimitKey({ verdict: 'unsigned' }, request);
  const preCheck = peekRateLimit(ipKey, 'unsigned', cost);
  if (!preCheck.allowed) {
    return rateLimitResponse('unsigned', preCheck.retryAfterSeconds);
  }

  // Phase B: erst jetzt verifizieren (kann einen JWKS-Fetch ausloesen, aber
  // nur fuer IPs, die Phase A passiert haben).
  const authResult = await verifyWebBotAuth(request);
  console.log('[mcp:web-bot-auth]', { verdict: authResult.verdict, agent: authResult.agent });

  // Phase C: jetzt einmal wirklich abrechnen, gegen den nach dem Verdikt
  // zutreffenden Key/Tier (verified -> Agent-URL/verified-Tier, sonst
  // weiterhin IP-Key/unsigned-Tier -- invalid zaehlt wie unsigned).
  const finalKey = getRateLimitKey(authResult, request);
  const rateLimit = checkRateLimit(finalKey, authResult.verdict, cost);
  if (!rateLimit.allowed) {
    return rateLimitResponse(authResult.verdict, rateLimit.retryAfterSeconds);
  }

  const originalAccept = (request.headers.get('accept') || '').toLowerCase();
  const eventResponse = await handleEventRequest(request);
  if (eventResponse) return eventResponse;
  // Preserve discovery metadata before the SDK consumes the request body.
  const discoveryRequest = request.clone();
  const response = await advertiseEvents(discoveryRequest, await handler(await withCompatibleAccept(request)));

  // Clients, die nur application/json akzeptieren (typisch: einfache
  // JSON-RPC-Prober), koennen die SSE-Antwort des SDK nicht parsen. Fuer sie
  // wird die gepufferte SSE-Antwort in die letzte JSON-RPC-Message
  // zurueckuebersetzt. Spec-konforme Streamable-HTTP-Clients (Accept enthaelt
  // text/event-stream) bekommen weiterhin unveraendert SSE.
  const wantsSse = originalAccept.includes('text/event-stream') || originalAccept.includes('*/*');
  const isSse = (response.headers.get('content-type') || '').includes('text/event-stream');
  if (!wantsSse && isSse && response.status === 200) {
    // Body ist nach text() verbraucht - deshalb wird IMMER eine neue Antwort
    // gebaut (JSON der letzten Message oder notfalls der Rohtext).
    const text = await response.text();
    const dataLines = text
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    const last = dataLines[dataLines.length - 1];
    return new Response(last || text, {
      status: 200,
      headers: {
        'Content-Type': last ? 'application/json' : response.headers.get('content-type') || 'text/plain',
        'Cache-Control': 'no-store',
      },
    });
  }
  return response;
}

export { withWebBotAuthGate as GET, withWebBotAuthGate as POST, withWebBotAuthGate as DELETE };
