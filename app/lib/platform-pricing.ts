/**
 * Zentrale Plattformgebuehr- und Aktionslogik fuer UGC VZ (Spec 8.7 & 8.9).
 *
 * Verbindliche Entscheidungen (Flo, 26.11.2026):
 * - Regulaer: 15 % feste Servicegebuehr, zahlt die Marke, im Budget enthalten.
 * - Creator zahlen 0 % (der Satz pro 1.000 Views kommt vollstaendig beim Creator an).
 * - Black-Friday-bis-Cyber-Monday-Aktion: 10 % statt 15 % Servicegebuehr fuer
 *   Buchungen/Aufladungen von Fr 27.11.2026 00:00:00 MEZ bis Mo 30.11.2026 23:59:59 MEZ.
 *   Danach automatisch wieder 15 % (Serverzeit als Referenz).
 * - Einheitliche Cent-Berechnung nach Spec 8.9:
 *   feeCents = Math.round(budgetCents * rate); creatorPoolCents = budgetCents - feeCents.
 *   Beispiel 1.000 EUR: regulaer 850 EUR an Creator / 150 EUR Gebuehr;
 *   Black Friday 900 EUR an Creator / 100 EUR Gebuehr (+50 EUR mehr fuer Views).
 */

export const STANDARD_BRAND_FEE_RATE = 0.15;
export const STANDARD_BRAND_FEE_BPS = 1500;
export const CREATOR_FEE_RATE = 0;
export const CREATOR_FEE_BPS = 0;

export const BLACK_FRIDAY_PROMO = {
  code: 'BLACK_FRIDAY_2026',
  name: 'Black Friday bis Cyber Monday',
  rate: 0.1,
  rateBps: 1000,
  startIso: '2026-11-27T00:00:00+01:00',
  cyberMondayStartIso: '2026-11-30T00:00:00+01:00',
  endIso: '2026-11-30T23:59:59+01:00',
} as const;

export interface ActivePromoState {
  active: boolean;
  isCyberMonday: boolean;
  code: string | null;
  name: string | null;
  rate: number;
  rateBps: number;
  standardRate: number;
  standardRateBps: number;
  creatorFeeRate: number;
  creatorFeeBps: number;
  startsAtIso: string;
  endsAtIso: string;
  remainingMs: number;
  serverNowIso: string;
}

export interface CampaignBudgetBreakdown {
  budgetCents: number;
  ratePer1000Cents: number;
  feeRate: number;
  feeRateBps: number;
  feeCents: number;
  creatorPoolCents: number;
  standardFeeCents: number;
  standardCreatorPoolCents: number;
  promoBonusForCreatorsCents: number;
  estimatedViews: number;
  standardEstimatedViews: number;
  promoActive: boolean;
  isCyberMonday: boolean;
}

const PROMO_START_MS = Date.parse(BLACK_FRIDAY_PROMO.startIso);
const CYBER_MONDAY_START_MS = Date.parse(BLACK_FRIDAY_PROMO.cyberMondayStartIso);
const PROMO_END_MS = Date.parse(BLACK_FRIDAY_PROMO.endIso);

export function getActivePromo(now: Date = new Date()): ActivePromoState {
  const nowMs = now.getTime();
  const active = nowMs >= PROMO_START_MS && nowMs <= PROMO_END_MS;
  const isCyberMonday = active && nowMs >= CYBER_MONDAY_START_MS;

  return {
    active,
    isCyberMonday,
    code: active ? BLACK_FRIDAY_PROMO.code : null,
    name: active ? BLACK_FRIDAY_PROMO.name : null,
    rate: active ? BLACK_FRIDAY_PROMO.rate : STANDARD_BRAND_FEE_RATE,
    rateBps: active ? BLACK_FRIDAY_PROMO.rateBps : STANDARD_BRAND_FEE_BPS,
    standardRate: STANDARD_BRAND_FEE_RATE,
    standardRateBps: STANDARD_BRAND_FEE_BPS,
    creatorFeeRate: CREATOR_FEE_RATE,
    creatorFeeBps: CREATOR_FEE_BPS,
    startsAtIso: BLACK_FRIDAY_PROMO.startIso,
    endsAtIso: BLACK_FRIDAY_PROMO.endIso,
    remainingMs: active ? Math.max(0, PROMO_END_MS - nowMs) : 0,
    serverNowIso: now.toISOString(),
  };
}

