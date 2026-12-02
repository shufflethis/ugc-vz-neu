import { NextRequest, NextResponse } from 'next/server';
import {
  buildAiHeaders,
  buildChatRequestBody,
  resolveAiProvider,
  resolveChatModels,
  transcribeAudioWithOpenAI,
} from '@/app/lib/ai-provider';
import { isTrustedSameOrigin } from '@/app/lib/brand-session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const MAX_AUDIO_BYTES = 4 * 1024 * 1024; // 4 MB (~30s voice search)
const MAX_TRANSCRIPT_CHARS = 450;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 15;

type AudioFormat = 'webm' | 'mp4' | 'ogg' | 'wav' | 'mp3';
type RateLimitEntry = { count: number; resetAt: number };

const globalVoiceState = globalThis as typeof globalThis & {
  __ugcSearchVoiceRateLimit?: Map<string, RateLimitEntry>;
};

const voiceRateLimitStore = globalVoiceState.__ugcSearchVoiceRateLimit
  ?? (globalVoiceState.__ugcSearchVoiceRateLimit = new Map<string, RateLimitEntry>());

function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  return (forwarded?.split(',')[0] || req.headers.get('x-real-ip') || 'unknown').trim().slice(0, 80);
}

function consumeRateLimit(ip: string): { allowed: boolean; retryAfter: number } {
  const now = Date.now();
  if (voiceRateLimitStore.size > 5_000) {
    for (const [key, entry] of voiceRateLimitStore.entries()) {
      if (entry.resetAt <= now) voiceRateLimitStore.delete(key);
    }
  }
  const existing = voiceRateLimitStore.get(ip);
  if (!existing || existing.resetAt <= now) {
    voiceRateLimitStore.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true, retryAfter: 0 };
  }
  if (existing.count >= RATE_LIMIT_MAX_REQUESTS) {
    return { allowed: false, retryAfter: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)) };
  }
  existing.count += 1;
  return { allowed: true, retryAfter: 0 };
}

function mapAudioMimeToFormat(mimeType: string): AudioFormat | null {
  const base = mimeType.toLowerCase().split(';')[0].trim();
  if (base === 'audio/webm' || base === 'video/webm') return 'webm';
  if (base === 'audio/mp4' || base === 'audio/m4a' || base === 'audio/x-m4a' || base === 'video/mp4') return 'mp4';
  if (base === 'audio/ogg' || base === 'audio/opus') return 'ogg';
  if (base === 'audio/wav' || base === 'audio/wave' || base === 'audio/x-wav') return 'wav';
  if (base === 'audio/mpeg' || base === 'audio/mp3') return 'mp3';
  return null;
}

function cleanTranscript(raw: string): string {
  return raw
    .replace(/^["'„“”«»]+|["'„“”«»]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TRANSCRIPT_CHARS);
}

export async function POST(request: NextRequest) {
  if (!isTrustedSameOrigin(request)) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const rate = consumeRateLimit(getClientIp(request));
  if (!rate.allowed) {
    return NextResponse.json(
      { success: false, error: 'Zu viele Sprachanfragen in kurzer Zeit. Bitte warte kurz oder tippe deine Suche ein.' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfter) } },
    );
  }

  const resolved = resolveAiProvider();
  if (!resolved) {
    return NextResponse.json(
      { success: false, error: 'Spracherkennung ist gerade nicht verfügbar. Bitte nutze die Texteingabe.' },
      { status: 503 },
    );
  }

  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > MAX_AUDIO_BYTES + 65_536) {
    return NextResponse.json(
      { success: false, error: 'Die Sprachaufnahme ist zu groß (maximal 30 Sekunden).' },
      { status: 413 },
    );
  }

  try {
    const contentType = (request.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('multipart/form-data')) {
      return NextResponse.json({ success: false, error: 'Audio-Upload erwartet.' }, { status: 400 });
    }

    const formData = await request.formData();
    const audioFile = formData.get('audio');
    if (!audioFile || typeof audioFile === 'string') {
      return NextResponse.json({ success: false, error: 'Keine Sprachaufnahme gefunden.' }, { status: 400 });
    }

    const bytes = Buffer.from(await audioFile.arrayBuffer());
    if (bytes.length === 0) {
      return NextResponse.json({ success: false, error: 'Die Sprachaufnahme war leer.' }, { status: 400 });
    }
    if (bytes.length > MAX_AUDIO_BYTES) {
      return NextResponse.json(
        { success: false, error: 'Die Sprachaufnahme ist zu groß (maximal 30 Sekunden).' },
        { status: 413 },
      );
    }

    const format = mapAudioMimeToFormat(audioFile.type || 'audio/webm');
    if (!format) {
      return NextResponse.json(
        { success: false, error: 'Nicht unterstütztes Audioformat.' },
        { status: 400 },
      );
    }

    const audio = { base64: bytes.toString('base64'), format };
    let transcript = '';

    if (resolved.provider === 'openai') {
      transcript = cleanTranscript(await transcribeAudioWithOpenAI(resolved, audio, 18_000));
    } else {
      const [model] = resolveChatModels(resolved, 'voice_refine');
      const response = await fetch(`${resolved.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: buildAiHeaders(resolved, { title: 'UGC VZ Voice Search Transcription' }),
        body: JSON.stringify(
          buildChatRequestBody(resolved, {
            model,
            messages: [
              {
                role: 'system',
                content:
                  'Du transkribierst kurze Sprachsuchen für eine UGC-Creator-Suchmaschine auf Deutsch (oder Englisch, falls Englisch gesprochen wurde). Gib AUSSCHLIESSLICH das wörtliche Transkript als reinen Text zurück, ohne Anführungszeichen, ohne Kommentare und ohne Markdown. Wenn nichts Verständliches gesprochen wurde, antworte exakt mit LEER.',
              },
              {
                role: 'user',
                content: [
                  { type: 'text', text: 'Transkribiere diese Sprachsuche wörtlich:' },
                  { type: 'input_audio', input_audio: { data: audio.base64, format: audio.format } },
                ],
              },
            ],
            temperature: 0,
            maxTokens: 220,
          }),
        ),
        signal: AbortSignal.timeout(20_000),
      });

      if (!response.ok) {
        throw new Error(`OpenRouter voice transcription HTTP ${response.status}`);
      }
      const data = await response.json();
      const rawContent = typeof data?.choices?.[0]?.message?.content === 'string'
        ? data.choices[0].message.content
        : '';
      const cleaned = cleanTranscript(rawContent);
      transcript = /^leer\.?$/i.test(cleaned) ? '' : cleaned;
    }

    if (!transcript) {
      return NextResponse.json(
        { success: false, error: 'Wir konnten leider nichts verstehen. Sprich kurz und deutlich oder tippe deine Suche ein.' },
        { status: 422 },
      );
    }

    return NextResponse.json(
      { success: true, transcript },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    console.error('Search voice transcription failed:', error instanceof Error ? error.message : 'unknown');
    return NextResponse.json(
      { success: false, error: 'Spracherkennung hat gerade nicht geklappt. Bitte versuche es erneut oder tippe deine Suche ein.' },
      { status: 502 },
    );
  }
}
