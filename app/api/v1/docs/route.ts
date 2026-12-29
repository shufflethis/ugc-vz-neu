// GET /api/v1/docs - Aktuelle Plattform-, Preis-, API- und Auth-Doku.
// REST-Spiegel des MCP-Tools get_platform_docs.
// Liefert JSON oder bei Accept: text/markdown direkt Markdown.
// OpenAPI: /openapi.json, operationId getPlatformDocs.
import { NextRequest, NextResponse } from 'next/server';
import { getPlatformDocs, type AgentDocTopic } from '@/app/lib/agent-docs';
import { restRateLimit, toolSchema, zodProblem } from '@/app/lib/rest-v1';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const { limited, headers: rateHeaders } = restRateLimit(request, 1);
  if (limited) return limited;

  const rawTopic = request.nextUrl.searchParams.get('topic') ?? undefined;
  const parsed = toolSchema('get_platform_docs').safeParse(rawTopic === undefined ? {} : { topic: rawTopic });
  if (!parsed.success) {
    return zodProblem(parsed.error);
  }

  const topic = ((parsed.data as { topic?: AgentDocTopic }).topic ?? 'all') as AgentDocTopic;
  const result = getPlatformDocs(topic);
  const accept = (request.headers.get('accept') || '').toLowerCase();
  const prefersMarkdown =
    accept.includes('text/markdown')
    && (!accept.includes('application/json') || accept.indexOf('text/markdown') < accept.indexOf('application/json'));

  const cacheHeaders = {
    ...rateHeaders,
    'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
  };

  if (prefersMarkdown) {
    return new NextResponse(result.markdown, {
      headers: {
        ...cacheHeaders,
        'Content-Type': 'text/markdown; charset=utf-8',
      },
    });
  }

  return NextResponse.json(result, { headers: cacheHeaders });
}
