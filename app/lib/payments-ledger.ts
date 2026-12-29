import type { getDatabase } from '@/app/lib/database';
import {
  CAMPAIGN_FLAT_FEE_CENTS,
  calculateCampaignFeeAndPoolCents,
  calculateCountedTkpCents,
  calculateIncludedFeeForCreatorPayoutCents,
} from '@/app/lib/platform-pricing';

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

export type BrandVatRateType = 'de_19' | 'eu_reverse_charge' | 'non_eu_export' | 'legacy_0';

export interface BrandBillingProfile {
  company: string;
  country: string;
  vatId: string;
  street: string;
  postalCode: string;
  city: string;
}

export interface BrandTopupBreakdown {
  amountCents: number;
  surchargeCents: number;
  surchargeLabel: string;
  taxBasisCents: number;
  vatRateType: BrandVatRateType;
  vatRateBps: number;
  vatPercent: number;
  vatCents: number;
  totalChargedCents: number;
  legalNote: string;
  euVatIdMissingFallback: boolean;
}

export const BRAND_BILLING_COUNTRY_OPTIONS = [
  { code: 'DE', label: 'Deutschland (19 % USt.)' },
  { code: 'AT', label: 'Österreich (EU · Reverse Charge mit UID)' },
  { code: 'CH', label: 'Schweiz (Drittland · 0 % USt.)' },
  { code: 'NL', label: 'Niederlande (EU · Reverse Charge mit USt-IdNr.)' },
  { code: 'FR', label: 'Frankreich (EU · Reverse Charge mit USt-IdNr.)' },
  { code: 'ES', label: 'Spanien (EU · Reverse Charge mit USt-IdNr.)' },
  { code: 'IT', label: 'Italien (EU · Reverse Charge mit USt-IdNr.)' },
  { code: 'BE', label: 'Belgien (EU · Reverse Charge mit USt-IdNr.)' },
  { code: 'LU', label: 'Luxemburg (EU · Reverse Charge mit USt-IdNr.)' },
  { code: 'PL', label: 'Polen (EU · Reverse Charge mit USt-IdNr.)' },
  { code: 'IE', label: 'Irland (EU · Reverse Charge mit USt-IdNr.)' },
  { code: 'SE', label: 'Schweden (EU · Reverse Charge mit USt-IdNr.)' },
  { code: 'DK', label: 'Dänemark (EU · Reverse Charge mit USt-IdNr.)' },
  { code: 'FI', label: 'Finnland (EU · Reverse Charge mit USt-IdNr.)' },
  { code: 'CZ', label: 'Tschechien (EU · Reverse Charge mit USt-IdNr.)' },
  { code: 'PT', label: 'Portugal (EU · Reverse Charge mit USt-IdNr.)' },
  { code: 'EU', label: 'Sonstiges EU-Land (Reverse Charge mit USt-IdNr.)' },
  { code: 'GB', label: 'Vereinigtes Königreich / UK (Drittland · 0 % USt.)' },
  { code: 'US', label: 'USA (Drittland · 0 % USt.)' },
  { code: 'OTHER', label: 'Sonstiges Drittland (0 % USt.)' },
] as const;

const EU_NON_DE_COUNTRIES = new Set([
  'AT', 'BE', 'BG', 'CY', 'CZ', 'DK', 'EE', 'ES', 'FI', 'FR',
  'GR', 'EL', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT',
  'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK', 'EU',
]);

const EU_NON_DE_VAT_PREFIXES = new Set([
  'AT', 'BE', 'BG', 'CY', 'CZ', 'DK', 'EE', 'EL', 'ES', 'FI',
  'FR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL',
  'PL', 'PT', 'RO', 'SE', 'SI', 'SK',
]);

export function normalizeBrandBillingCountry(raw?: string | null): string {
  const clean = String(raw || 'DE').trim().toUpperCase();
  if (clean === 'OTHER') return 'OTHER';
  if (/^[A-Z]{2}$/.test(clean)) return clean;
  return 'DE';
}

export function isEuNonDeCountry(country: string): boolean {
  return EU_NON_DE_COUNTRIES.has(normalizeBrandBillingCountry(country));
}

export function normalizeBrandVatId(raw?: string | null, country?: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const c = normalizeBrandBillingCountry(country);
  if (c === 'CH' || (!isEuNonDeCountry(c) && c !== 'DE')) {
    return trimmed.replace(/\s+/g, ' ').toUpperCase();
  }
  return trimmed.replace(/\s+/g, '').toUpperCase();
}

export function isValidBrandEuVatId(raw: string, country?: string): boolean {
  const clean = String(raw || '').replace(/\s+/g, '').toUpperCase();
  if (!clean || clean.endsWith('-EX') || clean.startsWith('DE')) return false;
  const prefix = clean.slice(0, 2);
  if (!EU_NON_DE_VAT_PREFIXES.has(prefix)) return false;
  if (prefix === 'AT') {
    if (!/^ATU\d{8}$/.test(clean)) return false;
  } else if (!/^[A-Z]{2}[A-Z0-9]{5,13}$/.test(clean)) {
    return false;
  }
  if (country) {
    const c = normalizeBrandBillingCountry(country);
    if (c !== 'EU' && isEuNonDeCountry(c)) {
      const expectedPrefix = c === 'GR' ? 'EL' : c;
      if (prefix !== expectedPrefix) return false;
    }
  }
  return true;
}

export function formatBrandBillingAddress(billing: Pick<BrandBillingProfile, 'street' | 'postalCode' | 'city' | 'country'>): string {
  const cityPart = [billing.postalCode.trim(), billing.city.trim()].filter(Boolean).join(' ');
  const parts = [billing.street.trim(), cityPart, billing.country.trim()].filter(Boolean);
  return parts.join(', ');
}

export function calculateBrandTopupBreakdown(
  amountCents: number,
  method: PayInMethod,
  billing?: Partial<Pick<BrandBillingProfile, 'country' | 'vatId'>>,
): BrandTopupBreakdown {
  const safeAmount = Math.max(0, Math.round(amountCents));
  const surcharge = calculatePayInSurchargeCents(safeAmount, method);
  const taxBasisCents = safeAmount + surcharge.surchargeCents;
  const country = normalizeBrandBillingCountry(billing?.country || 'DE');
  const cleanVatId = normalizeBrandVatId(billing?.vatId || '', country);

  if (country === 'DE') {
    const vatCents = Math.round(taxBasisCents * 0.19);
    return {
      amountCents: safeAmount,
      surchargeCents: surcharge.surchargeCents,
      surchargeLabel: surcharge.surchargeLabel,
      taxBasisCents,
      vatRateType: 'de_19',
      vatRateBps: 1900,
      vatPercent: 19,
      vatCents,
      totalChargedCents: taxBasisCents + vatCents,
      legalNote: 'Enthält 19 % gesetzliche Umsatzsteuer gemäß § 12 Abs. 1 UStG.',
      euVatIdMissingFallback: false,
    };
  }

  if (isEuNonDeCountry(country)) {
    if (isValidBrandEuVatId(cleanVatId, country)) {
      return {
        amountCents: safeAmount,
        surchargeCents: surcharge.surchargeCents,
        surchargeLabel: surcharge.surchargeLabel,
        taxBasisCents,
        vatRateType: 'eu_reverse_charge',
        vatRateBps: 0,
        vatPercent: 0,
        vatCents: 0,
        totalChargedCents: taxBasisCents,
        legalNote:
          'Steuerschuldnerschaft des Leistungsempfängers (Reverse Charge, § 3a Abs. 2 UStG / Art. 196 MwStSystRL).',
        euVatIdMissingFallback: false,
      };
    }
    const vatCents = Math.round(taxBasisCents * 0.19);
    return {
      amountCents: safeAmount,
      surchargeCents: surcharge.surchargeCents,
      surchargeLabel: surcharge.surchargeLabel,
      taxBasisCents,
      vatRateType: 'de_19',
      vatRateBps: 1900,
      vatPercent: 19,
      vatCents,
      totalChargedCents: taxBasisCents + vatCents,
      legalNote:
        'Enthält 19 % gesetzliche Umsatzsteuer gemäß § 12 Abs. 1 UStG (ohne gültige EU-USt-IdNr. kein Reverse Charge).',
      euVatIdMissingFallback: true,
    };
  }

  // Drittland (CH, GB, US, OTHER, etc.): B2B-Leistungsort im Drittland (§ 3a Abs. 2 UStG) -> 0 %
  return {
    amountCents: safeAmount,
    surchargeCents: surcharge.surchargeCents,
    surchargeLabel: surcharge.surchargeLabel,
    taxBasisCents,
    vatRateType: 'non_eu_export',
    vatRateBps: 0,
    vatPercent: 0,
    vatCents: 0,
    totalChargedCents: taxBasisCents,
    legalNote: 'Nicht steuerbare sonstige Leistung im Drittland (§ 3a Abs. 2 UStG).',
    euVatIdMissingFallback: false,
  };
}

