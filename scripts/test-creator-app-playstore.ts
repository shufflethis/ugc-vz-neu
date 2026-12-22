import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { NextRequest } from 'next/server';
import { getDatabase } from '../app/lib/database';
import { CREATOR_SESSION_COOKIE, signSession } from '../app/lib/creator-session';
import { loadCreatorProfile } from '../app/lib/creator-profile';
import { listCreatorCampaigns } from '../app/lib/brand-workspace';
import {
  buildAssetlinksPayload,
  extractSharedClipUrl,
  parseAssetlinksFingerprints,
} from '../app/lib/creator-app-share';
import { GET as getAssetlinks } from '../app/.well-known/assetlinks.json/route';
import {
  GET as getDeletePreview,
  POST as postDeleteAccount,
} from '../app/api/creator/account/delete/route';

async function main() {
  // 1. Android Share Target URL-Extraktion & Sicherheit
  const tiktokFromText = extractSharedClipUrl({
    text: 'Schau dir mein Video an: https://vm.tiktok.com/ZNe987654/!',
    title: 'Mein TikTok Clip',
  });
  assert.ok(tiktokFromText, 'TikTok-Link im text-Feld muss erkannt werden');
  assert.equal(tiktokFromText.url, 'https://vm.tiktok.com/ZNe987654/');
  assert.equal(tiktokFromText.platform, 'tiktok');
  assert.equal(tiktokFromText.title, 'Mein TikTok Clip');

  const igDirect = extractSharedClipUrl({
    url: 'https://www.instagram.com/reel/C1234567890/',
  });
  assert.equal(igDirect?.platform, 'instagram');

  assert.equal(extractSharedClipUrl({ url: 'javascript:alert(1)' }), null);
  assert.equal(extractSharedClipUrl({ url: 'http://insecure.example.com/clip' }), null);
  assert.equal(extractSharedClipUrl({ text: 'Kein Link enthalten' }), null);

  // 2. Digital Asset Links Helper & Route
  const validFp = 'AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99';
  assert.deepEqual(
    parseAssetlinksFingerprints(`  ${validFp.toLowerCase()} , invalid-fp , ${validFp} `),
    [validFp],
  );
  const built = buildAssetlinksPayload({
    packageName: 'de.ugcvz.creator',
    fingerprintsRaw: validFp,
  });
  assert.equal(built.length, 1);
  assert.equal(built[0].target.package_name, 'de.ugcvz.creator');
  assert.deepEqual(built[0].target.sha256_cert_fingerprints, [validFp]);

  delete process.env.ANDROID_ASSETLINKS_SHA256_FINGERPRINTS;
  const unconfiguredRes = await getAssetlinks();
  assert.equal(unconfiguredRes.status, 200);
  assert.equal(unconfiguredRes.headers.get('x-assetlinks-status'), 'unconfigured');
  assert.deepEqual(await unconfiguredRes.json(), []);

  process.env.ANDROID_APP_PACKAGE_NAME = 'de.ugcvz.creator';
  process.env.ANDROID_ASSETLINKS_SHA256_FINGERPRINTS = validFp;
  const configuredRes = await getAssetlinks();
  assert.equal(configuredRes.status, 200);
  assert.equal(configuredRes.headers.get('x-assetlinks-status'), 'configured');
  const configuredJson = await configuredRes.json();
  assert.equal(configuredJson[0].target.package_name, 'de.ugcvz.creator');

  // 3. Statische Play-Store-App-Artefakte pruefen
  const manifest = JSON.parse(await readFile('public/konto/manifest.webmanifest', 'utf8'));
  assert.equal(manifest.start_url, '/konto/app');
  assert.equal(manifest.scope, '/konto');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.share_target?.action, '/konto/app');
  assert.ok(manifest.icons.some((i: { purpose?: string }) => i.purpose === 'maskable'));

  const swSource = await readFile('public/konto/sw.js', 'utf8');
  assert.ok(swSource.includes('/konto/offline'), 'SW muss Offline-Seite precachen');
  assert.ok(swSource.includes("startsWith('/api/')"), 'SW darf API-Routen niemals cachen');

  const twaManifest = JSON.parse(await readFile('android-twa/twa-manifest.json', 'utf8'));
  assert.equal(twaManifest.packageId, 'de.ugcvz.creator');
  assert.equal(twaManifest.webManifestUrl, 'https://ugc-vz.de/konto/manifest.webmanifest');
  assert.equal(twaManifest.startUrl, '/konto/app');

  const campaignsUi = await readFile('app/konto/kampagnen/CreatorCampaignsClient.tsx', 'utf8');
  assert.ok(campaignsUi.includes('sub.reviewNote'), 'CreatorCampaignsClient muss reviewNote anzeigen');

  // 4. PGlite End-to-End-Test: Konto-Loeschung (ohne vs. mit Finanzbelegen)
  process.env.DATABASE_URL = 'postgres://test:test@playstore-app.invalid/test';
  process.env.CREATOR_SESSION_SECRET = 'local-playstore-app-test-secret';

  const db = new PGlite();
  const client = getDatabase();
  Object.defineProperty(client, 'query', {
    value: async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows,
  });

  try {
    for (const migration of [
      '001_creator_platform',
      '002_creator_registration',
      '006_creator_profile_edits',
      '007_social_avatars',
      '012_search_log',
      '017_brand_workspace',
      '018_campaign_tkp_platforms_and_oauth',
      '019_otp_codes_briefing_and_reports',
      '021_creator_ai_profiles',
      '023_creator_taxonomy_and_consent',
      '024_payments_wallets_and_tax',
      '026_fixed_escrow_and_affiliate',
      '027_retainer_messages_and_high_risk',
      '028_creator_steckbrief',
      '029_b2b_linkedin_creators',
      '030_submission_ai_disclosure',
      '031_campaign_payout_caps_and_cutoff',
    ]) {
      const sql = await readFile(`db/migrations/${migration}.sql`, 'utf8');
      await db.exec(sql.replace('CREATE EXTENSION IF NOT EXISTS pgcrypto;', ''));
    }

    await db.exec(`
      INSERT INTO creator_profiles (id, public_id, display_name, legal_name, city, topics, rate_text, status)
      VALUES
        (gen_random_uuid(), 'UGC-DELFREE001', 'Lena Ohne Geld', 'Lena Muster', 'Berlin', 'Beauty', '150 €', 'active'),
        (gen_random_uuid(), 'UGC-DELTAX0002', 'Max Mit Gutschrift', 'Max Steuer', 'München', 'Tech', '250 €', 'active');
    `);

    const { rows: [creatorFree] } = await db.query<{ id: string }>(
      "SELECT id FROM creator_profiles WHERE public_id = 'UGC-DELFREE001'",
    );
    const { rows: [creatorTax] } = await db.query<{ id: string }>(
      "SELECT id FROM creator_profiles WHERE public_id = 'UGC-DELTAX0002'",
    );

    await db.query(
      `INSERT INTO creator_private_contacts (creator_id, email)
       VALUES ($1, 'lena@test.de'), ($2, 'max@test.de')`,
      [creatorFree.id, creatorTax.id],
    );
    await db.query(
      `INSERT INTO creator_social_accounts (creator_id, platform, handle, url)
       VALUES ($1, 'tiktok', 'lena', 'https://www.tiktok.com/@lena'),
              ($2, 'tiktok', 'max', 'https://www.tiktok.com/@max')`,
      [creatorFree.id, creatorTax.id],
    );
    await db.query(
      `INSERT INTO creator_registration_submissions (email, token_hash, payload, expires_at)
       VALUES ('lena@test.de', 'hash-lena-1', '{"name":"Lena"}'::jsonb, now() + interval '1 day'),
              ('max@test.de', 'hash-max-2', '{"name":"Max"}'::jsonb, now() + interval '1 day')`,
    );

    // Korrekturhinweis (reviewNote) End-to-End ueber listCreatorCampaigns pruefen
    const { rows: [brand] } = await db.query<{ id: string }>(
      `INSERT INTO brand_accounts (email, company_name, contact_name)
       VALUES ('brand@test.de', 'Test Brand GmbH', 'Anna Brand')
       RETURNING id`,
    );
    const { rows: [camp] } = await db.query<{ id: string }>(
      `INSERT INTO brand_campaigns (brand_id, public_id, title, brand_display_name, visibility, status)
       VALUES ($1, 'CMP-AABBCC11', 'Sommer Kampagne', 'Test Brand', 'open', 'active')
       RETURNING id`,
      [brand.id],
    );
    const { rows: [appRow] } = await db.query<{ id: string }>(
      `INSERT INTO brand_campaign_applications (campaign_id, creator_id, source, status)
       VALUES ($1, $2, 'applied', 'delivered')
       RETURNING id`,
      [camp.id, creatorFree.id],
    );
    await db.query(
      `INSERT INTO brand_campaign_submissions (campaign_id, application_id, creator_id, platform, content_url, title, status, review_note)
       VALUES ($1, $2, $3, 'tiktok', 'https://www.tiktok.com/@lena/video/123', 'Clip 1', 'revision_requested', 'Bitte Logo in den ersten 3 Sekunden zeigen.')`,
      [camp.id, appRow.id, creatorFree.id],
    );
    const listed = await listCreatorCampaigns(client, creatorFree.id);
    assert.equal(listed.myCampaigns.length, 1);
    assert.equal(
      listed.myCampaigns[0].submissions[0]?.reviewNote,
      'Bitte Logo in den ersten 3 Sekunden zeigen.',
      'Korrekturhinweis der Marke muss ueber listCreatorCampaigns im Creator-Konto ankommen',
    );

    // Finanzbelege fuer creatorTax (Auszahlung + Gutschrift + Steuerprofil + Guthaben)
    await db.query(
      `INSERT INTO creator_balances (creator_id, pending_cents, available_cents, paid_out_cents)
       VALUES ($1, 0, 5000, 15000)`,
      [creatorTax.id],
    );
    await db.query(
      `INSERT INTO creator_tax_profiles (creator_id, legal_name, country, small_business, city)
       VALUES ($1, 'Max Steuer', 'DE', true, 'München')`,
      [creatorTax.id],
    );
    const { rows: [payout] } = await db.query<{ id: string }>(
      `INSERT INTO creator_payouts (creator_id, amount_cents, net_payout_cents, status)
       VALUES ($1, 15000, 15000, 'paid')
       RETURNING id`,
      [creatorTax.id],
    );
    await db.query(
      `INSERT INTO credit_notes (number, creator_id, payout_id, period, net_cents, vat_rate_type, vat_cents, gross_cents)
       VALUES ('GS-2026-0001', $1, $2, '2026-12', 15000, '0', 0, 15000)`,
      [creatorTax.id, payout.id],
    );

    // --- Test A: Creator OHNE Finanzdaten -> Hard Delete ---
    const freeCookie = `${CREATOR_SESSION_COOKIE}=${signSession(creatorFree.id)}`;
    const freePreviewRes = await getDeletePreview(
      new NextRequest('https://ugc-vz.de/api/creator/account/delete', {
        headers: { cookie: freeCookie },
      }),
    );
    assert.equal(freePreviewRes.status, 200);
    const freePreview = await freePreviewRes.json();
    assert.equal(freePreview.preview.mode, 'hard_delete');
    assert.equal(freePreview.preview.hasRetentionObligation, false);

    const wrongConfirmRes = await postDeleteAccount(
      new NextRequest('https://ugc-vz.de/api/creator/account/delete', {
        method: 'POST',
        headers: {
          origin: 'https://ugc-vz.de',
          cookie: freeCookie,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ confirm: 'FALSCH' }),
      }),
    );
    assert.equal(wrongConfirmRes.status, 400);

    const freeDeleteRes = await postDeleteAccount(
      new NextRequest('https://ugc-vz.de/api/creator/account/delete', {
        method: 'POST',
        headers: {
          origin: 'https://ugc-vz.de',
          cookie: freeCookie,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ confirm: 'LOESCHEN' }),
      }),
    );
    assert.equal(freeDeleteRes.status, 200);
    const freeDeleted = await freeDeleteRes.json();
    assert.equal(freeDeleted.mode, 'hard_delete');

    const freeProfileAfter = await db.query('SELECT id FROM creator_profiles WHERE id = $1', [creatorFree.id]);
    assert.equal(freeProfileAfter.rows.length, 0, 'Creator ohne Finanzdaten muss komplett geloescht sein');
    const freeSubsAfter = await db.query(
      "SELECT id FROM creator_registration_submissions WHERE email = 'lena@test.de'",
    );
    assert.equal(freeSubsAfter.rows.length, 0);

    // --- Test B: Creator MIT Gutschrift/Auszahlung -> Anonymisieren & Finanzbelege behalten ---
    const taxCookie = `${CREATOR_SESSION_COOKIE}=${signSession(creatorTax.id)}`;
    const taxPreviewRes = await getDeletePreview(
      new NextRequest('https://ugc-vz.de/api/creator/account/delete', {
        headers: { cookie: taxCookie },
      }),
    );
    assert.equal(taxPreviewRes.status, 200);
    const taxPreview = await taxPreviewRes.json();
    assert.equal(taxPreview.preview.mode, 'anonymize_retain_tax');
    assert.equal(taxPreview.preview.hasRetentionObligation, true);
    assert.equal(taxPreview.preview.hasOpenBalance, true);
    assert.equal(taxPreview.preview.financialRecords.creditNotesCount, 1);
    assert.equal(taxPreview.preview.financialRecords.payoutsCount, 1);

    const taxDeleteRes = await postDeleteAccount(
      new NextRequest('https://ugc-vz.de/api/creator/account/delete', {
        method: 'POST',
        headers: {
          origin: 'https://ugc-vz.de',
          cookie: taxCookie,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ confirm: 'löschen' }),
      }),
    );
    assert.equal(taxDeleteRes.status, 200);
    const taxDeleted = await taxDeleteRes.json();
    assert.equal(taxDeleted.mode, 'anonymize_retain_tax');
    assert.equal(taxDeleted.hasRetentionObligation, true);

    // Profil ist archiviert & anonymisiert
    const { rows: [archivedProfile] } = await db.query<{
      status: string;
      display_name: string;
      legal_name: string | null;
      city: string | null;
    }>('SELECT status, display_name, legal_name, city FROM creator_profiles WHERE id = $1', [creatorTax.id]);
    assert.equal(archivedProfile.status, 'archived');
    assert.equal(archivedProfile.display_name, 'Gelöschtes Konto');
    assert.equal(archivedProfile.legal_name, null);
    assert.equal(archivedProfile.city, null);

    // Kontakte, Socials und Submissions sind weg
    assert.equal(
      (await db.query('SELECT creator_id FROM creator_private_contacts WHERE creator_id = $1', [creatorTax.id])).rows.length,
      0,
    );
    assert.equal(
      (await db.query('SELECT id FROM creator_social_accounts WHERE creator_id = $1', [creatorTax.id])).rows.length,
      0,
    );
    assert.equal(
      (await db.query("SELECT id FROM creator_registration_submissions WHERE email = 'max@test.de'")).rows.length,
      0,
    );

    // Altes Session-Cookie funktioniert nicht mehr
    assert.equal(await loadCreatorProfile(client, creatorTax.id), null);
    const secondPreviewRes = await getDeletePreview(
      new NextRequest('https://ugc-vz.de/api/creator/account/delete', {
        headers: { cookie: taxCookie },
      }),
    );
    assert.equal(secondPreviewRes.status, 404);

    // Steuerlich aufbewahrungspflichtige Belege (§ 147 AO / § 257 HGB) sind 100 % erhalten!
    assert.equal(
      (await db.query('SELECT id FROM credit_notes WHERE creator_id = $1', [creatorTax.id])).rows.length,
      1,
      'Gutschriften duerfen beim Kontoloeschen NICHT per Cascade verschwinden',
    );
    assert.equal(
      (await db.query('SELECT id FROM creator_payouts WHERE creator_id = $1', [creatorTax.id])).rows.length,
      1,
      'Auszahlungen duerfen beim Kontoloeschen NICHT per Cascade verschwinden',
    );
    assert.equal(
      (await db.query('SELECT creator_id FROM creator_tax_profiles WHERE creator_id = $1', [creatorTax.id])).rows.length,
      1,
      'Steuerprofil fuer DAC7/Belegnachweis muss erhalten bleiben',
    );
  } finally {
    await db.close();
  }

  console.log(
    'OK: Play-Store Creator App (Share Target, Asset Links, Manifest/SW/TWA, reviewNote, Konto-Loeschung mit & ohne Finanzbelege)',
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
