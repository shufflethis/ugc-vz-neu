import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { BRAND_SESSION_COOKIE, isTrustedSameOrigin, verifyBrandSession } from '@/app/lib/brand-session';
import {
  cleanMultiline,
  cleanText,
  createBrandCampaign,
  getBrandAccount,
  listBrandCampaigns,
  parseCountingEndsAt,
  parseMaxPayoutPerCreatorCents,
  sanitizeCampaignPlatforms,
  toPositiveIntOrNull,
  validateCampaignBusinessRules,
  type CampaignStatus,
  type CampaignVisibility,
  type CompensationModel,
} from '@/app/lib/brand-workspace';
import { dispatchPendingCampaignInvitations } from '@/app/lib/campaign-invitations';
import {
  CAMPAIGN_FLAT_FEE_EUR,
  campaignRequiresBudgetReservation,
  STANDARD_BRAND_FEE_BPS,
} from '@/app/lib/platform-pricing';
import { detectHighRiskKeywords, isHighRiskCategory } from '@/app/lib/high-risk-compliance';
import { reserveCampaignBudget, type CampaignReservationSnapshot } from '@/app/lib/payments-ledger';
import {
  linkCampaignToFunnel,
  normalizeFunnelId,
  normalizeSearchLogId,
  recordBudgetReservedFunnelStage,
} from '@/app/lib/funnel-tracking';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function GET(request: NextRequest) {
  const brandId = verifyBrandSession(request.cookies.get(BRAND_SESSION_COOKIE)?.value);
  if (!brandId) return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  if (!isDatabaseConfigured()) return NextResponse.json({ success: false, error: 'Datenbank nicht verfügbar.' }, { status: 503 });

  const sql = getDatabase();
  const brand = await getBrandAccount(sql, brandId);
  if (!brand) return NextResponse.json({ success: false, error: 'Konto nicht gefunden.' }, { status: 401 });

  const campaigns = await listBrandCampaigns(sql, brand.id);
  return NextResponse.json({ success: true, brand, campaigns }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(request: NextRequest) {
  if (!isTrustedSameOrigin(request)) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  const brandId = verifyBrandSession(request.cookies.get(BRAND_SESSION_COOKIE)?.value);
  if (!brandId) return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  if (!isDatabaseConfigured()) return NextResponse.json({ success: false, error: 'Datenbank nicht verfügbar.' }, { status: 503 });

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Ungültige Anfrage.' }, { status: 400 });
  }

  const title = cleanText(body.title, 140);
  if (!title) return NextResponse.json({ success: false, error: 'Bitte gib einen Kampagnentitel an.' }, { status: 400 });

  const sql = getDatabase();
  const brand = await getBrandAccount(sql, brandId);
  if (!brand) return NextResponse.json({ success: false, error: 'Konto nicht gefunden.' }, { status: 401 });

  const brandDisplayName = cleanText(body.brandDisplayName, 120) || brand.companyName || brand.contactName || 'Brand';
  const description = cleanMultiline(body.description, 3000);
  const niche = cleanText(body.niche, 80);
  const retainerPerks = cleanText(body.retainerPerks, 300);
  const compensationModel = (['fixed', 'tkp', 'hybrid', 'affiliate', 'retainer', 'barter'].includes(String(body.compensationModel))
    ? body.compensationModel
    : 'fixed') as CompensationModel;
  const affiliateEnabled = compensationModel === 'affiliate' || Boolean(body.affiliateEnabled);
  const affiliateType = body.affiliateType === 'fixed_per_sale' ? 'fixed_per_sale' : 'percent';
  const platforms = sanitizeCampaignPlatforms(body.platforms);
  const detectedHighRisk = detectHighRiskKeywords(title, brandDisplayName, niche, description, retainerPerks);
  const requiresHighRiskBilling =
    brand.billingTier === 'high_risk_custom'
    || isHighRiskCategory(brand.industryCategory)
    || detectedHighRisk.flagged;
  const rawBudgetEur = toPositiveIntOrNull(body.totalBudgetEur, 1_000_000);
  const totalBudgetEur =
    rawBudgetEur ?? (['affiliate', 'barter'].includes(compensationModel) ? CAMPAIGN_FLAT_FEE_EUR : null);
  const rulesCheck = validateCampaignBusinessRules({
    compensationModel,
    totalBudgetEur,
    platforms,
    affiliateEnabled,
    requiresHighRiskBilling,
  });
  if (!rulesCheck.ok) {
    return NextResponse.json({ success: false, error: rulesCheck.error }, { status: 400 });
  }

  try {
    const saveAsDraft = Boolean(body.saveAsDraft);
    const requiresBudgetReservation = campaignRequiresBudgetReservation({
      compensationModel,
      affiliateEnabled,
      requiresHighRiskBilling,
    });
    const initialStatus: CampaignStatus =
      saveAsDraft || requiresBudgetReservation || !brand.emailVerifiedAt ? 'draft' : 'active';

    const created = await createBrandCampaign(sql, brand, {
      title,
      brandDisplayName,
      description,
      niche,
      platforms,
      deliverables: cleanText(body.deliverables, 240),
      compensationModel,
      budgetPerVideoEur: toPositiveIntOrNull(body.budgetPerVideoEur, 50_000),
      totalBudgetEur,
      tkpEurCents: toPositiveIntOrNull(body.tkpEurCents, 50_000),
      maxPayoutPerCreatorCents: parseMaxPayoutPerCreatorCents({
        maxPayoutPerCreatorCents: body.maxPayoutPerCreatorCents,
        maxPayoutPerCreatorEur: body.maxPayoutPerCreatorEur,
      }),
      countingEndsAt: parseCountingEndsAt(body.countingEndsAt),
      affiliateEnabled,
      affiliateType,
      affiliateRateBps: toPositiveIntOrNull(body.affiliateRateBps, 8000),
      affiliateFixedCents: toPositiveIntOrNull(body.affiliateFixedCents, 500_000),
      affiliateTargetUrl: cleanText(body.affiliateTargetUrl, 400),
      retainerMonthlyEur: toPositiveIntOrNull(body.retainerMonthlyEur, 100_000),
      retainerVideosPerMonth: toPositiveIntOrNull(body.retainerVideosPerMonth, 200),
      retainerMinMonths: toPositiveIntOrNull(body.retainerMinMonths, 36),
      retainerPerks,
      requiresProductChoice: Boolean(body.requiresProductChoice),
      productChoicePrompt: cleanText(body.productChoicePrompt, 240),
      discountCode: cleanText(body.discountCode, 160),
      briefingChecklist: Array.isArray(body.briefingChecklist) ? body.briefingChecklist.map(String) : [],
      requiredMention: cleanText(body.requiredMention, 120),
      requiredHashtags: cleanText(body.requiredHashtags, 240),
      usageRights: cleanText(body.usageRights, 160),
      deadline: cleanText(body.deadline, 120),
      visibility: (body.visibility === 'invite_only' ? 'invite_only' : 'open') as CampaignVisibility,
      initialStatus,
      creatorPublicIds: Array.isArray(body.creatorPublicIds) ? body.creatorPublicIds.map(String) : [],
    });

    let effectiveStatus: CampaignStatus = created.status;
    let reservation: CampaignReservationSnapshot | null = null;
    let reservationError: string | null = null;

    const funnel = await linkCampaignToFunnel(sql, {
      campaignId: created.id,
      campaignPublicId: created.publicId,
      brandId: brand.id,
      searchLogId: normalizeSearchLogId(body.searchLogId),
      funnelId: normalizeFunnelId(body.funnelId),
      compensationModel,
      totalBudgetEur,
      invitedCount: created.invitedCount,
      sourceSurface: 'brand_workspace',
    });

    if (!saveAsDraft && brand.emailVerifiedAt && requiresBudgetReservation && totalBudgetEur) {
      let feeBps = STANDARD_BRAND_FEE_BPS;
      try {
        const [feeRow] = (await sql.query(
          `SELECT platform_fee_bps FROM brand_campaigns WHERE id = $1 LIMIT 1`,
          [created.id],
        )) as unknown as Array<{ platform_fee_bps?: number | null }>;
        if (feeRow?.platform_fee_bps != null) feeBps = Number(feeRow.platform_fee_bps);
      } catch {
        // Fallback auf Standard-Gebuehr
      }

      try {
        reservation = await reserveCampaignBudget(sql, {
          brandId: brand.id,
          campaignId: created.id,
          budgetCapCents: totalBudgetEur * 100,
          platformFeeBps: feeBps,
        });
        await sql.query(
          `UPDATE brand_campaigns SET status = 'active', updated_at = now() WHERE id = $1`,
          [created.id],
        );
        effectiveStatus = 'active';
        await recordBudgetReservedFunnelStage(sql, {
          brandId: brand.id,
          campaignId: created.id,
          campaignPublicId: created.publicId,
          budgetCapCents: totalBudgetEur * 100,
          platformFeeBps: feeBps,
        });
      } catch (resErr) {
        reservationError = resErr instanceof Error ? resErr.message : 'Budget-Reservierung ausstehend.';
      }
    }

    if (effectiveStatus === 'active' && created.invitedCount > 0) {
      await dispatchPendingCampaignInvitations(sql, created.id);
    }

    return NextResponse.json(
      {
        success: true,
        campaign: { ...created, status: effectiveStatus },
        funnelId: funnel.funnelId,
        budgetReserved: Boolean(reservation),
        reservationRequired: requiresBudgetReservation && !reservation,
        reservation,
        reservationError,
      },
      { status: 201 },
    );
  } catch (err) {
    console.error('createBrandCampaign failed:', err instanceof Error ? err.message : 'unknown error');
    return NextResponse.json(
      { success: false, error: 'Kampagne konnte nicht gespeichert werden. Bitte prüfe deine Eingaben oder versuche es kurz darauf erneut.' },
      { status: 500 },
    );
  }
}
