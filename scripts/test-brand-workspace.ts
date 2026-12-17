import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { NextRequest } from 'next/server';
import { getDatabase } from '../app/lib/database';
import { humanizePriceText } from '../app/lib/creator-public';
import { signSession, CREATOR_SESSION_COOKIE } from '../app/lib/creator-session';
import { signBrandSession, BRAND_SESSION_COOKIE } from '../app/lib/brand-session';
import {
  buildCampaignReportCsv,
  computeCampaignReport,
  consumeBrandLoginOtp,
  consumeBrandLoginToken,
  createBrandCampaign,
  createBrandLoginChallenge,
  createBrandLoginToken,
  detectSubmissionPlatform,
  getBrandCampaignDetail,
  getPublicCampaignReportByShareToken,
  listCreatorCampaigns,
  normalizeSocialHandle,
  upsertBrandAccount,
} from '../app/lib/brand-workspace';
import { POST as verifyBrandLogin } from '../app/api/brand/login/verify/route';
import { GET as getCreatorVerify, POST as postCreatorVerify } from '../app/api/creator/login/verify/route';
import { hashCreatorOtp } from '../app/lib/creator-login-email';
import { GET as getBrandCampaign } from '../app/api/brand/campaigns/[id]/route';
import { POST as inviteCampaignCreators } from '../app/api/brand/campaigns/[id]/invite/route';
import { POST as draftCampaignFromVoice } from '../app/api/brand/campaigns/draft-from-voice/route';
import { POST as postSearchVoice } from '../app/api/search/voice/route';
import {
  buildDeterministicCampaignDraft,
  calculateBriefingQualityScore,
} from '../app/lib/campaign-voice-draft';
import { PATCH as patchApplication } from '../app/api/brand/campaigns/[id]/applications/[appId]/route';
import { PATCH as patchSubmission } from '../app/api/brand/campaigns/[id]/submissions/[subId]/route';
import { GET as getReportCsv } from '../app/api/brand/campaigns/[id]/report.csv/route';
import { POST as creatorApply } from '../app/api/creator/campaigns/[id]/apply/route';
import { POST as creatorSubmit } from '../app/api/creator/campaigns/[id]/submit/route';
import { POST as creatorSocialVerify } from '../app/api/creator/social-verify/route';
import { createPkcePair, signOAuthState, verifyOAuthState } from '../app/lib/social-oauth';

