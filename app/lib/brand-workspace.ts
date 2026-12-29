import crypto from 'node:crypto';
import type { getDatabase } from '@/app/lib/database';
import { BRAND_LOGIN_TTL_MINUTES } from '@/app/lib/brand-login-email';
import { humanizePriceText, safePortfolioUrl } from '@/app/lib/creator-public';
import {
  CAMPAIGN_FLAT_FEE_CENTS,
  CAMPAIGN_FLAT_FEE_EUR,
  calculateCountedTkpCents,
  getActivePromo,
  isFreeDirectFixedCampaign,
  STANDARD_BRAND_FEE_BPS,
} from '@/app/lib/platform-pricing';
import {
  calculateBrandTopupBreakdown,
  formatBrandBillingAddress,
  normalizeBrandBillingCountry,
  normalizeBrandVatId,
  splitBudgetCapCents,
  type BrandBillingProfile,
} from '@/app/lib/payments-ledger';
import {
  detectHighRiskKeywords,
  getHighRiskFeeBps,
  isHighRiskCategory,
  normalizeIndustryCategory,
  type BrandBillingTier,
  type BrandComplianceStatus,
  type IndustryCategory,
} from '@/app/lib/high-risk-compliance';

type DatabaseClient = ReturnType<typeof getDatabase>;

export type CompensationModel = 'fixed' | 'tkp' | 'hybrid' | 'affiliate' | 'retainer' | 'barter';
export type AffiliateType = 'percent' | 'fixed_per_sale';
export type CampaignVisibility = 'invite_only' | 'open';
export type CampaignStatus = 'draft' | 'active' | 'paused' | 'completed';
export type ApplicationStatus = 'invited' | 'applied' | 'shortlisted' | 'selected' | 'delivered' | 'approved' | 'declined';
export type SubmissionPlatform = 'tiktok' | 'instagram' | 'youtube' | 'linkedin' | 'other';
export type SubmissionStatus = 'submitted' | 'revision_requested' | 'approved' | 'rejected';
export type SubmissionAiDisclosureStatus = 'unspecified' | 'human_only' | 'ai_assisted';

export interface BrandAccount {
  id: string;
  email: string;
  contactName: string;
  companyName: string;
  website: string;
  emailVerifiedAt: string | null;
  industryCategory: IndustryCategory;
  billingTier: BrandBillingTier;
  complianceStatus: BrandComplianceStatus;
  highRiskFeeBps: number;
}

export interface CampaignSummary {
  id: string;
  publicId: string;
  title: string;
  brandDisplayName: string;
  brandLogoUrl?: string;
  brandWebsite?: string;
  niche: string;
  platforms: string[];
  deliverables: string;
  compensationModel: CompensationModel;
  budgetPerVideoEur: number | null;
  totalBudgetEur: number | null;
  tkpEurCents: number | null;
  maxPayoutPerCreatorCents?: number | null;
  countingEndsAt?: string | null;
  affiliateEnabled?: boolean;
  affiliateType?: AffiliateType;
  affiliateRateBps?: number | null;
  affiliateFixedCents?: number | null;
  affiliateTargetUrl?: string;
  retainerMonthlyEur?: number | null;
  retainerVideosPerMonth?: number | null;
  retainerMinMonths?: number | null;
  retainerPerks?: string;
  requiresHighRiskBilling?: boolean;
  requiresProductChoice: boolean;
  productChoicePrompt: string;
  discountCode: string;
  briefingChecklist: string[];
  requiredMention: string;
  requiredHashtags: string;
  reportShareToken: string | null;
  usageRights: string;
  deadline: string;
  visibility: CampaignVisibility;
  status: CampaignStatus;
  createdAt: string;
  counts: {
    invited: number;
    applied: number;
    selected: number;
    submissions: number;
    approvedSubmissions: number;
  };
  metrics: {
    totalViews: number;
    totalLikes: number;
    totalComments: number;
    totalShares: number;
    totalSpendEurCents: number;
    accruedPayoutEur: number;
    remainingBudgetEur: number | null;
    capReached: boolean;
  };
}

export interface CampaignApplicationView {
  id: string;
  creatorPublicId: string;
  creatorName: string;
  creatorCity: string;
  creatorTopics: string;
  creatorPrice: string;
  creatorPortfolio: string[];
  verifiedSocials: Array<{ platform: string; handle: string; url: string; verifiedAt: string | null }>;
  contactEmail: string | null;
  source: 'invited' | 'applied';
  status: ApplicationStatus;
  creatorPitch: string;
  proposedFeeEur: number | null;
  availabilityNote: string;
  targetPlatforms: string[];
  productChoice: string;
  brandNote: string;
  affiliateCode?: string | null;
  affiliateClicks?: number;
  updatedAt: string;
}

export interface CampaignSubmissionView {
  id: string;
  applicationId: string;
  creatorPublicId: string;
  creatorName: string;
  platform: SubmissionPlatform;
  contentUrl: string;
  title: string;
  status: SubmissionStatus;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  spendEurCents: number;
  tkpEarnedEur: number;
  billedBlocks: number;
  reviewNote: string;
  checklistPassed: boolean;
  engagementRatePct: number;
  effectiveCpmEur: number | null;
  metricsSource: 'manual' | 'oembed' | 'api';
  lastTrackedAt: string | null;
  aiDisclosureStatus?: SubmissionAiDisclosureStatus;
  aiDisclosureNote?: string;
  aiConfirmedAt?: string | null;
  createdAt: string;
}

export interface CampaignPerformanceReport {
  totalSubmissions: number;
  approvedSubmissions: number;
  totalViews: number;
  approvedViews: number;
  totalLikes: number;
  totalComments: number;
  totalShares: number;
  totalEngagements: number;
  engagementRatePct: number;
  totalSpendEur: number;
  accruedTkpEur: number;
  approvedPayoutEur: number;
  cappedPayoutEur: number;
  remainingBudgetEur: number | null;
  capReached: boolean;
  viewsUntilCap: number | null;
  maxCapViews: number | null;
  effectiveCpmEur: number | null;
  budgetUtilizationPct: number | null;
  byPlatform: Array<{
    platform: SubmissionPlatform;
    submissions: number;
    views: number;
    engagements: number;
    engagementRatePct: number;
  }>;
  byCreator: Array<{
    creatorPublicId: string;
    creatorName: string;
    submissions: number;
    views: number;
    engagements: number;
    engagementRatePct: number;
    spendEur: number;
    tkpEarnedEur: number;
    creatorCapReached?: boolean;
    effectiveCpmEur: number | null;
  }>;
}

export interface CampaignReservationView {
  budgetCapCents: number;
  platformFeeBps: number;
  flatFeeCents: number;
  creatorPoolCapCents: number;
  reservedCents: number;
  releasedCreatorCents: number;
  releasedFeeCents: number;
  status: 'active' | 'closed';
}

export interface CampaignSettledInvoiceLink {
  id: string;
  invoiceNumber: string;
  amountCents: number;
  vatCents: number;
  totalChargedCents: number;
  method: string;
  createdAt: string;
}

export interface CampaignBillingSummaryView {
  budgetCapCents: number;
  platformFeeBps: number;
  flatFeeCents: number;
  flatFeeApplied: boolean;
  creatorPoolCapCents: number;
  platformFeeCapCents: number;
  vatRateType: 'de_19' | 'eu_reverse_charge' | 'non_eu_export' | 'legacy_0';
  vatCents: number;
  grossTotalCents: number;
  billingCompany: string;
  billingEmail: string;
  billingAddress: string;
  billingCountry: string;
  billingVatId: string;
  walletAvailableCents: number;
  walletReservedCents: number;
  settledInvoices: CampaignSettledInvoiceLink[];
}

export interface BrandCampaignDetail {
  campaign: CampaignSummary & { description: string };
  applications: CampaignApplicationView[];
  submissions: CampaignSubmissionView[];
  report: CampaignPerformanceReport;
  reservation?: CampaignReservationView | null;
  billingSummary?: CampaignBillingSummaryView | null;
}

export interface CreatorCampaignItem {
  applicationId: string | null;
  campaignPublicId: string;
  title: string;
  brandDisplayName: string;
  brandLogoUrl?: string;
  brandWebsite?: string;
  description: string;
  niche: string;
  platforms: string[];
  deliverables: string;
  compensationModel: CompensationModel;
  budgetPerVideoEur: number | null;
  totalBudgetEur: number | null;
  tkpEurCents: number | null;
  maxPayoutPerCreatorCents?: number | null;
  countingEndsAt?: string | null;
  affiliateEnabled?: boolean;
  affiliateType?: AffiliateType;
  affiliateRateBps?: number | null;
  affiliateFixedCents?: number | null;
  affiliateTargetUrl?: string;
  affiliateCode?: string | null;
  affiliateClicks?: number;
  retainerMonthlyEur?: number | null;
  retainerVideosPerMonth?: number | null;
  retainerMinMonths?: number | null;
  retainerPerks?: string;
  requiresHighRiskBilling?: boolean;
  requiresProductChoice: boolean;
  productChoicePrompt: string;
  discountCode: string;
  briefingChecklist: string[];
  requiredMention: string;
  requiredHashtags: string;
  remainingBudgetEur: number | null;
  capReached: boolean;
  usageRights: string;
  deadline: string;
  status: ApplicationStatus | 'open';
  source: 'invited' | 'applied' | 'open';
  creatorPitch: string;
  proposedFeeEur: number | null;
  availabilityNote: string;
  targetPlatforms: string[];
  productChoice: string;
  submissions: Array<{
    id: string;
    platform: SubmissionPlatform;
    contentUrl: string;
    title: string;
    status: SubmissionStatus;
    views: number;
    likes: number;
    comments: number;
    shares: number;
    reviewNote?: string;
    aiDisclosureStatus?: SubmissionAiDisclosureStatus;
    aiDisclosureNote?: string;
    createdAt: string;
  }>;
}

export interface CreatorSocialConnection {
  id: string;
  platform: string;
  handle: string;
  url: string;
  followers: number | null;
  canonicalHandle: string | null;
  verificationCode: string | null;
  verificationMethod: string | null;
  verifiedAt: string | null;
}

export const cleanText = (value: unknown, max: number) =>
  String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

export const cleanMultiline = (value: unknown, max: number) =>
  String(value ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\u0000/g, '')
    .trim()
    .slice(0, max);

export const toPositiveIntOrNull = (value: unknown, max = 1_000_000): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < 0 || n > max) return null;
  return n;
};

function berlinEndOfDayToIso(year: number, month: number, day: number): string | null {
  if (year < 2024 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return null;
  }
  const probeUtc = new Date(Date.UTC(year, month - 1, day, 22, 0, 0));
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Berlin',
    timeZoneName: 'shortOffset',
  }).formatToParts(probeUtc);
  const tzName = parts.find((p) => p.type === 'timeZoneName')?.value || 'GMT+1';
  const offsetMatch = tzName.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/i);
  const sign = offsetMatch?.[1] === '-' ? -1 : 1;
  const offsetHours = offsetMatch ? Number(offsetMatch[2]) : 1;
  const offsetMinutes = offsetMatch?.[3] ? Number(offsetMatch[3]) : 0;
  const totalOffsetMs = sign * (offsetHours * 60 + offsetMinutes) * 60_000;
  const localEndMs = Date.UTC(year, month - 1, day, 23, 59, 59);
  return new Date(localEndMs - totalOffsetMs).toISOString();
}

export function parseCountingEndsAt(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = cleanText(raw, 64);
  if (!trimmed) return null;

  const isoDate = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDate) {
    return berlinEndOfDayToIso(Number(isoDate[1]), Number(isoDate[2]), Number(isoDate[3]));
  }
  const deDate = trimmed.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (deDate) {
    return berlinEndOfDayToIso(Number(deDate[3]), Number(deDate[2]), Number(deDate[1]));
  }
  const parsed = Date.parse(trimmed);
  if (!Number.isFinite(parsed)) return null;
  const year = new Date(parsed).getUTCFullYear();
  if (year < 2024 || year > 2100) return null;
  return new Date(parsed).toISOString();
}

export function parseMaxPayoutPerCreatorCents(input: {
  maxPayoutPerCreatorCents?: unknown;
  maxPayoutPerCreatorEur?: unknown;
}): number | null {
  if (
    input.maxPayoutPerCreatorCents !== undefined
    && input.maxPayoutPerCreatorCents !== null
    && input.maxPayoutPerCreatorCents !== ''
  ) {
    const cents = Math.round(Number(input.maxPayoutPerCreatorCents));
    if (Number.isFinite(cents) && cents > 0 && cents <= 100_000_000) return cents;
    return null;
  }
  if (
    input.maxPayoutPerCreatorEur !== undefined
    && input.maxPayoutPerCreatorEur !== null
    && input.maxPayoutPerCreatorEur !== ''
  ) {
    const eur = Number(String(input.maxPayoutPerCreatorEur).replace(',', '.'));
    if (Number.isFinite(eur) && eur > 0 && eur <= 1_000_000) return Math.round(eur * 100);
    return null;
  }
  return null;
}

export function detectSubmissionPlatform(url: string): SubmissionPlatform {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    if (host.includes('tiktok.com') || host === 'vm.tiktok.com') return 'tiktok';
    if (host.includes('instagram.com') || host === 'instagr.am') return 'instagram';
    if (host.includes('youtube.com') || host === 'youtu.be') return 'youtube';
    if (host.includes('linkedin.com')) return 'linkedin';
    return 'other';
  } catch {
    return 'other';
  }
}

