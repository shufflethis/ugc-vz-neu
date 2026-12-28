import Stripe from 'stripe';
import type { getDatabase } from '@/app/lib/database';
import {
  CARD_SURCHARGE_LABEL,
  calculateBrandTopupBreakdown,
  ensureBrandWallet,
  ensureCreatorBalance,
  type BrandBillingProfile,
  type BrandVatRateType,
  type PayInMethod,
  type PayoutSpeed,
  type TaxCountry,
} from '@/app/lib/payments-ledger';

type SqlClient = ReturnType<typeof getDatabase>;

let cachedStripe: Stripe | null = null;

export function isStripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

/**
 * Virtuelle DE-IBAN (EU Bank Transfer / customer_balance) erst freischalten,
 * sobald im Stripe-Dashboard unter Zahlungsmethoden EU/DE Bank Transfer aktiv ist.
 */
export function isVirtualIbanEnabled(): boolean {
  return process.env.STRIPE_VIRTUAL_IBAN_ENABLED === 'true';
}

export function getStripeClient(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    throw new Error('Stripe Connect ist noch nicht konfiguriert (STRIPE_SECRET_KEY fehlt).');
  }
  if (!cachedStripe) {
    cachedStripe = new Stripe(key);
  }
  return cachedStripe;
}

/**
 * Stellt sicher, dass die Marke einen Stripe Customer plus virtuelle DE-IBAN (customer_balance) hat.
 */
export async function ensureStripeBrandCustomerAndVirtualIban(
  sql: SqlClient,
  brand: { id: string; email: string; companyName: string; contactName: string },
): Promise<{
  stripeCustomerId: string;
  virtualIban: string | null;
  virtualBic: string | null;
  virtualBankName: string | null;
  virtualAccountHolder: string | null;
}> {
  const wallet = await ensureBrandWallet(sql, brand.id);
  const stripe = getStripeClient();

  let customerId = wallet.stripeCustomerId;
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: brand.email,
      name: brand.companyName || brand.contactName || brand.email,
      metadata: { ugc_vz_brand_id: brand.id },
    });
    customerId = customer.id;
    await sql.query(
      `UPDATE brand_wallets SET stripe_customer_id = $1, updated_at = now() WHERE brand_id = $2`,
      [customerId, brand.id],
    );
  }

  let virtualIban = wallet.virtualIban;
  let virtualBic = wallet.virtualBic;
  let virtualBankName = wallet.virtualBankName;
  let virtualAccountHolder = wallet.virtualAccountHolder;

  if (!virtualIban) {
    try {
      const instructions = await stripe.customers.createFundingInstructions(customerId, {
        funding_type: 'bank_transfer',
        currency: 'eur',
        bank_transfer: {
          type: 'eu_bank_transfer',
          eu_bank_transfer: { country: 'DE' },
        },
      });
      const financial = instructions.bank_transfer?.financial_addresses?.[0]?.iban;
      if (financial?.iban) {
        virtualIban = financial.iban;
        virtualBic = financial.bic || null;
        virtualBankName = 'Stripe / Virtuelle DE-IBAN';
        virtualAccountHolder = financial.account_holder_name || 'Stripe Payments Europe Ltd.';
        await sql.query(
          `UPDATE brand_wallets
           SET virtual_iban = $1, virtual_bic = $2, virtual_bank_name = $3,
               virtual_account_holder = $4, updated_at = now()
           WHERE brand_id = $5`,
          [virtualIban, virtualBic, virtualBankName, virtualAccountHolder, brand.id],
        );
      }
    } catch (err) {
      console.warn(
        'Stripe virtual IBAN funding instructions unavailable',
        err instanceof Error ? err.message : 'unknown error',
      );
    }
  }

  return {
    stripeCustomerId: customerId,
    virtualIban,
    virtualBic,
    virtualBankName,
    virtualAccountHolder,
  };
}

/**
 * Erzeugt eine Stripe Checkout Session für SEPA-Lastschrift (0 % Gebühr) oder Karte inkl. Apple/Google Pay (+3 % Kartengebühr)
 * zzgl. gesetzlicher Umsatzsteuer je nach Brand-Rechnungsland (DE 19 %, EU B2B Reverse Charge 0 %, Drittland 0 %).
 */
