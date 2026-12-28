import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { BRAND_SESSION_COOKIE, isTrustedSameOrigin, verifyBrandSession } from '@/app/lib/brand-session';
import { getStripeClient, isStripeConfigured } from '@/app/lib/stripe-connect';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Bricht eine noch offene (status = 'pending') Wallet-Aufladung ab.
 * Sicherheitspruefung: Falls bei Stripe bereits eine Zahlung bezahlt oder als
 * SEPA-Lastschrift eingereicht (processing) wurde, wird das Abbrechen blockiert (HTTP 409).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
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

  const topupId = String(params.id || '').trim();
  if (!topupId || topupId.length > 64) {
    return NextResponse.json({ success: false, error: 'Ungültige Aufladungs-ID.' }, { status: 400 });
  }

  try {
    const sql = getDatabase();
    const [topup] = (await sql.query(
      `SELECT id, brand_id, status, provider_ref, invoice_number
       FROM wallet_topups
       WHERE id = $1 AND brand_id = $2
       LIMIT 1`,
      [topupId, brandId],
    )) as unknown as Array<{
      id: string;
      brand_id: string;
      status: string;
      provider_ref: string | null;
      invoice_number: string | null;
    }>;

    if (!topup) {
      return NextResponse.json({ success: false, error: 'Aufladung nicht gefunden.' }, { status: 404 });
    }
    if (topup.status !== 'pending') {
      return NextResponse.json(
        { success: false, error: 'Nur noch offene Aufladungen können abgebrochen werden.' },
        { status: 409 },
      );
    }

    const providerRef = String(topup.provider_ref || '').trim();
    if (isStripeConfigured() && providerRef.startsWith('cs_')) {
      try {
        const stripe = getStripeClient();
        const session = await stripe.checkout.sessions.retrieve(providerRef, {
          expand: ['payment_intent'],
        });
        const paymentIntent =
          session.payment_intent && typeof session.payment_intent === 'object'
            ? session.payment_intent
            : null;
        const piStatus = paymentIntent?.status || '';

        if (
          session.payment_status === 'paid' ||
          piStatus === 'succeeded' ||
          piStatus === 'processing'
        ) {
          return NextResponse.json(
            {
              success: false,
              code: 'payment_already_submitted',
              error:
                'Diese Zahlung wurde bei Stripe bereits eingereicht oder bezahlt (z. B. laufende SEPA-Lastschrift) und kann hier nicht mehr abgebrochen werden. Schreib uns kurz an hi@ugc-vz.de, dann klären wir Betrag oder Rechnungsadresse direkt.',
            },
            { status: 409 },
          );
        }

        if (session.status === 'open') {
          await stripe.checkout.sessions.expire(providerRef);
        }
      } catch (stripeErr) {
        console.warn(
          'Stripe session cancel/inspect failed',
          stripeErr instanceof Error ? stripeErr.message : 'unknown error',
        );
      }
    }

    const updated = await sql.query(
      `UPDATE wallet_topups
       SET status = 'failed'
       WHERE id = $1 AND brand_id = $2 AND status = 'pending'
       RETURNING id, status, invoice_number`,
      [topupId, brandId],
    );

    if (updated.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Die Aufladung konnte nicht mehr abgebrochen werden.' },
        { status: 409 },
      );
    }

    return NextResponse.json({
      success: true,
      id: topupId,
      status: 'failed',
      invoiceNumber: topup.invoice_number,
    });
  } catch (err) {
    console.error('Brand topup cancel failed', err instanceof Error ? err.message : 'unknown error');
    return NextResponse.json(
      { success: false, error: 'Die offene Aufladung konnte gerade nicht abgebrochen werden.' },
      { status: 500 },
    );
  }
}
