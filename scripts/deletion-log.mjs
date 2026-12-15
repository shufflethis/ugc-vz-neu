// Haengt eine DSGVO-Loeschung an das Loeschprotokoll an (Art. 5 Abs. 2 DSGVO).
// Das Protokoll liegt bewusst ausserhalb von Git und enthaelt keine Klartext-PII:
// nur interne IDs und den SHA-256 der kleingeschriebenen E-Mail.
// Pfad: DSGVO_LOG_PATH oder ~/dsgvo/ugc-vz-loeschprotokoll.md
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const DEFAULT_LOG_PATH = join(homedir(), 'dsgvo', 'ugc-vz-loeschprotokoll.md');

const HEADER = `# UGC VZ – Löschprotokoll (Art. 17 / Art. 5 Abs. 2 DSGVO)

Nach jedem Restore der Neon-DB alle Einträge erneut löschen, deren Löschdatum
nach dem Restore-Zeitpunkt liegt (\`npm run db:delete-creator -- <email> --apply\`).
E-Mail zur creator_id: \`SELECT email FROM creator_private_contacts WHERE creator_id = '<id>';\`

## Einträge

| Datum | Eingang | creator_id | public_id | E-Mail SHA-256 | Umfang | Durchgeführt | Bestätigung |
|---|---|---|---|---|---|---|---|
`;

export function hashEmail(email) {
  return createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

const cell = (v) => String(v ?? '–').replace(/\|/g, '/').replace(/\s+/g, ' ').trim() || '–';

export function appendDeletionLog({
  email, creatorId, publicId, scope, note, path = process.env.DSGVO_LOG_PATH || DEFAULT_LOG_PATH, now = new Date(),
}) {
  if (!existsSync(path)) {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    writeFileSync(path, HEADER, { mode: 0o600 });
  }
  const row = [
    now.toISOString().slice(0, 10),
    note,
    creatorId,
    publicId,
    hashEmail(email),
    scope,
    `db:delete-creator --apply ${now.toISOString()}; live-404 prüfen`,
    'offen',
  ].map(cell).join(' | ');
  appendFileSync(path, `| ${row} |\n`);
  return path;
}
