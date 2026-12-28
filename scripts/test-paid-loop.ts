import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { NextRequest } from 'next/server';
import { getDatabase } from '../app/lib/database';
import { CREATOR_SESSION_COOKIE, signSession } from '../app/lib/creator-session';
import { BRAND_SESSION_COOKIE, signBrandSession } from '../app/lib/brand-session';
import {
  createBrandCampaign,
  createBrandLoginToken,
  getBrandAccount,
  listCreatorCampaigns,
  upsertBrandAccount,
} from '../app/lib/brand-workspace';
import { isBrandSuperAdminAccount } from '../app/lib/brand-superadmin';
import {
  createPendingTopup,
  ensureBrandWallet,
  ensureCreatorBalance,
  settleFixedVideoSubmission,
  settleTopupIdempotently,
} from '../app/lib/payments-ledger';
import {
  calculateCampaignBudgetBreakdown,
  calculateCountedTkpCents,
  calculateFixedVideoBudgetBreakdown,
  calculateIncludedFeeForCreatorPayoutCents,
} from '../app/lib/platform-pricing';
import { POST as postStartCampaign } from '../app/api/brand/start-campaign/route';
import { POST as postSearchEvent } from '../app/api/search/event/route';
import { POST as postBrandVerify } from '../app/api/brand/login/verify/route';
import { POST as postBrandCampaigns } from '../app/api/brand/campaigns/route';
import { GET as getBrandCampaign, PATCH as patchBrandCampaign } from '../app/api/brand/campaigns/[id]/route';
import { GET as getCampaignCostSummaryPdf } from '../app/api/brand/campaigns/[id]/cost-summary.pdf/route';
import { POST as postReserveBudget } from '../app/api/brand/campaigns/[id]/reserve/route';
import { POST as postSettleCampaign } from '../app/api/brand/campaigns/[id]/settle/route';
import { POST as postInviteCreators } from '../app/api/brand/campaigns/[id]/invite/route';
import { PATCH as patchApplication } from '../app/api/brand/campaigns/[id]/applications/[appId]/route';
import { PATCH as patchSubmission } from '../app/api/brand/campaigns/[id]/submissions/[subId]/route';
import { POST as postCreatorSubmit } from '../app/api/creator/campaigns/[id]/submit/route';
import { POST as postCancelTopup } from '../app/api/brand/wallet/topup/[id]/cancel/route';
import { GET as getAdminOverview } from '../app/api/brand/admin/overview/route';
import { POST as postAdminCreditWallet } from '../app/api/brand/admin/credit-wallet/route';
import { POST as postAdminCancelTopup } from '../app/api/brand/admin/cancel-topup/route';
import { GET as getAuthSession } from '../app/api/auth/session/route';
import { logSearchWithFunnel } from '../app/lib/search-log';
import { recordBrandPaymentFunnelStage } from '../app/lib/funnel-tracking';
import {
  extractBrandDomain,
  getBrandInitials,
  resolveBrandLogoDisplay,
  sanitizeBrandLogoUrl,
} from '../app/lib/brand-logo';
import { buildCreatorInvitedNotification } from '../app/lib/campaign-notification-email';

