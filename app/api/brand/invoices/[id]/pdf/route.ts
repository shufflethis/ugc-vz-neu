import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { BRAND_SESSION_COOKIE, verifyBrandSession } from '@/app/lib/brand-session';
import { getBrandAccount } from '@/app/lib/brand-workspace';
import { requireBrandSuperAdmin } from '@/app/lib/brand-superadmin';
import { generateBrandTopupInvoicePdf } from '@/app/lib/credit-note-generator';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const METHOD_LABELS: Record<string, string> = {
  sepa_debit: 'SEPA-Lastschrift',
  bank_transfer: 'Banküberweisung',
  card: 'Kreditkarte',
  apple_pay: 'Apple Pay',
  google_pay: 'Google Pay',
  paypal: 'PayPal',
};

export async function GET(
  _request: Request,
  { params }: { params: { id: string } },
) {
  const sessionBrandId = verifyBrandSession(cookies().get(BRAND_SESSION_COOKIE)?.value);
  if (!sessionBrandId) {
    return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ success: false, error: 'Datenbank nicht konfiguriert.' }, { status: 503 });
  }

  try {
    const sql = getDatabase();
    let topup: Record<string, unknown> | undefined;
    const loadTopup = async (restrictToBrandId: string | null) => {
      try {
        const [row] = await sql.query(
          restrictToBrandId
            ? `SELECT id, brand_id, status, amount_cents, surcharge_cents, surcharge_label,
                      vat_rate_type, vat_cents, billing_country, billing_vat_id,
                      billing_company, billing_address,
                      total_charged_cents, method, invoice_number, created_at
               FROM wallet_topups
               WHERE id = $1 AND brand_id = $2
               LIMIT 1`
            : `SELECT id, brand_id, status, amount_cents, surcharge_cents, surcharge_label,
                      vat_rate_type, vat_cents, billing_country, billing_vat_id,
                      billing_company, billing_address,
                      total_charged_cents, method, invoice_number, created_at
               FROM wallet_topups
               WHERE id = $1
               LIMIT 1`,
          restrictToBrandId ? [params.id, restrictToBrandId] : [params.id],
        );
        return row;
      } catch (err: unknown) {
        if ((err as { code?: string })?.code !== '42703') throw err;
        const [row] = await sql.query(
          restrictToBrandId
            ? `SELECT id, brand_id, status, amount_cents, surcharge_cents, surcharge_label,
                      total_charged_cents, method, invoice_number, created_at
               FROM wallet_topups
               WHERE id = $1 AND brand_id = $2
               LIMIT 1`
            : `SELECT id, brand_id, status, amount_cents, surcharge_cents, surcharge_label,
                      total_charged_cents, method, invoice_number, created_at
               FROM wallet_topups
               WHERE id = $1
               LIMIT 1`,
          restrictToBrandId ? [params.id, restrictToBrandId] : [params.id],
        );
        return row;
      }
    };

    topup = await loadTopup(sessionBrandId);
    if (!topup) {
      const adminBrand = await requireBrandSuperAdmin(sql, sessionBrandId);
      if (adminBrand) {
        topup = await loadTopup(null);
      }
    }
    if (!topup) {
      return NextResponse.json({ success: false, error: 'Rechnung nicht gefunden.' }, { status: 404 });
    }
    if (String(topup.status || '') !== 'succeeded') {
      return NextResponse.json(
        {
          success: false,
          error: 'Für offene oder abgebrochene Aufladungen wird keine finale Rechnung ausgestellt.',
        },
        { status: 409 },
      );
    }
    const brand = await getBrandAccount(sql, String(topup.brand_id));
    const invoiceNumber = String(topup.invoice_number || `RE-${String(topup.id).slice(0, 8)}`);
    const vatRateTypeRaw = topup.vat_rate_type ? String(topup.vat_rate_type) : undefined;
    const vatRateType =
      vatRateTypeRaw === 'de_19' ||
      vatRateTypeRaw === 'eu_reverse_charge' ||
      vatRateTypeRaw === 'non_eu_export' ||
      vatRateTypeRaw === 'legacy_0'
        ? vatRateTypeRaw
        : undefined;
    const pdfBytes = await generateBrandTopupInvoicePdf({
      invoiceNumber,
      issuedAtIso: new Date(String(topup.created_at)).toISOString(),
      brandCompany: String(topup.billing_company || '') || brand?.companyName || brand?.contactName || '',
      brandEmail: brand?.email || '',
      brandAddress: String(topup.billing_address || ''),
      brandCountry: String(topup.billing_country || 'DE'),
      brandVatId: String(topup.billing_vat_id || ''),
      amountCents: Number(topup.amount_cents),
      surchargeCents: Number(topup.surcharge_cents),
      surchargeLabel: String(topup.surcharge_label || 'Kartengebühr'),
      vatRateType,
      vatCents: topup.vat_cents !== undefined ? Number(topup.vat_cents) : undefined,
      totalChargedCents: Number(topup.total_charged_cents),
      methodLabel: METHOD_LABELS[String(topup.method)] || String(topup.method),
    });

    return new NextResponse(Buffer.from(pdfBytes), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${invoiceNumber}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return NextResponse.json({ success: false, error: 'Rechnung konnte nicht erstellt werden.' }, { status: 500 });
  }
}
