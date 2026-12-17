import type { getDatabase } from '@/app/lib/database';

type SqlClient = ReturnType<typeof getDatabase>;

export type PayInMethod =
  | 'sepa_debit'
  | 'bank_transfer'
  | 'card'
  | 'apple_pay'
  | 'google_pay'
  | 'paypal';

export type PayoutSpeed = 'standard' | 'instant';
export type TaxCountry = 'DE' | 'AT' | 'CH';
export type OnboardingStatus = 'not_started' | 'pending' | 'verified' | 'restricted';

export const CARD_SURCHARGE_RATE = 0.03;
export const CARD_SURCHARGE_LABEL = 'Kartengebühr';
export const INSTANT_PAYOUT_FEE_RATE = 0.01;
export const INSTANT_PAYOUT_MIN_CENTS = 40;
export const INSTANT_PAYOUT_MAX_CENTS = 999_900; // 9.999 EUR
export const DEFAULT_CREATOR_MIN_PAYOUT_CENTS = Number(process.env.CREATOR_MIN_PAYOUT_CENTS || 2500);

export interface BrandWalletSnapshot {
  brandId: string;
  stripeCustomerId: string | null;
  virtualIban: string | null;
  virtualBic: string | null;
  virtualBankName: string | null;
  virtualAccountHolder: string | null;
  availableCents: number;
  reservedCents: number;
  currency: 'EUR';
}

export interface CampaignReservationSnapshot {
  campaignId: string;
  brandId: string;
  budgetCapCents: number;
  platformFeeBps: number;
  creatorPoolCapCents: number;
  reservedCents: number;
  releasedCreatorCents: number;
  releasedFeeCents: number;
  status: 'active' | 'closed';
}

export interface CreatorBalanceSnapshot {
  creatorId: string;
  stripeConnectAccountId: string | null;
  stripeOnboardingStatus: OnboardingStatus;
  pendingCents: number;
  availableCents: number;
  paidOutCents: number;
}

export interface CreatorTaxProfile {
  creatorId: string;
  legalName: string;
  country: TaxCountry;
  smallBusiness: boolean;
  taxNumber: string;
  vatId: string;
  taxId: string;
  dateOfBirth: string | null;
  street: string;
  postalCode: string;
  city: string;
  selfBillingAgreedAt: string | null;
}

export interface PayoutPreview {
  amountCents: number;
  platformFeeCents: 0;
  instantFeeCents: number;
  netPayoutCents: number;
  payoutSpeed: PayoutSpeed;
}

/**
 * Spec 8.9: 3 % Kartengebühr auf card/apple_pay/google_pay, 0 % auf sepa_debit & bank_transfer.
 */
export function calculatePayInSurchargeCents(
  amountCents: number,
  method: PayInMethod,
): { surchargeCents: number; surchargeLabel: string; totalChargedCents: number } {
  const safeAmount = Math.max(0, Math.round(amountCents));
  if (method === 'card' || method === 'apple_pay' || method === 'google_pay') {
    const surchargeCents = Math.round(safeAmount * CARD_SURCHARGE_RATE);
    return {
      surchargeCents,
      surchargeLabel: CARD_SURCHARGE_LABEL,
      totalChargedCents: safeAmount + surchargeCents,
    };
  }
  return {
    surchargeCents: 0,
    surchargeLabel: '',
    totalChargedCents: safeAmount,
  };
}

/**
 * Spec 8.8 & 8.9: Creator-Plattformgebühr immer 0 %.
 * Optional Instant Payout (nur DE/AT): 1 % Stripe-Gebühr (min 0,40 €, max 9.999 € Auszahlung).
 */
export function calculateCreatorPayoutPreview(
  amountCents: number,
  payoutSpeed: PayoutSpeed,
  country: TaxCountry = 'DE',
): PayoutPreview {
  const safeAmount = Math.max(0, Math.round(amountCents));
  if (payoutSpeed === 'instant') {
    if (country !== 'DE' && country !== 'AT') {
      throw new Error('Instant Payout ist nur für Bankkonten in Deutschland und Österreich verfügbar.');
    }
    if (safeAmount > INSTANT_PAYOUT_MAX_CENTS) {
      throw new Error('Instant Payout ist bis maximal 9.999,00 € pro Auszahlung möglich.');
    }
    const instantFeeCents = Math.max(
      INSTANT_PAYOUT_MIN_CENTS,
      Math.round(safeAmount * INSTANT_PAYOUT_FEE_RATE),
    );
    const netPayoutCents = safeAmount - instantFeeCents;
    if (netPayoutCents <= 0) {
      throw new Error('Der Betrag ist für eine Instant-Auszahlung zu niedrig.');
    }
    return {
      amountCents: safeAmount,
      platformFeeCents: 0,
      instantFeeCents,
      netPayoutCents,
      payoutSpeed: 'instant',
    };
  }

  return {
    amountCents: safeAmount,
    platformFeeCents: 0,
    instantFeeCents: 0,
    netPayoutCents: safeAmount,
    payoutSpeed: 'standard',
  };
}

/**
 * Spec 8.9 Cent-Aufteilung beim Kampagnenstart:
 * fee = Math.round(budgetCapCents * feeBps / 10000), creatorPool = budgetCapCents - fee.
 */