export function normalizeSocialHandle(platform: string, rawInput: string): { handle: string; url: string } | null {
  const value = cleanText(rawInput, 250);
  if (!value) return null;
  const normalizedPlatform = platform.toLowerCase();

  let handle = value;
  if (/^https?:\/\//i.test(value)) {
    try {
      const parsed = new URL(value);
      const segments = parsed.pathname.split('/').filter(Boolean);
      const first = segments[0] || '';
      handle = first.replace(/^@/, '');
    } catch {
      return null;
    }
  } else {
    handle = value.replace(/^@/, '').split(/[/?#\s]/)[0] || '';
  }

  handle = handle.toLowerCase().replace(/[^a-z0-9._-]/g, '');
  if (!handle || handle.length < 2 || handle.length > 60) return null;

  if (normalizedPlatform === 'instagram') {
    return { handle, url: `https://www.instagram.com/${handle}/` };
  }
  if (normalizedPlatform === 'tiktok') {
    return { handle, url: `https://www.tiktok.com/@${handle}` };
  }
  if (normalizedPlatform === 'youtube') {
    return { handle, url: `https://www.youtube.com/@${handle}` };
  }
  return null;
}

export function generateCampaignPublicId(): string {
  return `CMP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

export const ALLOWED_CAMPAIGN_PLATFORMS = new Set([
  'tiktok',
  'instagram',
  'youtube',
  'linkedin',
  'tiktok_shop',
  'meta_ads',
  'files_only',
]);

export function sanitizeCampaignPlatforms(rawPlatforms: unknown): string[] {
  if (!Array.isArray(rawPlatforms)) return [];
  return [
    ...new Set(
      rawPlatforms
        .map((p) => String(p ?? '').toLowerCase().trim())
        .filter((p) => ALLOWED_CAMPAIGN_PLATFORMS.has(p)),
    ),
  ];
}

export function validateCampaignBusinessRules(input: {
  compensationModel: CompensationModel;
  totalBudgetEur: number | null;
  platforms: string[];
  affiliateEnabled?: boolean;
  requiresHighRiskBilling?: boolean;
}): { ok: true } | { ok: false; error: string } {
  if (!input.platforms.length) {
    return { ok: false, error: 'Bitte wähle mindestens eine Plattform aus.' };
  }
  const isFreeDirectFixed = isFreeDirectFixedCampaign({
    compensationModel: input.compensationModel,
    affiliateEnabled: input.affiliateEnabled,
    requiresHighRiskBilling: input.requiresHighRiskBilling,
  });
  if (isFreeDirectFixed) {
    return { ok: true };
  }
  if (
    (['tkp', 'hybrid', 'retainer'].includes(input.compensationModel)
      || (input.compensationModel === 'fixed' && Boolean(input.affiliateEnabled))
      || Boolean(input.requiresHighRiskBilling))
    && (!input.totalBudgetEur || input.totalBudgetEur < CAMPAIGN_FLAT_FEE_EUR)
  ) {
    return {
      ok: false,
      error:
        input.compensationModel === 'tkp'
          ? `Für jede View-Kampagne ist eine feste Budget-Obergrenze von mindestens ${CAMPAIGN_FLAT_FEE_EUR} € netto Pflicht (inkl. 149 € Netzwerk-Fee).`
          : `Für dieses Kampagnenmodell ist eine feste Budget-Obergrenze von mindestens ${CAMPAIGN_FLAT_FEE_EUR} € netto Pflicht (inkl. 149 € Netzwerk-Fee).`,
    };
  }
  if (
    ['affiliate', 'barter'].includes(input.compensationModel)
    && input.totalBudgetEur != null
    && input.totalBudgetEur < CAMPAIGN_FLAT_FEE_EUR
  ) {
    return {
      ok: false,
      error: `Die einmalige Netzwerk-Fee pro Kampagne beträgt ${CAMPAIGN_FLAT_FEE_EUR} € netto (inkl. bis zu 1.000 € Volumen). Bitte gib mindestens ${CAMPAIGN_FLAT_FEE_EUR} € an.`,
    };
  }
  return { ok: true };
}

export async function findBrandByEmail(sql: DatabaseClient, rawEmail: string): Promise<BrandAccount | null> {
  const email = cleanText(rawEmail, 254).toLowerCase();
  if (!email) return null;
  try {
    const [existing] = (await sql.query(
      `SELECT id, email, contact_name, company_name, website, email_verified_at,
              industry_category, billing_tier, compliance_status, high_risk_fee_bps
       FROM brand_accounts WHERE lower(btrim(email)) = lower($1) LIMIT 1`,
      [email],
    )) as unknown as Array<any>;
    return existing ? mapBrandAccount(existing) : null;
  } catch (err: any) {
    if (err?.code !== '42703') throw err;
    const [existing] = (await sql.query(
      `SELECT id, email, contact_name, company_name, website, email_verified_at
       FROM brand_accounts WHERE lower(btrim(email)) = lower($1) LIMIT 1`,
      [email],
    )) as unknown as Array<any>;
    return existing ? mapBrandAccount(existing) : null;
  }
}

export async function upsertBrandAccount(
  sql: DatabaseClient,
  input: { email: string; contactName?: string; companyName?: string; website?: string; industryCategory?: string },
): Promise<BrandAccount> {
  const email = cleanText(input.email, 254).toLowerCase();
  const contactName = cleanText(input.contactName, 120);
  const companyName = cleanText(input.companyName, 140);
  const website = input.website ? safePortfolioUrl(cleanText(input.website, 300)) || '' : '';

  const explicitCategory = input.industryCategory ? normalizeIndustryCategory(input.industryCategory) : null;
  const detected = detectHighRiskKeywords(companyName, email, website);
  const effectiveCategory: IndustryCategory =
    explicitCategory && explicitCategory !== 'standard'
      ? explicitCategory
      : detected.flagged
        ? detected.suggestedCategory
        : explicitCategory || 'standard';
  const highRisk = isHighRiskCategory(effectiveCategory);
  const billingTier: BrandBillingTier = highRisk ? 'high_risk_custom' : 'stripe_standard';
  const complianceStatus: BrandComplianceStatus = highRisk ? 'review_required' : 'approved';
  const highRiskFeeBps = highRisk ? getHighRiskFeeBps(effectiveCategory) : 2200;

  let existing: any;
  let hasComplianceCols = true;
  try {
    const [row] = (await sql.query(
      `SELECT id, email, contact_name, company_name, website, email_verified_at,
              industry_category, billing_tier, compliance_status, high_risk_fee_bps
       FROM brand_accounts WHERE lower(btrim(email)) = lower($1) LIMIT 1`,
      [email],
    )) as unknown as Array<any>;
    existing = row;
  } catch (err: any) {
    if (err?.code !== '42703') throw err;
    hasComplianceCols = false;
    const [row] = (await sql.query(
      `SELECT id, email, contact_name, company_name, website, email_verified_at
       FROM brand_accounts WHERE lower(btrim(email)) = lower($1) LIMIT 1`,
      [email],
    )) as unknown as Array<any>;
    existing = row;
  }

  if (existing) {
    const nextName = contactName || String(existing.contact_name || '');
    const nextCompany = companyName || String(existing.company_name || '');
    const nextWebsite = website || String(existing.website || '');
    if (hasComplianceCols) {
      const nextCategory =
        highRisk || (explicitCategory && explicitCategory !== 'standard')
          ? effectiveCategory
          : normalizeIndustryCategory(existing.industry_category);
      const nextTier: BrandBillingTier =
        existing.billing_tier === 'high_risk_custom' || isHighRiskCategory(nextCategory)
          ? 'high_risk_custom'
          : 'stripe_standard';
      const nextCompliance: BrandComplianceStatus =
        existing.compliance_status === 'custom_psp_active'
          ? 'custom_psp_active'
          : nextTier === 'high_risk_custom'
            ? 'review_required'
            : ((existing.compliance_status as BrandComplianceStatus) || 'approved');
      const nextFeeBps = nextTier === 'high_risk_custom' ? getHighRiskFeeBps(nextCategory) : Number(existing.high_risk_fee_bps || 2200);
      const [updated] = (await sql.query(
        `UPDATE brand_accounts
         SET contact_name = $2, company_name = $3, website = NULLIF($4, ''),
             industry_category = $5, billing_tier = $6, compliance_status = $7, high_risk_fee_bps = $8,
             updated_at = now()
         WHERE id = $1
         RETURNING id, email, contact_name, company_name, website, email_verified_at,
                   industry_category, billing_tier, compliance_status, high_risk_fee_bps`,
        [existing.id, nextName, nextCompany, nextWebsite, nextCategory, nextTier, nextCompliance, nextFeeBps],
      )) as unknown as Array<any>;
      return mapBrandAccount(updated);
    }
    const [updated] = (await sql.query(
      `UPDATE brand_accounts
       SET contact_name = $2, company_name = $3, website = NULLIF($4, ''), updated_at = now()
       WHERE id = $1
       RETURNING id, email, contact_name, company_name, website, email_verified_at`,
      [existing.id, nextName, nextCompany, nextWebsite],
    )) as unknown as Array<any>;
    return mapBrandAccount(updated);
  }

  if (hasComplianceCols) {
    const [created] = (await sql.query(
      `INSERT INTO brand_accounts (
         email, contact_name, company_name, website,
         industry_category, billing_tier, compliance_status, high_risk_fee_bps
       )
       VALUES ($1, $2, $3, NULLIF($4, ''), $5, $6, $7, $8)
       RETURNING id, email, contact_name, company_name, website, email_verified_at,
                 industry_category, billing_tier, compliance_status, high_risk_fee_bps`,
      [email, contactName, companyName, website, effectiveCategory, billingTier, complianceStatus, highRiskFeeBps],
    )) as unknown as Array<any>;
    return mapBrandAccount(created);
  }

  const [created] = (await sql.query(
    `INSERT INTO brand_accounts (email, contact_name, company_name, website)
     VALUES ($1, $2, $3, NULLIF($4, ''))
     RETURNING id, email, contact_name, company_name, website, email_verified_at`,
    [email, contactName, companyName, website],
  )) as unknown as Array<any>;
  return mapBrandAccount(created);
}

const mapBrandAccount = (row: any): BrandAccount => {
  const industryCategory = normalizeIndustryCategory(row.industry_category);
  const billingTier: BrandBillingTier =
    row.billing_tier === 'high_risk_custom' || isHighRiskCategory(industryCategory)
      ? 'high_risk_custom'
      : 'stripe_standard';
  const complianceStatus: BrandComplianceStatus =
    ['approved', 'review_required', 'custom_psp_active', 'rejected'].includes(String(row.compliance_status))
      ? (String(row.compliance_status) as BrandComplianceStatus)
      : billingTier === 'high_risk_custom'
        ? 'review_required'
        : 'approved';
  return {
    id: String(row.id),
    email: String(row.email),
    contactName: String(row.contact_name || ''),
    companyName: String(row.company_name || ''),
    website: String(row.website || ''),
    emailVerifiedAt: row.email_verified_at ? new Date(row.email_verified_at).toISOString() : null,
    industryCategory,
    billingTier,
    complianceStatus,
    highRiskFeeBps: Number(row.high_risk_fee_bps || getHighRiskFeeBps(industryCategory) || 2200),
  };
};

export async function getBrandAccount(sql: DatabaseClient, brandId: string): Promise<BrandAccount | null> {
  try {
    const [row] = (await sql.query(
      `SELECT id, email, contact_name, company_name, website, email_verified_at,
              industry_category, billing_tier, compliance_status, high_risk_fee_bps
       FROM brand_accounts WHERE id = $1 LIMIT 1`,
      [brandId],
    )) as unknown as Array<any>;
    return row ? mapBrandAccount(row) : null;
  } catch (err: any) {
    if (err?.code !== '42703') throw err;
    const [row] = (await sql.query(
      `SELECT id, email, contact_name, company_name, website, email_verified_at
       FROM brand_accounts WHERE id = $1 LIMIT 1`,
      [brandId],
    )) as unknown as Array<any>;
    return row ? mapBrandAccount(row) : null;
  }
}

const hashBrandOtp = (email: string, code: string) =>
  crypto.createHash('sha256').update(`brand_otp:${email.toLowerCase().trim()}:${code.trim()}`).digest('hex');

const MAX_BRAND_OTP_ATTEMPTS = 5;

export async function createBrandLoginChallenge(
  sql: DatabaseClient,
  brandId: string,
  email: string,
  redirectTo?: string,
): Promise<{ token: string; otpCode: string }> {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const otpCode = String(crypto.randomInt(100000, 1000000));
  const otpHash = hashBrandOtp(email, otpCode);
  const expiresAt = new Date(Date.now() + BRAND_LOGIN_TTL_MINUTES * 60 * 1000).toISOString();
  const safeRedirect = redirectTo && redirectTo.startsWith('/brand') && !redirectTo.startsWith('//') ? redirectTo : '/brand';

  await sql.query(
    `INSERT INTO brand_login_tokens (brand_id, token_hash, otp_code_hash, redirect_to, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [brandId, tokenHash, otpHash, safeRedirect, expiresAt],
  );
  return { token, otpCode };
}

export async function createBrandLoginToken(
  sql: DatabaseClient,
  brandId: string,
  redirectTo?: string,
): Promise<string> {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + BRAND_LOGIN_TTL_MINUTES * 60 * 1000).toISOString();
  const safeRedirect = redirectTo && redirectTo.startsWith('/brand') && !redirectTo.startsWith('//') ? redirectTo : '/brand';

  await sql.query(
    `INSERT INTO brand_login_tokens (brand_id, token_hash, redirect_to, expires_at)
     VALUES ($1, $2, $3, $4)`,
    [brandId, tokenHash, safeRedirect, expiresAt],
  );
  return token;
}

export async function consumeBrandLoginOtp(
  sql: DatabaseClient,
  email: string,
  code: string,
): Promise<{ brandId: string; redirectTo: string } | null> {
  const cleanEmail = cleanText(email, 254).toLowerCase();
  const cleanCode = code.replace(/\s+/g, '');
  if (!cleanEmail || !/^\d{6}$/.test(cleanCode)) return null;

  const [latest] = (await sql.query(
    `SELECT t.id, t.brand_id, t.otp_code_hash, t.otp_attempts, t.redirect_to
     FROM brand_login_tokens t
     JOIN brand_accounts b ON b.id = t.brand_id
     WHERE lower(btrim(b.email)) = lower($1)
       AND t.used_at IS NULL
       AND t.expires_at > now()
       AND t.otp_code_hash IS NOT NULL
     ORDER BY t.created_at DESC
     LIMIT 1`,
    [cleanEmail],
  )) as unknown as Array<any>;

  if (!latest || Number(latest.otp_attempts) >= MAX_BRAND_OTP_ATTEMPTS) return null;

  const candidateHash = hashBrandOtp(cleanEmail, cleanCode);
  const storedHash = String(latest.otp_code_hash || '');
  const match =
    candidateHash.length === storedHash.length &&
    crypto.timingSafeEqual(Buffer.from(candidateHash), Buffer.from(storedHash));

  if (!match) {
    await sql.query(
      `UPDATE brand_login_tokens
       SET otp_attempts = otp_attempts + 1,
           used_at = CASE WHEN otp_attempts + 1 >= $2 THEN now() ELSE used_at END
       WHERE id = $1`,
      [latest.id, MAX_BRAND_OTP_ATTEMPTS],
    );
    return null;
  }

  const rows = (await sql.query(
    `WITH consumed AS (
       UPDATE brand_login_tokens
       SET used_at = now()
       WHERE id = $1 AND used_at IS NULL AND expires_at > now()
       RETURNING brand_id, redirect_to
     )
     UPDATE brand_accounts b
     SET email_verified_at = COALESCE(b.email_verified_at, now()), updated_at = now()
     FROM consumed
     WHERE b.id = consumed.brand_id
     RETURNING b.id AS brand_id, consumed.redirect_to`,
    [latest.id],
  )) as unknown as Array<any>;

  if (!rows.length) return null;
  const row = rows[0];
  const redirectTo = typeof row.redirect_to === 'string' && row.redirect_to.startsWith('/brand') && !row.redirect_to.startsWith('//')
    ? row.redirect_to
    : '/brand';
  return { brandId: String(row.brand_id), redirectTo };
}

export async function consumeBrandLoginToken(
  sql: DatabaseClient,
  token: string,
): Promise<{ brandId: string; redirectTo: string } | null> {
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(token)) return null;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const rows = (await sql.query(
    `WITH consumed AS (
       UPDATE brand_login_tokens
       SET used_at = now()
       WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
       RETURNING brand_id, redirect_to
     )
     UPDATE brand_accounts b
     SET email_verified_at = COALESCE(b.email_verified_at, now()), updated_at = now()
     FROM consumed
     WHERE b.id = consumed.brand_id
     RETURNING b.id AS brand_id, consumed.redirect_to`,
    [tokenHash],
  )) as unknown as Array<any>;

  if (!rows.length) return null;
  const row = rows[0];
  const redirectTo = typeof row.redirect_to === 'string' && row.redirect_to.startsWith('/brand') && !row.redirect_to.startsWith('//')
    ? row.redirect_to
    : '/brand';
  return { brandId: String(row.brand_id), redirectTo };
}