/**
 * Zerlegt eine eingehende Brutto-Überweisung auf die virtuelle DE-IBAN (Stripe customer_balance)
 * anhand des gespeicherten Brand-Steuerprofils sauber in Netto-Wallet-Guthaben + USt.
 */
export function splitGrossBankTransferByBrandTax(
  grossCents: number,
  billing?: Partial<Pick<BrandBillingProfile, 'country' | 'vatId'>>,
): BrandTopupBreakdown {
  const safeGross = Math.max(0, Math.round(grossCents));
  const probe = calculateBrandTopupBreakdown(10_000, 'bank_transfer', billing);
  if (probe.vatRateType === 'de_19') {
    const netCents = Math.round(safeGross / 1.19);
    const vatCents = safeGross - netCents;
    return {
      amountCents: netCents,
      surchargeCents: 0,
      surchargeLabel: '',
      taxBasisCents: netCents,
      vatRateType: 'de_19',
      vatRateBps: 1900,
      vatPercent: 19,
      vatCents,
      totalChargedCents: safeGross,
      legalNote: probe.legalNote,
      euVatIdMissingFallback: probe.euVatIdMissingFallback,
    };
  }
  return {
    amountCents: safeGross,
    surchargeCents: 0,
    surchargeLabel: '',
    taxBasisCents: safeGross,
    vatRateType: probe.vatRateType,
    vatRateBps: 0,
    vatPercent: 0,
    vatCents: 0,
    totalChargedCents: safeGross,
    legalNote: probe.legalNote,
    euVatIdMissingFallback: false,
  };
}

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
  billingCompany: string;
  billingCountry: string;
  billingVatId: string;
  billingStreet: string;
  billingPostalCode: string;
  billingCity: string;
}

export interface CampaignReservationSnapshot {
  campaignId: string;
  brandId: string;
  budgetCapCents: number;
  platformFeeBps: number;
  flatFeeCents: number;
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
  euSmeExemption: boolean;
  euSmeId: string;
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
  vatCents: number;
  grossAmountCents: number;
  platformFeeCents: 0;
  instantFeeCents: number;
  netPayoutCents: number;
  payoutSpeed: PayoutSpeed;
}

const AT_VAT_ID_RE = /^ATU\d{8}$/;
const AT_EU_SME_ID_RE = /^AT[A-Z0-9]{4,16}-EX$/;

const AT_CITY_HINT_RE =
  /\b(österreich|oesterreich|austria|wien|vienna|graz|linz|salzburg|innsbruck|klagenfurt|villach|wels|st\.?\s*pölten|st\.?\s*poelten|dornbirn|bregenz|eisenstadt|steyr|feldkirch|wiener\s+neustadt|leoben|krems|traun)\b/i;
const CH_CITY_HINT_RE =
  /\b(schweiz|switzerland|suisse|zürich|zuerich|zurich|basel|bern|genf|genève|geneve|lausanne|luzern|lucerne|st\.?\s*gallen|winterthur|lugano|biel|thun|zug|aarau|chur|schaffhausen|fribourg|freiburg\s+im\s+üechtland)\b/i;

export function normalizeVatId(raw: string, country: TaxCountry): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (country === 'CH') {
    return trimmed.replace(/\s+/g, ' ').toUpperCase();
  }
  return trimmed.replace(/\s+/g, '').toUpperCase();
}

export function normalizeEuSmeId(raw: string): string {
  return raw.replace(/\s+/g, '').toUpperCase();
}

export function isValidAtVatId(raw: string): boolean {
  return AT_VAT_ID_RE.test(normalizeVatId(raw, 'AT'));
}

export function isValidAtEuSmeId(raw: string): boolean {
  return AT_EU_SME_ID_RE.test(normalizeEuSmeId(raw));
}

