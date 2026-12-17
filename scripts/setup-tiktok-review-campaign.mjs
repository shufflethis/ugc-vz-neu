#!/usr/bin/env node
/**
 * Legt eine rein interne, nicht oeffentliche TikTok Pay-per-View Testkampagne
 * (0 EUR Budget, ohne echte Auszahlung) exklusiv fuer ein Creator-Konto an.
 *
 * Aufruf:
 *   npm run tiktok:setup-review-campaign -- --email=dein-konto@example.de
 *   oder ueber Umgebungsvariable TIKTOK_OAUTH_PREVIEW_EMAILS (nimmt erste E-Mail)
 */
import { neon } from '@neondatabase/serverless';
import { ensureInternalTikTokReviewCampaign } from '../app/lib/tiktok-review-campaign.ts';

function readArg(flag) {
  const prefix = `--${flag}=`;
  const found = process.argv.find((arg) => arg.startsWith(prefix));
  if (found) return found.slice(prefix.length).trim();
  const idx = process.argv.indexOf(`--${flag}`);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1].trim();
  return '';
}

const connectionString =
  process.env.DATABASE_URL_UNPOOLED
  || process.env.POSTGRES_URL_NON_POOLING
  || process.env.DATABASE_URL;

if (!connectionString) {
  console.error('Fehler: DATABASE_URL_UNPOOLED oder DATABASE_URL ist nicht gesetzt.');
  process.exit(1);
}

const emailArg =
  readArg('email')
  || (process.env.TIKTOK_OAUTH_PREVIEW_EMAILS || process.env.TIKTOK_OAUTH_PREVIEW_EMAIL || '')
    .split(/[\s,;]+/)
    .map((entry) => entry.trim())
    .find((entry) => entry.includes('@'))
  || '';

if (!emailArg || !emailArg.includes('@')) {
  console.error('Bitte E-Mail deines Creator-Kontos angeben: --email=dein-konto@example.de');
  process.exit(1);
}

const sql = neon(connectionString);

const [creator] = await sql.query(
  `SELECT p.id, p.public_id, COALESCE(NULLIF(p.display_name, ''), p.legal_name, 'Creator') AS name, c.email
   FROM creator_profiles p
   JOIN creator_private_contacts c ON c.creator_id = p.id
   WHERE lower(c.email) = lower($1)
   LIMIT 1`,
  [emailArg],
);

if (!creator) {
  console.error(`Kein Creator-Konto mit E-Mail "${emailArg}" gefunden.`);
  process.exit(1);
}

const campaign = await ensureInternalTikTokReviewCampaign(sql, String(creator.id));

console.log(JSON.stringify({
  ok: true,
  created: campaign.created,
  creatorPublicId: creator.public_id,
  creatorEmail: creator.email,
  campaignPublicId: campaign.publicId,
  campaignTitle: campaign.title,
  visibility: 'invite_only',
  compensationModel: 'tkp',
  totalBudgetEur: 0,
  tkpEurCents: 0,
  url: 'https://ugc-vz.de/konto/kampagnen',
}, null, 2));
