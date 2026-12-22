import { STANDARD_BRAND_FEE_BPS } from '../../app/lib/platform-pricing';
import { splitBudgetCapCents } from '../../app/lib/payments-ledger';

// Private planning data. Only the briefing belongs in the cooperation preview.
export const plan = {
  totalCents: 150_000,
  creatorLimitCents: 50_000,
  perThousandCents: 200,
  metric: 'post_clicks',
  through: '2027-01-20',
  timeZone: 'Europe/Berlin',
} as const;

// Simulation only. The operator tests cumulative, verified counts per creator.
// Never allocate a shortfall automatically or submit anything to the ledger.
export function simulate(
  entries: { creator: string; clicks: number; verified: boolean; day: string }[],
  feeBps = STANDARD_BRAND_FEE_BPS,
  productAndShippingCents = 0,
) {
  if (![0, STANDARD_BRAND_FEE_BPS].includes(feeBps) ||
      !Number.isSafeInteger(productAndShippingCents) || productAndShippingCents < 0) {
    throw new Error('Ungültige Kosten');
  }
  const { platformFeeCapCents, creatorPoolCapCents } = splitBudgetCapCents(plan.totalCents, feeBps);
  const available = creatorPoolCapCents - productAndShippingCents;
  const totals = new Map<string, number>();
  for (const { creator, clicks, verified, day } of entries) {
    if (!creator.trim() || !Number.isSafeInteger(clicks) || clicks < 0 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) ||
        new Date(day).toISOString().slice(0, 10) !== day) throw new Error('Ungültige Testdaten');
    if (verified !== true || day > plan.through) continue;
    const total = (totals.get(creator) ?? 0) + clicks;
    if (!Number.isSafeInteger(total)) throw new Error('Klickzahl zu hoch');
    totals.set(creator, total);
  }
  const amounts = Array.from(totals, ([creator, count]) => ({
    creator, cents: Math.min(plan.creatorLimitCents, Math.floor(count / 1000) * plan.perThousandCents),
  }));
  const needed = amounts.reduce((sum, row) => sum + row.cents, 0);
  return { available, platformFeeCapCents, amounts, needed, blocked: needed > available };
}