export async function createBrandCheckoutTopupSession(input: {
  stripeCustomerId: string;
  brandId: string;
  amountCents: number;
  method: Exclude<PayInMethod, 'bank_transfer'>;
  billing?: Partial<Pick<BrandBillingProfile, 'country' | 'vatId'>>;
  successUrl: string;
  cancelUrl: string;
}): Promise<{
  sessionId: string;
  checkoutUrl: string;
  surchargeCents: number;
  vatCents: number;
  vatRateType: BrandVatRateType;
  totalChargedCents: number;
}> {
  const stripe = getStripeClient();
  const breakdown = calculateBrandTopupBreakdown(input.amountCents, input.method, input.billing);

  const allowedPaymentMethodTypes: Stripe.Checkout.SessionCreateParams.AllowedPaymentMethodType[] =
    input.method === 'sepa_debit'
      ? ['sepa_debit']
      : input.method === 'paypal'
        ? ['paypal']
        : ['card'];

  const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [
    {
      quantity: 1,
      price_data: {
        currency: 'eur',
        unit_amount: breakdown.amountCents,
        product_data: {
          name: 'UGC VZ Kampagnenguthaben (netto)',
          description: 'Guthaben für geprüfte Creator-Kampagnen (inkl. Servicegebühr, netto)',
        },
      },
    },
  ];

  // Spec 8.9: Kartengebühr 3 % als eigene, klar benannte Zeile ausweisen!
  if (breakdown.surchargeCents > 0) {
    lineItems.push({
      quantity: 1,
      price_data: {
        currency: 'eur',
        unit_amount: breakdown.surchargeCents,
        product_data: {
          name: `${CARD_SURCHARGE_LABEL} (3 %, netto)`,
          description: 'Zahlungsgebühr bei Kartenzahlung (SEPA & Überweisung sind kostenfrei)',
        },
      },
    });
  }

  // Gesetzliche Umsatzsteuer (19 % bei DE bzw. EU ohne gültige USt-IdNr.) als eigene Zeile
  if (breakdown.vatCents > 0) {
    lineItems.push({
      quantity: 1,
      price_data: {
        currency: 'eur',
        unit_amount: breakdown.vatCents,
        product_data: {
          name: `Umsatzsteuer (${breakdown.vatPercent} %)`,
          description: 'Gesetzliche deutsche Umsatzsteuer gemäß § 12 Abs. 1 UStG',
        },
      },
    });
  }

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    customer: input.stripeCustomerId,
    allowed_payment_method_types: allowedPaymentMethodTypes,
    line_items: lineItems,
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    metadata: {
      ugc_vz_brand_id: input.brandId,
      topup_amount_cents: String(breakdown.amountCents),
      topup_surcharge_cents: String(breakdown.surchargeCents),
      topup_vat_cents: String(breakdown.vatCents),
      topup_vat_rate_type: breakdown.vatRateType,
      topup_method: input.method,
    },
  });

  if (!session.url) {
    throw new Error('Stripe Checkout URL konnte nicht erzeugt werden.');
  }

  return {
    sessionId: session.id,
    checkoutUrl: session.url,
    surchargeCents: breakdown.surchargeCents,
    vatCents: breakdown.vatCents,
    vatRateType: breakdown.vatRateType,
    totalChargedCents: breakdown.totalChargedCents,
  };
}

/**
 * Spec 8.8: Stripe Connect Hosted Onboarding (Express / manuelle Auszahlungen) — erst bei erster Auszahlung ausgelöst!
 */
export async function createCreatorOnboardingLink(
  sql: SqlClient,
  input: {
    creatorId: string;
    email: string;
    country: TaxCountry;
    returnUrl: string;
    refreshUrl: string;
  },
): Promise<{ accountId: string; onboardingUrl: string }> {
  const balance = await ensureCreatorBalance(sql, input.creatorId);
  const stripe = getStripeClient();

  let accountId = balance.stripeConnectAccountId;
  if (!accountId) {
    const account = await stripe.accounts.create({
      type: 'express',
      country: input.country,
      email: input.email,
      capabilities: {
        transfers: { requested: true },
      },
      settings: {
        payouts: {
          schedule: { interval: 'manual' },
        },
      },
      metadata: { ugc_vz_creator_id: input.creatorId },
    });
    accountId = account.id;
    await sql.query(
      `UPDATE creator_balances
       SET stripe_connect_account_id = $1, stripe_onboarding_status = 'pending', updated_at = now()
       WHERE creator_id = $2`,
      [accountId, input.creatorId],
    );
  }

  const link = await stripe.accountLinks.create({
    account: accountId,
    refresh_url: input.refreshUrl,
    return_url: input.returnUrl,
    type: 'account_onboarding',
  });

  return { accountId, onboardingUrl: link.url };
}