async function main() {
  // 1. Unit tests for quick-fix price sanitization & social handle parsing
  assert.equal(humanizePriceText('Nein, Ihr?!'), '');
  assert.equal(humanizePriceText('nein'), '');
  assert.equal(humanizePriceText('Nein.'), '');
  assert.equal(humanizePriceText('Nein- 1x fertiges Video ca 170€'), '1x fertiges Video ca 170€');
  assert.equal(humanizePriceText('Nein, ab mindestens 150–250 €.'), 'Ab mindestens 150–250 €.');
  assert.equal(humanizePriceText('Nein. Videos gehen ab 180€ los.'), 'Videos gehen ab 180€ los.');
  assert.equal(humanizePriceText('250'), '250 €');
  assert.equal(humanizePriceText('Ab 250 € pro Video'), 'Ab 250 € pro Video');

  assert.deepEqual(normalizeSocialHandle('instagram', '@Nordic.Creator'), {
    handle: 'nordic.creator',
    url: 'https://www.instagram.com/nordic.creator/',
  });
  assert.deepEqual(normalizeSocialHandle('tiktok', 'https://www.tiktok.com/@ugctest_de?lang=de'), {
    handle: 'ugctest_de',
    url: 'https://www.tiktok.com/@ugctest_de',
  });
  assert.equal(detectSubmissionPlatform('https://www.tiktok.com/@user/video/12345'), 'tiktok');
  assert.equal(detectSubmissionPlatform('https://www.instagram.com/reel/ABC123/'), 'instagram');
  assert.equal(detectSubmissionPlatform('https://youtube.com/shorts/XYZ789'), 'youtube');
  assert.equal(detectSubmissionPlatform('https://www.linkedin.com/posts/founder_b2b-launch-activity-12345'), 'linkedin');

  // 2. Full PGlite integration tests for Brand Workspace + Creator Campaign Board
  process.env.DATABASE_URL = 'postgres://test:test@brand-workspace.invalid/test';
  process.env.CREATOR_SESSION_SECRET = 'local-test-secret-for-brand-workspace-integration';
  delete process.env.BRAND_SESSION_SECRET;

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
      '015_casting_portfolio',
      '016_avatar_casting_review',
      '017_brand_workspace',
      '018_campaign_tkp_platforms_and_oauth',
      '019_otp_codes_briefing_and_reports',
      '029_b2b_linkedin_creators',
      '030_submission_ai_disclosure',
      '031_campaign_payout_caps_and_cutoff',
    ]) {
      const sql = await readFile(`db/migrations/${migration}.sql`, 'utf8');
      await db.exec(sql.replace('CREATE EXTENSION IF NOT EXISTS pgcrypto;', ''));
    }

    // Seed 2 active creators
    await db.exec(`
      INSERT INTO creator_profiles (id, public_id, display_name, city, topics, rate_text, status)
      VALUES
        (gen_random_uuid(), 'UGC-1111111111', 'Lukas Test', 'Berlin', 'Männerpflege, Skincare', 'Nein. Videos gehen ab 220€ los.', 'active'),
        (gen_random_uuid(), 'UGC-2222222222', 'Sarah Test', 'München', 'Beauty, Lifestyle', '250', 'active');
    `);
    const { rows: [creator1] } = await db.query<{ id: string }>(
      "SELECT id FROM creator_profiles WHERE public_id = 'UGC-1111111111'",
    );
    const { rows: [creator2] } = await db.query<{ id: string }>(
      "SELECT id FROM creator_profiles WHERE public_id = 'UGC-2222222222'",
    );
    await db.query(
      `INSERT INTO creator_private_contacts (creator_id, email, project_notifications_enabled)
       VALUES ($1, 'lukas@creator.test', true), ($2, 'sarah@creator.test', false)`,
      [creator1.id, creator2.id],
    );

    // Brand A & Brand B accounts
    const brandA = await upsertBrandAccount(client, {
      email: 'team@nordic-grooming.test',
      contactName: 'Anna Brand',
      companyName: 'Nordic Grooming GmbH',
    });
    const brandB = await upsertBrandAccount(client, {
      email: 'other@competitor.test',
      contactName: 'Bob Other',
      companyName: 'Competitor AG',
    });

    // Magic-link token is single-use
    const rawToken = await createBrandLoginToken(client, brandA.id, '/brand/kampagnen/CMP-12345678');
    const firstConsume = await consumeBrandLoginToken(client, rawToken);
    assert.ok(firstConsume);
    assert.equal(firstConsume.brandId, brandA.id);
    assert.equal(firstConsume.redirectTo, '/brand/kampagnen/CMP-12345678');
    const secondConsume = await consumeBrandLoginToken(client, rawToken);
    assert.equal(secondConsume, null, 'Magic link token must be strictly single-use');

    // Brand A creates open campaign and invites Creator 1
    const campaign = await createBrandCampaign(client, brandA, {
      title: '=Q3 Grooming Launch',
      brandDisplayName: 'Nordic Grooming GmbH',
      description: '3 Produktvideos zu Rasieröl',
      platforms: ['tiktok', 'instagram'],
      deliverables: '2x TikTok + 1x Reel',
      compensationModel: 'hybrid',
      budgetPerVideoEur: 250,
      totalBudgetEur: 1000,
      usageRights: '12 Monate Paid Ads',
      deadline: 'In 14 Tagen',
      visibility: 'open',
      creatorPublicIds: ['UGC-1111111111'],
    });
    assert.match(campaign.publicId, /^CMP-[A-F0-9]{8}$/);
    assert.equal(campaign.invitedCount, 1);

    // Creator 1 sees personal invite; Creator 2 sees open campaign
    const c1Board = await listCreatorCampaigns(client, creator1.id);
    assert.equal(c1Board.myCampaigns.length, 1);
    assert.equal(c1Board.myCampaigns[0].status, 'invited');
    const c2Board = await listCreatorCampaigns(client, creator2.id);
    assert.equal(c2Board.myCampaigns.length, 0);
    assert.equal(c2Board.openCampaigns.length, 1);
    assert.equal(c2Board.openCampaigns[0].campaignPublicId, campaign.publicId);

    const brandACookie = `${BRAND_SESSION_COOKIE}=${signBrandSession(brandA.id)}`;
    const brandBCookie = `${BRAND_SESSION_COOKIE}=${signBrandSession(brandB.id)}`;
    const creator1Cookie = `${CREATOR_SESSION_COOKIE}=${signSession(creator1.id)}`;
    const creator2Cookie = `${CREATOR_SESSION_COOKIE}=${signSession(creator2.id)}`;

    // Creator 1 responds to invite, Creator 2 applies to open campaign
    const apply1Res = await creatorApply(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${campaign.publicId}/apply`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator1Cookie },
        body: JSON.stringify({ pitch: 'Ich mache authentische Grooming-Reviews!', proposedFeeEur: 240, availabilityNote: 'Ab sofort' }),
      }),
      { params: { id: campaign.publicId } },
    );
    assert.equal(apply1Res.status, 200);
    const apply1Json = await apply1Res.json();
    assert.equal(apply1Json.status, 'applied');

    const apply2Res = await creatorApply(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${campaign.publicId}/apply`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator2Cookie },
        body: JSON.stringify({ pitch: 'Kann Partner-Perspektive abdecken', proposedFeeEur: 260 }),
      }),
      { params: { id: campaign.publicId } },
    );
    assert.equal(apply2Res.status, 201);
    const apply2Json = await apply2Res.json();

    // Creator 1 starts Instagram bio-code verification
    const verifyStartRes = await creatorSocialVerify(
      new NextRequest('https://ugc-vz.de/api/creator/social-verify', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator1Cookie },
        body: JSON.stringify({ action: 'start', platform: 'instagram', handle: '@lukas.grooming' }),
      }),
    );
    assert.equal(verifyStartRes.status, 200);
    const verifyStartJson = await verifyStartRes.json();
    assert.match(verifyStartJson.code, /^UGCVZ-[A-F0-9]{6}$/);

    // IDOR check: Brand B must NOT read or modify Brand A's campaign
    const idorGet = await getBrandCampaign(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${campaign.publicId}`, {
        headers: { cookie: brandBCookie },
      }),
      { params: { id: campaign.publicId } },
    );
    assert.equal(idorGet.status, 404, 'Brand B must not read Brand A campaign');

    const idorPatchApp = await patchApplication(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${campaign.publicId}/applications/${apply1Json.applicationId}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: brandBCookie },
        body: JSON.stringify({ status: 'selected' }),
      }),
      { params: { id: campaign.publicId, appId: apply1Json.applicationId } },
    );
    assert.equal(idorPatchApp.status, 404, 'Brand B must not mutate Brand A application');

    // Creator 1 cannot submit content before being selected
    const prematureSub = await creatorSubmit(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${campaign.publicId}/submit`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator1Cookie },
        body: JSON.stringify({ contentUrl: 'https://www.tiktok.com/@lukas/video/111' }),
      }),
      { params: { id: campaign.publicId } },
    );
    assert.equal(prematureSub.status, 403);

    // Brand A selects Creator 1 & Creator 2
    for (const appId of [apply1Json.applicationId, apply2Json.applicationId]) {
      const selRes = await patchApplication(
        new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${campaign.publicId}/applications/${appId}`, {
          method: 'PATCH',
          headers: { origin: 'https://ugc-vz.de', cookie: brandACookie },
          body: JSON.stringify({ status: 'selected', brandNote: 'Passt perfekt zur Zielgruppe' }),
        }),
        { params: { id: campaign.publicId, appId } },
      );
      assert.equal(selRes.status, 200);
    }

    // Creator 1 cannot submit without authenticity confirmation (EU AI Act Art. 50 disclosure)
    const unconfirmedSub = await creatorSubmit(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${campaign.publicId}/submit`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator1Cookie },
        body: JSON.stringify({
          contentUrl: 'https://www.tiktok.com/@lukas/video/111',
          title: 'Unconfirmed',
        }),
      }),
      { params: { id: campaign.publicId } },
    );
    assert.equal(unconfirmedSub.status, 400, 'Submission without authenticityConfirmed must be rejected');

    // Creator 1 declaring AI elements must provide a short note for the brand
    const missingAiNoteSub = await creatorSubmit(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${campaign.publicId}/submit`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator1Cookie },
        body: JSON.stringify({
          contentUrl: 'https://www.tiktok.com/@lukas/video/111',
          authenticityConfirmed: true,
          aiDisclosureStatus: 'ai_assisted',
        }),
      }),
      { params: { id: campaign.publicId } },
    );
    assert.equal(missingAiNoteSub.status, 400, 'ai_assisted submission without aiDisclosureNote must be rejected');

    // Creator 1 submits 1 TikTok (human_only) + 1 Instagram Reel (ai_assisted with disclosure note)
    const sub1Res = await creatorSubmit(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${campaign.publicId}/submit`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator1Cookie },
        body: JSON.stringify({
          contentUrl: 'https://www.tiktok.com/@lukas/video/111',
          title: '=Hook 1 Rasur',
          views: 10000,
          likes: 500,
          authenticityConfirmed: true,
        }),
      }),
      { params: { id: campaign.publicId } },
    );
    assert.equal(sub1Res.status, 201);
    const sub1 = (await sub1Res.json()).submission;
    assert.equal(sub1.ai_disclosure_status, 'human_only');

    const sub2Res = await creatorSubmit(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${campaign.publicId}/submit`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator1Cookie },
        body: JSON.stringify({
          contentUrl: 'https://www.instagram.com/reel/XYZ999/',
          title: 'Reel Routine',
          views: 5000,
          likes: 300,
          authenticityConfirmed: true,
          aiDisclosureStatus: 'ai_assisted',
          aiDisclosureNote: 'KI-Voiceover im Intro genutzt',
        }),
      }),
      { params: { id: campaign.publicId } },
    );
    assert.equal(sub2Res.status, 201);
    const sub2 = (await sub2Res.json()).submission;
    assert.equal(sub2.ai_disclosure_status, 'ai_assisted');
    assert.equal(sub2.ai_disclosure_note, 'KI-Voiceover im Intro genutzt');

    // IDOR check on submission PATCH
    const idorPatchSub = await patchSubmission(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${campaign.publicId}/submissions/${sub1.id}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: brandBCookie },
        body: JSON.stringify({ status: 'approved', views: 999999 }),
      }),
      { params: { id: campaign.publicId, subId: sub1.id } },
    );
    assert.equal(idorPatchSub.status, 404);

    // Brand A approves and records final metrics on sub1 & sub2
    const upd1 = await patchSubmission(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${campaign.publicId}/submissions/${sub1.id}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: brandACookie },
        body: JSON.stringify({ status: 'approved', views: 40000, likes: 1600, comments: 200, shares: 200, spendEur: 240 }),
      }),
      { params: { id: campaign.publicId, subId: sub1.id } },
    );
    assert.equal(upd1.status, 200);

    const upd2 = await patchSubmission(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${campaign.publicId}/submissions/${sub2.id}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: brandACookie },
        body: JSON.stringify({ status: 'approved', views: 10000, likes: 400, comments: 50, shares: 50, spendEur: 160 }),
      }),
      { params: { id: campaign.publicId, subId: sub2.id } },
    );
    assert.equal(upd2.status, 200);

    // Verify metric snapshots recorded
    const { rows: snapRows } = await db.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM brand_campaign_metric_snapshots',
    );
    assert.equal(Number(snapRows[0].count), 4, '2 initial + 2 updated metric snapshots expected');

    // Verify detail, sanitized price, contact opt-in gating & report calculations
    const detail = await getBrandCampaignDetail(client, brandA.id, campaign.publicId);
    assert.ok(detail);
    const detailSub1 = detail.submissions.find((s) => s.id === sub1.id);
    const detailSub2 = detail.submissions.find((s) => s.id === sub2.id);
    assert.equal(detailSub1?.aiDisclosureStatus, 'human_only');
    assert.equal(detailSub2?.aiDisclosureStatus, 'ai_assisted');
    assert.equal(detailSub2?.aiDisclosureNote, 'KI-Voiceover im Intro genutzt');
    const appLukas = detail.applications.find((a) => a.creatorPublicId === 'UGC-1111111111');
    const appSarah = detail.applications.find((a) => a.creatorPublicId === 'UGC-2222222222');
    assert.equal(appLukas?.creatorPrice, 'Videos gehen ab 220€ los.');
    assert.equal(appLukas?.contactEmail, 'lukas@creator.test');
    assert.equal(appSarah?.creatorPrice, '250 €');
    assert.equal(appSarah?.contactEmail, null, 'Creator without notification opt-in must not expose email');

    const report = computeCampaignReport(detail.submissions, detail.campaign.totalBudgetEur);
    assert.equal(report.totalSubmissions, 2);
    assert.equal(report.approvedSubmissions, 2);
    assert.equal(report.totalViews, 50000);
    assert.equal(report.totalEngagements, 2500); // 1600+200+200 + 400+50+50
    assert.equal(report.engagementRatePct, 5); // 2500 / 50000 = 5%
    assert.equal(report.totalSpendEur, 400);
    assert.equal(report.effectiveCpmEur, 8); // 400 / 50 = 8 € TKP
    assert.equal(report.budgetUtilizationPct, 40); // 400 / 1000 = 40%
    assert.equal(report.byPlatform.length, 2);
    assert.equal(report.byCreator.length, 1);

    // Verify CSV report export & formula-injection neutralization
    const csvRes = await getReportCsv(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${campaign.publicId}/report.csv`, {
        headers: { cookie: brandACookie },
      }),
      { params: { id: campaign.publicId } },
    );
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes(`"'=Hook 1 Rasur"`), 'Formula-like CSV cells must be neutralized');
    assert.equal(csvText, buildCampaignReportCsv(detail));

    // 3. Test TKP + Budget-Cap (2 EUR / 1.000 Views, 500 EUR Cap) + Platform & Product-Choice Flow
    const tkpCamp = await createBrandCampaign(client, brandA, {
      title: 'Performance TKP Test (500 EUR Cap)',
      brandDisplayName: 'Nordic Grooming GmbH',
      platforms: ['tiktok', 'instagram', 'tiktok_shop'],
      compensationModel: 'tkp',
      tkpEurCents: 200,
      totalBudgetEur: 500,
      requiresProductChoice: true,
      productChoicePrompt: 'Welche Variante möchtest du testen?',
      discountCode: '20 % Shop-Rabatt',
      visibility: 'open',
    });

    // Empty targetPlatforms rejected
    const badPlatRes = await creatorApply(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${tkpCamp.publicId}/apply`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator2Cookie },
        body: JSON.stringify({ targetPlatforms: [], productChoice: 'Classic Schwarz' }),
      }),
      { params: { id: tkpCamp.publicId } },
    );
    assert.equal(badPlatRes.status, 400);

    // Missing required productChoice rejected
    const badProdRes = await creatorApply(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${tkpCamp.publicId}/apply`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator2Cookie },
        body: JSON.stringify({ targetPlatforms: ['tiktok', 'tiktok_shop'], productChoice: '' }),
      }),
      { params: { id: tkpCamp.publicId } },
    );
    assert.equal(badProdRes.status, 400);

    // Valid TKP application with targetPlatforms + productChoice
    const tkpApplyRes = await creatorApply(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${tkpCamp.publicId}/apply`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator2Cookie },
        body: JSON.stringify({
          pitch: 'Ich poste auf TikTok & TikTok Shop!',
          targetPlatforms: ['tiktok', 'tiktok_shop'],
          productChoice: 'Classic Schwarz (Gr. M)',
        }),
      }),
      { params: { id: tkpCamp.publicId } },
    );
    assert.equal(tkpApplyRes.status, 201);
    const tkpAppId = (await tkpApplyRes.json()).applicationId;

    // Select Creator 2 & submit two clips pushing over the 500 EUR cap
    await patchApplication(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${tkpCamp.publicId}/applications/${tkpAppId}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: brandACookie },
        body: JSON.stringify({ status: 'selected' }),
      }),
      { params: { id: tkpCamp.publicId, appId: tkpAppId } },
    );

    const tkpSub1 = (
      await (
        await creatorSubmit(
          new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${tkpCamp.publicId}/submit`, {
            method: 'POST',
            headers: { origin: 'https://ugc-vz.de', cookie: creator2Cookie },
            body: JSON.stringify({ contentUrl: 'https://www.tiktok.com/@sarah/video/1', views: 50000, authenticityConfirmed: true }),
          }),
          { params: { id: tkpCamp.publicId } },
        )
      ).json()
    ).submission;

    // Brand updates views to 150.000 with autoCalculateTkp -> 300 EUR
    const tkpUpd1 = await patchSubmission(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${tkpCamp.publicId}/submissions/${tkpSub1.id}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: brandACookie },
        body: JSON.stringify({ status: 'approved', views: 150000, autoCalculateTkp: true }),
      }),
      { params: { id: tkpCamp.publicId, subId: tkpSub1.id } },
    );
    assert.equal(tkpUpd1.status, 200);
    assert.equal((await tkpUpd1.json()).submission.spendEurCents, 30000);

    const midDetail = await getBrandCampaignDetail(client, brandA.id, tkpCamp.publicId);
    assert.ok(midDetail);
    assert.deepEqual(midDetail.applications[0].targetPlatforms, ['tiktok', 'tiktok_shop']);
    assert.equal(midDetail.applications[0].productChoice, 'Classic Schwarz (Gr. M)');
    assert.equal(midDetail.report.accruedTkpEur, 300);
    assert.equal(midDetail.report.cappedPayoutEur, 300);
    assert.equal(midDetail.report.remainingBudgetEur, 200);
    assert.equal(midDetail.report.viewsUntilCap, 100000);
    assert.equal(midDetail.report.maxCapViews, 250000);
    assert.equal(midDetail.report.capReached, false);

    // Clip 2 adds 125.000 views -> raw 550 EUR -> clamped at 500 EUR Cap!
    await creatorSubmit(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${tkpCamp.publicId}/submit`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator2Cookie },
        body: JSON.stringify({ contentUrl: 'https://www.instagram.com/reel/CAPTEST/', views: 125000, authenticityConfirmed: true }),
      }),
      { params: { id: tkpCamp.publicId } },
    );
    const cappedDetail = await getBrandCampaignDetail(client, brandA.id, tkpCamp.publicId);
    assert.ok(cappedDetail);
    assert.equal(cappedDetail.report.accruedTkpEur, 550);
    assert.equal(cappedDetail.report.cappedPayoutEur, 500);
    assert.equal(cappedDetail.report.remainingBudgetEur, 0);
    assert.equal(cappedDetail.report.viewsUntilCap, 0);
    assert.equal(cappedDetail.report.capReached, true);

    // Open-budget TKP report (without totalBudgetEur limit) stays uncapped
    const openBudgetReport = computeCampaignReport(cappedDetail.submissions, {
      totalBudgetEur: null,
      compensationModel: 'tkp',
      tkpEurCents: 200,
    });
    assert.equal(openBudgetReport.cappedPayoutEur, 550);
    assert.equal(openBudgetReport.remainingBudgetEur, null);
    assert.equal(openBudgetReport.capReached, false);

    // 4. Test Social OAuth PKCE & Signed State roundtrip
    const pkce = createPkcePair();
    assert.ok(pkce.codeVerifier.length >= 40 && pkce.codeChallenge.length >= 40);
    const signed = signOAuthState({ creatorId: creator1.id, provider: 'tiktok', nonce: 'nonce-123', codeVerifier: pkce.codeVerifier });
    const parsed = verifyOAuthState(signed, 'tiktok');
    assert.ok(parsed);
    assert.equal(parsed.creatorId, creator1.id);
    assert.equal(parsed.codeVerifier, pkce.codeVerifier);
    assert.equal(verifyOAuthState(signed, 'instagram'), null, 'Provider mismatch must reject OAuth state');

    // 5. Test 6-digit Brand OTP + Creator pending_verification auto-activation + GET-safe redirect
    const challenge = await createBrandLoginChallenge(client, brandA.id, brandA.email, `/brand/kampagnen/${tkpCamp.publicId}`);
    assert.match(challenge.otpCode, /^\d{6}$/);
    const wrongOtp = await consumeBrandLoginOtp(client, brandA.email, '000000');
    assert.equal(wrongOtp, null);
    const okOtpRes = await verifyBrandLogin(
      new NextRequest('https://ugc-vz.de/api/brand/login/verify', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de' },
        body: JSON.stringify({ email: brandA.email, code: challenge.otpCode }),
      }),
    );
    assert.equal(okOtpRes.status, 200);
    const okOtpJson = await okOtpRes.json();
    assert.equal(okOtpJson.redirectTo, `/brand/kampagnen/${tkpCamp.publicId}`);
    // Replay must fail
    assert.equal(await consumeBrandLoginOtp(client, brandA.email, challenge.otpCode), null);

    // Creator in pending_verification gets activated via POST OTP, while GET never consumes token
    await db.exec(`
      INSERT INTO creator_profiles (id, public_id, display_name, status)
      VALUES (gen_random_uuid(), 'UGC-3333333333', 'Pending Creator', 'pending_verification');
    `);
    const { rows: [pendingCreator] } = await db.query<{ id: string }>(
      "SELECT id FROM creator_profiles WHERE public_id = 'UGC-3333333333'",
    );
    await db.query(
      `INSERT INTO creator_private_contacts (creator_id, email) VALUES ($1, 'pending@creator.test')`,
      [pendingCreator.id],
    );
    const creatorRawToken = 'A'.repeat(44);
    const creatorOtp = '654321';
    const tokenHash = (await import('node:crypto')).createHash('sha256').update(creatorRawToken).digest('hex');
    await db.query(
      `INSERT INTO creator_verification_tokens (creator_id, token_hash, otp_code_hash, purpose, expires_at)
       VALUES ($1, $2, $3, 'edit_profile', now() + interval '15 minutes')`,
      [pendingCreator.id, tokenHash, hashCreatorOtp('pending@creator.test', creatorOtp)],
    );
    const getPrefetch = await getCreatorVerify(
      new NextRequest(`https://ugc-vz.de/api/creator/login/verify?token=${creatorRawToken}`),
    );
    assert.equal(getPrefetch.status, 303);
    assert.ok(getPrefetch.headers.get('location')?.includes('/konto/verify?token='));
    // Token still valid for POST OTP!
    const postOtp = await postCreatorVerify(
      new NextRequest('https://ugc-vz.de/api/creator/login/verify', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de' },
        body: JSON.stringify({ email: 'pending@creator.test', code: creatorOtp }),
      }),
    );
    assert.equal(postOtp.status, 200);
    const { rows: [activatedRow] } = await db.query<{ status: string }>(
      "SELECT status FROM creator_profiles WHERE id = $1",
      [pendingCreator.id],
    );
    assert.equal(activatedRow.status, 'active', 'Pending creator profile must auto-activate on OTP login');

    // 6. Test Briefing Checklist, reviewNote, billedBlocks & PII-free Public Share Report
    const checkCamp = await createBrandCampaign(client, brandA, {
      title: 'Checklist & Public Report Test',
      platforms: ['tiktok', 'files_only'],
      compensationModel: 'tkp',
      tkpEurCents: 200,
      briefingChecklist: ['Produkt sichtbar', 'Werbung markiert'],
      requiredMention: '@nordic',
      requiredHashtags: '#werbung',
      visibility: 'open',
      creatorPublicIds: ['UGC-1111111111'],
    });
    assert.ok(checkCamp.reportShareToken && checkCamp.reportShareToken.length >= 16);
    const checkDetail0 = await getBrandCampaignDetail(client, brandA.id, checkCamp.publicId);
    assert.ok(checkDetail0);
    assert.deepEqual(checkDetail0.campaign.briefingChecklist, ['Produkt sichtbar', 'Werbung markiert']);
    assert.equal(checkDetail0.campaign.requiredMention, '@nordic');
    assert.equal(checkDetail0.campaign.requiredHashtags, '#werbung');

    // Select Creator 1, submit clip with 12.800 views -> 12 full 1,000-view blocks, approve with reviewNote
    await patchApplication(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${checkCamp.publicId}/applications/${checkDetail0.applications[0].id}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: brandACookie },
        body: JSON.stringify({ status: 'selected' }),
      }),
      { params: { id: checkCamp.publicId, appId: checkDetail0.applications[0].id } },
    );
    const clipRes = await creatorSubmit(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${checkCamp.publicId}/submit`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator1Cookie },
        body: JSON.stringify({ contentUrl: 'https://www.tiktok.com/@lukas/video/777', views: 12800, authenticityConfirmed: true }),
      }),
      { params: { id: checkCamp.publicId } },
    );
    const clipId = (await clipRes.json()).submission.id;
    await patchSubmission(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${checkCamp.publicId}/submissions/${clipId}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: brandACookie },
        body: JSON.stringify({ status: 'approved', views: 12800, checklistPassed: true, reviewNote: 'Top Umsetzung', autoCalculateTkp: true }),
      }),
      { params: { id: checkCamp.publicId, subId: clipId } },
    );

    const publicReport = await getPublicCampaignReportByShareToken(client, checkCamp.reportShareToken);
    assert.ok(publicReport);
    assert.equal(publicReport.submissions.length, 1);
    assert.equal(publicReport.submissions[0].billedBlocks, 12);
    assert.equal(JSON.stringify(publicReport).includes('lukas@creator.test'), false, 'Public report must never expose private emails');
    assert.equal(JSON.stringify(publicReport).includes('team@nordic-grooming.test'), false, 'Public report must never expose brand email');

    // 7. Test In-Workspace Direct Creator Invite API (IDOR, validation, idempotency) & Voice Search Guards
    delete process.env.RESEND_API_KEY;

    // IDOR: Brand B cannot invite creators into Brand A's campaign
    const idorInvite = await inviteCampaignCreators(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${checkCamp.publicId}/invite`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandBCookie },
        body: JSON.stringify({ creatorIds: ['UGC-2222222222'] }),
      }),
      { params: { id: checkCamp.publicId } },
    );
    assert.equal(idorInvite.status, 404, 'Other brand must not be able to invite creators into foreign campaign');

    // Validation: empty list rejected
    const emptyInvite = await inviteCampaignCreators(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${checkCamp.publicId}/invite`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandACookie },
        body: JSON.stringify({ creatorIds: [] }),
      }),
      { params: { id: checkCamp.publicId } },
    );
    assert.equal(emptyInvite.status, 400);

    // Valid invite for Creator 2 + idempotent duplicate for Creator 1
    const firstInviteRes = await inviteCampaignCreators(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${checkCamp.publicId}/invite`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandACookie },
        body: JSON.stringify({ creatorIds: ['UGC-1111111111', 'UGC-2222222222'] }),
      }),
      { params: { id: checkCamp.publicId } },
    );
    assert.equal(firstInviteRes.status, 200);
    const firstInviteJson = await firstInviteRes.json();
    assert.equal(firstInviteJson.invitedCount, 1);
    assert.equal(firstInviteJson.alreadyInCampaignCount, 1);

    // Re-inviting both is completely idempotent
    const secondInviteRes = await inviteCampaignCreators(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${checkCamp.publicId}/invite`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandACookie },
        body: JSON.stringify({ creatorIds: ['UGC-1111111111', 'UGC-2222222222'] }),
      }),
      { params: { id: checkCamp.publicId } },
    );
    assert.equal(secondInviteRes.status, 200);
    const secondInviteJson = await secondInviteRes.json();
    assert.equal(secondInviteJson.invitedCount, 0);
    assert.equal(secondInviteJson.alreadyInCampaignCount, 2);

    // Voice search route rejects untrusted origin
    const untrustedVoice = await postSearchVoice(
      new NextRequest('https://ugc-vz.de/api/search/voice', {
        method: 'POST',
        headers: { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' },
      }),
    );
    assert.equal(untrustedVoice.status, 401);

    // 8. Test Step 3 Campaign Wizard Voice/Text Draft, Briefing Score & Auth Guards
    const parsedDraft = buildDeterministicCampaignDraft({
      text: 'Veganes Proteinpulver, 5 TikTok-Videos von Fitness-Creatorn, Budget 1500 Euro, 10 % Affiliate',
      brandName: 'PlantFuel',
    });
    assert.ok(parsedDraft.platforms.includes('tiktok'));
    assert.equal(parsedDraft.niche, 'Fitness & Supplements');
    assert.equal(parsedDraft.totalBudgetEur, 1500);
    assert.equal(parsedDraft.affiliateEnabled, true);
    assert.equal(parsedDraft.affiliateRatePercent, 10);
    assert.ok(parsedDraft.deliverables.includes('5x'));

    const lowScore = calculateBriefingQualityScore({
      title: '',
      niche: '',
      platforms: [],
      deliverables: '',
      totalBudgetEur: null,
      checklistCount: 0,
      description: '',
    });
    assert.equal(lowScore.score, 0);
    const fullScore = calculateBriefingQualityScore({
      title: 'Sommer Protein Launch',
      niche: 'Fitness',
      platforms: ['tiktok'],
      deliverables: '5x 30s Videos',
      totalBudgetEur: 1500,
      checklistCount: 3,
      description: 'Authentische Produktdemos unseres neuen veganen Proteinpulvers im Alltag mit klarem CTA.',
    });
    assert.equal(fullScore.score, 100);

    // Unauthenticated voice draft rejected
    const unauthDraft = await draftCampaignFromVoice(
      new NextRequest('https://ugc-vz.de/api/brand/campaigns/draft-from-voice', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', 'content-type': 'application/json' },
        body: JSON.stringify({ prompt: 'Test Kampagne' }),
      }),
    );
    assert.equal(unauthDraft.status, 401);

    // Authenticated text draft succeeds (deterministic fallback when AI keys absent in test env)
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.OPENAI_API_KEY;
    const authDraftRes = await draftCampaignFromVoice(
      new NextRequest('https://ugc-vz.de/api/brand/campaigns/draft-from-voice', {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: brandACookie, 'content-type': 'application/json' },
        body: JSON.stringify({ prompt: 'B2B LinkedIn Post Kampagne für SaaS Tool, Budget 2500 Euro' }),
      }),
    );
    assert.equal(authDraftRes.status, 200);
    const authDraftJson = await authDraftRes.json();
    assert.equal(authDraftJson.success, true);
    assert.ok(authDraftJson.draft.platforms.includes('linkedin'));
    assert.equal(authDraftJson.draft.totalBudgetEur, 2500);

    // 9. Test Step 4 B2B LinkedIn Campaign + LinkedIn Submission (Migration 029)
    const b2bCamp = await createBrandCampaign(client, brandA, {
      title: 'B2B LinkedIn SaaS Launch',
      brandDisplayName: 'Nordic SaaS GmbH',
      niche: 'B2B / SaaS',
      platforms: ['linkedin'],
      compensationModel: 'fixed',
      deliverables: '1x LinkedIn Fachpost + Tracking-Link',
      totalBudgetEur: 2400,
      visibility: 'open',
    });
    const b2bApply = await creatorApply(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${b2bCamp.publicId}/apply`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator1Cookie },
        body: JSON.stringify({ pitch: '15k B2B SaaS Entscheider auf LinkedIn', targetPlatforms: ['linkedin'] }),
      }),
      { params: { id: b2bCamp.publicId } },
    );
    assert.equal(b2bApply.status, 201);
    const b2bAppId = (await b2bApply.json()).applicationId;
    await patchApplication(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${b2bCamp.publicId}/applications/${b2bAppId}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: brandACookie },
        body: JSON.stringify({ status: 'selected' }),
      }),
      { params: { id: b2bCamp.publicId, appId: b2bAppId } },
    );
    const b2bSubRes = await creatorSubmit(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${b2bCamp.publicId}/submit`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator1Cookie },
        body: JSON.stringify({
          contentUrl: 'https://www.linkedin.com/posts/lukastest_saas-growth-activity-7200000000',
          title: 'Warum B2B-Teams auf LinkedIn Creator setzen',
          views: 24000,
          likes: 320,
          comments: 48,
          authenticityConfirmed: true,
        }),
      }),
      { params: { id: b2bCamp.publicId } },
    );
    assert.equal(b2bSubRes.status, 201);
    const b2bSub = (await b2bSubRes.json()).submission;
    assert.equal(b2bSub.platform, 'linkedin', 'LinkedIn post submission must be detected & stored as platform=linkedin');

    // 10. Migration 031: Per-Creator-Cap (500 EUR) & Zählende-Stichtag (Cutoff) im API-Flow
    const capCamp = await createBrandCampaign(client, brandA, {
      title: 'Nebelkind Cap Test',
      brandDisplayName: 'Nebelkind',
      platforms: ['tiktok', 'instagram'],
      compensationModel: 'tkp',
      tkpEurCents: 200,
      totalBudgetEur: 1500,
      maxPayoutPerCreatorEur: 500,
      countingEndsAt: '20.01.2027',
      visibility: 'open',
      creatorPublicIds: ['UGC-1111111111'],
    });
    const capDetail = await getBrandCampaignDetail(client, brandA.id, capCamp.publicId);
    assert.ok(capDetail);
    assert.equal(capDetail.campaign.maxPayoutPerCreatorCents, 50_000);
    assert.equal(capDetail.campaign.countingEndsAt, '2027-01-20T22:59:59.000Z');

    const capApplyRes = await creatorApply(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${capCamp.publicId}/apply`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator1Cookie },
        body: JSON.stringify({ pitch: 'Nebelkind Cap Content!' }),
      }),
      { params: { id: capCamp.publicId } },
    );
    const capAppId = (await capApplyRes.json()).applicationId;
    await patchApplication(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${capCamp.publicId}/applications/${capAppId}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: brandACookie },
        body: JSON.stringify({ status: 'selected' }),
      }),
      { params: { id: capCamp.publicId, appId: capAppId } },
    );

    const capSubRes = await creatorSubmit(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${capCamp.publicId}/submit`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator1Cookie },
        body: JSON.stringify({
          contentUrl: 'https://www.tiktok.com/@lukas/video/7777777777',
          title: 'Cap Clip 1',
          views: 300_000, // 600 EUR roh -> muss bei 500 EUR gedeckelt werden
          authenticityConfirmed: true,
        }),
      }),
      { params: { id: capCamp.publicId } },
    );
    assert.equal(capSubRes.status, 201);
    const capSubId = (await capSubRes.json()).submission.id;

    // PATCH with 400k views + autoCalculateTkp -> still capped at 50,000 cents (500 EUR)
    const capPatchRes = await patchSubmission(
      new NextRequest(`https://ugc-vz.de/api/brand/campaigns/${capCamp.publicId}/submissions/${capSubId}`, {
        method: 'PATCH',
        headers: { origin: 'https://ugc-vz.de', cookie: brandACookie },
        body: JSON.stringify({ views: 400_000, autoCalculateTkp: true, status: 'approved' }),
      }),
      { params: { id: capCamp.publicId, subId: capSubId } },
    );
    assert.equal(capPatchRes.status, 200);
    const capPatchJson = await capPatchRes.json();
    assert.equal(capPatchJson.submission.spendEurCents, 50_000, 'PATCH autoCalculateTkp darf 500 EUR Creator-Cap nicht ueberschreiten');

    // Past cutoff campaign must reject new creator submissions
    await db.query(
      `UPDATE brand_campaigns SET counting_ends_at = '2025-01-01T00:00:00Z'::timestamptz WHERE public_id = $1`,
      [capCamp.publicId],
    );
    const lateSubRes = await creatorSubmit(
      new NextRequest(`https://ugc-vz.de/api/creator/campaigns/${capCamp.publicId}/submit`, {
        method: 'POST',
        headers: { origin: 'https://ugc-vz.de', cookie: creator1Cookie },
        body: JSON.stringify({
          contentUrl: 'https://www.tiktok.com/@lukas/video/8888888888',
          title: 'Zu spaet eingereicht',
          authenticityConfirmed: true,
        }),
      }),
      { params: { id: capCamp.publicId } },
    );
    assert.equal(lateSubRes.status, 400, 'Einreichung nach counting_ends_at muss mit 400 abgewiesen werden');

    console.log('OK: Brand-Workspace (Quick-Fixes, 6-Digit OTP, Creator Auto-Activation, TKP-Cap, Creator-Cap & Cutoff, Checklists, Shareable Public Report, Direct Invite API, Voice Draft Wizard, B2B LinkedIn Submissions, Voice Guards, OAuth, IDOR & CSV)');
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
