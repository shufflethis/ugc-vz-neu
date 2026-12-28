import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { BRAND_SESSION_COOKIE, isTrustedSameOrigin, verifyBrandSession } from '@/app/lib/brand-session';
import { cleanText } from '@/app/lib/brand-workspace';
import { requireBrandSuperAdmin } from '@/app/lib/brand-superadmin';
import { getStripeClient, isStripeConfigured } from '@/app/lib/stripe-connect';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Erlaubt internen Brand-Super-Admins, eine offene (pending) Aufladung eines beliebigen
 * Marken-Kontos sauber abzubrechen — inkl. identischer Stripe-Bezahl-/SEPA-Pruefung.
 */
export async function POST(request: NextRequest) {
  if (!isTrustedSameOrigin(request)) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const sessionBrandId = verifyBrandSession(request.cookies.get(BRAND_SESSION_COOKIE)?.value);
  if (!sessionBrandId) {
    return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ success: false, error: 'Datenbank nicht verfügbar.' }, { status: 503 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Ungültige Anfrage.' }, { status: 400 });
  }

  const sql = getDatabase();
  const adminBrand = await requireBrandSuperAdmin(sql, sessionBrandId);
  if (!adminBrand) {
    return NextResponse.json(
      { success: false, error: 'Nur interne UGC VZ Admins dürfen fremde Aufladungen abbrechen.' },
      { status: 403 },
    );
  }

  const topupId = cleanText(body.topupId, 64);
  if (!topupId) {
    return NextResponse.json({ success: false, error: 'topupId fehlt.' }, { status: 400 });
  }

  try {
    const [topup] = (await sql.query(
      `SELECT id, brand_id, status, provider_ref, invoice_number
       FROM wallet_topups
       WHERE id = $1
       LIMIT 1`,
      [topupId],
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
                'Diese Zahlung wurde bei Stripe bereits eingereicht oder bezahlt (z. B. laufende SEPA-Lastschrift) und darf nicht abgebrochen werden.',
            },
            { status: 409 },
          );
        }

        if (session.status === 'open') {
          await stripe.checkout.sessions.expire(providerRef);
        }
      } catch (stripeErr) {
        console.warn(
          'Admin Stripe session cancel/inspect failed',
          stripeErr instanceof Error ? stripeErr.message : 'unknown error',
        );
      }
    }

    const updated = await sql.query(
      `UPDATE wallet_topups
       SET status = 'failed'
       WHERE id = $1 AND status = 'pending'
       RETURNING id, status, invoice_number`,
      [topupId],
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
      brandId: topup.brand_id,
      status: 'failed',
      invoiceNumber: topup.invoice_number,
    });
  } catch (err) {
    console.error('Admin topup cancel failed:', err instanceof Error ? err.message : 'unknown error');
    return NextResponse.json(
      { success: false, error: 'Die offene Aufladung konnte gerade nicht abgebrochen werden.' },
      { status: 500 },
    );
  }
}