/**
 * Synchronisiert den Stripe-Connect-KYC-Status eines Creators live von Stripe,
 * damit die Rückkehr von Hosted Onboarding sofort wirkt (auch bei verzögertem Connect-Webhook).
 */
export async function syncCreatorStripeAccountStatus(
  sql: SqlClient,
  creatorId: string,
  stripeConnectAccountId: string,
): Promise<'pending' | 'verified' | 'restricted'> {
  const stripe = getStripeClient();
  const account = await stripe.accounts.retrieve(stripeConnectAccountId);
  const verified = Boolean(account.payouts_enabled && account.details_submitted);
  const status: 'pending' | 'verified' | 'restricted' = verified
    ? 'verified'
    : account.requirements?.disabled_reason
      ? 'restricted'
      : 'pending';
  await sql.query(
    `UPDATE creator_balances
     SET stripe_onboarding_status = $1, updated_at = now()
     WHERE creator_id = $2`,
    [status, creatorId],
  );
  return status;
}

/**
 * Löst eine echte Stripe-Rückerstattung (Teil- oder Voll-Refund) für eine frühere Checkout-Session
 * oder PaymentIntent aus. Unterstützt Idempotency-Key gegen doppelte Erstattungen.
 */
export async function executeStripeTopupRefund(input: {
  refundRequestId: string;
  providerRef: string;
  grossRefundCents: number;
  reasonNote?: string;
}): Promise<{ refundId: string; paymentIntentId: string }> {
  const stripe = getStripeClient();
  let paymentIntentId = input.providerRef;
  if (paymentIntentId.startsWith('cs_')) {
    const session = await stripe.checkout.sessions.retrieve(paymentIntentId);
    paymentIntentId =
      typeof session.payment_intent === 'string'
        ? session.payment_intent
        : session.payment_intent?.id || '';
  }
  if (!paymentIntentId || !paymentIntentId.startsWith('pi_')) {
    throw new Error(
      'Für diese Einzahlung liegt kein direkt erstattbarer Stripe-PaymentIntent vor. Bitte per manueller SEPA-Rücküberweisung erstatten.',
    );
  }
  const refund = await stripe.refunds.create(
    {
      payment_intent: paymentIntentId,
      amount: Math.max(1, Math.round(input.grossRefundCents)),
      reason: 'requested_by_customer',
      metadata: {
        ugc_vz_refund_request_id: input.refundRequestId,
        note: String(input.reasonNote || '').slice(0, 200),
      },
    },
    { idempotencyKey: `ugc-vz-brand-refund-${input.refundRequestId}` },
  );
  return { refundId: refund.id, paymentIntentId };
}

export interface ConnectedPayoutTarget {
  amount: number;
  currency: string;
}

/**
 * Bestimmt Währung und Betrag für den Payout auf dem Connected Account:
 * - Standard (DE/AT oder CH mit EUR-Bankkonto): EUR in Höhe von `fallbackEurCents`.
 * - CH mit CHF-Bankkonto: übernimmt die exakte konvertierte Zielwährung & Netto-Summe
 *   aus der Balance-Transaction der `destination_payment` des Transfers.
 */
export function resolveConnectedPayoutTarget(
  fallbackEurCents: number,
  balanceTx?: { currency?: string | null; net?: number | null } | null,
): ConnectedPayoutTarget {
  const txCurrency = balanceTx?.currency ? String(balanceTx.currency).toLowerCase().trim() : '';
  const txNet = typeof balanceTx?.net === 'number' ? Math.round(balanceTx.net) : 0;
  if (txCurrency && txNet > 0) {
    return { amount: txNet, currency: txCurrency };
  }
  return { amount: Math.max(0, Math.round(fallbackEurCents)), currency: 'eur' };
}

export class CreatorPayoutExecutionError extends Error {
  readonly transferId: string | null;
  readonly transferReversed: boolean;

  constructor(message: string, opts: { transferId: string | null; transferReversed: boolean }) {
    super(message);
    this.name = 'CreatorPayoutExecutionError';
    this.transferId = opts.transferId;
    this.transferReversed = opts.transferReversed;
  }
}