async function main() {
  // 0. Einheitliche Rechner-Formel (Startseite, Preisseite, Ledger & View-Sync)
  const tkp1000 = calculateCampaignBudgetBreakdown(1000, 2, new Date('2026-12-20T12:00:00+01:00'));
  assert.equal(tkp1000.creatorPoolCents, 85_000);
  assert.equal(tkp1000.feeCents, 15_000);
  assert.equal(tkp1000.estimatedViews, 425_000, '1.000 EUR @ 2 EUR/1k Views = 425.000 Views (850 EUR Pool)');

  assert.equal(calculateCountedTkpCents(42_800, 200), 8_400, '42.800 Views zaehlen in vollen 1.000ern = 84,00 EUR');

  const fixedUnderfunded = calculateFixedVideoBudgetBreakdown(50, 200, new Date('2026-12-20T12:00:00+01:00'));
  assert.equal(fixedUnderfunded.affordableVideos, 0);
  assert.equal(fixedUnderfunded.underfunded, true);
  assert.equal(fixedUnderfunded.minBudgetForOneVideoCents, 23_529);
  assert.equal(fixedUnderfunded.minBudgetForOneVideoEur, 236);

  const fixed236 = calculateFixedVideoBudgetBreakdown(236, 200, new Date('2026-12-20T12:00:00+01:00'));
  assert.equal(fixed236.affordableVideos, 1);
  assert.equal(fixed236.underfunded, false);
  assert.equal(fixed236.allocatedCreatorCents, 20_000);
  assert.equal(fixed236.allocatedFeeCents, 3_529);
  assert.equal(fixed236.unallocatedRestCents, 71);
  assert.equal(
    fixed236.allocatedCreatorCents + fixed236.allocatedFeeCents + fixed236.unallocatedRestCents,
    23_600,
    'Fixpreis-Aufteilung (Creator + Gebuehr + Rest) muss exakt das Gesamtbudget ergeben',
  );

  // 1. Vollstaendiger PGlite-Abnahmetest ueber die echten API-Routen
  process.env.DATABASE_URL = 'postgres://test:test@paid-loop.invalid/test';
  process.env.CREATOR_SESSION_SECRET = 'local-paid-loop-acceptance-secret';
  delete process.env.BRAND_SESSION_SECRET;
  delete process.env.RESEND_API_KEY;
  delete process.env.SLACK_WEBHOOK_URL;
  process.env.SMTP_HOST = '';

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
      '010_contact_reachable',
      '012_search_log',
      '015_casting_portfolio',
      '016_avatar_casting_review',
      '017_brand_workspace',
      '018_campaign_tkp_platforms_and_oauth',
      '019_otp_codes_briefing_and_reports',
      '021_creator_ai_profiles',
      '022_campaign_fee_rate',
      '023_creator_taxonomy_and_consent',
      '024_payments_wallets_and_tax',
      '025_social_view_sync',
      '026_fixed_escrow_and_affiliate',
      '027_retainer_messages_and_high_risk',
      '029_b2b_linkedin_creators',
      '030_submission_ai_disclosure',
      '031_campaign_payout_caps_and_cutoff',
      '033_creator_tax_dach_eu_sme',
      '034_brand_topup_vat',
      '035_funnel_attribution',
    ]) {
      const sql = await readFile(`db/migrations/${migration}.sql`, 'utf8');
      await db.exec(sql.replace('CREATE EXTENSION IF NOT EXISTS pgcrypto;', ''));
    }

    // Seed 2 aktive Creator
    await db.exec(`
      INSERT INTO creator_profiles (id, public_id, display_name, city, topics, rate_text, status)
      VALUES
        (gen_random_uuid(), 'UGC-AAAA111111', 'Mira Creator', 'Berlin', 'Skincare', '200 €', 'active'),
        (gen_random_uuid(), 'UGC-BBBB222222', 'Jonas Creator', 'Hamburg', 'Fitness', '250 €', 'active');
    `);
    const { rows: [creator1] } = await db.query<{ id: string }>(
      "SELECT id FROM creator_profiles WHERE public_id = 'UGC-AAAA111111'",
    );
    const { rows: [creator2] } = await db.query<{ id: string }>(
      "SELECT id FROM creator_profiles WHERE public_id = 'UGC-BBBB222222'",
    );
    await db.query(
      `INSERT INTO creator_private_contacts (creator_id, email, project_notifications_enabled)
       VALUES ($1, 'mira@creator.test', true), ($2, 'jonas@creator.test', true)`,
      [creator1.id, creator2.id],
    );

    // Schritt 0b: Suche -> Profilaufruf -> Auswahl mit gemeinsamer funnel_id (Prio 1 Tracking)
    const loggedSearch = await logSearchWithFunnel('Skincare Creator Berlin', 2, 'web', 'beauty_skincare');
    assert.ok(loggedSearch.searchLogId && loggedSearch.searchLogId > 0);
    assert.ok(loggedSearch.funnelId && loggedSearch.funnelId.startsWith('fnl_'));

    const profileViewRes = await postSearchEvent(
      new NextRequest('https://ugc-vz.de/api/search/event', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', 'content-type': 'application/json' },
        body: JSON.stringify({
          searchLogId: loggedSearch.searchLogId,
          funnelId: loggedSearch.funnelId,
          type: 'profile_view',
          creatorId: 'UGC-AAAA111111',
        }),
      }),
    );
    assert.equal(profileViewRes.status, 200);

    const selectEventRes = await postSearchEvent(
      new NextRequest('https://ugc-vz.de/api/search/event', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', 'content-type': 'application/json' },
        body: JSON.stringify({
          searchLogId: loggedSearch.searchLogId,
          funnelId: loggedSearch.funnelId,
          type: 'select',
          creatorId: 'UGC-AAAA111111',
        }),
      }),
    );
    assert.equal(selectEventRes.status, 200);

    // Schritt 1: Oeffentlicher Kampagnenstart ohne Session -> strikt Entwurf, keine aktiven Einladungen!
    const startRes = await postStartCampaign(
      new NextRequest('https://ugc-vz.de/api/brand/start-campaign', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', 'content-type': 'application/json' },
        body: JSON.stringify({
          name: 'Lena Brand',
          company: 'AlpenGlow GmbH',
          email: 'lena@alpenglow.example',
          title: 'Herbst View Kampagne',
          compensationModel: 'tkp',
          tkpEurCents: 200,
          totalBudgetEur: 1000,
          platforms: ['tiktok', 'instagram'],
          searchLogId: loggedSearch.searchLogId,
          funnelId: loggedSearch.funnelId,
          creatorIds: ['UGC-AAAA111111'],
        }),
      }),
    );
    // Hinweis: ohne konfigurierten Mail-Provider gibt start-campaign 503 fuer den Mailversand zurueck,
    // die Kampagne darf aber trotzdem NUR als Entwurf und ohne versandte Einladung in der DB stehen.
    assert.ok(startRes.status === 200 || startRes.status === 503);

    const { rows: [draftCamp] } = await db.query<{
      id: string;
      public_id: string;
      brand_id: string;
      status: string;
    }>('SELECT id, public_id, brand_id, status FROM brand_campaigns LIMIT 1');
    assert.ok(draftCamp, 'Entwurf muss angelegt sein');
    assert.equal(draftCamp.status, 'draft', 'Unbestaetigte Brand darf keine aktive Kampagne starten');

    const { rows: [pendingInvite] } = await db.query<{ invited_at: string | null }>(
      'SELECT invited_at FROM brand_campaign_applications WHERE campaign_id = $1 AND creator_id = $2',
      [draftCamp.id, creator1.id],
    );
    assert.equal(pendingInvite.invited_at, null, 'Creator darf vor E-Mail-Bestaetigung und Reservierung nicht eingeladen sein');

    const c1BoardBefore = await listCreatorCampaigns(client, creator1.id);
    assert.equal(c1BoardBefore.myCampaigns.length, 0, 'Creator darf Draft-Kampagne noch nicht sehen');
    assert.equal(c1BoardBefore.openCampaigns.length, 0, 'Draft-Kampagne darf nicht im offenen Board erscheinen');

    // Schritt 2: Brand bestaetigt E-Mail per echtem Verify-Endpunkt -> Session-Cookie + email_verified_at
    const rawLoginToken = await createBrandLoginToken(client, draftCamp.brand_id, `/brand/kampagnen/${draftCamp.public_id}`);
    const verifyRes = await postBrandVerify(
      new NextRequest('https://ugc-vz.de/api/brand/login/verify', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', 'content-type': 'application/json' },
        body: JSON.stringify({ token: rawLoginToken }),
      }),
    );
    assert.equal(verifyRes.status, 200);
    const setCookieHeader = verifyRes.headers.get('set-cookie') || '';
    const cookieMatch = setCookieHeader.match(new RegExp(`${BRAND_SESSION_COOKIE}=([^;]+)`));
    assert.ok(cookieMatch, 'Verify muss Brand-Session-Cookie ausstellen');
    const brandCookie = `${BRAND_SESSION_COOKIE}=${cookieMatch[1]}`;

    const verifiedBrand = await getBrandAccount(client, draftCamp.brand_id);
    assert.ok(verifiedBrand?.emailVerifiedAt, 'email_verified_at muss nach Verify gesetzt sein');

    // Schritt 3: Einladung waehrend 'draft' muss blockiert werden
    const blockedInviteRes = await postInviteCreators(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${draftCamp.public_id}/invite`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ creatorIds: ['UGC-BBBB222222'] }),
      }),
      { params: { id: draftCamp.public_id } },
    );
    assert.equal(blockedInviteRes.status, 400);
    assert.equal((await blockedInviteRes.json()).code, 'campaign_draft_unfunded');

    // Schritt 4: Reservierung ohne Guthaben muss fehlschlagen (402)
    const noFundsRes = await postReserveBudget(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${draftCamp.public_id}/reserve`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({}),
      }),
      { params: { id: draftCamp.public_id } },
    );
    assert.equal(noFundsRes.status, 402);

    // Schritt 5: 1.000 EUR Netto-Wallet-Aufladung im Testmodus + erste Zahlung im Funnel
    await ensureBrandWallet(client, draftCamp.brand_id);
    await createPendingTopup(client, {
      brandId: draftCamp.brand_id,
      amountCents: 100_000,
      method: 'bank_transfer',
      providerRef: 'test_paid_loop_topup_1000',
    });
    const topupSettled = await settleTopupIdempotently(client, { providerRef: 'test_paid_loop_topup_1000' });
    assert.equal(topupSettled.settledNow, true);
    const firstPayStage = await recordBrandPaymentFunnelStage(client, {
      brandId: draftCamp.brand_id,
      amountCents: topupSettled.creditedCents,
      method: 'bank_transfer',
      providerRef: 'test_paid_loop_topup_1000',
    });
    assert.equal(firstPayStage.stage, 'first_payment');
    assert.equal(firstPayStage.funnelId, loggedSearch.funnelId);
    assert.equal((await ensureBrandWallet(client, draftCamp.brand_id)).availableCents, 100_000);

    // Schritt 6: Budget reservieren -> aktiviert Kampagne + loest vorgemerkte Creator-Einladung aus
    const reserveRes = await postReserveBudget(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${draftCamp.public_id}/reserve`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({}),
      }),
      { params: { id: draftCamp.public_id } },
    );
    assert.equal(reserveRes.status, 200);
    const reserveJson = await reserveRes.json();
    assert.equal(reserveJson.activated, true);
    assert.equal(reserveJson.invitationsDispatched, 1);
    assert.equal(reserveJson.reservation.budgetCapCents, 100_000);
    assert.equal(reserveJson.reservation.creatorPoolCapCents, 85_000);
    assert.equal(reserveJson.reservation.reservedCents, 100_000);
    assert.equal((await ensureBrandWallet(client, draftCamp.brand_id)).availableCents, 0);
    assert.equal((await ensureBrandWallet(client, draftCamp.brand_id)).reservedCents, 100_000);

    // Jetzt sieht Creator 1 die Einladung
    const c1BoardAfter = await listCreatorCampaigns(client, creator1.id);
    assert.equal(c1BoardAfter.myCampaigns.length, 1);
    const app1Id = c1BoardAfter.myCampaigns[0].applicationId!;

    // Idempotenter zweiter Reserve-Aufruf darf keine doppelte Einladung oder Doppelbuchung ausloesen
    const reserveReplay = await postReserveBudget(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${draftCamp.public_id}/reserve`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({}),
      }),
      { params: { id: draftCamp.public_id } },
    );
    assert.equal(reserveReplay.status, 200);
    assert.equal((await reserveReplay.json()).invitationsDispatched, 0);

    // Schritt 7: Weitere Einladung nach Aktivierung funktioniert
    const invite2Res = await postInviteCreators(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${draftCamp.public_id}/invite`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ creatorIds: ['UGC-BBBB222222'] }),
      }),
      { params: { id: draftCamp.public_id } },
    );
    assert.equal(invite2Res.status, 200);
    const invite2Json = await invite2Res.json();
    assert.equal(invite2Json.invitedCount, 1);
    assert.equal(typeof invite2Json.emailedCount, 'number');
    assert.equal(typeof invite2Json.skippedNotificationsCount, 'number');
    assert.equal(invite2Json.mailPreview?.portalUrl, 'https://ugc-vz.de/konto/kampagnen');
    assert.match(String(invite2Json.mailPreview?.subject || ''), /AlpenGlow GmbH|Herbst View Kampagne/);

    // Schritt 8: Creator 1 auswaehlen, Beitrag einreichen & mit 42.800 Views freigeben
    const selectRes = await patchApplication(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${draftCamp.public_id}/applications/${app1Id}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'selected' }),
      }),
      { params: { id: draftCamp.public_id, appId: app1Id } },
    );
    assert.equal(selectRes.status, 200);

    const creator1Cookie = `${CREATOR_SESSION_COOKIE}=${signSession(creator1.id)}`;
    const submitRes = await postCreatorSubmit(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${draftCamp.public_id}/submit`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator1Cookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          contentUrl: 'https://www.tiktok.com/@mira/video/987654321',
          title: 'Skincare Routine',
          views: 42_800,
          authenticityConfirmed: true,
        }),
      }),
      { params: { id: draftCamp.public_id } },
    );
    assert.equal(submitRes.status, 201);
    const sub1Id = String((await submitRes.json()).submission.id);

    const approveRes = await patchSubmission(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${draftCamp.public_id}/submissions/${sub1Id}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'approved', views: 42_800, autoCalculateTkp: true }),
      }),
      { params: { id: draftCamp.public_id, subId: sub1Id } },
    );
    assert.equal(approveRes.status, 200);
    const approveJson = await approveRes.json();
    assert.equal(approveJson.submission.spendEurCents, 8_400, '42.800 Views muessen exakt 84,00 EUR (42 volle Tausender) ergeben');

    // Schritt 9: Views am Stichtag ueber echte Settle-Route abrechnen + Idempotenz pruefen
    const settle1Res = await postSettleCampaign(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${draftCamp.public_id}/settle`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({}),
      }),
      { params: { id: draftCamp.public_id } },
    );
    assert.equal(settle1Res.status, 200);
    const settle1Json = await settle1Res.json();
    assert.equal(settle1Json.settledCount, 1);
    assert.equal(settle1Json.totalGrantedCreatorCents, 8_400);
    assert.equal(settle1Json.totalGrantedFeeCents, 1_482); // round(8400 * 1500 / 8500) = 1482 Cent

    const c1BalAfterSettle = await ensureCreatorBalance(client, creator1.id);
    assert.equal(c1BalAfterSettle.availableCents, 8_400);

    // Erneute Verarbeitung derselben Einreichung darf KEINE zweite Gutschrift erzeugen!
    const settleReplayRes = await postSettleCampaign(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${draftCamp.public_id}/settle`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({}),
      }),
      { params: { id: draftCamp.public_id } },
    );
    assert.equal(settleReplayRes.status, 200);
    const settleReplayJson = await settleReplayRes.json();
    assert.equal(settleReplayJson.settledCount, 0);
    assert.equal(settleReplayJson.alreadySettledCount, 1);
    assert.equal(settleReplayJson.totalGrantedCreatorCents, 0);
    assert.equal((await ensureCreatorBalance(client, creator1.id)).availableCents, 8_400);

    // Schritt 10: Kampagne abschliessen & Restguthaben zurueckbuchen -> exakte 1.000,00 EUR Bilanz!
    const closeRes = await postSettleCampaign(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${draftCamp.public_id}/settle`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ closeReservation: true }),
      }),
      { params: { id: draftCamp.public_id } },
    );
    assert.equal(closeRes.status, 200);
    const closeJson = await closeRes.json();
    assert.equal(closeJson.closedReservation.closedNow, true);
    const returnedCents = Number(closeJson.closedReservation.returnedCents);
    assert.equal(returnedCents, 90_118);

    // Exakte Buchhaltungs-Invariante: Creator + Gebuehr + Rest === 1.000,00 EUR
    assert.equal(
      settle1Json.totalGrantedCreatorCents + settle1Json.totalGrantedFeeCents + returnedCents,
      100_000,
      'Creator-Guthaben + Servicegebuehr + Rest muessen exakt 1.000,00 EUR ergeben',
    );
    const walletAfterClose = await ensureBrandWallet(client, draftCamp.brand_id);
    assert.equal(walletAfterClose.availableCents, 90_118);
    assert.equal(walletAfterClose.reservedCents, 0);

    // Schritt 11: Fixpreis-Einzelvideo (200 EUR) - Reservierung (236 EUR) & Wallet-Fallback muessen identisch rechnen!
    const fixedCreateRes = await postBrandCampaigns(
      new NextRequest('https://ugc-vz.de/api/brand/campaigns', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'Einzelvideo 200 EUR',
          compensationModel: 'fixed',
          budgetPerVideoEur: 200,
          totalBudgetEur: 236,
          platforms: ['files_only'],
          creatorPublicIds: ['UGC-AAAA111111'],
        }),
      }),
    );
    assert.equal(fixedCreateRes.status, 201);
    const fixedCreateJson = await fixedCreateRes.json();
    assert.equal(fixedCreateJson.budgetReserved, true);
    assert.equal(fixedCreateJson.campaign.status, 'active');

    const fixedCampPublicId = String(fixedCreateJson.campaign.publicId);
    const { rows: [fixedApp] } = await db.query<{ id: string }>(
      'SELECT id FROM brand_campaign_applications WHERE campaign_id = $1 AND creator_id = $2',
      [fixedCreateJson.campaign.id, creator1.id],
    );
    await patchApplication(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${fixedCampPublicId}/applications/${fixedApp.id}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'selected' }),
      }),
      { params: { id: fixedCampPublicId, appId: fixedApp.id } },
    );
    const fixedSubRes = await postCreatorSubmit(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${fixedCampPublicId}/submit`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator1Cookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          contentUrl: 'https://www.tiktok.com/@mira/video/fixed-200',
          title: 'Ad Creative 1',
          authenticityConfirmed: true,
        }),
      }),
      { params: { id: fixedCampPublicId } },
    );
    const fixedSubId = String((await fixedSubRes.json()).submission.id);
    const fixedApproveRes = await patchSubmission(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${fixedCampPublicId}/submissions/${fixedSubId}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'approved', releasePayout: true }),
      }),
      { params: { id: fixedCampPublicId, subId: fixedSubId } },
    );
    assert.equal(fixedApproveRes.status, 200);
    const fixedApproveJson = await fixedApproveRes.json();
    assert.equal(fixedApproveJson.settlement.settledNow, true);
    assert.equal(fixedApproveJson.settlement.fundingSource, 'reservation');
    assert.equal(fixedApproveJson.settlement.grantedCreatorCents, 20_000);

    // Restguthaben (0,71 EUR) beim Schliessen der 236-EUR-Reservierung pruefen
    const fixedCloseRes = await postSettleCampaign(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${fixedCampPublicId}/settle`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ closeReservation: true }),
      }),
      { params: { id: fixedCampPublicId } },
    );
    assert.equal(fixedCloseRes.status, 200);
    assert.equal((await fixedCloseRes.json()).closedReservation.returnedCents, 71);

    // Wallet-Direktabbuchung fuer 200-EUR-Video muss exakt dieselbe Gebuehr (35,29 EUR -> 235,29 EUR gesamt) abziehen
    const expected200 = calculateIncludedFeeForCreatorPayoutCents(20_000, 1500);
    assert.equal(expected200.feeCents, 3_529);
    assert.equal(expected200.totalBudgetCents, 23_529);

    const fixedSub2Res = await postCreatorSubmit(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${fixedCampPublicId}/submit`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator1Cookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          contentUrl: 'https://www.tiktok.com/@mira/video/fixed-200-wallet',
          title: 'Ad Creative 2 (Wallet Fallback)',
          authenticityConfirmed: true,
        }),
      }),
      { params: { id: fixedCampPublicId } },
    );
    const fixedSub2Id = String((await fixedSub2Res.json()).submission.id);
    const walletBeforeFallback = (await ensureBrandWallet(client, draftCamp.brand_id)).availableCents;
    const fallbackSettle = await settleFixedVideoSubmission(client, {
      brandId: draftCamp.brand_id,
      campaignId: String(fixedCreateJson.campaign.id),
      submissionId: fixedSub2Id,
      creatorId: creator1.id,
      fixedAmountCents: 20_000,
      platformFeeBps: 1500,
    });
    assert.equal(fallbackSettle.fundingSource, 'wallet');
    assert.equal(fallbackSettle.grantedCreatorCents, 20_000);
    assert.equal(fallbackSettle.grantedFeeCents, 3_529, 'Wallet-Fallback muss identisch zur Reservierung rechnen (35,29 EUR statt 30,00 EUR)');
    assert.equal(
      (await ensureBrandWallet(client, draftCamp.brand_id)).availableCents,
      walletBeforeFallback - 23_529,
    );

    // Schritt 12: Unterdeckter Fixpreis-Entwurf (50 EUR Budget fuer 200 EUR Video) darf nicht reservierbar sein
    const underfundedCamp = await createBrandCampaign(client, verifiedBrand!, {
      title: 'Unterdeckt 50 EUR',
      compensationModel: 'fixed',
      budgetPerVideoEur: 200,
      totalBudgetEur: 50,
      platforms: ['files_only'],
      initialStatus: 'draft',
    });
    const underfundedRes = await postReserveBudget(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${underfundedCamp.publicId}/reserve`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({}),
      }),
      { params: { id: underfundedCamp.publicId } },
    );
    assert.equal(underfundedRes.status, 400);
    assert.equal((await underfundedRes.json()).code, 'budget_underfunded');

    // Schritt 13: Durchgaengige Funnel-Kette (Suche -> Profil -> Auswahl -> Entwurf -> Konto -> Reservierung -> 1. Zahlung -> Wiederbuchung)
    const repeatPayStage = await recordBrandPaymentFunnelStage(client, {
      brandId: draftCamp.brand_id,
      amountCents: 50_000,
      method: 'sepa_debit',
      providerRef: 'test_paid_loop_repeat_500',
      now: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
    });
    assert.equal(repeatPayStage.stage, 'repeat_booking_30d');
    assert.equal(repeatPayStage.funnelId, loggedSearch.funnelId);
    assert.equal(repeatPayStage.daysSinceFirstPayment, 14);

    const { rows: [searchRow] } = await db.query<{
      requested_outreach: boolean;
      funnel_id: string | null;
      campaign_public_id: string | null;
      clicked_creator_ids: string[];
      selected_creator_ids: string[];
    }>(
      `SELECT requested_outreach, funnel_id, campaign_public_id, clicked_creator_ids, selected_creator_ids
       FROM search_log WHERE id = $1`,
      [loggedSearch.searchLogId],
    );
    assert.equal(searchRow.requested_outreach, true, 'search_log muss beim Kampagnenstart requested_outreach=true setzen');
    assert.equal(searchRow.funnel_id, loggedSearch.funnelId);
    assert.equal(searchRow.campaign_public_id, draftCamp.public_id);
    assert.deepEqual(searchRow.clicked_creator_ids, ['UGC-AAAA111111']);
    assert.deepEqual(searchRow.selected_creator_ids, ['UGC-AAAA111111']);

    const { rows: funnelEvents } = await db.query<{ stage: string }>(
      `SELECT stage FROM brand_funnel_events WHERE funnel_id = $1 ORDER BY id ASC`,
      [loggedSearch.funnelId],
    );
    const stages = funnelEvents.map((e) => e.stage);
    for (const expectedStage of [
      'search',
      'profile_view',
      'creator_select',
      'campaign_draft',
      'account_verified',
      'first_payment',
      'budget_reserved',
      'repeat_booking_30d',
    ]) {
      assert.ok(stages.includes(expectedStage), `Funnel-Stage '${expectedStage}' muss unter funnel_id erfasst sein (ist: ${stages.join(', ')})`);
    }

    // 10. Offene (pending) Wallet-Aufladung abbrechen (z. B. falscher Betrag / falsche Rechnungsadresse)
    const pendingToCancel = await createPendingTopup(client, {
      brandId: draftCamp.brand_id,
      amountCents: 150_000,
      method: 'sepa_debit',
      providerRef: 'local_pending_cancel_1',
    });
    const unauthCancel = await postCancelTopup(
      new NextRequest(`https://ugc-vz.de/api/brand/wallet/topup/${pendingToCancel.id}/cancel`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de' },
      }),
      { params: { id: pendingToCancel.id } },
    );
    assert.equal(unauthCancel.status, 401);

    const okCancel = await postCancelTopup(
      new NextRequest(`https://ugc-vz.de/api/brand/wallet/topup/${pendingToCancel.id}/cancel`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie },
      }),
      { params: { id: pendingToCancel.id } },
    );
    assert.equal(okCancel.status, 200);
    const okCancelJson = await okCancel.json();
    assert.equal(okCancelJson.status, 'failed');

    const secondCancel = await postCancelTopup(
      new NextRequest(`https://ugc-vz.de/api/brand/wallet/topup/${pendingToCancel.id}/cancel`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie },
      }),
      { params: { id: pendingToCancel.id } },
    );
    assert.equal(secondCancel.status, 409, 'Bereits abgebrochene Aufladung darf nicht erneut abgebrochen werden');

    // 11. Brand Super-Admin (Gorden & Flo): Alle Marken & Kampagnen, IDOR-Isolation, Agentur-Wallet-Buchung
    delete process.env.BRAND_SUPERADMIN_EMAILS;

    // 11a. Unangemeldet -> 401
    const unauthOverview = await getAdminOverview(new NextRequest('https://ugc-vz.de/api/brand/admin/overview'));
    assert.equal(unauthOverview.status, 401);

    // 11b. Normale externe Marke -> 403 auf allen Admin-Endpunkten
    const forbiddenOverview = await getAdminOverview(
      new NextRequest('https://ugc-vz.de/api/brand/admin/overview', {
        headers: { cookie: brandCookie },
      }),
    );
    assert.equal(forbiddenOverview.status, 403, 'Normale Marke darf keine Admin-Uebersicht sehen');

    const forbiddenCredit = await postAdminCreditWallet(
      new NextRequest('https://ugc-vz.de/api/brand/admin/credit-wallet', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          brandId: draftCamp.brand_id,
          mode: 'creator_pool',
          amountEur: 1500,
          reference: 'forbidden_ref_01',
          dryRun: true,
        }),
      }),
    );
    assert.equal(forbiddenCredit.status, 403, 'Normale Marke darf kein Agentur-Guthaben einbuchen');

    // 11c. Unverifizierte Super-Admin-E-Mail -> 403 & 404 (Defense-in-Depth!)
    const gordenBrand = await upsertBrandAccount(client, {
      email: 'gw@famefact.com',
      contactName: 'Gorden Wübbe',
      companyName: 'famefact',
    });
    const gordenCookie = `${BRAND_SESSION_COOKIE}=${signBrandSession(gordenBrand.id)}`;
    const unverifiedAdminOverview = await getAdminOverview(
      new NextRequest('https://ugc-vz.de/api/brand/admin/overview', {
        headers: { cookie: gordenCookie },
      }),
    );
    assert.equal(unverifiedAdminOverview.status, 403, 'Unverifiziertes Team-Konto darf noch keine Admin-Rechte erhalten');

    const unverifiedForeignCampaign = await getBrandCampaign(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${draftCamp.public_id}`, {
        headers: { cookie: gordenCookie },
      }),
      { params: { id: draftCamp.public_id } },
    );
    assert.equal(unverifiedForeignCampaign.status, 404, 'Unverifiziertes Team-Konto darf fremde Kampagne nicht oeffnen');

    // 11d. Verifizierte Super-Admins (Gorden + Flo) erhalten Vollzugriff auf alle Marken & Kampagnen
    await db.query(`UPDATE brand_accounts SET email_verified_at = now() WHERE id = $1`, [gordenBrand.id]);
    const floBrand = await upsertBrandAccount(client, {
      email: 'florian.runge@famefact.com',
      contactName: 'Florian Runge',
      companyName: 'Nebelkind GmbH',
    });
    await db.query(`UPDATE brand_accounts SET email_verified_at = now() WHERE id = $1`, [floBrand.id]);
    const floCookie = `${BRAND_SESSION_COOKIE}=${signBrandSession(floBrand.id)}`;

    for (const [label, cookie] of [
      ['Gorden', gordenCookie],
      ['Flo', floCookie],
    ] as const) {
      const overviewRes = await getAdminOverview(
        new NextRequest('https://ugc-vz.de/api/brand/admin/overview', {
          headers: { cookie },
        }),
      );
      assert.equal(overviewRes.status, 200, `${label} muss HTTP 200 auf /api/brand/admin/overview erhalten`);
      const overviewJson = await overviewRes.json();
      assert.equal(overviewJson.success, true);
      assert.ok(overviewJson.brands.length >= 3, `${label} muss alle Marken-Konten sehen`);
      assert.ok(
        overviewJson.campaigns.some((c: { publicId: string }) => c.publicId === draftCamp.public_id),
        `${label} muss fremde Kunden-Kampagne in der Uebersicht sehen`,
      );
    }

    // Flo oeffnet die Kampagne einer fremden Marke direkt ueber /api/brand/campaigns/[id]
    const floForeignCampaignRes = await getBrandCampaign(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${draftCamp.public_id}`, {
        headers: { cookie: floCookie },
      }),
      { params: { id: draftCamp.public_id } },
    );
    assert.equal(floForeignCampaignRes.status, 200);
    const floForeignCampaignJson = await floForeignCampaignRes.json();
    assert.equal(floForeignCampaignJson.campaign.publicId, draftCamp.public_id);
    assert.equal(floForeignCampaignJson.adminContext?.id, draftCamp.brand_id);

    // 11e. Agentur-Guthaben einbuchen (Dry-Run -> Verbindlich -> Idempotenz)
    const walletBeforeCredit = await ensureBrandWallet(client, draftCamp.brand_id);
    const dryRunRes = await postAdminCreditWallet(
      new NextRequest('https://ugc-vz.de/api/brand/admin/credit-wallet', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: gordenCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          brandId: draftCamp.brand_id,
          mode: 'creator_pool',
          amountEur: 1500,
          reference: 'invoice_nebelkind_test_01',
          dryRun: true,
          billing: {
            company: 'Nebelkind GmbH',
            street: 'Musterstr. 10',
            postalCode: '10115',
            city: 'Berlin',
            country: 'DE',
          },
        }),
      }),
    );
    assert.equal(dryRunRes.status, 200);
    const dryRunJson = await dryRunRes.json();
    assert.equal(dryRunJson.dryRun, true);
    assert.equal(dryRunJson.preview.creditNetCents, 176_500, '1.500 EUR Creator-Pool bei 15 % Gebuehr = 1.765 EUR Netto');
    assert.equal(dryRunJson.preview.grossInvoiceCents, 210_035, '1.765 EUR Netto + 19 % USt. = 2.100,35 EUR Brutto');
    assert.equal(
      (await ensureBrandWallet(client, draftCamp.brand_id)).availableCents,
      walletBeforeCredit.availableCents,
      'Dry-Run darf das Wallet nicht veraendern',
    );

    const applyRes = await postAdminCreditWallet(
      new NextRequest('https://ugc-vz.de/api/brand/admin/credit-wallet', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: floCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          brandId: draftCamp.brand_id,
          mode: 'creator_pool',
          amountEur: 1500,
          reference: 'invoice_nebelkind_test_01',
          dryRun: false,
          billing: {
            company: 'Nebelkind GmbH',
            street: 'Musterstr. 10',
            postalCode: '10115',
            city: 'Berlin',
            country: 'DE',
          },
        }),
      }),
    );
    assert.equal(applyRes.status, 200);
    const applyJson = await applyRes.json();
    assert.equal(applyJson.settledNow, true);
    assert.equal(applyJson.creditedCents, 176_500);
    assert.equal(
      (await ensureBrandWallet(client, draftCamp.brand_id)).availableCents,
      walletBeforeCredit.availableCents + 176_500,
    );

    // Zweiter Aufruf mit gleicher Referenz -> idempotent (keine Doppelbuchung)
    const duplicateRes = await postAdminCreditWallet(
      new NextRequest('https://ugc-vz.de/api/brand/admin/credit-wallet', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: gordenCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          brandId: draftCamp.brand_id,
          mode: 'creator_pool',
          amountEur: 1500,
          reference: 'invoice_nebelkind_test_01',
          dryRun: false,
          billing: { company: 'Nebelkind GmbH', country: 'DE' },
        }),
      }),
    );
    assert.equal(duplicateRes.status, 200);
    const duplicateJson = await duplicateRes.json();
    assert.equal(duplicateJson.settledNow, false);
    assert.equal(duplicateJson.creditedCents, 0);
    assert.equal(
      (await ensureBrandWallet(client, draftCamp.brand_id)).availableCents,
      walletBeforeCredit.availableCents + 176_500,
    );

    // 11f. Admin bricht eine offene Aufladung einer fremden Marke ab
    const foreignPending = await createPendingTopup(client, {
      brandId: draftCamp.brand_id,
      amountCents: 120_000,
      method: 'sepa_debit',
      providerRef: 'local_admin_cancel_foreign_1',
    });
    const forbiddenAdminCancel = await postAdminCancelTopup(
      new NextRequest('https://ugc-vz.de/api/brand/admin/cancel-topup', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ topupId: foreignPending.id }),
      }),
    );
    assert.equal(forbiddenAdminCancel.status, 403);

    const adminCancelRes = await postAdminCancelTopup(
      new NextRequest('https://ugc-vz.de/api/brand/admin/cancel-topup', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: gordenCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ topupId: foreignPending.id }),
      }),
    );
    assert.equal(adminCancelRes.status, 200);
    assert.equal((await adminCancelRes.json()).status, 'failed');

    // 11h. Kostenstruktur (billingSummary) & PDF-Kostenaufstellung (inkl. Super-Admin & IDOR-Schutz)
    const detailWithBillingRes = await getBrandCampaign(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${draftCamp.public_id}`, {
        headers: { cookie: floCookie },
      }),
      { params: { id: draftCamp.public_id } },
    );
    assert.equal(detailWithBillingRes.status, 200);
    const detailWithBillingJson = await detailWithBillingRes.json();
    assert.equal(detailWithBillingJson.billingSummary?.budgetCapCents, 100_000);
    assert.equal(detailWithBillingJson.billingSummary?.creatorPoolCapCents, 85_000);
    assert.equal(detailWithBillingJson.billingSummary?.platformFeeCapCents, 15_000);
    assert.equal(detailWithBillingJson.billingSummary?.vatCents, 19_000);
    assert.equal(detailWithBillingJson.billingSummary?.grossTotalCents, 119_000);
    assert.ok(
      Array.isArray(detailWithBillingJson.billingSummary?.settledInvoices) &&
        detailWithBillingJson.billingSummary.settledInvoices.length >= 1,
      'Bezahlte Wallet-Rechnungen muessen direkt im Kampagnen-Detail verlinkt sein',
    );

    const pdfRes = await getCampaignCostSummaryPdf(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${draftCamp.public_id}/cost-summary.pdf`, {
        headers: { cookie: floCookie },
      }),
      { params: { id: draftCamp.public_id } },
    );
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
    const pdfBytes = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdfBytes.subarray(0, 5).toString('ascii'), '%PDF-', 'Kostenaufstellung muss gueltiges PDF liefern');

    const outsiderBrand = await upsertBrandAccount(client, {
      email: 'outsider@other-brand.test',
      contactName: 'Fremde Marke',
      companyName: 'Other Brand GmbH',
    });
    const outsiderCookie = `${BRAND_SESSION_COOKIE}=${signBrandSession(outsiderBrand.id)}`;
    const outsiderPdfRes = await getCampaignCostSummaryPdf(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${draftCamp.public_id}/cost-summary.pdf`, {
        headers: { cookie: outsiderCookie },
      }),
      { params: { id: draftCamp.public_id } },
    );
    assert.equal(outsiderPdfRes.status, 404, 'Fremde Marke darf keine Kostenaufstellung anderer Kampagnen laden');

    // 11i. Globaler Header-Check (/api/auth/session): brandAdmin nur fuer verifizierte Team-Admins
    const anonSession = await (await getAuthSession(new NextRequest('https://ugc-vz.de/api/auth/session'))).json();
    assert.equal(anonSession.brandAdmin, false);
    const normalSession = await (
      await getAuthSession(new NextRequest('https://ugc-vz.de/api/auth/session', { headers: { cookie: brandCookie } }))
    ).json();
    assert.equal(normalSession.brand, true);
    assert.equal(normalSession.brandAdmin, false);
    const gordenSession = await (
      await getAuthSession(new NextRequest('https://ugc-vz.de/api/auth/session', { headers: { cookie: gordenCookie } }))
    ).json();
    assert.equal(gordenSession.brandAdmin, true);
    const floSession = await (
      await getAuthSession(new NextRequest('https://ugc-vz.de/api/auth/session', { headers: { cookie: floCookie } }))
    ).json();
    assert.equal(floSession.brandAdmin, true);

    // 11j. Brand-Logo-Helper, angereicherte Einladungsmail & optional Migration 037 (brandLogoUrl)
    assert.equal(sanitizeBrandLogoUrl('javascript:alert(1)'), '');
    assert.equal(sanitizeBrandLogoUrl('https://nebelkind.com/logo.png'), 'https://nebelkind.com/logo.png');
    assert.equal(
      extractBrandDomain({ brandName: 'Nebelkind', email: 'florian.runge@famefact.com' }),
      null,
      'Agentur-Maildomain darf nicht faelschlich als Kunden-Brand-Domain genutzt werden',
    );
    assert.equal(
      extractBrandDomain({
        brandName: 'Nebelkind',
        website: 'https://www.nebelkind.com/caps',
        email: 'florian.runge@famefact.com',
      }),
      'nebelkind.com',
    );
    assert.equal(
      extractBrandDomain({ brandName: 'AlpenGlow GmbH', email: 'lena@alpenglow.de' }),
      'alpenglow.de',
    );
    assert.equal(getBrandInitials('Nebelkind GmbH'), 'NE');
    assert.equal(getBrandInitials('Nordic Grooming GmbH'), 'NG');
    const nkFallback = resolveBrandLogoDisplay({
      brandName: 'Nebelkind',
      email: 'florian.runge@famefact.com',
    });
    assert.equal(nkFallback.imageUrl, null);
    assert.equal(nkFallback.initials, 'NE');
    assert.equal(nkFallback.isExplicitLogo, false);

    const richInviteMail = buildCreatorInvitedNotification({
      creatorName: 'Mira Creator',
      brandName: 'Nebelkind',
      campaignTitle: 'Nebelkind Cap Testkampagne',
      compensationSummary: '2,00 € / 1.000 Views',
      maxPayoutPerCreatorEur: 500,
      deliverables: '1 TikTok oder Reel',
      deadline: '20.01.2027',
      descriptionPreview: 'Cap aussuchen, kostenlos erhalten und Content drehen.',
    });
    assert.match(richInviteMail.text, /500 €/);
    assert.match(richInviteMail.text, /20\.01\.2027/);
    assert.match(richInviteMail.html, /Nebelkind Cap Testkampagne/);

    // Ungueltige Logo-URL wird bereits vor Migration mit 400 abgelehnt
    const badLogoRes = await patchBrandCampaign(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${draftCamp.public_id}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: floCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ brandLogoUrl: 'javascript:alert(1)' }),
      }),
      { params: { id: draftCamp.public_id } },
    );
    assert.equal(badLogoRes.status, 400);

    // Nach Einspielen von Migration 037 laesst sich brandLogoUrl persistent speichern und auslesen
    const migration037Sql = await readFile('db/migrations/037_brand_logo_url.sql', 'utf8');
    await db.exec(migration037Sql);
    const saveLogoRes = await patchBrandCampaign(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${draftCamp.public_id}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: floCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ brandLogoUrl: 'https://alpenglow.example/logo.png' }),
      }),
      { params: { id: draftCamp.public_id } },
    );
    assert.equal(saveLogoRes.status, 200);
    const detailAfterLogo = await (
      await getBrandCampaign(
        new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${draftCamp.public_id}`, {
          headers: { cookie: floCookie },
        }),
        { params: { id: draftCamp.public_id } },
      )
    ).json();
    assert.equal(detailAfterLogo.campaign?.brandLogoUrl, 'https://alpenglow.example/logo.png');

    // 11g. Kill-Switch per Env-Variable BRAND_SUPERADMIN_EMAILS=none
    process.env.BRAND_SUPERADMIN_EMAILS = 'none';
    assert.equal(
      isBrandSuperAdminAccount({ email: 'gw@famefact.com', emailVerifiedAt: new Date().toISOString() }),
      false,
      'BRAND_SUPERADMIN_EMAILS=none muss Super-Admin-Rechte abschalten',
    );
    delete process.env.BRAND_SUPERADMIN_EMAILS;

    console.log(
      'OK: End-to-End Paid Loop + Full Funnel Attribution + Pending Topup Cancel + Brand Super-Admin + Campaign Cost Summary PDF + Brand Logo & Invite Transparency',
    );
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