export interface FixedVideoBudgetBreakdown {
  budgetCents: number;
  videoPriceCents: number;
  feeRate: number;
  feeRateBps: number;
  creatorPoolCents: number;
  maxFeeCents: number;
  affordableVideos: number;
  underfunded: boolean;
  minBudgetForOneVideoCents: number;
  minBudgetForOneVideoEur: number;
  allocatedCreatorCents: number;
  allocatedFeeCents: number;
  allocatedTotalCents: number;
  unallocatedRestCents: number;
  promoActive: boolean;
}

/**
 * Einheitliche TKP-Abrechnungsregel (FAQ, View-Sync, Settlement):
 * Gezaehlt wird ausschließlich in vollen 1.000er-Schritten.
 */
export function calculateCountedTkpCents(views: number, ratePer1000Cents: number): number {
  const safeViews = Number.isFinite(views) && views > 0 ? Math.floor(views) : 0;
  const safeRate = Number.isFinite(ratePer1000Cents) && ratePer1000Cents > 0 ? Math.round(ratePer1000Cents) : 0;
  return Math.floor(safeViews / 1000) * safeRate;
}

/**
 * Einheitliche In-Budget-Gebuehrenformel fuer ein gewuenschtes Creator-Honorar:
 * Bei 15 % Servicegebuehr im Gesamtbudget (feeRateBps = 1500) entfallen 85 % auf den Creator
 * und 15 % auf die Plattformgebuehr: fee = round(creator * feeBps / (10000 - feeBps)).
 */
export function calculateIncludedFeeForCreatorPayoutCents(
  creatorPayoutCents: number,
  feeRateBps: number = STANDARD_BRAND_FEE_BPS,
): { creatorCents: number; feeCents: number; totalBudgetCents: number } {
  const safeCreator = Number.isFinite(creatorPayoutCents) && creatorPayoutCents > 0 ? Math.round(creatorPayoutCents) : 0;
  const safeBps = Number.isFinite(feeRateBps) ? Math.max(0, Math.min(5000, Math.round(feeRateBps))) : STANDARD_BRAND_FEE_BPS;
  if (safeCreator === 0 || safeBps === 0) {
    return { creatorCents: safeCreator, feeCents: 0, totalBudgetCents: safeCreator };
  }
  const feeCents = Math.round((safeCreator * safeBps) / (10_000 - safeBps));
  return {
    creatorCents: safeCreator,
    feeCents,
    totalBudgetCents: safeCreator + feeCents,
  };
}

/**
 * Minimal notwendige Budget-Obergrenze in Cent, damit der Creator-Pool
 * (budget - round(budget * feeBps / 10000)) mindestens creatorPayoutCents deckt.
 */
export function calculateMinimumBudgetForCreatorPayoutCents(
  creatorPayoutCents: number,
  feeRateBps: number = STANDARD_BRAND_FEE_BPS,
): number {
  const safeCreator = Number.isFinite(creatorPayoutCents) && creatorPayoutCents > 0 ? Math.round(creatorPayoutCents) : 0;
  const safeBps = Number.isFinite(feeRateBps) ? Math.max(0, Math.min(5000, Math.round(feeRateBps))) : STANDARD_BRAND_FEE_BPS;
  if (safeCreator === 0 || safeBps === 0) return safeCreator;

  let candidate = Math.ceil((safeCreator * 10_000) / (10_000 - safeBps));
  while (candidate > 0 && candidate - 1 - Math.round(((candidate - 1) * safeBps) / 10_000) >= safeCreator) {
    candidate -= 1;
  }
  while (candidate - Math.round((candidate * safeBps) / 10_000) < safeCreator) {
    candidate += 1;
  }
  return candidate;
}

