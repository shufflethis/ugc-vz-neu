// Gemeinsamer Preis- und Budgetrechner fuer MCP (estimate_campaign_cost) und
// REST v1 (POST /api/v1/estimate). Rechnet ausschliesslich ueber die
// kanonischen Preisfunktionen des Repos -- keine duplizierte Gebuehrenlogik.
import { isDatabaseConfigured } from '@/app/lib/database';
import {
  CAMPAIGN_FLAT_FEE_CENTS,
  CAMPAIGN_FLAT_FEE_EUR,
  CREATOR_FEE_RATE,
  STANDARD_BRAND_FEE_RATE,
  calculateCampaignBudgetBreakdown,
  calculateCampaignFeeAndPoolCents,
  calculateFixedVideoBudgetBreakdown,
  calculateMinimumBudgetForCreatorPayoutCents,
  getActivePromo,
  isFreeDirectFixedCampaign,
} from '@/app/lib/platform-pricing';
import {
  EXPERIENCE_OPTIONS,
  USAGE_RIGHTS_OPTIONS,
  VIDEO_FORMATS,
  calculateUgcBudget,
  type ExperienceLevelId,
  type NichePriceBenchmark,
  type UsageRightsId,
  type VideoFormatId,
} from '@/app/lib/ugc-calculator';
import { MANAGED_PRICE, VIDEO_PRICE_EUR, productionEstimate } from '@/app/lib/production-offer';
import {
  calculateBrandTopupBreakdown,
  isEuNonDeCountry,
  normalizeBrandBillingCountry,
  type PayInMethod,
} from '@/app/lib/payments-ledger';
import { NICHES } from '@/app/lib/niches';
import { loadNicheRows, matchesNiche, nicheStats } from '@/app/lib/niche-data';

export type EstimateMode =
  | 'fixed_video'
  | 'pay_per_view'
  | 'hybrid'
  | 'retainer'
  | 'affiliate'
  | 'barter'
  | 'managed_production'
  | 'compare_all';

export type EstimatePaymentMethod = 'sepa' | 'bank_transfer' | 'card';

export interface EstimateCampaignCostInput {
  mode?: EstimateMode;
  videoCount?: number;
  format?: VideoFormatId;
  usageRights?: UsageRightsId;
  experience?: ExperienceLevelId;
  extraHooks?: number;
  includeRawFiles?: boolean;
  includeWhitelisting?: boolean;
  niche?: string;
  budgetEur?: number;
  pricePerVideoEur?: number;
  tkpEur?: number;
  targetViews?: number;
  affiliateEnabled?: boolean;
  billingCountry?: string;
  hasEuVatId?: boolean;
  paymentMethod?: EstimatePaymentMethod;
  now?: Date;
}

const BASE_URL = 'https://ugc-vz.de';

const centsToEur = (cents: number) => Math.round(cents) / 100;

function mapPaymentMethod(method: EstimatePaymentMethod): PayInMethod {
  if (method === 'card') return 'card';
  if (method === 'bank_transfer') return 'bank_transfer';
  return 'sepa_debit';
}

function syntheticEuVatIdForCountry(country: string): string {
  const c = normalizeBrandBillingCountry(country);
  if (c === 'AT') return 'ATU12345678';
  if (c === 'GR' || c === 'EL') return 'EL123456789';
  if (c === 'EU') return 'NL123456789';
  return `${c}123456789`;
}

function resolveNiche(rawNiche?: string) {
  const q = String(rawNiche || '').trim().toLowerCase();
  if (!q) return null;
  return (
    NICHES.find(
      (n) =>
        n.slug.toLowerCase() === q
        || n.chip.toLowerCase() === q
        || n.title.toLowerCase() === q
        || n.chip.toLowerCase().includes(q)
        || n.slug.toLowerCase().includes(q),
    ) || null
  );
}

async function loadNicheBenchmarkSafe(niche: (typeof NICHES)[number] | null): Promise<NichePriceBenchmark | null> {
  if (!niche || !isDatabaseConfigured()) return null;
  try {
    const rows = await loadNicheRows();
    if (!rows.length) return null;
    const matched = rows.filter((row) => matchesNiche(row, niche.match));
    const stats = nicheStats(matched);
    if (!stats.price) return null;
    return {
      slug: niche.slug,
      label: niche.chip,
      count: stats.count,
      p25: stats.price.p25,
      median: stats.price.median,
      p75: stats.price.p75,
      n: stats.price.n,
    };
  } catch {
    return null;
  }
}

