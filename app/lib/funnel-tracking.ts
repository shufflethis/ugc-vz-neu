import crypto from 'node:crypto';
import type { getDatabase } from '@/app/lib/database';
import { sendPlausibleServerEvent } from '@/app/lib/plausible-server';

type SqlClient = ReturnType<typeof getDatabase>;

export type BrandFunnelStage =
  | 'search'
  | 'profile_view'
  | 'creator_select'
  | 'campaign_draft'
  | 'account_verified'
  | 'budget_reserved'
  | 'first_payment'
  | 'repeat_booking_30d';

const FUNNEL_ID_RE = /^fnl_[a-zA-Z0-9_-]{8,48}$/;

export function generateFunnelId(): string {
  return `fnl_${crypto.randomBytes(10).toString('hex')}`;
}

export function normalizeFunnelId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return FUNNEL_ID_RE.test(trimmed) ? trimmed : null;
}

export function normalizeSearchLogId(raw: unknown): number | null {
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function isMissingSchemaError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  return code === '42P01' || code === '42703';
}

/**
 * Speichert ein anonymes, PII-freies Funnel-Event in brand_funnel_events.
 * Best-effort mit Graceful-Fallback, falls Migration 035 noch nicht eingespielt ist.
 */
export async function recordFunnelEvent(
  sql: SqlClient,
  input: {
    funnelId: string;
    stage: BrandFunnelStage;
    searchLogId?: number | null;
    brandId?: string | null;
    campaignId?: string | null;
    campaignPublicId?: string | null;
    amountCents?: number | null;
    meta?: Record<string, string | number | boolean | null>;
    emitPlausible?: boolean;
  },
): Promise<boolean> {
  const funnelId = normalizeFunnelId(input.funnelId) || generateFunnelId();
  const searchLogId = normalizeSearchLogId(input.searchLogId);
  const amountCents =
    input.amountCents != null && Number.isFinite(input.amountCents) && input.amountCents >= 0
      ? Math.round(input.amountCents)
      : null;

  try {
    await sql.query(
      `INSERT INTO brand_funnel_events (
         funnel_id, search_log_id, brand_id, campaign_id, campaign_public_id,
         stage, amount_cents, meta
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
      [
        funnelId,
        searchLogId,
        input.brandId || null,
        input.campaignId || null,
        input.campaignPublicId || null,
        input.stage,
        amountCents,
        JSON.stringify(input.meta || {}),
      ],
    );
  } catch (err) {
    if (!isMissingSchemaError(err)) {
      console.error('recordFunnelEvent failed:', err instanceof Error ? err.message : 'unknown');
    }
    return false;
  }

  if (input.emitPlausible) {
    const props: Record<string, string | number | boolean> = { stage: input.stage };
    if (input.meta) {
      for (const [key, val] of Object.entries(input.meta)) {
        if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
          props[key] = val;
        }
      }
    }
    await sendPlausibleServerEvent({
      name: `funnel_${input.stage}`,
      path: input.campaignPublicId ? '/brand/kampagnen' : '/brand',
      props,
      ...(amountCents && amountCents > 0 ? { revenue: { currency: 'EUR', amount: amountCents / 100 } } : {}),
    });
  }

  return true;
}

/**
 * Verknuepft eine neu angelegte Kampagne mit search_log (requested_outreach = true, campaign_public_id)
 * und persistiert funnel_id / source_search_log_id auf brand_campaigns + 'campaign_draft' Event.
 */
export async function linkCampaignToFunnel(
  sql: SqlClient,
  input: {
    campaignId: string;
    campaignPublicId: string;
    brandId: string;
    searchLogId?: number | null;
    funnelId?: string | null;
    compensationModel?: string;
    totalBudgetEur?: number | null;
    invitedCount?: number;
    sourceSurface: 'creator_popup' | 'brand_workspace';
  },
): Promise<{ funnelId: string; searchLogId: number | null }> {
  const searchLogId = normalizeSearchLogId(input.searchLogId);
  let funnelId = normalizeFunnelId(input.funnelId);

  if (searchLogId && !funnelId) {
    try {
      const [row] = (await sql.query(
        `SELECT funnel_id FROM search_log WHERE id = $1 LIMIT 1`,
        [searchLogId],
      )) as unknown as Array<{ funnel_id?: string | null }>;
      funnelId = normalizeFunnelId(row?.funnel_id);
    } catch (err) {
      if (!isMissingSchemaError(err)) {
        console.error('Lookup search_log funnel_id failed:', err instanceof Error ? err.message : 'unknown');
      }
    }
  }

  const resolvedFunnelId = funnelId || generateFunnelId();

  if (searchLogId) {
    try {
      await sql.query(
        `UPDATE search_log
         SET requested_outreach = true,
             funnel_id = COALESCE(funnel_id, $2),
             campaign_public_id = COALESCE(campaign_public_id, $3)
         WHERE id = $1`,
        [searchLogId, resolvedFunnelId, input.campaignPublicId],
      );
    } catch (err) {
      if (isMissingSchemaError(err)) {
        // Fallback vor Migration 035: zumindest requested_outreach sauber setzen
        try {
          await sql.query(`UPDATE search_log SET requested_outreach = true WHERE id = $1`, [searchLogId]);
        } catch {
          // ignore
        }
      }
    }
  }

  try {
    await sql.query(
      `UPDATE brand_campaigns
       SET source_search_log_id = COALESCE(source_search_log_id, $2),
           funnel_id = COALESCE(funnel_id, $3)
       WHERE id = $1`,
      [input.campaignId, searchLogId, resolvedFunnelId],
    );
  } catch (err) {
    if (!isMissingSchemaError(err)) {
      console.error('Update brand_campaigns funnel link failed:', err instanceof Error ? err.message : 'unknown');
    }
  }

  await recordFunnelEvent(sql, {
    funnelId: resolvedFunnelId,
    searchLogId,
    brandId: input.brandId,
    campaignId: input.campaignId,
    campaignPublicId: input.campaignPublicId,
    stage: 'campaign_draft',
    amountCents: input.totalBudgetEur && input.totalBudgetEur > 0 ? Math.round(input.totalBudgetEur * 100) : null,
    meta: {
      source: input.sourceSurface,
      model: input.compensationModel || 'fixed',
      invitedCount: input.invitedCount ?? 0,
    },
  });

  return { funnelId: resolvedFunnelId, searchLogId };
}

/**
 * Findet die zuletzt zugeordnete funnel_id einer Kampagne oder Brand, damit spaetere Server-Meilensteine
 * (E-Mail bestaetigt, Budget reserviert, erste Zahlung, Wiederbuchung) unter derselben Kennung laufen.
 */
export async function resolveFunnelContext(
  sql: SqlClient,
  input: { brandId: string; campaignId?: string | null },
): Promise<{
  funnelId: string;
  searchLogId: number | null;
  campaignId: string | null;
  campaignPublicId: string | null;
}> {
  try {
    if (input.campaignId) {
      const [row] = (await sql.query(
        `SELECT id, public_id, funnel_id, source_search_log_id
         FROM brand_campaigns
         WHERE id = $1 AND brand_id = $2
         LIMIT 1`,
        [input.campaignId, input.brandId],
      )) as unknown as Array<any>;
      if (row) {
        return {
          funnelId: normalizeFunnelId(row.funnel_id) || generateFunnelId(),
          searchLogId: normalizeSearchLogId(row.source_search_log_id),
          campaignId: String(row.id),
          campaignPublicId: String(row.public_id),
        };
      }
    }

    const [latest] = (await sql.query(
      `SELECT id, public_id, funnel_id, source_search_log_id
       FROM brand_campaigns
       WHERE brand_id = $1
       ORDER BY created_at DESC
       LIMIT 1`,
      [input.brandId],
    )) as unknown as Array<any>;
    if (latest) {
      return {
        funnelId: normalizeFunnelId(latest.funnel_id) || generateFunnelId(),
        searchLogId: normalizeSearchLogId(latest.source_search_log_id),
        campaignId: String(latest.id),
        campaignPublicId: String(latest.public_id),
      };
    }
  } catch (err) {
    if (!isMissingSchemaError(err)) {
      console.error('resolveFunnelContext failed:', err instanceof Error ? err.message : 'unknown');
    }
  }

  return {
    funnelId: generateFunnelId(),
    searchLogId: null,
    campaignId: input.campaignId || null,
    campaignPublicId: null,
  };
}

/**
 * Erfasst 'account_verified' genau einmal pro Brand/Funnel nach erfolgreicher E-Mail-Bestaetigung.
 */
export async function recordBrandVerifiedFunnelStage(
  sql: SqlClient,
  input: { brandId: string; method: 'token' | 'otp' },
): Promise<boolean> {
  try {
    const existing = (await sql.query(
      `SELECT id FROM brand_funnel_events WHERE brand_id = $1 AND stage = 'account_verified' LIMIT 1`,
      [input.brandId],
    )) as unknown as Array<{ id: number }>;
    if (existing.length > 0) return false;
  } catch (err) {
    if (isMissingSchemaError(err)) return false;
  }

  const ctx = await resolveFunnelContext(sql, { brandId: input.brandId });
  return recordFunnelEvent(sql, {
    ...ctx,
    brandId: input.brandId,
    stage: 'account_verified',
    meta: { method: input.method },
    emitPlausible: true,
  });
}

/**
 * Erfasst 'budget_reserved' fuer eine Kampagne genau einmal pro Kampagne unter derselben funnel_id.
 */
export async function recordBudgetReservedFunnelStage(
  sql: SqlClient,
  input: {
    brandId: string;
    campaignId: string;
    campaignPublicId?: string;
    budgetCapCents: number;
    platformFeeBps: number;
  },
): Promise<boolean> {
  try {
    const existing = (await sql.query(
      `SELECT id FROM brand_funnel_events WHERE campaign_id = $1 AND stage = 'budget_reserved' LIMIT 1`,
      [input.campaignId],
    )) as unknown as Array<{ id: number }>;
    if (existing.length > 0) return false;
  } catch (err) {
    if (isMissingSchemaError(err)) return false;
  }

  const ctx = await resolveFunnelContext(sql, { brandId: input.brandId, campaignId: input.campaignId });
  return recordFunnelEvent(sql, {
    ...ctx,
    campaignPublicId: input.campaignPublicId || ctx.campaignPublicId,
    brandId: input.brandId,
    stage: 'budget_reserved',
    amountCents: input.budgetCapCents,
    meta: { feeBps: input.platformFeeBps },
    emitPlausible: true,
  });
}

/**
 * Erfasst echte Zahlungseingaenge getrennt als 'first_payment' (erste erfolgreiche Zahlung der Marke)
 * und 'repeat_booking_30d' (Folgezahlung / Wiederbuchung inkl. daysSinceFirstPayment fuer 30-Tage-Kohorten).
 */
export async function recordBrandPaymentFunnelStage(
  sql: SqlClient,
  input: {
    brandId: string;
    amountCents: number;
    method: string;
    providerRef?: string;
    now?: Date;
  },
): Promise<{ stage: 'first_payment' | 'repeat_booking_30d' | null; funnelId: string; daysSinceFirstPayment: number }> {
  const ctx = await resolveFunnelContext(sql, { brandId: input.brandId });
  const nowDate = input.now ?? new Date();

  let firstPaymentAt: Date | null = null;
  try {
    const [row] = (await sql.query(
      `SELECT created_at, funnel_id
       FROM brand_funnel_events
       WHERE brand_id = $1 AND stage = 'first_payment'
       ORDER BY created_at ASC
       LIMIT 1`,
      [input.brandId],
    )) as unknown as Array<{ created_at?: string | Date; funnel_id?: string | null }>;
    if (row?.created_at) {
      firstPaymentAt = new Date(row.created_at);
    }
    if (row?.funnel_id && normalizeFunnelId(row.funnel_id)) {
      ctx.funnelId = String(row.funnel_id);
    }
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return { stage: null, funnelId: ctx.funnelId, daysSinceFirstPayment: 0 };
    }
  }

  if (!firstPaymentAt) {
    const recorded = await recordFunnelEvent(sql, {
      ...ctx,
      brandId: input.brandId,
      stage: 'first_payment',
      amountCents: input.amountCents,
      meta: {
        method: input.method,
        ...(input.providerRef ? { providerRef: input.providerRef.slice(0, 80) } : {}),
      },
      emitPlausible: true,
    });
    return { stage: recorded ? 'first_payment' : null, funnelId: ctx.funnelId, daysSinceFirstPayment: 0 };
  }

  const daysSinceFirstPayment = Math.max(
    0,
    Math.floor((nowDate.getTime() - firstPaymentAt.getTime()) / (24 * 60 * 60 * 1000)),
  );
  const within30d = daysSinceFirstPayment <= 30;
  const recorded = await recordFunnelEvent(sql, {
    ...ctx,
    brandId: input.brandId,
    stage: 'repeat_booking_30d',
    amountCents: input.amountCents,
    meta: {
      method: input.method,
      daysSinceFirstPayment,
      within30d,
      ...(input.providerRef ? { providerRef: input.providerRef.slice(0, 80) } : {}),
    },
    emitPlausible: true,
  });
  return {
    stage: recorded ? 'repeat_booking_30d' : null,
    funnelId: ctx.funnelId,
    daysSinceFirstPayment,
  };
}