export function splitBudgetCapCents(budgetCapCents: number, platformFeeBps: number): {
  creatorPoolCapCents: number;
  platformFeeCapCents: number;
} {
  const safeBudget = Math.max(0, Math.round(budgetCapCents));
  const safeBps = Math.max(0, Math.min(5000, Math.round(platformFeeBps)));
  const platformFeeCapCents = Math.round((safeBudget * safeBps) / 10000);
  return {
    creatorPoolCapCents: safeBudget - platformFeeCapCents,
    platformFeeCapCents,
  };
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const GERMAN_DATE_RE = /^(\d{2})\.(\d{2})\.(\d{4})$/;

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

/**
 * Normalisiert Datumswerte (ISO YYYY-MM-DD, deutsches TT.MM.JJJJ oder JS Date)
 * zeitzonenfrei auf `YYYY-MM-DD`. Ungültige Werte/Kalendertage liefern `null`.
 */
export function normalizeIsoDate(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    const y = value.getFullYear();
    const m = value.getMonth() + 1;
    const d = value.getDate();
    if (!isValidCalendarDate(y, m, d)) return null;
    return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  const raw = String(value).trim();
  if (!raw) return null;

  let y: number;
  let m: number;
  let d: number;
  if (ISO_DATE_RE.test(raw)) {
    [y, m, d] = raw.split('-').map(Number);
  } else if (/^\d{4}-\d{2}-\d{2}T/.test(raw)) {
    [y, m, d] = raw.slice(0, 10).split('-').map(Number);
  } else {
    const deMatch = GERMAN_DATE_RE.exec(raw);
    if (!deMatch) return null;
    d = Number(deMatch[1]);
    m = Number(deMatch[2]);
    y = Number(deMatch[3]);
  }
  if (!isValidCalendarDate(y, m, d)) return null;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function validateCreatorTaxProfileForPayout(
  profile: CreatorTaxProfile | null,
): { valid: boolean; missingFields: string[] } {
  if (!profile) {
    return {
      valid: false,
      missingFields: [
        'Vollständiger Name',
        'Anschrift',
        'Geburtsdatum (DAC7)',
        'Steuer-ID (DAC7)',
        'Steuernummer oder USt-IdNr.',
        'Zustimmung zum Gutschriftverfahren',
      ],
    };
  }
  const missing: string[] = [];
  if (!profile.legalName.trim()) missing.push('Vollständiger Name');
  if (!profile.street.trim() || !profile.postalCode.trim() || !profile.city.trim()) {
    missing.push('Vollständige Anschrift');
  }
  if (!normalizeIsoDate(profile.dateOfBirth)) missing.push('Geburtsdatum (DAC7)');
  if (!profile.taxId.trim()) missing.push('Steuer-ID (DAC7)');
  if (profile.country === 'AT' && !profile.vatId.trim()) {
    missing.push('USt-IdNr. (AT Reverse Charge)');
  } else if (!profile.taxNumber.trim() && !profile.vatId.trim()) {
    missing.push('Steuernummer oder USt-IdNr.');
  }
  if (!profile.selfBillingAgreedAt) {
    missing.push('Zustimmung zum Gutschriftverfahren (§ 14 Abs. 2 UStG)');
  }
  return { valid: missing.length === 0, missingFields: missing };
}

export async function ensureBrandWallet(sql: SqlClient, brandId: string): Promise<BrandWalletSnapshot> {
  await sql.query(
    `INSERT INTO brand_wallets (brand_id) VALUES ($1) ON CONFLICT (brand_id) DO NOTHING`,
    [brandId],
  );
  const [row] = await sql.query(
    `SELECT brand_id, stripe_customer_id, virtual_iban, virtual_bic, virtual_bank_name,
            virtual_account_holder, available_cents, reserved_cents, currency
     FROM brand_wallets WHERE brand_id = $1`,
    [brandId],
  );
  return {
    brandId: String(row.brand_id),
    stripeCustomerId: row.stripe_customer_id ? String(row.stripe_customer_id) : null,
    virtualIban: row.virtual_iban ? String(row.virtual_iban) : null,
    virtualBic: row.virtual_bic ? String(row.virtual_bic) : null,
    virtualBankName: row.virtual_bank_name ? String(row.virtual_bank_name) : null,
    virtualAccountHolder: row.virtual_account_holder ? String(row.virtual_account_holder) : null,
    availableCents: Number(row.available_cents || 0),
    reservedCents: Number(row.reserved_cents || 0),
    currency: 'EUR',
  };
}

export async function recordWebhookEventOnce(
  sql: SqlClient,
  eventId: string,
  eventType: string,
): Promise<boolean> {
  const rows = await sql.query(
    `INSERT INTO stripe_webhook_events (event_id, event_type)
     VALUES ($1, $2)
     ON CONFLICT (event_id) DO NOTHING
     RETURNING event_id`,
    [eventId, eventType],
  );
  return rows.length > 0;
}

export async function createPendingTopup(
  sql: SqlClient,
  input: {
    brandId: string;
    amountCents: number;
    method: PayInMethod;
    providerRef: string;
  },
): Promise<{
  id: string;
  amountCents: number;
  surchargeCents: number;
  surchargeLabel: string;
  totalChargedCents: number;
  invoiceNumber: string;
}> {
  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) {
    throw new Error('Aufladebetrag muss eine positive Ganzzahl in Cent sein.');
  }
  await ensureBrandWallet(sql, input.brandId);
  const { surchargeCents, surchargeLabel, totalChargedCents } = calculatePayInSurchargeCents(
    input.amountCents,
    input.method,
  );
  const year = new Date().getFullYear();
  const suffix = Math.floor(100000 + Math.random() * 900000);
  const invoiceNumber = `RE-${year}-${suffix}`;

  const [row] = await sql.query(
    `INSERT INTO wallet_topups (
       brand_id, amount_cents, surcharge_cents, surcharge_label, total_charged_cents,
       method, provider_ref, status, invoice_number
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending', $8)
     RETURNING id, amount_cents, surcharge_cents, surcharge_label, total_charged_cents, invoice_number`,
    [
      input.brandId,
      input.amountCents,
      surchargeCents,
      surchargeLabel,
      totalChargedCents,
      input.method,
      input.providerRef,
      invoiceNumber,
    ],
  );
  return {
    id: String(row.id),
    amountCents: Number(row.amount_cents),
    surchargeCents: Number(row.surcharge_cents),
    surchargeLabel: String(row.surcharge_label || ''),
    totalChargedCents: Number(row.total_charged_cents),
    invoiceNumber: String(row.invoice_number),
  };
}

/**
 * Idempotentes Gutschreiben eines Top-ups im Brand-Wallet nach Stripe Webhook payment_intent.succeeded / checkout.session.completed / customer_balance.
 */
export async function settleTopupIdempotently(
  sql: SqlClient,
  input: {
    providerRef: string;
    brandId?: string;
    amountCents?: number;
    method?: PayInMethod;
  },
): Promise<{ settledNow: boolean; brandId: string; creditedCents: number }> {
  // 1. Versuche bestehendes pending Top-up atomar auf succeeded zu setzen
  const updated = await sql.query(
    `UPDATE wallet_topups
     SET status = 'succeeded', settled_at = now()
     WHERE provider_ref = $1 AND status = 'pending'
     RETURNING brand_id, amount_cents`,
    [input.providerRef],
  );

  if (updated.length > 0) {
    const brandId = String(updated[0].brand_id);
    const amountCents = Number(updated[0].amount_cents);
    await ensureBrandWallet(sql, brandId);
    await sql.query(
      `UPDATE brand_wallets
       SET available_cents = available_cents + $1, updated_at = now()
       WHERE brand_id = $2`,
      [amountCents, brandId],
    );
    return { settledNow: true, brandId, creditedCents: amountCents };
  }

  // Prüfe, ob providerRef bereits existiert (z. B. doppelter Webhook!)
  const existing = await sql.query(
    `SELECT brand_id, status, amount_cents FROM wallet_topups WHERE provider_ref = $1 LIMIT 1`,
    [input.providerRef],
  );
  if (existing.length > 0) {
    return {
      settledNow: false,
      brandId: String(existing[0].brand_id),
      creditedCents: 0,
    };
  }

  // 2. Direkter Eingang (z. B. Überweisung auf virtuelle DE-IBAN via Stripe customer_balance)
  if (!input.brandId || !input.amountCents || input.amountCents <= 0) {
    throw new Error('Unbekannte providerRef ohne brandId/amountCents.');
  }
  const method = input.method || 'bank_transfer';
  const { surchargeCents, surchargeLabel, totalChargedCents } = calculatePayInSurchargeCents(
    input.amountCents,
    method,
  );
  const year = new Date().getFullYear();
  const suffix = Math.floor(100000 + Math.random() * 900000);
  const invoiceNumber = `RE-${year}-${suffix}`;

  const inserted = await sql.query(
    `INSERT INTO wallet_topups (
       brand_id, amount_cents, surcharge_cents, surcharge_label, total_charged_cents,
       method, provider_ref, status, invoice_number, settled_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'succeeded', $8, now())
     ON CONFLICT (provider_ref) DO NOTHING
     RETURNING brand_id, amount_cents`,
    [
      input.brandId,
      input.amountCents,
      surchargeCents,
      surchargeLabel,
      totalChargedCents,
      method,
      input.providerRef,
      invoiceNumber,
    ],
  );

  if (inserted.length === 0) {
    return { settledNow: false, brandId: input.brandId, creditedCents: 0 };
  }

  await ensureBrandWallet(sql, input.brandId);
  await sql.query(
    `UPDATE brand_wallets
     SET available_cents = available_cents + $1, updated_at = now()
     WHERE brand_id = $2`,
    [input.amountCents, input.brandId],
  );

  return { settledNow: true, brandId: input.brandId, creditedCents: input.amountCents };
}

/**
 * Spec 8.5 Invariante: Kampagne startet nur, wenn brand_wallet.available_cents >= budget_cap_cents.
 * Atomare Abbuchung von available_cents -> reserved_cents.
 */
export async function reserveCampaignBudget(
  sql: SqlClient,
  input: {
    brandId: string;
    campaignId: string;
    budgetCapCents: number;
    platformFeeBps: number;
  },
): Promise<CampaignReservationSnapshot> {
  if (!Number.isInteger(input.budgetCapCents) || input.budgetCapCents <= 0) {
    throw new Error('budget_cap_cents muss größer als 0 sein.');
  }

  await ensureBrandWallet(sql, input.brandId);

  // Prüfe, ob bereits reserviert (idempotent)
  const existing = await sql.query(
    `SELECT campaign_id, brand_id, budget_cap_cents, platform_fee_bps, creator_pool_cap_cents,
            reserved_cents, released_creator_cents, released_fee_cents, status
     FROM campaign_reservations WHERE campaign_id = $1 LIMIT 1`,
    [input.campaignId],
  );
  if (existing.length > 0) {
    const r = existing[0];
    return {
      campaignId: String(r.campaign_id),
      brandId: String(r.brand_id),
      budgetCapCents: Number(r.budget_cap_cents),
      platformFeeBps: Number(r.platform_fee_bps),
      creatorPoolCapCents: Number(r.creator_pool_cap_cents),
      reservedCents: Number(r.reserved_cents),
      releasedCreatorCents: Number(r.released_creator_cents),
      releasedFeeCents: Number(r.released_fee_cents),
      status: String(r.status) as 'active' | 'closed',
    };
  }

  // Atomarer Guard: available_cents >= budget_cap_cents
  const debited = await sql.query(
    `UPDATE brand_wallets
     SET available_cents = available_cents - $1,
         reserved_cents = reserved_cents + $1,
         updated_at = now()
     WHERE brand_id = $2 AND available_cents >= $1
     RETURNING brand_id`,
    [input.budgetCapCents, input.brandId],
  );

  if (debited.length === 0) {
    throw new Error('Nicht genügend verfügbares Guthaben im Marken-Wallet für diese Budget-Obergrenze.');
  }

  const { creatorPoolCapCents } = splitBudgetCapCents(input.budgetCapCents, input.platformFeeBps);

  const [created] = await sql.query(
    `INSERT INTO campaign_reservations (
       campaign_id, brand_id, budget_cap_cents, platform_fee_bps,
       creator_pool_cap_cents, reserved_cents, status
     ) VALUES ($1, $2, $3, $4, $5, $3, 'active')
     RETURNING campaign_id, brand_id, budget_cap_cents, platform_fee_bps, creator_pool_cap_cents,
               reserved_cents, released_creator_cents, released_fee_cents, status`,
    [input.campaignId, input.brandId, input.budgetCapCents, input.platformFeeBps, creatorPoolCapCents],
  );

  return {
    campaignId: String(created.campaign_id),
    brandId: String(created.brand_id),
    budgetCapCents: Number(created.budget_cap_cents),
    platformFeeBps: Number(created.platform_fee_bps),
    creatorPoolCapCents: Number(created.creator_pool_cap_cents),
    reservedCents: Number(created.reserved_cents),
    releasedCreatorCents: Number(created.released_creator_cents),
    releasedFeeCents: Number(created.released_fee_cents),
    status: String(created.status) as 'active' | 'closed',
  };
}

/**
 * Spec 8.5 & 8.7 Concurrency-sichere Freigabe einer geprüften Submission:
 * - counted_thousands = floor(viewsAtCutoff / 1000)
 * - Atomares Row-Locking auf campaign_reservations garantiert:
 *   released_creator_cents <= creator_pool_cap_cents UND
 *   released_creator_cents + released_fee_cents <= budget_cap_cents — selbst bei 5+ gleichzeitigen Requests!
 */
export async function settleCountedSubmission(
  sql: SqlClient,
  input: {
    campaignId: string;
    submissionId: string;
    creatorId: string;
    viewsAtCutoff: number;
    ratePer1000Cents: number;
    maxPayoutPerCreatorCents?: number | null;
    reviewNote?: string;
  },
): Promise<{
  settledNow: boolean;
  countedThousands: number;
  grantedCreatorCents: number;
  grantedFeeCents: number;
  remainingReservedCents: number;
}> {
  const safeViews = Math.max(0, Math.floor(input.viewsAtCutoff));
  const countedThousands = Math.floor(safeViews / 1000);
  const requestedCreatorCents = countedThousands * Math.max(0, Math.round(input.ratePer1000Cents));

  let maxCreatorCapCents: number | null =
    input.maxPayoutPerCreatorCents != null
    && Number.isFinite(Number(input.maxPayoutPerCreatorCents))
    && Number(input.maxPayoutPerCreatorCents) > 0
      ? Math.round(Number(input.maxPayoutPerCreatorCents))
      : null;

  if (input.maxPayoutPerCreatorCents === undefined) {
    try {
      const [campCapRow] = await sql.query(
        `SELECT max_payout_per_creator_cents FROM brand_campaigns WHERE id = $1 LIMIT 1`,
        [input.campaignId],
      );
      if (
        campCapRow?.max_payout_per_creator_cents != null
        && Number.isFinite(Number(campCapRow.max_payout_per_creator_cents))
        && Number(campCapRow.max_payout_per_creator_cents) > 0
      ) {
        maxCreatorCapCents = Math.round(Number(campCapRow.max_payout_per_creator_cents));
      }
    } catch (capErr: unknown) {
      const code = (capErr as { code?: string } | null)?.code;
      if (code !== '42703') throw capErr;
    }
  }

  // 1. Idempotenz-Lock auf submission_id
  const claim = await sql.query(
    `INSERT INTO submission_settlements (
       submission_id, campaign_id, creator_id, views_at_cutoff, counted_thousands,
       rate_per_1000_cents, amount_cents, platform_fee_cents, status, review_note
     ) VALUES ($1, $2, $3, $4, $5, $6, 0, 0, 'in_review', $7)
     ON CONFLICT (submission_id) DO NOTHING
     RETURNING id`,
    [
      input.submissionId,
      input.campaignId,
      input.creatorId,
      safeViews,
      countedThousands,
      Math.max(0, Math.round(input.ratePer1000Cents)),
      input.reviewNote || '',
    ],
  );

  if (claim.length === 0) {
    const [existing] = await sql.query(
      `SELECT counted_thousands, amount_cents, platform_fee_cents FROM submission_settlements WHERE submission_id = $1`,
      [input.submissionId],
    );
    const [resRow] = await sql.query(
      `SELECT reserved_cents FROM campaign_reservations WHERE campaign_id = $1`,
      [input.campaignId],
    );
    return {
      settledNow: false,
      countedThousands: Number(existing?.counted_thousands || 0),
      grantedCreatorCents: Number(existing?.amount_cents || 0),
      grantedFeeCents: Number(existing?.platform_fee_cents || 0),
      remainingReservedCents: Number(resRow?.reserved_cents || 0),
    };
  }

  // 2. Atomare Buchung gegen campaign_reservations + Finalisierung von submission_settlements in einer Transaktion.
  //    PostgreSQL serialisiert Schreibzugriffe auf dieselbe campaign_reservations-Zeile und prueft dabei
  //    sowohl creator_pool_cap_cents als auch den Pro-Creator-Deckel (max_payout_per_creator_cents).
  const effectiveRequestedExpr = `CASE
    WHEN $4::bigint IS NULL THEN $1::bigint
    ELSE LEAST(
      $1::bigint,
      GREATEST(
        0::bigint,
        $4::bigint - COALESCE(
          (
            SELECT SUM(ss.amount_cents)::bigint
            FROM submission_settlements ss
            WHERE ss.campaign_id = campaign_reservations.campaign_id
              AND ss.creator_id = $3::uuid
              AND ss.status = 'counted'
              AND ss.submission_id <> $5::uuid
          ),
          0::bigint
        )
      )
    )
  END`;
  const deltaCreatorExpr = `LEAST(${effectiveRequestedExpr}, GREATEST(0::bigint, creator_pool_cap_cents - released_creator_cents))`;
  const targetFeeExpr = `LEAST(
    budget_cap_cents - (released_creator_cents + ${deltaCreatorExpr}),
    COALESCE(
      ROUND(
        (released_creator_cents + ${deltaCreatorExpr})::numeric
        * platform_fee_bps::numeric
        / NULLIF(10000 - platform_fee_bps, 0)
      )::bigint,
      0::bigint
    )
  )`;

  const updatedRes = await sql.query(
    `WITH updated_res AS (
       UPDATE campaign_reservations
       SET
         last_delta_creator_cents = ${deltaCreatorExpr},
         last_delta_fee_cents = ${targetFeeExpr} - released_fee_cents,
         released_creator_cents = released_creator_cents + ${deltaCreatorExpr},
         released_fee_cents = ${targetFeeExpr},
         reserved_cents = GREATEST(
           0::bigint,
           budget_cap_cents
           - (released_creator_cents + ${deltaCreatorExpr})
           - ${targetFeeExpr}
         )
       WHERE campaign_id = $2 AND status = 'active'
       RETURNING brand_id, last_delta_creator_cents, last_delta_fee_cents, reserved_cents
     ),
     finalized_sub AS (
       UPDATE submission_settlements
       SET amount_cents = updated_res.last_delta_creator_cents,
           platform_fee_cents = updated_res.last_delta_fee_cents,
           status = 'counted',
           settled_at = now()
       FROM updated_res
       WHERE submission_settlements.submission_id = $5::uuid
       RETURNING submission_settlements.submission_id
     )
     SELECT updated_res.brand_id,
            updated_res.last_delta_creator_cents,
            updated_res.last_delta_fee_cents,
            updated_res.reserved_cents
     FROM updated_res
     JOIN finalized_sub ON true`,
    [requestedCreatorCents, input.campaignId, input.creatorId, maxCreatorCapCents, input.submissionId],
  );

  if (updatedRes.length === 0) {
    await sql.query(`DELETE FROM submission_settlements WHERE submission_id = $1`, [input.submissionId]);
    throw new Error('Keine aktive Budget-Reservierung für diese Kampagne gefunden.');
  }

  const brandId = String(updatedRes[0].brand_id);
  const grantedCreatorCents = Math.max(0, Number(updatedRes[0].last_delta_creator_cents || 0));
  const grantedFeeCents = Math.max(0, Number(updatedRes[0].last_delta_fee_cents || 0));
  const remainingReservedCents = Number(updatedRes[0].reserved_cents || 0);
  const totalReleasedDelta = grantedCreatorCents + grantedFeeCents;

  // 3. Reduziere brand_wallets.reserved_cents und schreibe creator_balances.available_cents gut
  if (totalReleasedDelta > 0) {
    await sql.query(
      `UPDATE brand_wallets
       SET reserved_cents = GREATEST(0, reserved_cents - $1), updated_at = now()
       WHERE brand_id = $2`,
      [totalReleasedDelta, brandId],
    );
  }

  if (grantedCreatorCents > 0) {
    await sql.query(
      `INSERT INTO creator_balances (creator_id, available_cents)
       VALUES ($1, $2)
       ON CONFLICT (creator_id) DO UPDATE
         SET available_cents = creator_balances.available_cents + EXCLUDED.available_cents,
             updated_at = now()`,
      [input.creatorId, grantedCreatorCents],
    );
  }

  return {
    settledNow: true,
    countedThousands,
    grantedCreatorCents,
    grantedFeeCents,
    remainingReservedCents,
  };
}

/**
 * Spec 8.5 Schritt "close": Ungenutztes Restreservat fließt atomar zurück in brand_wallets.available_cents.
 */
export async function closeCampaignReservation(
  sql: SqlClient,
  campaignId: string,
): Promise<{ closedNow: boolean; brandId: string; returnedCents: number }> {
  const closed = await sql.query(
    `UPDATE campaign_reservations
     SET status = 'closed',
         closed_at = now(),
         last_delta_creator_cents = reserved_cents,
         reserved_cents = 0
     WHERE campaign_id = $1 AND status = 'active'
     RETURNING brand_id, last_delta_creator_cents`,
    [campaignId],
  );

  if (closed.length === 0) {
    const [existing] = await sql.query(
      `SELECT brand_id FROM campaign_reservations WHERE campaign_id = $1 LIMIT 1`,
      [campaignId],
    );
    return {
      closedNow: false,
      brandId: existing ? String(existing.brand_id) : '',
      returnedCents: 0,
    };
  }

  const brandId = String(closed[0].brand_id);
  const returnedCents = Math.max(0, Number(closed[0].last_delta_creator_cents || 0));

  if (returnedCents > 0) {
    await sql.query(
      `UPDATE brand_wallets
       SET reserved_cents = GREATEST(0, reserved_cents - $1),
           available_cents = available_cents + $1,
           updated_at = now()
       WHERE brand_id = $2`,
      [returnedCents, brandId],
    );
  }

  return { closedNow: true, brandId, returnedCents };
}

export async function ensureCreatorBalance(
  sql: SqlClient,
  creatorId: string,
): Promise<CreatorBalanceSnapshot> {
  await sql.query(
    `INSERT INTO creator_balances (creator_id) VALUES ($1) ON CONFLICT (creator_id) DO NOTHING`,
    [creatorId],
  );
  const [row] = await sql.query(
    `SELECT creator_id, stripe_connect_account_id, stripe_onboarding_status,
            pending_cents, available_cents, paid_out_cents
     FROM creator_balances WHERE creator_id = $1`,
    [creatorId],
  );
  return {
    creatorId: String(row.creator_id),
    stripeConnectAccountId: row.stripe_connect_account_id ? String(row.stripe_connect_account_id) : null,
    stripeOnboardingStatus: String(row.stripe_onboarding_status || 'not_started') as OnboardingStatus,
    pendingCents: Number(row.pending_cents || 0),
    availableCents: Number(row.available_cents || 0),
    paidOutCents: Number(row.paid_out_cents || 0),
  };
}

export async function getCreatorTaxProfile(
  sql: SqlClient,
  creatorId: string,
): Promise<CreatorTaxProfile | null> {
  const [row] = await sql.query(
    `SELECT creator_id, legal_name, country, small_business, tax_number, vat_id,
            tax_id, to_char(date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
            street, postal_code, city, self_billing_agreed_at
     FROM creator_tax_profiles WHERE creator_id = $1 LIMIT 1`,
    [creatorId],
  );
  if (!row) return null;
  return {
    creatorId: String(row.creator_id),
    legalName: String(row.legal_name || ''),
    country: (String(row.country || 'DE') as TaxCountry),
    smallBusiness: Boolean(row.small_business),
    taxNumber: String(row.tax_number || ''),
    vatId: String(row.vat_id || ''),
    taxId: String(row.tax_id || ''),
    dateOfBirth: normalizeIsoDate(row.date_of_birth),
    street: String(row.street || ''),
    postalCode: String(row.postal_code || ''),
    city: String(row.city || ''),
    selfBillingAgreedAt: row.self_billing_agreed_at ? new Date(String(row.self_billing_agreed_at)).toISOString() : null,
  };
}

export async function upsertCreatorTaxProfile(
  sql: SqlClient,
  input: Omit<CreatorTaxProfile, 'selfBillingAgreedAt'> & { agreeSelfBilling?: boolean },
): Promise<CreatorTaxProfile> {
  const country: TaxCountry = ['DE', 'AT', 'CH'].includes(input.country) ? input.country : 'DE';
  await sql.query(
    `INSERT INTO creator_tax_profiles (
       creator_id, legal_name, country, small_business, tax_number, vat_id,
       tax_id, date_of_birth, street, postal_code, city, self_billing_agreed_at, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, $9, $10, $11, CASE WHEN $12 THEN now() ELSE NULL END, now())
     ON CONFLICT (creator_id) DO UPDATE SET
       legal_name = EXCLUDED.legal_name,
       country = EXCLUDED.country,
       small_business = EXCLUDED.small_business,
       tax_number = EXCLUDED.tax_number,
       vat_id = EXCLUDED.vat_id,
       tax_id = EXCLUDED.tax_id,
       date_of_birth = EXCLUDED.date_of_birth,
       street = EXCLUDED.street,
       postal_code = EXCLUDED.postal_code,
       city = EXCLUDED.city,
       self_billing_agreed_at = COALESCE(creator_tax_profiles.self_billing_agreed_at, EXCLUDED.self_billing_agreed_at),
       updated_at = now()`,
    [
      input.creatorId,
      input.legalName.trim().slice(0, 160),
      country,
      Boolean(input.smallBusiness),
      input.taxNumber.trim().slice(0, 60),
      input.vatId.trim().slice(0, 40),
      input.taxId.trim().slice(0, 40),
      normalizeIsoDate(input.dateOfBirth),
      input.street.trim().slice(0, 160),
      input.postalCode.trim().slice(0, 20),
      input.city.trim().slice(0, 120),
      Boolean(input.agreeSelfBilling),
    ],
  );
  const updated = await getCreatorTaxProfile(sql, input.creatorId);
  if (!updated) throw new Error('Steuerprofil konnte nicht gespeichert werden.');
  return updated;
}

/**
 * Spec 8.5 & 8.8 Guardrails vor jeder Creator-Auszahlung:
 * 1. KYC verifiziert (`stripe_onboarding_status === 'verified'`)
 * 2. DAC7- & UStG-Steuerprofil vollständig inkl. Self-Billing-Zustimmung
 * 3. Mindestauszahlungsbetrag erreicht
 * 4. available_cents >= amountCents (atomar abgebucht!)
 * 5. Creator-Plattformgebühr immer 0 Cent!
 */
export async function reserveCreatorPayout(
  sql: SqlClient,
  input: {
    creatorId: string;
    amountCents: number;
    payoutSpeed?: PayoutSpeed;
    minPayoutCents?: number;
  },
): Promise<{
  payoutId: string;
  preview: PayoutPreview;
  stripeConnectAccountId: string;
  taxProfile: CreatorTaxProfile;
}> {
  const minCents = input.minPayoutCents ?? DEFAULT_CREATOR_MIN_PAYOUT_CENTS;
  if (!Number.isInteger(input.amountCents) || input.amountCents < minCents) {
    throw new Error(
      `Der Mindestauszahlungsbetrag beträgt ${(minCents / 100).toLocaleString('de-DE', { minimumFractionDigits: 2 })} €.`,
    );
  }

  const balance = await ensureCreatorBalance(sql, input.creatorId);
  if (balance.stripeOnboardingStatus !== 'verified' || !balance.stripeConnectAccountId) {
    throw new Error('Bitte schließe zuerst die Auszahlungs-Verifizierung (KYC) bei Stripe ab.');
  }

  const taxProfile = await getCreatorTaxProfile(sql, input.creatorId);
  const taxValidation = validateCreatorTaxProfileForPayout(taxProfile);
  if (!taxValidation.valid || !taxProfile) {
    throw new Error(`Steuerprofil unvollständig: ${taxValidation.missingFields.join(', ')}.`);
  }

  const preview = calculateCreatorPayoutPreview(
    input.amountCents,
    input.payoutSpeed || 'standard',
    taxProfile.country,
  );

  // Atomarer Abzug von available_cents -> pending_cents
  const debited = await sql.query(
    `UPDATE creator_balances
     SET available_cents = available_cents - $1,
         pending_cents = pending_cents + $1,
         updated_at = now()
     WHERE creator_id = $2 AND available_cents >= $1
     RETURNING creator_id`,
    [preview.amountCents, input.creatorId],
  );
  if (debited.length === 0) {
    throw new Error('Dein auszahlbares Guthaben reicht für diesen Betrag nicht aus.');
  }

  const [payout] = await sql.query(
    `INSERT INTO creator_payouts (
       creator_id, amount_cents, platform_fee_cents, instant_fee_cents,
       net_payout_cents, payout_speed, status
     ) VALUES ($1, $2, 0, $3, $4, $5, 'requested')
     RETURNING id`,
    [
      input.creatorId,
      preview.amountCents,
      preview.instantFeeCents,
      preview.netPayoutCents,
      preview.payoutSpeed,
    ],
  );

  return {
    payoutId: String(payout.id),
    preview,
    stripeConnectAccountId: balance.stripeConnectAccountId,
    taxProfile,
  };
}

export async function finalizeCreatorPayoutPaid(
  sql: SqlClient,
  input: {
    payoutId: string;
    providerTransferRef?: string;
    providerPayoutRef?: string;
  },
): Promise<{ transitionedNow: boolean; creatorId: string; amountCents: number }> {
  const updated = await sql.query(
    `UPDATE creator_payouts
     SET status = 'paid',
         paid_at = now(),
         provider_transfer_ref = COALESCE($2, provider_transfer_ref),
         provider_payout_ref = COALESCE($3, provider_payout_ref)
     WHERE id = $1 AND status IN ('requested', 'processing')
     RETURNING creator_id, amount_cents`,
    [input.payoutId, input.providerTransferRef || null, input.providerPayoutRef || null],
  );

  if (updated.length === 0) {
    const [existing] = await sql.query(
      `SELECT creator_id, amount_cents FROM creator_payouts WHERE id = $1 LIMIT 1`,
      [input.payoutId],
    );
    return {
      transitionedNow: false,
      creatorId: existing ? String(existing.creator_id) : '',
      amountCents: existing ? Number(existing.amount_cents) : 0,
    };
  }

  const creatorId = String(updated[0].creator_id);
  const amountCents = Number(updated[0].amount_cents);

  await sql.query(
    `UPDATE creator_balances
     SET pending_cents = GREATEST(0, pending_cents - $1),
         paid_out_cents = paid_out_cents + $1,
         updated_at = now()
     WHERE creator_id = $2`,
    [amountCents, creatorId],
  );

  return { transitionedNow: true, creatorId, amountCents };
}

export async function revertCreatorPayoutFailed(
  sql: SqlClient,
  payoutId: string,
): Promise<boolean> {
  const updated = await sql.query(
    `UPDATE creator_payouts
     SET status = 'failed'
     WHERE id = $1 AND status IN ('requested', 'processing')
     RETURNING creator_id, amount_cents`,
    [payoutId],
  );
  if (updated.length === 0) return false;
  const creatorId = String(updated[0].creator_id);
  const amountCents = Number(updated[0].amount_cents);
  await sql.query(
    `UPDATE creator_balances
     SET pending_cents = GREATEST(0, pending_cents - $1),
         available_cents = available_cents + $1,
         updated_at = now()
     WHERE creator_id = $2`,
    [amountCents, creatorId],
  );
  return true;
}

/* ============================================================================
 * PAY-PER-VIDEO FIXED ESCROW SETTLEMENT & AFFILIATE / KICKBACK LEDGER (Mig 026)
 * ============================================================================ */

export interface FixedVideoSettlementResult {
  settledNow: boolean;
  grantedCreatorCents: number;
  grantedFeeCents: number;
  fundingSource: 'reservation' | 'wallet' | 'already_settled';
  remainingReservedCents: number;
}

/**
 * Concurrency-sichere und idempotente Freigabe eines Fixpreis-Videos (Pay-per-Video / Hybrid):
 * - Creator erhaelt 100 % von fixedAmountCents (0 % Creator-Gebuehr).
 * - Deckung erfolgt primaer aus einer aktiven campaign_reservations (gesichertes Kampagnenbudget);
 *   falls keine Reservierung besteht, atomar direkt aus brand_wallets.available_cents (fail-closed).
 */
export async function settleFixedVideoSubmission(
  sql: SqlClient,
  input: {
    brandId: string;
    campaignId: string;
    submissionId: string;
    creatorId: string;
    fixedAmountCents: number;
    platformFeeBps?: number;
    reviewNote?: string;
  },
): Promise<FixedVideoSettlementResult> {
  const safeFixedCents = Math.max(0, Math.round(input.fixedAmountCents));
  const feeBps = Math.max(0, Math.min(5000, Math.round(input.platformFeeBps ?? 1500)));
  if (safeFixedCents <= 0) {
    return {
      settledNow: false,
      grantedCreatorCents: 0,
      grantedFeeCents: 0,
      fundingSource: 'already_settled',
      remainingReservedCents: 0,
    };
  }

  // 1. Idempotenz-Lock auf submission_id
  const claim = await sql.query(
    `INSERT INTO submission_settlements (
       submission_id, campaign_id, creator_id, views_at_cutoff, counted_thousands,
       rate_per_1000_cents, amount_cents, platform_fee_cents, status, review_note,
       settlement_mode, fixed_amount_cents
     ) VALUES ($1, $2, $3, 0, 0, 0, 0, 0, 'in_review', $4, 'fixed_video', $5)
     ON CONFLICT (submission_id) DO NOTHING
     RETURNING id`,
    [input.submissionId, input.campaignId, input.creatorId, input.reviewNote || '', safeFixedCents],
  );

  if (claim.length === 0) {
    const [existing] = await sql.query(
      `SELECT amount_cents, platform_fee_cents FROM submission_settlements WHERE submission_id = $1`,
      [input.submissionId],
    );
    const [resRow] = await sql.query(
      `SELECT reserved_cents FROM campaign_reservations WHERE campaign_id = $1`,
      [input.campaignId],
    );
    return {
      settledNow: false,
      grantedCreatorCents: Number(existing?.amount_cents || 0),
      grantedFeeCents: Number(existing?.platform_fee_cents || 0),
      fundingSource: 'already_settled',
      remainingReservedCents: Number(resRow?.reserved_cents || 0),
    };
  }

  // 2a. Versuche Deckung aus aktiver campaign_reservations (Escrow)
  const updatedRes = await sql.query(
    `UPDATE campaign_reservations
     SET
       last_delta_creator_cents = LEAST($1::bigint, GREATEST(0::bigint, creator_pool_cap_cents - released_creator_cents)),
       last_delta_fee_cents = LEAST(
         budget_cap_cents - (released_creator_cents + LEAST($1::bigint, GREATEST(0::bigint, creator_pool_cap_cents - released_creator_cents))),
         COALESCE(
           ROUND(
             (released_creator_cents + LEAST($1::bigint, GREATEST(0::bigint, creator_pool_cap_cents - released_creator_cents)))::numeric
             * platform_fee_bps::numeric
             / NULLIF(10000 - platform_fee_bps, 0)
           )::bigint,
           0::bigint
         )
       ) - released_fee_cents,
       released_creator_cents = released_creator_cents + LEAST($1::bigint, GREATEST(0::bigint, creator_pool_cap_cents - released_creator_cents)),
       released_fee_cents = LEAST(
         budget_cap_cents - (released_creator_cents + LEAST($1::bigint, GREATEST(0::bigint, creator_pool_cap_cents - released_creator_cents))),
         COALESCE(
           ROUND(
             (released_creator_cents + LEAST($1::bigint, GREATEST(0::bigint, creator_pool_cap_cents - released_creator_cents)))::numeric
             * platform_fee_bps::numeric
             / NULLIF(10000 - platform_fee_bps, 0)
           )::bigint,
           0::bigint
         )
       ),
       reserved_cents = GREATEST(
         0::bigint,
         budget_cap_cents
         - (released_creator_cents + LEAST($1::bigint, GREATEST(0::bigint, creator_pool_cap_cents - released_creator_cents)))
         - LEAST(
             budget_cap_cents - (released_creator_cents + LEAST($1::bigint, GREATEST(0::bigint, creator_pool_cap_cents - released_creator_cents))),
             COALESCE(
               ROUND(
                 (released_creator_cents + LEAST($1::bigint, GREATEST(0::bigint, creator_pool_cap_cents - released_creator_cents)))::numeric
                 * platform_fee_bps::numeric
                 / NULLIF(10000 - platform_fee_bps, 0)
               )::bigint,
               0::bigint
             )
           )
       )
     WHERE campaign_id = $2 AND status = 'active'
       AND (creator_pool_cap_cents - released_creator_cents) >= $1::bigint
     RETURNING brand_id, last_delta_creator_cents, last_delta_fee_cents, reserved_cents`,
    [safeFixedCents, input.campaignId],
  );

  let grantedCreatorCents = 0;
  let grantedFeeCents = 0;
  let remainingReservedCents = 0;
  let fundingSource: 'reservation' | 'wallet' = 'reservation';

  if (updatedRes.length > 0) {
    const brandId = String(updatedRes[0].brand_id);
    grantedCreatorCents = Math.max(0, Number(updatedRes[0].last_delta_creator_cents || 0));
    grantedFeeCents = Math.max(0, Number(updatedRes[0].last_delta_fee_cents || 0));
    remainingReservedCents = Number(updatedRes[0].reserved_cents || 0);
    const totalDelta = grantedCreatorCents + grantedFeeCents;
    if (totalDelta > 0) {
      await sql.query(
        `UPDATE brand_wallets
         SET reserved_cents = GREATEST(0, reserved_cents - $1), updated_at = now()
         WHERE brand_id = $2`,
        [totalDelta, brandId],
      );
    }
  } else {
    // 2b. Kein ausreichendes reserviertes Budget -> atomare Direktabbuchung aus brand_wallets.available_cents
    fundingSource = 'wallet';
    await ensureBrandWallet(sql, input.brandId);
    const feeOnTop = Math.round((safeFixedCents * feeBps) / 10000);
    const totalDebit = safeFixedCents + feeOnTop;
    const debited = await sql.query(
      `UPDATE brand_wallets
       SET available_cents = available_cents - $1, updated_at = now()
       WHERE brand_id = $2 AND available_cents >= $1
       RETURNING available_cents`,
      [totalDebit, input.brandId],
    );
    if (debited.length === 0) {
      await sql.query(`DELETE FROM submission_settlements WHERE submission_id = $1`, [input.submissionId]);
      throw new Error(
        `Nicht genügend Guthaben im Marken-Wallet (${(totalDebit / 100).toLocaleString('de-DE', { minimumFractionDigits: 2 })} € inkl. Servicegebühr benötigt). Bitte lade zuerst dein Wallet auf.`,
      );
    }
    grantedCreatorCents = safeFixedCents;
    grantedFeeCents = feeOnTop;
    const [resRow] = await sql.query(
      `SELECT reserved_cents FROM campaign_reservations WHERE campaign_id = $1`,
      [input.campaignId],
    );
    remainingReservedCents = Number(resRow?.reserved_cents || 0);
  }

  // 3. Finalisiere Settlement & schreibe Creator 100 % gut
  await sql.query(
    `UPDATE submission_settlements
     SET amount_cents = $1, fixed_amount_cents = $1, platform_fee_cents = $2,
         status = 'counted', settled_at = now()
     WHERE submission_id = $3`,
    [grantedCreatorCents, grantedFeeCents, input.submissionId],
  );

  await sql.query(
    `INSERT INTO creator_balances (creator_id, available_cents)
     VALUES ($1, $2)
     ON CONFLICT (creator_id) DO UPDATE
       SET available_cents = creator_balances.available_cents + EXCLUDED.available_cents,
           updated_at = now()`,
    [input.creatorId, grantedCreatorCents],
  );

  return {
    settledNow: true,
    grantedCreatorCents,
    grantedFeeCents,
    fundingSource,
    remainingReservedCents,
  };
}

export interface AffiliateConversionView {
  id: string;
  applicationId: string;
  creatorPublicId: string;
  creatorName: string;
  affiliateCode: string;
  externalOrderRef: string;
  orderAmountCents: number;
  commissionCents: number;
  platformFeeCents: number;
  status: 'pending' | 'approved' | 'rejected';
  source: 'manual' | 'csv' | 'webhook';
  note: string;
  approvedAt: string | null;
  createdAt: string;
}

/**
 * Erzeugt idempotent einen eindeutigen Creator-Affiliate-Code (z. B. MIA-8F2A) fuer eine Bewerbung.
 */
export async function ensureCreatorAffiliateCode(
  sql: SqlClient,
  applicationId: string,
  creatorName: string,
): Promise<string> {
  const [existing] = await sql.query(
    `SELECT affiliate_code FROM brand_campaign_applications WHERE id = $1 LIMIT 1`,
    [applicationId],
  );
  if (existing?.affiliate_code) return String(existing.affiliate_code);

  const prefix = (creatorName || 'UGC')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 4) || 'UGC';

  for (let attempt = 0; attempt < 5; attempt++) {
    const suffix = Math.random().toString(36).slice(2, 6).toUpperCase().replace(/[^A-Z0-9]/g, 'X');
    const code = `${prefix}-${suffix}`;
    try {
      const rows = await sql.query(
        `UPDATE brand_campaign_applications
         SET affiliate_code = COALESCE(affiliate_code, $2), updated_at = now()
         WHERE id = $1
         RETURNING affiliate_code`,
        [applicationId, code],
      );
      if (rows[0]?.affiliate_code) return String(rows[0].affiliate_code);
    } catch {
      // retry on unique collision
    }
  }
  throw new Error('Affiliate-Code konnte nicht erzeugt werden.');
}

