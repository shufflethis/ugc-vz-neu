import { getDatabase, isDatabaseConfigured } from './database';
import {
  generateFunnelId,
  normalizeFunnelId,
  recordFunnelEvent,
} from './funnel-tracking';

/**
 * Anonymes Suchprotokoll fuer die Nachfrage- und Relevanz-Analyse (Spec 8.6).
 * Bewusst ohne IP/Personenbezug. Freitext wird gekuerzt und von Mail-Adressen,
 * Telefonnummern, Links und @-Handles bereinigt. Loeschung nach 90 Tagen.
 */
const RETENTION_DAYS = 90;
const MAX_INPUT = 500;

export const sanitizeQuery = (query: string) =>
  query
    .slice(0, MAX_INPUT)
    .normalize('NFKC')
    .replace(/[^\s@]+\s*[[(]\s*at\s*[\])]\s*[^\s@]+/gi, '')
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '')
    .replace(/(?:https?:\/\/|www\.)\S+/gi, '')
    .replace(/\b[\w-]+\.(?:com|de|net|org|io|at|ch|me|tv)\b\S*/gi, '')
    .replace(/@\w+/g, '')
    .replace(/\+?\d[\d\s/().-]{6,}\d/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);

export async function logSearchWithFunnel(
  query: string,
  resultCount: number,
  source: 'web' | 'agent',
  detectedCategory?: string | null,
  existingFunnelId?: string | null,
): Promise<{ searchLogId: number | null; funnelId: string | null }> {
  const clean = sanitizeQuery(query);
  if (!clean || !isDatabaseConfigured()) return { searchLogId: null, funnelId: null };
  const funnelId = normalizeFunnelId(existingFunnelId) || generateFunnelId();
  try {
    const sql = getDatabase();
    let searchLogId: number | null = null;
    try {
      const rows = (await sql.query(
        `WITH purged AS (DELETE FROM search_log WHERE created_at < now() - ($6 || ' days')::interval)
         INSERT INTO search_log (query, result_count, source, detected_category, funnel_id)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [clean, resultCount, source, detectedCategory || null, funnelId, String(RETENTION_DAYS)],
      )) as unknown as Array<{ id: number | string }>;
      searchLogId = rows[0]?.id ? Number(rows[0].id) : null;
    } catch (err: any) {
      if (err?.code !== '42703') throw err;
      // Fallback vor Migration 035 (mit detected_category) bzw. vor Migration 023
      try {
        const rows = (await sql.query(
          `WITH purged AS (DELETE FROM search_log WHERE created_at < now() - ($5 || ' days')::interval)
           INSERT INTO search_log (query, result_count, source, detected_category)
           VALUES ($1, $2, $3, $4)
           RETURNING id`,
          [clean, resultCount, source, detectedCategory || null, String(RETENTION_DAYS)],
        )) as unknown as Array<{ id: number | string }>;
        searchLogId = rows[0]?.id ? Number(rows[0].id) : null;
      } catch (err2: any) {
        if (err2?.code !== '42703') throw err2;
        const rows = (await sql.query(
          `WITH purged AS (DELETE FROM search_log WHERE created_at < now() - ($4 || ' days')::interval)
           INSERT INTO search_log (query, result_count, source)
           VALUES ($1, $2, $3)
           RETURNING id`,
          [clean, resultCount, source, String(RETENTION_DAYS)],
        )) as unknown as Array<{ id: number | string }>;
        searchLogId = rows[0]?.id ? Number(rows[0].id) : null;
      }
    }

    if (searchLogId) {
      await recordFunnelEvent(sql, {
        funnelId,
        searchLogId,
        stage: 'search',
        meta: {
          source,
          resultCount,
          ...(detectedCategory ? { category: detectedCategory } : {}),
        },
      });
    }

    return { searchLogId, funnelId };
  } catch (error) {
    console.error('Search log failed', error instanceof Error ? error.message : 'unknown error');
    return { searchLogId: null, funnelId: null };
  }
}

export async function logSearch(
  query: string,
  resultCount: number,
  source: 'web' | 'agent',
  detectedCategory?: string | null,
): Promise<number | null> {
  const { searchLogId } = await logSearchWithFunnel(query, resultCount, source, detectedCategory);
  return searchLogId;
}

export async function recordSearchInteraction(input: {
  searchLogId: number;
  type: 'click' | 'profile_view' | 'select' | 'outreach';
  creatorPublicId?: string;
  funnelId?: string | null;
  campaignPublicId?: string | null;
}): Promise<boolean> {
  if (!isDatabaseConfigured() || !Number.isInteger(input.searchLogId) || input.searchLogId <= 0) {
    return false;
  }
  try {
    const sql = getDatabase();
    let funnelId = normalizeFunnelId(input.funnelId);
    if (!funnelId) {
      try {
        const [row] = (await sql.query(
          `SELECT funnel_id FROM search_log WHERE id = $1 LIMIT 1`,
          [input.searchLogId],
        )) as unknown as Array<{ funnel_id?: string | null }>;
        funnelId = normalizeFunnelId(row?.funnel_id);
      } catch {
        // Fallback vor Migration 035
      }
    }

    if (
      (input.type === 'click' || input.type === 'profile_view')
      && input.creatorPublicId
      && /^UGC-[A-F0-9]{10}$/.test(input.creatorPublicId)
    ) {
      await sql.query(
        `UPDATE search_log
         SET clicked_creator_ids = CASE
           WHEN jsonb_array_length(COALESCE(clicked_creator_ids, '[]'::jsonb)) >= 20 THEN clicked_creator_ids
           ELSE COALESCE(clicked_creator_ids, '[]'::jsonb) || to_jsonb($2::text)
         END
         WHERE id = $1`,
        [input.searchLogId, input.creatorPublicId],
      );
      if (funnelId) {
        await recordFunnelEvent(sql, {
          funnelId,
          searchLogId: input.searchLogId,
          stage: 'profile_view',
          meta: { creatorPublicId: input.creatorPublicId },
        });
      }
      return true;
    }

    if (input.type === 'select' && input.creatorPublicId && /^UGC-[A-F0-9]{10}$/.test(input.creatorPublicId)) {
      try {
        await sql.query(
          `UPDATE search_log
           SET selected_creator_ids = CASE
             WHEN jsonb_array_length(COALESCE(selected_creator_ids, '[]'::jsonb)) >= 20 THEN selected_creator_ids
             ELSE COALESCE(selected_creator_ids, '[]'::jsonb) || to_jsonb($2::text)
           END
           WHERE id = $1`,
          [input.searchLogId, input.creatorPublicId],
        );
      } catch (err: any) {
        if (err?.code !== '42703') throw err;
        // Fallback vor Migration 035
        await sql.query(
          `UPDATE search_log
           SET clicked_creator_ids = CASE
             WHEN jsonb_array_length(COALESCE(clicked_creator_ids, '[]'::jsonb)) >= 20 THEN clicked_creator_ids
             ELSE COALESCE(clicked_creator_ids, '[]'::jsonb) || to_jsonb($2::text)
           END
           WHERE id = $1`,
          [input.searchLogId, input.creatorPublicId],
        );
      }
      if (funnelId) {
        await recordFunnelEvent(sql, {
          funnelId,
          searchLogId: input.searchLogId,
          stage: 'creator_select',
          meta: { creatorPublicId: input.creatorPublicId },
        });
      }
      return true;
    }

    if (input.type === 'outreach') {
      const cleanCampaignPublicId =
        typeof input.campaignPublicId === 'string' && /^CMP-[A-F0-9]{8}$/.test(input.campaignPublicId.trim())
          ? input.campaignPublicId.trim()
          : null;
      try {
        await sql.query(
          `UPDATE search_log
           SET requested_outreach = true,
               campaign_public_id = COALESCE(campaign_public_id, $2)
           WHERE id = $1`,
          [input.searchLogId, cleanCampaignPublicId],
        );
      } catch (err: any) {
        if (err?.code !== '42703') throw err;
        await sql.query(
          `UPDATE search_log
           SET requested_outreach = true
           WHERE id = $1`,
          [input.searchLogId],
        );
      }
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