export function inferSuggestedTaxCountry(
  countryCode?: string | null,
  city?: string | null,
): TaxCountry {
  const code = String(countryCode || '').trim().toUpperCase();
  if (code === 'AT') return 'AT';
  if (code === 'CH') return 'CH';
  const cleanCity = String(city || '').trim();
  if (cleanCity) {
    if (AT_CITY_HINT_RE.test(cleanCity)) return 'AT';
    if (CH_CITY_HINT_RE.test(cleanCity)) return 'CH';
  }
  return 'DE';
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
 * Kampagnensätze sind Nettobeträge:
 * - DE Regelbesteuerung (`country === 'DE' && !smallBusiness`): +19 % USt. auf Netto (= Brutto-Gutschrift & Auszahlung).
 * - DE Kleinunternehmer (§ 19 UStG), AT (Reverse Charge & EU-KUG -EX) sowie CH (§ 13b Drittland): 0 % USt.
 * Optional Instant Payout (nur DE/AT): 1 % Stripe-Gebühr (min 0,40 €, max 9.999 € Auszahlung).
 */
export function calculateCreatorPayoutPreview(
  amountCents: number,
  payoutSpeed: PayoutSpeed,
  country: TaxCountry = 'DE',
  smallBusiness: boolean = true,
): PayoutPreview {
  const safeAmount = Math.max(0, Math.round(amountCents));
  const vatCents = country === 'DE' && !smallBusiness ? Math.round(safeAmount * 0.19) : 0;
  const grossAmountCents = safeAmount + vatCents;

  if (payoutSpeed === 'instant') {
    if (country !== 'DE' && country !== 'AT') {
      throw new Error('Instant Payout ist nur für Bankkonten in Deutschland und Österreich verfügbar.');
    }
    if (grossAmountCents > INSTANT_PAYOUT_MAX_CENTS) {
      throw new Error('Instant Payout ist bis maximal 9.999,00 € pro Auszahlung möglich.');
    }
    const instantFeeCents = Math.max(
      INSTANT_PAYOUT_MIN_CENTS,
      Math.round(grossAmountCents * INSTANT_PAYOUT_FEE_RATE),
    );
    const netPayoutCents = grossAmountCents - instantFeeCents;
    if (netPayoutCents <= 0) {
      throw new Error('Der Betrag ist für eine Instant-Auszahlung zu niedrig.');
    }
    return {
      amountCents: safeAmount,
      vatCents,
      grossAmountCents,
      platformFeeCents: 0,
      instantFeeCents,
      netPayoutCents,
      payoutSpeed: 'instant',
    };
  }

  return {
    amountCents: safeAmount,
    vatCents,
    grossAmountCents,
    platformFeeCents: 0,
    instantFeeCents: 0,
    netPayoutCents: grossAmountCents,
    payoutSpeed: 'standard',
  };
}

/**
 * Einheitliche Cent-Aufteilung beim Kampagnenstart:
 * 149 EUR netto Netzwerk-Fee (Flat-Fee bis 1.000 EUR), darueber regulaer platformFeeBps (15 %);
 * creatorPool = budgetCapCents - max(flatFeeCents, round(budgetCapCents * feeBps / 10000)).
 */
export function splitBudgetCapCents(
  budgetCapCents: number,
  platformFeeBps: number,
  flatFeeCents?: number,
): {
  creatorPoolCapCents: number;
  platformFeeCapCents: number;
  flatFeeCents: number;
  flatFeeApplied: boolean;
} {
  const split = calculateCampaignFeeAndPoolCents(budgetCapCents, platformFeeBps, flatFeeCents);
  return {
    creatorPoolCapCents: split.creatorPoolCents,
    platformFeeCapCents: split.feeCents,
    flatFeeCents: split.flatFeeCents,
    flatFeeApplied: split.flatFeeApplied,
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
        'Steuer-ID / Steuernummer (DAC7)',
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

  if (profile.country === 'DE') {
    if (!normalizeIsoDate(profile.dateOfBirth)) missing.push('Geburtsdatum (DAC7)');
    if (!profile.taxId.trim()) missing.push('Persönliche Steuer-ID (DAC7)');
    if (!profile.taxNumber.trim() && !profile.vatId.trim()) {
      missing.push('Steuernummer oder USt-IdNr.');
    }
  } else if (profile.country === 'AT') {
    if (!normalizeIsoDate(profile.dateOfBirth)) missing.push('Geburtsdatum (DAC7)');
    if (!profile.taxId.trim() && !profile.taxNumber.trim()) {
      missing.push('Österreichische Steuernummer (DAC7)');
    }
    if (profile.euSmeExemption) {
      if (!profile.euSmeId.trim()) {
        missing.push('EU-Kleinunternehmer-ID (-EX)');
      } else if (!isValidAtEuSmeId(profile.euSmeId)) {
        missing.push('Gültige EU-Kleinunternehmer-ID (Format AT...-EX)');
      }
    } else if (!profile.vatId.trim()) {
      missing.push('Österreichische UID-Nummer (ATU...)');
    } else if (!isValidAtVatId(profile.vatId)) {
      missing.push('Gültige österreichische UID-Nummer (Format ATU12345678)');
    }
  }
  // CH (Drittland): kein EU-DAC7 erforderlich; Schweizer UID (CHE-...) ist optional zur Dokumentation.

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
  let row: Record<string, unknown>;
  try {
    [row] = await sql.query(
      `SELECT brand_id, stripe_customer_id, virtual_iban, virtual_bic, virtual_bank_name,
              virtual_account_holder, available_cents, reserved_cents, currency,
              billing_company, billing_country, billing_vat_id,
              billing_street, billing_postal_code, billing_city
       FROM brand_wallets WHERE brand_id = $1`,
      [brandId],
    );
  } catch (err: unknown) {
    if ((err as { code?: string })?.code !== '42703') throw err;
    [row] = await sql.query(
      `SELECT brand_id, stripe_customer_id, virtual_iban, virtual_bic, virtual_bank_name,
              virtual_account_holder, available_cents, reserved_cents, currency
       FROM brand_wallets WHERE brand_id = $1`,
      [brandId],
    );
  }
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
    billingCompany: String(row.billing_company || ''),
    billingCountry: normalizeBrandBillingCountry(row.billing_country ? String(row.billing_country) : 'DE'),
    billingVatId: String(row.billing_vat_id || ''),
    billingStreet: String(row.billing_street || ''),
    billingPostalCode: String(row.billing_postal_code || ''),
    billingCity: String(row.billing_city || ''),
  };
}

export async function saveBrandBillingProfile(
  sql: SqlClient,
  brandId: string,
  input: Partial<BrandBillingProfile>,
): Promise<BrandWalletSnapshot> {
  await ensureBrandWallet(sql, brandId);
  const country = normalizeBrandBillingCountry(input.country || 'DE');
  const vatId = normalizeBrandVatId(input.vatId || '', country).slice(0, 40);
  try {
    await sql.query(
      `UPDATE brand_wallets
       SET billing_company = $2,
           billing_country = $3,
           billing_vat_id = $4,
           billing_street = $5,
           billing_postal_code = $6,
           billing_city = $7,
           updated_at = now()
       WHERE brand_id = $1`,
      [
        brandId,
        String(input.company || '').trim().slice(0, 160),
        country,
        vatId,
        String(input.street || '').trim().slice(0, 160),
        String(input.postalCode || '').trim().slice(0, 20),
        String(input.city || '').trim().slice(0, 120),
      ],
    );
  } catch (err: unknown) {
    if ((err as { code?: string })?.code !== '42703') throw err;
  }
  return ensureBrandWallet(sql, brandId);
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
    billing?: Partial<BrandBillingProfile>;
  },
): Promise<{
  id: string;
  amountCents: number;
  surchargeCents: number;
  surchargeLabel: string;
  vatRateType: BrandVatRateType;
  vatRateBps: number;
  vatCents: number;
  totalChargedCents: number;
  invoiceNumber: string;
}> {
  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) {
    throw new Error('Aufladebetrag muss eine positive Ganzzahl in Cent sein.');
  }
  const wallet = await ensureBrandWallet(sql, input.brandId);
  const billing: BrandBillingProfile = {
    company: String(input.billing?.company ?? wallet.billingCompany ?? '').trim().slice(0, 160),
    country: normalizeBrandBillingCountry(input.billing?.country ?? wallet.billingCountry ?? 'DE'),
    vatId: normalizeBrandVatId(
      input.billing?.vatId ?? wallet.billingVatId ?? '',
      input.billing?.country ?? wallet.billingCountry ?? 'DE',
    ).slice(0, 40),
    street: String(input.billing?.street ?? wallet.billingStreet ?? '').trim().slice(0, 160),
    postalCode: String(input.billing?.postalCode ?? wallet.billingPostalCode ?? '').trim().slice(0, 20),
    city: String(input.billing?.city ?? wallet.billingCity ?? '').trim().slice(0, 120),
  };
  const breakdown = calculateBrandTopupBreakdown(input.amountCents, input.method, billing);
  const billingAddress = formatBrandBillingAddress(billing).slice(0, 280);
  const year = new Date().getFullYear();
  const suffix = Math.floor(100000 + Math.random() * 900000);
  const invoiceNumber = `RE-${year}-${suffix}`;

  let row: Record<string, unknown>;
  try {
    [row] = await sql.query(
      `INSERT INTO wallet_topups (
         brand_id, amount_cents, surcharge_cents, surcharge_label,
         vat_rate_type, vat_rate_bps, vat_cents,
         billing_country, billing_vat_id, billing_company, billing_address,
         total_charged_cents, method, provider_ref, status, invoice_number
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'pending', $15)
       RETURNING id, amount_cents, surcharge_cents, surcharge_label, vat_rate_type, vat_rate_bps, vat_cents, total_charged_cents, invoice_number`,
      [
        input.brandId,
        breakdown.amountCents,
        breakdown.surchargeCents,
        breakdown.surchargeLabel,
        breakdown.vatRateType,
        breakdown.vatRateBps,
        breakdown.vatCents,
        billing.country,
        billing.vatId,
        billing.company,
        billingAddress,
        breakdown.totalChargedCents,
        input.method,
        input.providerRef,
        invoiceNumber,
      ],
    );
  } catch (err: unknown) {
    if ((err as { code?: string })?.code !== '42703') throw err;
    [row] = await sql.query(
      `INSERT INTO wallet_topups (
         brand_id, amount_cents, surcharge_cents, surcharge_label, total_charged_cents,
         method, provider_ref, status, invoice_number
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending', $8)
       RETURNING id, amount_cents, surcharge_cents, surcharge_label, total_charged_cents, invoice_number`,
      [
        input.brandId,
        breakdown.amountCents,
        breakdown.surchargeCents,
        breakdown.surchargeLabel,
        breakdown.totalChargedCents,
        input.method,
        input.providerRef,
        invoiceNumber,
      ],
    );
  }
  return {
    id: String(row.id),
    amountCents: Number(row.amount_cents),
    surchargeCents: Number(row.surcharge_cents),
    surchargeLabel: String(row.surcharge_label || ''),
    vatRateType: (row.vat_rate_type ? String(row.vat_rate_type) : breakdown.vatRateType) as BrandVatRateType,
    vatRateBps: row.vat_rate_bps !== undefined ? Number(row.vat_rate_bps) : breakdown.vatRateBps,
    vatCents: row.vat_cents !== undefined ? Number(row.vat_cents) : breakdown.vatCents,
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
    grossBankTransferCents?: number;
    method?: PayInMethod;
  },
): Promise<{ settledNow: boolean; brandId: string; creditedCents: number; vatCents: number }> {
  // 1. Versuche bestehendes pending Top-up atomar auf succeeded zu setzen
  let updated: Record<string, unknown>[];
  try {
    updated = await sql.query(
      `UPDATE wallet_topups
       SET status = 'succeeded', settled_at = now()
       WHERE provider_ref = $1 AND status = 'pending'
       RETURNING brand_id, amount_cents, vat_cents`,
      [input.providerRef],
    );
  } catch (err: unknown) {
    if ((err as { code?: string })?.code !== '42703') throw err;
    updated = await sql.query(
      `UPDATE wallet_topups
       SET status = 'succeeded', settled_at = now()
       WHERE provider_ref = $1 AND status = 'pending'
       RETURNING brand_id, amount_cents`,
      [input.providerRef],
    );
  }

  if (updated.length > 0) {
    const brandId = String(updated[0].brand_id);
    const amountCents = Number(updated[0].amount_cents);
    const vatCents = Number(updated[0].vat_cents || 0);
    await ensureBrandWallet(sql, brandId);
    await sql.query(
      `UPDATE brand_wallets
       SET available_cents = available_cents + $1, updated_at = now()
       WHERE brand_id = $2`,
      [amountCents, brandId],
    );
    return { settledNow: true, brandId, creditedCents: amountCents, vatCents };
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
      vatCents: 0,
    };
  }

  // 2. Direkter Eingang (z. B. Überweisung auf virtuelle DE-IBAN via Stripe customer_balance)
  const hasGrossBankTransfer =
    typeof input.grossBankTransferCents === 'number' && input.grossBankTransferCents > 0;
  if (!input.brandId || (!hasGrossBankTransfer && (!input.amountCents || input.amountCents <= 0))) {
    throw new Error('Unbekannte providerRef ohne brandId/amountCents.');
  }
  const method = input.method || 'bank_transfer';
  const wallet = await ensureBrandWallet(sql, input.brandId);
  const billing: BrandBillingProfile = {
    company: wallet.billingCompany,
    country: wallet.billingCountry,
    vatId: wallet.billingVatId,
    street: wallet.billingStreet,
    postalCode: wallet.billingPostalCode,
    city: wallet.billingCity,
  };
  const breakdown = hasGrossBankTransfer
    ? splitGrossBankTransferByBrandTax(input.grossBankTransferCents!, billing)
    : calculateBrandTopupBreakdown(input.amountCents!, method, billing);
  const billingAddress = formatBrandBillingAddress(billing).slice(0, 280);
  const year = new Date().getFullYear();
  const suffix = Math.floor(100000 + Math.random() * 900000);
  const invoiceNumber = `RE-${year}-${suffix}`;

  let inserted: Record<string, unknown>[];
  try {
    inserted = await sql.query(
      `INSERT INTO wallet_topups (
         brand_id, amount_cents, surcharge_cents, surcharge_label,
         vat_rate_type, vat_rate_bps, vat_cents,
         billing_country, billing_vat_id, billing_company, billing_address,
         total_charged_cents, method, provider_ref, status, invoice_number, settled_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'succeeded', $15, now())
       ON CONFLICT (provider_ref) DO NOTHING
       RETURNING brand_id, amount_cents`,
      [
        input.brandId,
        breakdown.amountCents,
        breakdown.surchargeCents,
        breakdown.surchargeLabel,
        breakdown.vatRateType,
        breakdown.vatRateBps,
        breakdown.vatCents,
        billing.country,
        billing.vatId,
        billing.company,
        billingAddress,
        breakdown.totalChargedCents,
        method,
        input.providerRef,
        invoiceNumber,
      ],
    );
  } catch (err: unknown) {
    if ((err as { code?: string })?.code !== '42703') throw err;
    inserted = await sql.query(
      `INSERT INTO wallet_topups (
         brand_id, amount_cents, surcharge_cents, surcharge_label, total_charged_cents,
         method, provider_ref, status, invoice_number, settled_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'succeeded', $8, now())
       ON CONFLICT (provider_ref) DO NOTHING
       RETURNING brand_id, amount_cents`,
      [
        input.brandId,
        breakdown.amountCents,
        breakdown.surchargeCents,
        breakdown.surchargeLabel,
        breakdown.totalChargedCents,
        method,
        input.providerRef,
        invoiceNumber,
      ],
    );
  }

  if (inserted.length === 0) {
    return { settledNow: false, brandId: input.brandId, creditedCents: 0, vatCents: 0 };
  }

  await sql.query(
    `UPDATE brand_wallets
     SET available_cents = available_cents + $1, updated_at = now()
     WHERE brand_id = $2`,
    [breakdown.amountCents, input.brandId],
  );

  return {
    settledNow: true,
    brandId: input.brandId,
    creditedCents: breakdown.amountCents,
    vatCents: breakdown.vatCents,
  };
}

