import type { NeonQueryFunction } from '@neondatabase/serverless';

export type CreatorDeletionMode = 'hard_delete' | 'anonymize_retain_tax';

export interface CreatorFinancialRetentionSummary {
  payoutsCount: number;
  openPayoutsCount: number;
  creditNotesCount: number;
  settlementsCount: number;
  affiliateConversionsCount: number;
  pendingCents: number;
  availableCents: number;
  paidOutCents: number;
}

export interface CreatorDeletionPreview {
  creatorId: string;
  publicId: string;
  displayName: string;
  email: string | null;
  status: string;
  mode: CreatorDeletionMode;
  hasRetentionObligation: boolean;
  hasOpenBalance: boolean;
  financialRecords: CreatorFinancialRetentionSummary;
}

export interface CreatorDeletionResult {
  mode: CreatorDeletionMode;
  deletedAt: string;
  preview: CreatorDeletionPreview;
}

const isMissingTableOrColumn = (err: unknown): boolean => {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: string }).code;
  return code === '42P01' || code === '42703';
};

async function safeQuery<T = Record<string, unknown>>(
  sql: NeonQueryFunction<false, false>,
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  try {
    return (await sql.query(text, params)) as unknown as T[];
  } catch (err) {
    if (isMissingTableOrColumn(err)) return [];
    throw err;
  }
}

export async function inspectCreatorFinancialRetention(
  sql: NeonQueryFunction<false, false>,
  creatorId: string,
): Promise<CreatorFinancialRetentionSummary> {
  const [payoutRow] = await safeQuery<{ total: number; open_count: number }>(
    sql,
    `SELECT
       count(*)::int AS total,
       count(*) FILTER (WHERE status IN ('requested', 'processing'))::int AS open_count
     FROM creator_payouts
     WHERE creator_id = $1`,
    [creatorId],
  );
  const [creditNoteRow] = await safeQuery<{ total: number }>(
    sql,
    `SELECT count(*)::int AS total FROM credit_notes WHERE creator_id = $1`,
    [creatorId],
  );
  const [settlementRow] = await safeQuery<{ total: number }>(
    sql,
    `SELECT count(*)::int AS total FROM submission_settlements WHERE creator_id = $1`,
    [creatorId],
  );
  const [affiliateRow] = await safeQuery<{ total: number }>(
    sql,
    `SELECT count(*)::int AS total FROM affiliate_conversions WHERE creator_id = $1`,
    [creatorId],
  );
  const [balanceRow] = await safeQuery<{
    pending_cents: string | number;
    available_cents: string | number;
    paid_out_cents: string | number;
  }>(
    sql,
    `SELECT pending_cents, available_cents, paid_out_cents
     FROM creator_balances
     WHERE creator_id = $1
     LIMIT 1`,
    [creatorId],
  );

  return {
    payoutsCount: Number(payoutRow?.total || 0),
    openPayoutsCount: Number(payoutRow?.open_count || 0),
    creditNotesCount: Number(creditNoteRow?.total || 0),
    settlementsCount: Number(settlementRow?.total || 0),
    affiliateConversionsCount: Number(affiliateRow?.total || 0),
    pendingCents: Number(balanceRow?.pending_cents || 0),
    availableCents: Number(balanceRow?.available_cents || 0),
    paidOutCents: Number(balanceRow?.paid_out_cents || 0),
  };
}

export function determineDeletionMode(
  financialRecords: CreatorFinancialRetentionSummary,
): { mode: CreatorDeletionMode; hasRetentionObligation: boolean; hasOpenBalance: boolean } {
  const hasOpenBalance =
    financialRecords.pendingCents > 0
    || financialRecords.availableCents > 0
    || financialRecords.openPayoutsCount > 0;

  const hasRetentionObligation =
    hasOpenBalance
    || financialRecords.payoutsCount > 0
    || financialRecords.creditNotesCount > 0
    || financialRecords.settlementsCount > 0
    || financialRecords.affiliateConversionsCount > 0
    || financialRecords.paidOutCents > 0;

  return {
    mode: hasRetentionObligation ? 'anonymize_retain_tax' : 'hard_delete',
    hasRetentionObligation,
    hasOpenBalance,
  };
}

export async function inspectCreatorDeletion(
  sql: NeonQueryFunction<false, false>,
  creatorId: string,
): Promise<CreatorDeletionPreview | null> {
  const [profile] = (await sql.query(
    `SELECT p.id, p.public_id, p.display_name, p.status, c.email
     FROM creator_profiles p
     LEFT JOIN creator_private_contacts c ON c.creator_id = p.id
     WHERE p.id = $1 AND p.status <> 'archived'
     LIMIT 1`,
    [creatorId],
  )) as unknown as Array<{
    id: string;
    public_id: string;
    display_name: string;
    status: string;
    email: string | null;
  }>;

  if (!profile) return null;

  const financialRecords = await inspectCreatorFinancialRetention(sql, creatorId);
  const { mode, hasRetentionObligation, hasOpenBalance } = determineDeletionMode(financialRecords);

  return {
    creatorId: String(profile.id),
    publicId: String(profile.public_id),
    displayName: String(profile.display_name || ''),
    email: profile.email ? String(profile.email) : null,
    status: String(profile.status),
    mode,
    hasRetentionObligation,
    hasOpenBalance,
    financialRecords,
  };
}

