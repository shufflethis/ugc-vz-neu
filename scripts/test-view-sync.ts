import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import {
  buildInstagramAuthorizeUrl,
  decryptSocialToken,
  encryptSocialToken,
  fetchInstagramRecentMedia,
  fetchTikTokRecentVideos,
  fetchTikTokUserProfile,
  loadCreatorInstagramShowcase,
  loadCreatorTikTokShowcase,
  resolveOAuthCallbackState,
  resolveUnifiedInstagramAccounts,
  signOAuthState,
  upsertVerifiedOAuthSocialAccount,
} from '../app/lib/social-oauth';
import {
  extractInstagramShortcode,
  extractTikTokVideoId,
  extractYouTubeChannelIdFromUrl,
  extractYouTubeVideoId,
  syncActiveCampaignSubmissionViews,
  type FetchLike,
} from '../app/lib/social-view-sync';
import {
  computeCampaignReport,
  listCreatorCampaigns,
  parseCountingEndsAt,
  parseMaxPayoutPerCreatorCents,
} from '../app/lib/brand-workspace';
import { ensureBrandWallet, reserveCampaignBudget } from '../app/lib/payments-ledger';
import {
  ensureInternalTikTokReviewCampaign,
  findInternalTikTokReviewCampaignForCreator,
} from '../app/lib/tiktok-review-campaign';

process.env.SOCIAL_TOKEN_ENCRYPTION_KEY = 'test-social-token-encryption-key-0123456789abcdef';
process.env.CREATOR_SESSION_SECRET = 'test-creator-session-secret-0123456789abcdef';
process.env.BRAND_SESSION_SECRET = 'test-brand-session-secret-0123456789abcdef';

function createPgliteAdapter(db: PGlite) {
  return {
    query: async (text: string, params: unknown[] = []) => {
      const res = await db.query(text, params);
      return res.rows;
    },
  } as unknown as Parameters<typeof syncActiveCampaignSubmissionViews>[0];
}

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
        if (
          file.startsWith('025_')
          || file.startsWith('017_')
          || file.startsWith('018_')
          || file.startsWith('019_')
          || file.startsWith('031_')
          || file.startsWith('032_')
        ) {
          throw err;
        }
      }
    }
  }
}