/**
 * Berechnet Kickback-Provision in Cent (entweder Prozent vom Bestellwert oder Fixbetrag pro Sale).
 */
export function calculateAffiliateCommissionCents(input: {
  affiliateType: 'percent' | 'fixed_per_sale';
  affiliateRateBps: number | null;
  affiliateFixedCents: number | null;
  orderAmountCents: number;
  overrideCommissionCents?: number | null;
}): number {
  if (input.overrideCommissionCents && input.overrideCommissionCents > 0) {
    return Math.round(input.overrideCommissionCents);
  }
  if (input.affiliateType === 'fixed_per_sale') {
    return Math.max(0, Math.round(input.affiliateFixedCents || 0));
  }
  const bps = Math.max(0, Math.min(8000, Math.round(input.affiliateRateBps || 0)));
  return Math.max(0, Math.round((Math.max(0, input.orderAmountCents) * bps) / 10000));
}

/**
 * Erfasst einen Affiliate-Sale und gibt (bei autoApprove=true) den Kickback sofort aus dem Brand-Wallet frei:
 * - Idempotent bei gleichem (campaignId, externalOrderRef).
 * - Creator bekommt 100 % der Provision (0 % Creator-Gebuehr); Marken-Servicegebuehr (Standard 15 %) wird im Wallet abgerechnet.
 */