export async function estimateCampaignCost(input: EstimateCampaignCostInput = {}) {
  const now = input.now ?? new Date();
  const mode: EstimateMode = input.mode ?? 'compare_all';
  const videoCount = Math.max(1, Math.min(50, Math.round(input.videoCount ?? 1)));
  const formatId: VideoFormatId = VIDEO_FORMATS.some((f) => f.id === input.format)
    ? (input.format as VideoFormatId)
    : 'social_clip';
  const usageRights: UsageRightsId = USAGE_RIGHTS_OPTIONS.some((u) => u.id === input.usageRights)
    ? (input.usageRights as UsageRightsId)
    : 'organic';
  const experience: ExperienceLevelId = EXPERIENCE_OPTIONS.some((e) => e.id === input.experience)
    ? (input.experience as ExperienceLevelId)
    : 'experienced';
  const extraHooks = Math.max(0, Math.min(5, Math.round(input.extraHooks ?? 0)));
  const includeRawFiles = Boolean(input.includeRawFiles);
  const includeWhitelisting = Boolean(input.includeWhitelisting);
  const affiliateEnabled = Boolean(input.affiliateEnabled);
  const tkpEur = Math.max(0.5, Math.min(500, Number(input.tkpEur ?? 2)));
  const paymentMethod: EstimatePaymentMethod = input.paymentMethod ?? 'sepa';
  const billingCountry = normalizeBrandBillingCountry(input.billingCountry || 'DE');
  const hasEuVatId = input.hasEuVatId !== false;

  const promo = getActivePromo(now);
  const matchedNiche = resolveNiche(input.niche);
  const benchmark = await loadNicheBenchmarkSafe(matchedNiche);

  const marketCalc = calculateUgcBudget({
    nicheSlug: matchedNiche?.slug ?? 'allgemein',
    nicheLabel: matchedNiche?.chip ?? (input.niche?.trim() || 'Allgemein (DACH)'),
    formatId,
    videoCount,
    extraHooks,
    includeRawFiles,
    usageRights,
    includeWhitelisting,
    experience,
    benchmark,
  });

  const hasCustomVideoPrice = typeof input.pricePerVideoEur === 'number' && Number.isFinite(input.pricePerVideoEur) && input.pricePerVideoEur > 0;
  const customVideoPriceEur = hasCustomVideoPrice ? Math.round(input.pricePerVideoEur! * 100) / 100 : null;

  const perVideoLow = customVideoPriceEur ?? marketCalc.perVideoLow;
  const perVideoMid = customVideoPriceEur ?? marketCalc.perVideoMid;
  const perVideoHigh = customVideoPriceEur ?? marketCalc.perVideoHigh;

  const creatorHonorariumLow = hasCustomVideoPrice ? Math.round(customVideoPriceEur! * videoCount * 100) / 100 : marketCalc.totalLow;
  const creatorHonorariumMid = hasCustomVideoPrice ? Math.round(customVideoPriceEur! * videoCount * 100) / 100 : marketCalc.totalMid;
  const creatorHonorariumHigh = hasCustomVideoPrice ? Math.round(customVideoPriceEur! * videoCount * 100) / 100 : marketCalc.totalHigh;

  const isFreeDirectFixed = isFreeDirectFixedCampaign({
    compensationModel: 'fixed',
    affiliateEnabled,
    requiresHighRiskBilling: false,
  });

  const fixedFeeCents = isFreeDirectFixed
    ? 0
    : calculateCampaignFeeAndPoolCents(
        calculateMinimumBudgetForCreatorPayoutCents(Math.round(creatorHonorariumMid * 100), promo.rateBps),
        promo.rateBps,
      ).feeCents;
  const fixedTotalBrandBudgetCents = Math.round(creatorHonorariumMid * 100) + fixedFeeCents;

  const budgetCoverage =
    typeof input.budgetEur === 'number' && Number.isFinite(input.budgetEur) && input.budgetEur > 0
      ? (() => {
          const cov = calculateFixedVideoBudgetBreakdown(
            input.budgetEur!,
            perVideoMid,
            now,
            isFreeDirectFixed
              ? { feeRateBps: 0, flatFeeCents: 0 }
              : { feeRateBps: promo.rateBps, flatFeeCents: CAMPAIGN_FLAT_FEE_CENTS },
          );
          return {
            budgetNetEur: centsToEur(cov.budgetCents),
            videoPriceAssumedNetEur: centsToEur(cov.videoPriceCents),
            affordableVideos: cov.affordableVideos,
            underfunded: cov.underfunded,
            minBudgetForOneVideoNetEur: cov.minBudgetForOneVideoEur,
            allocatedCreatorNetEur: centsToEur(cov.allocatedCreatorCents),
            allocatedFeeNetEur: centsToEur(cov.allocatedFeeCents),
            unallocatedRestNetEur: centsToEur(cov.unallocatedRestCents),
            flatFeeApplied: cov.flatFeeApplied,
          };
        })()
      : null;

  const fixedVideoEstimate = {
    niche: matchedNiche?.slug ?? (input.niche?.trim() || 'allgemein'),
    nicheLabel: matchedNiche?.chip ?? (input.niche?.trim() || 'Allgemein (DACH)'),
    usedLiveBenchmark: marketCalc.usedLiveBenchmark,
    benchmarkSampleSize: benchmark?.n ?? 0,
    format: formatId,
    formatLabel: VIDEO_FORMATS.find((f) => f.id === formatId)?.label ?? formatId,
    usageRights,
    experience,
    extraHooks,
    includeRawFiles,
    includeWhitelisting,
    videoCount,
    customPricePerVideoApplied: hasCustomVideoPrice,
    perVideoNetEur: { low: perVideoLow, mid: perVideoMid, high: perVideoHigh },
    totalCreatorHonorariumNetEur: {
      low: creatorHonorariumLow,
      mid: creatorHonorariumMid,
      high: creatorHonorariumHigh,
    },
    marketBenchmarkMidTotalEur: marketCalc.totalMid,
    bundleDiscountPct: hasCustomVideoPrice ? 0 : marketCalc.bundleDiscountPct,
    affiliateEnabled,
    isFreeDirectFixed,
    platformFeeNetEur: centsToEur(fixedFeeCents),
    totalBrandBudgetNetEur: centsToEur(fixedTotalBrandBudgetCents),
    upfrontReservationRequired: !isFreeDirectFixed,
    settlementMode: isFreeDirectFixed ? 'direct_brand_to_creator' : 'wallet_reservation',
    budgetCoverage,
    competitorComparison: {
      ugcVzPlatformFeeNetEur: centsToEur(fixedFeeCents),
      speeklyEstimateEur: marketCalc.comparison.speeklyEstimate,
      noovidEstimateEur: marketCalc.comparison.noovidEstimate,
      influeeExtraFeesEurApprox: marketCalc.comparison.influeeExtraFeesEurApprox,
      tkpEstimatedViewsAt350: marketCalc.comparison.tkpEstimatedViewsAt350,
    },
  };

  // Pay-per-View / TKP Berechnung
  const targetViews =
    typeof input.targetViews === 'number' && Number.isFinite(input.targetViews) && input.targetViews >= 1000
      ? Math.floor(input.targetViews)
      : null;
  const requiredNetBudgetCentsForTargetViews = targetViews
    ? calculateMinimumBudgetForCreatorPayoutCents(
        Math.ceil(targetViews / 1000) * Math.round(tkpEur * 100),
        promo.rateBps,
      )
    : null;

  const ppvBudgetEur =
    typeof input.budgetEur === 'number' && Number.isFinite(input.budgetEur) && input.budgetEur > 0
      ? input.budgetEur
      : requiredNetBudgetCentsForTargetViews !== null
        ? centsToEur(requiredNetBudgetCentsForTargetViews)
        : 1000;

  const ppvBreakdown = calculateCampaignBudgetBreakdown(ppvBudgetEur, tkpEur, now);
  const payPerViewEstimate = {
    budgetNetEur: centsToEur(ppvBreakdown.budgetCents),
    tkpEur,
    creatorPoolNetEur: centsToEur(ppvBreakdown.creatorPoolCents),
    platformFeeNetEur: centsToEur(ppvBreakdown.feeCents),
    flatFeeApplied: ppvBreakdown.flatFeeApplied,
    feeRatePercent: Math.round(ppvBreakdown.feeRate * 100),
    estimatedViews: ppvBreakdown.estimatedViews,
    upfrontReservationRequired: true,
    unusedCreatorBudgetRefundPct: 100,
    flatFeeNonRefundableAfterActivationEur: CAMPAIGN_FLAT_FEE_EUR,
    ...(targetViews !== null && requiredNetBudgetCentsForTargetViews !== null
      ? {
          targetViews,
          requiredNetBudgetEurForTargetViews: centsToEur(requiredNetBudgetCentsForTargetViews),
        }
      : {}),
  };

  // Hybrid / Retainer / Affiliate / Barter (gleiches 149 EUR / 15 % Netzwerk-Fee-Modell)
  const otherBudgetEur =
    typeof input.budgetEur === 'number' && Number.isFinite(input.budgetEur) && input.budgetEur > 0
      ? input.budgetEur
      : CAMPAIGN_FLAT_FEE_EUR;
  const otherSplit = calculateCampaignFeeAndPoolCents(Math.round(otherBudgetEur * 100), promo.rateBps);
  const otherModelsEstimate = {
    models: ['hybrid', 'retainer', 'affiliate', 'barter'] as const,
    budgetNetEur: centsToEur(otherSplit.budgetCents),
    creatorPoolNetEur: centsToEur(otherSplit.creatorPoolCents),
    platformFeeNetEur: centsToEur(otherSplit.feeCents),
    flatFeeApplied: otherSplit.flatFeeApplied,
    minActivationBudgetNetEur: CAMPAIGN_FLAT_FEE_EUR,
    upfrontReservationRequired: true,
    flatFeeNonRefundableAfterActivationEur: CAMPAIGN_FLAT_FEE_EUR,
    unusedCreatorBudgetRefundPct: 100,
    note: `Alle Modelle ausser reinem Festpreis-Video ohne Affiliate nutzen die einmalige ${CAMPAIGN_FLAT_FEE_EUR} € netto Netzwerk-Fee bis 1.000 € Volumen, darueber laufen 15 % weiter.`,
  };

  const managedProductionEstimate = {
    provider: 'famefact (track by track GmbH)',
    videoCount,
    pricePerVideoNetEur: VIDEO_PRICE_EUR,
    estimateLabel: productionEstimate(videoCount),
    totalMinNetEur: videoCount < 10 ? videoCount * VIDEO_PRICE_EUR : null,
    includes: [
      'Casting',
      'Briefing & Konzept',
      'Dreh & Schnitt',
      'Qualitaetskontrolle',
      '1 Korrekturrunde',
      '90 Tage Paid-Ads-Nutzungsrechte',
    ],
    additionalPlatformFeeEur: 0,
    inquiryUrl: `${BASE_URL}/preise#videopakete`,
  };

  // Steuer- und Zahlungsaufschluesselung fuer den jeweiligen Hauptfall
  const isPureFixedSelected = mode === 'fixed_video' && isFreeDirectFixed;
  const referenceNetCents =
    mode === 'managed_production'
      ? Math.round((videoCount < 10 ? videoCount * VIDEO_PRICE_EUR : VIDEO_PRICE_EUR) * 100)
      : mode === 'fixed_video'
        ? fixedTotalBrandBudgetCents
        : mode === 'hybrid' || mode === 'retainer' || mode === 'affiliate' || mode === 'barter'
          ? otherSplit.budgetCents
          : ppvBreakdown.budgetCents;

  const billingForVat = {
    country: billingCountry,
    vatId: isEuNonDeCountry(billingCountry) && hasEuVatId ? syntheticEuVatIdForCountry(billingCountry) : '',
  };
  const effectivePayInMethod: PayInMethod = mode === 'managed_production' ? 'bank_transfer' : mapPaymentMethod(paymentMethod);
  const topupCalc = calculateBrandTopupBreakdown(referenceNetCents, effectivePayInMethod, billingForVat);

  const taxAndPayment = isPureFixedSelected
    ? {
        appliesTo: 'direct_brand_to_creator_note',
        ugcVzInvoiceNetEur: 0,
        ugcVzPlatformFeeEur: 0,
        paymentMethod,
        referenceCreatorHonorariumNetEur: creatorHonorariumMid,
        vatCountry: billingCountry,
        note: 'Bei reinen Festpreis-Videos ohne Affiliate stellt UGC VZ keine Rechnung (0 € Plattformgebuehr, keine Vorkasse). Abrechnung und USt. erfolgen direkt zwischen Marke und Creator.',
      }
    : {
        appliesTo: mode === 'managed_production' ? 'managed_production_invoice' : 'wallet_topup_or_campaign_budget',
        referenceNetEur: centsToEur(topupCalc.amountCents),
        paymentMethod: mode === 'managed_production' ? 'bank_transfer' : paymentMethod,
        paymentSurchargePct: effectivePayInMethod === 'card' ? 3 : 0,
        paymentSurchargeNetEur: centsToEur(topupCalc.surchargeCents),
        taxBasisNetEur: centsToEur(topupCalc.taxBasisCents),
        vatCountry: billingCountry,
        vatRateType: topupCalc.vatRateType,
        vatPercent: topupCalc.vatPercent,
        vatEur: centsToEur(topupCalc.vatCents),
        grossTotalEur: centsToEur(topupCalc.totalChargedCents),
        euVatIdMissingFallback: topupCalc.euVatIdMissingFallback,
        legalNote: topupCalc.legalNote,
      };

  const recommendedNextSteps = isPureFixedSelected
    ? [
        'Nutze search_creators, um passende Creator im DACH-Raum zu finden.',
        'Pruefe Honorare und Portfolios mit get_creator.',
        'Starte kostenlos (0 € Gebuehr, keine Vorkasse) per request_outreach oder im Marken-Konto unter https://ugc-vz.de/brand.',
      ]
    : mode === 'managed_production'
      ? [
          `Direkte Anfrage fuer betreute Produktion (${productionEstimate(videoCount)}) unter ${BASE_URL}/preise#videopakete.`,
          'Keine zusaetzliche Self-Service-Netzwerk-Fee.',
        ]
      : [
          'Nutze search_creators und get_creator, um Creator-Profile vorab auszuwaehlen.',
          `Lege die Kampagne mit fester Budget-Obergrenze im Marken-Konto unter ${BASE_URL}/brand an (SEPA/Ueberweisung 0 %, Karte +3 %).`,
          `Ungenutztes Creator-Budget wird zu 100 % ins Marken-Wallet zurueckgebucht; die ${CAMPAIGN_FLAT_FEE_EUR} € Netzwerk-Fee bleibt nach Aktivierung bei UGC VZ.`,
        ];

  return {
    asOfIso: now.toISOString(),
    currency: 'EUR',
    mode,
    activePromo: {
      active: promo.active,
      code: promo.code,
      name: promo.name,
      ratePercent: Math.round(promo.rate * 100),
      regularRatePercent: Math.round(STANDARD_BRAND_FEE_RATE * 100),
    },
    pricingRules: {
      pureFixedVideoWithoutAffiliate: {
        platformFeeEur: 0,
        platformFeePct: 0,
        upfrontReservationRequired: false,
        settlement: 'direct_brand_to_creator',
      },
      viewsHybridRetainerAffiliateBarter: {
        flatFeeNetEur: CAMPAIGN_FLAT_FEE_EUR,
        flatFeeUpToBudgetEur: 1000,
        percentageAbove1000Eur: Math.round(STANDARD_BRAND_FEE_RATE * 100),
        upfrontReservationRequired: true,
        flatFeeNonRefundableAfterActivation: true,
        unusedCreatorBudgetRefundPct: 100,
      },
      creators: {
        platformFeePct: Math.round(CREATOR_FEE_RATE * 100),
        standardSepaPayoutFeePct: 0,
        instantPayoutStripeFee: '1% (min. 0.40 EUR)',
      },
      managedProductionFamefact: {
        minPricePerVideoNetEur: VIDEO_PRICE_EUR,
        label: MANAGED_PRICE,
      },
    },
    fixedVideoEstimate,
    payPerViewEstimate,
    otherModelsEstimate,
    managedProductionEstimate,
    taxAndPayment,
    recommendedNextSteps,
    urls: {
      pricing: `${BASE_URL}/preise`,
      calculator: `${BASE_URL}/brands/ugc-kosten-rechner`,
      brandPortal: `${BASE_URL}/brand`,
      managedProduction: `${BASE_URL}/preise#videopakete`,
      agb: `${BASE_URL}/agb`,
    },
  };
}
