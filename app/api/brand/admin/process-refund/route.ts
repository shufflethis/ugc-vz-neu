import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { BRAND_SESSION_COOKIE, isTrustedSameOrigin, verifyBrandSession } from '@/app/lib/brand-session';
import { getBrandAccount } from '@/app/lib/brand-workspace';
import { isBrandSuperAdminAccount } from '@/app/lib/brand-superadmin';
import { finalizeBrandWalletRefund } from '@/app/lib/payments-ledger';
import { executeStripeTopupRefund, isStripeConfigured } from '@/app/lib/stripe-connect';
import {
  buildBrandRefundProcessedNotification,
  sendCampaignNotificationEmail,
} from '@/app/lib/campaign-notification-email';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Team-Admin-Route: Bearbeitet eine offene Brand-Erstattungsanfrage
 * (approve via Stripe Refund oder manuelle SEPA-Überweisung inkl. Stornonummer ST-..., ODER reject mit Rückbuchung ins Wallet).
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
    return NextResponse.json({ success: false, error: 'Datenbank nicht konfiguriert.' }, { status: 503 });
  }

  const sql = getDatabase();
  const actingBrand = await getBrandAccount(sql, sessionBrandId);
  if (!isBrandSuperAdminAccount(actingBrand)) {
    return NextResponse.json({ success: false, error: 'Kein Admin-Zugriff.' }, { status: 403 });
  }

  let body: {
    refundRequestId?: unknown;
    action?: unknown;
    refundMethod?: unknown;
    manualReference?: unknown;
    adminNote?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Ungültige Anfrage.' }, { status: 400 });
  }

  const refundRequestId = String(body.refundRequestId || '').trim();
  const action = body.action === 'reject' ? 'reject' : body.action === 'approve' ? 'approve' : null;
  if (!refundRequestId || !action) {
    return NextResponse.json({ success: false, error: 'refundRequestId und action (approve|reject) erforderlich.' }, { status: 400 });
  }

  try {
    const [existing] = (await sql.query(
      `SELECT r.id, r.brand_id, r.amount_cents, r.gross_refund_cents, r.status, r.reason,
              r.source_topup_id,
              COALESCE(t.provider_ref, '') AS source_provider_ref,
              b.email AS brand_email, b.contact_name AS brand_contact_name, b.company_name AS brand_company
       FROM brand_refund_requests r
       JOIN brand_accounts b ON b.id = r.brand_id
       LEFT JOIN wallet_topups t ON t.id = r.source_topup_id
       WHERE r.id = $1
       LIMIT 1`,
      [refundRequestId],
    )) as unknown as Array<any>;

    if (!existing) {
      return NextResponse.json({ success: false, error: 'Erstattungsanfrage nicht gefunden.' }, { status: 404 });
    }
    if (String(existing.status) !== 'requested') {
      return NextResponse.json({ success: false, error: 'Diese Anfrage wurde bereits bearbeitet.' }, { status: 409 });
    }

    const chosenMethod: 'stripe_refund' | 'sepa_manual' =
      body.refundMethod === 'stripe_refund' ? 'stripe_refund' : 'sepa_manual';
    let providerRefundRef = String(body.manualReference || '').trim().slice(0, 160);

    if (action === 'approve' && chosenMethod === 'stripe_refund') {
      if (!isStripeConfigured()) {
        return NextResponse.json(
          { success: false, error: 'Stripe ist nicht konfiguriert. Bitte per manueller SEPA-Überweisung erstatten.' },
          { status: 400 },
        );
      }
      const sourceRef = String(existing.source_provider_ref || '').trim();
      const stripeRefund = await executeStripeTopupRefund({
        refundRequestId,
        providerRef: sourceRef,
        grossRefundCents: Number(existing.gross_refund_cents || existing.amount_cents || 0),
        reasonNote: String(body.adminNote || existing.reason || ''),
      });
      providerRefundRef = stripeRefund.refundId;
    } else if (action === 'approve' && !providerRefundRef) {
      return NextResponse.json(
        { success: false, error: 'Bitte gib eine SEPA-Überweisungsreferenz für die Erstattung an.' },
        { status: 400 },
      );
    }

    const finalized = await finalizeBrandWalletRefund(sql, {
      refundRequestId,
      action,
      refundMethod: chosenMethod,
      providerRefundRef,
      adminNote: typeof body.adminNote === 'string' ? body.adminNote : '',
      processedByEmail: actingBrand!.email,
    });

    if (existing.brand_email) {
      const mail = buildBrandRefundProcessedNotification({
        brandContactName: String(existing.brand_contact_name || existing.brand_company || 'Team'),
        netCents: finalized.request.amountCents,
        grossCents: finalized.request.grossRefundCents,
        stornoInvoiceNumber: finalized.request.stornoInvoiceNumber,
        refundMethodLabel:
          chosenMethod === 'stripe_refund'
            ? 'Stripe-Rückerstattung (ursprüngliches Zahlungsmittel)'
            : `SEPA-Überweisung (${providerRefundRef})`,
        rejected: action === 'reject',
        adminNote: finalized.request.adminNote,
      });
      await sendCampaignNotificationEmail({
        to: String(existing.brand_email),
        ...mail,
        category: action === 'reject' ? 'brand_refund_rejected' : 'brand_refund_processed',
        audience: 'brand',
      });
    }

    return NextResponse.json({ success: true, refundRequest: finalized.request });
  } catch (err: any) {
    if (err?.code === '42P01') {
      return NextResponse.json(
        { success: false, error: 'Migration 038 (brand_refund_requests) wurde noch nicht ausgeführt.' },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Erstattung konnte nicht verarbeitet werden.' },
      { status: 400 },
    );
  }
}