export async function createBrandCampaign(
  sql: DatabaseClient,
  brand: BrandAccount,
  input: {
    title: string;
    brandDisplayName?: string;
    description?: string;
    niche?: string;
    platforms?: string[];
    deliverables?: string;
    compensationModel?: CompensationModel;
    budgetPerVideoEur?: number | null;
    totalBudgetEur?: number | null;
    tkpEurCents?: number | null;
    maxPayoutPerCreatorCents?: number | null;
    maxPayoutPerCreatorEur?: number | null;
    countingEndsAt?: string | null;
    affiliateEnabled?: boolean;
    affiliateType?: AffiliateType;
    affiliateRateBps?: number | null;
    affiliateFixedCents?: number | null;
    affiliateTargetUrl?: string;
    retainerMonthlyEur?: number | null;
    retainerVideosPerMonth?: number | null;
    retainerMinMonths?: number | null;
    retainerPerks?: string;
    requiresProductChoice?: boolean;
    productChoicePrompt?: string;
    discountCode?: string;
    briefingChecklist?: string[];
    requiredMention?: string;
    requiredHashtags?: string;
    usageRights?: string;
    deadline?: string;
    visibility?: CampaignVisibility;
    initialStatus?: CampaignStatus;
    creatorPublicIds?: string[];
    sourceLeadPublicId?: string;
  },
): Promise<{ id: string; publicId: string; status: CampaignStatus; invitedCount: number; reportShareToken: string }> {
  const title = cleanText(input.title, 140) || 'Neue UGC-Kampagne';
  const brandDisplayName = cleanText(input.brandDisplayName || brand.companyName || brand.contactName, 120) || 'Brand';
  const description = cleanMultiline(input.description, 3000);
  const niche = cleanText(input.niche, 80);
  const allowedPlatforms = new Set(['tiktok', 'instagram', 'youtube', 'linkedin', 'tiktok_shop', 'meta_ads', 'files_only']);
  const platforms = [...new Set((input.platforms || []).map((p) => p.toLowerCase().trim()).filter((p) => allowedPlatforms.has(p)))];
  const deliverables = cleanText(input.deliverables, 240);
  const compensationModel: CompensationModel = ['fixed', 'tkp', 'hybrid', 'affiliate', 'retainer', 'barter'].includes(String(input.compensationModel))
    ? (input.compensationModel as CompensationModel)
    : 'fixed';
  const affiliateEnabled = compensationModel === 'affiliate' || Boolean(input.affiliateEnabled);
  const affiliateType: AffiliateType = input.affiliateType === 'fixed_per_sale' ? 'fixed_per_sale' : 'percent';
  const affiliateRateBps = affiliateEnabled && affiliateType === 'percent'
    ? (toPositiveIntOrNull(input.affiliateRateBps, 8000) ?? 1000)
    : null;
  const affiliateFixedCents = affiliateEnabled && affiliateType === 'fixed_per_sale'
    ? (toPositiveIntOrNull(input.affiliateFixedCents, 500_000) ?? 1500)
    : null;
  const affiliateTargetUrl = cleanText(input.affiliateTargetUrl, 400);
  const affiliateWebhookSecret = affiliateEnabled ? `aff_${crypto.randomBytes(18).toString('hex')}` : '';
  const retainerMonthlyEur = compensationModel === 'retainer' ? toPositiveIntOrNull(input.retainerMonthlyEur, 100_000) : null;
  const retainerVideosPerMonth = compensationModel === 'retainer' ? toPositiveIntOrNull(input.retainerVideosPerMonth, 200) : null;
  const retainerMinMonths = compensationModel === 'retainer' ? (toPositiveIntOrNull(input.retainerMinMonths, 36) || 1) : null;
  const retainerPerks = compensationModel === 'retainer' ? cleanText(input.retainerPerks, 300) : '';

  // Automatischer High-Risk / Stripe-Restricted Check auf Brand & Kampagnentext
  const detectedHighRisk = detectHighRiskKeywords(title, brandDisplayName, niche, description, retainerPerks);
  const requiresHighRiskBilling =
    brand.billingTier === 'high_risk_custom'
    || isHighRiskCategory(brand.industryCategory)
    || detectedHighRisk.flagged;
  if (detectedHighRisk.flagged && brand.billingTier !== 'high_risk_custom') {
    try {
      await sql.query(
        `UPDATE brand_accounts
         SET industry_category = $2,
             billing_tier = 'high_risk_custom',
             compliance_status = CASE WHEN compliance_status = 'custom_psp_active' THEN 'custom_psp_active' ELSE 'review_required' END,
             high_risk_fee_bps = $3,
             updated_at = now()
         WHERE id = $1`,
        [brand.id, detectedHighRisk.suggestedCategory, getHighRiskFeeBps(detectedHighRisk.suggestedCategory)],
      );
    } catch (flagErr: any) {
      if (flagErr?.code !== '42703') {
        console.error('High-risk account auto-flag failed:', flagErr instanceof Error ? flagErr.message : 'unknown');
      }
    }
  }
  const visibility: CampaignVisibility = input.visibility === 'invite_only' ? 'invite_only' : 'open';
  const initialStatus: CampaignStatus =
    input.initialStatus && ['draft', 'active', 'paused', 'completed'].includes(input.initialStatus)
      ? input.initialStatus
      : 'active';
  const requiresProductChoice = Boolean(input.requiresProductChoice);
  const productChoicePrompt = cleanText(input.productChoicePrompt, 240);
  const discountCode = cleanText(input.discountCode, 160);
  const briefingChecklist = (input.briefingChecklist || [])
    .map((item) => cleanText(item, 180))
    .filter(Boolean)
    .slice(0, 8);
  const requiredMention = cleanText(input.requiredMention, 120);
  const requiredHashtags = cleanText(input.requiredHashtags, 240);
  const publicId = generateCampaignPublicId();
  const reportShareToken = crypto.randomBytes(18).toString('base64url');
  const promo = getActivePromo(new Date());

  const baseParams = [
    publicId,
    brand.id,
    title,
    brandDisplayName,
    description,
    niche,
    platforms,
    deliverables,
    compensationModel,
    toPositiveIntOrNull(input.budgetPerVideoEur, 50_000),
    toPositiveIntOrNull(input.totalBudgetEur, 1_000_000),
    toPositiveIntOrNull(input.tkpEurCents, 50_000),
    requiresProductChoice,
    productChoicePrompt,
    discountCode,
    briefingChecklist,
    requiredMention,
    requiredHashtags,
    reportShareToken,
    cleanText(input.usageRights, 160),
    cleanText(input.deadline, 120),
    visibility,
    input.sourceLeadPublicId ? cleanText(input.sourceLeadPublicId, 40) : null,
  ];

  let campaign: any;
  const freeDirectFixed = isFreeDirectFixedCampaign({
    compensationModel,
    affiliateEnabled,
    requiresHighRiskBilling,
  });
  const effectiveFeeBps = freeDirectFixed
    ? 0
    : requiresHighRiskBilling
      ? Math.max(promo.rateBps, brand.highRiskFeeBps || getHighRiskFeeBps(detectedHighRisk.suggestedCategory))
      : promo.rateBps;
  const feePromoCode = freeDirectFixed
    ? 'FREE_FIXED_DIRECT'
    : requiresHighRiskBilling
      ? 'HIGH_RISK'
      : promo.code;
  try {
    const [row] = (await sql.query(
      `INSERT INTO brand_campaigns (
         public_id, brand_id, title, brand_display_name, description, niche, platforms,
         deliverables, compensation_model, budget_per_video_eur, total_budget_eur,
         tkp_eur_cents, requires_product_choice, product_choice_prompt, discount_code,
         briefing_checklist, required_mention, required_hashtags, report_share_token,
         usage_rights, deadline, visibility, status, source_lead_public_id,
         platform_fee_bps, fee_promo_code, creator_fee_bps,
         affiliate_enabled, affiliate_type, affiliate_rate_bps, affiliate_fixed_cents,
         affiliate_target_url, affiliate_webhook_secret,
         retainer_monthly_eur, retainer_videos_per_month, retainer_min_months,
         retainer_perks, requires_high_risk_billing
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$38,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37)
       RETURNING id, public_id`,
      [
        ...baseParams,
        effectiveFeeBps,
        feePromoCode,
        promo.creatorFeeBps,
        affiliateEnabled,
        affiliateType,
        affiliateRateBps,
        affiliateFixedCents,
        affiliateTargetUrl,
        affiliateWebhookSecret,
        retainerMonthlyEur,
        retainerVideosPerMonth,
        retainerMinMonths,
        retainerPerks,
        requiresHighRiskBilling,
        initialStatus,
      ],
    )) as unknown as Array<any>;
    campaign = row;
  } catch (err: any) {
    // Graceful fallback wenn Migration 022/026/027 in einer Umgebung noch nicht eingespielt ist.
    const message = String(err?.message || '');
    if (
      err?.code !== '42703'
      && !message.includes('platform_fee_bps')
      && !message.includes('affiliate_enabled')
      && !message.includes('retainer_monthly_eur')
    ) {
      throw err;
    }
    try {
      const [row] = (await sql.query(
        `INSERT INTO brand_campaigns (
           public_id, brand_id, title, brand_display_name, description, niche, platforms,
           deliverables, compensation_model, budget_per_video_eur, total_budget_eur,
           tkp_eur_cents, requires_product_choice, product_choice_prompt, discount_code,
           briefing_checklist, required_mention, required_hashtags, report_share_token,
           usage_rights, deadline, visibility, status, source_lead_public_id,
           platform_fee_bps, fee_promo_code, creator_fee_bps
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$27,$23,$24,$25,$26)
         RETURNING id, public_id`,
        [...baseParams, effectiveFeeBps, feePromoCode, promo.creatorFeeBps, initialStatus],
      )) as unknown as Array<any>;
      campaign = row;
    } catch (feeErr: any) {
      const feeMsg = String(feeErr?.message || '');
      if (feeErr?.code !== '42703' && !feeMsg.includes('platform_fee_bps')) {
        throw feeErr;
      }
      const [row] = (await sql.query(
        `INSERT INTO brand_campaigns (
           public_id, brand_id, title, brand_display_name, description, niche, platforms,
           deliverables, compensation_model, budget_per_video_eur, total_budget_eur,
           tkp_eur_cents, requires_product_choice, product_choice_prompt, discount_code,
           briefing_checklist, required_mention, required_hashtags, report_share_token,
           usage_rights, deadline, visibility, status, source_lead_public_id
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$24,$23)
         RETURNING id, public_id`,
        [...baseParams, initialStatus],
      )) as unknown as Array<any>;
      campaign = row;
    }
  }

  const maxPayoutPerCreatorCents = parseMaxPayoutPerCreatorCents({
    maxPayoutPerCreatorCents: input.maxPayoutPerCreatorCents,
    maxPayoutPerCreatorEur: input.maxPayoutPerCreatorEur,
  });
  const countingEndsAt = parseCountingEndsAt(input.countingEndsAt);

  if (maxPayoutPerCreatorCents !== null || countingEndsAt !== null) {
    try {
      await sql.query(
        `UPDATE brand_campaigns
         SET max_payout_per_creator_cents = $2,
             counting_ends_at = $3::timestamptz
         WHERE id = $1`,
        [campaign.id, maxPayoutPerCreatorCents, countingEndsAt],
      );
    } catch (capErr: any) {
      if (capErr?.code !== '42703') throw capErr;
    }
  }

  const validCreatorPublicIds = [...new Set((input.creatorPublicIds || [])
    .map((id) => cleanText(id, 40))
    .filter((id) => /^UGC-[A-F0-9]{10}$/.test(id)))]
    .slice(0, 20);

  let invitedCount = 0;
  if (validCreatorPublicIds.length) {
    const invitedAtSql = initialStatus === 'draft' ? 'NULL' : 'now()';
    const invited = (await sql.query(
      `INSERT INTO brand_campaign_applications (campaign_id, creator_id, source, status, invited_at)
       SELECT $1, p.id, 'invited', 'invited', ${invitedAtSql}
       FROM creator_profiles p
       WHERE p.public_id = ANY($2::text[]) AND p.status = 'active'
       ON CONFLICT (campaign_id, creator_id) DO NOTHING
       RETURNING id`,
      [campaign.id, validCreatorPublicIds],
    )) as unknown as Array<any>;
    invitedCount = invited.length;
  }

  return { id: String(campaign.id), publicId: String(campaign.public_id), status: initialStatus, invitedCount, reportShareToken };
}

const computeTkpEur = (views: number, tkpEurCents: number | null | undefined): number => {
  if (!tkpEurCents || tkpEurCents <= 0 || views <= 0) return 0;
  return Math.round(calculateCountedTkpCents(views, tkpEurCents)) / 100;
};

const computeBudgetCapState = (
  compensationModel: CompensationModel,
  totalViews: number,
  totalSpendEurCents: number,
  totalBudgetEur: number | null,
  tkpEurCents: number | null,
) => {
  const spendEur = Math.round((totalSpendEurCents / 100) * 100) / 100;
  const accruedTkpEur = computeTkpEur(totalViews, tkpEurCents);
  const accruedPayoutEur =
    compensationModel === 'hybrid' && tkpEurCents && tkpEurCents > 0
      ? Math.round((spendEur + accruedTkpEur) * 100) / 100
      : compensationModel === 'tkp' && tkpEurCents && tkpEurCents > 0
        ? Math.max(spendEur, accruedTkpEur)
        : spendEur;
  const cappedPayoutEur = totalBudgetEur && totalBudgetEur > 0
    ? Math.min(accruedPayoutEur, totalBudgetEur)
    : accruedPayoutEur;
  const remainingBudgetEur = totalBudgetEur && totalBudgetEur > 0
    ? Math.max(0, Math.round((totalBudgetEur - cappedPayoutEur) * 100) / 100)
    : null;
  const capReached = Boolean(totalBudgetEur && totalBudgetEur > 0 && accruedPayoutEur >= totalBudgetEur);
  return { accruedPayoutEur, cappedPayoutEur, remainingBudgetEur, capReached };
};

