import { NextResponse } from 'next/server';
import { buildAssetlinksPayload } from '@/app/lib/creator-app-share';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Android Digital Asset Links fuer Google Play TWA (Trusted Web Activity).
 * Konfigurierbar ueber Vercel Env Vars:
 *   - ANDROID_APP_PACKAGE_NAME (Standard: de.ugcvz.creator)
 *   - ANDROID_ASSETLINKS_SHA256_FINGERPRINTS (kommagetrennte SHA-256 Fingerprints
 *     des Upload-Keys und des Google Play App Signing Keys)
 */
export async function GET() {
  const payload = buildAssetlinksPayload({
    packageName: process.env.ANDROID_APP_PACKAGE_NAME,
    fingerprintsRaw: process.env.ANDROID_ASSETLINKS_SHA256_FINGERPRINTS,
  });

  return NextResponse.json(payload, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': payload.length > 0 ? 'public, max-age=300' : 'no-store',
      'X-Assetlinks-Status': payload.length > 0 ? 'configured' : 'unconfigured',
    },
  });
}
