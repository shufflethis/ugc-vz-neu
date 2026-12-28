import type { getDatabase } from '@/app/lib/database';
import {
  cleanText,
  getBrandAccount,
  type BrandAccount,
  type CampaignStatus,
  type CampaignVisibility,
  type CompensationModel,
} from '@/app/lib/brand-workspace';
import {
  validateCreatorTaxProfileForPayout,
  type CreatorTaxProfile,
  type TaxCountry,
} from '@/app/lib/payments-ledger';

type DatabaseClient = ReturnType<typeof getDatabase>;

/**
 * Standard-Allowlist fuer das interne UGC VZ Produkt-/Agentur-Team (Gorden & Flo).
 * Kann ueber die Vercel-Umgebungsvariable BRAND_SUPERADMIN_EMAILS (kommagetrennt)
 * jederzeit erweitert oder ueberschrieben werden; Wert "none" deaktiviert die Rolle.
 */
export const DEFAULT_BRAND_SUPERADMIN_EMAILS = [
  'gw@famefact.com',
  'florian.runge@famefact.com',
  'fr@famefact.com',
  'gorden.wuebbe@ugc-vz.de',
] as const;

export function getBrandSuperAdminEmails(): Set<string> {
  const raw = process.env.BRAND_SUPERADMIN_EMAILS;
  if (raw === undefined) {
    return new Set(DEFAULT_BRAND_SUPERADMIN_EMAILS);
  }
  const trimmed = raw.trim();
  if (!trimmed || /^(none|off|false)$/i.test(trimmed)) {
    return new Set();
  }
  const entries = trimmed
    .split(/[,;\s]+/)
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  return new Set(entries);
}

/**
 * Prueft serverseitig, ob ein Brand-Konto Super-Admin-Rechte besitzt.
 * Defense-in-depth: erfordert zwingend eine verifizierte E-Mail-Adresse (emailVerifiedAt).
 */
export function isBrandSuperAdminAccount(
  brand: Pick<BrandAccount, 'email' | 'emailVerifiedAt'> | null | undefined,
): boolean {
  if (!brand || !brand.email || !brand.emailVerifiedAt) return false;
  return getBrandSuperAdminEmails().has(brand.email.trim().toLowerCase());
}

export async function requireBrandSuperAdmin(
  sql: DatabaseClient,
  sessionBrandId: string,
): Promise<BrandAccount | null> {
  if (!sessionBrandId) return null;
  const brand = await getBrandAccount(sql, sessionBrandId);
  if (!isBrandSuperAdminAccount(brand)) return null;
  return brand;
}

export interface CampaignOwnerInfo {
  id: string;
  email: string;
  companyName: string;
  contactName: string;
}

export interface ResolvedCampaignAccess {
  ownerBrandId: string;
  actingAsAdmin: boolean;
  ownerBrand: CampaignOwnerInfo | null;
}

/**
 * Loest fuer eine Kampagnen-Route die tatsaechliche Owner-Brand-ID auf.
 * - Normalfall (eigene Kampagne): Fast-Path mit nur einer Query, actingAsAdmin = false.
 * - Fremde Kampagne: NUR wenn die angemeldete Session ein verifizierter Super-Admin ist;
 *   sonst null (Route liefert weiterhin HTTP 404 -> volle IDOR-Isolation fuer alle Marken).
 */
export async function resolveCampaignOwnerBrandId(
  sql: DatabaseClient,
  sessionBrandId: string,
  rawPublicId: string,
): Promise<ResolvedCampaignAccess | null> {
  const publicId = cleanText(rawPublicId, 30);
  if (!sessionBrandId || !publicId) return null;

  const [own] = (await sql.query(
    `SELECT brand_id
     FROM brand_campaigns
     WHERE brand_id = $1 AND public_id = $2
     LIMIT 1`,
    [sessionBrandId, publicId],
  )) as unknown as Array<{ brand_id: string }>;

  if (own) {
    return {
      ownerBrandId: sessionBrandId,
      actingAsAdmin: false,
      ownerBrand: null,
    };
  }

  const adminBrand = await requireBrandSuperAdmin(sql, sessionBrandId);
  if (!adminBrand) return null;

  const [foreign] = (await sql.query(
    `SELECT c.brand_id, b.email, b.company_name, b.contact_name
     FROM brand_campaigns c
     JOIN brand_accounts b ON b.id = c.brand_id
     WHERE c.public_id = $1
     LIMIT 1`,
    [publicId],
  )) as unknown as Array<{
    brand_id: string;
    email: string;
    company_name: string | null;
    contact_name: string | null;
  }>;

  if (!foreign) return null;

  return {
    ownerBrandId: String(foreign.brand_id),
    actingAsAdmin: String(foreign.brand_id) !== sessionBrandId,
    ownerBrand: {
      id: String(foreign.brand_id),
      email: String(foreign.email || ''),
      companyName: String(foreign.company_name || ''),
      contactName: String(foreign.contact_name || ''),
    },
  };
}

