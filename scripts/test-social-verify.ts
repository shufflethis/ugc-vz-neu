import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { NextRequest } from 'next/server';
import { getDatabase } from '../app/lib/database';
import { CREATOR_SESSION_COOKIE, signSession } from '../app/lib/creator-session';
import { POST as editProfile } from '../app/api/creator/profile/route';
import { POST as socialVerify } from '../app/api/creator/social-verify/route';
import { POST as creatorLogin } from '../app/api/creator/login/route';
import { POST as creatorLoginVerify } from '../app/api/creator/login/verify/route';
import { verifyPublicBioCode } from '../app/lib/social-bio-verify';
import {
  canCreatorUseInstagramOAuth,
  canCreatorUseTikTokOAuth,
  getSocialOAuthAvailability,
  isInstagramOAuthConfigured,
  isInstagramOAuthPublic,
  isOAuthPreviewEmail,
  isTikTokOAuthConfigured,
  isTikTokOAuthPublic,
  upsertVerifiedOAuthSocialAccount,
} from '../app/lib/social-oauth';
import {
  APP_REVIEW_LOCKOUT_MS,
  clearAppReviewMemoryLockouts,
  getAppReviewTestCredentials,
  isAppReviewTestEmail,
  matchesAppReviewTestOtp,
  verifyAppReviewOtpWithLockout,
} from '../app/lib/app-review-auth';

process.env.DATABASE_URL = 'postgres://test:test@social-verify.invalid/test';
process.env.CREATOR_SESSION_SECRET = 'test-creator-session-secret-0123456789abcdef';
process.env.BRAND_SESSION_SECRET = 'test-brand-session-secret-0123456789abcdef';
process.env.SOCIAL_TOKEN_ENCRYPTION_KEY = 'test-social-token-encryption-key-0123456789abcdef';
delete process.env.OPENROUTER_API_KEY;

async function runMigrations(db: PGlite) {
  const dir = path.join(process.cwd(), 'db/migrations');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    if (file.startsWith('020_')) continue;
    const raw = fs.readFileSync(path.join(dir, file), 'utf8');
    const statements = raw
      .split(/--\s*statement-breakpoint/i)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const stmt of statements) {
      if (/\bvector\b/i.test(stmt)) continue;
      if (/^CREATE EXTENSION/i.test(stmt)) continue;
      try {
        await db.exec(stmt);
      } catch (err) {
        if (file.startsWith('001_') || file.startsWith('006_') || file.startsWith('017_') || file.startsWith('018_') || file.startsWith('025_')) {
          throw err;
        }
      }
    }
  }
}

function makeProfileHtml(opts: { handle?: string; bio?: string; padBytes?: number }) {
  const pad = 'x'.repeat(opts.padBytes ?? 0);
  const handle = opts.handle || 'kay.thekeyproject';
  const bio = opts.bio || 'Strip club prep. No glamour.';
  return `<!doctype html><html><head>
    <meta property="og:type" content="profile" />
    <meta property="og:description" content="2,671 Followers - See Instagram photos and videos from Kay (@${handle})" />
    <meta name="description" content="Kay (@${handle}) on Instagram: &quot;${bio}&quot;" />
  </head><body>${pad}<div>${bio}</div></body></html>`;
}

