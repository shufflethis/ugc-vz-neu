import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import zlib from 'node:zlib';
import { PGlite } from '@electric-sql/pglite';
import { NextRequest } from 'next/server';
import { getDatabase } from '../app/lib/database';
import { signSession, CREATOR_SESSION_COOKIE } from '../app/lib/creator-session';
import {
  deriveSteckbriefGroups,
  loadPublicSteckbrief,
  normalizeSteckbriefGroups,
} from '../app/lib/creator-steckbrief';
import { extractPdfSignals, isPdfBuffer } from '../app/lib/pdf-extract';
import { autofillCreatorSteckbrief } from '../app/lib/creator-autofill';
import { POST as postCreatorSteckbrief } from '../app/api/creator/steckbrief/route';
import { POST as postCreatorAutofill } from '../app/api/creators/autofill/route';
import { POST as postSearch } from '../app/api/search/route';

function buildSyntheticPdf(textLines: string[], uriLinks: string[]): Buffer {
  const streamText = [
    'BT',
    '/F1 12 Tf',
    ...textLines.map((line) => `(${line.replace(/[()\\]/g, '')}) Tj`),
    'ET',
  ].join('\n');
  const compressed = zlib.deflateSync(Buffer.from(streamText, 'latin1'));
  const uriAnnotations = uriLinks.map((u, idx) => `${idx + 10} 0 obj\n<< /Type /Annot /Subtype /Link /A << /S /URI /URI (${u}) >> >>\nendobj`).join('\n');

  const header = Buffer.from(
    `%PDF-1.4\n1 0 obj\n<< /Type /Page >>\nendobj\n2 0 obj\n<< /Filter /FlateDecode /Length ${compressed.length} >>\nstream\n`,
    'latin1',
  );
  const footer = Buffer.from(`\nendstream\nendobj\n${uriAnnotations}\n%%EOF`, 'latin1');
  return Buffer.concat([header, compressed, footer]);
}

