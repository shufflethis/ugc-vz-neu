import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { BRAND_SESSION_COOKIE, isTrustedSameOrigin, verifyBrandSession } from '@/app/lib/brand-session';
import { requestBrandWalletRefund } from '@/app/lib/payments-ledger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Erstellt eine Erstattungsanfrage fuer ungenutztes (nicht reserviertes) Brand-Wallet-Guthaben.
 * Bucht den Betrag atomar aus available_cents ab, bis das Team per Stripe-Refund oder SEPA erstattet.
 */
export async function POST(request: NextRequest) {
  if (!isTrustedSameOrigin(request)) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const brandId = verifyBrandSession(request.cookies.get(BRAND_SESSION_COOKIE)?.value);
  if (!brandId) {
    return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ success: false, error: 'Datenbank nicht konfiguriert.' }, { status: 503 });
  }

  let body: { amountEur?: unknown; amountCents?: unknown; iban?: unknown; accountHolder?: unknown; reason?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Ungültige Anfrage.' }, { status: 400 });
  }

  const amountCents =
    typeof body.amountCents === 'number' && Number.isFinite(body.amountCents)
      ? Math.round(body.amountCents)
      : typeof body.amountEur === 'number' && Number.isFinite(body.amountEur)
        ? Math.round(body.amountEur * 100)
        : Number.isFinite(Number(String(body.amountEur || '').replace(',', '.')))
          ? Math.round(Number(String(body.amountEur || '').replace(',', '.')) * 100)
          : 0;

  if (!Number.isInteger(amountCents) || amountCents < 100) {
    return NextResponse.json(
      { success: false, error: 'Bitte gib einen Erstattungsbetrag von mindestens 1,00 € ein.' },
      { status: 400 },
    );
  }

  try {
    const sql = getDatabase();
    const refundRequest = await requestBrandWalletRefund(sql, {
      brandId,
      amountCents,
      iban: typeof body.iban === 'string' ? body.iban : '',
      accountHolder: typeof body.accountHolder === 'string' ? body.accountHolder : '',
      reason: typeof body.reason === 'string' ? body.reason : '',
    });

    return NextResponse.json({ success: true, refundRequest }, { status: 201 });
  } catch (err: any) {
    if (err?.code === '42P01') {
      return NextResponse.json(
        {
          success: false,
          error:
            'Erstattungs-Tabelle noch nicht migriert (Migration 038 ausführen). Schreib uns bis dahin kurz an hi@ugc-vz.de, wir erstatten dir dein Restguthaben direkt.',
        },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Erstattungsanfrage fehlgeschlagen.' },
      { status: 400 },
    );
  }
}