export interface AdminTopupSummary {
  id: string;
  brandId: string;
  invoiceNumber: string;
  amountCents: number;
  totalChargedCents: number;
  method: string;
  status: string;
  providerRef: string;
  createdAt: string;
}

export interface AdminBrandOverviewItem {
  id: string;
  email: string;
  companyName: string;
  contactName: string;
  website: string;
  logoUrl: string;
  emailVerifiedAt: string | null;
  createdAt: string;
  availableCents: number;
  reservedCents: number;
  billingCompany: string;
  billingCountry: string;
  billingStreet: string;
  billingPostalCode: string;
  billingCity: string;
  billingVatId: string;
  campaignCount: number;
  activeCampaignCount: number;
  pendingTopups: AdminTopupSummary[];
  recentSucceededTopups: AdminTopupSummary[];
}

export interface AdminCampaignOverviewItem {
  id: string;
  publicId: string;
  title: string;
  brandId: string;
  brandDisplayName: string;
  brandCompanyName: string;
  brandEmail: string;
  brandWebsite: string;
  brandLogoUrl: string;
  affiliateTargetUrl: string;
  platforms: string[];
  deliverables: string;
  status: CampaignStatus;
  visibility: CampaignVisibility;
  compensationModel: CompensationModel;
  totalBudgetEur: number | null;
  tkpEurCents: number | null;
  budgetPerVideoEur: number | null;
  maxPayoutPerCreatorCents: number | null;
  countingEndsAt: string | null;
  deadline: string;
  createdAt: string;
  updatedAt: string;
  counts: {
    invited: number;
    applied: number;
    selected: number;
    submissions: number;
    approvedSubmissions: number;
  };
  metrics: {
    totalViews: number;
    totalSpendEurCents: number;
  };
  reservation: {
    status: string;
    budgetCapCents: number;
    reservedCents: number;
    releasedCreatorCents: number;
    releasedFeeCents: number;
  } | null;
}

export interface AdminRefundRequestItem {
  id: string;
  brandId: string;
  brandCompanyName: string;
  brandEmail: string;
  amountCents: number;
  vatRateType: string;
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
  sourceInvoiceNumber: string;
  sourceMethod: string;
  canStripeRefund: boolean;
  adminNote: string;
  processedByEmail: string;
  createdAt: string;
  processedAt: string | null;
}

export interface AdminCreatorBalanceItem {
  creatorId: string;
  publicId: string;
  displayName: string;
  email: string;
  availableCents: number;
  pendingCents: number;
  paidOutCents: number;
  stripeOnboardingStatus: string;
  taxValid: boolean;
  missingTaxFields: string[];
  taxCountry: string;
  smallBusiness: boolean;
  legalName: string;
  latestCreditNoteNumber: string;
}

export interface AdminBrandsOverviewPayload {
  summary: {
    brandCount: number;
    campaignCount: number;
    activeCampaignCount: number;
    draftCampaignCount: number;
    totalAvailableWalletCents: number;
    totalReservedWalletCents: number;
    pendingTopupCount: number;
    pendingTopupTotalCents: number;
    openRefundCount: number;
    openRefundGrossCents: number;
    creatorAvailableTotalCents: number;
    totalEarnedNetworkFeeCents: number;
    totalActiveFeeHeadroomCents: number;
    totalViews: number;
  };
  brands: AdminBrandOverviewItem[];
  campaigns: AdminCampaignOverviewItem[];
  refundRequests: AdminRefundRequestItem[];
  creatorBalances: AdminCreatorBalanceItem[];
}