export async function listBrandCampaigns(sql: DatabaseClient, brandId: string): Promise<CampaignSummary[]> {
  let rows: Array<any>;
  const buildListQuery = (includeCapCutoff: boolean, includeLogo: boolean) => `SELECT
         c.id, c.public_id, c.title, c.brand_display_name, c.niche, c.platforms,
         COALESCE(b.website, '') AS brand_website,
         ${includeLogo ? "COALESCE(NULLIF(c.brand_logo_url, ''), NULLIF(b.logo_url, ''), '') AS brand_logo_url," : ''}
         c.deliverables, c.compensation_model, c.budget_per_video_eur, c.total_budget_eur,
         c.tkp_eur_cents,
         ${includeCapCutoff ? 'c.max_payout_per_creator_cents, c.counting_ends_at,' : ''}
         c.affiliate_enabled, c.affiliate_type, c.affiliate_rate_bps,
         c.affiliate_fixed_cents, c.affiliate_target_url,
         c.retainer_monthly_eur, c.retainer_videos_per_month, c.retainer_min_months,
         c.retainer_perks, c.requires_high_risk_billing,
         c.requires_product_choice, c.product_choice_prompt, c.discount_code,
         c.briefing_checklist, c.required_mention, c.required_hashtags, c.report_share_token,
         c.usage_rights, c.deadline, c.visibility, c.status, c.created_at,
         COALESCE(app.invited_count, 0)::int AS invited_count,
         COALESCE(app.applied_count, 0)::int AS applied_count,
         COALESCE(app.selected_count, 0)::int AS selected_count,
         COALESCE(sub.submission_count, 0)::int AS submission_count,
         COALESCE(sub.approved_count, 0)::int AS approved_count,
         COALESCE(sub.total_views, 0)::int AS total_views,
         COALESCE(sub.total_likes, 0)::int AS total_likes,
         COALESCE(sub.total_comments, 0)::int AS total_comments,
         COALESCE(sub.total_shares, 0)::int AS total_shares,
         COALESCE(sub.total_spend_cents, 0)::int AS total_spend_cents
       FROM brand_campaigns c
       JOIN brand_accounts b ON b.id = c.brand_id
       LEFT JOIN LATERAL (
         SELECT
           COUNT(*) FILTER (WHERE a.source = 'invited') AS invited_count,
           COUNT(*) FILTER (WHERE a.source = 'applied' OR a.status = 'applied') AS applied_count,
           COUNT(*) FILTER (WHERE a.status IN ('selected', 'delivered', 'approved')) AS selected_count
         FROM brand_campaign_applications a
         WHERE a.campaign_id = c.id
       ) app ON true
       LEFT JOIN LATERAL (
         SELECT
           COUNT(*) AS submission_count,
           COUNT(*) FILTER (WHERE s.status = 'approved') AS approved_count,
           COALESCE(SUM(s.views), 0) AS total_views,
           COALESCE(SUM(s.likes), 0) AS total_likes,
           COALESCE(SUM(s.comments), 0) AS total_comments,
           COALESCE(SUM(s.shares), 0) AS total_shares,
           COALESCE(SUM(s.spend_eur_cents), 0) AS total_spend_cents
         FROM brand_campaign_submissions s
         WHERE s.campaign_id = c.id
       ) sub ON true
       WHERE c.brand_id = $1
       ORDER BY c.created_at DESC`;
  try {
    try {
      rows = (await sql.query(buildListQuery(true, true), [brandId])) as unknown as Array<any>;
    } catch (logoErr: any) {
      if (logoErr?.code !== '42703') throw logoErr;
      try {
        rows = (await sql.query(buildListQuery(true, false), [brandId])) as unknown as Array<any>;
      } catch (innerErr: any) {
        if (innerErr?.code !== '42703') throw innerErr;
        rows = (await sql.query(buildListQuery(false, false), [brandId])) as unknown as Array<any>;
      }
    }
  } catch (err: any) {
    if (err?.code !== '42703') throw err;
    rows = (await sql.query(
      `SELECT
         c.id, c.public_id, c.title, c.brand_display_name, c.niche, c.platforms,
         COALESCE(b.website, '') AS brand_website,
         c.deliverables, c.compensation_model, c.budget_per_video_eur, c.total_budget_eur,
         c.tkp_eur_cents, c.requires_product_choice, c.product_choice_prompt, c.discount_code,
         c.briefing_checklist, c.required_mention, c.required_hashtags, c.report_share_token,
         c.usage_rights, c.deadline, c.visibility, c.status, c.created_at,
         COALESCE(app.invited_count, 0)::int AS invited_count,
         COALESCE(app.applied_count, 0)::int AS applied_count,
         COALESCE(app.selected_count, 0)::int AS selected_count,
         COALESCE(sub.submission_count, 0)::int AS submission_count,
         COALESCE(sub.approved_count, 0)::int AS approved_count,
         COALESCE(sub.total_views, 0)::int AS total_views,
         COALESCE(sub.total_likes, 0)::int AS total_likes,
         COALESCE(sub.total_comments, 0)::int AS total_comments,
         COALESCE(sub.total_shares, 0)::int AS total_shares,
         COALESCE(sub.total_spend_cents, 0)::int AS total_spend_cents
       FROM brand_campaigns c
       JOIN brand_accounts b ON b.id = c.brand_id
       LEFT JOIN LATERAL (
         SELECT
           COUNT(*) FILTER (WHERE a.source = 'invited') AS invited_count,
           COUNT(*) FILTER (WHERE a.source = 'applied' OR a.status = 'applied') AS applied_count,
           COUNT(*) FILTER (WHERE a.status IN ('selected', 'delivered', 'approved')) AS selected_count
         FROM brand_campaign_applications a
         WHERE a.campaign_id = c.id
       ) app ON true
       LEFT JOIN LATERAL (
         SELECT
           COUNT(*) AS submission_count,
           COUNT(*) FILTER (WHERE s.status = 'approved') AS approved_count,
           COALESCE(SUM(s.views), 0) AS total_views,
           COALESCE(SUM(s.likes), 0) AS total_likes,
           COALESCE(SUM(s.comments), 0) AS total_comments,
           COALESCE(SUM(s.shares), 0) AS total_shares,
           COALESCE(SUM(s.spend_eur_cents), 0) AS total_spend_cents
         FROM brand_campaign_submissions s
         WHERE s.campaign_id = c.id
       ) sub ON true
       WHERE c.brand_id = $1
       ORDER BY c.created_at DESC`,
      [brandId],
    )) as unknown as Array<any>;
  }

  return rows.map((row) => {
    const compensationModel = row.compensation_model as CompensationModel;
    const totalBudgetEur = row.total_budget_eur === null ? null : Number(row.total_budget_eur);
    const tkpEurCents = row.tkp_eur_cents === null ? null : Number(row.tkp_eur_cents);
    const maxPayoutPerCreatorCents =
      row.max_payout_per_creator_cents === null || row.max_payout_per_creator_cents === undefined
        ? null
        : Number(row.max_payout_per_creator_cents);
    const countingEndsAt = row.counting_ends_at ? new Date(row.counting_ends_at).toISOString() : null;
    const totalViews = Number(row.total_views) || 0;
    const totalSpendEurCents = Number(row.total_spend_cents) || 0;
    const capState = computeBudgetCapState(compensationModel, totalViews, totalSpendEurCents, totalBudgetEur, tkpEurCents);
    return {
      id: String(row.id),
      publicId: String(row.public_id),
      title: String(row.title),
      brandDisplayName: String(row.brand_display_name),
      brandLogoUrl: String(row.brand_logo_url || ''),
      brandWebsite: String(row.brand_website || ''),
      niche: String(row.niche || ''),
      platforms: Array.isArray(row.platforms) ? row.platforms.map(String) : [],
      deliverables: String(row.deliverables || ''),
      compensationModel,
      budgetPerVideoEur: row.budget_per_video_eur === null ? null : Number(row.budget_per_video_eur),
      totalBudgetEur,
      tkpEurCents,
      maxPayoutPerCreatorCents,
      countingEndsAt,
      affiliateEnabled: Boolean(row.affiliate_enabled),
      affiliateType: (row.affiliate_type === 'fixed_per_sale' ? 'fixed_per_sale' : 'percent') as AffiliateType,
      affiliateRateBps: row.affiliate_rate_bps === null || row.affiliate_rate_bps === undefined ? null : Number(row.affiliate_rate_bps),
      affiliateFixedCents: row.affiliate_fixed_cents === null || row.affiliate_fixed_cents === undefined ? null : Number(row.affiliate_fixed_cents),
      affiliateTargetUrl: String(row.affiliate_target_url || ''),
      retainerMonthlyEur: row.retainer_monthly_eur === null || row.retainer_monthly_eur === undefined ? null : Number(row.retainer_monthly_eur),
      retainerVideosPerMonth: row.retainer_videos_per_month === null || row.retainer_videos_per_month === undefined ? null : Number(row.retainer_videos_per_month),
      retainerMinMonths: row.retainer_min_months === null || row.retainer_min_months === undefined ? null : Number(row.retainer_min_months),
      retainerPerks: String(row.retainer_perks || ''),
      requiresHighRiskBilling: Boolean(row.requires_high_risk_billing),
      requiresProductChoice: Boolean(row.requires_product_choice),
      productChoicePrompt: String(row.product_choice_prompt || ''),
      discountCode: String(row.discount_code || ''),
      briefingChecklist: Array.isArray(row.briefing_checklist) ? row.briefing_checklist.map(String) : [],
      requiredMention: String(row.required_mention || ''),
      requiredHashtags: String(row.required_hashtags || ''),
      reportShareToken: row.report_share_token ? String(row.report_share_token) : null,
      usageRights: String(row.usage_rights || ''),
      deadline: String(row.deadline || ''),
      visibility: row.visibility as CampaignVisibility,
      status: row.status as CampaignStatus,
      createdAt: new Date(row.created_at).toISOString(),
      counts: {
        invited: Number(row.invited_count) || 0,
        applied: Number(row.applied_count) || 0,
        selected: Number(row.selected_count) || 0,
        submissions: Number(row.submission_count) || 0,
        approvedSubmissions: Number(row.approved_count) || 0,
      },
      metrics: {
        totalViews,
        totalLikes: Number(row.total_likes) || 0,
        totalComments: Number(row.total_comments) || 0,
        totalShares: Number(row.total_shares) || 0,
        totalSpendEurCents,
        accruedPayoutEur: capState.accruedPayoutEur,
        remainingBudgetEur: capState.remainingBudgetEur,
        capReached: capState.capReached,
      },
    };
  });
}