export function calculateCampaignBudgetBreakdown(
  budgetEur: number,
  ratePer1000Eur: number,
  now: Date = new Date(),
): CampaignBudgetBreakdown {
  const promo = getActivePromo(now);
  const safeBudgetEur = Number.isFinite(budgetEur) && budgetEur > 0 ? budgetEur : 0;
  const safeRateEur = Number.isFinite(ratePer1000Eur) && ratePer1000Eur > 0 ? ratePer1000Eur : 0;

  const budgetCents = Math.round(safeBudgetEur * 100);
  const ratePer1000Cents = Math.round(safeRateEur * 100);

  const feeCents = Math.round(budgetCents * promo.rate);
  const creatorPoolCents = budgetCents - feeCents;

  const standardFeeCents = Math.round(budgetCents * STANDARD_BRAND_FEE_RATE);
  const standardCreatorPoolCents = budgetCents - standardFeeCents;
  const promoBonusForCreatorsCents = promo.active ? Math.max(0, creatorPoolCents - standardCreatorPoolCents) : 0;

  const estimatedViews =
    ratePer1000Cents > 0 ? Math.floor(creatorPoolCents / ratePer1000Cents) * 1000 : 0;
  const standardEstimatedViews =
    ratePer1000Cents > 0 ? Math.floor(standardCreatorPoolCents / ratePer1000Cents) * 1000 : 0;

  return {
    budgetCents,
    ratePer1000Cents,
    feeRate: promo.rate,
    feeRateBps: promo.rateBps,
    feeCents,
    creatorPoolCents,
    standardFeeCents,
    standardCreatorPoolCents,
    promoBonusForCreatorsCents,
    estimatedViews,
    standardEstimatedViews,
    promoActive: promo.active,
    isCyberMonday: promo.isCyberMonday,
  };
}

export function calculateFixedVideoBudgetBreakdown(
  budgetEur: number,
  videoPriceEur: number,
  now: Date = new Date(),
): FixedVideoBudgetBreakdown {
  const promo = getActivePromo(now);
  const safeBudgetEur = Number.isFinite(budgetEur) && budgetEur > 0 ? budgetEur : 0;
  const safeVideoPriceEur = Number.isFinite(videoPriceEur) && videoPriceEur > 0 ? videoPriceEur : 0;

  const budgetCents = Math.round(safeBudgetEur * 100);
  const videoPriceCents = Math.round(safeVideoPriceEur * 100);
  const maxFeeCents = Math.round(budgetCents * promo.rate);
  const creatorPoolCents = budgetCents - maxFeeCents;

  const affordableVideos = videoPriceCents > 0 ? Math.floor(creatorPoolCents / videoPriceCents) : 0;
  const minBudgetForOneVideoCents = calculateMinimumBudgetForCreatorPayoutCents(videoPriceCents, promo.rateBps);
  const allocatedCreatorCents = affordableVideos * videoPriceCents;
  const allocatedBreakdown = calculateIncludedFeeForCreatorPayoutCents(allocatedCreatorCents, promo.rateBps);
  const allocatedFeeCents = Math.min(allocatedBreakdown.feeCents, Math.max(0, budgetCents - allocatedCreatorCents));
  const allocatedTotalCents = allocatedCreatorCents + allocatedFeeCents;
  const unallocatedRestCents = Math.max(0, budgetCents - allocatedTotalCents);

  return {
    budgetCents,
    videoPriceCents,
    feeRate: promo.rate,
    feeRateBps: promo.rateBps,
    creatorPoolCents,
    maxFeeCents,
    affordableVideos,
    underfunded: videoPriceCents > 0 && affordableVideos < 1,
    minBudgetForOneVideoCents,
    minBudgetForOneVideoEur: Math.ceil(minBudgetForOneVideoCents / 100),
    allocatedCreatorCents,
    allocatedFeeCents,
    allocatedTotalCents,
    unallocatedRestCents,
    promoActive: promo.active,
  };
}

export function formatEuroFromCents(cents: number, options?: { hideZeroDecimals?: boolean }): string {
  const euros = cents / 100;
  const isWhole = cents % 100 === 0;
  if (options?.hideZeroDecimals && isWhole) {
    return `${Math.round(euros).toLocaleString('de-DE')} €`;
  }
  return `${euros.toLocaleString('de-DE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} €`;
}

export function formatCountdownParts(remainingMs: number): {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  label: string;
} {
  const totalSec = Math.max(0, Math.floor(remainingMs / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  const label =
    days > 0
      ? `${days} T ${pad(hours)}:${pad(minutes)}:${pad(seconds)} Std.`
      : `${pad(hours)}:${pad(minutes)}:${pad(seconds)} Std.`;
  return { days, hours, minutes, seconds, label };
}
