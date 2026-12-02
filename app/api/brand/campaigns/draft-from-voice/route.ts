import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { BRAND_SESSION_COOKIE, isTrustedSameOrigin, verifyBrandSession } from '@/app/lib/brand-session';
import { cleanMultiline, cleanText, getBrandAccount } from '@/app/lib/brand-workspace';
import {
  generateCampaignDraftFromVoiceOrText,
  type VoiceAudioFormat,
} from '@/app/lib/campaign-voice-draft';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const MAX_AUDIO_BYTES = 5 * 1024 * 1024; // 5 MB (~60s voice brief)
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 15;

type RateLimitEntry = { count: number; resetAt: number };

const globalDraftState = globalThis as typeof globalThis & {
  __ugcCampaignDraftRateLimit?: Map<string, RateLimitEntry>;
};

const draftRateLimitStore = globalDraftState.__ugcCampaignDraftRateLimit
  ?? (globalDraftState.__ugcCampaignDraftRateLimit = new Map<string, RateLimitEntry>());

function consumeBrandRateLimit(brandId: string): { allowed: boolean; retryAfter: number } {
  const now = Date.now();
  const existing = draftRateLimitStore.get(brandId);
  if (!existing || existing.resetAt <= now) {
    draftRateLimitStore.set(brandId, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true, retryAfter: 0 };
  }
  if (existing.count >= RATE_LIMIT_MAX_REQUESTS) {
    return { allowed: false, retryAfter: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)) };
  }
  existing.count += 1;
  return { allowed: true, retryAfter: 0 };
}

function mapAudioMimeToFormat(mimeType: string): VoiceAudioFormat | null {
  const base = mimeType.toLowerCase().split(';')[0].trim();
  if (base === 'audio/webm' || base === 'video/webm') return 'webm';
  if (base === 'audio/mp4' || base === 'audio/m4a' || base === 'audio/x-m4a' || base === 'video/mp4') return 'mp4';
  if (base === 'audio/ogg' || base === 'audio/opus') return 'ogg';
  if (base === 'audio/wav' || base === 'audio/wave' || base === 'audio/x-wav') return 'wav';
  if (base === 'audio/mpeg' || base === 'audio/mp3') return 'mp3';
  return null;
}

export async function POST(request: NextRequest) {
  if (!isTrustedSameOrigin(request)) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const brandId = verifyBrandSession(request.cookies.get(BRAND_SESSION_COOKIE)?.value);
  if (!brandId) {
    return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  }

  const rate = consumeBrandRateLimit(brandId);
  if (!rate.allowed) {
    return NextResponse.json(
      { success: false, error: 'Zu viele KI-Entwürfe in kurzer Zeit. Bitte warte kurz.' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfter) } },
    );
  }

  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > MAX_AUDIO_BYTES + 65_536) {
    return NextResponse.json(
      { success: false, error: 'Die Sprachaufnahme ist zu groß (maximal 60 Sekunden / 5 MB).' },
      { status: 413 },
    );
  }

  let brandName = '';
  if (isDatabaseConfigured()) {
    try {
      const account = await getBrandAccount(getDatabase(), brandId);
      brandName = account?.companyName || account?.contactName || '';
    } catch {
      // Optional context only
    }
  }

  try {
    const contentType = (request.headers.get('content-type') || '').toLowerCase();
    let promptText = '';
    let websiteUrl = '';
    let audioPayload: { base64: string; format: VoiceAudioFormat } | undefined;

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      promptText = cleanMultiline(formData.get('prompt'), 2_000);
      websiteUrl = cleanText(formData.get('websiteUrl'), 300);

      const audioFile = formData.get('audio');
      if (audioFile && typeof audioFile !== 'string') {
        const bytes = Buffer.from(await audioFile.arrayBuffer());
        if (bytes.length > MAX_AUDIO_BYTES) {
          return NextResponse.json(
            { success: false, error: 'Die Sprachaufnahme ist zu groß (maximal 60 Sekunden / 5 MB).' },
            { status: 413 },
          );
        }
        if (bytes.length > 0) {
          const format = mapAudioMimeToFormat(audioFile.type || 'audio/webm');
          if (!format) {
            return NextResponse.json(
              { success: false, error: 'Nicht unterstütztes Audioformat.' },
              { status: 400 },
            );
          }
          audioPayload = { base64: bytes.toString('base64'), format };
        }
      }
    } else {
      const body = (await request.json()) as Record<string, unknown>;
      promptText = cleanMultiline(body.prompt, 2_000);
      websiteUrl = cleanText(body.websiteUrl, 300);
    }

    if (!audioPayload && !promptText && !websiteUrl) {
      return NextResponse.json(
        { success: false, error: 'Sprich kurz dein Kampagnenziel ein, tippe 1 Satz oder gib deine Website-URL an.' },
        { status: 400 },
      );
    }

    const draft = await generateCampaignDraftFromVoiceOrText({
      audio: audioPayload,
      promptText,
      websiteUrl,
      brandName,
    });

    return NextResponse.json(
      { success: true, draft },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Kampagnen-Entwurf konnte nicht erstellt werden.';
    return NextResponse.json({ success: false, error: msg }, { status: 502 });
  }
}