async function main() {
  // 1. Unit tests for PDF extraction & deterministic Steckbrief Auto-Fill
  const syntheticPdf = buildSyntheticPdf(
    [
      'Media Kit Anna Beauty Skincare Creator aus Berlin',
      'TikTok und Instagram Reels Produktdemo Unboxing',
      'Honorar ab 250 EUR pro Video',
      'Kontakt privat: anna.privat@example.org',
    ],
    ['https://www.tiktok.com/@annaskincare', 'https://canva.site/anna-portfolio'],
  );

  assert.equal(isPdfBuffer(syntheticPdf), true, 'Valid PDF header must be recognized');
  assert.equal(isPdfBuffer(Buffer.from('not a pdf file')), false, 'Non-PDF bytes must be rejected');

  const pdfSignals = extractPdfSignals(syntheticPdf);
  assert.ok(pdfSignals.text.includes('Skincare'), 'FlateDecode PDF text must be extracted');
  assert.equal(
    pdfSignals.text.includes('anna.privat@example.org'),
    false,
    'Private email addresses must be stripped from PDF text',
  );
  assert.ok(
    pdfSignals.urls.includes('https://www.tiktok.com/@annaskincare'),
    'Clickable /URI social links must be extracted from PDF',
  );
  assert.ok(
    pdfSignals.urls.includes('https://canva.site/anna-portfolio'),
    'Clickable /URI portfolio links must be extracted from PDF',
  );

  const autofill = await autofillCreatorSteckbrief({
    pdfBuffer: syntheticPdf,
    pdfFilename: 'anna-mediakit.pdf',
    skipNetwork: true,
    skipAi: true,
  });
  assert.ok(autofill.categoryIds.includes('beauty_pflege'), 'Skincare PDF must classify into beauty_pflege');
  assert.ok(autofill.formats.includes('TikTok'), 'TikTok format must be detected');
  assert.ok(autofill.formats.includes('Unboxing'), 'Unboxing format must be detected');
  assert.equal(autofill.rateText, 'Ab 250 €', 'Rate from PDF must be extracted cleanly');
  assert.ok(autofill.detectedSocialUrls.includes('https://www.tiktok.com/@annaskincare'));
  assert.ok(autofill.detectedPortfolioUrls.includes('https://canva.site/anna-portfolio'));

  // 2. Group normalization & fallback derivation
  assert.deepEqual(normalizeSteckbriefGroups(['Beauty', 'beauty', '  Talking Head  ', 'x']), ['Beauty', 'Talking Head']);
  const derived = deriveSteckbriefGroups({
    categories: ['Beauty & Pflege'],
    formats: ['talking_head'],
    city: 'Berlin',
  });
  assert.ok(derived.includes('Beauty & Pflege'));
  assert.ok(derived.includes('Talking Head'));
  assert.ok(derived.includes('Creator aus Berlin'));

  // 3. API security guards on /api/creators/autofill
  const crossSiteAutofill = await postCreatorAutofill(
    new NextRequest('https://ugc-vz.de/api/creators/autofill', {
      method: 'POST',
      headers: { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' },
    }),
  );
  assert.equal(crossSiteAutofill.status, 401);

  const noConsentAutofill = await postCreatorAutofill(
    new NextRequest('https://ugc-vz.de/api/creators/autofill', {
      method: 'POST',
      headers: { origin: 'https://ugc-vz.de', 'content-type': 'application/json' },
      body: JSON.stringify({ consent: false, socialUrls: ['https://tiktok.com/@test'] }),
    }),
  );
  assert.equal(noConsentAutofill.status, 403, 'Autofill must require explicit opt-in consent');

  // 4. Full PGlite integration tests for Migration 028 + Opt-in /c/[publicId] + /api/creator/steckbrief
  process.env.DATABASE_URL = 'postgres://test:test@steckbrief.invalid/test';
  process.env.CREATOR_SESSION_SECRET = 'local-test-secret-for-steckbrief-tests';

  const db = new PGlite();
  const client = getDatabase();
  Object.defineProperty(client, 'query', {
    value: async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows,
  });

  try {
    for (const migration of [
      '001_creator_platform',
      '002_creator_registration',
      '007_social_avatars',
      '010_contact_reachable',
      '012_search_log',
      '017_brand_workspace',
      '018_campaign_tkp_platforms_and_oauth',
      '021_creator_ai_profiles',
      '023_creator_taxonomy_and_consent',
      '028_creator_steckbrief',
      '029_b2b_linkedin_creators',
      '036_tiktok_shop_moderators',
    ]) {
      const sqlText = await readFile(`db/migrations/${migration}.sql`, 'utf8');
      const cleaned = sqlText.replace('CREATE EXTENSION IF NOT EXISTS pgcrypto;', '');
      await db.exec(cleaned);
    }

    await db.exec(`
      INSERT INTO creator_profiles (id, public_id, display_name, legal_name, city, topics, preferred_content, rate_text, status)
      VALUES
        (gen_random_uuid(), 'UGC-AAAA111122', 'Mina Creates', 'Mina Geheimname', 'Hamburg', 'Skincare, Beauty', 'TikTok, Unboxing', 'Ab 220 €', 'active'),
        (gen_random_uuid(), 'UGC-BBBB222233', 'Lukas Standard', 'Lukas Geheimname', 'Berlin', 'Skincare, Beauty', 'TikTok, Reels', 'Ab 200 €', 'active');
    `);
    const { rows: [creator] } = await db.query<{ id: string }>(
      "SELECT id FROM creator_profiles WHERE public_id = 'UGC-AAAA111122'",
    );
    await db.query(
      `INSERT INTO creator_private_contacts (creator_id, email) VALUES ($1, 'mina.geheim@example.test')`,
      [creator.id],
    );
    await db.query(
      `INSERT INTO creator_social_accounts (creator_id, platform, handle, url, is_primary, source, verified_at)
       VALUES ($1, 'tiktok', 'minacreates', 'https://tiktok.com/@minacreates', true, 'native', now())`,
      [creator.id],
    );

    // Default MUST be opt-in OFF (not public per se!)
    const beforeOptIn = await loadPublicSteckbrief('UGC-AAAA111122', { requirePublicOptIn: true });
    assert.equal(beforeOptIn, null, 'Public Steckbrief page must remain disabled until creator opts in');

    // Internal modal view (without requirePublicOptIn) works for active search profiles
    const modalView = await loadPublicSteckbrief('UGC-AAAA111122', { requirePublicOptIn: false });
    assert.ok(modalView, 'Steckbrief data must load for directory modal');
    assert.equal(modalView.public_steckbrief_enabled, false);
    assert.equal(modalView.socials[0]?.verified, true);
    assert.equal(JSON.stringify(modalView).includes('mina.geheim@example.test'), false, 'Must never expose private email');
    assert.equal(JSON.stringify(modalView).includes('Mina Geheimname'), false, 'Must never expose legal_name');

    // Unauthenticated toggle rejected
    const unauthToggle = await postCreatorSteckbrief(
      new NextRequest('https://ugc-vz.de/api/creator/steckbrief', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', 'content-type': 'application/json' },
        body: JSON.stringify({ publicSteckbriefEnabled: true }),
      }),
    );
    assert.equal(unauthToggle.status, 401);

    // Invalid TikTok Shop showreel URL must be rejected with HTTP 400
    const creatorCookie = `${CREATOR_SESSION_COOKIE}=${signSession(creator.id)}`;
    const badShowreelRes = await postCreatorSteckbrief(
      new NextRequest('https://ugc-vz.de/api/creator/steckbrief', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creatorCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          isTiktokShopModerator: true,
          tiktokShopShowreelUrl: 'javascript:alert(1)',
        }),
      }),
    );
    assert.equal(badShowreelRes.status, 400, 'Unsafe javascript: showreel URL must be rejected');

    // Authenticated creator enables opt-in Steckbrief + motto + groups + B2B + TikTok Shop Live-Moderator fields
    const enableRes = await postCreatorSteckbrief(
      new NextRequest('https://ugc-vz.de/api/creator/steckbrief', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creatorCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          publicSteckbriefEnabled: true,
          steckbriefMotto: 'Ehrliche Skincare-Reviews ohne Filter',
          steckbriefGroups: ['Skincare & Beauty', 'Starke 3-Sekunden-Hooks', 'Hamburg Creator'],
          isB2bCreator: true,
          b2bRole: 'Head of Growth & SaaS-Beraterin',
          b2bIcpAudience: 'CMOs, Founder & B2B SaaS Teams in DACH',
          linkedinPostRateEur: 950,
          linkedinFollowers: 18500,
          isTiktokShopModerator: true,
          tiktokShopHourlyRateEur: 55,
          tiktokShopCommissionOpen: true,
          tiktokShopSetup: 'both',
          tiktokShopLanguages: 'Deutsch, Englisch',
          tiktokShopNiches: 'Beauty, Skincare, Gadgets',
          tiktokShopShowreelUrl: 'https://www.tiktok.com/@minacreates/video/7400000000000000001',
        }),
      }),
    );
    assert.equal(enableRes.status, 200);
    const enableJson = await enableRes.json();
    assert.equal(enableJson.publicSteckbriefEnabled, true);
    assert.equal(enableJson.publicUrl, '/c/UGC-AAAA111122');
    assert.equal(enableJson.isB2bCreator, true);
    assert.equal(enableJson.b2bRole, 'Head of Growth & SaaS-Beraterin');
    assert.equal(enableJson.linkedinPostRateEur, 950);
    assert.equal(enableJson.linkedinFollowers, 18500);
    assert.equal(enableJson.isTiktokShopModerator, true);
    assert.equal(enableJson.tiktokShopHourlyRateEur, 55);
    assert.equal(enableJson.tiktokShopCommissionOpen, true);
    assert.equal(enableJson.tiktokShopSetup, 'both');
    assert.equal(enableJson.tiktokShopLanguages, 'Deutsch, Englisch');
    assert.equal(enableJson.tiktokShopNiches, 'Beauty, Skincare, Gadgets');
    assert.equal(
      enableJson.tiktokShopShowreelUrl,
      'https://www.tiktok.com/@minacreates/video/7400000000000000001',
    );

    // Now /c/[publicId] opt-in load succeeds including B2B & TikTok Shop Live-Moderator fields!
    const afterOptIn = await loadPublicSteckbrief('UGC-AAAA111122', { requirePublicOptIn: true });
    assert.ok(afterOptIn, 'Public Steckbrief must load after creator opts in');
    assert.equal(afterOptIn.steckbrief_motto, 'Ehrliche Skincare-Reviews ohne Filter');
    assert.deepEqual(afterOptIn.steckbrief_groups, ['Skincare & Beauty', 'Starke 3-Sekunden-Hooks', 'Hamburg Creator']);
    assert.equal(afterOptIn.is_b2b_creator, true);
    assert.equal(afterOptIn.b2b_role, 'Head of Growth & SaaS-Beraterin');
    assert.equal(afterOptIn.b2b_icp_audience, 'CMOs, Founder & B2B SaaS Teams in DACH');
    assert.equal(afterOptIn.linkedin_post_rate_eur, 950);
    assert.equal(afterOptIn.linkedin_followers, 18500);
    assert.equal(afterOptIn.is_tiktok_shop_moderator, true);
    assert.equal(afterOptIn.tiktok_shop_hourly_rate_eur, 55);
    assert.equal(afterOptIn.tiktok_shop_commission_open, true);
    assert.equal(afterOptIn.tiktok_shop_setup, 'both');
    assert.equal(afterOptIn.tiktok_shop_languages, 'Deutsch, Englisch');
    assert.equal(afterOptIn.tiktok_shop_niches, 'Beauty, Skincare, Gadgets');
    assert.equal(
      afterOptIn.tiktok_shop_showreel_url,
      'https://www.tiktok.com/@minacreates/video/7400000000000000001',
    );
    assert.equal(JSON.stringify(afterOptIn).includes('mina.geheim@example.test'), false);

    // Search API with tiktokShopModeratorOnly must return ONLY opted-in moderators
    const searchRes = await postSearch(
      new NextRequest('https://ugc-vz.de/api/search', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.77' },
        body: JSON.stringify({
          query: 'TikTok Shop Live-Moderator für Produkt-Livestreams in DACH',
          platform: 'tiktok',
          tiktokShopModeratorOnly: true,
        }),
      }),
    );
    assert.equal(searchRes.status, 200, 'TikTok Shop moderator search must return HTTP 200');
    const searchJson = await searchRes.json();
    assert.equal(searchJson.success, true);
    assert.equal(searchJson.creators.length, 1, 'Only opted-in TikTok Shop moderators must be returned');
    assert.equal(searchJson.creators[0].id, 'UGC-AAAA111122');
    assert.equal(searchJson.creators[0].isTiktokShopModerator, true);
    assert.equal(searchJson.creators[0].tiktokShopHourlyRateEur, 55);
    assert.equal(searchJson.creators[0].tiktokShopCommissionOpen, true);
    assert.equal(searchJson.creators[0].tiktokShopSetup, 'both');

    // Filter-only call without free-text query also works for tiktokShopModeratorOnly
    const filterOnlySearchRes = await postSearch(
      new NextRequest('https://ugc-vz.de/api/search', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.78' },
        body: JSON.stringify({ query: '', tiktokShopModeratorOnly: true }),
      }),
    );
    assert.equal(filterOnlySearchRes.status, 200);
    const filterOnlyJson = await filterOnlySearchRes.json();
    assert.equal(filterOnlyJson.creators.length, 1);
    assert.equal(filterOnlyJson.creators[0].id, 'UGC-AAAA111122');

    // Creator can disable opt-in again at any time
    const disableRes = await postCreatorSteckbrief(
      new NextRequest('https://ugc-vz.de/api/creator/steckbrief', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creatorCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ publicSteckbriefEnabled: false }),
      }),
    );
    assert.equal(disableRes.status, 200);
    const afterDisable = await loadPublicSteckbrief('UGC-AAAA111122', { requirePublicOptIn: true });
    assert.equal(afterDisable, null, 'Public Steckbrief must disappear immediately when disabled');

    console.log('OK: Steckbrief + TikTok Shop Live-Moderator (Migration 028/029/036, Opt-in /c/[id], PII-free loader, Showreel validation, Search filter & Autofill guards)');
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
