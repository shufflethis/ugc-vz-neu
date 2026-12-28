import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { BRAND_SESSION_COOKIE, verifyBrandSession } from '@/app/lib/brand-session';
import { getBrandAccount } from '@/app/lib/brand-workspace';
import { isBrandSuperAdminAccount } from '@/app/lib/brand-superadmin';
import { generateBrandStornoInvoicePdf } from '@/app/lib/credit-note-generator';
import { ensureBrandWallet, formatBrandBillingAddress, type BrandVatRateType } from '@/app/lib/payments-ledger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const REFUND_METHOD_LABELS: Record<string, string> = {
  stripe_refund: 'Stripe-Rückerstattung (ursprüngliches Zahlungsmittel)',
  sepa_manual: 'SEPA-Banküberweisung',
  stripe_or_sepa: 'SEPA / Stripe-Rückerstattung',
};

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  const sessionBrandId = verifyBrandSession(request.cookies.get(BRAND_SESSION_COOKIE)?.value);
  if (!sessionBrandId) {
    return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ success: false, error: 'Datenbank nicht konfiguriert.' }, { status: 503 });
  }

  try {
    const sql = getDatabase();
    const actingBrand = await getBrandAccount(sql, sessionBrandId);
    const isAdmin = isBrandSuperAdminAccount(actingBrand);

    const rows = await sql.query(
      `SELECT r.id, r.brand_id, r.amount_cents, r.vat_rate_type, r.vat_cents, r.gross_refund_cents,
              r.refund_method, r.reason, r.status, r.storno_invoice_number, r.processed_at, r.created_at,
              COALESCE(t.invoice_number, '') AS original_invoice_number,
              b.company_name, b.contact_name, b.email
       FROM brand_refund_requests r
       JOIN brand_accounts b ON b.id = r.brand_id
       LEFT JOIN wallet_topups t ON t.id = r.source_topup_id
       WHERE r.id = $1 ${isAdmin ? '' : 'AND r.brand_id = $2'}
       LIMIT 1`,
      isAdmin ? [params.id] : [params.id, sessionBrandId],
    );

    const row = rows[0];
    if (!row || String(row.status) !== 'refunded') {
      return NextResponse.json({ success: false, error: 'Stornorechnung nicht gefunden.' }, { status: 404 });
    }

    const wallet = await ensureBrandWallet(sql, String(row.brand_id));
    const stornoNumber = String(row.storno_invoice_number || `ST-${String(row.id).slice(0, 8).toUpperCase()}`);
    const address = formatBrandBillingAddress({
      street: wallet.billingStreet,
      postalCode: wallet.billingPostalCode,
      city: wallet.billingCity,
      country: wallet.billingCountry,
    });

    const pdfBytes = await generateBrandStornoInvoicePdf({
      stornoNumber,
      originalInvoiceNumber: String(row.original_invoice_number || '') || undefined,
      issuedAtIso: new Date(String(row.processed_at || row.created_at)).toISOString(),
      brandCompany: wallet.billingCompany || String(row.company_name || row.contact_name || ''),
      brandEmail: String(row.email || ''),
      brandAddress: address || undefined,
      brandCountry: wallet.billingCountry,
      brandVatId: wallet.billingVatId || undefined,
      netRefundCents: Number(row.amount_cents || 0),
      vatRateType: String(row.vat_rate_type || 'de_19') as BrandVatRateType,
      vatCents: Number(row.vat_cents || 0),
      grossRefundCents: Number(row.gross_refund_cents || 0),
      refundMethodLabel: REFUND_METHOD_LABELS[String(row.refund_method || '')] || 'Erstattung',
      reason: String(row.reason || '') || undefined,
    });

    return new NextResponse(Buffer.from(pdfBytes), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${stornoNumber}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: any) {
    if (err?.code === '42P01') {
      return NextResponse.json({ success: false, error: 'Stornorechnung nicht verfügbar.' }, { status: 404 });
    }
    return NextResponse.json({ success: false, error: 'PDF konnte nicht erstellt werden.' }, { status: 500 });
  }
}