async function main() {
  const db = new PGlite();
  const client = getDatabase();
  Object.defineProperty(client, 'query', {
    value: async (text: string, params: unknown[] = []) => (await db.query(text, params)).rows,
  });

  try {
    await runMigrations(db);

    const { rows: [creator] } = await db.query<{ id: string }>(
      `INSERT INTO creator_profiles (id, public_id, display_name, legal_name, status)
       VALUES (gen_random_uuid(), 'UGC-TEST0001', 'Kay', 'Kay', 'active')
       RETURNING id`,
    );
    await db.query(
      `INSERT INTO creator_private_contacts (creator_id, email) VALUES ($1, 'kay@example.test')`,
      [creator.id],
    );
    const cookie = `${CREATOR_SESSION_COOKIE}=${signSession(creator.id)}`;

    // 1. Bio-code verified Instagram account survives profile & portfolio edits even with URL variant
    await db.query(
      `INSERT INTO creator_social_accounts (
         creator_id, platform, handle, canonical_handle, url, is_primary, source,
         verification_method, verified_at, last_synced_at
       ) VALUES (
         $1, 'instagram', '@kay.thekeyproject', 'kay.thekeyproject',
         'https://www.instagram.com/kay.thekeyproject/', true, 'native',
         'bio_code', now(), now()
       )`,
      [creator.id],
    );

    const editRes = await editProfile(new NextRequest('https://ugc-vz.de/api/creator/profile', {
      method: 'POST',
      headers: { origin: 'https://ugc-vz.de', cookie },
      body: JSON.stringify({
        name: 'Kay',
        topics: 'Lifestyle, Dance',
        preferredContent: 'Reels',
        rateText: 'ab 150 €',
        socialLinks: [
          'https://instagram.com/kay.thekeyproject',
          'https://www.youtube.com/@Kay.TheKeyProject',
        ],
        portfolioLinks: ['https://www.instagram.com/reel/DgVaY88ozdZ/'],
      }),
    }));
    assert.equal(editRes.status, 200, await editRes.text());

    const afterBioEdit = await db.query<{
      id: string;
      platform: string;
      canonical_handle: string | null;
      url: string;
      is_primary: boolean;
      verification_method: string | null;
      verified_at: string | null;
    }>(
      `SELECT id, platform, canonical_handle, url, is_primary, verification_method, verified_at
       FROM creator_social_accounts
       WHERE creator_id = $1
       ORDER BY is_primary DESC, platform ASC`,
      [creator.id],
    );
    assert.equal(afterBioEdit.rows.length, 2, 'Should have IG + YT without duplicating IG');
    const igAfterEdit = afterBioEdit.rows.find((r) => r.platform === 'instagram')!;
    assert.equal(igAfterEdit.is_primary, true);
    assert.equal(igAfterEdit.canonical_handle, 'kay.thekeyproject');
    assert.equal(igAfterEdit.verification_method, 'bio_code');
    assert.ok(igAfterEdit.verified_at, 'verified_at must be preserved after profile edit');

    // Verify action=remove refuses to delete a verified account
    const removeVerifiedRes = await socialVerify(new NextRequest('https://ugc-vz.de/api/creator/social-verify', {
      method: 'POST',
      headers: { origin: 'https://ugc-vz.de', cookie },
      body: JSON.stringify({ action: 'remove', accountId: igAfterEdit.id }),
    }));
    assert.equal(removeVerifiedRes.status, 200);
    const stillThere = await db.query(
      `SELECT id FROM creator_social_accounts WHERE id = $1`,
      [igAfterEdit.id],
    );
    assert.equal(stillThere.rows.length, 1, 'remove action must not delete a verified account');

    // 2. OAuth tokens preserved, unverified removed links deleted, verified accounts retained even if omitted
    await upsertVerifiedOAuthSocialAccount(client, {
      creatorId: creator.id,
      platform: 'tiktok',
      handle: 'kay.tiktok',
      url: 'https://www.tiktok.com/@kay.tiktok',
      providerAccountId: 'tt-provider-123',
      followers: 12000,
      scope: 'user.info.basic',
      accessToken: 'secret-tiktok-access-token',
      refreshToken: 'secret-tiktok-refresh-token',
      expiresInSeconds: 3600,
    });

    const editOmitRes = await editProfile(new NextRequest('https://ugc-vz.de/api/creator/profile', {
      method: 'POST',
      headers: { origin: 'https://ugc-vz.de', cookie },
      body: JSON.stringify({
        name: 'Kay',
        topics: 'Lifestyle, Dance',
        preferredContent: 'Reels',
        rateText: 'ab 150 €',
        socialLinks: ['https://instagram.com/kay.thekeyproject'],
        portfolioLinks: ['https://www.instagram.com/reel/DgVaY88ozdZ/'],
      }),
    }));
    assert.equal(editOmitRes.status, 200);

    const afterOmit = await db.query<{
      platform: string;
      verified_at: string | null;
      provider_account_id: string | null;
      oauth_access_token_enc: string | null;
    }>(
      `SELECT platform, verified_at, provider_account_id, oauth_access_token_enc
       FROM creator_social_accounts
       WHERE creator_id = $1`,
      [creator.id],
    );
    assert.equal(afterOmit.rows.some((r) => r.platform === 'youtube'), false, 'Unverified removed YT link should be deleted');
    const ttRow = afterOmit.rows.find((r) => r.platform === 'tiktok');
    assert.ok(ttRow, 'Verified TikTok account must not be deleted even if omitted from stale form');
    assert.ok(ttRow.verified_at);
    assert.equal(ttRow.provider_account_id, 'tt-provider-123');
    assert.ok(ttRow.oauth_access_token_enc, 'OAuth token must be preserved');

    // 3. verifyPublicBioCode tests
    // 3a. Finds code located past 350 KB (at ~500 KB)
    const largeHtml = makeProfileHtml({ bio: 'UGCVZ-74BF6C', padBytes: 500_000 });
    const resLarge = await verifyPublicBioCode({
      platform: 'instagram',
      url: 'https://www.instagram.com/kay.thekeyproject/',
      handle: 'kay.thekeyproject',
      code: 'UGCVZ-74BF6C',
      fetchImpl: async () => new Response(largeHtml, { status: 200 }),
    });
    assert.deepEqual(resLarge, { status: 'found', via: 'direct' });

    // 3b. Detects HTTP 429 and /accounts/login/ redirect as blocked (without Geonode)
    const res429 = await verifyPublicBioCode({
      platform: 'instagram',
      url: 'https://www.instagram.com/kay.thekeyproject/',
      handle: 'kay.thekeyproject',
      code: 'UGCVZ-74BF6C',
      fetchImpl: async () => new Response('rate limit', { status: 429 }),
    });
    assert.deepEqual(res429, { status: 'blocked' });

    const resLoginWall = await verifyPublicBioCode({
      platform: 'instagram',
      url: 'https://www.instagram.com/kay.thekeyproject/',
      handle: 'kay.thekeyproject',
      code: 'UGCVZ-74BF6C',
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        url: 'https://www.instagram.com/accounts/login/?next=%2Fkay.thekeyproject%2F',
        text: async () => '<html><title>Login</title></html>',
      } as unknown as Response),
    });
    assert.deepEqual(resLoginWall, { status: 'blocked' });

    // 3c. Falls back to Geonode when direct fetch is blocked or returns stripped HTML without code
    const resGeonodeFoundFrom429 = await verifyPublicBioCode({
      platform: 'instagram',
      url: 'https://www.instagram.com/kay.thekeyproject/',
      handle: 'kay.thekeyproject',
      code: 'UGCVZ-3E78E3',
      geonodeApiKey: 'geo-test-key',
      fetchImpl: async (input) => {
        const target = String(input);
        if (target.includes('geonode.io')) {
          return new Response(
            JSON.stringify({ data: { html: makeProfileHtml({ bio: 'My bio UGCVZ-3E78E3' }) } }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response('blocked', { status: 429 });
      },
    });
    assert.deepEqual(resGeonodeFoundFrom429, { status: 'found', via: 'geonode' });

    const resGeonodeFoundFromStripped = await verifyPublicBioCode({
      platform: 'instagram',
      url: 'https://www.instagram.com/kay.thekeyproject/',
      handle: 'kay.thekeyproject',
      code: 'UGCVZ-3E78E3',
      geonodeApiKey: 'geo-test-key',
      fetchImpl: async (input) => {
        const target = String(input);
        if (target.includes('geonode.io')) {
          return new Response(
            JSON.stringify({ data: { html: makeProfileHtml({ bio: 'UGCVZ-3E78E3' }) } }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response('<html><head><title>Instagram</title></head><body></body></html>', { status: 200 });
      },
    });
    assert.deepEqual(resGeonodeFoundFromStripped, { status: 'found', via: 'geonode' });

    // 3d. Returns not_found via geonode when Geonode returns valid profile HTML without code
    const resGeonodeNotFound = await verifyPublicBioCode({
      platform: 'instagram',
      url: 'https://www.instagram.com/kay.thekeyproject/',
      handle: 'kay.thekeyproject',
      code: 'UGCVZ-3E78E3',
      geonodeApiKey: 'geo-test-key',
      fetchImpl: async (input) => {
        const target = String(input);
        if (target.includes('geonode.io')) {
          return new Response(
            JSON.stringify({ data: { html: makeProfileHtml({ bio: 'Normal bio without code' }) } }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response('blocked', { status: 403 });
      },
    });
    assert.deepEqual(resGeonodeNotFound, { status: 'not_found', via: 'geonode' });

    // 3e. Returns blocked when both direct and Geonode fail
    const resBothFailed = await verifyPublicBioCode({
      platform: 'instagram',
      url: 'https://www.instagram.com/kay.thekeyproject/',
      handle: 'kay.thekeyproject',
      code: 'UGCVZ-3E78E3',
      geonodeApiKey: 'geo-test-key',
      fetchImpl: async () => new Response('error', { status: 503 }),
    });
    assert.deepEqual(resBothFailed, { status: 'blocked' });

    // 4. getSocialOAuthAvailability public flag & preview-email allowlist tests
    const prevAppId = process.env.INSTAGRAM_APP_ID;
    const prevAppSecret = process.env.INSTAGRAM_APP_SECRET;
    const prevConfigId = process.env.INSTAGRAM_LOGIN_CONFIG_ID;
    const prevPublic = process.env.INSTAGRAM_OAUTH_PUBLIC;
    const prevTikTokKey = process.env.TIKTOK_CLIENT_KEY;
    const prevTikTokSecret = process.env.TIKTOK_CLIENT_SECRET;
    const prevTikTokPublic = process.env.TIKTOK_OAUTH_PUBLIC;
    const prevTikTokPreviewEmails = process.env.TIKTOK_OAUTH_PREVIEW_EMAILS;
    const prevOAuthPreviewEmails = process.env.OAUTH_PREVIEW_EMAILS;
    const prevInternalEmail = process.env.UGC_INTERNAL_EMAIL;
    try {
      process.env.INSTAGRAM_APP_ID = '30375935252007802';
      process.env.INSTAGRAM_APP_SECRET = 'secret-value';
      delete process.env.INSTAGRAM_LOGIN_CONFIG_ID;
      delete process.env.INSTAGRAM_OAUTH_PUBLIC;
      assert.equal(
        isInstagramOAuthConfigured(),
        false,
        'Meta Unified Login darf ohne INSTAGRAM_LOGIN_CONFIG_ID nicht als konfiguriert gelten',
      );
      process.env.INSTAGRAM_LOGIN_CONFIG_ID = '1982096702968030';
      process.env.TIKTOK_CLIENT_KEY = 'tt-key';
      process.env.TIKTOK_CLIENT_SECRET = 'tt-secret';
      process.env.TIKTOK_OAUTH_PUBLIC = 'false';
      process.env.TIKTOK_OAUTH_PREVIEW_EMAILS = 'owner@ugc-vz.de, reviewer@example.com';
      delete process.env.OAUTH_PREVIEW_EMAILS;
      delete process.env.UGC_INTERNAL_EMAIL;

      assert.equal(isInstagramOAuthConfigured(), true);
      assert.equal(isInstagramOAuthPublic(), false);
      assert.equal(getSocialOAuthAvailability().instagram, false);
      assert.equal(canCreatorUseInstagramOAuth({ creatorEmail: 'normal.creator@example.de' }), false);
      assert.equal(canCreatorUseInstagramOAuth({ creatorEmail: 'OWNER@ugc-vz.de' }), true);
      assert.equal(getSocialOAuthAvailability({ preview: true }).instagram, true);

      // TikTok flag: hidden for normal creators, visible for allowlisted email & preview query
      assert.equal(isTikTokOAuthConfigured(), true);
      assert.equal(isTikTokOAuthPublic(), false);
      assert.equal(isOAuthPreviewEmail('OWNER@ugc-vz.de'), true);
      assert.equal(isOAuthPreviewEmail('normal.creator@example.de'), false);
      assert.equal(getSocialOAuthAvailability().tiktok, false);
      assert.equal(getSocialOAuthAvailability({ creatorEmail: 'normal.creator@example.de' }).tiktok, false);
      assert.equal(canCreatorUseTikTokOAuth({ creatorEmail: 'normal.creator@example.de' }), false);
      assert.equal(getSocialOAuthAvailability({ creatorEmail: 'OWNER@ugc-vz.de' }).tiktok, true);
      assert.equal(canCreatorUseTikTokOAuth({ creatorEmail: 'reviewer@example.com' }), true);
      assert.equal(getSocialOAuthAvailability({ preview: true }).tiktok, true);

      // Optional App Review fixed OTP credentials (disabled when unset, timing-safe when set, auto-preview, strict lockout)
      delete process.env.APP_REVIEW_TEST_EMAIL;
      delete process.env.APP_REVIEW_TEST_OTP;
      assert.equal(getAppReviewTestCredentials(), null);
      assert.equal(matchesAppReviewTestOtp('review@ugc-vz.de', '123456'), false);

      process.env.APP_REVIEW_TEST_EMAIL = 'meta-review@ugc-vz.de';
      process.env.APP_REVIEW_TEST_OTP = '482910';
      assert.deepEqual(getAppReviewTestCredentials(), { email: 'meta-review@ugc-vz.de', otp: '482910' });
      assert.equal(isAppReviewTestEmail('META-REVIEW@ugc-vz.de'), true);
      assert.equal(isAppReviewTestEmail('other@ugc-vz.de'), false);
      assert.equal(matchesAppReviewTestOtp('meta-review@ugc-vz.de', '482910'), true);
      assert.equal(matchesAppReviewTestOtp('meta-review@ugc-vz.de', '000000'), false);
      assert.equal(matchesAppReviewTestOtp('other@ugc-vz.de', '482910'), false);
      assert.equal(isOAuthPreviewEmail('meta-review@ugc-vz.de'), true);
      assert.equal(canCreatorUseInstagramOAuth({ creatorEmail: 'meta-review@ugc-vz.de' }), true);
      assert.equal(canCreatorUseTikTokOAuth({ creatorEmail: 'meta-review@ugc-vz.de' }), true);

      // Seed dedicated review creator and verify APP_REVIEW_TEST_OTP works ONLY for APP_REVIEW_TEST_EMAIL + enforces lockout
      const { rows: [reviewCreator] } = await db.query<{ id: string }>(
        `INSERT INTO creator_profiles (id, public_id, display_name, legal_name, status)
         VALUES (gen_random_uuid(), 'UGC-REVW0001', 'Meta Reviewer', 'Meta Reviewer', 'active')
         RETURNING id`,
      );
      await db.query(
        `INSERT INTO creator_private_contacts (creator_id, email) VALUES ($1, 'meta-review@ugc-vz.de')`,
        [reviewCreator.id],
      );
      clearAppReviewMemoryLockouts();

      // Another creator MUST NEVER authenticate with APP_REVIEW_TEST_OTP
      const otherVerifyRes = await creatorLoginVerify(new NextRequest('https://ugc-vz.de/api/creator/login/verify', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de' },
        body: JSON.stringify({ email: 'kay@example.test', code: '482910' }),
      }));
      assert.equal(otherVerifyRes.status, 400, 'APP_REVIEW_TEST_OTP darf fuer andere E-Mails niemals akzeptiert werden');

      // 4 failed attempts return 400 with remainingAttempts 4..1
      for (let attempt = 1; attempt <= 4; attempt += 1) {
        const wrongRes = await creatorLoginVerify(new NextRequest('https://ugc-vz.de/api/creator/login/verify', {
          method: 'POST',
          headers: { origin: 'https://ugc-vz.de' },
          body: JSON.stringify({ email: 'meta-review@ugc-vz.de', code: `00000${attempt}` }),
        }));
        assert.equal(wrongRes.status, 400);
        const body = (await wrongRes.json()) as { remainingAttempts?: number };
        assert.equal(body.remainingAttempts, 5 - attempt);
      }

      // 5th failed attempt triggers HTTP 429 lockout
      const fifthWrongRes = await creatorLoginVerify(new NextRequest('https://ugc-vz.de/api/creator/login/verify', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de' },
        body: JSON.stringify({ email: 'meta-review@ugc-vz.de', code: '999999' }),
      }));
      assert.equal(fifthWrongRes.status, 429, 'Nach 5 Fehlversuchen muss der Test-Login gesperrt werden');
      assert.ok(Number(fifthWrongRes.headers.get('Retry-After')) > 0);

      // Simulate serverless cold start (clear in-memory cache): even the CORRECT OTP must stay locked via PostgreSQL!
      clearAppReviewMemoryLockouts();
      const lockedCorrectRes = await creatorLoginVerify(new NextRequest('https://ugc-vz.de/api/creator/login/verify', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de' },
        body: JSON.stringify({ email: 'meta-review@ugc-vz.de', code: '482910' }),
      }));
      assert.equal(lockedCorrectRes.status, 429, 'Sperre muss ueber PostgreSQL auch nach Cold Start aktiv bleiben');

      // Login initiation endpoint also rejects locked review account with 429
      const lockedLoginStartRes = await creatorLogin(new NextRequest('https://ugc-vz.de/api/creator/login', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', 'x-forwarded-for': '203.0.113.55' },
        body: JSON.stringify({ email: 'meta-review@ugc-vz.de' }),
      }));
      assert.equal(lockedLoginStartRes.status, 429);

      // After lockout window expires, correct OTP succeeds and resets the lock row
      const afterWindow = await verifyAppReviewOtpWithLockout(client, {
        creatorId: reviewCreator.id,
        email: 'meta-review@ugc-vz.de',
        code: '482910',
        nowMs: Date.now() + APP_REVIEW_LOCKOUT_MS + 1_000,
      });
      assert.deepEqual(afterWindow, { status: 'ok' });

      // Subsequent HTTP verify with correct OTP succeeds and sets creator session cookie
      const okVerifyRes = await creatorLoginVerify(new NextRequest('https://ugc-vz.de/api/creator/login/verify', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de' },
        body: JSON.stringify({ email: 'meta-review@ugc-vz.de', code: '482910' }),
      }));
      assert.equal(okVerifyRes.status, 200);
      assert.ok(
        (okVerifyRes.headers.get('set-cookie') || '').includes(`${CREATOR_SESSION_COOKIE}=`),
        'Erfolgreicher Review-Login muss Creator-Session-Cookie setzen',
      );

      // Malformed OTP disables fixed test credentials completely
      process.env.APP_REVIEW_TEST_OTP = 'abc';
      assert.equal(getAppReviewTestCredentials(), null);
      assert.equal(matchesAppReviewTestOtp('meta-review@ugc-vz.de', 'abc'), false);
      delete process.env.APP_REVIEW_TEST_EMAIL;
      delete process.env.APP_REVIEW_TEST_OTP;

      // When TIKTOK_OAUTH_PUBLIC=true, visible to all creators
      process.env.TIKTOK_OAUTH_PUBLIC = 'true';
      assert.equal(isTikTokOAuthPublic(), true);
      assert.equal(getSocialOAuthAvailability({ creatorEmail: 'normal.creator@example.de' }).tiktok, true);

      process.env.INSTAGRAM_OAUTH_PUBLIC = 'true';
      assert.equal(isInstagramOAuthPublic(), true);
      assert.equal(getSocialOAuthAvailability().instagram, true);
    } finally {
      clearAppReviewMemoryLockouts();
      if (prevAppId === undefined) delete process.env.INSTAGRAM_APP_ID;
      else process.env.INSTAGRAM_APP_ID = prevAppId;
      if (prevAppSecret === undefined) delete process.env.INSTAGRAM_APP_SECRET;
      else process.env.INSTAGRAM_APP_SECRET = prevAppSecret;
      if (prevConfigId === undefined) delete process.env.INSTAGRAM_LOGIN_CONFIG_ID;
      else process.env.INSTAGRAM_LOGIN_CONFIG_ID = prevConfigId;
      if (prevPublic === undefined) delete process.env.INSTAGRAM_OAUTH_PUBLIC;
      else process.env.INSTAGRAM_OAUTH_PUBLIC = prevPublic;
      if (prevTikTokKey === undefined) delete process.env.TIKTOK_CLIENT_KEY;
      else process.env.TIKTOK_CLIENT_KEY = prevTikTokKey;
      if (prevTikTokSecret === undefined) delete process.env.TIKTOK_CLIENT_SECRET;
      else process.env.TIKTOK_CLIENT_SECRET = prevTikTokSecret;
      if (prevTikTokPublic === undefined) delete process.env.TIKTOK_OAUTH_PUBLIC;
      else process.env.TIKTOK_OAUTH_PUBLIC = prevTikTokPublic;
      if (prevTikTokPreviewEmails === undefined) delete process.env.TIKTOK_OAUTH_PREVIEW_EMAILS;
      else process.env.TIKTOK_OAUTH_PREVIEW_EMAILS = prevTikTokPreviewEmails;
      if (prevOAuthPreviewEmails === undefined) delete process.env.OAUTH_PREVIEW_EMAILS;
      else process.env.OAUTH_PREVIEW_EMAILS = prevOAuthPreviewEmails;
      if (prevInternalEmail === undefined) delete process.env.UGC_INTERNAL_EMAIL;
      else process.env.UGC_INTERNAL_EMAIL = prevInternalEmail;
      delete process.env.APP_REVIEW_TEST_EMAIL;
      delete process.env.APP_REVIEW_TEST_OTP;
    }

    console.log('OK: Social verification, profile edit preservation, bio-code Geonode fallback, OAuth visibility flags & App Review OTP lockout');
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