export async function loadAllBrandsAdminOverview(
  sql: DatabaseClient,
): Promise<AdminBrandsOverviewPayload> {
  // 1. Alle Brand-Konten inkl. Wallet-Staenden (mit Fallback auf aelteres Schema ohne 024/034/037)
  let brandRows: Array<Record<string, unknown>> = [];
  const buildBrandRowsQuery = (includeLogo: boolean, includeBilling: boolean, includeWallets: boolean) => `SELECT
         b.id,
         b.email,
         b.company_name,
         b.contact_name,
         b.website,
         ${includeLogo ? "COALESCE(b.logo_url, '') AS logo_url," : ''}
         b.email_verified_at,
         b.created_at
         ${includeWallets ? ', COALESCE(w.available_cents, 0)::bigint AS available_cents, COALESCE(w.reserved_cents, 0)::bigint AS reserved_cents' : ''}
         ${includeBilling ? ", COALESCE(w.billing_company, '') AS billing_company, COALESCE(w.billing_country, 'DE') AS billing_country, COALESCE(w.billing_street, '') AS billing_street, COALESCE(w.billing_postal_code, '') AS billing_postal_code, COALESCE(w.billing_city, '') AS billing_city, COALESCE(w.billing_vat_id, '') AS billing_vat_id" : ''}
       FROM brand_accounts b
       ${includeWallets ? 'LEFT JOIN brand_wallets w ON w.brand_id = b.id' : ''}
       ORDER BY b.created_at DESC
       LIMIT 300`;
  try {
    brandRows = (await sql.query(buildBrandRowsQuery(true, true, true))) as unknown as Array<Record<string, unknown>>;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code !== '42703' && code !== '42P01') throw err;
    try {
      brandRows = (await sql.query(buildBrandRowsQuery(false, true, true))) as unknown as Array<Record<string, unknown>>;
    } catch (err1: unknown) {
      const code1 = (err1 as { code?: string })?.code;
      if (code1 !== '42703' && code1 !== '42P01') throw err1;
      try {
        brandRows = (await sql.query(buildBrandRowsQuery(false, false, true))) as unknown as Array<Record<string, unknown>>;
      } catch (err2: unknown) {
        if ((err2 as { code?: string })?.code !== '42P01') throw err2;
        brandRows = (await sql.query(buildBrandRowsQuery(false, false, false))) as unknown as Array<Record<string, unknown>>;
      }
    }
  }

  // 2. Offene und zuletzt bezahlte Aufladungen
  let topupRows: Array<Record<string, unknown>> = [];
  try {
    topupRows = (await sql.query(
      `SELECT id, brand_id, invoice_number, amount_cents, total_charged_cents, method, status, provider_ref, created_at
       FROM wallet_topups
       WHERE status IN ('pending', 'succeeded')
       ORDER BY created_at DESC
       LIMIT 500`,
    )) as unknown as Array<Record<string, unknown>>;
  } catch (err: unknown) {
    if ((err as { code?: string })?.code !== '42P01') throw err;
  }

  const pendingByBrand = new Map<string, AdminTopupSummary[]>();
  const succeededByBrand = new Map<string, AdminTopupSummary[]>();
  let pendingTopupCount = 0;
  let pendingTopupTotalCents = 0;

  for (const row of topupRows) {
    const item: AdminTopupSummary = {
      id: String(row.id),
      brandId: String(row.brand_id),
      invoiceNumber: String(row.invoice_number || ''),
      amountCents: Number(row.amount_cents || 0),
      totalChargedCents: Number(row.total_charged_cents || 0),
      method: String(row.method || ''),
      status: String(row.status || ''),
      providerRef: String(row.provider_ref || ''),
      createdAt: new Date(String(row.created_at)).toISOString(),
    };
    if (item.status === 'pending') {
      pendingTopupCount += 1;
      pendingTopupTotalCents += item.amountCents;
      const list = pendingByBrand.get(item.brandId) || [];
      list.push(item);
      pendingByBrand.set(item.brandId, list);
    } else if (item.status === 'succeeded') {
      const list = succeededByBrand.get(item.brandId) || [];
      if (list.length < 5) {
        list.push(item);
        succeededByBrand.set(item.brandId, list);
      }
    }
  }

  // 3. Alle Kampagnen aller Marken inkl. Metriken, Brand-Logo und Budget-Reservierung
  let campaignRows: Array<Record<string, unknown>> = [];
  const buildCampaignsQuery = (includeLogo: boolean, includeExtras: boolean) => `SELECT
         c.id,
         c.public_id,
         c.title,
         c.brand_id,
         c.brand_display_name,
         b.company_name AS brand_company_name,
         b.email AS brand_email,
         COALESCE(b.website, '') AS brand_website,
         ${includeLogo ? "COALESCE(NULLIF(c.brand_logo_url, ''), NULLIF(b.logo_url, ''), '') AS brand_logo_url," : ''}
         c.platforms,
         c.deliverables,
         c.status,
         c.visibility,
         c.compensation_model,
         c.total_budget_eur,
         c.tkp_eur_cents,
         c.budget_per_video_eur,
         ${includeExtras ? "c.max_payout_per_creator_cents, c.counting_ends_at, COALESCE(c.affiliate_target_url, '') AS affiliate_target_url," : ''}
         c.deadline,
         c.created_at,
         c.updated_at,
         COALESCE(app.invited_count, 0)::int AS invited_count,
         COALESCE(app.applied_count, 0)::int AS applied_count,
         COALESCE(app.selected_count, 0)::int AS selected_count,
         COALESCE(sub.submission_count, 0)::int AS submission_count,
         COALESCE(sub.approved_submission_count, 0)::int AS approved_submission_count,
         COALESCE(sub.total_views, 0)::bigint AS total_views,
         COALESCE(sub.total_spend_cents, 0)::bigint AS total_spend_cents
         ${includeExtras ? ', r.status AS reservation_status, r.budget_cap_cents AS reservation_budget_cap_cents, r.reserved_cents AS reservation_reserved_cents, r.released_creator_cents AS reservation_released_creator_cents, r.released_fee_cents AS reservation_released_fee_cents' : ''}
       FROM brand_campaigns c
       JOIN brand_accounts b ON b.id = c.brand_id
       LEFT JOIN (
         SELECT
           campaign_id,
           COUNT(*) FILTER (WHERE source = 'invited') AS invited_count,
           COUNT(*) FILTER (WHERE status IN ('applied', 'shortlisted', 'selected', 'delivered', 'approved')) AS applied_count,
           COUNT(*) FILTER (WHERE status IN ('selected', 'delivered', 'approved')) AS selected_count
         FROM brand_campaign_applications
         GROUP BY campaign_id
       ) app ON app.campaign_id = c.id
       LEFT JOIN (
         SELECT
           campaign_id,
           COUNT(*) AS submission_count,
           COUNT(*) FILTER (WHERE status = 'approved') AS approved_submission_count,
           COALESCE(SUM(views), 0) AS total_views,
           COALESCE(SUM(spend_eur_cents) FILTER (WHERE status <> 'rejected'), 0) AS total_spend_cents
         FROM brand_campaign_submissions
         GROUP BY campaign_id
       ) sub ON sub.campaign_id = c.id
       ${includeExtras ? 'LEFT JOIN campaign_reservations r ON r.campaign_id = c.id' : ''}
       ORDER BY c.updated_at DESC
       LIMIT 300`;
  try {
    campaignRows = (await sql.query(buildCampaignsQuery(true, true))) as unknown as Array<Record<string, unknown>>;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code !== '42703' && code !== '42P01') throw err;
    try {
      campaignRows = (await sql.query(buildCampaignsQuery(false, true))) as unknown as Array<Record<string, unknown>>;
    } catch (err1: unknown) {
      const code1 = (err1 as { code?: string })?.code;
      if (code1 !== '42703' && code1 !== '42P01') throw err1;
      campaignRows = (await sql.query(buildCampaignsQuery(false, false))) as unknown as Array<Record<string, unknown>>;
    }
  }

  const campaignCountsByBrand = new Map<string, { total: number; active: number }>();
  const campaigns: AdminCampaignOverviewItem[] = campaignRows.map((row) => {
    const brandId = String(row.brand_id);
    const status = String(row.status) as CampaignStatus;
    const prev = campaignCountsByBrand.get(brandId) || { total: 0, active: 0 };
    prev.total += 1;
    if (status === 'active') prev.active += 1;
    campaignCountsByBrand.set(brandId, prev);

    return {
      id: String(row.id),
      publicId: String(row.public_id),
      title: String(row.title),
      brandId,
      brandDisplayName: String(row.brand_display_name || ''),
      brandCompanyName: String(row.brand_company_name || ''),
      brandEmail: String(row.brand_email || ''),
      brandWebsite: String(row.brand_website || ''),
      brandLogoUrl: String(row.brand_logo_url || ''),
      affiliateTargetUrl: String(row.affiliate_target_url || ''),
      platforms: Array.isArray(row.platforms) ? row.platforms.map(String) : [],
      deliverables: String(row.deliverables || ''),
      status,
      visibility: String(row.visibility) as CampaignVisibility,
      compensationModel: String(row.compensation_model) as CompensationModel,
      totalBudgetEur: row.total_budget_eur == null ? null : Number(row.total_budget_eur),
      tkpEurCents: row.tkp_eur_cents == null ? null : Number(row.tkp_eur_cents),
      budgetPerVideoEur: row.budget_per_video_eur == null ? null : Number(row.budget_per_video_eur),
      maxPayoutPerCreatorCents:
        row.max_payout_per_creator_cents == null ? null : Number(row.max_payout_per_creator_cents),
      countingEndsAt: row.counting_ends_at ? new Date(String(row.counting_ends_at)).toISOString() : null,
      deadline: String(row.deadline || ''),
      createdAt: new Date(String(row.created_at)).toISOString(),
      updatedAt: new Date(String(row.updated_at)).toISOString(),
      counts: {
        invited: Number(row.invited_count || 0),
        applied: Number(row.applied_count || 0),
        selected: Number(row.selected_count || 0),
        submissions: Number(row.submission_count || 0),
        approvedSubmissions: Number(row.approved_submission_count || 0),
      },
      metrics: {
        totalViews: Number(row.total_views || 0),
        totalSpendEurCents: Number(row.total_spend_cents || 0),
      },
      reservation: row.reservation_status
        ? {
            status: String(row.reservation_status),
            budgetCapCents: Number(row.reservation_budget_cap_cents || 0),
            reservedCents: Number(row.reservation_reserved_cents || 0),
            releasedCreatorCents: Number(row.reservation_released_creator_cents || 0),
            releasedFeeCents: Number(row.reservation_released_fee_cents || 0),
          }
        : null,
    };
  });

  const brands: AdminBrandOverviewItem[] = brandRows.map((row) => {
    const id = String(row.id);
    const counts = campaignCountsByBrand.get(id) || { total: 0, active: 0 };
    return {
      id,
      email: String(row.email || ''),
      companyName: String(row.company_name || ''),
      contactName: String(row.contact_name || ''),
      website: String(row.website || ''),
      logoUrl: String(row.logo_url || ''),
      emailVerifiedAt: row.email_verified_at ? new Date(String(row.email_verified_at)).toISOString() : null,
      createdAt: new Date(String(row.created_at)).toISOString(),
      availableCents: Number(row.available_cents || 0),
      reservedCents: Number(row.reserved_cents || 0),
      billingCompany: String(row.billing_company || ''),
      billingCountry: String(row.billing_country || 'DE'),
      billingStreet: String(row.billing_street || ''),
      billingPostalCode: String(row.billing_postal_code || ''),
      billingCity: String(row.billing_city || ''),
      billingVatId: String(row.billing_vat_id || ''),
      campaignCount: counts.total,
      activeCampaignCount: counts.active,
      pendingTopups: pendingByBrand.get(id) || [],
      recentSucceededTopups: succeededByBrand.get(id) || [],
    };
  });

  // 4. Erstattungsanfragen (Marken-Wallets, Mig 038)
  let refundRequests: AdminRefundRequestItem[] = [];
  try {
    const refundRows = (await sql.query(
      `SELECT r.id, r.brand_id, r.amount_cents, r.vat_rate_type, r.vat_cents, r.gross_refund_cents,
              r.refund_method, r.iban, r.account_holder, r.reason, r.status, r.provider_refund_ref,
              r.storno_invoice_number, r.source_topup_id, r.admin_note, r.processed_by_email,
              r.created_at, r.processed_at,
              COALESCE(b.company_name, b.contact_name, '') AS brand_company_name,
              COALESCE(b.email, '') AS brand_email,
              COALESCE(t.invoice_number, '') AS source_invoice_number,
              COALESCE(t.method, '') AS source_method,
              COALESCE(t.provider_ref, '') AS source_provider_ref
       FROM brand_refund_requests r
       JOIN brand_accounts b ON b.id = r.brand_id
       LEFT JOIN wallet_topups t ON t.id = r.source_topup_id
       ORDER BY (CASE WHEN r.status = 'requested' THEN 0 ELSE 1 END), r.created_at DESC
       LIMIT 60`,
    )) as unknown as Array<Record<string, unknown>>;

    refundRequests = refundRows.map((row) => {
      const sourceRef = String(row.source_provider_ref || '').trim();
      return {
        id: String(row.id),
        brandId: String(row.brand_id),
        brandCompanyName: String(row.brand_company_name || ''),
        brandEmail: String(row.brand_email || ''),
        amountCents: Number(row.amount_cents || 0),
        vatRateType: String(row.vat_rate_type || 'de_19'),
        vatCents: Number(row.vat_cents || 0),
        grossRefundCents: Number(row.gross_refund_cents || 0),
        refundMethod: String(row.refund_method || 'stripe_or_sepa'),
        iban: String(row.iban || ''),
        accountHolder: String(row.account_holder || ''),
        reason: String(row.reason || ''),
        status: String(row.status) as 'requested' | 'refunded' | 'rejected',
        providerRefundRef: String(row.provider_refund_ref || ''),
        stornoInvoiceNumber: String(row.storno_invoice_number || ''),
        sourceTopupId: row.source_topup_id ? String(row.source_topup_id) : null,
        sourceInvoiceNumber: String(row.source_invoice_number || ''),
        sourceMethod: String(row.source_method || ''),
        canStripeRefund: /^(cs_|pi_|ch_)/.test(sourceRef),
        adminNote: String(row.admin_note || ''),
        processedByEmail: String(row.processed_by_email || ''),
        createdAt: new Date(String(row.created_at)).toISOString(),
        processedAt: row.processed_at ? new Date(String(row.processed_at)).toISOString() : null,
      };
    });
  } catch (err: unknown) {
    if ((err as { code?: string })?.code !== '42P01') throw err;
  }

  // 5. Creator-Guthaben & DAC7-/UStG-Auszahlungsbereitschaft (fuer manuellen SEPA-Fallback)
  let creatorBalances: AdminCreatorBalanceItem[] = [];
  const buildCreatorBalancesQuery = (includeEuSme: boolean) => `SELECT
         cb.creator_id,
         cb.available_cents,
         cb.pending_cents,
         cb.paid_out_cents,
         cb.stripe_onboarding_status,
         COALESCE(cp.public_id, '') AS public_id,
         COALESCE(cp.display_name, '') AS display_name,
         COALESCE(cpc.email, '') AS email,
         tp.creator_id AS tax_profile_id,
         tp.legal_name,
         tp.country,
         tp.small_business,
         ${includeEuSme ? 'tp.eu_sme_exemption, tp.eu_sme_id,' : ''}
         tp.tax_number,
         tp.vat_id,
         tp.tax_id,
         to_char(tp.date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
         tp.street,
         tp.postal_code,
         tp.city,
         tp.self_billing_agreed_at,
         COALESCE(cn.latest_number, '') AS latest_credit_note_number
       FROM creator_balances cb
       JOIN creator_profiles cp ON cp.id = cb.creator_id
       LEFT JOIN creator_private_contacts cpc ON cpc.creator_id = cb.creator_id
       LEFT JOIN creator_tax_profiles tp ON tp.creator_id = cb.creator_id
       LEFT JOIN (
         SELECT DISTINCT ON (creator_id) creator_id, number AS latest_number
         FROM credit_notes
         ORDER BY creator_id, issued_at DESC
       ) cn ON cn.creator_id = cb.creator_id
       WHERE cb.available_cents > 0 OR cb.pending_cents > 0 OR cb.paid_out_cents > 0
       ORDER BY cb.available_cents DESC, cb.pending_cents DESC, cb.paid_out_cents DESC
       LIMIT 100`;

  try {
    let balanceRows: Array<Record<string, unknown>> = [];
    try {
      balanceRows = (await sql.query(buildCreatorBalancesQuery(true))) as unknown as Array<Record<string, unknown>>;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === '42703') {
        balanceRows = (await sql.query(buildCreatorBalancesQuery(false))) as unknown as Array<Record<string, unknown>>;
      } else {
        throw err;
      }
    }

    creatorBalances = balanceRows.map((row) => {
      const hasTaxRow = Boolean(row.tax_profile_id);
      const country = (String(row.country || 'DE') as TaxCountry);
      const taxProfile: CreatorTaxProfile | null = hasTaxRow
        ? {
            creatorId: String(row.creator_id),
            legalName: String(row.legal_name || ''),
            country,
            smallBusiness: Boolean(row.small_business),
            euSmeExemption: country === 'AT' && Boolean(row.eu_sme_exemption),
            euSmeId: country === 'AT' ? String(row.eu_sme_id || '') : '',
            taxNumber: String(row.tax_number || ''),
            vatId: String(row.vat_id || ''),
            taxId: String(row.tax_id || ''),
            dateOfBirth: row.date_of_birth ? String(row.date_of_birth) : null,
            street: String(row.street || ''),
            postalCode: String(row.postal_code || ''),
            city: String(row.city || ''),
            selfBillingAgreedAt: row.self_billing_agreed_at
              ? new Date(String(row.self_billing_agreed_at)).toISOString()
              : null,
          }
        : null;
      const taxCheck = validateCreatorTaxProfileForPayout(taxProfile);
      return {
        creatorId: String(row.creator_id),
        publicId: String(row.public_id || ''),
        displayName: String(row.display_name || ''),
        email: String(row.email || ''),
        availableCents: Number(row.available_cents || 0),
        pendingCents: Number(row.pending_cents || 0),
        paidOutCents: Number(row.paid_out_cents || 0),
        stripeOnboardingStatus: String(row.stripe_onboarding_status || 'not_started'),
        taxValid: taxCheck.valid,
        missingTaxFields: taxCheck.missingFields,
        taxCountry: hasTaxRow ? country : '',
        smallBusiness: Boolean(row.small_business),
        legalName: String(row.legal_name || ''),
        latestCreditNoteNumber: String(row.latest_credit_note_number || ''),
      };
    });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code !== '42P01' && code !== '42703') throw err;
  }

  // 6. Verdiente Netzwerk-Fee (149 EUR Flat-Fee + 15 % ueber 1.000 EUR, inkl. Wallet-Fallback, ohne Doppelzaehlung)
  let totalEarnedNetworkFeeCents = campaigns.reduce(
    (sum, c) => sum + (c.reservation ? Math.max(0, c.reservation.releasedFeeCents) : 0),
    0,
  );
  let totalActiveFeeHeadroomCents = 0;
  try {
    let resStats: Record<string, unknown> | undefined;
    try {
      [resStats] = (await sql.query(
        `SELECT
           COALESCE(
             SUM(
               GREATEST(
                 cr.released_fee_cents,
                 cr.flat_fee_cents
                 + COALESCE((SELECT SUM(ss.platform_fee_cents) FROM submission_settlements ss WHERE ss.campaign_id = cr.campaign_id AND ss.status = 'counted'), 0)
                 + COALESCE((SELECT SUM(ac.platform_fee_cents) FROM affiliate_conversions ac WHERE ac.campaign_id = cr.campaign_id AND ac.status = 'approved'), 0)
               )
             ),
             0
           )::bigint AS res_earned_fee_cents,
           COALESCE(
             SUM(
               CASE
                 WHEN cr.status = 'active'
                 THEN GREATEST(0, (cr.budget_cap_cents - cr.creator_pool_cap_cents) - cr.released_fee_cents)
                 ELSE 0
               END
             ),
             0
           )::bigint AS active_fee_headroom_cents
         FROM campaign_reservations cr`,
      )) as unknown as Array<Record<string, unknown>>;
    } catch (innerErr: unknown) {
      const innerCode = (innerErr as { code?: string })?.code;
      if (innerCode !== '42703' && innerCode !== '42P01') throw innerErr;
      [resStats] = (await sql.query(
        `SELECT
           COALESCE(SUM(released_fee_cents), 0)::bigint AS res_earned_fee_cents,
           COALESCE(
             SUM(
               CASE
                 WHEN status = 'active'
                 THEN GREATEST(0, (budget_cap_cents - creator_pool_cap_cents) - released_fee_cents)
                 ELSE 0
               END
             ),
             0
           )::bigint AS active_fee_headroom_cents
         FROM campaign_reservations`,
      )) as unknown as Array<Record<string, unknown>>;
    }
    if (resStats) {
      totalEarnedNetworkFeeCents = Math.max(0, Number(resStats.res_earned_fee_cents || 0));
      totalActiveFeeHeadroomCents = Math.max(0, Number(resStats.active_fee_headroom_cents || 0));
    }
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code !== '42P01' && code !== '42703') throw err;
  }

  // Zusaetzliche Fees aus Alt-Abrechnungen ohne campaign_reservations-Zeile (Zero-Double-Count)
  try {
    const [extraSubFee] = (await sql.query(
      `SELECT COALESCE(SUM(ss.platform_fee_cents), 0)::bigint AS extra_fee_cents
       FROM submission_settlements ss
       LEFT JOIN campaign_reservations cr ON cr.campaign_id = ss.campaign_id
       WHERE ss.status = 'counted' AND cr.campaign_id IS NULL`,
    )) as unknown as Array<Record<string, unknown>>;
    totalEarnedNetworkFeeCents += Math.max(0, Number(extraSubFee?.extra_fee_cents || 0));
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code !== '42P01' && code !== '42703') throw err;
  }
  try {
    const [extraAffFee] = (await sql.query(
      `SELECT COALESCE(SUM(ac.platform_fee_cents), 0)::bigint AS extra_fee_cents
       FROM affiliate_conversions ac
       LEFT JOIN campaign_reservations cr ON cr.campaign_id = ac.campaign_id
       WHERE ac.status = 'approved' AND cr.campaign_id IS NULL`,
    )) as unknown as Array<Record<string, unknown>>;
    totalEarnedNetworkFeeCents += Math.max(0, Number(extraAffFee?.extra_fee_cents || 0));
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code !== '42P01' && code !== '42703') throw err;
  }

  const totalAvailableWalletCents = brands.reduce((sum, b) => sum + b.availableCents, 0);
  const totalReservedWalletCents = brands.reduce((sum, b) => sum + b.reservedCents, 0);
  const activeCampaignCount = campaigns.filter((c) => c.status === 'active').length;
  const draftCampaignCount = campaigns.filter((c) => c.status === 'draft').length;
  const totalViews = campaigns.reduce((sum, c) => sum + c.metrics.totalViews, 0);
  const openRefunds = refundRequests.filter((r) => r.status === 'requested');
  const openRefundCount = openRefunds.length;
  const openRefundGrossCents = openRefunds.reduce((sum, r) => sum + r.grossRefundCents, 0);
  const creatorAvailableTotalCents = creatorBalances.reduce((sum, c) => sum + c.availableCents, 0);

  return {
    summary: {
      brandCount: brands.length,
      campaignCount: campaigns.length,
      activeCampaignCount,
      draftCampaignCount,
      totalAvailableWalletCents,
      totalReservedWalletCents,
      pendingTopupCount,
      pendingTopupTotalCents,
      openRefundCount,
      openRefundGrossCents,
      creatorAvailableTotalCents,
      totalEarnedNetworkFeeCents,
      totalActiveFeeHeadroomCents,
      totalViews,
    },
    brands,
    campaigns,
    refundRequests,
    creatorBalances,
  };
}
