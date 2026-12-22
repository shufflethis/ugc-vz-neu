import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { CollabStore } from '../../app/lib/collaborations/store';
import { campaignSchema } from '../../app/lib/collaborations/security';
import { draft } from './draft';
import { simulate } from './simulation';

async function main() {
  const row = { creator: 'A', clicks: 250_000, day: '2027-01-20', verified: true };
  for (const [clicks, cents] of [[0, 0], [999, 0], [1000, 200], [249999, 49800], [250000, 50000], [900000, 50000]]) {
    assert.equal(simulate([{ ...row, clicks }]).needed, cents);
  }
  assert.equal(simulate([{ ...row, verified: false }, { ...row, day: '2027-01-21' }]).needed, 0);
  assert.equal(simulate([row, row]).needed, 50_000);
  assert.equal(simulate([{ ...row, clicks: 400 }, { ...row, clicks: 600 }]).needed, 200);
  assert.throws(() => simulate([{ ...row, clicks: -1 }]));
  assert.throws(() => simulate([{ ...row, day: '2026-11-31' }]));
  const three = ['A', 'B', 'C'].map(creator => ({ ...row, creator }));
  assert.equal(simulate(three).available, 127_500);
  assert.equal(simulate(three).blocked, true);
  assert.equal(simulate(three, 0).blocked, false);
  assert.equal(simulate(three, 0, 1).blocked, true);
  assert.equal(simulate([...three, { ...row, creator: 'D', clicks: 1000 }], 0).blocked, true);
  assert.equal(draft.state, 'draft');
  assert.equal(campaignSchema.safeParse({ ...draft, state: 'live' }).success, false);
  const db = new PGlite();
  try {
    await db.exec('CREATE TABLE schema_migrations(version text PRIMARY KEY); CREATE TABLE creator_profiles(id uuid PRIMARY KEY)');
    await db.exec(await readFile('db/migrations/013_collaborations.sql', 'utf8'));
    const store = new CollabStore(async <T>(text: string, values?: unknown[]) =>
      (await db.query<T>(text, values)).rows);
    assert.ok(await store.saveCampaign(draft));
    assert.equal(await store.saveCampaign(draft), null);
    const saved = await store.campaign(draft.slug);
    assert.equal(saved?.state, 'draft');
    assert.deepEqual(saved?.content, draft.content);
    assert.deepEqual(await store.query('SELECT approved_at, published_content FROM collab_campaigns'),
      [{ approved_at: null, published_content: null }]);
    assert.deepEqual(await store.query('SELECT id FROM collab_invitations'), []);
    assert.deepEqual(await store.query('SELECT id FROM collab_memberships'), []);
    console.log('PASS Nebelkind: private draft, no duplicates, no invitations, cutoff, verification, caps and fee scenarios.');
  } finally { await db.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
