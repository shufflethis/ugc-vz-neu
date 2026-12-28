import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { BRAND_SESSION_COOKIE, verifyBrandSession } from '@/app/lib/brand-session';
import { getBrandAccount } from '@/app/lib/brand-workspace';
import { INDUSTRY_CATEGORIES, isHighRiskCategory } from '@/app/lib/high-risk-compliance';
import {
  calculateBrandTopupBreakdown,
  createPendingTopup,
  isEuNonDeCountry,
  isValidBrandEuVatId,
  normalizeBrandBillingCountry,
  normalizeBrandVatId,
  saveBrandBillingProfile,
  type BrandBillingProfile,
  type PayInMethod,
} from '@/app/lib/payments-ledger';
import {
  createBrandCheckoutTopupSession,
  ensureStripeBrandCustomerAndVirtualIban,
  isStripeConfigured,
  isVirtualIbanEnabled,
} from '@/app/lib/stripe-connect';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_METHODS = new Set<PayInMethod>([
  'sepa_debit',
  'bank_transfer',
  'card',
  'apple_pay',
  'google_pay',
  'paypal',
]);

export async function POST(request: NextRequest) {
  const brandId = verifyBrandSession(cookies().get(BRAND_SESSION_COOKIE)?.value);
  if (!brandId) {
    return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ success: false, error: 'Datenbank nicht konfiguriert.' }, { status: 503 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    amountEur?: number;
    amountCents?: number;
    method?: string;
    billing?: Partial<BrandBillingProfile>;
    returnCampaignPublicId?: string;
  };
  const returnCampaignPublicId =
    typeof body.returnCampaignPublicId === 'string' && /^CMP-[A-F0-9]{8}$/i.test(body.returnCampaignPublicId.trim())
      ? body.returnCampaignPublicId.trim().toUpperCase()
      : null;

  const amountCents =
    typeof body.amountCents === 'number'
      ? Math.round(body.amountCents)
      : typeof body.amountEur === 'number'
        ? Math.round(body.amountEur * 100)
        : 0;
  const method = String(body.method || 'sepa_debit') as PayInMethod;

  if (!ALLOWED_METHODS.has(method)) {
    return NextResponse.json({ success: false, error: 'Unbekannte Zahlungsart.' }, { status: 400 });
  }
  if (!Number.isInteger(amountCents) || amountCents < 10_000 || amountCents > 5_000_000) {
    return NextResponse.json(
      { success: false, error: 'Bitte wähle einen Aufladebetrag zwischen 100 € und 50.000 €.' },
      { status: 400 },
    );
  }

  try {
    const sql = getDatabase();
    const brand = await getBrandAccount(sql, brandId);
    if (!brand) {
      return NextResponse.json({ success: false, error: 'Marken-Konto nicht gefunden.' }, { status: 404 });
    }

    const billingCountry = normalizeBrandBillingCountry(body.billing?.country || 'DE');
    const billingVatId = normalizeBrandVatId(body.billing?.vatId || '', billingCountry);
    const billing: BrandBillingProfile = {
      company: String(body.billing?.company ?? brand.companyName ?? brand.contactName ?? '').trim().slice(0, 160),
      country: billingCountry,
      vatId: billingVatId.slice(0, 40),
      street: String(body.billing?.street || '').trim().slice(0, 160),
      postalCode: String(body.billing?.postalCode || '').trim().slice(0, 20),
      city: String(body.billing?.city || '').trim().slice(0, 120),
    };

    // Validierung EU-USt-IdNr. (falls angegeben, muss sie formal zum Land passen)
    if (isEuNonDeCountry(billingCountry) && billing.vatId && !isValidBrandEuVatId(billing.vatId, billingCountry)) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Bitte gib eine gültige EU-USt-IdNr. passend zum gewählten Land ein (z. B. ATU12345678) – oder lasse das Feld für Abrechnung mit 19 % USt. leer.',
        },
        { status: 400 },
      );
    }

    // Für steuerfreie Drittlands-Abrechnung (CH/UK/US/...) sind Firma & Anschrift als B2B-Nachweis Pflicht
    const isNonEuExport = billingCountry !== 'DE' && !isEuNonDeCountry(billingCountry);
    if (isNonEuExport && (!billing.company || !billing.street || !billing.city)) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Für steuerfreie B2B-Rechnungen ins Drittland (z. B. Schweiz) bitte Firma, Straße und Ort als Unternehmensnachweis angeben.',
        },
        { status: 400 },
      );
    }

    await saveBrandBillingProfile(sql, brandId, billing);
    const feeBreakdown = calculateBrandTopupBreakdown(amountCents, method, billing);

    // HARD STRIPE-SCHUTZSCHIRM: High-Risk / Restricted Businesses (Krypto, Peptide, CBD, iGaming)
    // duerfen niemals versehentlich ueber das Standard-Stripe-Connect-Konto abgerechnet werden!
    if (brand.billingTier === 'high_risk_custom' || isHighRiskCategory(brand.industryCategory)) {
      const meta = INDUSTRY_CATEGORIES[brand.industryCategory] || INDUSTRY_CATEGORIES.other_high_risk;
      const feePct = Math.round((brand.highRiskFeeBps || meta.defaultFeeBps) / 100);
      return NextResponse.json(
        {
          success: false,
          code: 'high_risk_stripe_blocked',
          industryCategory: brand.industryCategory,
          highRiskFeePercent: feePct,
          error: `Dein Konto ist als Sonderbranche (${meta.shortLabel}) eingestuft. Stripe akzeptiert diese Branche nicht regulär. Die Aufladung erfolgt über SEPA-Vorkasse, High-Risk-PSP oder Sonder-Settlement zu individuellen Sonderkonditionen. Starte direkt im Wallet den kurzen Compliance-Check per Call oder E-Mail.`,
        },
        { status: 403 },
      );
    }

    if (!isStripeConfigured()) {
      return NextResponse.json(
        {
          success: false,
          code: 'stripe_not_configured',
          error:
            'Online-Aufladungen über Stripe Connect werden gerade freigeschaltet. Schreib uns an hi@ugc-vz.de, um dein Kampagnenguthaben sofort per Rechnung zu aktivieren.',
          preview: {
            ...feeBreakdown,
            method,
          },
        },
        { status: 503 },
      );
    }

    const customer = await ensureStripeBrandCustomerAndVirtualIban(sql, brand);

    if (method === 'bank_transfer') {
      if (!isVirtualIbanEnabled() || !customer.virtualIban) {
        return NextResponse.json(
          {
            success: false,
            code: 'virtual_iban_unavailable',
            error:
              'Die automatische Banküberweisung per virtueller DE-IBAN wird bei Stripe gerade noch freigeschaltet. Bitte nutze SEPA-Lastschrift (0 % Aufschlag) oder Karte – für eine klassische Überweisungsrechnung schreib uns kurz an hi@ugc-vz.de.',
          },
          { status: 503 },
        );
      }
      return NextResponse.json({
        success: true,
        method: 'bank_transfer',
        amountCents: feeBreakdown.amountCents,
        surchargeCents: 0,
        surchargeLabel: '',
        vatRateType: feeBreakdown.vatRateType,
        vatCents: feeBreakdown.vatCents,
        totalChargedCents: feeBreakdown.totalChargedCents,
        bankTransfer: {
          iban: customer.virtualIban,
          bic: customer.virtualBic,
          bankName: customer.virtualBankName,
          accountHolder: customer.virtualAccountHolder,
          grossAmountCents: feeBreakdown.totalChargedCents,
          netAmountCents: feeBreakdown.amountCents,
          vatCents: feeBreakdown.vatCents,
          vatRateType: feeBreakdown.vatRateType,
          hint:
            feeBreakdown.vatCents > 0
              ? 'Bitte exakt den Brutto-Gesamtbetrag inkl. 19 % USt. überweisen. Das Netto-Kampagnenguthaben wird automatisch im Wallet gutgeschrieben.'
              : 'Empfängername exakt wie bei Stripe hinterlegt angeben. Gutschrift erfolgt automatisch nach Zahlungseingang.',
        },
      });
    }

    const origin = request.nextUrl.origin;
    const successUrl = returnCampaignPublicId
      ? `${origin}/brand/kampagnen/${encodeURIComponent(returnCampaignPublicId)}?topup=success`
      : `${origin}/brand?topup=success`;
    const cancelUrl = returnCampaignPublicId
      ? `${origin}/brand?topup=cancelled&campaign=${encodeURIComponent(returnCampaignPublicId)}#wallet`
      : `${origin}/brand?topup=cancelled`;
    const checkout = await createBrandCheckoutTopupSession({
      stripeCustomerId: customer.stripeCustomerId,
      brandId,
      amountCents,
      method,
      billing,
      successUrl,
      cancelUrl,
    });

    const topup = await createPendingTopup(sql, {
      brandId,
      amountCents,
      method,
      providerRef: checkout.sessionId,
      billing,
    });

    return NextResponse.json({
      success: true,
      method,
      topupId: topup.id,
      invoiceNumber: topup.invoiceNumber,
      amountCents: topup.amountCents,
      surchargeCents: topup.surchargeCents,
      surchargeLabel: topup.surchargeLabel,
      vatRateType: topup.vatRateType,
      vatCents: topup.vatCents,
      totalChargedCents: topup.totalChargedCents,
      checkoutUrl: checkout.checkoutUrl,
    });
  } catch (err) {
    console.error('Brand topup creation failed', err instanceof Error ? err.message : 'unknown error');
    return NextResponse.json(
      { success: false, error: 'Aufladung konnte gerade nicht gestartet werden.' },
      { status: 500 },
    );
  }
}