async function main() {
  // 1. URL & Date/Cap Parsers
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5s'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://youtu.be/AbCdEf12345?si=abc'), 'AbCdEf12345');
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/shorts/XyZ98765432'), 'XyZ98765432');
  assert.equal(extractYouTubeVideoId('https://example.com/shorts/XyZ98765432'), null);
  assert.equal(
    extractYouTubeChannelIdFromUrl('https://www.youtube.com/channel/UCLeaTestChannel001'),
    'UCLeaTestChannel001',
  );

  assert.equal(parseCountingEndsAt('20.01.2027'), '2027-01-20T22:59:59.000Z', 'Winter CET (+01:00) Tagesende');
  assert.equal(parseCountingEndsAt('2027-01-20'), '2027-01-20T22:59:59.000Z');
  assert.equal(parseCountingEndsAt('20.07.2027'), '2027-07-20T21:59:59.000Z', 'Sommer CEST (+02:00) Tagesende');
  assert.equal(parseCountingEndsAt(''), null);
  assert.equal(parseMaxPayoutPerCreatorCents({ maxPayoutPerCreatorEur: '500' }), 50_000);
  assert.equal(parseMaxPayoutPerCreatorCents({ maxPayoutPerCreatorCents: 50_000 }), 50_000);
  assert.equal(parseMaxPayoutPerCreatorCents({ maxPayoutPerCreatorEur: 0 }), null);

  assert.equal(extractTikTokVideoId('https://www.tiktok.com/@creator_de/video/7412345678901234567?is_from_webapp=1'), '7412345678901234567');
  assert.equal(extractTikTokVideoId('https://www.tiktok.com/@creator_de/photo/7412345678901234568'), '7412345678901234568');
  assert.equal(extractTikTokVideoId('https://m.tiktok.com/v/7412345678901234569.html'), '7412345678901234569');
  assert.equal(extractTikTokVideoId('https://www.tiktok.com/@creator_de'), null);

  assert.equal(extractInstagramShortcode('https://www.instagram.com/reel/CxYz123AbC/'), 'CxYz123AbC');
  assert.equal(extractInstagramShortcode('https://www.instagram.com/reels/CxYz123AbC/?igsh=xyz'), 'CxYz123AbC');
  assert.equal(extractInstagramShortcode('https://www.instagram.com/p/Post999Code/'), 'Post999Code');
  assert.equal(extractInstagramShortcode('https://www.instagram.com/creator_de/reel/UserReel42/'), 'UserReel42');
  assert.equal(extractInstagramShortcode('https://www.instagram.com/creator_de/'), null);
  console.log('OK: URL-, Datum- & Cap-Parser fuer YouTube, TikTok und Instagram');

  // 2. AES-256-GCM Token Encryption
  const rawToken = 'act.super-secret-oauth-token-1234567890';
  const enc1 = encryptSocialToken(rawToken);
  const enc2 = encryptSocialToken(rawToken);
  assert.notEqual(enc1, enc2, 'Jede Verschluesselung braucht einen zufaelligen IV');
  assert.ok(!enc1.includes(rawToken), 'Klartext-Token darf nie im Ciphertext stehen');
  assert.equal(decryptSocialToken(enc1), rawToken);
  assert.equal(decryptSocialToken(enc2), rawToken);

  const parts = enc1.split('.');
  const tamperedLastChar = parts[3].endsWith('A') ? 'B' : 'A';
  const tampered = [parts[0], parts[1], parts[2], parts[3].slice(0, -1) + tamperedLastChar].join('.');
  assert.equal(decryptSocialToken(tampered), null, 'Manipulierter Ciphertext muss fehlschlagen');
  assert.equal(decryptSocialToken(''), null);
  assert.equal(decryptSocialToken('invalid'), null);
  console.log('OK: AES-256-GCM Token-Verschluesselung & Manipulationsschutz');

  // 2b. Meta Unified Login (Facebook Login for Business) Authorize URL
  process.env.INSTAGRAM_APP_ID = '30375935252007802';
  delete process.env.INSTAGRAM_LOGIN_CONFIG_ID;
  assert.throws(
    () =>
      buildInstagramAuthorizeUrl({
        redirectUri: 'https://ugc-vz.de/api/auth/instagram/callback',
        stateNonce: 'nonce-123',
      }),
    /INSTAGRAM_LOGIN_CONFIG_ID/,
    'Unified Login muss ohne INSTAGRAM_LOGIN_CONFIG_ID fehlschlagen',
  );
  process.env.INSTAGRAM_LOGIN_CONFIG_ID = '1982096702968030';
  const fbAuthUrl = new URL(buildInstagramAuthorizeUrl({
    redirectUri: 'https://ugc-vz.de/api/auth/instagram/callback',
    stateNonce: 'nonce-123',
  }));
  assert.equal(fbAuthUrl.origin, 'https://www.facebook.com');
  assert.equal(fbAuthUrl.pathname, '/dialog/oauth');
  assert.equal(fbAuthUrl.searchParams.get('client_id'), '30375935252007802');
  assert.equal(fbAuthUrl.searchParams.get('config_id'), '1982096702968030');
  assert.equal(fbAuthUrl.searchParams.get('redirect_uri'), 'https://ugc-vz.de/api/auth/instagram/callback');
  assert.equal(fbAuthUrl.searchParams.get('response_type'), 'code');
  assert.equal(fbAuthUrl.searchParams.get('override_default_response_type'), 'true');
  assert.equal(fbAuthUrl.searchParams.get('state'), 'nonce-123');
  assert.equal(fbAuthUrl.searchParams.get('prompt'), 'login');
  assert.equal(fbAuthUrl.searchParams.get('scope'), null, 'Bei config_id darf kein scope-Parameter mitgesendet werden');

  // 2c. Bulletproof OAuth callback state resolution (cookie + cross-domain HMAC+session fallback + CSRF rejection)
  const signedSt = signOAuthState({ creatorId: 'creator-123', provider: 'instagram', nonce: 'n-abc' });
  assert.equal(
    resolveOAuthCallbackState({ cookieValue: signedSt, stateParam: signedSt, expectedProvider: 'instagram', sessionCreatorId: null })?.creatorId,
    'creator-123',
  );
  assert.equal(
    resolveOAuthCallbackState({ cookieValue: undefined, stateParam: signedSt, expectedProvider: 'instagram', sessionCreatorId: 'creator-123' })?.creatorId,
    'creator-123',
    'Cross-Domain Fallback muss mit gueltiger HMAC-Signatur + passender Creator-Session funktionieren',
  );
  assert.equal(
    resolveOAuthCallbackState({ cookieValue: undefined, stateParam: signedSt, expectedProvider: 'instagram', sessionCreatorId: 'other-creator' }),
    null,
    'Fremde Session darf Fallback niemals bestehen (CSRF-Schutz)',
  );
  console.log('OK: Meta Unified Login (Facebook Login for Business) Authorize-URL & State-Fallback');

  // 3. PGlite DB Integration (Migrations 001..031 + Public View Safety + Official View Sync)
  const db = new PGlite();
  await runMigrations(db);
  const sql = createPgliteAdapter(db);

  // Verify public view never exposes oauth_* or token columns
  const publicCols = (await sql.query(
    `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'creator_search_public'`,
  )) as Array<{ column_name: string }>;
  const leaked = publicCols
    .map((r) => String(r.column_name))
    .filter((name) => name.includes('oauth_') || name.includes('token'));
  assert.deepEqual(leaked, [], 'creator_search_public darf niemals OAuth- oder Token-Spalten enthalten');

  const creatorId = crypto.randomUUID();
  const brandId = crypto.randomUUID();
  const campaignId = crypto.randomUUID();
  const appId = crypto.randomUUID();

  await sql.query(
    `INSERT INTO creator_profiles (id, public_id, display_name, status)
     VALUES ($1, 'UGC-AA11BB22CC', 'Lea Test', 'active')`,
    [creatorId],
  );
  await sql.query(
    `INSERT INTO brand_accounts (id, email, contact_name, company_name)
     VALUES ($1, 'brand@example.de', 'Max Brand', 'Demo GmbH')`,
    [brandId],
  );
  // Active TKP campaign: 5.00 EUR per 1,000 views (500 cents), hard cap 100 EUR (10,000 cents)
  await sql.query(
    `INSERT INTO brand_campaigns (
       id, public_id, brand_id, title, brand_display_name, compensation_model,
       tkp_eur_cents, total_budget_eur, platforms, status
     ) VALUES (
       $1, 'CMP-AA11BB22', $2, 'Herbst View Kampagne', 'Demo GmbH', 'tkp',
       500, 100, ARRAY['tiktok','instagram','youtube'], 'active'
     )`,
    [campaignId, brandId],
  );
  await sql.query(
    `INSERT INTO brand_campaign_applications (id, campaign_id, creator_id, status)
     VALUES ($1, $2, $3, 'selected')`,
    [appId, campaignId, creatorId],
  );

  // Store encrypted TikTok & Instagram OAuth tokens + verified YouTube bio-code channel (without provider_account_id yet)
  await upsertVerifiedOAuthSocialAccount(sql, {
    creatorId,
    platform: 'tiktok',
    handle: '@leatest',
    url: 'https://www.tiktok.com/@leatest',
    providerAccountId: 'tt-open-1',
    followers: 15000,
    scope: 'user.info.basic,video.list',
    accessToken: 'tiktok-live-token-xyz',
    refreshToken: 'tiktok-refresh-xyz',
    expiresInSeconds: 7200,
  });
  // First seed an expiring token, then overwrite with a non-expiring System User Token (expiresInSeconds: null)
  // to verify oauth_token_expires_at is explicitly cleared to NULL.
  await upsertVerifiedOAuthSocialAccount(sql, {
    creatorId,
    platform: 'instagram',
    handle: '@leatest',
    url: 'https://www.instagram.com/leatest/',
    providerAccountId: '17841400000000001',
    followers: 22000,
    scope: 'unified:instagram_basic,instagram_manage_insights',
    accessToken: 'old-expiring-token-123',
    expiresInSeconds: 3600,
  });
  await upsertVerifiedOAuthSocialAccount(sql, {
    creatorId,
    platform: 'instagram',
    handle: '@leatest',
    url: 'https://www.instagram.com/leatest/',
    providerAccountId: '17841400000000001',
    followers: 22000,
    scope: 'unified:instagram_basic,instagram_manage_insights',
    accessToken: 'ig-unified-system-user-token-abc',
    expiresInSeconds: null,
  });
  await sql.query(
    `INSERT INTO creator_social_accounts (
       creator_id, platform, handle, canonical_handle, url, verification_method, verified_at
     ) VALUES ($1, 'youtube', '@leatest', 'leatest', 'https://www.youtube.com/@leatest', 'bio_code', now())`,
    [creatorId],
  );

  // Verify DB stores ciphertext, not plaintext, and non-expiring System User Token has NULL expiry
  const storedAccounts = (await sql.query(
    `SELECT platform, oauth_access_token_enc, oauth_token_expires_at
     FROM creator_social_accounts
     WHERE creator_id = $1 AND oauth_access_token_enc IS NOT NULL`,
    [creatorId],
  )) as Array<{ platform: string; oauth_access_token_enc: string; oauth_token_expires_at: string | null }>;
  assert.equal(storedAccounts.length, 2);
  for (const acc of storedAccounts) {
    assert.ok(acc.oauth_access_token_enc.startsWith('v1.'), 'Token muss verschluesselt als v1.* gespeichert sein');
    assert.ok(!acc.oauth_access_token_enc.includes('token-'), 'Klartext darf nicht in der DB stehen');
    if (acc.platform === 'instagram') {
      assert.equal(acc.oauth_token_expires_at, null, 'Systemnutzer-Token darf kein Ablaufdatum behalten');
    }
  }

  // Insert 6 submissions:
  // 1) YouTube Shorts owned by @leatest (12,000 views -> 60 EUR = 6000 cents)
  // 2) YouTube Shorts owned by STRANGER channel (500,000 views -> MUST be blocked with youtube_channel_mismatch, 0 cents!)
  // 3) TikTok Video (10,000 views -> raw 50 EUR, capped by 100 EUR campaign cap to 40 EUR = 4000 cents!)
  // 4) Instagram Reel (4,500 views -> raw 22.50 EUR, capped at 0 cents since 100 EUR cap is full, views still tracked!)
  // 5) TikTok Deleted Video (missing in video/query -> rejected, spend=0, post_deleted_at set)
  // 6) YouTube Private/Deleted Video (empty items -> rejected, spend=0, post_deleted_at set)
  const subYtOk = crypto.randomUUID();
  const subYtSpoof = crypto.randomUUID();
  const subTtOk = crypto.randomUUID();
  const subIgOk = crypto.randomUUID();
  const subTtDel = crypto.randomUUID();
  const subYtDel = crypto.randomUUID();

  const insertSub = async (
    id: string,
    platform: string,
    url: string,
    minutesAgo: number,
    targetCampId: string = campaignId,
    targetAppId: string = appId,
    targetCreatorId: string = creatorId,
  ) => {
    await sql.query(
      `INSERT INTO brand_campaign_submissions (
         id, campaign_id, application_id, creator_id, platform, content_url, status, created_at
       ) VALUES ($1, $2, $3, $4, $5, $6, 'approved', now() - ($7 || ' minutes')::interval)`,
      [id, targetCampId, targetAppId, targetCreatorId, platform, url, String(minutesAgo)],
    );
  };
  await insertSub(subYtOk, 'youtube', 'https://www.youtube.com/shorts/YtOkVideo01', 60);
  await insertSub(subYtSpoof, 'youtube', 'https://www.youtube.com/shorts/YtSpoof9999', 50);
  await insertSub(subTtOk, 'tiktok', 'https://www.tiktok.com/@leatest/video/7400000000000000001', 40);
  await insertSub(subIgOk, 'instagram', 'https://www.instagram.com/reel/IgReelOk99/', 30);
  await insertSub(subTtDel, 'tiktok', 'https://www.tiktok.com/@leatest/video/7400000000000000999', 20);
  await insertSub(subYtDel, 'youtube', 'https://www.youtube.com/watch?v=YtGone99999', 10);

  let handleLookupCalls = 0;
  const mockFetch: FetchLike = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

    // YouTube Data API v3 channels?forHandle=
    if (url.startsWith('https://www.googleapis.com/youtube/v3/channels')) {
      handleLookupCalls += 1;
      const parsed = new URL(url);
      const handle = parsed.searchParams.get('forHandle');
      if (handle === 'leatest') {
        return new Response(JSON.stringify({ items: [{ id: 'UCLeaTestChannel001' }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ items: [] }), { status: 200 });
    }

    // YouTube Data API v3 videos
    if (url.startsWith('https://www.googleapis.com/youtube/v3/videos')) {
      const parsed = new URL(url);
      assert.ok(parsed.searchParams.get('part')?.includes('snippet'), 'YouTube API muss snippet fuer Channel-Check laden');
      const vid = parsed.searchParams.get('id');
      if (vid === 'YtOkVideo01') {
        return new Response(JSON.stringify({
          items: [{
            id: 'YtOkVideo01',
            snippet: { channelId: 'UCLeaTestChannel001' },
            status: { privacyStatus: 'public' },
            statistics: { viewCount: '12000', likeCount: '640', commentCount: '42' },
          }],
        }), { status: 200 });
      }
      if (vid === 'YtSpoof9999') {
        return new Response(JSON.stringify({
          items: [{
            id: 'YtSpoof9999',
            snippet: { channelId: 'UCStrangerChannel99' },
            status: { privacyStatus: 'public' },
            statistics: { viewCount: '500000', likeCount: '25000', commentCount: '900' },
          }],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ items: [] }), { status: 200 });
    }

    // TikTok Display API v2 video/query
    if (url.startsWith('https://open.tiktokapis.com/v2/video/query/')) {
      const auth = (init?.headers as Record<string, string>)?.Authorization || '';
      const body = JSON.parse(String(init?.body || '{}')) as { filters?: { video_ids?: string[] } };
      const vid = body.filters?.video_ids?.[0];
      if (vid === '7400000000000000001') {
        assert.equal(auth, 'Bearer tiktok-live-token-xyz');
        return new Response(JSON.stringify({
          data: {
            videos: [{
              id: '7400000000000000001',
              view_count: 10000,
              like_count: 910,
              comment_count: 55,
              share_count: 130,
            }],
          },
          error: { code: 'ok', message: '' },
        }), { status: 200 });
      }
      if (vid === '7400000000000001001' || vid === '7400000000000001002') {
        return new Response(JSON.stringify({
          data: {
            videos: [{ id: vid, view_count: 200_000, like_count: 8_000, comment_count: 300, share_count: 450 }],
          },
          error: { code: 'ok', message: '' },
        }), { status: 200 });
      }
      if (vid === '7400000000000001003' || vid === '7400000000000001004') {
        return new Response(JSON.stringify({
          data: {
            videos: [{ id: vid, view_count: 300_000, like_count: 12_000, comment_count: 500, share_count: 900 }],
          },
          error: { code: 'ok', message: '' },
        }), { status: 200 });
      }
      // Deleted video: not present in videos array
      return new Response(JSON.stringify({
        data: { videos: [] },
        error: { code: 'ok', message: '' },
      }), { status: 200 });
    }

    // Meta Graph API v27.0 (Unified Login) /{ig-user-id}/media
    if (url.startsWith('https://graph.facebook.com/v27.0/17841400000000001/media')) {
      assert.ok(url.includes('access_token=ig-unified-system-user-token-abc'));
      return new Response(JSON.stringify({
        data: [{
          id: '17999999999999999',
          permalink: 'https://www.instagram.com/reel/IgReelOk99/',
          like_count: 320,
          comments_count: 19,
        }],
      }), { status: 200 });
    }

    // Meta Graph API v27.0 /{media-id}/insights?metric=views,shares
    if (url.startsWith('https://graph.facebook.com/v27.0/17999999999999999/insights')) {
      const parsed = new URL(url);
      assert.equal(parsed.searchParams.get('metric'), 'views,shares');
      return new Response(JSON.stringify({
        data: [
          { name: 'views', values: [{ value: 4500 }] },
          { name: 'shares', values: [{ value: 80 }] },
        ],
      }), { status: 200 });
    }

    throw new Error(`Unexpected fetch URL in test: ${url}`);
  };

  const summary = await syncActiveCampaignSubmissionViews(sql, {
    limit: 20,
    fetchFn: mockFetch,
    youtubeApiKey: 'yt-test-api-key',
  });

  assert.equal(summary.checked, 6);
  assert.equal(summary.updated, 3);
  assert.equal(summary.deletedMarked, 2);
  assert.equal(summary.skippedUnconfigured, 0);
  assert.equal(summary.skippedCutoff, 0);
  assert.equal(summary.errors.length, 1);
  assert.equal(summary.errors[0].error, 'youtube_channel_mismatch');
  assert.equal(handleLookupCalls, 1, 'Aufgeloeste YouTube-Channel-ID muss gecacht werden (nur 1 channels-Call fuer 2 Videos)');

  // Verify cached provider_account_id on YouTube account
  const [cachedYtAcc] = (await sql.query(
    `SELECT provider_account_id FROM creator_social_accounts WHERE creator_id = $1 AND platform = 'youtube'`,
    [creatorId],
  )) as Array<{ provider_account_id: string | null }>;
  assert.equal(cachedYtAcc.provider_account_id, 'UCLeaTestChannel001');

  const updatedSubs = (await sql.query(
    `SELECT id, status, views, likes, comments, shares, spend_eur_cents, metrics_source, external_post_id, post_deleted_at, review_note, last_sync_error
     FROM brand_campaign_submissions`,
  )) as Array<Record<string, unknown>>;
  const byId = new Map(updatedSubs.map((r) => [String(r.id), r]));

  const ytOk = byId.get(subYtOk)!;
  assert.equal(ytOk.views, 12000);
  assert.equal(ytOk.spend_eur_cents, 6000);
  assert.equal(ytOk.metrics_source, 'api');
  assert.equal(ytOk.external_post_id, 'YtOkVideo01');

  const ytSpoof = byId.get(subYtSpoof)!;
  assert.equal(ytSpoof.views, 0, 'Fremdes YouTube-Video darf niemals Views oder Spend gutgeschrieben bekommen');
  assert.equal(ytSpoof.spend_eur_cents, 0);
  assert.equal(ytSpoof.last_sync_error, 'youtube_channel_mismatch');

  const ttOk = byId.get(subTtOk)!;
  assert.equal(ttOk.views, 10000);
  assert.equal(ttOk.shares, 130);
  assert.equal(ttOk.spend_eur_cents, 4000, 'Kampagnen-Deckel 100 EUR darf nicht ueberschritten werden');

  const igOk = byId.get(subIgOk)!;
  assert.equal(igOk.views, 4500);
  assert.equal(igOk.shares, 80);
  assert.equal(igOk.spend_eur_cents, 0, 'Deckel bereits ausgeschoepft -> 0 Cent weiterer Spend');
  assert.equal(igOk.external_post_id, '17999999999999999');

  const ttDel = byId.get(subTtDel)!;
  assert.equal(ttDel.status, 'rejected');
  assert.equal(ttDel.spend_eur_cents, 0);
  assert.ok(ttDel.post_deleted_at, 'Geloeschter TikTok-Post muss post_deleted_at setzen');
  assert.ok(String(ttDel.review_note).includes('nicht mehr öffentlich'));

  const ytDel = byId.get(subYtDel)!;
  assert.equal(ytDel.status, 'rejected');
  assert.equal(ytDel.spend_eur_cents, 0);
  assert.ok(ytDel.post_deleted_at, 'Geloeschter/privater YouTube-Post muss post_deleted_at setzen');

  const [snapCount] = (await sql.query(`SELECT count(*)::int AS cnt FROM brand_campaign_metric_snapshots`)) as Array<{ cnt: number }>;
  assert.equal(snapCount.cnt, 3, '3 aktive Beitraege muessen 3 Metric-Snapshots erzeugen');

  // 4. Nebelkind Scenario: 1.500 EUR Budget (15 % Fee -> 1.275 EUR Creator-Pool), 2 EUR TKP, max. 500 EUR / Creator, Cutoff 20.01.2027
  const nebelBrandId = crypto.randomUUID();
  const nebelCampId = crypto.randomUUID();
  await sql.query(
    `INSERT INTO brand_accounts (id, email, contact_name, company_name)
     VALUES ($1, 'pilot@nebelkind.de', 'Nebelkind Team', 'Nebelkind')`,
    [nebelBrandId],
  );
  await ensureBrandWallet(sql as unknown as Parameters<typeof ensureBrandWallet>[0], nebelBrandId);
  await sql.query(`UPDATE brand_wallets SET available_cents = 150000 WHERE brand_id = $1`, [nebelBrandId]);
  await sql.query(
    `INSERT INTO brand_campaigns (
       id, public_id, brand_id, title, brand_display_name, compensation_model,
       tkp_eur_cents, total_budget_eur, max_payout_per_creator_cents, counting_ends_at,
       platforms, status
     ) VALUES (
       $1, 'CMP-AB12CD34', $2, 'Nebelkind Cap Testkampagne', 'Nebelkind', 'tkp',
       200, 1500, 50000, $3::timestamptz, ARRAY['tiktok'], 'active'
     )`,
    [nebelCampId, nebelBrandId, parseCountingEndsAt('20.01.2027')],
  );
  await reserveCampaignBudget(sql as unknown as Parameters<typeof reserveCampaignBudget>[0], {
    brandId: nebelBrandId,
    campaignId: nebelCampId,
    budgetCapCents: 150_000,
    platformFeeBps: 1500, // -> creator_pool_cap_cents = 127_500 (1.275 EUR)
  });

  const nebelCreators = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  const nebelApps: string[] = [];
  for (let i = 0; i < 3; i += 1) {
    await sql.query(
      `INSERT INTO creator_profiles (id, public_id, display_name, status)
       VALUES ($1, $2, $3, 'active')`,
      [nebelCreators[i], `UGC-AB12CD340${i + 1}`, `Nebel Creator ${i + 1}`],
    );
    const appRowId = crypto.randomUUID();
    nebelApps.push(appRowId);
    await sql.query(
      `INSERT INTO brand_campaign_applications (id, campaign_id, creator_id, status)
       VALUES ($1, $2, $3, 'selected')`,
      [appRowId, nebelCampId, nebelCreators[i]],
    );
    await upsertVerifiedOAuthSocialAccount(sql, {
      creatorId: nebelCreators[i],
      platform: 'tiktok',
      handle: `@nebelc${i + 1}`,
      url: `https://www.tiktok.com/@nebelc${i + 1}`,
      providerAccountId: `tt-nebel-${i + 1}`,
      followers: 20_000,
      scope: 'user.info.basic,video.list',
      accessToken: `tiktok-nebel-token-${i + 1}`,
      expiresInSeconds: 7200,
    });
  }

  // Creator 1 posts 2 clips (200k + 200k views -> raw 400 + 400 = 800 EUR -> capped at 500 EUR total!)
  // Creator 2 posts 1 clip (300k views -> raw 600 EUR -> capped at 500 EUR!)
  // Creator 3 posts 1 clip (300k views -> raw 600 EUR -> creator cap 500 EUR, pool remaining 275 EUR -> 275 EUR!)
  const nSub1a = crypto.randomUUID();
  const nSub1b = crypto.randomUUID();
  const nSub2 = crypto.randomUUID();
  const nSub3 = crypto.randomUUID();
  await insertSub(nSub1a, 'tiktok', 'https://www.tiktok.com/@nebelc1/video/7400000000000001001', 40, nebelCampId, nebelApps[0], nebelCreators[0]);
  await insertSub(nSub1b, 'tiktok', 'https://www.tiktok.com/@nebelc1/video/7400000000000001002', 30, nebelCampId, nebelApps[0], nebelCreators[0]);
  await insertSub(nSub2, 'tiktok', 'https://www.tiktok.com/@nebelc2/video/7400000000000001003', 20, nebelCampId, nebelApps[1], nebelCreators[1]);
  await insertSub(nSub3, 'tiktok', 'https://www.tiktok.com/@nebelc3/video/7400000000000001004', 10, nebelCampId, nebelApps[2], nebelCreators[2]);

  const nebelBeforeCutoff = await syncActiveCampaignSubmissionViews(sql, {
    campaignId: nebelCampId,
    limit: 20,
    fetchFn: mockFetch,
    youtubeApiKey: 'yt-test-api-key',
    now: new Date('2027-01-20T20:00:00.000Z'), // 21:00 MEZ am 20.01.2027 -> noch aktiv
  });
  assert.equal(nebelBeforeCutoff.checked, 4);
  assert.equal(nebelBeforeCutoff.updated, 4);
  assert.equal(nebelBeforeCutoff.skippedCutoff, 0);

  const nebelSubs = (await sql.query(
    `SELECT id, creator_id, views, spend_eur_cents FROM brand_campaign_submissions WHERE campaign_id = $1`,
    [nebelCampId],
  )) as Array<{ id: string; creator_id: string; views: number; spend_eur_cents: number }>;
  const nebelById = new Map(nebelSubs.map((r) => [r.id, r]));

  assert.equal(nebelById.get(nSub1a)!.spend_eur_cents, 40_000, 'Clip 1a: 200k Views @ 2 EUR = 400 EUR');
  assert.equal(nebelById.get(nSub1b)!.spend_eur_cents, 10_000, 'Clip 1b: Creator-Cap 500 EUR laesst nur noch 100 EUR zu');
  assert.equal(nebelById.get(nSub2)!.spend_eur_cents, 50_000, 'Creator 2: 300k Views -> gedeckelt bei 500 EUR');
  assert.equal(nebelById.get(nSub3)!.spend_eur_cents, 27_500, 'Creator 3: Netto-Creator-Pool 1.275 EUR laesst exakt 275 EUR uebrig');

  const nebelTotalSpend = nebelSubs.reduce((sum, r) => sum + Number(r.spend_eur_cents), 0);
  assert.equal(nebelTotalSpend, 127_500, 'Gesamter Creator-Spend darf 1.275 EUR Netto-Pool nie ueberschreiten');

  // Verify computeCampaignReport also honors maxPayoutPerCreatorCents
  const nebelReport = computeCampaignReport(
    nebelSubs.map((r, idx) => ({
      id: r.id,
      applicationId: 'app',
      creatorPublicId: r.creator_id,
      creatorName: `Creator ${idx}`,
      platform: 'tiktok' as const,
      contentUrl: 'https://tiktok.com',
      title: 'Clip',
      status: 'approved' as const,
      views: Number(r.views),
      likes: 1000,
      comments: 100,
      shares: 100,
      spendEurCents: Number(r.spend_eur_cents),
      tkpEarnedEur: Math.round(((Number(r.views) / 1000) * 2) * 100) / 100,
      billedBlocks: Math.floor(Number(r.views) / 1000),
      reviewNote: '',
      checklistPassed: true,
      engagementRatePct: 0.6,
      effectiveCpmEur: 2,
      metricsSource: 'api' as const,
      lastTrackedAt: null,
      createdAt: new Date().toISOString(),
    })),
    {
      totalBudgetEur: 1275,
      compensationModel: 'tkp',
      tkpEurCents: 200,
      maxPayoutPerCreatorCents: 50_000,
    },
  );
  for (const row of nebelReport.byCreator) {
    assert.ok(row.tkpEarnedEur <= 500, `Creator-Report darf 500 EUR nicht ueberschreiten (got ${row.tkpEarnedEur})`);
    assert.equal(row.creatorCapReached, true);
  }
  assert.equal(nebelReport.cappedPayoutEur, 1275);

  // Cutoff freeze check: 2 seconds after 20.01.2027 23:59:59 MEZ -> NO submissions synced!
  const nebelAfterCutoff = await syncActiveCampaignSubmissionViews(sql, {
    campaignId: nebelCampId,
    limit: 20,
    fetchFn: async () => {
      throw new Error('Nach Zählende darf keine Social-API mehr aufgerufen werden!');
    },
    youtubeApiKey: 'yt-test-api-key',
    now: new Date('2027-01-20T23:00:01.000Z'), // 00:00:01 MEZ am 21.01.2027
  });
  assert.equal(nebelAfterCutoff.checked, 0);
  assert.equal(nebelAfterCutoff.updated, 0);
  assert.equal(nebelAfterCutoff.skippedCutoff, 4, 'Alle 4 Nebelkind-Clips muessen nach Stichtag eingefroren bleiben');
  console.log('OK: Nebelkind-Szenario (500 EUR Creator-Cap, 1.275 EUR Netto-Pool, Stichtag-Freeze 20.01.2027)');

  // 5. Verify graceful skip when creator has no OAuth token OR no verified YouTube channel
  const creatorNoAuth = crypto.randomUUID();
  const appNoAuth = crypto.randomUUID();
  const subUnconfiguredIg = crypto.randomUUID();
  const subUnverifiedYt = crypto.randomUUID();
  await sql.query(
    `INSERT INTO creator_profiles (id, public_id, display_name, status) VALUES ($1, 'UGC-DD33EE44FF', 'Ohne OAuth', 'active')`,
    [creatorNoAuth],
  );
  await sql.query(
    `INSERT INTO brand_campaign_applications (id, campaign_id, creator_id, status) VALUES ($1, $2, $3, 'selected')`,
    [appNoAuth, campaignId, creatorNoAuth],
  );
  await sql.query(
    `INSERT INTO brand_campaign_submissions (id, campaign_id, application_id, creator_id, platform, content_url, status)
     VALUES
       ($1, $2, $3, $4, 'instagram', 'https://www.instagram.com/reel/NoTokenReel/', 'approved'),
       ($5, $2, $3, $4, 'youtube', 'https://www.youtube.com/shorts/YtOkVideo01', 'approved')`,
    [subUnconfiguredIg, campaignId, appNoAuth, creatorNoAuth, subUnverifiedYt],
  );

  const skipSummary = await syncActiveCampaignSubmissionViews(sql, {
    campaignId,
    limit: 10,
    fetchFn: mockFetch,
    youtubeApiKey: 'yt-test-api-key',
  });
  assert.equal(skipSummary.skippedUnconfigured, 2, 'Unverbundenes Instagram & unverifizierter YouTube-Kanal muessen uebersprungen werden');
  assert.equal(skipSummary.deletedMarked, 0);

  const [igSkipRow] = (await sql.query(`SELECT last_sync_error, views FROM brand_campaign_submissions WHERE id = $1`, [subUnconfiguredIg])) as Array<{ last_sync_error: string; views: number }>;
  const [ytSkipRow] = (await sql.query(`SELECT last_sync_error, views FROM brand_campaign_submissions WHERE id = $1`, [subUnverifiedYt])) as Array<{ last_sync_error: string; views: number }>;
  assert.equal(igSkipRow.last_sync_error, 'instagram_oauth_not_connected');
  assert.equal(ytSkipRow.last_sync_error, 'youtube_channel_not_verified');
  assert.equal(ytSkipRow.views, 0);

  // 6. TikTok Display API Profile Showcase (user.info.* + video.list max 5) & Migration 032 Privacy
  const pubColsAfter032 = (await sql.query(
    `SELECT column_name FROM information_schema.columns WHERE table_name = 'creator_search_public'`,
  )) as Array<{ column_name: string }>;
  assert.equal(
    pubColsAfter032.some((c) => /oauth|token/i.test(c.column_name)),
    false,
    'creator_search_public darf nach Migration 032 weiterhin keine oauth_*- oder token-Spalten enthalten',
  );

  const showcaseMockFetch: FetchLike = async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.startsWith('https://open.tiktokapis.com/v2/user/info/')) {
      assert.ok(url.includes('avatar_url'), 'user/info muss avatar_url anfordern');
      assert.ok(url.includes('bio_description'), 'user/info muss bio_description anfordern');
      assert.ok(url.includes('profile_deep_link'), 'user/info muss profile_deep_link anfordern');
      assert.ok(url.includes('is_verified'), 'user/info muss is_verified anfordern');
      assert.ok(url.includes('follower_count'), 'user/info muss follower_count anfordern');
      assert.ok(url.includes('likes_count'), 'user/info muss likes_count anfordern');
      assert.ok(url.includes('video_count'), 'user/info muss video_count anfordern');
      return new Response(
        JSON.stringify({
          data: {
            user: {
              open_id: 'tt-showcase-open-id',
              username: 'gorden_ugc',
              display_name: 'Gorden UGC',
              avatar_url: 'https://p16-sign-va.tiktokcdn.com/avatar.jpeg',
              bio_description: 'UGC Creator aus Deutschland',
              profile_deep_link: 'https://www.tiktok.com/@gorden_ugc',
              is_verified: false,
              follower_count: 4210,
              following_count: 180,
              likes_count: 98500,
              video_count: 47,
            },
          },
          error: { code: 'ok', message: '' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.startsWith('https://open.tiktokapis.com/v2/video/list/')) {
      return new Response(
        JSON.stringify({
          data: {
            videos: Array.from({ length: 7 }, (_, i) => ({
              id: `750000000000000000${i + 1}`,
              title: `Test-Clip #${i + 1}`,
              video_description: `Beschreibung ${i + 1}`,
              cover_image_url: `https://p16-sign-va.tiktokcdn.com/cover-${i + 1}.jpeg`,
              share_url: `https://www.tiktok.com/@gorden_ugc/video/750000000000000000${i + 1}`,
              create_time: 1765000000 - i * 86400,
              view_count: (i + 1) * 1200,
              like_count: (i + 1) * 90,
              comment_count: (i + 1) * 12,
              share_count: (i + 1) * 5,
            })),
          },
          error: { code: 'ok', message: '' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response('unexpected', { status: 404 });
  };

  const parsedProfile = await fetchTikTokUserProfile('tt-live-token', showcaseMockFetch);
  assert.ok(parsedProfile);
  assert.equal(parsedProfile.displayName, 'Gorden UGC');
  assert.equal(parsedProfile.username, 'gorden_ugc');
  assert.equal(parsedProfile.avatarUrl, 'https://p16-sign-va.tiktokcdn.com/avatar.jpeg');
  assert.equal(parsedProfile.bio, 'UGC Creator aus Deutschland');
  assert.equal(parsedProfile.profileDeepLink, 'https://www.tiktok.com/@gorden_ugc');
  assert.equal(parsedProfile.isVerified, false);
  assert.equal(parsedProfile.followerCount, 4210);
  assert.equal(parsedProfile.likesCount, 98500);
  assert.equal(parsedProfile.videoCount, 47);

  const parsedVideos = await fetchTikTokRecentVideos('tt-live-token', {
    maxCount: 5,
    username: 'gorden_ugc',
    fetchFn: showcaseMockFetch,
  });
  assert.equal(parsedVideos.ok, true);
  if (parsedVideos.ok) {
    assert.equal(parsedVideos.videos.length, 5, 'video.list muss auf max. 5 Videos begrenzt sein');
    assert.equal(parsedVideos.videos[0].coverImageUrl, 'https://p16-sign-va.tiktokcdn.com/cover-1.jpeg');
    assert.equal(parsedVideos.videos[0].title, 'Test-Clip #1');
    assert.equal(parsedVideos.videos[0].views, 1200);
    assert.ok(parsedVideos.videos[0].createTime);
  }

  // Persist & live-load showcase via loadCreatorTikTokShowcase + verify cache fallback
  const showcaseCreatorId = crypto.randomUUID();
  await sql.query(
    `INSERT INTO creator_profiles (id, public_id, display_name, status) VALUES ($1, 'UGC-EE44FF5501', 'Gorden Review', 'active')`,
    [showcaseCreatorId],
  );
  await upsertVerifiedOAuthSocialAccount(sql, {
    creatorId: showcaseCreatorId,
    platform: 'tiktok',
    handle: 'gorden_ugc',
    url: 'https://www.tiktok.com/@gorden_ugc',
    providerAccountId: 'tt-showcase-open-id',
    followers: 4210,
    scope: 'user.info.basic,user.info.profile,user.info.stats,video.list',
    accessToken: 'tt-live-token',
    refreshToken: 'tt-refresh-token',
    expiresInSeconds: 3600,
    profileMeta: { profile: parsedProfile, videos: parsedVideos.ok ? parsedVideos.videos : [] },
  });

  const liveShowcase = await loadCreatorTikTokShowcase(sql, showcaseCreatorId, { fetchFn: showcaseMockFetch });
  assert.ok(liveShowcase);
  assert.equal(liveShowcase.source, 'live');
  assert.equal(liveShowcase.profile.likesCount, 98500);
  assert.equal(liveShowcase.profile.videoCount, 47);
  assert.equal(liveShowcase.videos.length, 5);

  const cachedFallbackShowcase = await loadCreatorTikTokShowcase(sql, showcaseCreatorId, {
    fetchFn: async () => new Response('tiktok down', { status: 503 }),
  });
  assert.ok(cachedFallbackShowcase);
  assert.equal(cachedFallbackShowcase.source, 'cached');
  assert.equal(cachedFallbackShowcase.profile.displayName, 'Gorden UGC');
  assert.equal(cachedFallbackShowcase.videos.length, 5);
  console.log('OK: TikTok-Profil-Showcase (alle 8 Felder + max. 5 Videos + Cache-Fallback)');

  // 7. Private interne TikTok-Review-Testkampagne (nur Ziel-Creator, 0 EUR Auszahlung, echtes View-Tracking)
  const internalFirst = await ensureInternalTikTokReviewCampaign(sql, showcaseCreatorId);
  assert.equal(internalFirst.created, true);
  assert.equal(internalFirst.applicationStatus, 'selected');
  assert.match(internalFirst.publicId, /^CMP-[A-F0-9]{8}$/);

  const internalSecond = await ensureInternalTikTokReviewCampaign(sql, showcaseCreatorId);
  assert.equal(internalSecond.created, false);
  assert.equal(internalSecond.publicId, internalFirst.publicId);

  const foundInternal = await findInternalTikTokReviewCampaignForCreator(sql, showcaseCreatorId);
  assert.ok(foundInternal);
  assert.equal(foundInternal.publicId, internalFirst.publicId);

  // Target creator sees it ONLY in myCampaigns (not openCampaigns)
  const ownerCampaigns = await listCreatorCampaigns(sql, showcaseCreatorId);
  assert.equal(
    ownerCampaigns.myCampaigns.some((c) => c.campaignPublicId === internalFirst.publicId),
    true,
    'Ziel-Creator muss die interne TikTok-Testkampagne unter Meine Kampagnen sehen',
  );
  assert.equal(
    ownerCampaigns.openCampaigns.some((c) => c.campaignPublicId === internalFirst.publicId),
    false,
    'Interne Testkampagne darf nie in openCampaigns auftauchen',
  );

  // Any other creator sees it NEITHER in myCampaigns NOR in openCampaigns
  const otherCreatorCampaigns = await listCreatorCampaigns(sql, creatorNoAuth);
  assert.equal(
    otherCreatorCampaigns.myCampaigns.some((c) => c.campaignPublicId === internalFirst.publicId),
    false,
    'Andere Creator duerfen die interne Testkampagne nicht in myCampaigns sehen',
  );
  assert.equal(
    otherCreatorCampaigns.openCampaigns.some((c) => c.campaignPublicId === internalFirst.publicId),
    false,
    'Andere Creator duerfen die interne Testkampagne nicht in openCampaigns sehen',
  );

  // Submitting a TikTok clip syncs real TikTok views while keeping spend_eur_cents strictly 0!
  const [ownerAppRow] = (await sql.query(
    `SELECT id FROM brand_campaign_applications WHERE campaign_id = $1 AND creator_id = $2 LIMIT 1`,
    [internalFirst.id, showcaseCreatorId],
  )) as Array<{ id: string }>;
  const reviewSubId = crypto.randomUUID();
  await insertSub(
    reviewSubId,
    'tiktok',
    'https://www.tiktok.com/@gorden_ugc/video/7400000000000001001',
    0,
    internalFirst.id,
    ownerAppRow.id,
    showcaseCreatorId,
  );
  const reviewSync = await syncActiveCampaignSubmissionViews(sql, {
    campaignId: internalFirst.id,
    limit: 10,
    fetchFn: mockFetch,
  });
  assert.equal(reviewSync.updated, 1);
  const [reviewSubRow] = (await sql.query(
    `SELECT views, spend_eur_cents, metrics_source FROM brand_campaign_submissions WHERE id = $1`,
    [reviewSubId],
  )) as Array<{ views: number; spend_eur_cents: number; metrics_source: string }>;
  assert.equal(Number(reviewSubRow.views), 200_000, 'Echte TikTok-Views muessen synchronisiert werden');
  assert.equal(Number(reviewSubRow.spend_eur_cents), 0, 'Interne Testkampagne darf niemals echte Auszahlung erzeugen');
  assert.equal(reviewSubRow.metrics_source, 'api');
  console.log('OK: Interne TikTok-Review-Testkampagne (exklusiv sichtbar, echtes View-Tracking, 0 EUR Auszahlung)');

  // 8. Meta Unified Login (v27.0 /me/assigned_instagram_accounts + /{ig-user-id} + /{ig-user-id}/media + /{media-id}/insights)
  const unifiedMetaFetch: FetchLike = async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('/v27.0/me?') && url.includes('fields=client_business_id')) {
      return new Response(JSON.stringify({ id: 'sys-user-1', client_business_id: 'biz-99887766' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.includes('/v27.0/me/assigned_instagram_accounts')) {
      // Simulate minimal id+username response on edge so hydration via /{ig-user-id} is verified too
      return new Response(
        JSON.stringify({
          data: [{ id: '17841499999999999', username: 'gorden_ig_creator' }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.includes('/v27.0/17841499999999999?')) {
      return new Response(
        JSON.stringify({
          id: '17841499999999999',
          username: 'gorden_ig_creator',
          name: 'Gorden IG',
          followers_count: 8420,
          media_count: 63,
          profile_picture_url: 'https://scontent.cdninstagram.com/avatar.jpg',
          biography: 'UGC Reels & Creator DACH',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.includes('/v27.0/17841499999999999/media')) {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: '18000000000000001',
              caption: 'Mein neues UGC Reel',
              media_type: 'VIDEO',
              media_product_type: 'REELS',
              thumbnail_url: 'https://scontent.cdninstagram.com/reel-thumb-1.jpg',
              permalink: 'https://www.instagram.com/reel/UnifiedReel01/',
              timestamp: '2026-12-10T12:00:00+0000',
              like_count: 340,
              comments_count: 28,
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.includes('/v27.0/18000000000000001/insights')) {
      const parsed = new URL(url);
      assert.equal(parsed.searchParams.get('metric'), 'views,shares');
      return new Response(
        JSON.stringify({
          data: [
            { name: 'views', values: [{ value: 19450 }] },
            { name: 'shares', values: [{ value: 87 }] },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response(`unexpected: ${url}`, { status: 404 });
  };

  // Omit graphVersion to prove default is v27.0
  const unifiedResolved = await resolveUnifiedInstagramAccounts('ig-unified-sys-token', {
    fetchFn: unifiedMetaFetch,
  });
  assert.equal(unifiedResolved.ok, true);
  if (unifiedResolved.ok) {
    assert.equal(unifiedResolved.mode, 'unified');
    assert.equal(unifiedResolved.clientBusinessId, 'biz-99887766');
    assert.equal(unifiedResolved.account.igUserId, '17841499999999999');
    assert.equal(unifiedResolved.account.username, 'gorden_ig_creator');
    assert.equal(unifiedResolved.account.followerCount, 8420);
    assert.equal(unifiedResolved.account.mediaCount, 63);
    assert.equal(unifiedResolved.account.bio, 'UGC Reels & Creator DACH');
  }

  // Empty /me/assigned_instagram_accounts returns no_business_account cleanly (no legacy page endpoint calls)
  const emptyAssignedUrls: string[] = [];
  const emptyAssignedResolved = await resolveUnifiedInstagramAccounts('ig-empty-token', {
    fetchFn: async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      emptyAssignedUrls.push(url);
      if (url.includes('/v27.0/me/assigned_instagram_accounts')) {
        return new Response(JSON.stringify({ data: [] }), { status: 200 });
      }
      if (url.includes('/v27.0/me?')) {
        return new Response(JSON.stringify({ id: 'sys-user-empty' }), { status: 200 });
      }
      throw new Error(`Unexpected legacy endpoint called: ${url}`);
    },
  });
  assert.deepEqual(emptyAssignedResolved, { ok: false, reason: 'no_business_account' });
  assert.equal(emptyAssignedUrls.some((u) => u.includes('/v27.0/me/assigned_instagram_accounts')), true);

  const igMediaRes = await fetchInstagramRecentMedia('17841499999999999', 'ig-unified-sys-token', {
    maxCount: 5,
    fetchFn: unifiedMetaFetch,
  });
  assert.equal(igMediaRes.ok, true);
  if (igMediaRes.ok) {
    assert.equal(igMediaRes.media.length, 1);
    assert.equal(igMediaRes.media[0].views, 19450);
    assert.equal(igMediaRes.media[0].shares, 87);
    assert.equal(igMediaRes.media[0].thumbnailUrl, 'https://scontent.cdninstagram.com/reel-thumb-1.jpg');
  }

  // Persist Unified Login IG connection, verify loadCreatorInstagramShowcase live + cache fallback + view-sync on internal review campaign
  await upsertVerifiedOAuthSocialAccount(sql, {
    creatorId: showcaseCreatorId,
    platform: 'instagram',
    handle: 'gorden_ig_creator',
    url: 'https://www.instagram.com/gorden_ig_creator/',
    providerAccountId: '17841499999999999',
    followers: 8420,
    scope: 'unified:instagram_basic,instagram_manage_insights',
    accessToken: 'ig-unified-sys-token',
    expiresInSeconds: null,
    profileMeta: unifiedResolved.ok && igMediaRes.ok
      ? { profile: unifiedResolved.account, media: igMediaRes.media, clientBusinessId: unifiedResolved.clientBusinessId }
      : null,
  });

  const liveIgShowcase = await loadCreatorInstagramShowcase(sql, showcaseCreatorId, {
    fetchFn: unifiedMetaFetch,
  });
  assert.ok(liveIgShowcase);
  assert.equal(liveIgShowcase.source, 'live');
  assert.equal(liveIgShowcase.profile.loginMode, 'unified');
  assert.equal(liveIgShowcase.profile.clientBusinessId, 'biz-99887766');
  assert.equal(liveIgShowcase.media[0].views, 19450);

  const cachedIgShowcase = await loadCreatorInstagramShowcase(sql, showcaseCreatorId, {
    fetchFn: async () => new Response('meta down', { status: 503 }),
  });
  assert.ok(cachedIgShowcase);
  assert.equal(cachedIgShowcase.source, 'cached');
  assert.equal(cachedIgShowcase.profile.username, 'gorden_ig_creator');
  assert.equal(cachedIgShowcase.media[0].views, 19450);

  // Sync an Instagram Reel on the internal review campaign -> real views tracked, spend stays 0 EUR
  const reviewIgSubId = crypto.randomUUID();
  await insertSub(
    reviewIgSubId,
    'instagram',
    'https://www.instagram.com/reel/UnifiedReel01/',
    0,
    internalFirst.id,
    ownerAppRow.id,
    showcaseCreatorId,
  );
  const reviewIgSync = await syncActiveCampaignSubmissionViews(sql, {
    campaignId: internalFirst.id,
    limit: 10,
    fetchFn: async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('graph.facebook.com')) return unifiedMetaFetch(input, init);
      return mockFetch(input, init);
    },
  });
  assert.equal(reviewIgSync.updated >= 1, true);
  const [reviewIgSubRow] = (await sql.query(
    `SELECT views, shares, spend_eur_cents, metrics_source FROM brand_campaign_submissions WHERE id = $1`,
    [reviewIgSubId],
  )) as Array<{ views: number; shares: number; spend_eur_cents: number; metrics_source: string }>;
  assert.equal(Number(reviewIgSubRow.views), 19450, 'Unified Login IG-Views muessen synchronisiert werden');
  assert.equal(Number(reviewIgSubRow.shares), 87);
  assert.equal(Number(reviewIgSubRow.spend_eur_cents), 0, 'Interne Review-Testkampagne bleibt bei 0 EUR Auszahlung');
  assert.equal(reviewIgSubRow.metrics_source, 'api');
  console.log('OK: Meta Unified Login v27.0 (/me/assigned_instagram_accounts, Showcase, Insights-Views)');

  await db.close();
  console.log('OK: Alle View-Sync, TikTok-Review & Meta-Unified-Login Tests bestanden.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