export async function recordAndSettleAffiliateConversion(
  sql: SqlClient,
  input: {
    brandId: string;
    campaignId: string;
    applicationId: string;
    creatorId: string;
    externalOrderRef?: string;
    orderAmountCents: number;
    commissionCents: number;
    platformFeeBps?: number;
    source: 'manual' | 'csv' | 'webhook';
    note?: string;
    autoApprove?: boolean;
  },
): Promise<{
  createdNow: boolean;
  conversionId: string;
  status: 'pending' | 'approved';
  commissionCents: number;
  platformFeeCents: number;
}> {
  const commissionCents = Math.max(0, Math.round(input.commissionCents));
  if (commissionCents <= 0) {
    throw new Error('Affiliate-Provision muss größer als 0 € sein.');
  }
  const orderAmountCents = Math.max(0, Math.round(input.orderAmountCents || 0));
  const feeBps = Math.max(0, Math.min(5000, Math.round(input.platformFeeBps ?? 1500)));
  const platformFeeCents = Math.round((commissionCents * feeBps) / 10000);
  const externalOrderRef = String(input.externalOrderRef || '').trim().slice(0, 120);

  if (externalOrderRef) {
    const dup = await sql.query(
      `SELECT id, status, commission_cents, platform_fee_cents
       FROM affiliate_conversions
       WHERE campaign_id = $1 AND external_order_ref = $2
       LIMIT 1`,
      [input.campaignId, externalOrderRef],
    );
    if (dup.length > 0) {
      return {
        createdNow: false,
        conversionId: String(dup[0].id),
        status: String(dup[0].status) as 'pending' | 'approved',
        commissionCents: Number(dup[0].commission_cents),
        platformFeeCents: Number(dup[0].platform_fee_cents),
      };
    }
  }

  const shouldApprove = Boolean(input.autoApprove);
  if (shouldApprove) {
    // Atomarer Wallet-Check: zuerst Budget-Reservierung nutzen falls genug frei, sonst brand_wallets.available_cents
    const totalDebit = commissionCents + platformFeeCents;
    const resDebit = await sql.query(
      `UPDATE campaign_reservations
       SET
         released_creator_cents = released_creator_cents + $1::bigint,
         released_fee_cents = released_fee_cents + $2::bigint,
         reserved_cents = reserved_cents - ($1::bigint + $2::bigint)
       WHERE campaign_id = $3 AND status = 'active'
         AND (creator_pool_cap_cents - released_creator_cents) >= $1::bigint
         AND reserved_cents >= ($1::bigint + $2::bigint)
       RETURNING brand_id`,
      [commissionCents, platformFeeCents, input.campaignId],
    );

    if (resDebit.length > 0) {
      await sql.query(
        `UPDATE brand_wallets
         SET reserved_cents = GREATEST(0, reserved_cents - $1), updated_at = now()
         WHERE brand_id = $2`,
        [totalDebit, String(resDebit[0].brand_id)],
      );
    } else {
      await ensureBrandWallet(sql, input.brandId);
      const walletDebit = await sql.query(
        `UPDATE brand_wallets
         SET available_cents = available_cents - $1, updated_at = now()
         WHERE brand_id = $2 AND available_cents >= $1
         RETURNING available_cents`,
        [totalDebit, input.brandId],
      );
      if (walletDebit.length === 0) {
        throw new Error(
          `Nicht genügend Guthaben im Marken-Wallet für diese Affiliate-Auszahlung (${(totalDebit / 100).toLocaleString('de-DE', { minimumFractionDigits: 2 })} € benötigt).`,
        );
      }
    }
  }

  const [row] = await sql.query(
    `INSERT INTO affiliate_conversions (
       campaign_id, application_id, creator_id, external_order_ref, order_amount_cents,
       commission_cents, platform_fee_cents, status, source, note, approved_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     RETURNING id`,
    [
      input.campaignId,
      input.applicationId,
      input.creatorId,
      externalOrderRef,
      orderAmountCents,
      commissionCents,
      platformFeeCents,
      shouldApprove ? 'approved' : 'pending',
      input.source,
      String(input.note || '').slice(0, 300),
      shouldApprove ? new Date().toISOString() : null,
    ],
  );

  if (shouldApprove) {
    await sql.query(
      `INSERT INTO creator_balances (creator_id, available_cents)
       VALUES ($1, $2)
       ON CONFLICT (creator_id) DO UPDATE
         SET available_cents = creator_balances.available_cents + EXCLUDED.available_cents,
             updated_at = now()`,
      [input.creatorId, commissionCents],
    );
  }

  return {
    createdNow: true,
    conversionId: String(row.id),
    status: shouldApprove ? 'approved' : 'pending',
    commissionCents,
    platformFeeCents,
  };
}