export function computeCampaignReport(
  submissions: CampaignSubmissionView[],
  totalBudgetOrOptions:
    | number
    | null
    | {
        totalBudgetEur: number | null;
        compensationModel?: CompensationModel;
        tkpEurCents?: number | null;
        maxPayoutPerCreatorCents?: number | null;
      },
): CampaignPerformanceReport {
  const opts =
    typeof totalBudgetOrOptions === 'object' && totalBudgetOrOptions !== null
      ? totalBudgetOrOptions
      : {
          totalBudgetEur: totalBudgetOrOptions,
          compensationModel: 'fixed' as CompensationModel,
          tkpEurCents: null,
          maxPayoutPerCreatorCents: null,
        };
  const totalBudgetEur = opts.totalBudgetEur ?? null;
  const compensationModel: CompensationModel = opts.compensationModel || 'fixed';
  const tkpEurCents = opts.tkpEurCents ?? null;
  const maxPayoutPerCreatorEur =
    opts.maxPayoutPerCreatorCents && opts.maxPayoutPerCreatorCents > 0
      ? Math.round((opts.maxPayoutPerCreatorCents / 100) * 100) / 100
      : null;

  const totalViews = submissions.reduce((sum, s) => sum + s.views, 0);
  const approvedSubs = submissions.filter((s) => s.status === 'approved');
  const approvedViews = approvedSubs.reduce((sum, s) => sum + s.views, 0);
  const totalLikes = submissions.reduce((sum, s) => sum + s.likes, 0);
  const totalComments = submissions.reduce((sum, s) => sum + s.comments, 0);
  const totalShares = submissions.reduce((sum, s) => sum + s.shares, 0);
  const totalEngagements = totalLikes + totalComments + totalShares;
  const totalSpendCents = submissions.reduce((sum, s) => sum + s.spendEurCents, 0);
  const totalSpendEur = Math.round((totalSpendCents / 100) * 100) / 100;

  const platformMap = new Map<SubmissionPlatform, { submissions: number; views: number; engagements: number }>();
  const creatorMap = new Map<
    string,
    {
      creatorPublicId: string;
      creatorName: string;
      submissions: number;
      views: number;
      engagements: number;
      spendCents: number;
      approvedSpendCents: number;
      tkpEarnedEur: number;
      approvedTkpEur: number;
    }
  >();

  for (const s of submissions) {
    const eng = s.likes + s.comments + s.shares;
    const p = platformMap.get(s.platform) || { submissions: 0, views: 0, engagements: 0 };
    p.submissions += 1;
    p.views += s.views;
    p.engagements += eng;
    platformMap.set(s.platform, p);

    const clipTkpEur = computeTkpEur(s.views, tkpEurCents);
    const c = creatorMap.get(s.creatorPublicId) || {
      creatorPublicId: s.creatorPublicId,
      creatorName: s.creatorName,
      submissions: 0,
      views: 0,
      engagements: 0,
      spendCents: 0,
      approvedSpendCents: 0,
      tkpEarnedEur: 0,
      approvedTkpEur: 0,
    };
    c.submissions += 1;
    c.views += s.views;
    c.engagements += eng;
    c.spendCents += s.spendEurCents;
    c.tkpEarnedEur = Math.round((c.tkpEarnedEur + clipTkpEur) * 100) / 100;
    if (s.status === 'approved') {
      c.approvedSpendCents += s.spendEurCents;
      c.approvedTkpEur = Math.round((c.approvedTkpEur + clipTkpEur) * 100) / 100;
    }
    creatorMap.set(s.creatorPublicId, c);
  }

  const isHybridWithTkp = compensationModel === 'hybrid' && Boolean(tkpEurCents && tkpEurCents > 0);
  const accruedTkpEur = maxPayoutPerCreatorEur
    ? Math.round(
        [...creatorMap.values()].reduce((sum, c) => {
          const baseSpend = c.spendCents / 100;
          const remainingForTkp = isHybridWithTkp
            ? Math.max(0, maxPayoutPerCreatorEur - baseSpend)
            : maxPayoutPerCreatorEur;
          return sum + Math.min(c.tkpEarnedEur, remainingForTkp);
        }, 0) * 100,
      ) / 100
    : computeTkpEur(totalViews, tkpEurCents);
  const approvedSpendEur = Math.round((approvedSubs.reduce((sum, s) => sum + s.spendEurCents, 0) / 100) * 100) / 100;
  const approvedTkpEur = maxPayoutPerCreatorEur
    ? Math.round(
        [...creatorMap.values()].reduce((sum, c) => {
          const approvedBase = c.approvedSpendCents / 100;
          const remainingForTkp = isHybridWithTkp
            ? Math.max(0, maxPayoutPerCreatorEur - approvedBase)
            : maxPayoutPerCreatorEur;
          return sum + Math.min(c.approvedTkpEur, remainingForTkp);
        }, 0) * 100,
      ) / 100
    : computeTkpEur(approvedViews, tkpEurCents);
  const approvedPayoutEur = isHybridWithTkp
    ? Math.round(
        [...creatorMap.values()].reduce((sum, c) => {
          const combined = c.approvedSpendCents / 100 + c.approvedTkpEur;
          return sum + (maxPayoutPerCreatorEur ? Math.min(combined, maxPayoutPerCreatorEur) : combined);
        }, 0) * 100,
      ) / 100
    : compensationModel === 'tkp' && tkpEurCents && tkpEurCents > 0
      ? Math.max(approvedSpendEur, approvedTkpEur)
      : approvedSpendEur;

  const rawTotalPayoutEur = isHybridWithTkp
    ? Math.round(
        [...creatorMap.values()].reduce((sum, c) => {
          const combined = c.spendCents / 100 + c.tkpEarnedEur;
          return sum + (maxPayoutPerCreatorEur ? Math.min(combined, maxPayoutPerCreatorEur) : combined);
        }, 0) * 100,
      ) / 100
    : compensationModel === 'tkp' && tkpEurCents && tkpEurCents > 0
      ? Math.max(totalSpendEur, accruedTkpEur)
      : totalSpendEur;
  const cappedPayoutEur = totalBudgetEur && totalBudgetEur > 0
    ? Math.min(rawTotalPayoutEur, totalBudgetEur)
    : rawTotalPayoutEur;
  const remainingBudgetEur = totalBudgetEur && totalBudgetEur > 0
    ? Math.max(0, Math.round((totalBudgetEur - cappedPayoutEur) * 100) / 100)
    : null;
  const capReached = Boolean(totalBudgetEur && totalBudgetEur > 0 && rawTotalPayoutEur >= totalBudgetEur);
  const maxCapViews =
    totalBudgetEur && totalBudgetEur > 0 && tkpEurCents && tkpEurCents > 0
      ? Math.floor(((totalBudgetEur * 100) / tkpEurCents) * 1000)
      : null;
  const viewsUntilCap =
    remainingBudgetEur !== null && tkpEurCents && tkpEurCents > 0
      ? Math.floor(((remainingBudgetEur * 100) / tkpEurCents) * 1000)
      : null;

  const engagementRatePct = totalViews > 0 ? Math.round((totalEngagements / totalViews) * 10_000) / 100 : 0;
  const effectiveSpendForCpm = cappedPayoutEur > 0 ? cappedPayoutEur : totalSpendEur;
  const effectiveCpmEur = totalViews > 0 && effectiveSpendForCpm > 0
    ? Math.round((effectiveSpendForCpm / (totalViews / 1000)) * 100) / 100
    : null;
  const budgetUtilizationPct =
    totalBudgetEur && totalBudgetEur > 0
      ? Math.min(999, Math.round((rawTotalPayoutEur / totalBudgetEur) * 1000) / 10)
      : null;

  return {
    totalSubmissions: submissions.length,
    approvedSubmissions: approvedSubs.length,
    totalViews,
    approvedViews,
    totalLikes,
    totalComments,
    totalShares,
    totalEngagements,
    engagementRatePct,
    totalSpendEur,
    accruedTkpEur,
    approvedPayoutEur,
    cappedPayoutEur,
    remainingBudgetEur,
    capReached,
    viewsUntilCap,
    maxCapViews,
    effectiveCpmEur,
    budgetUtilizationPct,
    byPlatform: [...platformMap.entries()].map(([platform, p]) => ({
      platform,
      submissions: p.submissions,
      views: p.views,
      engagements: p.engagements,
      engagementRatePct: p.views > 0 ? Math.round((p.engagements / p.views) * 10_000) / 100 : 0,
    })),
    byCreator: [...creatorMap.values()]
      .sort((a, b) => b.views - a.views)
      .map((c) => {
        const spendEur = Math.round((c.spendCents / 100) * 100) / 100;
        const cappedTkpEarnedEur = maxPayoutPerCreatorEur
          ? Math.min(
              c.tkpEarnedEur,
              isHybridWithTkp ? Math.max(0, maxPayoutPerCreatorEur - spendEur) : maxPayoutPerCreatorEur,
            )
          : c.tkpEarnedEur;
        const creatorCapReached = Boolean(
          maxPayoutPerCreatorEur
          && (isHybridWithTkp
            ? spendEur + c.tkpEarnedEur >= maxPayoutPerCreatorEur
            : c.tkpEarnedEur >= maxPayoutPerCreatorEur || spendEur >= maxPayoutPerCreatorEur),
        );
        const effectiveCreatorSpend = isHybridWithTkp
          ? Math.round((spendEur + cappedTkpEarnedEur) * 100) / 100
          : compensationModel === 'tkp' && tkpEurCents && tkpEurCents > 0
            ? Math.max(spendEur, cappedTkpEarnedEur)
            : spendEur;
        return {
          creatorPublicId: c.creatorPublicId,
          creatorName: c.creatorName,
          submissions: c.submissions,
          views: c.views,
          engagements: c.engagements,
          engagementRatePct: c.views > 0 ? Math.round((c.engagements / c.views) * 10_000) / 100 : 0,
          spendEur,
          tkpEarnedEur: cappedTkpEarnedEur,
          creatorCapReached,
          effectiveCpmEur: c.views > 0 && effectiveCreatorSpend > 0
            ? Math.round((effectiveCreatorSpend / (c.views / 1000)) * 100) / 100
            : null,
        };
      }),
  };
}

