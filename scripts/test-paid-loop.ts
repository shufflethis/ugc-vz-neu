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
  upsertCreatorTaxProfile,
} from '../app/lib/payments-ledger';
import { resolveCreatorCreditNoteDescription } from '../app/lib/credit-note-generator';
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
import { POST as postCampaignMessage } from '../app/api/brand/campaigns/[id]/messages/route';
import { POST as postCreatorSubmit } from '../app/api/creator/campaigns/[id]/submit/route';
import { GET as getBrandWallet } from '../app/api/brand/wallet/route';
import { POST as postCancelTopup } from '../app/api/brand/wallet/topup/[id]/cancel/route';
import { POST as postBrandRefundRequest } from '../app/api/brand/wallet/refund-request/route';
import { GET as getBrandRefundPdf } from '../app/api/brand/refunds/[id]/pdf/route';
import { GET as getAdminOverview } from '../app/api/brand/admin/overview/route';
import { POST as postAdminCreditWallet } from '../app/api/brand/admin/credit-wallet/route';
import { POST as postAdminCancelTopup } from '../app/api/brand/admin/cancel-topup/route';
import { POST as postAdminProcessRefund } from '../app/api/brand/admin/process-refund/route';
import { POST as postAdminCreatorPayout } from '../app/api/brand/admin/creator-payout/route';
import { POST as postAdminCreateBrand } from '../app/api/brand/admin/create-brand/route';
import { POST as postAdminTransferCampaign } from '../app/api/brand/admin/transfer-campaign/route';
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
  assert.equal(fixedUnderfunded.minBudgetForOneVideoCents, 34_900);
  assert.equal(fixedUnderfunded.minBudgetForOneVideoEur, 349);

  const fixed349 = calculateFixedVideoBudgetBreakdown(349, 200, new Date('2026-12-20T12:00:00+01:00'));
  assert.equal(fixed349.affordableVideos, 1);
  assert.equal(fixed349.underfunded, false);
  assert.equal(fixed349.flatFeeApplied, true);
  assert.equal(fixed349.allocatedCreatorCents, 20_000);
  assert.equal(fixed349.allocatedFeeCents, 14_900);
  assert.equal(fixed349.unallocatedRestCents, 0);
  assert.equal(
    fixed349.allocatedCreatorCents + fixed349.allocatedFeeCents + fixed349.unallocatedRestCents,
    34_900,
    'Fixpreis-Aufteilung (Creator + 149 EUR Flat-Fee + Rest) muss exakt das Gesamtbudget ergeben',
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
    assert.equal(reserveJson.reservation.flatFeeCents, 14_900);
    assert.equal(reserveJson.reservation.releasedFeeCents, 14_900);
    assert.equal(reserveJson.reservation.reservedCents, 85_100);
    assert.equal((await ensureBrandWallet(client, draftCamp.brand_id)).availableCents, 0);
    assert.equal((await ensureBrandWallet(client, draftCamp.brand_id)).reservedCents, 85_100);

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
    assert.equal(settle1Json.totalGrantedFeeCents, 0, '149 EUR Flat-Fee deckt Gebuehren bis 1.000 EUR ab -> 0 EUR Zusatz-Fee');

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

    // Schritt 10: Kampagne abschliessen & ungenutztes Creator-Budget (inkl. 1 EUR variabler Reserve) zurueckbuchen -> exakte 1.000,00 EUR Bilanz!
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
    assert.equal(returnedCents, 76_700, '1.000 EUR - 84 EUR Creator - 149 EUR nicht erstattbare Netzwerk-Fee = exakt 767,00 EUR zurueck');

    // Exakte Buchhaltungs-Invariante: Creator (84 EUR) + Flat-Fee (149 EUR) + Rest (767 EUR) === 1.000,00 EUR
    assert.equal(
      settle1Json.totalGrantedCreatorCents + 14_900 + settle1Json.totalGrantedFeeCents + returnedCents,
      100_000,
      'Creator-Guthaben + Netzwerk-Fee + Rest muessen exakt 1.000,00 EUR ergeben',
    );
    const walletAfterClose = await ensureBrandWallet(client, draftCamp.brand_id);
    assert.equal(walletAfterClose.availableCents, 76_700);
    assert.equal(walletAfterClose.reservedCents, 0);

    // Schritt 11: Bezahlte Fixpreis-Kampagne MIT Affiliate (200 EUR) - Reservierung (350 EUR = 200 EUR Video + 149 EUR Flat + 1 EUR Rest) & Wallet-Fallback ohne Doppel-Fee!
    const fixedCreateRes = await postBrandCampaigns(
      new NextRequest('https://ugc-vz.de/api/brand/campaigns', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'Einzelvideo 200 EUR + Affiliate',
          compensationModel: 'fixed',
          affiliateEnabled: true,
          affiliateType: 'percent',
          affiliateRateBps: 1000,
          budgetPerVideoEur: 200,
          totalBudgetEur: 350,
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
    assert.equal(fixedApproveJson.settlement.grantedFeeCents, 0);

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
    assert.equal(fixedSub2Res.status, 201);
    const fixedSub2Id = String((await fixedSub2Res.json()).submission.id);

    // Restguthaben (1,00 EUR = 350 - 149 - 200) beim Schliessen der 350-EUR-Reservierung pruefen
    const fixedCloseRes = await postSettleCampaign(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${fixedCampPublicId}/settle`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ closeReservation: true }),
      }),
      { params: { id: fixedCampPublicId } },
    );
    assert.equal(fixedCloseRes.status, 200);
    assert.equal((await fixedCloseRes.json()).closedReservation.returnedCents, 100);

    // Wallet-Direktabbuchung fuer 2. Video (200 EUR -> kumulativ 400 EUR < 1.000 EUR Schwelle) darf die 149 EUR Flat-Fee NICHT doppelt berechnen
    const expected200 = calculateIncludedFeeForCreatorPayoutCents(20_000, 1500);
    assert.equal(expected200.feeCents, 3_529);
    assert.equal(expected200.totalBudgetCents, 23_529);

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
    assert.equal(fallbackSettle.grantedFeeCents, 0, 'Bereits bezahlte 149 EUR Flat-Fee deckt 2. Video bis 1.000 EUR mit ab');
    assert.equal(
      (await ensureBrandWallet(client, draftCamp.brand_id)).availableCents,
      walletBeforeFallback - 20_000,
    );

    // Schritt 11b: Reine Fixpreis-Kampagne OHNE Affiliate (0 EUR Wallet, 0 % Plattformgebuehr, sofort aktiv, Direktabrechnung)
    const freeFixedBrand = await upsertBrandAccount(client, {
      email: 'free-fixed@brand.test',
      contactName: 'Free Fixed Tester',
      companyName: 'Free Fixed GmbH',
    });
    await db.query(`UPDATE brand_accounts SET email_verified_at = now() WHERE id = $1`, [freeFixedBrand.id]);
    const freeFixedCookie = `${BRAND_SESSION_COOKIE}=${signBrandSession(freeFixedBrand.id)}`;

    const freeFixedCreateRes = await postBrandCampaigns(
      new NextRequest('https://ugc-vz.de/api/brand/campaigns', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: freeFixedCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'Reines Einzelvideo 150 EUR (0 EUR Fee)',
          compensationModel: 'fixed',
          affiliateEnabled: false,
          budgetPerVideoEur: 150,
          totalBudgetEur: 150,
          platforms: ['files_only'],
          creatorPublicIds: ['UGC-AAAA111111'],
        }),
      }),
    );
    assert.equal(freeFixedCreateRes.status, 201);
    const freeFixedCreateJson = await freeFixedCreateRes.json();
    assert.equal(freeFixedCreateJson.campaign.status, 'active', 'Reine Fixpreis-Kampagne ohne Affiliate muss sofort aktiv werden');
    assert.equal(freeFixedCreateJson.budgetReserved, false);
    const freeFixedPubId = String(freeFixedCreateJson.campaign.publicId);
    const {
      rows: [freeFixedDbRow],
    } = await db.query<{ platform_fee_bps: number; fee_promo_code: string | null }>(
      `SELECT platform_fee_bps, fee_promo_code FROM brand_campaigns WHERE id = $1`,
      [freeFixedCreateJson.campaign.id],
    );
    assert.equal(Number(freeFixedDbRow.platform_fee_bps), 0);
    assert.equal(freeFixedDbRow.fee_promo_code, 'FREE_FIXED_DIRECT');

    // Einladung/Auswahl/Einreichung/Freigabe mit 0 EUR Wallet -> directSettlement: true
    const {
      rows: [freeFixedApp],
    } = await db.query<{ id: string }>(
      'SELECT id FROM brand_campaign_applications WHERE campaign_id = $1 AND creator_id = $2',
      [freeFixedCreateJson.campaign.id, creator1.id],
    );
    const freeSelectRes = await patchApplication(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${freeFixedPubId}/applications/${freeFixedApp.id}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: freeFixedCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'selected' }),
      }),
      { params: { id: freeFixedPubId, appId: freeFixedApp.id } },
    );
    assert.equal(freeSelectRes.status, 200);
    const freeSubRes = await postCreatorSubmit(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${freeFixedPubId}/submit`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator1Cookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          contentUrl: 'https://www.tiktok.com/@mira/video/free-fixed-150',
          title: 'Free Fixed Creative',
          authenticityConfirmed: true,
        }),
      }),
      { params: { id: freeFixedPubId } },
    );
    assert.equal(freeSubRes.status, 201);
    const freeSubId = String((await freeSubRes.json()).submission.id);
    const freeApproveRes = await patchSubmission(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${freeFixedPubId}/submissions/${freeSubId}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: freeFixedCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'approved', spendEur: 150, releasePayout: true }),
      }),
      { params: { id: freeFixedPubId, subId: freeSubId } },
    );
    assert.equal(freeApproveRes.status, 200);
    const freeApproveJson = await freeApproveRes.json();
    assert.equal(freeApproveJson.directSettlement, true, 'Freigabe ohne Reservierung bei reinem Fixpreis muss directSettlement=true liefern');
    assert.equal((await ensureBrandWallet(client, freeFixedBrand.id)).availableCents, 0);

    // Schritt 11c: Legacy-Fixpreis-Entwurf (platform_fee_bps=1500, affiliate_enabled=false) laesst sich per PATCH ohne Guthaben mit 0 % Fee aktivieren
    const legacyDraft = await createBrandCampaign(client, freeFixedBrand, {
      title: 'Legacy Kartendeck Fixpreis Entwurf',
      compensationModel: 'fixed',
      budgetPerVideoEur: 100,
      totalBudgetEur: 100,
      platforms: ['files_only'],
      initialStatus: 'draft',
    });
    await db.query(
      `UPDATE brand_campaigns SET platform_fee_bps = 1500, fee_promo_code = NULL WHERE id = $1`,
      [legacyDraft.id],
    );
    const legacyActivateRes = await patchBrandCampaign(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${legacyDraft.publicId}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: freeFixedCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'active' }),
      }),
      { params: { id: legacyDraft.publicId } },
    );
    assert.equal(legacyActivateRes.status, 200, 'Legacy-Fixpreis-Entwurf ohne Affiliate muss sich ohne Wallet aktivieren lassen');
    const {
      rows: [legacyRowAfter],
    } = await db.query<{ status: string; platform_fee_bps: number; fee_promo_code: string | null }>(
      `SELECT status, platform_fee_bps, fee_promo_code FROM brand_campaigns WHERE id = $1`,
      [legacyDraft.id],
    );
    assert.equal(legacyRowAfter.status, 'active');
    assert.equal(Number(legacyRowAfter.platform_fee_bps), 0);
    assert.equal(legacyRowAfter.fee_promo_code, 'FREE_FIXED_DIRECT');

    // Schritt 12: Unterdeckter Fixpreis-Entwurf MIT Affiliate (50 EUR Budget fuer 200 EUR Video) darf nicht reservierbar sein
    const underfundedCamp = await createBrandCampaign(client, verifiedBrand!, {
      title: 'Unterdeckt 50 EUR + Affiliate',
      compensationModel: 'fixed',
      affiliateEnabled: true,
      affiliateType: 'percent',
      affiliateRateBps: 1000,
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

    // 12. Geschlossene Zahlungs-, Draft-Bypass-, Erstattungs- & Auszahlungsluecken (Welle 1 + Welle 2)
    // 12a. Bezahlte Kampagnenmodelle (Fixpreis MIT Affiliate) ohne Gesamtbudget werden beim Anlegen geblockt
    const missingBudgetFixedRes = await postBrandCampaigns(
      new NextRequest('https://ugc-vz.de/api/brand/campaigns', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: outsiderCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'Fixpreis + Affiliate ohne Budget Test',
          brandDisplayName: 'Other Brand',
          compensationModel: 'fixed',
          affiliateEnabled: true,
          affiliateType: 'percent',
          affiliateRateBps: 1000,
          budgetPerVideoEur: 200,
          totalBudgetEur: null,
          platforms: ['instagram'],
          deliverables: '1 Reel',
          description: 'Muss wegen fehlendem Gesamtbudget abgelehnt werden.',
        }),
      }),
    );
    assert.equal(
      missingBudgetFixedRes.status,
      400,
      'Bezahlte Fixpreis-Kampagne (mit Affiliate) ohne positives Gesamtbudget muss mit HTTP 400 abgelehnt werden',
    );

    // 12b. Draft-Bypass-Guards: Bezahlter Entwurf erlaubt Vormerken (shortlisted), blockiert aber Freigabe, Chat & Einreichung
    const draftFixed = await createBrandCampaign(client, outsiderBrand, {
      title: 'Kaschmir Draft Guard Test (+ Affiliate)',
      brandDisplayName: 'Other Brand',
      compensationModel: 'fixed',
      affiliateEnabled: true,
      affiliateType: 'percent',
      affiliateRateBps: 1000,
      totalBudgetEur: 500,
      budgetPerVideoEur: 200,
      platforms: ['instagram'],
      deliverables: '1 Reel',
      description: 'Entwurf darf vor Budget-Aktivierung keine verbindliche Auswahl oder Clips zulassen.',
      initialStatus: 'draft',
    });
    const draftInviteRes = await postInviteCreators(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${draftFixed.publicId}/invite`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: outsiderCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ creatorIds: [creator2.id] }),
      }),
      { params: { id: draftFixed.publicId } },
    );
    assert.equal(draftInviteRes.status, 400, 'Einladen im unbezahlten Entwurf muss geblockt werden');
    assert.equal((await draftInviteRes.json()).code, 'campaign_draft_unfunded');

    // Vorgewaehlter Creator (wie beim Direkt-Start aus dem Verzeichnis vor Aktivierung)
    const {
      rows: [draftApp],
    } = await db.query<{ id: string }>(
      `INSERT INTO brand_campaign_applications (campaign_id, creator_id, source, status)
       VALUES ($1, $2, 'invited', 'invited')
       RETURNING id`,
      [draftFixed.id, creator2.id],
    );
    assert.ok(draftApp?.id);

    const shortlistInDraftRes = await patchApplication(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${draftFixed.publicId}/applications/${draftApp.id}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: outsiderCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'shortlisted' }),
      }),
      { params: { id: draftFixed.publicId, appId: draftApp.id } },
    );
    assert.equal(shortlistInDraftRes.status, 200, 'Vormerken (shortlisted) im Entwurf bleibt erlaubt');

    const selectInDraftRes = await patchApplication(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${draftFixed.publicId}/applications/${draftApp.id}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: outsiderCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'selected' }),
      }),
      { params: { id: draftFixed.publicId, appId: draftApp.id } },
    );
    assert.equal(selectInDraftRes.status, 400, 'Verbindliches Auswaehlen im Entwurf muss geblockt werden');
    assert.equal((await selectInDraftRes.json()).code, 'campaign_not_active');

    const msgInDraftRes = await postCampaignMessage(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${draftFixed.publicId}/messages`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: outsiderCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ applicationId: draftApp.id, body: 'Bitte dreh schon mal ohne Budget!' }),
      }),
      { params: { id: draftFixed.publicId } },
    );
    assert.equal(msgInDraftRes.status, 400, 'Portal-Nachrichten im Entwurf muessen geblockt werden');
    assert.equal((await msgInDraftRes.json()).code, 'campaign_not_active');

    const creator2Cookie = `${CREATOR_SESSION_COOKIE}=${signSession(creator2.id)}`;
    await db.query(`UPDATE brand_campaign_applications SET status = 'selected' WHERE id = $1`, [draftApp.id]);
    const submitInDraftRes = await postCreatorSubmit(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${draftFixed.publicId}/submit`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator2Cookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          platform: 'instagram',
          contentUrl: 'https://www.instagram.com/reel/DRAFTBLOCK123/',
          authenticityConfirmed: true,
        }),
      }),
      { params: { id: draftFixed.publicId } },
    );
    assert.equal(submitInDraftRes.status, 403, 'Creator darf bei Entwurf-Kampagne keinen Clip einreichen');

    // 12c. Fail-Closed Fixpreis-Freigabe: Ohne gedecktes Budget -> HTTP 402 & Submission bleibt 'submitted'
    await db.query(`UPDATE brand_campaigns SET status = 'active' WHERE id = $1`, [draftFixed.id]);
    const creator2SubmitRes = await postCreatorSubmit(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${draftFixed.publicId}/submit`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator2Cookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          platform: 'instagram',
          contentUrl: 'https://www.instagram.com/reel/FIXEDFAILCLOSED1/',
          authenticityConfirmed: true,
        }),
      }),
      { params: { id: draftFixed.publicId } },
    );
    assert.equal(creator2SubmitRes.status, 201);
    const {
      rows: [fixedSub],
    } = await db.query<{ id: string }>(
      `SELECT id FROM brand_campaign_submissions WHERE campaign_id = $1 AND creator_id = $2 LIMIT 1`,
      [draftFixed.id, creator2.id],
    );
    assert.ok(fixedSub?.id);

    const unpaidApproveRes = await patchSubmission(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${draftFixed.publicId}/submissions/${fixedSub.id}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: outsiderCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'approved', spendEur: 150, releasePayout: true }),
      }),
      { params: { id: draftFixed.publicId, subId: fixedSub.id } },
    );
    assert.equal(
      unpaidApproveRes.status,
      402,
      'Fixpreis-Abnahme ohne gedecktes Marken-Wallet muss fail-closed mit HTTP 402 blockieren',
    );
    const unpaidApproveJson = await unpaidApproveRes.json();
    assert.equal(unpaidApproveJson.code, 'insufficient_wallet_balance');
    const {
      rows: [subStillSubmitted],
    } = await db.query<{ status: string }>(`SELECT status FROM brand_campaign_submissions WHERE id = $1`, [
      fixedSub.id,
    ]);
    assert.equal(
      subStillSubmitted.status,
      'submitted',
      'Nach 402-Abbruch darf der Clip in der DB NICHT auf approved stehen',
    );

    // Nach Aufladung des Marken-Wallets funktioniert die Fixpreis-Abnahme atomar und schreibt Creator 150 EUR gut
    await settleTopupIdempotently(client, {
      providerRef: 'local_outsider_fixed_fund_01',
      brandId: outsiderBrand.id,
      amountCents: 30_000,
      method: 'bank_transfer',
    });
    const paidApproveRes = await patchSubmission(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${draftFixed.publicId}/submissions/${fixedSub.id}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: outsiderCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'approved', spendEur: 150, releasePayout: true }),
      }),
      { params: { id: draftFixed.publicId, subId: fixedSub.id } },
    );
    assert.equal(paidApproveRes.status, 200);
    const creator2BalAfterFixed = await ensureCreatorBalance(client, creator2.id);
    assert.equal(creator2BalAfterFixed.availableCents, 15_000, 'Creator2 muss exakt 150,00 EUR (0 % Gebuehr) erhalten');

    // 12d. Dynamische Gutschrift-Leistungsbeschreibung (Festpreis statt Views!)
    const fixedDesc = await resolveCreatorCreditNoteDescription(client, creator2.id, '2026-12');
    assert.match(fixedDesc, /Festpreis/i, 'Reiner Fixpreis-Creator muss Festpreis-Beschreibung erhalten');
    assert.ok(!/Views/i.test(fixedDesc), 'Reiner Fixpreis-Creator darf keine Views-Beschreibung erhalten');

    // 12e. Zero-Downtime-Check vor Migration 038: Wallet laedt ohne Fehler & Refund-Request bucht NICHTS ab
    const walletPre038Res = await getBrandWallet(
      new NextRequest('https://ugc-vz.de/api/brand/wallet', { headers: { cookie: brandCookie } }),
    );
    assert.equal(walletPre038Res.status, 200);
    const walletPre038Json = await walletPre038Res.json();
    assert.deepEqual(walletPre038Json.refundRequests, []);
    const availBeforePre038 = (await ensureBrandWallet(client, draftCamp.brand_id)).availableCents;
    const refundPre038Res = await postBrandRefundRequest(
      new NextRequest('https://ugc-vz.de/api/brand/wallet/refund-request', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ amountEur: 50, iban: 'DE89370400440532013000', accountHolder: 'Nebelkind GmbH' }),
      }),
    );
    assert.equal(refundPre038Res.status, 503);
    assert.equal(
      (await ensureBrandWallet(client, draftCamp.brand_id)).availableCents,
      availBeforePre038,
      'Fehlende Migration 038 darf das Wallet-Guthaben nicht abziehen',
    );

    // 12f. Migration 038 einspielen -> Brand Refund Request (Reject -> Restore + Approve -> Storno-PDF + IDOR)
    const migration038Sql = await readFile('db/migrations/038_refunds_and_manual_payouts.sql', 'utf8');
    await db.exec(migration038Sql);

    const availStart = (await ensureBrandWallet(client, draftCamp.brand_id)).availableCents;
    const refundReq1Res = await postBrandRefundRequest(
      new NextRequest('https://ugc-vz.de/api/brand/wallet/refund-request', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          amountEur: 100,
          iban: 'DE89370400440532013000',
          accountHolder: 'Nebelkind GmbH',
          reason: 'Test-Storno 1 (wird abgelehnt)',
        }),
      }),
    );
    assert.equal(refundReq1Res.status, 201);
    const refundReq1Json = await refundReq1Res.json();
    assert.equal(refundReq1Json.refundRequest.amountCents, 10_000);
    assert.equal(refundReq1Json.refundRequest.vatCents, 1_900);
    assert.equal(refundReq1Json.refundRequest.grossRefundCents, 11_900);
    assert.equal(
      (await ensureBrandWallet(client, draftCamp.brand_id)).availableCents,
      availStart - 10_000,
      'Erstattungsanfrage muss Nettobetrag sofort atomar vom verfuegbaren Wallet abziehen',
    );

    // Admin lehnt Anfrage 1 ab -> Guthaben kommt vollstaendig ins Wallet zurueck
    const rejectRefundRes = await postAdminProcessRefund(
      new NextRequest('https://ugc-vz.de/api/brand/admin/process-refund', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: gordenCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          refundRequestId: refundReq1Json.refundRequest.id,
          action: 'reject',
          adminNote: 'Bitte erst offene Kampagne pruefen',
        }),
      }),
    );
    assert.equal(rejectRefundRes.status, 200);
    assert.equal(
      (await ensureBrandWallet(client, draftCamp.brand_id)).availableCents,
      availStart,
      'Abgelehnte Erstattung muss volles Netto-Guthaben zurueck ins Wallet buchen',
    );

    // Anfrage 2 -> Normale Marke darf nicht genehmigen (403); Super-Admin genehmigt -> ST-... + PDF + IDOR
    const refundReq2Res = await postBrandRefundRequest(
      new NextRequest('https://ugc-vz.de/api/brand/wallet/refund-request', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          amountEur: 100,
          iban: 'DE89370400440532013000',
          accountHolder: 'Nebelkind GmbH',
          reason: 'Restbudget erstatten',
        }),
      }),
    );
    assert.equal(refundReq2Res.status, 201);
    const refundReq2Id = (await refundReq2Res.json()).refundRequest.id;

    const forbiddenRefundApprove = await postAdminProcessRefund(
      new NextRequest('https://ugc-vz.de/api/brand/admin/process-refund', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          refundRequestId: refundReq2Id,
          action: 'approve',
          refundMethod: 'sepa_manual',
          manualReference: 'FAKE-REF',
        }),
      }),
    );
    assert.equal(forbiddenRefundApprove.status, 403);

    const approveRefundRes = await postAdminProcessRefund(
      new NextRequest('https://ugc-vz.de/api/brand/admin/process-refund', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: floCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          refundRequestId: refundReq2Id,
          action: 'approve',
          refundMethod: 'sepa_manual',
          manualReference: 'SEPA-REF-TEST-01',
          adminNote: 'Per SEPA erstattet',
        }),
      }),
    );
    assert.equal(approveRefundRes.status, 200);
    const approveRefundJson = await approveRefundRes.json();
    assert.match(approveRefundJson.refundRequest.stornoInvoiceNumber, /^ST-\d{4}-\d{6}$/);

    const stornoOwnerRes = await getBrandRefundPdf(
      new NextRequest(`https://ugc-vz.de/api/brand/refunds/${refundReq2Id}/pdf`, {
        headers: { cookie: brandCookie },
      }),
      { params: { id: refundReq2Id } },
    );
    assert.equal(stornoOwnerRes.status, 200);
    assert.equal(stornoOwnerRes.headers.get('content-type'), 'application/pdf');
    assert.equal(Buffer.from(await stornoOwnerRes.arrayBuffer()).subarray(0, 5).toString('ascii'), '%PDF-');

    const stornoAdminRes = await getBrandRefundPdf(
      new NextRequest(`https://ugc-vz.de/api/brand/refunds/${refundReq2Id}/pdf`, {
        headers: { cookie: gordenCookie },
      }),
      { params: { id: refundReq2Id } },
    );
    assert.equal(stornoAdminRes.status, 200);

    const stornoOutsiderRes = await getBrandRefundPdf(
      new NextRequest(`https://ugc-vz.de/api/brand/refunds/${refundReq2Id}/pdf`, {
        headers: { cookie: outsiderCookie },
      }),
      { params: { id: refundReq2Id } },
    );
    assert.equal(stornoOutsiderRes.status, 404, 'Fremde Marke darf keine fremde Stornorechnung laden');

    // 12g. Admin manuelle SEPA-Creator-Auszahlung (DAC7-Pflicht -> Auszahlung + GS-... Gutschrift)
    const forbiddenManualPayout = await postAdminCreatorPayout(
      new NextRequest('https://ugc-vz.de/api/brand/admin/creator-payout', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          creatorId: creator2.id,
          amountEur: 150,
          bankReference: 'FORBIDDEN-SEPA-1',
        }),
      }),
    );
    assert.equal(forbiddenManualPayout.status, 403);

    const blockedNoTaxPayout = await postAdminCreatorPayout(
      new NextRequest('https://ugc-vz.de/api/brand/admin/creator-payout', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: gordenCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          creatorId: creator2.id,
          amountEur: 150,
          bankReference: 'SEPA-CREATOR-NO-TAX',
        }),
      }),
    );
    assert.equal(
      blockedNoTaxPayout.status,
      400,
      'Manuelle SEPA-Auszahlung ohne DAC7- und § 14 Abs. 2 UStG-Steuerprofil muss blockiert werden',
    );

    await upsertCreatorTaxProfile(client, {
      creatorId: creator2.id,
      legalName: 'Jonas Mustermann',
      country: 'DE',
      smallBusiness: true,
      taxNumber: '12/345/67890',
      vatId: '',
      taxId: '12345678901',
      dateOfBirth: '1995-04-12',
      street: 'Alsterweg 5',
      postalCode: '20095',
      city: 'Hamburg',
      agreeSelfBilling: true,
    });

    const okManualPayout = await postAdminCreatorPayout(
      new NextRequest('https://ugc-vz.de/api/brand/admin/creator-payout', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: gordenCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          creatorId: creator2.id,
          amountEur: 150,
          bankReference: 'SEPA-CREATOR-TEST-01',
        }),
      }),
    );
    assert.equal(okManualPayout.status, 200);
    const okManualPayoutJson = await okManualPayout.json();
    assert.match(okManualPayoutJson.creditNote.number, /^GS-\d{4}-\d{6}$/);
    assert.equal(okManualPayoutJson.creditNote.netCents, 15_000);
    assert.equal(okManualPayoutJson.creditNote.vatCents, 0, 'Kleinunternehmer erhaelt 0 % USt.');
    assert.equal(okManualPayoutJson.creditNote.grossCents, 15_000);

    const creator2BalAfterPayout = await ensureCreatorBalance(client, creator2.id);
    assert.equal(creator2BalAfterPayout.availableCents, 0);
    assert.equal(creator2BalAfterPayout.paidOutCents, 15_000);
    const {
      rows: [payoutRow],
    } = await db.query<{ payout_channel: string; manual_reference: string; status: string }>(
      `SELECT payout_channel, manual_reference, status FROM creator_payouts WHERE id = $1`,
      [okManualPayoutJson.payoutId],
    );
    assert.equal(payoutRow.payout_channel, 'manual_sepa');
    assert.equal(payoutRow.manual_reference, 'SEPA-CREATOR-TEST-01');
    assert.equal(payoutRow.status, 'paid');

    // Admin-Overview liefert nun sowohl refundRequests als auch creatorBalances inkl. Gutschriftnummer
    const finalOverviewJson = await (
      await getAdminOverview(
        new NextRequest('https://ugc-vz.de/api/brand/admin/overview', {
          headers: { cookie: gordenCookie },
        }),
      )
    ).json();
    assert.equal(finalOverviewJson.success, true);
    assert.ok(
      finalOverviewJson.refundRequests.some(
        (r: { id: string; stornoInvoiceNumber: string }) =>
          r.id === refundReq2Id && /^ST-\d{4}-\d{6}$/.test(r.stornoInvoiceNumber),
      ),
      'Admin-Overview muss verarbeitete Stornorechnung enthalten',
    );
    assert.ok(
      finalOverviewJson.creatorBalances.some(
        (c: { creatorId: string; latestCreditNoteNumber: string; paidOutCents: number }) =>
          c.creatorId === creator2.id &&
          c.paidOutCents === 15_000 &&
          c.latestCreditNoteNumber === okManualPayoutJson.creditNote.number,
      ),
      'Admin-Overview muss Creator-Guthaben & Gutschriftnummer anzeigen',
    );

    // 13. Migration 039 + Einheitliche 149-EUR-Netzwerk-Fee fuer ALLE Kampagnenmodelle (inkl. Affiliate & Barter)
    const migration039Sql = await readFile('db/migrations/039_campaign_flat_fee.sql', 'utf8');
    await db.exec(migration039Sql);

    // 13a. Affiliate-Kampagne ohne Budget (Clovestyle-Luecke geschlossen!): Standard 149 EUR, bleibt Entwurf bis 149 EUR reserviert
    const affBrand = await upsertBrandAccount(client, {
      email: 'collab@clove-flatfee.test',
      contactName: 'Clove Test',
      companyName: 'Clove FlatFee GmbH',
    });
    await db.query(`UPDATE brand_accounts SET email_verified_at = now() WHERE id = $1`, [affBrand.id]);
    const affBrandCookie = `${BRAND_SESSION_COOKIE}=${signBrandSession(affBrand.id)}`;

    const affCreateRes = await postBrandCampaigns(
      new NextRequest('https://ugc-vz.de/api/brand/campaigns', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: affBrandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'Kaschmir Affiliate Test',
          compensationModel: 'affiliate',
          affiliateEnabled: true,
          affiliateType: 'percent',
          affiliateRateBps: 2000,
          platforms: ['instagram', 'tiktok'],
          deliverables: '1 Reel',
        }),
      }),
    );
    assert.equal(affCreateRes.status, 201);
    const affCreateJson = await affCreateRes.json();
    assert.equal(affCreateJson.campaign.status, 'draft', 'Affiliate-Kampagne ohne Guthaben darf NICHT aktiv werden');
    assert.equal(affCreateJson.budgetReserved, false);
    assert.equal(affCreateJson.reservationRequired, true);

    // Barter-Kampagne ohne Budget -> ebenfalls 149 EUR Standard & Entwurf
    const barterCreateRes = await postBrandCampaigns(
      new NextRequest('https://ugc-vz.de/api/brand/campaigns', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: affBrandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'Produkt-Seeding Barter Test',
          compensationModel: 'barter',
          platforms: ['instagram'],
          deliverables: '1 Story + 1 Reel',
        }),
      }),
    );
    assert.equal(barterCreateRes.status, 201);
    const barterCreateJson = await barterCreateRes.json();
    assert.equal(barterCreateJson.campaign.status, 'draft', 'Barter-Kampagne ohne Guthaben darf NICHT aktiv werden');
    assert.equal(barterCreateJson.budgetReserved, false);

    // 13b. Aufladung (649 EUR) -> Affiliate mit 149 EUR aktivieren + 500-EUR-Kampagne mit 0 Clips abschliessen (351 EUR zurueck, 149 EUR bleiben!)
    await settleTopupIdempotently(client, {
      providerRef: 'flatfee_e2e_topup_649',
      brandId: affBrand.id,
      amountCents: 64_900,
      method: 'bank_transfer',
    });

    const affReserveRes = await postReserveBudget(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${affCreateJson.campaign.publicId}/reserve`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: affBrandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({}),
      }),
      { params: { id: affCreateJson.campaign.publicId } },
    );
    assert.equal(affReserveRes.status, 200);
    const affReserveJson = await affReserveRes.json();
    assert.equal(affReserveJson.activated, true);
    assert.equal(affReserveJson.reservation.budgetCapCents, 14_900);
    assert.equal(affReserveJson.reservation.flatFeeCents, 14_900);
    assert.equal(affReserveJson.reservation.releasedFeeCents, 14_900);
    assert.equal(affReserveJson.reservation.reservedCents, 0);

    // Kostenaufstellung PDF fuer 149-EUR-Affiliate-Kampagne pruefen
    const affPdfRes = await getCampaignCostSummaryPdf(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${affCreateJson.campaign.publicId}/cost-summary.pdf`, {
        headers: { cookie: affBrandCookie },
      }),
      { params: { id: affCreateJson.campaign.publicId } },
    );
    assert.equal(affPdfRes.status, 200);
    assert.equal(Buffer.from(await affPdfRes.arrayBuffer()).subarray(0, 5).toString('ascii'), '%PDF-');

    // 500-EUR-Kampagne anlegen, sofort aktiviert (500 EUR verfuegbar), ohne Clips schliessen -> 351 EUR zurueck, 149 EUR bleiben!
    const zeroClipCreateRes = await postBrandCampaigns(
      new NextRequest('https://ugc-vz.de/api/brand/campaigns', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: affBrandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          title: '500 EUR 0-Clip Erstattungstest',
          compensationModel: 'tkp',
          tkpEurCents: 200,
          totalBudgetEur: 500,
          platforms: ['tiktok'],
        }),
      }),
    );
    assert.equal(zeroClipCreateRes.status, 201);
    const zeroClipJson = await zeroClipCreateRes.json();
    assert.equal(zeroClipJson.campaign.status, 'active');
    assert.equal(zeroClipJson.budgetReserved, true);

    const zeroCloseRes = await postSettleCampaign(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${zeroClipJson.campaign.publicId}/settle`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: affBrandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ closeReservation: true }),
      }),
      { params: { id: zeroClipJson.campaign.publicId } },
    );
    assert.equal(zeroCloseRes.status, 200);
    const zeroCloseJson = await zeroCloseRes.json();
    assert.equal(
      zeroCloseJson.closedReservation.returnedCents,
      35_100,
      'Bei 0 Clips muessen 100 % des Creator-Budgets (351 EUR) zurueckfliessen; 149 EUR Netzwerk-Fee bleibt verdient',
    );
    assert.equal((await ensureBrandWallet(client, affBrand.id)).availableCents, 35_100);

    // 13c. Admin-KPI summary.totalEarnedNetworkFeeCents muss verdiente Netzwerk-Fees exakt summieren (ohne Doppelzaehlung)
    const kpiOverviewJson = await (
      await getAdminOverview(
        new NextRequest('https://ugc-vz.de/api/brand/admin/overview', {
          headers: { cookie: gordenCookie },
        }),
      )
    ).json();
    assert.equal(kpiOverviewJson.success, true);
    assert.ok(
      typeof kpiOverviewJson.summary.totalEarnedNetworkFeeCents === 'number' &&
        kpiOverviewJson.summary.totalEarnedNetworkFeeCents >= 14_900 * 4,
      `Admin-Overview muss verdiente Netzwerk-Fees (>= 596 EUR) ausweisen (ist: ${kpiOverviewJson.summary.totalEarnedNetworkFeeCents})`,
    );

    // 14. Nebelkind Hybrid End-to-End: 250 EUR -> 50 EUR Base Layer via PATCH + 2,00 EUR / 1.000 Views on top + 500 EUR Cap
    const hybridBrand = await upsertBrandAccount(client, {
      email: 'hybrid-nebelkind@brand.test',
      contactName: 'Nebelkind Team',
      companyName: 'Nebelkind GmbH',
    });
    await db.query(`UPDATE brand_accounts SET email_verified_at = now() WHERE id = $1`, [hybridBrand.id]);
    const hybridBrandCookie = `${BRAND_SESSION_COOKIE}=${signBrandSession(hybridBrand.id)}`;

    // 1.765 EUR netto Wallet-Aufladung (1.500 EUR Creator-Pool + 265 EUR 15 % Netzwerk-Fee)
    await createPendingTopup(client, {
      brandId: hybridBrand.id,
      amountCents: 176_500,
      method: 'bank_transfer',
      providerRef: 'invoice_hybrid_nebelkind_test',
    });
    await settleTopupIdempotently(client, {
      providerRef: 'invoice_hybrid_nebelkind_test',
    });

    // Zweiten & dritten Creator fuer Cap- und Concurrency-Test anlegen
    const {
      rows: [hybridCreator2],
    } = await db.query<{ id: string; public_id: string }>(
      `INSERT INTO creator_profiles (id, public_id, display_name, status)
       VALUES (gen_random_uuid(), 'UGC-CCCC333333', 'Klara Viral', 'active')
       RETURNING id, public_id`,
    );
    const {
      rows: [hybridCreator3],
    } = await db.query<{ id: string; public_id: string }>(
      `INSERT INTO creator_profiles (id, public_id, display_name, status)
       VALUES (gen_random_uuid(), 'UGC-DDDD444444', 'Noah Dual', 'active')
       RETURNING id, public_id`,
    );
    const hybridCreator2Cookie = `${CREATOR_SESSION_COOKIE}=${signSession(hybridCreator2.id)}`;
    const hybridCreator3Cookie = `${CREATOR_SESSION_COOKIE}=${signSession(hybridCreator3.id)}`;

    // Kampagne startet wie Nebelkind urspruenglich mit tkp + versehentlichem 250 EUR Preis pro Video
    const hybridCreateRes = await postBrandCampaigns(
      new NextRequest('https://ugc-vz.de/api/brand/campaigns', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: hybridBrandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'Nebelkind Cap Hybrid Test',
          compensationModel: 'tkp',
          budgetPerVideoEur: 250,
          tkpEurCents: 200,
          maxPayoutPerCreatorEur: 500,
          totalBudgetEur: 1765,
          deliverables: 'Content mit deiner kostenlosen Nebelkind-Cap',
          platforms: ['tiktok', 'instagram'],
          creatorPublicIds: ['UGC-AAAA111111', 'UGC-CCCC333333', 'UGC-DDDD444444'],
        }),
      }),
    );
    assert.equal(hybridCreateRes.status, 201);
    const hybridCreateJson = await hybridCreateRes.json();
    assert.equal(hybridCreateJson.campaign.status, 'active');
    const hybridPublicId = String(hybridCreateJson.campaign.publicId);
    const hybridCampId = String(hybridCreateJson.campaign.id);

    // Team-Admin (Gorden) korrigiert per PATCH auf Hybrid + 50 EUR Base Layer + 2,00 EUR / 1k Views
    const hybridPatchRes = await patchBrandCampaign(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${hybridPublicId}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: gordenCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          compensationModel: 'hybrid',
          budgetPerVideoEur: 50,
          tkpEurCents: 200,
          maxPayoutPerCreatorEur: 500,
        }),
      }),
      { params: { id: hybridPublicId } },
    );
    assert.equal(hybridPatchRes.status, 200);
    const hybridPatchJson = await hybridPatchRes.json();
    assert.equal(hybridPatchJson.campaign.compensationModel, 'hybrid');
    assert.equal(hybridPatchJson.campaign.budgetPerVideoEur, 50);
    assert.equal(hybridPatchJson.campaign.tkpEurCents, 200);
    assert.equal(hybridPatchJson.campaign.maxPayoutPerCreatorCents, 50_000);

    // Illegaler Wechsel einer aktiven Wallet-Kampagne zu kostenlosem Direkt-Fixpreis wird geblockt (400)
    const illegalSwitchRes = await patchBrandCampaign(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${hybridPublicId}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: hybridBrandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ compensationModel: 'fixed' }),
      }),
      { params: { id: hybridPublicId } },
    );
    assert.equal(illegalSwitchRes.status, 400);

    // Alle 3 Creator auswaehlen
    const { rows: hybridApps } = await db.query<{ id: string; creator_id: string }>(
      `SELECT id, creator_id FROM brand_campaign_applications WHERE campaign_id = $1`,
      [hybridCampId],
    );
    for (const app of hybridApps) {
      const selRes = await patchApplication(
        new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${hybridPublicId}/applications/${app.id}`, {
          method: 'PATCH',
          headers: { origin: 'https://ugc-vz.de', cookie: hybridBrandCookie, 'content-type': 'application/json' },
          body: JSON.stringify({ status: 'selected' }),
        }),
        { params: { id: hybridPublicId, appId: app.id } },
      );
      assert.equal(selRes.status, 200);
    }

    // Creator 1 reicht Video ein -> Brand gibt frei -> 50 EUR Basis-Honorar sofort gutgeschrieben!
    const c1BalBeforeHybrid = (await ensureCreatorBalance(client, creator1.id)).availableCents;
    const hSub1Res = await postCreatorSubmit(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${hybridPublicId}/submit`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator1Cookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          contentUrl: 'https://www.tiktok.com/@mira/video/nebelkind-cap-1',
          title: 'Nebelkind Cap Styling',
          authenticityConfirmed: true,
        }),
      }),
      { params: { id: hybridPublicId } },
    );
    assert.equal(hSub1Res.status, 201);
    const hSub1Id = String((await hSub1Res.json()).submission.id);

    const hApprove1Res = await patchSubmission(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${hybridPublicId}/submissions/${hSub1Id}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: hybridBrandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'approved', releasePayout: true }),
      }),
      { params: { id: hybridPublicId, subId: hSub1Id } },
    );
    assert.equal(hApprove1Res.status, 200);
    const hApprove1Json = await hApprove1Res.json();
    assert.equal(hApprove1Json.settlement.settledNow, true);
    assert.equal(hApprove1Json.settlement.grantedCreatorCents, 5_000, 'Basis-Honorar muss exakt 50,00 EUR betragen');
    assert.equal((await ensureCreatorBalance(client, creator1.id)).availableCents, c1BalBeforeHybrid + 5_000);

    // Zwischenabrechnung bei 0 Views (closeReservation=false) darf Creator 1 NICHT vorzeitig auf 0 Views einfrieren
    const earlySettleRes = await postSettleCampaign(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${hybridPublicId}/settle`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: hybridBrandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ closeReservation: false }),
      }),
      { params: { id: hybridPublicId } },
    );
    assert.equal(earlySettleRes.status, 200);
    const earlySettleJson = await earlySettleRes.json();
    assert.equal(earlySettleJson.settledCount, 0, '0-View Hybrid-Clip bleibt offen fuer spaetere View-Abrechnung');

    // Views von Creator 1 steigen auf 50.000 -> Report zeigt 50 EUR Basis + 100 EUR Views = 150 EUR
    await patchSubmission(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${hybridPublicId}/submissions/${hSub1Id}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: hybridBrandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ views: 50_000, spendEur: 50 }),
      }),
      { params: { id: hybridPublicId, subId: hSub1Id } },
    );
    const hybridDetailMid = await (
      await getBrandCampaign(
        new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${hybridPublicId}`, {
          headers: { cookie: hybridBrandCookie },
        }),
        { params: { id: hybridPublicId } },
      )
    ).json();
    assert.equal(hybridDetailMid.report.cappedPayoutEur, 150, 'Hybrid-Report muss Basis (50 EUR) + Views (100 EUR) = 150 EUR summieren');
    assert.equal(hybridDetailMid.report.approvedPayoutEur, 150);

    // View-Abrechnung fuer Creator 1 -> +100 EUR on top (gesamt 150 EUR fuer Creator 1), settlement_mode='hybrid'
    const hSettle1Res = await postSettleCampaign(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${hybridPublicId}/settle`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: hybridBrandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ closeReservation: false }),
      }),
      { params: { id: hybridPublicId } },
    );
    assert.equal(hSettle1Res.status, 200);
    const hSettle1Json = await hSettle1Res.json();
    assert.equal(hSettle1Json.settledCount, 1);
    assert.equal(hSettle1Json.totalGrantedCreatorCents, 10_000, 'View-Bonus on top bei 50k Views @ 2 EUR = +100,00 EUR');
    assert.equal(
      (await ensureCreatorBalance(client, creator1.id)).availableCents,
      c1BalBeforeHybrid + 15_000,
      'Creator 1 muss 50 EUR Basis + 100 EUR View-Bonus = 150,00 EUR gesamt erhalten haben',
    );
    const {
      rows: [hSub1Ledger],
    } = await db.query<{ settlement_mode: string; fixed_amount_cents: string; amount_cents: string; counted_thousands: number }>(
      `SELECT settlement_mode, fixed_amount_cents, amount_cents, counted_thousands FROM submission_settlements WHERE submission_id = $1`,
      [hSub1Id],
    );
    assert.equal(hSub1Ledger.settlement_mode, 'hybrid');
    assert.equal(Number(hSub1Ledger.fixed_amount_cents), 5_000);
    assert.equal(Number(hSub1Ledger.amount_cents), 15_000);
    assert.equal(Number(hSub1Ledger.counted_thousands), 50);

    // Idempotenter Zweitaufruf darf NICHTS doppelt gutschreiben
    const hSettle1Replay = await (
      await postSettleCampaign(
        new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${hybridPublicId}/settle`, {
          method: 'POST',
          headers: { origin: 'https://ugc-vz.de', cookie: hybridBrandCookie, 'content-type': 'application/json' },
          body: JSON.stringify({ closeReservation: false }),
        }),
        { params: { id: hybridPublicId } },
      )
    ).json();
    assert.equal(hSettle1Replay.settledCount, 0);
    assert.equal(hSettle1Replay.totalGrantedCreatorCents, 0);
    assert.equal((await ensureCreatorBalance(client, creator1.id)).availableCents, c1BalBeforeHybrid + 15_000);

    // Viral-Cap-Test (Creator 2): 50 EUR Basis + 300.000 Views (= 600 EUR) -> gedeckelt bei exakt 500 EUR gesamt (+450 EUR View-Bonus!)
    const hSub2Res = await postCreatorSubmit(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${hybridPublicId}/submit`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: hybridCreator2Cookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          contentUrl: 'https://www.instagram.com/reel/nebelkind-viral-300k/',
          title: 'Nebelkind Viral Reel',
          authenticityConfirmed: true,
        }),
      }),
      { params: { id: hybridPublicId } },
    );
    const hSub2Id = String((await hSub2Res.json()).submission.id);
    const hApprove2Res = await patchSubmission(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${hybridPublicId}/submissions/${hSub2Id}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: hybridBrandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'approved', releasePayout: true, views: 300_000 }),
      }),
      { params: { id: hybridPublicId, subId: hSub2Id } },
    );
    assert.equal(hApprove2Res.status, 200);
    assert.equal((await hApprove2Res.json()).settlement.grantedCreatorCents, 5_000);

    const hSettle2Json = await (
      await postSettleCampaign(
        new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${hybridPublicId}/settle`, {
          method: 'POST',
          headers: { origin: 'https://ugc-vz.de', cookie: hybridBrandCookie, 'content-type': 'application/json' },
          body: JSON.stringify({ closeReservation: false }),
        }),
        { params: { id: hybridPublicId } },
      )
    ).json();
    assert.equal(hSettle2Json.settledCount, 1);
    assert.equal(hSettle2Json.totalGrantedCreatorCents, 45_000, 'Bei 500 EUR Cap und 50 EUR Basis darf der View-Bonus max. 450,00 EUR betragen');
    assert.equal(
      (await ensureCreatorBalance(client, hybridCreator2.id)).availableCents,
      50_000,
      'Creator 2 darf insgesamt exakt 500,00 EUR (50 EUR Basis + 450 EUR Views) erhalten',
    );
    const c2CreditDesc = await resolveCreatorCreditNoteDescription(client, hybridCreator2.id, '2026-12');
    assert.equal(c2CreditDesc, 'Creator-Vergütung UGC-Kampagnen (2026-12)');

    // Concurrency-Test (Creator 3 mit 2 Videos à 50 EUR Basis + je 150.000 Views): zusammen max. 500 EUR (100 EUR Basis + 400 EUR Views)!
    const hSub3aId = String(
      (
        await (
          await postCreatorSubmit(
            new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${hybridPublicId}/submit`, {
              method: 'POST',
              headers: { origin: 'https://ugc-vz.de', cookie: hybridCreator3Cookie, 'content-type': 'application/json' },
              body: JSON.stringify({
                contentUrl: 'https://www.tiktok.com/@noah/video/nebel-3a',
                title: 'Nebelkind Clip A',
                authenticityConfirmed: true,
              }),
            }),
            { params: { id: hybridPublicId } },
          )
        ).json()
      ).submission.id,
    );
    const hSub3bId = String(
      (
        await (
          await postCreatorSubmit(
            new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${hybridPublicId}/submit`, {
              method: 'POST',
              headers: { origin: 'https://ugc-vz.de', cookie: hybridCreator3Cookie, 'content-type': 'application/json' },
              body: JSON.stringify({
                contentUrl: 'https://www.tiktok.com/@noah/video/nebel-3b',
                title: 'Nebelkind Clip B',
                authenticityConfirmed: true,
              }),
            }),
            { params: { id: hybridPublicId } },
          )
        ).json()
      ).submission.id,
    );
    for (const sid of [hSub3aId, hSub3bId]) {
      const aRes = await patchSubmission(
        new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${hybridPublicId}/submissions/${sid}`, {
          method: 'PATCH',
          headers: { origin: 'https://ugc-vz.de', cookie: hybridBrandCookie, 'content-type': 'application/json' },
          body: JSON.stringify({ status: 'approved', releasePayout: true, views: 150_000 }),
        }),
        { params: { id: hybridPublicId, subId: sid } },
      );
      assert.equal(aRes.status, 200);
    }
    assert.equal((await ensureCreatorBalance(client, hybridCreator3.id)).availableCents, 10_000);

    // Parallele View-Abrechnung beider Clips -> Cap 500 EUR (400 EUR Views on top zu 100 EUR Basis)
    await Promise.all([
      postSettleCampaign(
        new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${hybridPublicId}/settle`, {
          method: 'POST',
          headers: { origin: 'https://ugc-vz.de', cookie: hybridBrandCookie, 'content-type': 'application/json' },
          body: JSON.stringify({ submissionId: hSub3aId, closeReservation: false }),
        }),
        { params: { id: hybridPublicId } },
      ),
      postSettleCampaign(
        new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${hybridPublicId}/settle`, {
          method: 'POST',
          headers: { origin: 'https://ugc-vz.de', cookie: hybridBrandCookie, 'content-type': 'application/json' },
          body: JSON.stringify({ submissionId: hSub3bId, closeReservation: false }),
        }),
        { params: { id: hybridPublicId } },
      ),
    ]);
    assert.equal(
      (await ensureCreatorBalance(client, hybridCreator3.id)).availableCents,
      50_000,
      'Auch bei paralleler Abrechnung ueber 2 Hybrid-Clips darf Creator 3 exakt max. 500,00 EUR erhalten',
    );

    // 15. Deep Sake Deck Concierge-Modus: Kundenkonto anlegen, Kampagnen im Kundenkonto erstellen, 0-%-Fixpreis-Wallet-Escrow & Entwurf uebertragen
    const nonAdminCreateBrandRes = await postAdminCreateBrand(
      new NextRequest('https://ugc-vz.de/api/brand/admin/create-brand', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: hybridBrandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'forbidden@deepsakedeck.test', companyName: 'Blocked Brand' }),
      }),
    );
    assert.equal(nonAdminCreateBrandRes.status, 403, 'Nicht-Admin darf keine fremden Kundenkonten anlegen');

    const createDeepSakeRes = await postAdminCreateBrand(
      new NextRequest('https://ugc-vz.de/api/brand/admin/create-brand', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: gordenCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'founder@deepsakedeck.test',
          companyName: 'Deep Sake Deck GmbH',
          contactName: 'Deep Sake Gruender',
          website: 'https://deepsakedeck.de',
          billing: {
            street: 'Spielweg 7',
            postalCode: '10115',
            city: 'Berlin',
            country: 'DE',
          },
        }),
      }),
    );
    assert.equal(createDeepSakeRes.status, 201);
    const deepSakeJson = await createDeepSakeRes.json();
    assert.equal(deepSakeJson.createdNow, true);
    const deepSakeBrandId = String(deepSakeJson.brand.id);

    // Idempotenter Zweitaufruf liefert bestehendes Konto (200, createdNow=false)
    const createDeepSakeReplay = await postAdminCreateBrand(
      new NextRequest('https://ugc-vz.de/api/brand/admin/create-brand', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: gordenCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'founder@deepsakedeck.test',
          companyName: 'Deep Sake Deck GmbH',
        }),
      }),
    );
    assert.equal(createDeepSakeReplay.status, 200);
    assert.equal((await createDeepSakeReplay.json()).createdNow, false);

    // Nicht-Admin darf NICHT per targetBrandId im Namen von Deep Sake Deck anlegen (403)
    const nonAdminConciergeRes = await postBrandCampaigns(
      new NextRequest('https://ugc-vz.de/api/brand/campaigns', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: hybridBrandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          targetBrandId: deepSakeBrandId,
          title: 'Unerlaubte Fremd-Kampagne',
          compensationModel: 'fixed',
          budgetPerVideoEur: 150,
          totalBudgetEur: 750,
          platforms: ['tiktok'],
        }),
      }),
    );
    assert.equal(nonAdminConciergeRes.status, 403);

    // Sammelrechnung 2026: 1.250 EUR netto ins Deep-Sake-Deck-Wallet einbuchen (750 EUR Fixpreis + 500 EUR Pay-per-View)
    const deepSakeCreditRes = await postAdminCreditWallet(
      new NextRequest('https://ugc-vz.de/api/brand/admin/credit-wallet', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: gordenCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          brandId: deepSakeBrandId,
          mode: 'net_budget',
          amountEur: 1250,
          reference: 'invoice_deepsakedeck_2026_01',
          dryRun: false,
        }),
      }),
    );
    assert.equal(deepSakeCreditRes.status, 200);
    assert.equal((await ensureBrandWallet(client, deepSakeBrandId)).availableCents, 125_000);

    // Kampagne 1 (Concierge): 150 EUR Fixpreis pro Video + optionales 0-%-Wallet-Escrow (750 EUR -> 100 % Creator-Pool, 0 EUR Fee)
    const deepFixedRes = await postBrandCampaigns(
      new NextRequest('https://ugc-vz.de/api/brand/campaigns', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: gordenCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          targetBrandId: deepSakeBrandId,
          useWalletEscrow: true,
          title: 'Deep Sake Deck – 5x UGC Videos (150 EUR)',
          compensationModel: 'fixed',
          budgetPerVideoEur: 150,
          totalBudgetEur: 750,
          usageRights: 'Volle Paid-Ads & Organic Nutzungsrechte',
          platforms: ['files_only', 'tiktok'],
          creatorPublicIds: ['UGC-AAAA111111'],
        }),
      }),
    );
    assert.equal(deepFixedRes.status, 201);
    const deepFixedJson = await deepFixedRes.json();
    assert.equal(deepFixedJson.actingAsAdmin, true);
    assert.equal(deepFixedJson.ownerBrand.id, deepSakeBrandId);
    assert.equal(deepFixedJson.campaign.status, 'active');
    assert.equal(deepFixedJson.budgetReserved, true);
    assert.equal(deepFixedJson.reservation.budgetCapCents, 75_000);
    assert.equal(deepFixedJson.reservation.platformFeeBps, 0);
    assert.equal(deepFixedJson.reservation.creatorPoolCapCents, 75_000);
    assert.equal(deepFixedJson.reservation.releasedFeeCents, 0);
    const deepFixedPublicId = String(deepFixedJson.campaign.publicId);

    // Creator 1 liefert Video -> Super-Admin gibt frei -> 150,00 EUR aus Deep Sake Wallet (0 EUR Fee!)
    const {
      rows: [deepFixedApp],
    } = await db.query<{ id: string }>(
      `SELECT id FROM brand_campaign_applications WHERE campaign_id = $1 AND creator_id = $2`,
      [deepFixedJson.campaign.id, creator1.id],
    );
    await patchApplication(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${deepFixedPublicId}/applications/${deepFixedApp.id}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: gordenCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'selected' }),
      }),
      { params: { id: deepFixedPublicId, appId: deepFixedApp.id } },
    );
    const deepSubRes = await postCreatorSubmit(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${deepFixedPublicId}/submit`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator1Cookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          contentUrl: 'https://www.tiktok.com/@mira/video/deepsakedeck-150',
          title: 'Deep Sake Deck Unboxing',
          authenticityConfirmed: true,
        }),
      }),
      { params: { id: deepFixedPublicId } },
    );
    assert.equal(deepSubRes.status, 201);
    const deepSubId = String((await deepSubRes.json()).submission.id);
    const c1BalBeforeDeepFixed = (await ensureCreatorBalance(client, creator1.id)).availableCents;
    const deepApproveRes = await patchSubmission(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${deepFixedPublicId}/submissions/${deepSubId}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: gordenCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'approved', releasePayout: true }),
      }),
      { params: { id: deepFixedPublicId, subId: deepSubId } },
    );
    assert.equal(deepApproveRes.status, 200);
    const deepApproveJson = await deepApproveRes.json();
    assert.equal(deepApproveJson.settlement.settledNow, true);
    assert.equal(deepApproveJson.settlement.fundingSource, 'reservation');
    assert.equal(deepApproveJson.settlement.grantedCreatorCents, 15_000, '150,00 EUR gehen 1:1 an den Creator');
    assert.equal(deepApproveJson.settlement.grantedFeeCents, 0, '0 EUR Gebuehr bei Fixpreis-Wallet-Escrow');
    assert.equal((await ensureCreatorBalance(client, creator1.id)).availableCents, c1BalBeforeDeepFixed + 15_000);

    // Kampagne 2 (Concierge): 500 EUR Pay-per-View direkt im Deep-Sake-Deck-Konto (zieht restliche 500 EUR aus dem Wallet)
    const deepTkpRes = await postBrandCampaigns(
      new NextRequest('https://ugc-vz.de/api/brand/campaigns', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: gordenCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          targetBrandId: deepSakeBrandId,
          title: 'Deep Sake Deck – Pay-per-View Kampagne',
          compensationModel: 'tkp',
          tkpEurCents: 200,
          totalBudgetEur: 500,
          platforms: ['tiktok', 'instagram'],
        }),
      }),
    );
    assert.equal(deepTkpRes.status, 201);
    const deepTkpJson = await deepTkpRes.json();
    assert.equal(deepTkpJson.campaign.status, 'active');
    assert.equal(deepTkpJson.budgetReserved, true);
    assert.equal((await ensureBrandWallet(client, deepSakeBrandId)).availableCents, 0, '1.250 EUR = 750 + 500 EUR voll reserviert');

    // Transfer-Schutz: Kampagne mit aktiver Reservierung darf NICHT nachtraeglich uebertragen werden (409 fail-closed)
    const blockedTransferRes = await postAdminTransferCampaign(
      new NextRequest('https://ugc-vz.de/api/brand/admin/transfer-campaign', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: gordenCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ campaignPublicId: deepFixedPublicId, targetBrandId: hybridBrand.id }),
      }),
    );
    assert.equal(blockedTransferRes.status, 409, 'Reservierte Kampagne darf aus Buchhaltungsgruenden nicht umgehaengt werden');

    // Entwurf im eigenen Admin-Konto anlegen und sauber an Deep Sake Deck uebertragen
    const adminDraftRes = await postBrandCampaigns(
      new NextRequest('https://ugc-vz.de/api/brand/campaigns', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: gordenCookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          saveAsDraft: true,
          title: 'Deep Sake Deck – Vorbereiteter Entwurf',
          compensationModel: 'tkp',
          tkpEurCents: 200,
          totalBudgetEur: 1000,
          platforms: ['tiktok'],
        }),
      }),
    );
    assert.equal(adminDraftRes.status, 201);
    const adminDraftPublicId = String((await adminDraftRes.json()).campaign.publicId);

    const nonAdminTransferRes = await postAdminTransferCampaign(
      new NextRequest('https://ugc-vz.de/api/brand/admin/transfer-campaign', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: hybridBrandCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ campaignPublicId: adminDraftPublicId, targetBrandId: deepSakeBrandId }),
      }),
    );
    assert.equal(nonAdminTransferRes.status, 403);

    const transferOkRes = await postAdminTransferCampaign(
      new NextRequest('https://ugc-vz.de/api/brand/admin/transfer-campaign', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: gordenCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ campaignPublicId: adminDraftPublicId, targetBrandId: deepSakeBrandId }),
      }),
    );
    assert.equal(transferOkRes.status, 200);
    const transferOkJson = await transferOkRes.json();
    assert.equal(transferOkJson.transferredNow, true);
    const {
      rows: [transferredRow],
    } = await db.query<{ brand_id: string }>(
      `SELECT brand_id FROM brand_campaigns WHERE public_id = $1`,
      [adminDraftPublicId],
    );
    assert.equal(String(transferredRow.brand_id), deepSakeBrandId);

    console.log(
      'OK: End-to-End Paid Loop + Full Funnel Attribution + Pending Topup Cancel + Brand Super-Admin + Campaign Cost Summary PDF + Brand Logo & Invite Transparency + Draft/Budget/Fail-Closed/Refund/Manual-SEPA-Payout + 149 EUR Flat-Fee (Mig 039) + Nebelkind Hybrid Base+Views + Deep Sake Deck Concierge & Fixed-Escrow E2E Guards',
    );
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
