import type { getDatabase } from '@/app/lib/database';
import {
  cleanText,
  getBrandAccount,
  type BrandAccount,
  type CampaignStatus,
  type CampaignVisibility,
  type CompensationModel,
} from '@/app/lib/brand-workspace';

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
    totalViews: number;
  };
  brands: AdminBrandOverviewItem[];
  campaigns: AdminCampaignOverviewItem[];
}

export async function loadAllBrandsAdminOverview(
  sql: DatabaseClient,
): Promise<AdminBrandsOverviewPayload> {
  // 1. Alle Brand-Konten inkl. Wallet-Staenden (mit Fallback auf aelteres Schema ohne 024/034)
  let brandRows: Array<Record<string, unknown>> = [];
  try {
    brandRows = (await sql.query(
      `SELECT
         b.id,
         b.email,
         b.company_name,
         b.contact_name,
         b.website,
         b.email_verified_at,
         b.created_at,
         COALESCE(w.available_cents, 0)::bigint AS available_cents,
         COALESCE(w.reserved_cents, 0)::bigint AS reserved_cents,
         COALESCE(w.billing_company, '') AS billing_company,
         COALESCE(w.billing_country, 'DE') AS billing_country,
         COALESCE(w.billing_street, '') AS billing_street,
         COALESCE(w.billing_postal_code, '') AS billing_postal_code,
         COALESCE(w.billing_city, '') AS billing_city,
         COALESCE(w.billing_vat_id, '') AS billing_vat_id
       FROM brand_accounts b
       LEFT JOIN brand_wallets w ON w.brand_id = b.id
       ORDER BY b.created_at DESC
       LIMIT 300`,
    )) as unknown as Array<Record<string, unknown>>;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code !== '42703' && code !== '42P01') throw err;
    try {
      brandRows = (await sql.query(
        `SELECT
           b.id,
           b.email,
           b.company_name,
           b.contact_name,
           b.website,
           b.email_verified_at,
           b.created_at,
           COALESCE(w.available_cents, 0)::bigint AS available_cents,
           COALESCE(w.reserved_cents, 0)::bigint AS reserved_cents
         FROM brand_accounts b
         LEFT JOIN brand_wallets w ON w.brand_id = b.id
         ORDER BY b.created_at DESC
         LIMIT 300`,
      )) as unknown as Array<Record<string, unknown>>;
    } catch (err2: unknown) {
      if ((err2 as { code?: string })?.code !== '42P01') throw err2;
      brandRows = (await sql.query(
        `SELECT
           b.id,
           b.email,
           b.company_name,
           b.contact_name,
           b.website,
           b.email_verified_at,
           b.created_at
         FROM brand_accounts b
         ORDER BY b.created_at DESC
         LIMIT 300`,
      )) as unknown as Array<Record<string, unknown>>;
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

  // 3. Alle Kampagnen aller Marken inkl. Metriken und Budget-Reservierung
  let campaignRows: Array<Record<string, unknown>> = [];
  try {
    campaignRows = (await sql.query(
      `SELECT
         c.id,
         c.public_id,
         c.title,
         c.brand_id,
         c.brand_display_name,
         b.company_name AS brand_company_name,
         b.email AS brand_email,
         c.status,
         c.visibility,
         c.compensation_model,
         c.total_budget_eur,
         c.tkp_eur_cents,
         c.budget_per_video_eur,
         c.max_payout_per_creator_cents,
         c.counting_ends_at,
         c.deadline,
         c.created_at,
         c.updated_at,
         COALESCE(app.invited_count, 0)::int AS invited_count,
         COALESCE(app.applied_count, 0)::int AS applied_count,
         COALESCE(app.selected_count, 0)::int AS selected_count,
         COALESCE(sub.submission_count, 0)::int AS submission_count,
         COALESCE(sub.approved_submission_count, 0)::int AS approved_submission_count,
         COALESCE(sub.total_views, 0)::bigint AS total_views,
         COALESCE(sub.total_spend_cents, 0)::bigint AS total_spend_cents,
         r.status AS reservation_status,
         r.budget_cap_cents AS reservation_budget_cap_cents,
         r.reserved_cents AS reservation_reserved_cents,
         r.released_creator_cents AS reservation_released_creator_cents,
         r.released_fee_cents AS reservation_released_fee_cents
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
       LEFT JOIN campaign_reservations r ON r.campaign_id = c.id
       ORDER BY c.updated_at DESC
       LIMIT 300`,
    )) as unknown as Array<Record<string, unknown>>;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code !== '42703' && code !== '42P01') throw err;
    campaignRows = (await sql.query(
      `SELECT
         c.id,
         c.public_id,
         c.title,
         c.brand_id,
         c.brand_display_name,
         b.company_name AS brand_company_name,
         b.email AS brand_email,
         c.status,
         c.visibility,
         c.compensation_model,
         c.total_budget_eur,
         c.tkp_eur_cents,
         c.budget_per_video_eur,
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
       ORDER BY c.updated_at DESC
       LIMIT 300`,
    )) as unknown as Array<Record<string, unknown>>;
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

  const totalAvailableWalletCents = brands.reduce((sum, b) => sum + b.availableCents, 0);
  const totalReservedWalletCents = brands.reduce((sum, b) => sum + b.reservedCents, 0);
  const activeCampaignCount = campaigns.filter((c) => c.status === 'active').length;
  const draftCampaignCount = campaigns.filter((c) => c.status === 'draft').length;
  const totalViews = campaigns.reduce((sum, c) => sum + c.metrics.totalViews, 0);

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
      totalViews,
    },
    brands,
    campaigns,
  };
}