export async function getBrandCampaignDetail(
  sql: DatabaseClient,
  brandId: string,
  campaignPublicId: string,
): Promise<BrandCampaignDetail | null> {
  const [campRow] = (await sql.query(
    `SELECT * FROM brand_campaigns WHERE brand_id = $1 AND public_id = $2 LIMIT 1`,
    [brandId, campaignPublicId],
  )) as unknown as Array<any>;
  if (!campRow) return null;

  let appRows: Array<any>;
  try {
    appRows = (await sql.query(
      `SELECT
         a.id, a.source, a.status, a.creator_pitch, a.proposed_fee_eur,
         a.availability_note, a.target_platforms, a.product_choice, a.brand_note,
         a.affiliate_code, a.affiliate_clicks, a.updated_at,
         p.public_id AS creator_public_id, p.display_name, p.city, p.topics, p.rate_text,
         CASE
           WHEN c.project_notifications_enabled AND c.notification_paused_at IS NULL
                AND a.status IN ('applied', 'shortlisted', 'selected', 'delivered', 'approved')
           THEN c.email
           ELSE NULL
         END AS contact_email,
         COALESCE(pf.links, '[]'::json) AS portfolio_links,
         COALESCE(sc.accounts, '[]'::json) AS social_accounts
       FROM brand_campaign_applications a
       JOIN creator_profiles p ON p.id = a.creator_id
       LEFT JOIN creator_private_contacts c ON c.creator_id = p.id
       LEFT JOIN LATERAL (
         SELECT json_agg(f.url ORDER BY f.created_at DESC) AS links
         FROM creator_portfolio_items f
         WHERE f.creator_id = p.id
       ) pf ON true
       LEFT JOIN LATERAL (
         SELECT json_agg(json_build_object(
           'platform', s.platform,
           'handle', COALESCE(s.canonical_handle, s.handle, ''),
           'url', s.url,
           'verifiedAt', s.verified_at
         ) ORDER BY s.verified_at DESC NULLS LAST, s.is_primary DESC) AS accounts
         FROM creator_social_accounts s
         WHERE s.creator_id = p.id
       ) sc ON true
       WHERE a.campaign_id = $1
       ORDER BY
         CASE a.status
           WHEN 'delivered' THEN 1
           WHEN 'selected' THEN 2
           WHEN 'applied' THEN 3
           WHEN 'shortlisted' THEN 4
           WHEN 'invited' THEN 5
           WHEN 'approved' THEN 6
           ELSE 7
         END,
         a.updated_at DESC`,
      [campRow.id],
    )) as unknown as Array<any>;
  } catch (err: any) {
    if (err?.code !== '42703') throw err;
    appRows = (await sql.query(
      `SELECT
         a.id, a.source, a.status, a.creator_pitch, a.proposed_fee_eur,
         a.availability_note, a.target_platforms, a.product_choice, a.brand_note, a.updated_at,
         p.public_id AS creator_public_id, p.display_name, p.city, p.topics, p.rate_text,
         CASE
           WHEN c.project_notifications_enabled AND c.notification_paused_at IS NULL
                AND a.status IN ('applied', 'shortlisted', 'selected', 'delivered', 'approved')
           THEN c.email
           ELSE NULL
         END AS contact_email,
         COALESCE(pf.links, '[]'::json) AS portfolio_links,
         COALESCE(sc.accounts, '[]'::json) AS social_accounts
       FROM brand_campaign_applications a
       JOIN creator_profiles p ON p.id = a.creator_id
       LEFT JOIN creator_private_contacts c ON c.creator_id = p.id
       LEFT JOIN LATERAL (
         SELECT json_agg(f.url ORDER BY f.created_at DESC) AS links
         FROM creator_portfolio_items f
         WHERE f.creator_id = p.id
       ) pf ON true
       LEFT JOIN LATERAL (
         SELECT json_agg(json_build_object(
           'platform', s.platform,
           'handle', COALESCE(s.canonical_handle, s.handle, ''),
           'url', s.url,
           'verifiedAt', s.verified_at
         ) ORDER BY s.verified_at DESC NULLS LAST, s.is_primary DESC) AS accounts
         FROM creator_social_accounts s
         WHERE s.creator_id = p.id
       ) sc ON true
       WHERE a.campaign_id = $1
       ORDER BY
         CASE a.status
           WHEN 'delivered' THEN 1
           WHEN 'selected' THEN 2
           WHEN 'applied' THEN 3
           WHEN 'shortlisted' THEN 4
           WHEN 'invited' THEN 5
           WHEN 'approved' THEN 6
           ELSE 7
         END,
         a.updated_at DESC`,
      [campRow.id],
    )) as unknown as Array<any>;
  }

  const applications: CampaignApplicationView[] = appRows.map((row) => {
    const rawLinks = Array.isArray(row.portfolio_links) ? row.portfolio_links : [];
    const rawSocials = Array.isArray(row.social_accounts) ? row.social_accounts : [];
    return {
      id: String(row.id),
      creatorPublicId: String(row.creator_public_id),
      creatorName: String(row.display_name || 'Creator').split(' ')[0],
      creatorCity: String(row.city || ''),
      creatorTopics: String(row.topics || ''),
      creatorPrice: humanizePriceText(row.rate_text) || 'Auf Anfrage',
      creatorPortfolio: rawLinks.map((u: unknown) => safePortfolioUrl(String(u))).filter((u: string | null): u is string => Boolean(u)).slice(0, 4),
      verifiedSocials: rawSocials
        .filter((s: any) => s && typeof s.url === 'string' && safePortfolioUrl(s.url))
        .map((s: any) => ({
          platform: String(s.platform || 'other'),
          handle: String(s.handle || ''),
          url: String(s.url),
          verifiedAt: s.verifiedAt ? new Date(s.verifiedAt).toISOString() : null,
        })),
      contactEmail: row.contact_email ? String(row.contact_email) : null,
      source: row.source as 'invited' | 'applied',
      status: row.status as ApplicationStatus,
      creatorPitch: String(row.creator_pitch || ''),
      proposedFeeEur: row.proposed_fee_eur === null ? null : Number(row.proposed_fee_eur),
      availabilityNote: String(row.availability_note || ''),
      targetPlatforms: Array.isArray(row.target_platforms) ? row.target_platforms.map(String) : [],
      productChoice: String(row.product_choice || ''),
      brandNote: String(row.brand_note || ''),
      affiliateCode: row.affiliate_code ? String(row.affiliate_code) : null,
      affiliateClicks: Number(row.affiliate_clicks || 0),
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  });

  let subRows: Array<any>;
  try {
    subRows = (await sql.query(
      `SELECT
         s.id, s.application_id, s.platform, s.content_url, s.title, s.status,
         s.views, s.likes, s.comments, s.shares, s.spend_eur_cents, s.metrics_source,
         s.review_note, s.checklist_passed, s.last_tracked_at, s.created_at,
         s.ai_disclosure_status, s.ai_disclosure_note, s.ai_confirmed_at,
         p.public_id AS creator_public_id, p.display_name
       FROM brand_campaign_submissions s
       JOIN creator_profiles p ON p.id = s.creator_id
       WHERE s.campaign_id = $1
       ORDER BY s.created_at DESC`,
      [campRow.id],
    )) as unknown as Array<any>;
  } catch (err: any) {
    if (err?.code !== '42703') throw err;
    subRows = (await sql.query(
      `SELECT
         s.id, s.application_id, s.platform, s.content_url, s.title, s.status,
         s.views, s.likes, s.comments, s.shares, s.spend_eur_cents, s.metrics_source,
         s.review_note, s.checklist_passed, s.last_tracked_at, s.created_at,
         p.public_id AS creator_public_id, p.display_name
       FROM brand_campaign_submissions s
       JOIN creator_profiles p ON p.id = s.creator_id
       WHERE s.campaign_id = $1
       ORDER BY s.created_at DESC`,
      [campRow.id],
    )) as unknown as Array<any>;
  }

  let reportShareToken: string | null = campRow.report_share_token ? String(campRow.report_share_token) : null;
  if (!reportShareToken) {
    reportShareToken = crypto.randomBytes(18).toString('base64url');
    await sql.query(
      `UPDATE brand_campaigns SET report_share_token = $2 WHERE id = $1 AND report_share_token IS NULL`,
      [campRow.id, reportShareToken],
    );
  }

  const tkpEurCents = campRow.tkp_eur_cents === null ? null : Number(campRow.tkp_eur_cents);
  const compensationModel = campRow.compensation_model as CompensationModel;

  const submissions: CampaignSubmissionView[] = subRows.map((row) => {
    const views = Number(row.views) || 0;
    const likes = Number(row.likes) || 0;
    const comments = Number(row.comments) || 0;
    const shares = Number(row.shares) || 0;
    const spendEurCents = Number(row.spend_eur_cents) || 0;
    const tkpEarnedEur = computeTkpEur(views, tkpEurCents);
    const billedBlocks = Math.floor(views / 1000);
    const engagements = likes + comments + shares;
    const engagementRatePct = views > 0 ? Math.round((engagements / views) * 10_000) / 100 : 0;
    const effectiveCostEur =
      compensationModel === 'hybrid' && tkpEurCents && tkpEurCents > 0
        ? spendEurCents / 100 + tkpEarnedEur
        : compensationModel === 'tkp' && tkpEurCents && tkpEurCents > 0
          ? Math.max(spendEurCents / 100, tkpEarnedEur)
          : spendEurCents / 100;
    const effectiveCpmEur = views > 0 && effectiveCostEur > 0
      ? Math.round((effectiveCostEur / (views / 1000)) * 100) / 100
      : null;
    return {
      id: String(row.id),
      applicationId: String(row.application_id),
      creatorPublicId: String(row.creator_public_id),
      creatorName: String(row.display_name || 'Creator').split(' ')[0],
      platform: row.platform as SubmissionPlatform,
      contentUrl: String(row.content_url),
      title: String(row.title || ''),
      status: row.status as SubmissionStatus,
      views,
      likes,
      comments,
      shares,
      spendEurCents,
      tkpEarnedEur,
      billedBlocks,
      reviewNote: String(row.review_note || ''),
      checklistPassed: Boolean(row.checklist_passed),
      engagementRatePct,
      effectiveCpmEur,
      metricsSource: (row.metrics_source || 'manual') as 'manual' | 'oembed' | 'api',
      lastTrackedAt: row.last_tracked_at ? new Date(row.last_tracked_at).toISOString() : null,
      aiDisclosureStatus: (
        row.ai_disclosure_status === 'human_only' || row.ai_disclosure_status === 'ai_assisted'
          ? row.ai_disclosure_status
          : 'unspecified'
      ) as SubmissionAiDisclosureStatus,
      aiDisclosureNote: String(row.ai_disclosure_note || ''),
      aiConfirmedAt: row.ai_confirmed_at ? new Date(row.ai_confirmed_at).toISOString() : null,
      createdAt: new Date(row.created_at).toISOString(),
    };
  });

  const totalBudgetEur = campRow.total_budget_eur === null ? null : Number(campRow.total_budget_eur);
  const maxPayoutPerCreatorCents =
    campRow.max_payout_per_creator_cents === null || campRow.max_payout_per_creator_cents === undefined
      ? null
      : Number(campRow.max_payout_per_creator_cents);
  const countingEndsAt = campRow.counting_ends_at ? new Date(campRow.counting_ends_at).toISOString() : null;
  const report = computeCampaignReport(submissions, {
    totalBudgetEur,
    compensationModel,
    tkpEurCents,
    maxPayoutPerCreatorCents,
  });

  let reservation: CampaignReservationView | null = null;
  try {
    let resRow: Record<string, unknown> | undefined;
    try {
      [resRow] = (await sql.query(
        `SELECT budget_cap_cents, platform_fee_bps, flat_fee_cents, creator_pool_cap_cents,
                reserved_cents, released_creator_cents, released_fee_cents, status
         FROM campaign_reservations
         WHERE campaign_id = $1
         LIMIT 1`,
        [campRow.id],
      )) as unknown as Array<Record<string, unknown>>;
    } catch (innerErr: any) {
      if (innerErr?.code !== '42703') throw innerErr;
      [resRow] = (await sql.query(
        `SELECT budget_cap_cents, platform_fee_bps, creator_pool_cap_cents,
                reserved_cents, released_creator_cents, released_fee_cents, status
         FROM campaign_reservations
         WHERE campaign_id = $1
         LIMIT 1`,
        [campRow.id],
      )) as unknown as Array<Record<string, unknown>>;
    }
    if (resRow) {
      const budgetCapCents = Number(resRow.budget_cap_cents || 0);
      const platformFeeBps = Number(resRow.platform_fee_bps || 1500);
      const releasedFeeCents = Number(resRow.released_fee_cents || 0);
      const inferredFlatFeeCents =
        resRow.flat_fee_cents !== undefined
          ? Number(resRow.flat_fee_cents || 0)
          : platformFeeBps > 0 && releasedFeeCents >= Math.min(budgetCapCents, CAMPAIGN_FLAT_FEE_CENTS)
            ? Math.min(budgetCapCents, CAMPAIGN_FLAT_FEE_CENTS)
            : 0;
      reservation = {
        budgetCapCents,
        platformFeeBps,
        flatFeeCents: inferredFlatFeeCents,
        creatorPoolCapCents: Number(resRow.creator_pool_cap_cents || 0),
        reservedCents: Number(resRow.reserved_cents || 0),
        releasedCreatorCents: Number(resRow.released_creator_cents || 0),
        releasedFeeCents,
        status: String(resRow.status) === 'closed' ? 'closed' : 'active',
      };
    }
  } catch (resErr: any) {
    if (resErr?.code !== '42P01' && resErr?.code !== '42703') throw resErr;
  }

  // Kostenstruktur & Abrechnungsvorlage (Creator-Pool, Servicegebuehr, USt., Brutto + bezahlte Rechnungen)
  let billingSummary: CampaignBillingSummaryView | null = null;
  let brandWebsite = '';
  let brandAccountLogoUrl = '';
  try {
    let brandRow:
      | { email?: string; company_name?: string | null; contact_name?: string | null; website?: string | null; logo_url?: string | null }
      | undefined;
    try {
      [brandRow] = (await sql.query(
        `SELECT email, company_name, contact_name, website, logo_url FROM brand_accounts WHERE id = $1 LIMIT 1`,
        [brandId],
      )) as unknown as Array<any>;
    } catch (bErr: any) {
      if (bErr?.code !== '42703') throw bErr;
      [brandRow] = (await sql.query(
        `SELECT email, company_name, contact_name, website FROM brand_accounts WHERE id = $1 LIMIT 1`,
        [brandId],
      )) as unknown as Array<any>;
    }
    brandWebsite = String(brandRow?.website || '');
    brandAccountLogoUrl = String(brandRow?.logo_url || '');

    let walletRow: Record<string, unknown> | undefined;
    try {
      [walletRow] = (await sql.query(
        `SELECT available_cents, reserved_cents,
                billing_company, billing_country, billing_vat_id,
                billing_street, billing_postal_code, billing_city
         FROM brand_wallets
         WHERE brand_id = $1
         LIMIT 1`,
        [brandId],
      )) as unknown as Array<Record<string, unknown>>;
    } catch (wErr: any) {
      if (wErr?.code !== '42P01' && wErr?.code !== '42703') throw wErr;
      try {
        [walletRow] = (await sql.query(
          `SELECT available_cents, reserved_cents
           FROM brand_wallets
           WHERE brand_id = $1
           LIMIT 1`,
          [brandId],
        )) as unknown as Array<Record<string, unknown>>;
      } catch (wErr2: any) {
        if (wErr2?.code !== '42P01') throw wErr2;
      }
    }

    let settledInvoices: CampaignSettledInvoiceLink[] = [];
    try {
      const invRows = (await sql.query(
        `SELECT id, invoice_number, amount_cents, COALESCE(vat_cents, 0)::bigint AS vat_cents,
                total_charged_cents, method, created_at
         FROM wallet_topups
         WHERE brand_id = $1 AND status = 'succeeded'
         ORDER BY created_at DESC
         LIMIT 5`,
        [brandId],
      )) as unknown as Array<Record<string, unknown>>;
      settledInvoices = invRows.map((row) => ({
        id: String(row.id),
        invoiceNumber: String(row.invoice_number || `RE-${String(row.id).slice(0, 8)}`),
        amountCents: Number(row.amount_cents || 0),
        vatCents: Number(row.vat_cents || 0),
        totalChargedCents: Number(row.total_charged_cents || 0),
        method: String(row.method || ''),
        createdAt: new Date(String(row.created_at)).toISOString(),
      }));
    } catch (invErr: any) {
      if (invErr?.code !== '42P01' && invErr?.code !== '42703') throw invErr;
      try {
        const invRows = (await sql.query(
          `SELECT id, invoice_number, amount_cents, total_charged_cents, method, created_at
           FROM wallet_topups
           WHERE brand_id = $1 AND status = 'succeeded'
           ORDER BY created_at DESC
           LIMIT 5`,
          [brandId],
        )) as unknown as Array<Record<string, unknown>>;
        settledInvoices = invRows.map((row) => ({
          id: String(row.id),
          invoiceNumber: String(row.invoice_number || `RE-${String(row.id).slice(0, 8)}`),
          amountCents: Number(row.amount_cents || 0),
          vatCents: Math.max(0, Number(row.total_charged_cents || 0) - Number(row.amount_cents || 0)),
          totalChargedCents: Number(row.total_charged_cents || 0),
          method: String(row.method || ''),
          createdAt: new Date(String(row.created_at)).toISOString(),
        }));
      } catch (invErr2: any) {
        if (invErr2?.code !== '42P01') throw invErr2;
      }
    }

    const isFreeDirect = isFreeDirectFixedCampaign({
      compensationModel: String(campRow.compensation_model || ''),
      affiliateEnabled: Boolean(campRow.affiliate_enabled),
      requiresHighRiskBilling: Boolean(campRow.requires_high_risk_billing),
    });
    const platformFeeBps = reservation
      ? reservation.platformFeeBps
      : isFreeDirect
        ? 0
        : campRow.platform_fee_bps != null
          ? Number(campRow.platform_fee_bps)
          : STANDARD_BRAND_FEE_BPS;
    const budgetCapCents = reservation
      ? reservation.budgetCapCents
      : totalBudgetEur && totalBudgetEur > 0
        ? Math.round(totalBudgetEur * 100)
        : platformFeeBps > 0
          ? CAMPAIGN_FLAT_FEE_CENTS
          : 0;

    const billingCountry = normalizeBrandBillingCountry(String(walletRow?.billing_country || 'DE'));
    const billingProfile: BrandBillingProfile = {
      company:
        String(walletRow?.billing_company || '') ||
        String(brandRow?.company_name || '') ||
        String(campRow.brand_display_name || '') ||
        String(brandRow?.contact_name || ''),
      country: billingCountry,
      vatId: normalizeBrandVatId(String(walletRow?.billing_vat_id || ''), billingCountry),
      street: String(walletRow?.billing_street || ''),
      postalCode: String(walletRow?.billing_postal_code || ''),
      city: String(walletRow?.billing_city || ''),
    };

    const split = splitBudgetCapCents(
      budgetCapCents,
      platformFeeBps,
      reservation ? reservation.flatFeeCents : undefined,
    );
    const topupCalc =
      budgetCapCents > 0
        ? calculateBrandTopupBreakdown(budgetCapCents, 'bank_transfer', billingProfile)
        : { vatRateType: 'de_19' as const, vatCents: 0, totalChargedCents: 0 };

    billingSummary = {
      budgetCapCents,
      platformFeeBps,
      flatFeeCents: split.flatFeeCents,
      flatFeeApplied: split.flatFeeApplied,
      creatorPoolCapCents: split.creatorPoolCapCents,
      platformFeeCapCents: split.platformFeeCapCents,
      vatRateType: topupCalc.vatRateType,
      vatCents: topupCalc.vatCents,
      grossTotalCents: topupCalc.totalChargedCents,
      billingCompany: billingProfile.company,
      billingEmail: String(brandRow?.email || ''),
      billingAddress: formatBrandBillingAddress(billingProfile),
      billingCountry,
      billingVatId: billingProfile.vatId,
      walletAvailableCents: Number(walletRow?.available_cents || 0),
      walletReservedCents: Number(walletRow?.reserved_cents || 0),
      settledInvoices,
    };
  } catch {
    billingSummary = null;
  }

  return {
    campaign: {
      id: String(campRow.id),
      publicId: String(campRow.public_id),
      title: String(campRow.title),
      brandDisplayName: String(campRow.brand_display_name),
      brandLogoUrl: String(campRow.brand_logo_url || brandAccountLogoUrl || ''),
      brandWebsite,
      description: String(campRow.description || ''),
      niche: String(campRow.niche || ''),
      platforms: Array.isArray(campRow.platforms) ? campRow.platforms.map(String) : [],
      deliverables: String(campRow.deliverables || ''),
      compensationModel,
      budgetPerVideoEur: campRow.budget_per_video_eur === null ? null : Number(campRow.budget_per_video_eur),
      totalBudgetEur,
      tkpEurCents,
      maxPayoutPerCreatorCents,
      countingEndsAt,
      affiliateEnabled: Boolean(campRow.affiliate_enabled),
      affiliateType: (campRow.affiliate_type === 'fixed_per_sale' ? 'fixed_per_sale' : 'percent') as AffiliateType,
      affiliateRateBps: campRow.affiliate_rate_bps === null || campRow.affiliate_rate_bps === undefined ? null : Number(campRow.affiliate_rate_bps),
      affiliateFixedCents: campRow.affiliate_fixed_cents === null || campRow.affiliate_fixed_cents === undefined ? null : Number(campRow.affiliate_fixed_cents),
      affiliateTargetUrl: String(campRow.affiliate_target_url || ''),
      retainerMonthlyEur: campRow.retainer_monthly_eur === null || campRow.retainer_monthly_eur === undefined ? null : Number(campRow.retainer_monthly_eur),
      retainerVideosPerMonth: campRow.retainer_videos_per_month === null || campRow.retainer_videos_per_month === undefined ? null : Number(campRow.retainer_videos_per_month),
      retainerMinMonths: campRow.retainer_min_months === null || campRow.retainer_min_months === undefined ? null : Number(campRow.retainer_min_months),
      retainerPerks: String(campRow.retainer_perks || ''),
      requiresHighRiskBilling: Boolean(campRow.requires_high_risk_billing),
      requiresProductChoice: Boolean(campRow.requires_product_choice),
      productChoicePrompt: String(campRow.product_choice_prompt || ''),
      discountCode: String(campRow.discount_code || ''),
      briefingChecklist: Array.isArray(campRow.briefing_checklist) ? campRow.briefing_checklist.map(String) : [],
      requiredMention: String(campRow.required_mention || ''),
      requiredHashtags: String(campRow.required_hashtags || ''),
      reportShareToken,
      usageRights: String(campRow.usage_rights || ''),
      deadline: String(campRow.deadline || ''),
      visibility: campRow.visibility as CampaignVisibility,
      status: campRow.status as CampaignStatus,
      createdAt: new Date(campRow.created_at).toISOString(),
      counts: {
        invited: applications.filter((a) => a.source === 'invited').length,
        applied: applications.filter((a) => a.source === 'applied' || a.status === 'applied').length,
        selected: applications.filter((a) => ['selected', 'delivered', 'approved'].includes(a.status)).length,
        submissions: submissions.length,
        approvedSubmissions: report.approvedSubmissions,
      },
      metrics: {
        totalViews: report.totalViews,
        totalLikes: report.totalLikes,
        totalComments: report.totalComments,
        totalShares: report.totalShares,
        totalSpendEurCents: Math.round(report.totalSpendEur * 100),
        accruedPayoutEur: report.cappedPayoutEur,
        remainingBudgetEur: report.remainingBudgetEur,
        capReached: report.capReached,
      },
    },
    applications,
    submissions,
    report,
    reservation,
    billingSummary,
  };
}

export function buildCampaignReportCsv(detail: BrandCampaignDetail): string {
  const safeCell = (value: string | number | null | undefined) => {
    let str = value === null || value === undefined ? '' : String(value);
    if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
    return `"${str.replace(/"/g, '""')}"`;
  };
  const header = [
    'Kampagne',
    'Creator',
    'Plattform',
    'Titel',
    'URL',
    'Status',
    'Views',
    'Likes',
    'Comments',
    'Shares',
    'Engagement-Rate (%)',
    'TKP-Auszahlung (EUR)',
    'Spend (EUR)',
    'Eff. TKP/CPM (EUR)',
    'Erfasst am',
  ];
  const lines = [
    header.map(safeCell).join(','),
    ...detail.submissions.map((s) =>
      [
        detail.campaign.publicId,
        s.creatorName,
        s.platform,
        s.title,
        s.contentUrl,
        s.status,
        s.views,
        s.likes,
        s.comments,
        s.shares,
        s.engagementRatePct.toFixed(2),
        s.tkpEarnedEur.toFixed(2),
        (s.spendEurCents / 100).toFixed(2),
        s.effectiveCpmEur === null ? '' : s.effectiveCpmEur.toFixed(2),
        s.lastTrackedAt || s.createdAt,
      ]
        .map(safeCell)
        .join(','),
    ),
  ];
  return `${lines.join('\n')}\n`;
}

export async function listCreatorCampaigns(
  sql: DatabaseClient,
  creatorId: string,
): Promise<{ myCampaigns: CreatorCampaignItem[]; openCampaigns: CreatorCampaignItem[] }> {
  let myRows: Array<any>;
  let openRows: Array<any>;
  const buildMyRowsQuery = (includeAiDisclosure: boolean, includeCapCutoff: boolean, includeLogo: boolean) => `SELECT
         a.id AS application_id, a.source, a.status AS app_status, a.creator_pitch,
         a.proposed_fee_eur, a.availability_note, a.target_platforms, a.product_choice,
         a.affiliate_code, a.affiliate_clicks,
         c.public_id, c.title, c.brand_display_name, c.description, c.niche, c.platforms,
         COALESCE(b.website, '') AS brand_website,
         ${includeLogo ? "COALESCE(NULLIF(c.brand_logo_url, ''), NULLIF(b.logo_url, ''), '') AS brand_logo_url," : ''}
         c.deliverables, c.compensation_model, c.budget_per_video_eur, c.total_budget_eur,
         c.tkp_eur_cents,
         ${includeCapCutoff ? 'c.max_payout_per_creator_cents, c.counting_ends_at,' : ''}
         c.affiliate_enabled, c.affiliate_type, c.affiliate_rate_bps,
         c.affiliate_fixed_cents, c.affiliate_target_url,
         c.retainer_monthly_eur, c.retainer_videos_per_month, c.retainer_min_months,
         c.retainer_perks, c.requires_high_risk_billing,
         c.requires_product_choice, c.product_choice_prompt, c.discount_code,
         c.briefing_checklist, c.required_mention, c.required_hashtags,
         c.usage_rights, c.deadline,
         COALESCE(agg.total_views, 0)::int AS camp_views,
         COALESCE(agg.total_spend_cents, 0)::int AS camp_spend_cents,
         COALESCE(subs.items, '[]'::json) AS submissions
       FROM brand_campaign_applications a
       JOIN brand_campaigns c ON c.id = a.campaign_id
       JOIN brand_accounts b ON b.id = c.brand_id
       LEFT JOIN LATERAL (
         SELECT COALESCE(SUM(s.views), 0) AS total_views, COALESCE(SUM(s.spend_eur_cents), 0) AS total_spend_cents
         FROM brand_campaign_submissions s
         WHERE s.campaign_id = c.id
       ) agg ON true
       LEFT JOIN LATERAL (
         SELECT json_agg(json_build_object(
           'id', s.id,
           'platform', s.platform,
           'contentUrl', s.content_url,
           'title', s.title,
           'status', s.status,
           'views', s.views,
           'likes', s.likes,
           'comments', s.comments,
           'shares', s.shares,
           'reviewNote', COALESCE(s.review_note, ''),
           ${includeAiDisclosure ? "'aiDisclosureStatus', s.ai_disclosure_status, 'aiDisclosureNote', s.ai_disclosure_note," : ''}
           'createdAt', s.created_at
         ) ORDER BY s.created_at DESC) AS items
         FROM brand_campaign_submissions s
         WHERE s.application_id = a.id
       ) subs ON true
       WHERE a.creator_id = $1 AND c.status IN ('active', 'paused', 'completed')
       ORDER BY a.updated_at DESC`;

  const buildOpenRowsQuery = (includeCapCutoff: boolean, includeLogo: boolean) => `SELECT
         c.public_id, c.title, c.brand_display_name, c.description, c.niche, c.platforms,
         COALESCE(b.website, '') AS brand_website,
         ${includeLogo ? "COALESCE(NULLIF(c.brand_logo_url, ''), NULLIF(b.logo_url, ''), '') AS brand_logo_url," : ''}
         c.deliverables, c.compensation_model, c.budget_per_video_eur, c.total_budget_eur,
         c.tkp_eur_cents,
         ${includeCapCutoff ? 'c.max_payout_per_creator_cents, c.counting_ends_at,' : ''}
         c.affiliate_enabled, c.affiliate_type, c.affiliate_rate_bps,
         c.affiliate_fixed_cents, c.affiliate_target_url,
         c.retainer_monthly_eur, c.retainer_videos_per_month, c.retainer_min_months,
         c.retainer_perks, c.requires_high_risk_billing,
         c.requires_product_choice, c.product_choice_prompt, c.discount_code,
         c.briefing_checklist, c.required_mention, c.required_hashtags,
         c.usage_rights, c.deadline,
         COALESCE(agg.total_views, 0)::int AS camp_views,
         COALESCE(agg.total_spend_cents, 0)::int AS camp_spend_cents
       FROM brand_campaigns c
       JOIN brand_accounts b ON b.id = c.brand_id
       LEFT JOIN LATERAL (
         SELECT COALESCE(SUM(s.views), 0) AS total_views, COALESCE(SUM(s.spend_eur_cents), 0) AS total_spend_cents
         FROM brand_campaign_submissions s
         WHERE s.campaign_id = c.id
       ) agg ON true
       WHERE c.status = 'active'
         AND c.visibility = 'open'
         AND NOT EXISTS (
           SELECT 1 FROM brand_campaign_applications a
           WHERE a.campaign_id = c.id AND a.creator_id = $1
         )
       ORDER BY c.created_at DESC
       LIMIT 30`;

  try {
    try {
      myRows = (await sql.query(buildMyRowsQuery(true, true, true), [creatorId])) as unknown as Array<any>;
    } catch (logoErr: any) {
      if (logoErr?.code !== '42703') throw logoErr;
      try {
        myRows = (await sql.query(buildMyRowsQuery(true, true, false), [creatorId])) as unknown as Array<any>;
      } catch (innerErr: any) {
        if (innerErr?.code !== '42703') throw innerErr;
        try {
          myRows = (await sql.query(buildMyRowsQuery(true, false, false), [creatorId])) as unknown as Array<any>;
        } catch (innerErr2: any) {
          if (innerErr2?.code !== '42703') throw innerErr2;
          myRows = (await sql.query(buildMyRowsQuery(false, false, false), [creatorId])) as unknown as Array<any>;
        }
      }
    }

    try {
      openRows = (await sql.query(buildOpenRowsQuery(true, true), [creatorId])) as unknown as Array<any>;
    } catch (openLogoErr: any) {
      if (openLogoErr?.code !== '42703') throw openLogoErr;
      try {
        openRows = (await sql.query(buildOpenRowsQuery(true, false), [creatorId])) as unknown as Array<any>;
      } catch (openErr: any) {
        if (openErr?.code !== '42703') throw openErr;
        openRows = (await sql.query(buildOpenRowsQuery(false, false), [creatorId])) as unknown as Array<any>;
      }
    }
  } catch (err: any) {
    if (err?.code !== '42703') throw err;
    myRows = (await sql.query(
      `SELECT
         a.id AS application_id, a.source, a.status AS app_status, a.creator_pitch,
         a.proposed_fee_eur, a.availability_note, a.target_platforms, a.product_choice,
         c.public_id, c.title, c.brand_display_name, c.description, c.niche, c.platforms,
         COALESCE(b.website, '') AS brand_website,
         c.deliverables, c.compensation_model, c.budget_per_video_eur, c.total_budget_eur,
         c.tkp_eur_cents, c.requires_product_choice, c.product_choice_prompt, c.discount_code,
         c.briefing_checklist, c.required_mention, c.required_hashtags,
         c.usage_rights, c.deadline,
         COALESCE(agg.total_views, 0)::int AS camp_views,
         COALESCE(agg.total_spend_cents, 0)::int AS camp_spend_cents,
         COALESCE(subs.items, '[]'::json) AS submissions
       FROM brand_campaign_applications a
       JOIN brand_campaigns c ON c.id = a.campaign_id
       JOIN brand_accounts b ON b.id = c.brand_id
       LEFT JOIN LATERAL (
         SELECT COALESCE(SUM(s.views), 0) AS total_views, COALESCE(SUM(s.spend_eur_cents), 0) AS total_spend_cents
         FROM brand_campaign_submissions s
         WHERE s.campaign_id = c.id
       ) agg ON true
       LEFT JOIN LATERAL (
         SELECT json_agg(json_build_object(
           'id', s.id,
           'platform', s.platform,
           'contentUrl', s.content_url,
           'title', s.title,
           'status', s.status,
           'views', s.views,
           'likes', s.likes,
           'comments', s.comments,
           'shares', s.shares,
           'createdAt', s.created_at
         ) ORDER BY s.created_at DESC) AS items
         FROM brand_campaign_submissions s
         WHERE s.application_id = a.id
       ) subs ON true
       WHERE a.creator_id = $1 AND c.status IN ('active', 'paused', 'completed')
       ORDER BY a.updated_at DESC`,
      [creatorId],
    )) as unknown as Array<any>;

    openRows = (await sql.query(
      `SELECT
         c.public_id, c.title, c.brand_display_name, c.description, c.niche, c.platforms,
         COALESCE(b.website, '') AS brand_website,
         c.deliverables, c.compensation_model, c.budget_per_video_eur, c.total_budget_eur,
         c.tkp_eur_cents, c.requires_product_choice, c.product_choice_prompt, c.discount_code,
         c.briefing_checklist, c.required_mention, c.required_hashtags,
         c.usage_rights, c.deadline,
         COALESCE(agg.total_views, 0)::int AS camp_views,
         COALESCE(agg.total_spend_cents, 0)::int AS camp_spend_cents
       FROM brand_campaigns c
       JOIN brand_accounts b ON b.id = c.brand_id
       LEFT JOIN LATERAL (
         SELECT COALESCE(SUM(s.views), 0) AS total_views, COALESCE(SUM(s.spend_eur_cents), 0) AS total_spend_cents
         FROM brand_campaign_submissions s
         WHERE s.campaign_id = c.id
       ) agg ON true
       WHERE c.status = 'active'
         AND c.visibility = 'open'
         AND NOT EXISTS (
           SELECT 1 FROM brand_campaign_applications a
           WHERE a.campaign_id = c.id AND a.creator_id = $1
         )
       ORDER BY c.created_at DESC
       LIMIT 30`,
      [creatorId],
    )) as unknown as Array<any>;
  }

  const mapBase = (row: any) => {
    const compensationModel = row.compensation_model as CompensationModel;
    const totalBudgetEur = row.total_budget_eur === null ? null : Number(row.total_budget_eur);
    const tkpEurCents = row.tkp_eur_cents === null ? null : Number(row.tkp_eur_cents);
    const maxPayoutPerCreatorCents =
      row.max_payout_per_creator_cents === null || row.max_payout_per_creator_cents === undefined
        ? null
        : Number(row.max_payout_per_creator_cents);
    const countingEndsAt = row.counting_ends_at ? new Date(row.counting_ends_at).toISOString() : null;
    const cap = computeBudgetCapState(
      compensationModel,
      Number(row.camp_views) || 0,
      Number(row.camp_spend_cents) || 0,
      totalBudgetEur,
      tkpEurCents,
    );
    return {
      campaignPublicId: String(row.public_id),
      title: String(row.title),
      brandDisplayName: String(row.brand_display_name),
      brandLogoUrl: String(row.brand_logo_url || ''),
      brandWebsite: String(row.brand_website || ''),
      description: String(row.description || ''),
      niche: String(row.niche || ''),
      platforms: Array.isArray(row.platforms) ? row.platforms.map(String) : [],
      deliverables: String(row.deliverables || ''),
      compensationModel,
      budgetPerVideoEur: row.budget_per_video_eur === null ? null : Number(row.budget_per_video_eur),
      totalBudgetEur,
      tkpEurCents,
      maxPayoutPerCreatorCents,
      countingEndsAt,
      affiliateEnabled: Boolean(row.affiliate_enabled),
      affiliateType: (row.affiliate_type === 'fixed_per_sale' ? 'fixed_per_sale' : 'percent') as AffiliateType,
      affiliateRateBps: row.affiliate_rate_bps === null || row.affiliate_rate_bps === undefined ? null : Number(row.affiliate_rate_bps),
      affiliateFixedCents: row.affiliate_fixed_cents === null || row.affiliate_fixed_cents === undefined ? null : Number(row.affiliate_fixed_cents),
      affiliateTargetUrl: String(row.affiliate_target_url || ''),
      affiliateCode: row.affiliate_code ? String(row.affiliate_code) : null,
      affiliateClicks: Number(row.affiliate_clicks || 0),
      retainerMonthlyEur: row.retainer_monthly_eur === null || row.retainer_monthly_eur === undefined ? null : Number(row.retainer_monthly_eur),
      retainerVideosPerMonth: row.retainer_videos_per_month === null || row.retainer_videos_per_month === undefined ? null : Number(row.retainer_videos_per_month),
      retainerMinMonths: row.retainer_min_months === null || row.retainer_min_months === undefined ? null : Number(row.retainer_min_months),
      retainerPerks: String(row.retainer_perks || ''),
      requiresHighRiskBilling: Boolean(row.requires_high_risk_billing),
      requiresProductChoice: Boolean(row.requires_product_choice),
      productChoicePrompt: String(row.product_choice_prompt || ''),
      discountCode: String(row.discount_code || ''),
      briefingChecklist: Array.isArray(row.briefing_checklist) ? row.briefing_checklist.map(String) : [],
      requiredMention: String(row.required_mention || ''),
      requiredHashtags: String(row.required_hashtags || ''),
      remainingBudgetEur: cap.remainingBudgetEur,
      capReached: cap.capReached,
      usageRights: String(row.usage_rights || ''),
      deadline: String(row.deadline || ''),
    };
  };

  const myCampaigns: CreatorCampaignItem[] = myRows.map((row) => ({
    ...mapBase(row),
    applicationId: String(row.application_id),
    status: row.app_status as ApplicationStatus,
    source: row.source as 'invited' | 'applied',
    creatorPitch: String(row.creator_pitch || ''),
    proposedFeeEur: row.proposed_fee_eur === null ? null : Number(row.proposed_fee_eur),
    availabilityNote: String(row.availability_note || ''),
    targetPlatforms: Array.isArray(row.target_platforms) ? row.target_platforms.map(String) : [],
    productChoice: String(row.product_choice || ''),
    submissions: Array.isArray(row.submissions) ? row.submissions : [],
  }));

  const openCampaigns: CreatorCampaignItem[] = openRows.map((row) => ({
    ...mapBase(row),
    applicationId: null,
    status: 'open',
    source: 'open',
    creatorPitch: '',
    proposedFeeEur: null,
    availabilityNote: '',
    targetPlatforms: [],
    productChoice: '',
    submissions: [],
  }));

  return { myCampaigns, openCampaigns };
}

export async function listCreatorSocialConnections(
  sql: DatabaseClient,
  creatorId: string,
): Promise<CreatorSocialConnection[]> {
  const rows = (await sql.query(
    `SELECT id, platform, handle, url, followers, canonical_handle,
            verification_code, verification_method, verified_at
     FROM creator_social_accounts
     WHERE creator_id = $1
     ORDER BY verified_at DESC NULLS LAST, is_primary DESC, platform ASC`,
    [creatorId],
  )) as unknown as Array<any>;

  const mapped: CreatorSocialConnection[] = rows.map((row) => ({
    id: String(row.id),
    platform: String(row.platform || 'other'),
    handle: String(row.handle || ''),
    url: String(row.url || ''),
    followers: row.followers === null ? null : Number(row.followers),
    canonicalHandle: row.canonical_handle ? String(row.canonical_handle) : null,
    verificationCode: row.verification_code ? String(row.verification_code) : null,
    verificationMethod: row.verification_method ? String(row.verification_method) : null,
    verifiedAt: row.verified_at ? new Date(row.verified_at).toISOString() : null,
  }));

  // Deduplicate same (platform, normalizedHandle) preferring verified > open code > first entry.
  const score = (acc: CreatorSocialConnection) =>
    (acc.verifiedAt ? 4 : 0) + (acc.verificationMethod === 'oauth' ? 2 : 0) + (acc.verificationCode ? 1 : 0);
  const byKey = new Map<string, CreatorSocialConnection>();
  for (const acc of mapped) {
    const plat = acc.platform.toLowerCase();
    const norm = normalizeSocialHandle(plat, acc.canonicalHandle || acc.handle || acc.url);
    const key = norm ? `${plat}:${norm.handle}` : `${plat}:${acc.url.toLowerCase().replace(/\/+$/, '')}`;
    const prev = byKey.get(key);
    if (!prev || score(acc) > score(prev)) {
      byKey.set(key, acc);
    }
  }
  return Array.from(byKey.values());
}

export interface PublicCampaignReport {
  publicId: string;
  title: string;
  brandDisplayName: string;
  platforms: string[];
  compensationModel: CompensationModel;
  totalBudgetEur: number | null;
  tkpEurCents: number | null;
  maxPayoutPerCreatorCents?: number | null;
  countingEndsAt?: string | null;
  status: CampaignStatus;
  report: CampaignPerformanceReport;
  submissions: Array<{
    id: string;
    creatorName: string;
    platform: SubmissionPlatform;
    contentUrl: string;
    title: string;
    status: SubmissionStatus;
    views: number;
    likes: number;
    comments: number;
    shares: number;
    billedBlocks: number;
    tkpEarnedEur: number;
    engagementRatePct: number;
  }>;
}

/**
 * Oeffentlicher, PII-freier Read-Only Live-Report ueber einen zufaelligen Share-Token.
 * Keine E-Mails, keine internen Notizen, keine abgelehnten Entwuerfe.
 */
export async function getPublicCampaignReportByShareToken(
  sql: DatabaseClient,
  shareToken: string,
): Promise<PublicCampaignReport | null> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(shareToken)) return null;
  let campRow: any;
  try {
    const [row] = (await sql.query(
      `SELECT id, public_id, title, brand_display_name, platforms, compensation_model,
              total_budget_eur, tkp_eur_cents, max_payout_per_creator_cents, counting_ends_at, status
       FROM brand_campaigns
       WHERE report_share_token = $1
       LIMIT 1`,
      [shareToken],
    )) as unknown as Array<any>;
    campRow = row;
  } catch (err: any) {
    if (err?.code !== '42703') throw err;
    const [row] = (await sql.query(
      `SELECT id, public_id, title, brand_display_name, platforms, compensation_model,
              total_budget_eur, tkp_eur_cents, status
       FROM brand_campaigns
       WHERE report_share_token = $1
       LIMIT 1`,
      [shareToken],
    )) as unknown as Array<any>;
    campRow = row;
  }
  if (!campRow) return null;

  const tkpEurCents = campRow.tkp_eur_cents === null ? null : Number(campRow.tkp_eur_cents);
  const compensationModel = campRow.compensation_model as CompensationModel;
  const totalBudgetEur = campRow.total_budget_eur === null ? null : Number(campRow.total_budget_eur);
  const maxPayoutPerCreatorCents =
    campRow.max_payout_per_creator_cents === null || campRow.max_payout_per_creator_cents === undefined
      ? null
      : Number(campRow.max_payout_per_creator_cents);
  const countingEndsAt = campRow.counting_ends_at ? new Date(campRow.counting_ends_at).toISOString() : null;

  const subRows = (await sql.query(
    `SELECT s.id, s.application_id, s.platform, s.content_url, s.title, s.status,
            s.views, s.likes, s.comments, s.shares, s.spend_eur_cents, s.created_at,
            p.public_id AS creator_public_id, p.display_name
     FROM brand_campaign_submissions s
     JOIN creator_profiles p ON p.id = s.creator_id
     WHERE s.campaign_id = $1 AND s.status IN ('approved', 'submitted')
     ORDER BY s.views DESC, s.created_at DESC`,
    [campRow.id],
  )) as unknown as Array<any>;

  const fullSubs: CampaignSubmissionView[] = subRows.map((row) => {
    const views = Number(row.views) || 0;
    const likes = Number(row.likes) || 0;
    const comments = Number(row.comments) || 0;
    const shares = Number(row.shares) || 0;
    const spendEurCents = Number(row.spend_eur_cents) || 0;
    const tkpEarnedEur = computeTkpEur(views, tkpEurCents);
    const billedBlocks = Math.floor(views / 1000);
    const eng = likes + comments + shares;
    const engagementRatePct = views > 0 ? Math.round((eng / views) * 10_000) / 100 : 0;
    const effectiveCost =
      compensationModel === 'hybrid' && tkpEurCents && tkpEurCents > 0
        ? spendEurCents / 100 + tkpEarnedEur
        : compensationModel === 'tkp' && tkpEurCents
          ? Math.max(spendEurCents / 100, tkpEarnedEur)
          : spendEurCents / 100;
    return {
      id: String(row.id),
      applicationId: String(row.application_id),
      creatorPublicId: String(row.creator_public_id),
      creatorName: String(row.display_name || 'Creator').split(' ')[0],
      platform: row.platform as SubmissionPlatform,
      contentUrl: String(row.content_url),
      title: String(row.title || ''),
      status: row.status as SubmissionStatus,
      views,
      likes,
      comments,
      shares,
      spendEurCents,
      tkpEarnedEur,
      billedBlocks,
      reviewNote: '',
      checklistPassed: row.status === 'approved',
      engagementRatePct,
      effectiveCpmEur: views > 0 && effectiveCost > 0 ? Math.round((effectiveCost / (views / 1000)) * 100) / 100 : null,
      metricsSource: 'manual',
      lastTrackedAt: null,
      createdAt: new Date(row.created_at).toISOString(),
    };
  });

  const report = computeCampaignReport(fullSubs, {
    totalBudgetEur,
    compensationModel,
    tkpEurCents,
    maxPayoutPerCreatorCents,
  });
  return {
    publicId: String(campRow.public_id),
    title: String(campRow.title),
    brandDisplayName: String(campRow.brand_display_name),
    platforms: Array.isArray(campRow.platforms) ? campRow.platforms.map(String) : [],
    compensationModel,
    totalBudgetEur,
    tkpEurCents,
    maxPayoutPerCreatorCents,
    countingEndsAt,
    status: campRow.status as CampaignStatus,
    report,
    submissions: fullSubs.map((s) => ({
      id: s.id,
      creatorName: s.creatorName,
      platform: s.platform,
      contentUrl: s.contentUrl,
      title: s.title,
      status: s.status,
      views: s.views,
      likes: s.likes,
      comments: s.comments,
      shares: s.shares,
      billedBlocks: s.billedBlocks,
      tkpEarnedEur: s.tkpEarnedEur,
      engagementRatePct: s.engagementRatePct,
    })),
  };
}