/**
 * Spec 8.5 & 8.8: Separate Charges & Transfers -> Transfer auf Connected Account + manueller Payout (Standard oder Instant).
 * Unterstützt DE/AT (EUR) sowie CH (EUR- oder automatisch in CHF konvertiertes Zielkonto) und
 * macht bei fehlgeschlagenem Payout den Transfer atomar per Reversal rückgängig (Schutz vor Doppel-Auszahlung).
 */
export async function executeCreatorStripePayout(input: {
  payoutId: string;
  creatorId: string;
  stripeConnectAccountId: string;
  netPayoutCents: number;
  payoutSpeed: PayoutSpeed;
  country?: TaxCountry;
}): Promise<{ transferId: string; payoutRef: string; payoutCurrency: string; payoutAmountMinor: number }> {
  const stripe = getStripeClient();

  const transfer = await stripe.transfers.create(
    {
      amount: input.netPayoutCents,
      currency: 'eur',
      destination: input.stripeConnectAccountId,
      metadata: {
        ugc_vz_payout_id: input.payoutId,
        ugc_vz_creator_id: input.creatorId,
      },
    },
    { idempotencyKey: `ugc-vz-transfer-${input.payoutId}` },
  );

  let target: ConnectedPayoutTarget = { amount: input.netPayoutCents, currency: 'eur' };
  if (input.country === 'CH') {
    const destPaymentId =
      typeof transfer.destination_payment === 'string'
        ? transfer.destination_payment
        : transfer.destination_payment?.id;
    if (destPaymentId) {
      try {
        const destCharge = await stripe.charges.retrieve(
          destPaymentId,
          { expand: ['balance_transaction'] },
          { stripeAccount: input.stripeConnectAccountId },
        );
        const bt =
          destCharge.balance_transaction && typeof destCharge.balance_transaction === 'object'
            ? destCharge.balance_transaction
            : null;
        target = resolveConnectedPayoutTarget(input.netPayoutCents, bt);
      } catch (lookupErr) {
        console.warn(
          'CH destination balance_transaction lookup failed, falling back to EUR',
          lookupErr instanceof Error ? lookupErr.message : 'unknown error',
        );
      }
    }
  }

  try {
    const payout = await stripe.payouts.create(
      {
        amount: target.amount,
        currency: target.currency,
        method: input.payoutSpeed === 'instant' && target.currency === 'eur' ? 'instant' : 'standard',
        metadata: {
          ugc_vz_payout_id: input.payoutId,
          ugc_vz_creator_id: input.creatorId,
        },
      },
      {
        stripeAccount: input.stripeConnectAccountId,
        idempotencyKey: `ugc-vz-payout-${input.payoutId}`,
      },
    );

    return {
      transferId: transfer.id,
      payoutRef: payout.id,
      payoutCurrency: target.currency,
      payoutAmountMinor: target.amount,
    };
  } catch (payoutErr) {
    let transferReversed = false;
    try {
      await stripe.transfers.createReversal(
        transfer.id,
        {
          metadata: {
            reason: 'payout_create_failed',
            ugc_vz_payout_id: input.payoutId,
          },
        },
        { idempotencyKey: `ugc-vz-reversal-${input.payoutId}` },
      );
      transferReversed = true;
    } catch (revErr) {
      console.error(
        'CRITICAL: Transfer reversal failed after payout error',
        transfer.id,
        revErr instanceof Error ? revErr.message : 'unknown error',
      );
    }
    throw new CreatorPayoutExecutionError(
      payoutErr instanceof Error ? payoutErr.message : 'Stripe-Auszahlung fehlgeschlagen.',
      { transferId: transfer.id, transferReversed },
    );
  }
}

export function getConfiguredStripeWebhookSecrets(): string[] {
  const raw = [
    process.env.STRIPE_WEBHOOK_SECRET || '',
    process.env.STRIPE_CONNECT_WEBHOOK_SECRET || '',
  ];
  const secrets = raw
    .flatMap((entry) => entry.split(','))
    .map((s) => s.trim())
    .filter(Boolean);
  return Array.from(new Set(secrets));
}

export function constructVerifiedStripeEvent(
  rawBody: string,
  signature: string | null,
): Stripe.Event {
  const secrets = getConfiguredStripeWebhookSecrets();
  if (secrets.length === 0 || !signature) {
    throw new Error('Stripe Webhook Signatur oder Secret fehlt.');
  }
  const stripe = getStripeClient();
  let lastError: unknown;
  for (const secret of secrets) {
    try {
      return stripe.webhooks.constructEvent(rawBody, signature, secret);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('Ungültige Stripe Webhook Signatur.');
}