/**
 * Spec 8.5 Invariante: Kampagne startet nur, wenn brand_wallet.available_cents >= budget_cap_cents.
 * Einheitliches Preismodell: 149 EUR netto Netzwerk-Fee werden bei Aktivierung sofort als nicht
 * erstattbare Plattformgebuehr (released_fee_cents) verbucht; der verbleibende Teil (Creator-Budget
 * + ggf. variable 15-%-Reserve ueber 1.000 EUR) geht atomar in reserved_cents (100 % erstattungsfaehig).
 */
export async function reserveCampaignBudget(
  sql: SqlClient,
  input: {
    brandId: string;
    campaignId: string;
    budgetCapCents: number;
    platformFeeBps: number;
    flatFeeCents?: number;
  },
): Promise<CampaignReservationSnapshot> {
  if (!Number.isInteger(input.budgetCapCents) || input.budgetCapCents <= 0) {
    throw new Error('budget_cap_cents muss größer als 0 sein.');
  }

  const requestedFlatFeeCents =
    input.flatFeeCents !== undefined
      ? Math.max(0, Math.round(input.flatFeeCents))
      : input.platformFeeBps > 0
        ? CAMPAIGN_FLAT_FEE_CENTS
        : 0;

  if (requestedFlatFeeCents > 0 && input.budgetCapCents < requestedFlatFeeCents) {
    throw new Error(
      `Das Mindestbudget beträgt ${(requestedFlatFeeCents / 100).toLocaleString('de-DE', { minimumFractionDigits: 2 })} € netto (einmalige Netzwerk-Fee pro Kampagne).`,
    );
  }

  await ensureBrandWallet(sql, input.brandId);

  // Prüfe, ob bereits reserviert (idempotent, mit 42703-Fallback vor Mig 039)
  let existing: Array<Record<string, unknown>> = [];
  try {
    existing = await sql.query(
      `SELECT campaign_id, brand_id, budget_cap_cents, platform_fee_bps, flat_fee_cents,
              creator_pool_cap_cents, reserved_cents, released_creator_cents, released_fee_cents, status
       FROM campaign_reservations WHERE campaign_id = $1 LIMIT 1`,
      [input.campaignId],
    );
  } catch (err: unknown) {
    if ((err as { code?: string })?.code !== '42703') throw err;
    existing = await sql.query(
      `SELECT campaign_id, brand_id, budget_cap_cents, platform_fee_bps,
              creator_pool_cap_cents, reserved_cents, released_creator_cents, released_fee_cents, status
       FROM campaign_reservations WHERE campaign_id = $1 LIMIT 1`,
      [input.campaignId],
    );
  }
  if (existing.length > 0) {
    const r = existing[0];
    const budgetCapCents = Number(r.budget_cap_cents);
    const platformFeeBps = Number(r.platform_fee_bps);
    const releasedFeeCents = Number(r.released_fee_cents);
    const inferredFlatFeeCents =
      r.flat_fee_cents !== undefined
        ? Number(r.flat_fee_cents || 0)
        : platformFeeBps > 0 && releasedFeeCents >= Math.min(budgetCapCents, CAMPAIGN_FLAT_FEE_CENTS)
          ? Math.min(budgetCapCents, CAMPAIGN_FLAT_FEE_CENTS)
          : 0;
    return {
      campaignId: String(r.campaign_id),
      brandId: String(r.brand_id),
      budgetCapCents,
      platformFeeBps,
      flatFeeCents: inferredFlatFeeCents,
      creatorPoolCapCents: Number(r.creator_pool_cap_cents),
      reservedCents: Number(r.reserved_cents),
      releasedCreatorCents: Number(r.released_creator_cents),
      releasedFeeCents,
      status: String(r.status) as 'active' | 'closed',
    };
  }

  const { creatorPoolCapCents, flatFeeCents: effectiveFlatFeeCents } = splitBudgetCapCents(
    input.budgetCapCents,
    input.platformFeeBps,
    requestedFlatFeeCents,
  );
  const refundableReservedCents = Math.max(0, input.budgetCapCents - effectiveFlatFeeCents);

  // Atomarer Guard: available_cents >= budget_cap_cents; nur refundableReservedCents geht in reserved_cents,
  // die nicht erstattbare Netzwerk-Fee (effectiveFlatFeeCents) gilt mit Aktivierung sofort als verdient.
  const debited = await sql.query(
    `UPDATE brand_wallets
     SET available_cents = available_cents - $1,
         reserved_cents = reserved_cents + $2,
         updated_at = now()
     WHERE brand_id = $3 AND available_cents >= $1
     RETURNING brand_id`,
    [input.budgetCapCents, refundableReservedCents, input.brandId],
  );

  if (debited.length === 0) {
    throw new Error('Nicht genügend verfügbares Guthaben im Marken-Wallet für diese Budget-Obergrenze.');
  }

  let created: Record<string, unknown>;
  try {
    [created] = await sql.query(
      `INSERT INTO campaign_reservations (
         campaign_id, brand_id, budget_cap_cents, platform_fee_bps, flat_fee_cents,
         creator_pool_cap_cents, reserved_cents, released_fee_cents, status
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $5, 'active')
       RETURNING campaign_id, brand_id, budget_cap_cents, platform_fee_bps, flat_fee_cents,
                 creator_pool_cap_cents, reserved_cents, released_creator_cents, released_fee_cents, status`,
      [
        input.campaignId,
        input.brandId,
        input.budgetCapCents,
        input.platformFeeBps,
        effectiveFlatFeeCents,
        creatorPoolCapCents,
        refundableReservedCents,
      ],
    );
  } catch (err: unknown) {
    if ((err as { code?: string })?.code !== '42703') throw err;
    [created] = await sql.query(
      `INSERT INTO campaign_reservations (
         campaign_id, brand_id, budget_cap_cents, platform_fee_bps,
         creator_pool_cap_cents, reserved_cents, released_fee_cents, status
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'active')
       RETURNING campaign_id, brand_id, budget_cap_cents, platform_fee_bps,
                 creator_pool_cap_cents, reserved_cents, released_creator_cents, released_fee_cents, status`,
      [
        input.campaignId,
        input.brandId,
        input.budgetCapCents,
        input.platformFeeBps,
        creatorPoolCapCents,
        refundableReservedCents,
        effectiveFlatFeeCents,
      ],
    );
  }

  return {
    campaignId: String(created.campaign_id),
    brandId: String(created.brand_id),
    budgetCapCents: Number(created.budget_cap_cents),
    platformFeeBps: Number(created.platform_fee_bps),
    flatFeeCents: Number(created.flat_fee_cents ?? effectiveFlatFeeCents),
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
 * - Respektiert automatisch die bei Aktivierung verbuchte 149-EUR-Flat-Fee via GREATEST(released_fee_cents, ...).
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
    finalizeZeroViews?: boolean;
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
  const safeRatePer1000Cents = Math.max(0, Math.round(input.ratePer1000Cents));
  const requestedCreatorCents = calculateCountedTkpCents(safeViews, safeRatePer1000Cents);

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

  // 1. Idempotenz-Lock auf submission_id (inkl. atomarem Hybrid-Upgrade von fixed_video -> hybrid)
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
      safeRatePer1000Cents,
      input.reviewNote || '',
    ],
  );

  let isHybridUpgrade = false;
  let priorReviewNote = '';
  if (claim.length === 0) {
    const canTryHybridUpgrade =
      safeRatePer1000Cents > 0
      && (requestedCreatorCents > 0 || input.finalizeZeroViews !== false);
    if (canTryHybridUpgrade) {
      try {
        const [prevRow] = await sql.query(
          `SELECT review_note FROM submission_settlements
           WHERE submission_id = $1 AND settlement_mode = 'fixed_video' AND status = 'counted'
           LIMIT 1`,
          [input.submissionId],
        );
        priorReviewNote = String(prevRow?.review_note || '');
        const hybridClaim = await sql.query(
          `UPDATE submission_settlements
           SET settlement_mode = 'hybrid',
               views_at_cutoff = $2,
               counted_thousands = $3,
               rate_per_1000_cents = $4,
               review_note = CASE WHEN $5 <> '' THEN $5 ELSE review_note END
           WHERE submission_id = $1
             AND settlement_mode = 'fixed_video'
             AND status = 'counted'
           RETURNING id`,
          [
            input.submissionId,
            safeViews,
            countedThousands,
            safeRatePer1000Cents,
            input.reviewNote || '',
          ],
        );
        isHybridUpgrade = hybridClaim.length > 0;
      } catch (hybridErr: unknown) {
        const code = (hybridErr as { code?: string } | null)?.code;
        if (code !== '42703') throw hybridErr;
      }
    }

    if (!isHybridUpgrade) {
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
  }

  // 2. Atomare Buchung gegen campaign_reservations + Finalisierung von submission_settlements in einer Transaktion.
  //    PostgreSQL serialisiert Schreibzugriffe auf dieselbe campaign_reservations-Zeile und prueft dabei
  //    sowohl creator_pool_cap_cents als auch den Pro-Creator-Deckel (max_payout_per_creator_cents).
  //    Bei Hybrid (fixed_video -> hybrid) ist der bereits ausgezahlte Basis-Layer bereits status='counted'
  //    und fliesst automatisch in die Creator-Cap-Pruefung ein (Basis + Views <= max_payout_per_creator_cents).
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
          ),
          0::bigint
        )
      )
    )
  END`;
  const deltaCreatorExpr = `LEAST(${effectiveRequestedExpr}, GREATEST(0::bigint, creator_pool_cap_cents - released_creator_cents))`;
  const targetFeeExpr = `GREATEST(
    released_fee_cents,
    LEAST(
      budget_cap_cents - (released_creator_cents + ${deltaCreatorExpr}),
      COALESCE(
        ROUND(
          (released_creator_cents + ${deltaCreatorExpr})::numeric
          * platform_fee_bps::numeric
          / NULLIF(10000 - platform_fee_bps, 0)
        )::bigint,
        0::bigint
      )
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
       SET amount_cents = submission_settlements.amount_cents + updated_res.last_delta_creator_cents,
           platform_fee_cents = submission_settlements.platform_fee_cents + updated_res.last_delta_fee_cents,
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
    if (isHybridUpgrade) {
      await sql.query(
        `UPDATE submission_settlements
         SET settlement_mode = 'fixed_video',
             views_at_cutoff = 0,
             counted_thousands = 0,
             rate_per_1000_cents = 0,
             review_note = $2
         WHERE submission_id = $1 AND settlement_mode = 'hybrid'`,
        [input.submissionId, priorReviewNote],
      );
    } else {
      await sql.query(`DELETE FROM submission_settlements WHERE submission_id = $1`, [input.submissionId]);
    }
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
  let row: Record<string, unknown> | undefined;
  try {
    [row] = await sql.query(
      `SELECT creator_id, legal_name, country, small_business, eu_sme_exemption, eu_sme_id,
              tax_number, vat_id, tax_id, to_char(date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
              street, postal_code, city, self_billing_agreed_at
       FROM creator_tax_profiles WHERE creator_id = $1 LIMIT 1`,
      [creatorId],
    );
  } catch (err: unknown) {
    if ((err as { code?: string })?.code !== '42703') throw err;
    [row] = await sql.query(
      `SELECT creator_id, legal_name, country, small_business, tax_number, vat_id,
              tax_id, to_char(date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
              street, postal_code, city, self_billing_agreed_at
       FROM creator_tax_profiles WHERE creator_id = $1 LIMIT 1`,
      [creatorId],
    );
  }
  if (!row) return null;
  const country = (String(row.country || 'DE') as TaxCountry);
  return {
    creatorId: String(row.creator_id),
    legalName: String(row.legal_name || ''),
    country,
    smallBusiness: Boolean(row.small_business),
    euSmeExemption: country === 'AT' && Boolean(row.eu_sme_exemption),
    euSmeId: country === 'AT' ? String(row.eu_sme_id || '') : '',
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
  input: Omit<CreatorTaxProfile, 'selfBillingAgreedAt' | 'euSmeExemption' | 'euSmeId'> & {
    euSmeExemption?: boolean;
    euSmeId?: string;
    agreeSelfBilling?: boolean;
  },
): Promise<CreatorTaxProfile> {
  const country: TaxCountry = ['DE', 'AT', 'CH'].includes(input.country) ? input.country : 'DE';
  const euSmeExemption = country === 'AT' && Boolean(input.euSmeExemption);
  const euSmeId = euSmeExemption ? normalizeEuSmeId(input.euSmeId || '').slice(0, 40) : '';
  const smallBusiness = euSmeExemption ? true : Boolean(input.smallBusiness);
  const cleanTaxNumber = input.taxNumber.trim().slice(0, 60);
  const cleanTaxId = (input.taxId.trim() || (country === 'AT' ? cleanTaxNumber : '')).slice(0, 40);
  const cleanVatId = normalizeVatId(input.vatId || '', country).slice(0, 40);

  try {
    await sql.query(
      `INSERT INTO creator_tax_profiles (
         creator_id, legal_name, country, small_business, eu_sme_exemption, eu_sme_id,
         tax_number, vat_id, tax_id, date_of_birth, street, postal_code, city,
         self_billing_agreed_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::date, $11, $12, $13, CASE WHEN $14 THEN now() ELSE NULL END, now())
       ON CONFLICT (creator_id) DO UPDATE SET
         legal_name = EXCLUDED.legal_name,
         country = EXCLUDED.country,
         small_business = EXCLUDED.small_business,
         eu_sme_exemption = EXCLUDED.eu_sme_exemption,
         eu_sme_id = EXCLUDED.eu_sme_id,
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
        smallBusiness,
        euSmeExemption,
        euSmeId,
        cleanTaxNumber,
        cleanVatId,
        cleanTaxId,
        normalizeIsoDate(input.dateOfBirth),
        input.street.trim().slice(0, 160),
        input.postalCode.trim().slice(0, 20),
        input.city.trim().slice(0, 120),
        Boolean(input.agreeSelfBilling),
      ],
    );
  } catch (err: unknown) {
    if ((err as { code?: string })?.code !== '42703') throw err;
    if (euSmeExemption) {
      throw new Error('Datenbank-Migration 033 für die EU-Kleinunternehmerregelung (-EX) steht noch aus.');
    }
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
        smallBusiness,
        cleanTaxNumber,
        cleanVatId,
        cleanTaxId,
        normalizeIsoDate(input.dateOfBirth),
        input.street.trim().slice(0, 160),
        input.postalCode.trim().slice(0, 20),
        input.city.trim().slice(0, 120),
        Boolean(input.agreeSelfBilling),
      ],
    );
  }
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
    taxProfile.smallBusiness,
  );

  // Atomarer Abzug von available_cents -> pending_cents (Netto-Guthaben)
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

  let payout: Record<string, unknown>;
  try {
    [payout] = await sql.query(
      `INSERT INTO creator_payouts (
         creator_id, amount_cents, vat_cents, platform_fee_cents, instant_fee_cents,
         net_payout_cents, payout_speed, status
       ) VALUES ($1, $2, $3, 0, $4, $5, $6, 'requested')
       RETURNING id`,
      [
        input.creatorId,
        preview.amountCents,
        preview.vatCents,
        preview.instantFeeCents,
        preview.netPayoutCents,
        preview.payoutSpeed,
      ],
    );
  } catch (err: unknown) {
    if ((err as { code?: string })?.code !== '42703') throw err;
    [payout] = await sql.query(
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
  }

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
  const fixedDeltaCreatorExpr = `LEAST($1::bigint, GREATEST(0::bigint, creator_pool_cap_cents - released_creator_cents))`;
  const fixedTargetFeeExpr = `GREATEST(
    released_fee_cents,
    LEAST(
      budget_cap_cents - (released_creator_cents + ${fixedDeltaCreatorExpr}),
      COALESCE(
        ROUND(
          (released_creator_cents + ${fixedDeltaCreatorExpr})::numeric
          * platform_fee_bps::numeric
          / NULLIF(10000 - platform_fee_bps, 0)
        )::bigint,
        0::bigint
      )
    )
  )`;
  const updatedRes = await sql.query(
    `UPDATE campaign_reservations
     SET
       last_delta_creator_cents = ${fixedDeltaCreatorExpr},
       last_delta_fee_cents = ${fixedTargetFeeExpr} - released_fee_cents,
       released_creator_cents = released_creator_cents + ${fixedDeltaCreatorExpr},
       released_fee_cents = ${fixedTargetFeeExpr},
       reserved_cents = GREATEST(
         0::bigint,
         budget_cap_cents
         - (released_creator_cents + ${fixedDeltaCreatorExpr})
         - ${fixedTargetFeeExpr}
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
    // 2b. Kein ausreichendes reserviertes Budget -> atomare Direktabbuchung aus brand_wallets.available_cents.
    // Beruecksichtigt ggf. bereits ueber die Kampagnen-Reservierung (149 EUR Flat-Fee) & bisherige Settlements gezahlte Fees,
    // ohne campaign_reservations ueber budget_cap_cents hinaus zu ueberschreiben (CHECK-Constraint bleibt strikt intakt).
    fundingSource = 'wallet';
    await ensureBrandWallet(sql, input.brandId);
    const ledger = await getCampaignCumulativeFeeTotals(sql, input.campaignId);
    let includedFeeCents: number;
    if (ledger.hasReservation) {
      const targetTotalFee = Math.max(
        ledger.alreadyFeeCents,
        calculateIncludedFeeForCreatorPayoutCents(ledger.alreadyCreatorCents + safeFixedCents, feeBps).feeCents,
      );
      includedFeeCents = Math.max(0, targetTotalFee - ledger.alreadyFeeCents);
    } else {
      includedFeeCents = calculateIncludedFeeForCreatorPayoutCents(safeFixedCents, feeBps).feeCents;
    }
    const totalDebit = safeFixedCents + includedFeeCents;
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
    grantedFeeCents = includedFeeCents;
    remainingReservedCents = ledger.reservedCents;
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

/**
 * Summiert bisherige Creator-Auszahlungen und Plattformgebuehren einer Kampagne ueber
 * campaign_reservations + submission_settlements + affiliate_conversions (ohne Doppelzaehlung
 * und ohne campaign_reservations ueber budget_cap_cents hinaus zu veraendern).
 */
async function getCampaignCumulativeFeeTotals(
  sql: SqlClient,
  campaignId: string,
): Promise<{
  hasReservation: boolean;
  reservedCents: number;
  alreadyCreatorCents: number;
  alreadyFeeCents: number;
}> {
  let existingRes: Record<string, unknown> | undefined;
  try {
    [existingRes] = await sql.query(
      `SELECT budget_cap_cents, platform_fee_bps, flat_fee_cents, reserved_cents,
              released_creator_cents, released_fee_cents
       FROM campaign_reservations
       WHERE campaign_id = $1
       LIMIT 1`,
      [campaignId],
    );
  } catch (err: unknown) {
    if ((err as { code?: string })?.code !== '42703') throw err;
    [existingRes] = await sql.query(
      `SELECT budget_cap_cents, platform_fee_bps, reserved_cents,
              released_creator_cents, released_fee_cents
       FROM campaign_reservations
       WHERE campaign_id = $1
       LIMIT 1`,
      [campaignId],
    );
  }

  let ssCreatorCents = 0;
  let ssFeeCents = 0;
  try {
    const [ssRow] = await sql.query(
      `SELECT COALESCE(SUM(amount_cents), 0)::bigint AS creator_cents,
              COALESCE(SUM(platform_fee_cents), 0)::bigint AS fee_cents
       FROM submission_settlements
       WHERE campaign_id = $1 AND status = 'counted'`,
      [campaignId],
    );
    ssCreatorCents = Math.max(0, Number(ssRow?.creator_cents || 0));
    ssFeeCents = Math.max(0, Number(ssRow?.fee_cents || 0));
  } catch (err: unknown) {
    if ((err as { code?: string })?.code !== '42P01') throw err;
  }

  let acCreatorCents = 0;
  let acFeeCents = 0;
  try {
    const [acRow] = await sql.query(
      `SELECT COALESCE(SUM(commission_cents), 0)::bigint AS creator_cents,
              COALESCE(SUM(platform_fee_cents), 0)::bigint AS fee_cents
       FROM affiliate_conversions
       WHERE campaign_id = $1 AND status = 'approved'`,
      [campaignId],
    );
    acCreatorCents = Math.max(0, Number(acRow?.creator_cents || 0));
    acFeeCents = Math.max(0, Number(acRow?.fee_cents || 0));
  } catch (err: unknown) {
    if ((err as { code?: string })?.code !== '42P01') throw err;
  }

  if (!existingRes) {
    return {
      hasReservation: false,
      reservedCents: 0,
      alreadyCreatorCents: ssCreatorCents + acCreatorCents,
      alreadyFeeCents: ssFeeCents + acFeeCents,
    };
  }

  const resReleasedCreator = Math.max(0, Number(existingRes.released_creator_cents || 0));
  const resReleasedFee = Math.max(0, Number(existingRes.released_fee_cents || 0));
  const knownFlatFee =
    existingRes.flat_fee_cents !== undefined
      ? Math.max(0, Number(existingRes.flat_fee_cents || 0))
      : resReleasedFee > ssFeeCents + acFeeCents
        ? resReleasedFee - ssFeeCents - acFeeCents
        : 0;

  return {
    hasReservation: true,
    reservedCents: Math.max(0, Number(existingRes.reserved_cents || 0)),
    alreadyCreatorCents: Math.max(resReleasedCreator, ssCreatorCents + acCreatorCents),
    alreadyFeeCents: Math.max(resReleasedFee, knownFlatFee + ssFeeCents + acFeeCents),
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
 * - Creator bekommt 100 % der Provision (0 % Creator-Gebuehr); Marken-Servicegebuehr (149 EUR Flat bis 1.000 EUR, darueber 15 %) wird im Wallet abgerechnet.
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

  // Pruefe kumulative Kampagnen-Abrechnungen (149 EUR Flat-Fee deckt erste ~1.000 EUR Volumen ab, darueber 15 % weiterlaufend)
  const ledger = await getCampaignCumulativeFeeTotals(sql, input.campaignId);
  let platformFeeCents: number;
  if (ledger.hasReservation && feeBps > 0) {
    const targetTotalFee = Math.max(
      ledger.alreadyFeeCents,
      Math.round(((ledger.alreadyCreatorCents + commissionCents) * feeBps) / 10_000),
    );
    platformFeeCents = Math.max(0, targetTotalFee - ledger.alreadyFeeCents);
  } else {
    platformFeeCents = Math.round((commissionCents * feeBps) / 10_000);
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

/* ============================================================================
 * BRAND WALLET REFUNDS (Mig 038) & ADMIN MANUAL SEPA CREATOR PAYOUTS
 * ============================================================================ */

export interface BrandRefundRequestView {
  id: string;
  brandId: string;
  amountCents: number;
  vatRateType: BrandVatRateType;
  vatCents: number;
  grossRefundCents: number;
  refundMethod: string;
  iban: string;
  accountHolder: string;
  reason: string;
  status: 'requested' | 'refunded' | 'rejected';
  providerRefundRef: string;
  stornoInvoiceNumber: string;
  sourceTopupId: string | null;
  sourceInvoiceNumber?: string;
  adminNote: string;
  processedByEmail: string;
  createdAt: string;
  processedAt: string | null;
}

/**
 * Erstellt eine atomare Erstattungsanfrage fuer ungenutztes Brand-Wallet-Guthaben:
 * - Prüft zuerst Existenz der Tabelle (kein Wallet-Abzug bei fehlender Mig 038).
 * - Bucht amountCents atomar von brand_wallets.available_cents ab (Schutz vor Doppelverwendung).
 * - Berechnet proportionale USt. gemaess letztem bezahlten Top-up bzw. Brand-Steuerprofil.
 */
export async function requestBrandWalletRefund(
  sql: SqlClient,
  input: {
    brandId: string;
    amountCents: number;
    iban?: string;
    accountHolder?: string;
    reason?: string;
  },
): Promise<BrandRefundRequestView> {
  const safeAmountCents = Math.round(input.amountCents);
  if (!Number.isInteger(safeAmountCents) || safeAmountCents < 100) {
    throw new Error('Der Erstattungsbetrag muss mindestens 1,00 € betragen.');
  }

  // Sicherstellen, dass Migration 038 eingespielt ist, BEVOR available_cents abgebucht wird
  await sql.query(`SELECT 1 FROM brand_refund_requests LIMIT 0`);

  const wallet = await ensureBrandWallet(sql, input.brandId);

  let sourceTopupId: string | null = null;
  let sourceInvoiceNumber = '';
  let vatRateType: BrandVatRateType = calculateBrandTopupBreakdown(safeAmountCents, 'bank_transfer', {
    country: wallet.billingCountry,
    vatId: wallet.billingVatId,
  }).vatRateType;

  try {
    const [lastTopup] = await sql.query(
      `SELECT id, invoice_number, vat_rate_type, method, provider_ref
       FROM wallet_topups
       WHERE brand_id = $1 AND status = 'succeeded'
       ORDER BY created_at DESC
       LIMIT 1`,
      [input.brandId],
    );
    if (lastTopup?.id) {
      sourceTopupId = String(lastTopup.id);
      sourceInvoiceNumber = String(lastTopup.invoice_number || '');
      if (
        lastTopup.vat_rate_type
        && ['de_19', 'eu_reverse_charge', 'non_eu_export', 'legacy_0'].includes(String(lastTopup.vat_rate_type))
      ) {
        vatRateType = String(lastTopup.vat_rate_type) as BrandVatRateType;
      }
    }
  } catch (err: unknown) {
    if ((err as { code?: string })?.code !== '42703') throw err;
  }

  const vatCents = vatRateType === 'de_19' ? Math.round(safeAmountCents * 0.19) : 0;
  const grossRefundCents = safeAmountCents + vatCents;
  const cleanIban = String(input.iban || '').replace(/\s+/g, '').toUpperCase().slice(0, 40);
  const cleanHolder = String(input.accountHolder || wallet.billingCompany || '').trim().slice(0, 140);
  const cleanReason = String(input.reason || '').trim().slice(0, 400);

  // Atomarer Abzug aus brand_wallets.available_cents
  const debited = await sql.query(
    `UPDATE brand_wallets
     SET available_cents = available_cents - $1, updated_at = now()
     WHERE brand_id = $2 AND available_cents >= $1
     RETURNING available_cents`,
    [safeAmountCents, input.brandId],
  );
  if (debited.length === 0) {
    throw new Error('Dein verfügbares (nicht reserviertes) Wallet-Guthaben reicht für diesen Erstattungsbetrag nicht aus.');
  }

  const [created] = await sql.query(
    `INSERT INTO brand_refund_requests (
       brand_id, amount_cents, vat_rate_type, vat_cents, gross_refund_cents,
       refund_method, iban, account_holder, reason, status, source_topup_id
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'requested', $10)
     RETURNING id, brand_id, amount_cents, vat_rate_type, vat_cents, gross_refund_cents,
               refund_method, iban, account_holder, reason, status, provider_refund_ref,
               storno_invoice_number, source_topup_id, admin_note, processed_by_email,
               created_at, processed_at`,
    [
      input.brandId,
      safeAmountCents,
      vatRateType,
      vatCents,
      grossRefundCents,
      cleanIban ? 'sepa_manual' : 'stripe_or_sepa',
      cleanIban,
      cleanHolder,
      cleanReason,
      sourceTopupId,
    ],
  );

  return {
    id: String(created.id),
    brandId: String(created.brand_id),
    amountCents: Number(created.amount_cents),
    vatRateType: String(created.vat_rate_type) as BrandVatRateType,
    vatCents: Number(created.vat_cents),
    grossRefundCents: Number(created.gross_refund_cents),
    refundMethod: String(created.refund_method),
    iban: String(created.iban || ''),
    accountHolder: String(created.account_holder || ''),
    reason: String(created.reason || ''),
    status: String(created.status) as 'requested' | 'refunded' | 'rejected',
    providerRefundRef: String(created.provider_refund_ref || ''),
    stornoInvoiceNumber: String(created.storno_invoice_number || ''),
    sourceTopupId: created.source_topup_id ? String(created.source_topup_id) : null,
    sourceInvoiceNumber,
    adminNote: String(created.admin_note || ''),
    processedByEmail: String(created.processed_by_email || ''),
    createdAt: new Date(String(created.created_at)).toISOString(),
    processedAt: created.processed_at ? new Date(String(created.processed_at)).toISOString() : null,
  };
}

export async function listBrandRefundRequests(
  sql: SqlClient,
  brandId: string,
): Promise<BrandRefundRequestView[]> {
  try {
    const rows = await sql.query(
      `SELECT r.id, r.brand_id, r.amount_cents, r.vat_rate_type, r.vat_cents, r.gross_refund_cents,
              r.refund_method, r.iban, r.account_holder, r.reason, r.status, r.provider_refund_ref,
              r.storno_invoice_number, r.source_topup_id, r.admin_note, r.processed_by_email,
              r.created_at, r.processed_at,
              COALESCE(t.invoice_number, '') AS source_invoice_number
       FROM brand_refund_requests r
       LEFT JOIN wallet_topups t ON t.id = r.source_topup_id
       WHERE r.brand_id = $1
       ORDER BY r.created_at DESC
       LIMIT 25`,
      [brandId],
    );
    return rows.map((r: any) => ({
      id: String(r.id),
      brandId: String(r.brand_id),
      amountCents: Number(r.amount_cents || 0),
      vatRateType: String(r.vat_rate_type || 'de_19') as BrandVatRateType,
      vatCents: Number(r.vat_cents || 0),
      grossRefundCents: Number(r.gross_refund_cents || 0),
      refundMethod: String(r.refund_method || 'stripe_or_sepa'),
      iban: String(r.iban || ''),
      accountHolder: String(r.account_holder || ''),
      reason: String(r.reason || ''),
      status: String(r.status) as 'requested' | 'refunded' | 'rejected',
      providerRefundRef: String(r.provider_refund_ref || ''),
      stornoInvoiceNumber: String(r.storno_invoice_number || ''),
      sourceTopupId: r.source_topup_id ? String(r.source_topup_id) : null,
      sourceInvoiceNumber: String(r.source_invoice_number || ''),
      adminNote: String(r.admin_note || ''),
      processedByEmail: String(r.processed_by_email || ''),
      createdAt: new Date(String(r.created_at)).toISOString(),
      processedAt: r.processed_at ? new Date(String(r.processed_at)).toISOString() : null,
    }));
  } catch (err: unknown) {
    if ((err as { code?: string })?.code === '42P01') return [];
    throw err;
  }
}

/**
 * Finalisiert eine offene Brand-Erstattungsanfrage (Approve mit Stornonummer ST-... ODER Reject mit Rückbuchung ins Wallet).
 */
export async function finalizeBrandWalletRefund(
  sql: SqlClient,
  input: {
    refundRequestId: string;
    action: 'approve' | 'reject';
    refundMethod?: 'stripe_refund' | 'sepa_manual';
    providerRefundRef?: string;
    adminNote?: string;
    processedByEmail: string;
  },
): Promise<{
  transitionedNow: boolean;
  request: BrandRefundRequestView;
}> {
  if (input.action === 'reject') {
    const updated = await sql.query(
      `UPDATE brand_refund_requests
       SET status = 'rejected',
           admin_note = $2,
           processed_by_email = $3,
           processed_at = now()
       WHERE id = $1 AND status = 'requested'
       RETURNING id, brand_id, amount_cents, vat_rate_type, vat_cents, gross_refund_cents,
                 refund_method, iban, account_holder, reason, status, provider_refund_ref,
                 storno_invoice_number, source_topup_id, admin_note, processed_by_email,
                 created_at, processed_at`,
      [input.refundRequestId, String(input.adminNote || '').slice(0, 400), input.processedByEmail],
    );
    if (updated.length === 0) {
      throw new Error('Offene Erstattungsanfrage nicht gefunden oder bereits bearbeitet.');
    }
    const row = updated[0];
    await sql.query(
      `UPDATE brand_wallets
       SET available_cents = available_cents + $1, updated_at = now()
       WHERE brand_id = $2`,
      [Number(row.amount_cents), String(row.brand_id)],
    );
    return {
      transitionedNow: true,
      request: {
        id: String(row.id),
        brandId: String(row.brand_id),
        amountCents: Number(row.amount_cents),
        vatRateType: String(row.vat_rate_type) as BrandVatRateType,
        vatCents: Number(row.vat_cents),
        grossRefundCents: Number(row.gross_refund_cents),
        refundMethod: String(row.refund_method),
        iban: String(row.iban || ''),
        accountHolder: String(row.account_holder || ''),
        reason: String(row.reason || ''),
        status: 'rejected',
        providerRefundRef: String(row.provider_refund_ref || ''),
        stornoInvoiceNumber: String(row.storno_invoice_number || ''),
        sourceTopupId: row.source_topup_id ? String(row.source_topup_id) : null,
        adminNote: String(row.admin_note || ''),
        processedByEmail: String(row.processed_by_email || ''),
        createdAt: new Date(String(row.created_at)).toISOString(),
        processedAt: row.processed_at ? new Date(String(row.processed_at)).toISOString() : null,
      },
    };
  }

  const year = new Date().getFullYear();
  const suffix = Math.floor(100000 + Math.random() * 900000);
  const stornoNumber = `ST-${year}-${suffix}`;
  const updated = await sql.query(
    `UPDATE brand_refund_requests
     SET status = 'refunded',
         refund_method = COALESCE($2, refund_method),
         provider_refund_ref = $3,
         storno_invoice_number = $4,
         admin_note = $5,
         processed_by_email = $6,
         processed_at = now()
     WHERE id = $1 AND status = 'requested'
     RETURNING id, brand_id, amount_cents, vat_rate_type, vat_cents, gross_refund_cents,
               refund_method, iban, account_holder, reason, status, provider_refund_ref,
               storno_invoice_number, source_topup_id, admin_note, processed_by_email,
               created_at, processed_at`,
    [
      input.refundRequestId,
      input.refundMethod || 'sepa_manual',
      String(input.providerRefundRef || '').slice(0, 160),
      stornoNumber,
      String(input.adminNote || '').slice(0, 400),
      input.processedByEmail,
    ],
  );
  if (updated.length === 0) {
    throw new Error('Offene Erstattungsanfrage nicht gefunden oder bereits bearbeitet.');
  }
  const row = updated[0];
  return {
    transitionedNow: true,
    request: {
      id: String(row.id),
      brandId: String(row.brand_id),
      amountCents: Number(row.amount_cents),
      vatRateType: String(row.vat_rate_type) as BrandVatRateType,
      vatCents: Number(row.vat_cents),
      grossRefundCents: Number(row.gross_refund_cents),
      refundMethod: String(row.refund_method),
      iban: String(row.iban || ''),
      accountHolder: String(row.account_holder || ''),
      reason: String(row.reason || ''),
      status: 'refunded',
      providerRefundRef: String(row.provider_refund_ref || ''),
      stornoInvoiceNumber: String(row.storno_invoice_number || ''),
      sourceTopupId: row.source_topup_id ? String(row.source_topup_id) : null,
      adminNote: String(row.admin_note || ''),
      processedByEmail: String(row.processed_by_email || ''),
      createdAt: new Date(String(row.created_at)).toISOString(),
      processedAt: row.processed_at ? new Date(String(row.processed_at)).toISOString() : null,
    },
  };
}

/**
 * Admin-Fallback fuer manuelle SEPA-Bankueberweisung an einen Creator (z. B. wenn Brand per Bankrechnung gezahlt hat
 * oder Stripe Connect KYC noch hakt):
 * - Erzwingt weiterhin vollstaendige DAC7- & § 14 Abs. 2 UStG Steuerdaten!
 * - Bucht amountCents atomar von available_cents -> paid_out_cents und legt creator_payouts (status = 'paid') an.
 */
export async function recordManualAdminCreatorPayout(
  sql: SqlClient,
  input: {
    creatorId: string;
    amountCents: number;
    bankReference: string;
    processedByEmail: string;
  },
): Promise<{
  payoutId: string;
  preview: PayoutPreview;
  taxProfile: CreatorTaxProfile;
}> {
  const safeAmountCents = Math.round(input.amountCents);
  if (!Number.isInteger(safeAmountCents) || safeAmountCents < 100) {
    throw new Error('Der Auszahlungsbetrag muss mindestens 1,00 € betragen.');
  }
  const cleanRef = String(input.bankReference || '').trim().slice(0, 120);
  if (!cleanRef) {
    throw new Error('Bitte gib eine eindeutige SEPA-Überweisungsreferenz an (z. B. SEPA-2026-001).');
  }

  const taxProfile = await getCreatorTaxProfile(sql, input.creatorId);
  const taxValidation = validateCreatorTaxProfileForPayout(taxProfile);
  if (!taxValidation.valid || !taxProfile) {
    throw new Error(`Steuerprofil des Creators unvollständig (DAC7 / § 14 UStG): ${taxValidation.missingFields.join(', ')}.`);
  }

  const preview = calculateCreatorPayoutPreview(
    safeAmountCents,
    'standard',
    taxProfile.country,
    taxProfile.smallBusiness,
  );

  await ensureCreatorBalance(sql, input.creatorId);
  const debited = await sql.query(
    `UPDATE creator_balances
     SET available_cents = available_cents - $1,
         paid_out_cents = paid_out_cents + $1,
         updated_at = now()
     WHERE creator_id = $2 AND available_cents >= $1
     RETURNING creator_id`,
    [preview.amountCents, input.creatorId],
  );
  if (debited.length === 0) {
    throw new Error('Verfügbares Creator-Guthaben reicht für diesen Auszahlungsbetrag nicht aus.');
  }

  let payout: Record<string, unknown>;
  try {
    [payout] = await sql.query(
      `INSERT INTO creator_payouts (
         creator_id, amount_cents, vat_cents, platform_fee_cents, instant_fee_cents,
         net_payout_cents, payout_speed, status, provider_payout_ref,
         payout_channel, manual_reference, processed_by_email, paid_at
       ) VALUES ($1, $2, $3, 0, 0, $4, 'standard', 'paid', $5, 'manual_sepa', $5, $6, now())
       RETURNING id`,
      [
        input.creatorId,
        preview.amountCents,
        preview.vatCents,
        preview.netPayoutCents,
        cleanRef,
        input.processedByEmail,
      ],
    );
  } catch (err: unknown) {
    if ((err as { code?: string })?.code !== '42703') throw err;
    [payout] = await sql.query(
      `INSERT INTO creator_payouts (
         creator_id, amount_cents, platform_fee_cents, instant_fee_cents,
         net_payout_cents, payout_speed, status, provider_payout_ref, paid_at
       ) VALUES ($1, $2, 0, 0, $3, 'standard', 'paid', $4, now())
       RETURNING id`,
      [input.creatorId, preview.amountCents, preview.netPayoutCents, cleanRef],
    );
  }

  return {
    payoutId: String(payout.id),
    preview,
    taxProfile,
  };
}