export interface InviteCreatorsResult {
  campaign: {
    id: string;
    publicId: string;
    status: CampaignStatus;
    title: string;
    brandDisplayName: string;
    deliverables: string;
    compensationSummary: string;
    maxPayoutPerCreatorEur?: number | null;
    deadline?: string;
    descriptionPreview?: string;
  };
  draftBlocked?: boolean;
  invitedCount: number;
  alreadyInCampaignCount: number;
  newlyInvitedCreatorIds: string[];
}

export async function inviteCreatorsToCampaign(
  sql: DatabaseClient,
  brandId: string,
  campaignPublicId: string,
  rawCreatorPublicIds: string[],
): Promise<InviteCreatorsResult | null> {
  const cleanCampaignId = cleanText(campaignPublicId, 30);
  if (!cleanCampaignId) return null;

  let campRow: any;
  try {
    const [row] = (await sql.query(
      `SELECT id, public_id, status, title, brand_display_name, description, deliverables, deadline,
              compensation_model, budget_per_video_eur, tkp_eur_cents, max_payout_per_creator_cents,
              affiliate_enabled, affiliate_type, affiliate_rate_bps, affiliate_fixed_cents, retainer_monthly_eur
       FROM brand_campaigns
       WHERE brand_id = $1 AND public_id = $2
       LIMIT 1`,
      [brandId, cleanCampaignId],
    )) as unknown as Array<any>;
    campRow = row;
  } catch (err: any) {
    if (err?.code !== '42703') throw err;
    const [row] = (await sql.query(
      `SELECT id, public_id, status, title, brand_display_name, description, deliverables, deadline,
              compensation_model, budget_per_video_eur, tkp_eur_cents
       FROM brand_campaigns
       WHERE brand_id = $1 AND public_id = $2
       LIMIT 1`,
      [brandId, cleanCampaignId],
    )) as unknown as Array<any>;
    campRow = row;
  }
  if (!campRow) return null;

  const campStatus = (['draft', 'active', 'paused', 'completed'].includes(String(campRow.status))
    ? String(campRow.status)
    : 'active') as CampaignStatus;

  const compParts: string[] = [];
  const tkpCents = campRow.tkp_eur_cents ? Number(campRow.tkp_eur_cents) : null;
  const retainerMonthly = campRow.retainer_monthly_eur ? Number(campRow.retainer_monthly_eur) : null;
  const budgetPerVideo = campRow.budget_per_video_eur ? Number(campRow.budget_per_video_eur) : null;
  const affiliateEnabled = Boolean(campRow.affiliate_enabled) || campRow.compensation_model === 'affiliate';
  if (campRow.compensation_model === 'retainer' && retainerMonthly) {
    compParts.push(`${retainerMonthly.toLocaleString('de-DE')} € / Monat Retainer`);
  } else if (budgetPerVideo && tkpCents) {
    compParts.push(`${budgetPerVideo} € Basis / Video`);
  } else if (budgetPerVideo) {
    compParts.push(`${budgetPerVideo} € Fixpreis / Video`);
  }
  if (tkpCents) compParts.push(`${(tkpCents / 100).toFixed(2).replace('.', ',')} € / 1.000 Views`);
  if (affiliateEnabled) {
    compParts.push(
      campRow.affiliate_type === 'fixed_per_sale'
        ? `${((Number(campRow.affiliate_fixed_cents) || 1500) / 100).toFixed(2).replace('.', ',')} € / Sale Affiliate`
        : `${((Number(campRow.affiliate_rate_bps) || 1000) / 100).toFixed(0)} % Affiliate-Kickback`,
    );
  }
  const maxPayoutPerCreatorEur =
    campRow.max_payout_per_creator_cents != null && Number(campRow.max_payout_per_creator_cents) > 0
      ? Math.round(Number(campRow.max_payout_per_creator_cents) / 100)
      : null;
  const campaignInfo = {
    id: String(campRow.id),
    publicId: String(campRow.public_id),
    status: campStatus,
    title: String(campRow.title),
    brandDisplayName: String(campRow.brand_display_name || 'Brand'),
    deliverables: String(campRow.deliverables || ''),
    compensationSummary: compParts.join(' + ') || 'Vergütung laut Briefing',
    maxPayoutPerCreatorEur,
    deadline: String(campRow.deadline || ''),
    descriptionPreview: String(campRow.description || ''),
  };

  if (campStatus === 'draft') {
    return {
      campaign: campaignInfo,
      draftBlocked: true,
      invitedCount: 0,
      alreadyInCampaignCount: 0,
      newlyInvitedCreatorIds: [],
    };
  }

  const validCreatorPublicIds = [...new Set((rawCreatorPublicIds || [])
    .map((id) => cleanText(id, 40))
    .filter((id) => /^UGC-[A-F0-9]{10}$/.test(id)))]
    .slice(0, 20);

  let newlyInvitedCreatorIds: string[] = [];
  let alreadyInCampaignCount = 0;

  if (validCreatorPublicIds.length > 0) {
    const activeMatched = (await sql.query(
      `SELECT p.id, p.public_id
       FROM creator_profiles p
       WHERE p.public_id = ANY($1::text[]) AND p.status = 'active'`,
      [validCreatorPublicIds],
    )) as unknown as Array<{ id: string; public_id: string }>;

    if (activeMatched.length > 0) {
      const inserted = (await sql.query(
        `INSERT INTO brand_campaign_applications (campaign_id, creator_id, source, status, invited_at)
         SELECT $1, p.id, 'invited', 'invited', now()
         FROM creator_profiles p
         WHERE p.public_id = ANY($2::text[]) AND p.status = 'active'
         ON CONFLICT (campaign_id, creator_id) DO NOTHING
         RETURNING creator_id`,
        [campRow.id, validCreatorPublicIds],
      )) as unknown as Array<{ creator_id: string }>;

      newlyInvitedCreatorIds = inserted.map((r) => String(r.creator_id));
      alreadyInCampaignCount = Math.max(0, activeMatched.length - newlyInvitedCreatorIds.length);
    }
  }

  return {
    campaign: campaignInfo,
    invitedCount: newlyInvitedCreatorIds.length,
    alreadyInCampaignCount,
    newlyInvitedCreatorIds,
  };
}