/**
 * Fuehrt die Creator-Kontoloeschung rechts- und Play-Store-konform aus:
 * - Ohne Finanz-/Abrechnungsdaten: vollstaendiger harter DELETE (wie DSGVO-Skript).
 * - Mit Gutschriften, Auszahlungen, Settlements, Affiliate-Conversions oder Saldo:
 *   sofortige Anonymisierung + Sperrung (status = 'archived', Kontakt-/Social-/OAuth-Daten
 *   geloescht), ohne die nach § 147 AO / § 257 HGB aufbewahrungspflichtigen Finanzbelege
 *   per ON DELETE CASCADE zu zerstoeren.
 */
export async function executeCreatorDeletion(
  sql: NeonQueryFunction<false, false>,
  creatorId: string,
): Promise<CreatorDeletionResult | null> {
  const preview = await inspectCreatorDeletion(sql, creatorId);
  if (!preview) return null;

  const deletedAt = new Date().toISOString();

  // Gemeinsame Bereinigung ausserhalb der Kaskade
  await safeQuery(
    sql,
    `UPDATE lead_creator_matches
     SET creator_snapshot = jsonb_build_object('deleted', true, 'public_id', creator_public_id)
     WHERE creator_id = $1`,
    [creatorId],
  );
  await safeQuery(
    sql,
    `UPDATE email_events SET metadata = '{}'::jsonb WHERE creator_id = $1`,
    [creatorId],
  );
  if (preview.email) {
    await safeQuery(
      sql,
      `DELETE FROM creator_registration_submissions WHERE lower(email) = lower($1)`,
      [preview.email],
    );
  }

  if (preview.mode === 'hard_delete') {
    await sql.query(`DELETE FROM creator_profiles WHERE id = $1`, [creatorId]);
    return { mode: 'hard_delete', deletedAt, preview };
  }

  // Anonymisierung + dauerhafte Sperrung unter Erhalt der steuerlichen Belege
  await sql.query(
    `UPDATE creator_profiles
     SET status = 'archived',
         display_name = 'Gelöschtes Konto',
         legal_name = NULL,
         stage_name = NULL,
         birth_year = NULL,
         gender = NULL,
         city = NULL,
         height_cm = NULL,
         special_traits = NULL,
         experience_since = NULL,
         industries = NULL,
         topics = NULL,
         skin_type = NULL,
         pet_context = NULL,
         children_context = NULL,
         preferred_content = NULL,
         equipment = NULL,
         rate_text = NULL,
         reach_text = NULL,
         total_reach = 0,
         profile_image_url = NULL,
         profile_quality_score = 0,
         updated_at = now()
     WHERE id = $1`,
    [creatorId],
  );

  // Optionale Spalten aus spaeteren Migrationen (023, 028, 029) ebenfalls bereinigen
  await safeQuery(
    sql,
    `UPDATE creator_profiles
     SET primary_category = NULL,
         secondary_categories = '{}',
         suggested_categories = '[]'::jsonb,
         categories_confirmed_at = NULL
     WHERE id = $1`,
    [creatorId],
  );
  await safeQuery(
    sql,
    `UPDATE creator_profiles
     SET public_steckbrief_enabled = false,
         steckbrief_motto = NULL,
         steckbrief_groups = '{}'
     WHERE id = $1`,
    [creatorId],
  );
  await safeQuery(
    sql,
    `UPDATE creator_profiles
     SET is_b2b_creator = false,
         b2b_role = NULL,
         b2b_icp_audience = NULL,
         linkedin_post_rate_eur = NULL,
         linkedin_followers = NULL
     WHERE id = $1`,
    [creatorId],
  );

  // Alle personenbezogenen Profil-, Kontakt-, Login- und Social-/OAuth-Tabellen loeschen
  const tablesToPurge = [
    'creator_private_contacts',
    'creator_verification_tokens',
    'creator_social_accounts',
    'creator_portfolio_items',
    'creator_social_avatars',
    'creator_profile_edits',
    'creator_ai_profiles',
    'creator_search_index',
    'consent_events',
    'mcp_creator_event_seen',
    'mcp_event_deliveries',
  ];
  for (const table of tablesToPurge) {
    await safeQuery(sql, `DELETE FROM ${table} WHERE creator_id = $1`, [creatorId]);
  }

  return { mode: 'anonymize_retain_tax', deletedAt, preview };
}
