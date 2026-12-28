import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { BRAND_SESSION_COOKIE, isTrustedSameOrigin, verifyBrandSession } from '@/app/lib/brand-session';
import { cleanText } from '@/app/lib/brand-workspace';
import { requireBrandSuperAdmin } from '@/app/lib/brand-superadmin';
import {
  calculateBrandTopupBreakdown,
  ensureBrandWallet,
  normalizeBrandBillingCountry,
  normalizeBrandVatId,
  saveBrandBillingProfile,
  settleTopupIdempotently,
  splitBudgetCapCents,
  type BrandBillingProfile,
} from '@/app/lib/payments-ledger';
import {
  calculateMinimumBudgetForCreatorPayoutCents,
  STANDARD_BRAND_FEE_BPS,
} from '@/app/lib/platform-pricing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Bucht Netto-Guthaben per klassischer Agentur-/B2B-Rechnung (method = 'bank_transfer')
 * idempotent in ein beliebiges Brand-Wallet.
 * Standardmaessig dryRun = true (nur Vorschau, keine DB-Schreibvorgaenge).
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
      { success: false, error: 'Nur interne UGC VZ Admins dürfen Agentur-Guthaben einbuchen.' },
      { status: 403 },
    );
  }

  const brandIdInput = cleanText(body.brandId, 64);
  const brandEmailInput = cleanText(body.brandEmail, 160).toLowerCase();
  if (!brandIdInput && !brandEmailInput) {
    return NextResponse.json(
      { success: false, error: 'Bitte wähle ein Marken-Konto aus.' },
      { status: 400 },
    );
  }

  const mode = body.mode === 'net_budget' ? 'net_budget' : 'creator_pool';
  const amountEurRaw = Number(String(body.amountEur ?? '').replace(',', '.'));
  const feeBpsRaw = body.feeBps != null ? Number(body.feeBps) : STANDARD_BRAND_FEE_BPS;
  const feeBps =
    Number.isFinite(feeBpsRaw) && feeBpsRaw >= 0 && feeBpsRaw <= 5000
      ? Math.round(feeBpsRaw)
      : STANDARD_BRAND_FEE_BPS;

  let amountCents = 0;
  if (mode === 'creator_pool') {
    if (!Number.isFinite(amountEurRaw) || amountEurRaw < 85 || amountEurRaw > 42_500) {
      return NextResponse.json(
        { success: false, error: 'Creator-Auszahlungsbudget muss zwischen 85 € und 42.500 € liegen.' },
        { status: 400 },
      );
    }
    const minBudgetCents = calculateMinimumBudgetForCreatorPayoutCents(
      Math.round(amountEurRaw * 100),
      feeBps,
    );
    amountCents = Math.ceil(minBudgetCents / 100) * 100;
  } else {
    if (!Number.isFinite(amountEurRaw) || amountEurRaw < 100 || amountEurRaw > 50_000) {
      return NextResponse.json(
        { success: false, error: 'Netto-Budget muss zwischen 100 € und 50.000 € liegen.' },
        { status: 400 },
      );
    }
    amountCents = Math.round(amountEurRaw * 100);
  }

  const rawRef = cleanText(body.reference, 100).replace(/[^a-zA-Z0-9._:-]/g, '_');
  if (rawRef.length < 4) {
    return NextResponse.json(
      {
        success: false,
        error: 'Bitte gib eine eindeutige Rechnungs-/Beleg-Referenz an (mindestens 4 Zeichen, z. B. invoice_nebelkind_2026_01).',
      },
      { status: 400 },
    );
  }

  const dryRun = body.dryRun !== false;

  try {
    const [targetBrand] = (await sql.query(
      brandIdInput
        ? `SELECT id, email, company_name, contact_name FROM brand_accounts WHERE id = $1 LIMIT 1`
        : `SELECT id, email, company_name, contact_name FROM brand_accounts WHERE lower(email) = $1 LIMIT 1`,
      [brandIdInput || brandEmailInput],
    )) as unknown as Array<{
      id: string;
      email: string;
      company_name: string | null;
      contact_name: string | null;
    }>;

    if (!targetBrand) {
      return NextResponse.json({ success: false, error: 'Marken-Konto nicht gefunden.' }, { status: 404 });
    }

    const walletBefore = await ensureBrandWallet(sql, targetBrand.id);
    const billingInput =
      body.billing && typeof body.billing === 'object' ? (body.billing as Record<string, unknown>) : {};

    const country = normalizeBrandBillingCountry(
      cleanText(billingInput.country, 8) || walletBefore.billingCountry || 'DE',
    );
    const billing: BrandBillingProfile = {
      company:
        cleanText(billingInput.company, 140) ||
        walletBefore.billingCompany ||
        String(targetBrand.company_name || '') ||
        String(targetBrand.contact_name || ''),
      country,
      vatId: normalizeBrandVatId(
        cleanText(billingInput.vatId, 32) || walletBefore.billingVatId || '',
        country,
      ),
      street: cleanText(billingInput.street, 140) || walletBefore.billingStreet || '',
      postalCode: cleanText(billingInput.postalCode, 20) || walletBefore.billingPostalCode || '',
      city: cleanText(billingInput.city, 100) || walletBefore.billingCity || '',
    };

    const [existingRef] = (await sql.query(
      `SELECT id, brand_id, status, invoice_number, amount_cents
       FROM wallet_topups
       WHERE provider_ref = $1
       LIMIT 1`,
      [rawRef],
    )) as unknown as Array<{
      id: string;
      brand_id: string;
      status: string;
      invoice_number: string | null;
      amount_cents: string | number;
    }>;

    if (existingRef && String(existingRef.brand_id) !== targetBrand.id) {
      return NextResponse.json(
        {
          success: false,
          error: `Die Referenz „${rawRef}“ wurde bereits für ein anderes Marken-Konto verwendet. Bitte nutze eine eindeutige Referenz.`,
        },
        { status: 409 },
      );
    }

    const breakdown = calculateBrandTopupBreakdown(amountCents, 'bank_transfer', billing);
    const campaignSplit = splitBudgetCapCents(amountCents, feeBps);

    const preview = {
      brandId: targetBrand.id,
      brandEmail: targetBrand.email,
      brandCompanyName: String(targetBrand.company_name || ''),
      mode,
      providerRef: rawRef,
      alreadySettled: Boolean(existingRef && existingRef.status === 'succeeded'),
      existingInvoiceNumber: existingRef?.invoice_number || null,
      billing,
      walletAvailableBeforeCents: walletBefore.availableCents,
      creditNetCents: breakdown.amountCents,
      vatCents: breakdown.vatCents,
      grossInvoiceCents: breakdown.totalChargedCents,
      vatRateType: breakdown.vatRateType,
      feeBps,
      creatorPoolCapCents: campaignSplit.creatorPoolCapCents,
      platformFeeCapCents: campaignSplit.platformFeeCapCents,
      walletAvailableAfterCents: existingRef?.status === 'succeeded'
        ? walletBefore.availableCents
        : walletBefore.availableCents + breakdown.amountCents,
    };

    if (dryRun) {
      return NextResponse.json({
        success: true,
        dryRun: true,
        preview,
      });
    }

    if (!billing.company) {
      return NextResponse.json(
        { success: false, error: 'Bitte gib den Firmennamen für die Rechnungsdaten an.' },
        { status: 400 },
      );
    }

    await saveBrandBillingProfile(sql, targetBrand.id, billing);
    const settled = await settleTopupIdempotently(sql, {
      providerRef: rawRef,
      brandId: targetBrand.id,
      amountCents,
      method: 'bank_transfer',
    });
    const walletAfter = await ensureBrandWallet(sql, targetBrand.id);

    return NextResponse.json({
      success: true,
      dryRun: false,
      settledNow: settled.settledNow,
      creditedCents: settled.creditedCents,
      vatCents: settled.vatCents,
      preview: {
        ...preview,
        alreadySettled: !settled.settledNow,
        walletAvailableAfterCents: walletAfter.availableCents,
      },
    });
  } catch (err) {
    console.error('Admin credit wallet failed:', err instanceof Error ? err.message : 'unknown error');
    return NextResponse.json(
      { success: false, error: 'Die Gutschrift konnte gerade nicht verbucht werden.' },
      { status: 500 },
    );
  }
}