export async function listCampaignAffiliateConversions(
  sql: SqlClient,
  campaignId: string,
): Promise<AffiliateConversionView[]> {
  const rows = await sql.query(
    `SELECT ac.id, ac.application_id, ac.external_order_ref, ac.order_amount_cents,
            ac.commission_cents, ac.platform_fee_cents, ac.status, ac.source, ac.note,
            ac.approved_at, ac.created_at,
            p.public_id AS creator_public_id,
            COALESCE(NULLIF(p.display_name, ''), 'Creator') AS creator_name,
            COALESCE(a.affiliate_code, '') AS affiliate_code
     FROM affiliate_conversions ac
     JOIN creator_profiles p ON p.id = ac.creator_id
     JOIN brand_campaign_applications a ON a.id = ac.application_id
     WHERE ac.campaign_id = $1
     ORDER BY ac.created_at DESC
     LIMIT 100`,
    [campaignId],
  );
  return rows.map((r: any) => ({
    id: String(r.id),
    applicationId: String(r.application_id),
    creatorPublicId: String(r.creator_public_id),
    creatorName: String(r.creator_name),
    affiliateCode: String(r.affiliate_code || ''),
    externalOrderRef: String(r.external_order_ref || ''),
    orderAmountCents: Number(r.order_amount_cents || 0),
    commissionCents: Number(r.commission_cents || 0),
    platformFeeCents: Number(r.platform_fee_cents || 0),
    status: String(r.status) as 'pending' | 'approved' | 'rejected',
    source: String(r.source) as 'manual' | 'csv' | 'webhook',
    note: String(r.note || ''),
    approvedAt: r.approved_at ? new Date(r.approved_at).toISOString() : null,
    createdAt: new Date(r.created_at).toISOString(),
  }));
}
