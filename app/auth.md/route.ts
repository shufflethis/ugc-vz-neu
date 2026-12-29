import { NextResponse } from 'next/server';
import { AUTH_MARKDOWN } from '@/app/lib/agent-docs';

export const dynamic = 'force-static';

export function GET() {
  return new NextResponse(AUTH_MARKDOWN, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
      'Access-Control-Allow-Origin': '*',
    },
  });
}
