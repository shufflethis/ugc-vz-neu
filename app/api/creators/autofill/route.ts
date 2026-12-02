import { NextRequest, NextResponse } from 'next/server';
import { isTrustedSameOrigin } from '@/app/lib/brand-session';
import { autofillCreatorSteckbrief } from '@/app/lib/creator-autofill';
import { isPdfBuffer, MAX_PORTFOLIO_PDF_BYTES } from '@/app/lib/pdf-extract';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 8;

type RateLimitEntry = { count: number; resetAt: number };

const globalAutofillState = globalThis as typeof globalThis & {
  __ugcCreatorAutofillRateLimit?: Map<string, RateLimitEntry>;
};

const autofillRateLimitStore = globalAutofillState.__ugcCreatorAutofillRateLimit
  ?? (globalAutofillState.__ugcCreatorAutofillRateLimit = new Map<string, RateLimitEntry>());

function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  return (forwarded?.split(',')[0] || req.headers.get('x-real-ip') || 'unknown').trim().slice(0, 80);
}

function consumeRateLimit(ip: string): { allowed: boolean; retryAfter: number } {
  const now = Date.now();
  if (autofillRateLimitStore.size > 5_000) {
    for (const [key, entry] of autofillRateLimitStore.entries()) {
      if (entry.resetAt <= now) autofillRateLimitStore.delete(key);
    }
  }
  const existing = autofillRateLimitStore.get(ip);
  if (!existing || existing.resetAt <= now) {
    autofillRateLimitStore.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true, retryAfter: 0 };
  }
  if (existing.count >= RATE_LIMIT_MAX_REQUESTS) {
    return { allowed: false, retryAfter: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)) };
  }
  existing.count += 1;
  return { allowed: true, retryAfter: 0 };
}

function splitUrlInput(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map((v) => String(v || '').trim()).filter(Boolean);
  return String(raw || '')
    .split(/[\n,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export async function POST(request: NextRequest) {
  if (!isTrustedSameOrigin(request)) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const rate = consumeRateLimit(getClientIp(request));
  if (!rate.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: 'Du hast das automatische Ausfüllen gerade mehrfach genutzt. Bitte warte kurz oder fülle die Felder direkt aus.',
      },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfter) } },
    );
  }

  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > MAX_PORTFOLIO_PDF_BYTES + 128_000) {
    return NextResponse.json(
      { success: false, error: 'Die hochgeladene Datei ist zu groß (maximal 6 MB).' },
      { status: 413 },
    );
  }

  try {
    const contentType = (request.headers.get('content-type') || '').toLowerCase();
    let consent = false;
    let socialUrls: string[] = [];
    let portfolioUrls: string[] = [];
    let pdfBuffer: Buffer | undefined;
    let pdfFilename: string | undefined;

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      consent = String(formData.get('consent') || '').toLowerCase() === 'true';
      socialUrls = splitUrlInput(formData.get('socialUrls'));
      portfolioUrls = splitUrlInput(formData.get('portfolioUrls'));

      const pdfFile = formData.get('pdf');
      if (pdfFile && typeof pdfFile !== 'string') {
        const bytes = Buffer.from(await pdfFile.arrayBuffer());
        if (bytes.length > MAX_PORTFOLIO_PDF_BYTES) {
          return NextResponse.json(
            { success: false, error: 'Das PDF-Portfolio darf maximal 6 MB groß sein.' },
            { status: 413 },
          );
        }
        if (bytes.length > 0) {
          if (!isPdfBuffer(bytes)) {
            return NextResponse.json(
              { success: false, error: 'Bitte lade eine gültige PDF-Datei hoch (.pdf).' },
              { status: 400 },
            );
          }
          pdfBuffer = bytes;
          pdfFilename = pdfFile.name ? pdfFile.name.slice(0, 100) : 'portfolio.pdf';
        }
      }
    } else {
      const body = (await request.json()) as Record<string, unknown>;
      consent = body.consent === true;
      socialUrls = splitUrlInput(body.socialUrls);
      portfolioUrls = splitUrlInput(body.portfolioUrls);
    }

    if (!consent) {
      return NextResponse.json(
        {
          success: false,
          code: 'consent_required',
          error: 'Bitte stimme zuerst kurz zu, dass wir deine verlinkten Profile bzw. dein PDF einmalig für den Steckbrief-Entwurf auswerten.',
        },
        { status: 403 },
      );
    }

    if (socialUrls.length === 0 && portfolioUrls.length === 0 && !pdfBuffer) {
      return NextResponse.json(
        {
          success: false,
          error: 'Bitte gib deinen Kanal-Link an oder lade ein PDF-Portfolio hoch.',
        },
        { status: 400 },
      );
    }

    const autofill = await autofillCreatorSteckbrief({
      socialUrls,
      portfolioUrls,
      pdfBuffer,
      pdfFilename,
    });

    return NextResponse.json(
      {
        success: true,
        autofill,
        message: autofill.usedAi
          ? 'Steckbrief-Entwurf wurde automatisch ausgefüllt. Prüfe kurz die Angaben und passe sie nach Wunsch an.'
          : 'Wir haben deine Links und Angaben vorbefüllt. Prüfe und ergänze kurz deinen Steckbrief.',
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    console.error('Creator autofill failed:', error instanceof Error ? error.message : 'unknown');
    return NextResponse.json(
      {
        success: false,
        error: 'Automatisches Ausfüllen hat gerade nicht geklappt. Du kannst deinen Steckbrief einfach direkt ausfüllen.',
      },
      { status: 502 },
    );
  }
}
