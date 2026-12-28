import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import {
  calculateAffiliateCommissionCents,
  calculateBrandTopupBreakdown,
  calculateCreatorPayoutPreview,
  calculatePayInSurchargeCents,
  closeCampaignReservation,
  createPendingTopup,
  ensureBrandWallet,
  ensureCreatorAffiliateCode,
  ensureCreatorBalance,
  finalizeCreatorPayoutPaid,
  getCreatorTaxProfile,
  inferSuggestedTaxCountry,
  isValidAtEuSmeId,
  isValidAtVatId,
  isValidBrandEuVatId,
  listCampaignAffiliateConversions,
  normalizeIsoDate,
  recordAndSettleAffiliateConversion,
  recordWebhookEventOnce,
  reserveCampaignBudget,
  reserveCreatorPayout,
  revertCreatorPayoutFailed,
  saveBrandBillingProfile,
  settleCountedSubmission,
  settleFixedVideoSubmission,
  settleTopupIdempotently,
  splitGrossBankTransferByBrandTax,
  upsertCreatorTaxProfile,
  validateCreatorTaxProfileForPayout,
} from '../app/lib/payments-ledger';
import {
  calculateCreditNoteTax,
  generateBrandTopupInvoicePdf,
  generateCreditNotePdfWithZugferd,
  issueCreditNoteForPayout,
} from '../app/lib/credit-note-generator';
import Stripe from 'stripe';
import {
  constructVerifiedStripeEvent,
  resolveConnectedPayoutTarget,
} from '../app/lib/stripe-connect';
import {
  detectHighRiskKeywords,
  getHighRiskFeeBps,
  isHighRiskCategory,
} from '../app/lib/high-risk-compliance';

function createPgliteSqlAdapter(db: PGlite) {
  const queryFn = async (text: string, params: unknown[] = []) => {
    const res = await db.query(text, params);
    return res.rows as Record<string, unknown>[];
  };
  const tagged = (strings: TemplateStringsArray, ...values: unknown[]) => {
    let text = '';
    strings.forEach((s, i) => {
      text += s + (i < values.length ? `$${i + 1}` : '');
    });
    return queryFn(text, values);
  };
  (tagged as unknown as { query: typeof queryFn }).query = queryFn;
  return tagged as unknown as Parameters<typeof ensureBrandWallet>[0];
}

async function applyMigrations(db: PGlite) {
  const migrationsDir = path.join(process.cwd(), 'db/migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  for (const file of files) {
    // 020 uses pgvector extension which is not bundled in vanilla PGlite
    if (file.startsWith('020_')) continue;
    const raw = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    const statements = raw
      .split('-- statement-breakpoint')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const stmt of statements) {
      if (/\bvector\b/i.test(stmt)) continue;
      try {
        await db.exec(stmt);
      } catch (err) {
        // Ignore optional pgvector or RLS role issues in PGlite while strictly failing on 024, 026, 027, 033, 034, 038 & 039
        if (
          file.startsWith('024_') ||
          file.startsWith('026_') ||
          file.startsWith('027_') ||
          file.startsWith('033_') ||
          file.startsWith('034_') ||
          file.startsWith('038_') ||
          file.startsWith('039_')
        ) {
          throw err;
        }
      }
    }
  }
}

async function run() {
  // 1. Pure Surcharge Policy Tests (Spec 8.9)
  assert.deepEqual(calculatePayInSurchargeCents(100_000, 'sepa_debit'), {
    surchargeCents: 0,
    surchargeLabel: '',
    totalChargedCents: 100_000,
  });
  assert.deepEqual(calculatePayInSurchargeCents(100_000, 'bank_transfer'), {
    surchargeCents: 0,
    surchargeLabel: '',
    totalChargedCents: 100_000,
  });
  assert.deepEqual(calculatePayInSurchargeCents(100_000, 'card'), {
    surchargeCents: 3_000,
    surchargeLabel: 'Kartengebühr',
    totalChargedCents: 103_000,
  });
  assert.equal(calculatePayInSurchargeCents(50_000, 'apple_pay').surchargeCents, 1_500);
  assert.equal(calculatePayInSurchargeCents(50_000, 'google_pay').surchargeCents, 1_500);

  // 2. Creator Payout Preview Tests (0 % Plattformgebühr, Netto + 19 % USt. bei DE Regelbesteuerung, 1 % Instant DE/AT)
  const stdPreview = calculateCreatorPayoutPreview(10_000, 'standard', 'DE', true);
  assert.equal(stdPreview.platformFeeCents, 0);
  assert.equal(stdPreview.vatCents, 0);
  assert.equal(stdPreview.grossAmountCents, 10_000);
  assert.equal(stdPreview.instantFeeCents, 0);
  assert.equal(stdPreview.netPayoutCents, 10_000);

  const deRegStdPreview = calculateCreatorPayoutPreview(10_000, 'standard', 'DE', false);
  assert.equal(deRegStdPreview.vatCents, 1_900);
  assert.equal(deRegStdPreview.grossAmountCents, 11_900);
  assert.equal(deRegStdPreview.netPayoutCents, 11_900);

  const deRegInstantPreview = calculateCreatorPayoutPreview(10_000, 'instant', 'DE', false);
  assert.equal(deRegInstantPreview.vatCents, 1_900);
  assert.equal(deRegInstantPreview.grossAmountCents, 11_900);
  assert.equal(deRegInstantPreview.instantFeeCents, 119);
  assert.equal(deRegInstantPreview.netPayoutCents, 11_781);

  const instantPreview = calculateCreatorPayoutPreview(10_000, 'instant', 'AT', false);
  assert.equal(instantPreview.platformFeeCents, 0);
  assert.equal(instantPreview.vatCents, 0);
  assert.equal(instantPreview.instantFeeCents, 100);
  assert.equal(instantPreview.netPayoutCents, 9_900);

  const chPreview = calculateCreatorPayoutPreview(10_000, 'standard', 'CH', false);
  assert.equal(chPreview.vatCents, 0);
  assert.equal(chPreview.netPayoutCents, 10_000);

  assert.throws(() => calculateCreatorPayoutPreview(10_000, 'instant', 'CH'), /Deutschland und Österreich/);

  // 2b. DACH Country Inference & AT UID / EU-KUG (-EX) Validators
  assert.equal(inferSuggestedTaxCountry('DE', 'Wien'), 'AT');
  assert.equal(inferSuggestedTaxCountry('DE', 'Graz, Österreich'), 'AT');
  assert.equal(inferSuggestedTaxCountry('DE', 'Zürich'), 'CH');
  assert.equal(inferSuggestedTaxCountry('AT', ''), 'AT');
  assert.equal(inferSuggestedTaxCountry('CH', ''), 'CH');
  assert.equal(inferSuggestedTaxCountry('DE', 'Berlin'), 'DE');
  assert.equal(isValidAtVatId('atu 12345678'), true);
  assert.equal(isValidAtVatId('ATU12345678-EX'), false);
  assert.equal(isValidAtVatId('ATU1234'), false);
  assert.equal(isValidAtEuSmeId('ATU12345678-EX'), true);
  assert.equal(isValidAtEuSmeId('at 1234567-ex'), true);
  assert.equal(isValidAtEuSmeId('ATU12345678'), false);

  // 2c. Brand Self-Service VAT Weiche (DE 19%, EU B2B Reverse Charge mit USt-IdNr., EU Fallback 19%, Drittland 0%)
  assert.equal(isValidBrandEuVatId('ATU12345678', 'AT'), true);
  assert.equal(isValidBrandEuVatId('ATU12345678-EX', 'AT'), false);
  assert.equal(isValidBrandEuVatId('DE814954842', 'AT'), false);
  assert.equal(isValidBrandEuVatId('NL123456789B01', 'NL'), true);
  assert.equal(isValidBrandEuVatId('NL123456789B01', 'AT'), false);

  const brandDeSepa = calculateBrandTopupBreakdown(150_000, 'sepa_debit', { country: 'DE' });
  assert.equal(brandDeSepa.vatRateType, 'de_19');
  assert.equal(brandDeSepa.vatCents, 28_500);
  assert.equal(brandDeSepa.totalChargedCents, 178_500);

  const brandDeCard = calculateBrandTopupBreakdown(150_000, 'card', { country: 'DE' });
  assert.equal(brandDeCard.surchargeCents, 4_500);
  assert.equal(brandDeCard.taxBasisCents, 154_500);
  assert.equal(brandDeCard.vatCents, 29_355);
  assert.equal(brandDeCard.totalChargedCents, 183_855);

  const brandAtRc = calculateBrandTopupBreakdown(150_000, 'sepa_debit', {
    country: 'AT',
    vatId: 'atu 12345678',
  });
  assert.equal(brandAtRc.vatRateType, 'eu_reverse_charge');
  assert.equal(brandAtRc.vatCents, 0);
  assert.equal(brandAtRc.totalChargedCents, 150_000);

  const brandAtNoUid = calculateBrandTopupBreakdown(150_000, 'sepa_debit', { country: 'AT', vatId: '' });
  assert.equal(brandAtNoUid.vatRateType, 'de_19');
  assert.equal(brandAtNoUid.euVatIdMissingFallback, true);
  assert.equal(brandAtNoUid.vatCents, 28_500);
  assert.equal(brandAtNoUid.totalChargedCents, 178_500);

  const brandCh = calculateBrandTopupBreakdown(150_000, 'sepa_debit', { country: 'CH' });
  assert.equal(brandCh.vatRateType, 'non_eu_export');
  assert.equal(brandCh.vatCents, 0);
  assert.equal(brandCh.totalChargedCents, 150_000);

  // Virtual DE-IBAN Gross->Net Split (1.785 EUR brutto -> exakt 1.500 EUR netto + 285 EUR USt.)
  const splitDeBank = splitGrossBankTransferByBrandTax(178_500, { country: 'DE' });
  assert.equal(splitDeBank.amountCents, 150_000);
  assert.equal(splitDeBank.vatCents, 28_500);
  assert.equal(splitDeBank.totalChargedCents, 178_500);

  const splitChBank = splitGrossBankTransferByBrandTax(150_000, { country: 'CH' });
  assert.equal(splitChBank.amountCents, 150_000);
  assert.equal(splitChBank.vatCents, 0);

  // 3. PGlite Integration & Concurrency Tests
  const db = new PGlite();
  await applyMigrations(db);
  const sql = createPgliteSqlAdapter(db);

  // Seed brand + 5 creators + 2 campaigns + applications + 5 submissions
  const [brand] = await sql.query(
    `INSERT INTO brand_accounts (email, contact_name, company_name)
     VALUES ('finance@marke.de', 'Max', 'Marke GmbH') RETURNING id`,
  );
  const brandId = String(brand.id);

  const [camp1] = await sql.query(
    `INSERT INTO brand_campaigns (public_id, brand_id, title, brand_display_name, compensation_model, total_budget_eur, tkp_eur_cents, platforms)
     VALUES ('CMP-1111AAAA', $1, 'Concurrency Camp', 'Marke GmbH', 'tkp', 1000, 200, ARRAY['tiktok']) RETURNING id`,
    [brandId],
  );
  const camp1Id = String(camp1.id);

  const [camp2] = await sql.query(
    `INSERT INTO brand_campaigns (public_id, brand_id, title, brand_display_name, compensation_model, total_budget_eur, tkp_eur_cents, platforms)
     VALUES ('CMP-2222BBBB', $1, 'Partial Camp', 'Marke GmbH', 'tkp', 500, 200, ARRAY['instagram']) RETURNING id`,
    [brandId],
  );
  const camp2Id = String(camp2.id);

  const creatorIds: string[] = [];
  const submissionIds: string[] = [];
  for (let i = 1; i <= 5; i++) {
    const [c] = await sql.query(
      `INSERT INTO creator_profiles (id, public_id, status, display_name)
       VALUES ($1, $2, 'active', $3) RETURNING id`,
      [crypto.randomUUID(), `UGC-PAYTEST00${i}`, `Creator ${i}`],
    );
    const creatorId = String(c.id);
    creatorIds.push(creatorId);

    const [app] = await sql.query(
      `INSERT INTO brand_campaign_applications (campaign_id, creator_id, status)
       VALUES ($1, $2, 'selected') RETURNING id`,
      [camp1Id, creatorId],
    );
    const [sub] = await sql.query(
      `INSERT INTO brand_campaign_submissions (campaign_id, application_id, creator_id, platform, content_url, status)
       VALUES ($1, $2, $3, 'tiktok', $4, 'approved') RETURNING id`,
      [camp1Id, app.id, creatorId, `https://tiktok.com/@c${i}/video/${i}`],
    );
    submissionIds.push(String(sub.id));
  }

  // 3a. Top-up + Idempotent Webhook (100 % Schutz vor Doppelbuchung)
  assert.equal(await recordWebhookEventOnce(sql, 'evt_test_1', 'checkout.session.completed'), true);
  assert.equal(await recordWebhookEventOnce(sql, 'evt_test_1', 'checkout.session.completed'), false);

  const pending = await createPendingTopup(sql, {
    brandId,
    amountCents: 150_000, // 1.500 EUR netto
    method: 'card',
    providerRef: 'cs_test_1',
  });
  assert.equal(pending.surchargeCents, 4_500); // 3 % Kartengebühr (netto)
  assert.equal(pending.vatRateType, 'de_19');
  assert.equal(pending.vatCents, 29_355); // 19 % USt. auf 1.545,00 EUR
  assert.equal(pending.totalChargedCents, 183_855);

  const firstSettle = await settleTopupIdempotently(sql, { providerRef: 'cs_test_1' });
  const duplicateSettle = await settleTopupIdempotently(sql, { providerRef: 'cs_test_1' });
  assert.equal(firstSettle.settledNow, true);
  assert.equal(firstSettle.creditedCents, 150_000, 'Wallet must receive exact net budget');
  assert.equal(firstSettle.vatCents, 29_355);
  assert.equal(duplicateSettle.settledNow, false);

  let wallet = await ensureBrandWallet(sql, brandId);
  assert.equal(wallet.availableCents, 150_000, 'Duplicate webhook must not credit twice');

  // 3b. Reservation Guard: available < budget_cap AND budget_cap < 149 EUR must fail
  await assert.rejects(
    () =>
      reserveCampaignBudget(sql, {
        brandId,
        campaignId: camp1Id,
        budgetCapCents: 10_000,
        platformFeeBps: 1500,
      }),
    /Mindestbudget/,
  );

  await assert.rejects(
    () =>
      reserveCampaignBudget(sql, {
        brandId,
        campaignId: camp1Id,
        budgetCapCents: 200_000,
        platformFeeBps: 1500,
      }),
    /Nicht genügend verfügbares Guthaben/,
  );

  // Valid reservation: 1.000 EUR (850 EUR creator pool + 149 EUR non-refundable flat fee + 1 EUR variable >993 EUR reserve)
  const res1 = await reserveCampaignBudget(sql, {
    brandId,
    campaignId: camp1Id,
    budgetCapCents: 100_000,
    platformFeeBps: 1500,
  });
  assert.equal(res1.creatorPoolCapCents, 85_000);
  assert.equal(res1.flatFeeCents, 14_900);
  assert.equal(res1.releasedFeeCents, 14_900);
  assert.equal(res1.reservedCents, 85_100);

  wallet = await ensureBrandWallet(sql, brandId);
  assert.equal(wallet.availableCents, 50_000);
  assert.equal(wallet.reservedCents, 85_100);

  // 3c. CONCURRENCY TEST: 5 simultaneous settlements each claiming 30.000 Cent (= 150.000 > 85.000 cap!)
  const concurrentResults = await Promise.all(
    submissionIds.map((subId, idx) =>
      settleCountedSubmission(sql, {
        campaignId: camp1Id,
        submissionId: subId,
        creatorId: creatorIds[idx],
        viewsAtCutoff: 150_499, // floor = 150 * 200 cents = 30.000 cents each
        ratePer1000Cents: 200,
      }),
    ),
  );

  const totalGrantedCreator = concurrentResults.reduce((s, r) => s + r.grantedCreatorCents, 0);
  const totalGrantedFee = concurrentResults.reduce((s, r) => s + r.grantedFeeCents, 0);

  assert.equal(totalGrantedCreator, 85_000, 'Concurrent settlements must cap creator payouts at exact creator_pool_cap');
  assert.equal(totalGrantedFee, 100, 'Incremental fee above 149 EUR flat fee for 1.000 EUR campaign must be exact 1 EUR');
  assert.equal(
    totalGrantedCreator + 14_900 + totalGrantedFee,
    100_000,
    'Sum of creator + flat fee + incremental fee must NEVER exceed budget_cap (100.000)',
  );

  const [camp1Row] = await sql.query(
    `SELECT released_creator_cents, released_fee_cents, reserved_cents FROM campaign_reservations WHERE campaign_id = $1`,
    [camp1Id],
  );
  assert.equal(Number(camp1Row.released_creator_cents), 85_000);
  assert.equal(Number(camp1Row.released_fee_cents), 15_000);
  assert.equal(Number(camp1Row.reserved_cents), 0);

  // 3d. Partial Campaign Close: 149 EUR flat fee stays earned, 100 % of unused Creator-Budget flows back!
  await reserveCampaignBudget(sql, {
    brandId,
    campaignId: camp2Id,
    budgetCapCents: 50_000, // 500 EUR -> 149 EUR non-refundable flat fee + 351 EUR Creator-Pool
    platformFeeBps: 1500,
  });
  const [app2] = await sql.query(
    `INSERT INTO brand_campaign_applications (campaign_id, creator_id, status)
     VALUES ($1, $2, 'selected') RETURNING id`,
    [camp2Id, creatorIds[0]],
  );
  const [sub2] = await sql.query(
    `INSERT INTO brand_campaign_submissions (campaign_id, application_id, creator_id, platform, content_url, status)
     VALUES ($1, $2, $3, 'instagram', 'https://instagram.com/reel/abc', 'approved') RETURNING id`,
    [camp2Id, app2.id, creatorIds[0]],
  );
  const partialSettle = await settleCountedSubmission(sql, {
    campaignId: camp2Id,
    submissionId: String(sub2.id),
    creatorId: creatorIds[0],
    viewsAtCutoff: 45_000, // 45 * 200 = 9.000 cents creator; fee already covered by 149 EUR flat fee -> 0 incremental fee
    ratePer1000Cents: 200,
  });
  assert.equal(partialSettle.grantedCreatorCents, 9_000);
  assert.equal(partialSettle.grantedFeeCents, 0);

  const closeRes = await closeCampaignReservation(sql, camp2Id);
  assert.equal(closeRes.closedNow, true);
  assert.equal(closeRes.returnedCents, 26_100, '351 EUR pool - 90 EUR creator = 261 EUR returned; 149 EUR flat stays');

  wallet = await ensureBrandWallet(sql, brandId);
  assert.equal(wallet.availableCents, 26_100, 'Unused Creator-Budget must flow 100% back to available_cents');
  assert.equal(wallet.reservedCents, 0);

  // 4. Creator Payout Guardrails + DAC7 + Credit Note Issuance
  const payoutCreatorId = creatorIds[0];
  const balBefore = await ensureCreatorBalance(sql, payoutCreatorId);
  assert.ok(balBefore.availableCents >= 9_000, 'Creator should have earned balance from settled campaigns');

  // Guard 1: Blocked without Stripe KYC
  await assert.rejects(
    () => reserveCreatorPayout(sql, { creatorId: payoutCreatorId, amountCents: 5_000 }),
    /Verifizierung \(KYC\)/,
  );

  // Simulate Stripe account.updated -> verified
  await sql.query(
    `UPDATE creator_balances
     SET stripe_connect_account_id = 'acct_test_123', stripe_onboarding_status = 'verified'
     WHERE creator_id = $1`,
    [payoutCreatorId],
  );

  // Guard 2: Blocked without DAC7 tax profile & Self-Billing agreement
  await assert.rejects(
    () => reserveCreatorPayout(sql, { creatorId: payoutCreatorId, amountCents: 5_000 }),
    /Steuerprofil unvollständig/,
  );

  // Save complete DAC7 & UStG tax profile
  const taxProfile = await upsertCreatorTaxProfile(sql, {
    creatorId: payoutCreatorId,
    legalName: 'Anna Muster',
    country: 'DE',
    smallBusiness: true,
    taxNumber: '12/345/67890',
    vatId: '',
    taxId: '12345678901',
    dateOfBirth: '1997-04-12',
    street: 'Musterstr. 10',
    postalCode: '10115',
    city: 'Berlin',
    agreeSelfBilling: true,
  });

  // Regression: PG `date` must round-trip as exact YYYY-MM-DD (never JS Date.toString().slice(0,10) like "Sat Apr 12")
  assert.equal(taxProfile.dateOfBirth, '1997-04-12', 'dateOfBirth must round-trip as YYYY-MM-DD');
  const reloadedTaxProfile = await getCreatorTaxProfile(sql, payoutCreatorId);
  assert.equal(reloadedTaxProfile?.dateOfBirth, '1997-04-12', 'reloaded dateOfBirth must remain YYYY-MM-DD');
  assert.equal(normalizeIsoDate('02.12.1992'), '1992-12-02');
  assert.equal(normalizeIsoDate(new Date(1992, 11, 2)), '1992-12-02');
  assert.equal(normalizeIsoDate('1992-02-31'), null);
  assert.equal(normalizeIsoDate('Wed Dec 02'), null);
  assert.equal(
    validateCreatorTaxProfileForPayout({ ...taxProfile, dateOfBirth: 'Wed Dec 02' }).valid,
    false,
    'corrupted non-ISO dateOfBirth must fail payout tax validation',
  );

  // Guard 3: Blocked below minimum payout (25 EUR)
  await assert.rejects(
    () => reserveCreatorPayout(sql, { creatorId: payoutCreatorId, amountCents: 1_000 }),
    /Mindestauszahlungsbetrag/,
  );

  // Valid payout reservation + failed revert test + successful paid finalization
  const failedAttempt = await reserveCreatorPayout(sql, {
    creatorId: payoutCreatorId,
    amountCents: 5_000,
    payoutSpeed: 'standard',
  });
  assert.equal(failedAttempt.preview.platformFeeCents, 0);
  assert.equal(await revertCreatorPayoutFailed(sql, failedAttempt.payoutId), true);
  assert.equal((await ensureCreatorBalance(sql, payoutCreatorId)).availableCents, balBefore.availableCents);

  const reservedPayout = await reserveCreatorPayout(sql, {
    creatorId: payoutCreatorId,
    amountCents: 5_000,
    payoutSpeed: 'standard',
  });
  const paid = await finalizeCreatorPayoutPaid(sql, {
    payoutId: reservedPayout.payoutId,
    providerTransferRef: 'tr_test_1',
    providerPayoutRef: 'po_test_1',
  });
  assert.equal(paid.transitionedNow, true);

  const issued = await issueCreditNoteForPayout(sql, {
    payoutId: reservedPayout.payoutId,
    creatorId: payoutCreatorId,
    amountCents: 5_000,
    taxProfile,
    period: '2026-11',
  });
  assert.match(issued.number, /^GS-\d{4}-000001$/);
  assert.equal(Buffer.from(issued.pdfBytes).subarray(0, 5).toString('ascii'), '%PDF-');
  assert.ok(issued.xml.includes('<ram:TypeCode>389</ram:TypeCode>'), 'ZUGFeRD XML must use TypeCode 389 (Self-billed Gutschrift)');
  assert.ok(issued.xml.includes('DE814954842'), 'ZUGFeRD XML must contain buyer VAT ID');

  // 5. All 5 DACH VAT Tax Cases for Gutschriften (inkl. AT Reverse Charge, AT EU-KUG -EX & CH § 13b)
  const deSmall = calculateCreditNoteTax(10_000, { country: 'DE', smallBusiness: true });
  assert.equal(deSmall.vatRateType, '0');
  assert.equal(deSmall.vatCents, 0);
  assert.equal(deSmall.grossCents, 10_000);
  assert.equal(deSmall.taxCategoryCode, 'E');
  assert.ok(deSmall.legalNote.includes('§ 19 UStG'));

  const deRegular = calculateCreditNoteTax(10_000, { country: 'DE', smallBusiness: false });
  assert.equal(deRegular.vatRateType, '19');
  assert.equal(deRegular.vatCents, 1_900);
  assert.equal(deRegular.grossCents, 11_900);
  assert.equal(deRegular.taxCategoryCode, 'S');

  const atReverse = calculateCreditNoteTax(10_000, { country: 'AT', smallBusiness: true, euSmeExemption: false });
  assert.equal(atReverse.vatRateType, 'reverse_charge');
  assert.equal(atReverse.vatCents, 0);
  assert.equal(atReverse.grossCents, 10_000);
  assert.equal(atReverse.taxCategoryCode, 'AE');
  assert.ok(atReverse.legalNote.includes('Reverse Charge'));
  assert.ok(atReverse.legalNote.includes('Art. 196'));

  const atEuSme = calculateCreditNoteTax(10_000, { country: 'AT', smallBusiness: true, euSmeExemption: true });
  assert.equal(atEuSme.vatRateType, '0');
  assert.equal(atEuSme.vatCents, 0);
  assert.equal(atEuSme.grossCents, 10_000);
  assert.equal(atEuSme.euSmeExemption, true);
  assert.equal(atEuSme.taxCategoryCode, 'E');
  assert.ok(atEuSme.legalNote.includes('§ 19 Abs. 4 UStG'));

  const chReverse = calculateCreditNoteTax(10_000, { country: 'CH', smallBusiness: false });
  assert.equal(chReverse.vatRateType, 'reverse_charge');
  assert.equal(chReverse.vatCents, 0);
  assert.equal(chReverse.grossCents, 10_000);
  assert.equal(chReverse.taxCategoryCode, 'AE');
  assert.ok(chReverse.legalNote.includes('§ 13b Abs. 2 Nr. 1 UStG'));

  const regPdf = await generateCreditNotePdfWithZugferd({
    number: 'GS-2026-000002',
    issuedAtIso: '2026-11-26T12:00:00Z',
    period: '2026-11',
    creator: {
      legalName: 'Max Regelbesteuert',
      street: 'Hauptstr. 1',
      postalCode: '80331',
      city: 'München',
      country: 'DE',
      smallBusiness: false,
      taxNumber: '143/123/45678',
      vatId: 'DE299999999',
    },
    netCents: 10_000,
  });
  assert.equal(regPdf.tax.grossCents, 11_900);
  assert.equal(Buffer.from(regPdf.pdfBytes).subarray(0, 5).toString('ascii'), '%PDF-');

  const atEuSmePdf = await generateCreditNotePdfWithZugferd({
    number: 'GS-2026-000003',
    issuedAtIso: '2026-12-20T12:00:00Z',
    period: '2026-12',
    creator: {
      legalName: 'Martina Bozsar',
      street: 'Mariahilfer Str. 10',
      postalCode: '1060',
      city: 'Wien',
      country: 'AT',
      smallBusiness: true,
      euSmeExemption: true,
      euSmeId: 'ATU12345678-EX',
      taxNumber: '12-345/6789',
      vatId: '',
    },
    netCents: 10_000,
  });
  assert.equal(atEuSmePdf.tax.vatRateType, '0');
  assert.equal(atEuSmePdf.tax.taxCategoryCode, 'E');
  assert.ok(atEuSmePdf.xml.includes('ATU12345678-EX'), 'ZUGFeRD XML must embed AT -EX ID');
  assert.ok(atEuSmePdf.xml.includes('schemeID="FC"'), 'EU-KUG -EX ID must use FC schemeID instead of VA');
  assert.equal(Buffer.from(atEuSmePdf.pdfBytes).subarray(0, 5).toString('ascii'), '%PDF-');

  const chPdf = await generateCreditNotePdfWithZugferd({
    number: 'GS-2026-000004',
    issuedAtIso: '2026-12-20T12:00:00Z',
    period: '2026-12',
    creator: {
      legalName: 'Lukas Schweizer',
      street: 'Bahnhofstr. 5',
      postalCode: '8001',
      city: 'Zürich',
      country: 'CH',
      smallBusiness: true,
      taxNumber: '',
      vatId: 'CHE-123.456.789',
    },
    netCents: 10_000,
  });
  assert.equal(chPdf.tax.vatRateType, 'reverse_charge');
  assert.equal(chPdf.tax.taxCategoryCode, 'AE');
  assert.ok(chPdf.xml.includes('schemeID="FC"'), 'CH UID must use FC schemeID');
  assert.equal(Buffer.from(chPdf.pdfBytes).subarray(0, 5).toString('ascii'), '%PDF-');

  // 5b. DB Integration Tests (Mig 033): AT Reverse Charge, AT EU-KUG (-EX), CH Drittland & DE 19% Netto+USt Match
  const atCreatorId = creatorIds[2];
  const chCreatorId = creatorIds[3];
  const deRegCreatorId = creatorIds[4];

  for (const [cid, acct] of [
    [atCreatorId, 'acct_at_test'],
    [chCreatorId, 'acct_ch_test'],
    [deRegCreatorId, 'acct_dereg_test'],
  ] as const) {
    await ensureCreatorBalance(sql, cid);
    await sql.query(
      `UPDATE creator_balances
       SET stripe_connect_account_id = $1, stripe_onboarding_status = 'verified', available_cents = 20000
       WHERE creator_id = $2`,
      [acct, cid],
    );
  }

  // AT Kleinunternehmerin (Standard Reverse Charge): ohne ATU -> blockiert, mit ATU -> erlaubt
  const atDraft = await upsertCreatorTaxProfile(sql, {
    creatorId: atCreatorId,
    legalName: 'Martina Bozsar',
    country: 'AT',
    smallBusiness: true,
    euSmeExemption: false,
    euSmeId: '',
    taxNumber: '12-345/6789',
    vatId: '',
    taxId: '12-345/6789',
    dateOfBirth: '1994-05-15',
    street: 'Mariahilfer Str. 10',
    postalCode: '1060',
    city: 'Wien',
    agreeSelfBilling: true,
  });
  const atDraftVal = validateCreatorTaxProfileForPayout(atDraft);
  assert.equal(atDraftVal.valid, false);
  assert.ok(atDraftVal.missingFields.some((f) => f.includes('ATU')));

  const atRcSaved = await upsertCreatorTaxProfile(sql, {
    ...atDraft,
    vatId: 'atu 12345678',
    agreeSelfBilling: true,
  });
  assert.equal(atRcSaved.vatId, 'ATU12345678');
  assert.equal(validateCreatorTaxProfileForPayout(atRcSaved).valid, true);

  // AT EU-Kleinunternehmerregelung (-EX): ohne normale UID erlaubt, braucht gültige -EX-ID
  const atEuMissing = await upsertCreatorTaxProfile(sql, {
    ...atDraft,
    euSmeExemption: true,
    euSmeId: '',
    vatId: '',
    agreeSelfBilling: true,
  });
  assert.equal(validateCreatorTaxProfileForPayout(atEuMissing).valid, false);

  const atEuValid = await upsertCreatorTaxProfile(sql, {
    ...atDraft,
    euSmeExemption: true,
    euSmeId: 'atu 87654321-ex',
    vatId: '',
    agreeSelfBilling: true,
  });
  assert.equal(atEuValid.euSmeExemption, true);
  assert.equal(atEuValid.euSmeId, 'ATU87654321-EX');
  assert.equal(validateCreatorTaxProfileForPayout(atEuValid).valid, true);

  const atEuReserved = await reserveCreatorPayout(sql, {
    creatorId: atCreatorId,
    amountCents: 5_000,
    payoutSpeed: 'standard',
  });
  assert.equal(atEuReserved.preview.vatCents, 0);
  assert.equal(atEuReserved.preview.netPayoutCents, 5_000);
  await finalizeCreatorPayoutPaid(sql, {
    payoutId: atEuReserved.payoutId,
    providerTransferRef: 'tr_at_eu_1',
    providerPayoutRef: 'po_at_eu_1',
  });
  const atEuNote = await issueCreditNoteForPayout(sql, {
    payoutId: atEuReserved.payoutId,
    creatorId: atCreatorId,
    amountCents: 5_000,
    taxProfile: atEuValid,
    period: '2026-12',
  });
  assert.equal(atEuNote.tax.vatRateType, '0');
  assert.equal(atEuNote.tax.euSmeExemption, true);
  assert.ok(atEuNote.xml.includes('ATU87654321-EX'));
  // Idempotent re-fetch preserves EU-KUG tax regime
  const atEuNoteReplay = await issueCreditNoteForPayout(sql, {
    payoutId: atEuReserved.payoutId,
    creatorId: atCreatorId,
    amountCents: 5_000,
    taxProfile: atEuValid,
    period: '2026-12',
  });
  assert.equal(atEuNoteReplay.tax.euSmeExemption, true);
  assert.ok(atEuNoteReplay.tax.legalNote.includes('§ 19 Abs. 4 UStG'));

  // CH Drittland: ohne EU-DAC7 & ohne UID valide, Gutschrift nutzt § 13b Reverse Charge
  const chSaved = await upsertCreatorTaxProfile(sql, {
    creatorId: chCreatorId,
    legalName: 'Lukas Schweizer',
    country: 'CH',
    smallBusiness: true,
    euSmeExemption: false,
    euSmeId: '',
    taxNumber: '',
    vatId: '',
    taxId: '',
    dateOfBirth: null,
    street: 'Bahnhofstr. 5',
    postalCode: '8001',
    city: 'Zürich',
    agreeSelfBilling: true,
  });
  assert.equal(validateCreatorTaxProfileForPayout(chSaved).valid, true, 'CH creator must not require EU-DAC7 taxId/DOB or EU UID');
  const chReserved = await reserveCreatorPayout(sql, {
    creatorId: chCreatorId,
    amountCents: 5_000,
    payoutSpeed: 'standard',
  });
  assert.equal(chReserved.preview.vatCents, 0);
  await finalizeCreatorPayoutPaid(sql, {
    payoutId: chReserved.payoutId,
    providerTransferRef: 'tr_ch_1',
    providerPayoutRef: 'po_ch_1',
  });
  const chNote = await issueCreditNoteForPayout(sql, {
    payoutId: chReserved.payoutId,
    creatorId: chCreatorId,
    amountCents: 5_000,
    taxProfile: chSaved,
    period: '2026-12',
  });
  assert.equal(chNote.tax.vatRateType, 'reverse_charge');
  assert.equal(chNote.tax.taxCategoryCode, 'AE');
  assert.ok(chNote.tax.legalNote.includes('§ 13b Abs. 2 Nr. 1 UStG'));

  // DE 19 % Regelbesteuerung: Netto-Guthaben 100 EUR -> Stripe zahlt 119 EUR brutto, Gutschrift weist exakt 119 EUR brutto aus!
  const deRegSaved = await upsertCreatorTaxProfile(sql, {
    creatorId: deRegCreatorId,
    legalName: 'Max Regelbesteuert',
    country: 'DE',
    smallBusiness: false,
    euSmeExemption: false,
    euSmeId: '',
    taxNumber: '143/123/45678',
    vatId: 'DE299999999',
    taxId: '98765432109',
    dateOfBirth: '1990-01-10',
    street: 'Hauptstr. 1',
    postalCode: '80331',
    city: 'München',
    agreeSelfBilling: true,
  });
  const deRegBalBefore = (await ensureCreatorBalance(sql, deRegCreatorId)).availableCents;
  const deRegReserved = await reserveCreatorPayout(sql, {
    creatorId: deRegCreatorId,
    amountCents: 10_000,
    payoutSpeed: 'standard',
  });
  assert.equal(deRegReserved.preview.amountCents, 10_000);
  assert.equal(deRegReserved.preview.vatCents, 1_900);
  assert.equal(deRegReserved.preview.grossAmountCents, 11_900);
  assert.equal(deRegReserved.preview.netPayoutCents, 11_900, 'Stripe payout for DE 19% must equal gross (net + 19% VAT)');
  assert.equal(
    (await ensureCreatorBalance(sql, deRegCreatorId)).availableCents,
    deRegBalBefore - 10_000,
    'Creator balance must debit net amount only',
  );
  const [deRegPayoutRow] = await sql.query(
    `SELECT amount_cents, vat_cents, net_payout_cents FROM creator_payouts WHERE id = $1`,
    [deRegReserved.payoutId],
  );
  assert.equal(Number(deRegPayoutRow.amount_cents), 10_000);
  assert.equal(Number(deRegPayoutRow.vat_cents), 1_900);
  assert.equal(Number(deRegPayoutRow.net_payout_cents), 11_900);

  const deRegPaid = await finalizeCreatorPayoutPaid(sql, {
    payoutId: deRegReserved.payoutId,
    providerTransferRef: 'tr_dereg_1',
    providerPayoutRef: 'po_dereg_1',
  });
  const deRegNote = await issueCreditNoteForPayout(sql, {
    payoutId: deRegReserved.payoutId,
    creatorId: deRegCreatorId,
    amountCents: deRegPaid.amountCents,
    taxProfile: deRegSaved,
    period: '2026-12',
  });
  assert.equal(deRegNote.tax.netCents, 10_000);
  assert.equal(deRegNote.tax.vatCents, 1_900);
  assert.equal(deRegNote.tax.grossCents, 11_900);
  assert.equal(deRegNote.tax.grossCents, deRegReserved.preview.netPayoutCents, 'Gutschrift gross must exactly match Stripe payout');

  // 6. Brand Invoice PDFs (DE 19%, EU Reverse Charge, CH Drittland) + Virtual DE-IBAN Gross->Net Settlement (Mig 034)
  const brandInvoicePdf = await generateBrandTopupInvoicePdf({
    invoiceNumber: 'RE-2026-123456',
    issuedAtIso: '2026-11-26T12:00:00Z',
    brandCompany: 'Marke GmbH',
    brandEmail: 'finance@marke.de',
    brandAddress: 'Friedrichstr. 10, 10117 Berlin, DE',
    brandCountry: 'DE',
    amountCents: 100_000,
    surchargeCents: 3_000,
    surchargeLabel: 'Kartengebühr',
    vatRateType: 'de_19',
    vatCents: 19_570,
    totalChargedCents: 122_570,
    methodLabel: 'Kreditkarte',
    platformFeePercent: 15,
  });
  assert.equal(Buffer.from(brandInvoicePdf).subarray(0, 5).toString('ascii'), '%PDF-');

  const brandAtRcPdf = await generateBrandTopupInvoicePdf({
    invoiceNumber: 'RE-2026-123457',
    issuedAtIso: '2026-12-20T12:00:00Z',
    brandCompany: 'Alpen Marke GmbH',
    brandEmail: 'billing@alpenmarke.at',
    brandAddress: 'Kärntner Str. 1, 1010 Wien, AT',
    brandCountry: 'AT',
    brandVatId: 'ATU12345678',
    amountCents: 150_000,
    surchargeCents: 0,
    surchargeLabel: '',
    vatRateType: 'eu_reverse_charge',
    vatCents: 0,
    totalChargedCents: 150_000,
    methodLabel: 'SEPA-Lastschrift',
    platformFeePercent: 15,
  });
  assert.equal(Buffer.from(brandAtRcPdf).subarray(0, 5).toString('ascii'), '%PDF-');

  const brandChPdf = await generateBrandTopupInvoicePdf({
    invoiceNumber: 'RE-2026-123458',
    issuedAtIso: '2026-12-20T12:00:00Z',
    brandCompany: 'Helvetia Brand AG',
    brandEmail: 'ap@helvetia.ch',
    brandAddress: 'Bahnhofstr. 12, 8001 Zürich, CH',
    brandCountry: 'CH',
    brandVatId: 'CHE-123.456.789 MWST',
    amountCents: 150_000,
    surchargeCents: 0,
    surchargeLabel: '',
    vatRateType: 'non_eu_export',
    vatCents: 0,
    totalChargedCents: 150_000,
    methodLabel: 'Überweisung (virtuelle DE-IBAN)',
    platformFeePercent: 15,
  });
  assert.equal(Buffer.from(brandChPdf).subarray(0, 5).toString('ascii'), '%PDF-');

  // Virtual DE-IBAN Settlement DB integration: DE Brand wires 1.785 EUR brutto -> wallet gets 1.500 EUR netto + 285 EUR USt.
  const [deBankBrand] = await sql.query(
    `INSERT INTO brand_accounts (email, contact_name, company_name)
     VALUES ('bank@demarke.de', 'Lena', 'DE Bank Marke GmbH') RETURNING id`,
  );
  const deBankBrandId = String(deBankBrand.id);
  await saveBrandBillingProfile(sql, deBankBrandId, {
    company: 'DE Bank Marke GmbH',
    country: 'DE',
    vatId: 'DE111222333',
    street: 'Torstr. 5',
    postalCode: '10119',
    city: 'Berlin',
  });
  const deBankSettled = await settleTopupIdempotently(sql, {
    providerRef: 'ccbt_de_1',
    brandId: deBankBrandId,
    grossBankTransferCents: 178_500,
    method: 'bank_transfer',
  });
  assert.equal(deBankSettled.settledNow, true);
  assert.equal(deBankSettled.creditedCents, 150_000);
  assert.equal(deBankSettled.vatCents, 28_500);
  assert.equal((await ensureBrandWallet(sql, deBankBrandId)).availableCents, 150_000);

  // Virtual DE-IBAN Settlement DB integration: AT Brand with valid UID wires 1.500 EUR -> Reverse Charge, 1.500 EUR netto, 0 USt.
  const [atBankBrand] = await sql.query(
    `INSERT INTO brand_accounts (email, contact_name, company_name)
     VALUES ('bank@atmarke.at', 'Franz', 'AT Marke GmbH') RETURNING id`,
  );
  const atBankBrandId = String(atBankBrand.id);
  await saveBrandBillingProfile(sql, atBankBrandId, {
    company: 'AT Marke GmbH',
    country: 'AT',
    vatId: 'ATU99887766',
    street: 'Ringstr. 1',
    postalCode: '1010',
    city: 'Wien',
  });
  const atBankSettled = await settleTopupIdempotently(sql, {
    providerRef: 'ccbt_at_1',
    brandId: atBankBrandId,
    grossBankTransferCents: 150_000,
    method: 'bank_transfer',
  });
  assert.equal(atBankSettled.settledNow, true);
  assert.equal(atBankSettled.creditedCents, 150_000);
  assert.equal(atBankSettled.vatCents, 0);
  const [atTopupRow] = await sql.query(
    `SELECT amount_cents, vat_rate_type, vat_cents, total_charged_cents, billing_country, billing_vat_id
     FROM wallet_topups WHERE provider_ref = 'ccbt_at_1'`,
  );
  assert.equal(Number(atTopupRow.amount_cents), 150_000);
  assert.equal(atTopupRow.vat_rate_type, 'eu_reverse_charge');
  assert.equal(Number(atTopupRow.vat_cents), 0);
  assert.equal(Number(atTopupRow.total_charged_cents), 150_000);
  assert.equal(atTopupRow.billing_country, 'AT');
  assert.equal(atTopupRow.billing_vat_id, 'ATU99887766');

  // 7. Dual Stripe Webhook Secrets (Account + Connect webhook on same endpoint)
  process.env.STRIPE_SECRET_KEY = 'sk_test_dummy_for_webhook_verification_only';
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_account_secret_12345';
  process.env.STRIPE_CONNECT_WEBHOOK_SECRET = 'whsec_test_connect_secret_67890';
  const dummyStripe = new Stripe('sk_test_dummy_for_webhook_verification_only');
  const acctPayload = JSON.stringify({ id: 'evt_acct_1', type: 'checkout.session.async_payment_succeeded', data: { object: {} } });
  const connPayload = JSON.stringify({ id: 'evt_conn_1', type: 'account.updated', data: { object: {} } });
  const acctSig = dummyStripe.webhooks.generateTestHeaderString({
    payload: acctPayload,
    secret: process.env.STRIPE_WEBHOOK_SECRET,
  });
  const connSig = dummyStripe.webhooks.generateTestHeaderString({
    payload: connPayload,
    secret: process.env.STRIPE_CONNECT_WEBHOOK_SECRET,
  });
  const badSig = dummyStripe.webhooks.generateTestHeaderString({
    payload: connPayload,
    secret: 'whsec_wrong_secret',
  });
  assert.equal(constructVerifiedStripeEvent(acctPayload, acctSig).id, 'evt_acct_1');
  assert.equal(constructVerifiedStripeEvent(connPayload, connSig).id, 'evt_conn_1');
  assert.throws(() => constructVerifiedStripeEvent(connPayload, badSig));

  // 7b. CH Cross-Border Payout Currency Resolution (CHF auto-conversion vs EUR multi-currency)
  assert.deepEqual(
    resolveConnectedPayoutTarget(10_000, { currency: 'chf', net: 9_380 }),
    { amount: 9_380, currency: 'chf' },
  );
  assert.deepEqual(
    resolveConnectedPayoutTarget(10_000, { currency: 'EUR', net: 10_000 }),
    { amount: 10_000, currency: 'eur' },
  );
  assert.deepEqual(
    resolveConnectedPayoutTarget(10_000, null),
    { amount: 10_000, currency: 'eur' },
  );

  // 8. Migration 026 + 039: Pay-per-Video Fixed Escrow + Affiliate / Kickback Settlements mit 149 EUR Flat-Fee
  // Top up brandId by 300 EUR (261 + 300 = 561 EUR available) so we can reserve 400 EUR and keep 161 EUR wallet buffer
  await settleTopupIdempotently(sql, {
    providerRef: 'cs_test_fixed_topup_300',
    brandId,
    amountCents: 30_000,
    method: 'bank_transfer',
  });
  const [campFixed] = await sql.query(
    `INSERT INTO brand_campaigns (
       public_id, brand_id, title, brand_display_name, compensation_model,
       budget_per_video_eur, total_budget_eur, platforms,
       affiliate_enabled, affiliate_type, affiliate_rate_bps, affiliate_target_url
     ) VALUES (
       'CMP-3333CCCC', $1, 'Fixpreis + Affiliate Camp', 'Marke GmbH', 'fixed',
       200, 400, ARRAY['tiktok', 'instagram'],
       true, 'percent', 1000, 'https://shop.marke.de/produkt'
     ) RETURNING id`,
    [brandId],
  );
  const campFixedId = String(campFixed.id);

  // Reserve 400 EUR (251 EUR creator pool + 149 EUR non-refundable flat fee) from 561 EUR available wallet -> 161 EUR left
  const fixedRes = await reserveCampaignBudget(sql, {
    brandId,
    campaignId: campFixedId,
    budgetCapCents: 40_000,
    platformFeeBps: 1500,
  });
  assert.equal(fixedRes.creatorPoolCapCents, 25_100);
  assert.equal(fixedRes.flatFeeCents, 14_900);
  assert.equal(fixedRes.releasedFeeCents, 14_900);
  assert.equal(fixedRes.reservedCents, 25_100);

  const [appFixed] = await sql.query(
    `INSERT INTO brand_campaign_applications (campaign_id, creator_id, status)
     VALUES ($1, $2, 'selected') RETURNING id`,
    [campFixedId, creatorIds[1]],
  );
  const [subFixed1] = await sql.query(
    `INSERT INTO brand_campaign_submissions (campaign_id, application_id, creator_id, platform, content_url, status, spend_eur_cents)
     VALUES ($1, $2, $3, 'tiktok', 'https://tiktok.com/@c2/video/fixed1', 'approved', 20000) RETURNING id`,
    [campFixedId, appFixed.id, creatorIds[1]],
  );

  const c2BalBefore = (await ensureCreatorBalance(sql, creatorIds[1])).availableCents;
  const fixedSettle1 = await settleFixedVideoSubmission(sql, {
    brandId,
    campaignId: campFixedId,
    submissionId: String(subFixed1.id),
    creatorId: creatorIds[1],
    fixedAmountCents: 20_000, // 200 EUR -> covered from 251 EUR reservation pool; fee already covered by 149 EUR flat fee
  });
  assert.equal(fixedSettle1.settledNow, true);
  assert.equal(fixedSettle1.fundingSource, 'reservation');
  assert.equal(fixedSettle1.grantedCreatorCents, 20_000);
  assert.equal(fixedSettle1.grantedFeeCents, 0);

  // Idempotent replay must NOT double-credit
  const fixedSettle1Replay = await settleFixedVideoSubmission(sql, {
    brandId,
    campaignId: campFixedId,
    submissionId: String(subFixed1.id),
    creatorId: creatorIds[1],
    fixedAmountCents: 20_000,
  });
  assert.equal(fixedSettle1Replay.settledNow, false);
  assert.equal(fixedSettle1Replay.fundingSource, 'already_settled');
  assert.equal((await ensureCreatorBalance(sql, creatorIds[1])).availableCents, c2BalBefore + 20_000);

  // Second fixed video (80 EUR): reservation only has 51 EUR left, so falls back cleanly to wallet.
  // Because cumulative creator payouts (280 EUR) are still under the 1.000 EUR threshold covered by the already-paid 149 EUR flat fee,
  // NO extra platform fee is double-charged (grantedFeeCents = 0)!
  const [subFixed2] = await sql.query(
    `INSERT INTO brand_campaign_submissions (campaign_id, application_id, creator_id, platform, content_url, status, spend_eur_cents)
     VALUES ($1, $2, $3, 'instagram', 'https://instagram.com/reel/fixed2', 'approved', 8000) RETURNING id`,
    [campFixedId, appFixed.id, creatorIds[1]],
  );
  const fixedSettle2 = await settleFixedVideoSubmission(sql, {
    brandId,
    campaignId: campFixedId,
    submissionId: String(subFixed2.id),
    creatorId: creatorIds[1],
    fixedAmountCents: 8_000,
  });
  assert.equal(fixedSettle2.settledNow, true);
  assert.equal(fixedSettle2.fundingSource, 'wallet');
  assert.equal(fixedSettle2.grantedCreatorCents, 8_000);
  assert.equal(fixedSettle2.grantedFeeCents, 0);
  assert.equal((await ensureCreatorBalance(sql, creatorIds[1])).availableCents, c2BalBefore + 28_000);

  // Third fixed video (500 EUR): neither reservation nor wallet covers -> must fail closed & leave no dangling settlement row
  const [subFixed3] = await sql.query(
    `INSERT INTO brand_campaign_submissions (campaign_id, application_id, creator_id, platform, content_url, status, spend_eur_cents)
     VALUES ($1, $2, $3, 'tiktok', 'https://tiktok.com/@c2/video/fixed3', 'approved', 50000) RETURNING id`,
    [campFixedId, appFixed.id, creatorIds[1]],
  );
  await assert.rejects(
    () =>
      settleFixedVideoSubmission(sql, {
        brandId,
        campaignId: campFixedId,
        submissionId: String(subFixed3.id),
        creatorId: creatorIds[1],
        fixedAmountCents: 50_000,
      }),
    /Nicht genügend Guthaben im Marken-Wallet/,
  );
  const danglingFixed = await sql.query(`SELECT id FROM submission_settlements WHERE submission_id = $1`, [subFixed3.id]);
  assert.equal(danglingFixed.length, 0, 'Failed fixed settlement must clean up its claim row');

  // 8b. Affiliate Code + Kickback Commission Calculation + Conversion Settlement & Idempotency
  const affCode1 = await ensureCreatorAffiliateCode(sql, String(appFixed.id), 'Creator 2');
  const affCode2 = await ensureCreatorAffiliateCode(sql, String(appFixed.id), 'Creator 2');
  assert.equal(affCode1, affCode2, 'Affiliate code generation must be idempotent');
  assert.match(affCode1, /^[A-Z0-9]+-[A-Z0-9]{4}$/);

  assert.equal(
    calculateAffiliateCommissionCents({
      affiliateType: 'percent',
      affiliateRateBps: 1000,
      affiliateFixedCents: null,
      orderAmountCents: 12_000,
    }),
    1_200,
  );
  assert.equal(
    calculateAffiliateCommissionCents({
      affiliateType: 'fixed_per_sale',
      affiliateRateBps: null,
      affiliateFixedCents: 1_500,
      orderAmountCents: 9_900,
    }),
    1_500,
  );

  // Record confirmed sale (120 EUR order -> 12 EUR kickback, 0 EUR extra fee since 149 EUR flat covers up to 1.000 EUR!)
  const conv1 = await recordAndSettleAffiliateConversion(sql, {
    brandId,
    campaignId: campFixedId,
    applicationId: String(appFixed.id),
    creatorId: creatorIds[1],
    externalOrderRef: 'ORD-TEST-1001',
    orderAmountCents: 12_000,
    commissionCents: 1_200,
    platformFeeBps: 1500,
    source: 'webhook',
    autoApprove: true,
  });
  assert.equal(conv1.createdNow, true);
  assert.equal(conv1.status, 'approved');
  assert.equal(conv1.commissionCents, 1_200);
  assert.equal(conv1.platformFeeCents, 0);

  // Duplicate externalOrderRef must be idempotent
  const conv1Dup = await recordAndSettleAffiliateConversion(sql, {
    brandId,
    campaignId: campFixedId,
    applicationId: String(appFixed.id),
    creatorId: creatorIds[1],
    externalOrderRef: 'ORD-TEST-1001',
    orderAmountCents: 12_000,
    commissionCents: 1_200,
    platformFeeBps: 1500,
    source: 'webhook',
    autoApprove: true,
  });
  assert.equal(conv1Dup.createdNow, false);
  assert.equal(conv1Dup.conversionId, conv1.conversionId);
  assert.equal((await ensureCreatorBalance(sql, creatorIds[1])).availableCents, c2BalBefore + 29_200);

  const listedConvs = await listCampaignAffiliateConversions(sql, campFixedId);
  assert.equal(listedConvs.length, 1);
  assert.equal(listedConvs[0].creatorName, 'Creator 2');
  assert.equal(listedConvs[0].affiliateCode, affCode1);
  assert.equal(listedConvs[0].externalOrderRef, 'ORD-TEST-1001');

  // Affiliate sale exceeding remaining reservation + wallet must fail closed
  await assert.rejects(
    () =>
      recordAndSettleAffiliateConversion(sql, {
        brandId,
        campaignId: campFixedId,
        applicationId: String(appFixed.id),
        creatorId: creatorIds[1],
        externalOrderRef: 'ORD-TEST-TOOBIG',
        orderAmountCents: 500_000,
        commissionCents: 50_000,
        platformFeeBps: 1500,
        source: 'manual',
        autoApprove: true,
      }),
    /Nicht genügend Guthaben im Marken-Wallet/,
  );

  // 8c. Migration 039: 0-Clip Close Refund (149 EUR stays, 351 EUR returns) & Affiliate 149 EUR Flat -> 15 % > 1.000 EUR Crossover
  const [affBrand] = await sql.query(
    `INSERT INTO brand_accounts (email, contact_name, company_name)
     VALUES ('affiliate@flatfee.de', 'Clove', 'FlatFee Affiliate GmbH') RETURNING id`,
  );
  const affBrandId = String(affBrand.id);
  await settleTopupIdempotently(sql, {
    providerRef: 'flatfee_aff_topup_2000',
    brandId: affBrandId,
    amountCents: 200_000, // 2.000 EUR
    method: 'bank_transfer',
  });

  // 500 EUR campaign closed with 0 clips -> 351 EUR returned, 149 EUR non-refundable flat fee stays
  const [zeroClipCamp] = await sql.query(
    `INSERT INTO brand_campaigns (public_id, brand_id, title, brand_display_name, compensation_model, total_budget_eur, platforms)
     VALUES ('CMP-0000000A', $1, 'Zero Clip Camp', 'FlatFee Affiliate GmbH', 'fixed', 500, ARRAY['tiktok']) RETURNING id`,
    [affBrandId],
  );
  const zeroRes = await reserveCampaignBudget(sql, {
    brandId: affBrandId,
    campaignId: String(zeroClipCamp.id),
    budgetCapCents: 50_000,
    platformFeeBps: 1500,
  });
  assert.equal(zeroRes.flatFeeCents, 14_900);
  assert.equal(zeroRes.releasedFeeCents, 14_900);
  assert.equal(zeroRes.reservedCents, 35_100);
  const zeroClose = await closeCampaignReservation(sql, String(zeroClipCamp.id));
  assert.equal(zeroClose.returnedCents, 35_100, '100 % des ungenutzten Creator-Budgets (351 EUR) muessen zurueckfliessen; 149 EUR bleiben');

  // 149 EUR Affiliate campaign -> 40 EUR commission (0 EUR extra fee) -> +1.160 EUR commission (= 1.200 EUR total -> +31 EUR fee = 180 EUR = exakt 15 %)
  const [affOnlyCamp] = await sql.query(
    `INSERT INTO brand_campaigns (
       public_id, brand_id, title, brand_display_name, compensation_model, total_budget_eur,
       affiliate_enabled, affiliate_type, affiliate_rate_bps, platforms
     ) VALUES (
       'CMP-1490AFF1', $1, 'Affiliate Flat-Fee Camp', 'FlatFee Affiliate GmbH', 'affiliate', 149,
       true, 'percent', 2000, ARRAY['instagram']
     ) RETURNING id`,
    [affBrandId],
  );
  const affOnlyRes = await reserveCampaignBudget(sql, {
    brandId: affBrandId,
    campaignId: String(affOnlyCamp.id),
    budgetCapCents: 14_900,
    platformFeeBps: 1500,
  });
  assert.equal(affOnlyRes.creatorPoolCapCents, 0);
  assert.equal(affOnlyRes.releasedFeeCents, 14_900);
  assert.equal(affOnlyRes.reservedCents, 0);

  const [affApp] = await sql.query(
    `INSERT INTO brand_campaign_applications (campaign_id, creator_id, status)
     VALUES ($1, $2, 'selected') RETURNING id`,
    [affOnlyCamp.id, creatorIds[0]],
  );
  const affConv1 = await recordAndSettleAffiliateConversion(sql, {
    brandId: affBrandId,
    campaignId: String(affOnlyCamp.id),
    applicationId: String(affApp.id),
    creatorId: creatorIds[0],
    externalOrderRef: 'AFF-FLAT-1',
    orderAmountCents: 20_000,
    commissionCents: 4_000, // 40 EUR -> 15 % = 6 EUR < 149 EUR flat -> 0 EUR extra fee!
    platformFeeBps: 1500,
    source: 'manual',
    autoApprove: true,
  });
  assert.equal(affConv1.platformFeeCents, 0, 'Erste 40 EUR Affiliate-Provision durch 149 EUR Flat-Fee abgedeckt');

  const affConv2 = await recordAndSettleAffiliateConversion(sql, {
    brandId: affBrandId,
    campaignId: String(affOnlyCamp.id),
    applicationId: String(affApp.id),
    creatorId: creatorIds[0],
    externalOrderRef: 'AFF-FLAT-2',
    orderAmountCents: 580_000,
    commissionCents: 116_000, // Kumulativ 1.200 EUR -> 15 % = 180 EUR -> 180 - 149 = exakt 31 EUR Zusatz-Fee!
    platformFeeBps: 1500,
    source: 'manual',
    autoApprove: true,
  });
  assert.equal(affConv2.platformFeeCents, 3_100, 'Ab 1.000 EUR laufen 15 % weiter: 1.200 EUR * 15 % - 149 EUR = exakt 31 EUR');

  const affConv3 = await recordAndSettleAffiliateConversion(sql, {
    brandId: affBrandId,
    campaignId: String(affOnlyCamp.id),
    applicationId: String(affApp.id),
    creatorId: creatorIds[0],
    externalOrderRef: 'AFF-FLAT-3',
    orderAmountCents: 50_000,
    commissionCents: 10_000, // +100 EUR (kumulativ 1.300 EUR) -> exakt 15 EUR (1.500 Cent) weiterlaufende 15 %-Fee
    platformFeeBps: 1500,
    source: 'manual',
    autoApprove: true,
  });
  assert.equal(affConv3.platformFeeCents, 1_500, 'Weitere 100 EUR Affiliate-Provision oberhalb von 1.000 EUR = exakt 15 EUR Fee');

  const [affFinalRow] = await sql.query(
    `SELECT COALESCE(SUM(commission_cents), 0)::bigint AS total_comm,
            COALESCE(SUM(platform_fee_cents), 0)::bigint AS total_extra_fee
     FROM affiliate_conversions WHERE campaign_id = $1 AND status = 'approved'`,
    [affOnlyCamp.id],
  );
  const [affResFinal] = await sql.query(
    `SELECT flat_fee_cents, released_fee_cents FROM campaign_reservations WHERE campaign_id = $1`,
    [affOnlyCamp.id],
  );
  assert.equal(Number(affFinalRow.total_comm), 130_000);
  assert.equal(Number(affResFinal.flat_fee_cents), 14_900);
  assert.equal(
    Number(affResFinal.flat_fee_cents) + Number(affFinalRow.total_extra_fee),
    19_500,
    'Gesamt-Fee (149 EUR Flat + 31 EUR + 15 EUR) bei 1.300 EUR Affiliate-Volumen = exakt 195 EUR (15 %)',
  );

  // 9. Migration 027: Core-Creator Retainer, In-Portal-Nachrichten & High-Risk Compliance Shield
  const hrPeptide = detectHighRiskKeywords('nextgenpeptide.de', 'Skincare-Linie mit Peptiden');
  assert.equal(hrPeptide.flagged, true);
  assert.equal(hrPeptide.suggestedCategory, 'peptides_supplements');
  assert.equal(hrPeptide.skincareNuance, true);
  assert.equal(hrPeptide.feePercent, 22);

  const hrCrypto = detectHighRiskKeywords('fomo App', 'Krypto Trading Wallet');
  assert.equal(hrCrypto.flagged, true);
  assert.equal(hrCrypto.suggestedCategory, 'crypto_web3');
  assert.equal(isHighRiskCategory('crypto_web3'), true);
  assert.equal(getHighRiskFeeBps('igaming_trading'), 2500);

  const hrNormal = detectHighRiskKeywords('Nordic Care GmbH', 'Bio-Kaffee & Keramik Tassen');
  assert.equal(hrNormal.flagged, false);
  assert.equal(hrNormal.suggestedCategory, 'standard');

  // High-Risk Brand Account + Compliance Request persistence
  const [hrBrand] = await sql.query(
    `INSERT INTO brand_accounts (
       email, contact_name, company_name, industry_category, billing_tier, compliance_status, high_risk_fee_bps
     ) VALUES (
       'nabil@nextgenpeptide.de', 'Nabil', 'nextgenpeptide.de', 'peptides_supplements', 'high_risk_custom', 'review_required', 2200
     ) RETURNING id, billing_tier, high_risk_fee_bps`,
  );
  assert.equal(hrBrand.billing_tier, 'high_risk_custom');
  assert.equal(Number(hrBrand.high_risk_fee_bps), 2200);

  const [compReq] = await sql.query(
    `INSERT INTO brand_compliance_requests (
       brand_id, industry_category, preferred_contact, phone_or_handle, preferred_psp, estimated_monthly_budget_eur, message
     ) VALUES ($1, 'peptides_supplements', 'call', '+49170123456', 'invoice_sepa', 3000, 'Core-Creator Skincare Paket')
     RETURNING id, status`,
    [hrBrand.id],
  );
  assert.equal(compReq.status, 'open');

  // Core-Creator Retainer Campaign + Portal Message Thread (Brand <-> Creator)
  const [campRetainer] = await sql.query(
    `INSERT INTO brand_campaigns (
       public_id, brand_id, title, brand_display_name, compensation_model,
       retainer_monthly_eur, retainer_videos_per_month, retainer_min_months, retainer_perks,
       affiliate_enabled, affiliate_type, affiliate_rate_bps, requires_high_risk_billing, platforms
     ) VALUES (
       'CMP-4444DDDD', $1, 'Core-Creator Partnerschaft', 'nextgenpeptide.de', 'retainer',
       1000, 4, 3, 'Monatlicher Store-Credit + 20 % Community-Code',
       true, 'percent', 2000, true, ARRAY['tiktok', 'instagram']
     ) RETURNING id`,
    [hrBrand.id],
  );
  const [appRet] = await sql.query(
    `INSERT INTO brand_campaign_applications (campaign_id, creator_id, status)
     VALUES ($1, $2, 'selected') RETURNING id`,
    [campRetainer.id, creatorIds[2]],
  );
  await sql.query(
    `INSERT INTO campaign_messages (campaign_id, application_id, sender_role, sender_name, body)
     VALUES ($1, $2, 'brand', 'nextgenpeptide.de', 'Hallo Tatjana, wir schlagen 1.000 €/Monat + 20 % vor.')`,
    [campRetainer.id, appRet.id],
  );
  await sql.query(
    `INSERT INTO campaign_messages (campaign_id, application_id, sender_role, sender_name, body)
     VALUES ($1, $2, 'creator', 'Creator 3', 'Klingt super – lass uns im Portal starten!')`,
    [campRetainer.id, appRet.id],
  );
  const thread = await sql.query(
    `SELECT sender_role, body FROM campaign_messages WHERE application_id = $1 ORDER BY created_at ASC`,
    [appRet.id],
  );
  assert.equal(thread.length, 2);
  assert.equal(thread[0].sender_role, 'brand');
  assert.equal(thread[1].sender_role, 'creator');

  // 8. Migration 031: Per-Creator-Cap (500 EUR) + 15 % Fee Pool-Cap (1.275 EUR bei 1.500 EUR Budget) in settleCountedSubmission
  const [nebelBrand] = await sql.query(
    `INSERT INTO brand_accounts (email, contact_name, company_name)
     VALUES ('kampagne@nebelkind.de', 'Nebelkind', 'Nebelkind') RETURNING id`,
  );
  const nebelBrandId = String(nebelBrand.id);
  await ensureBrandWallet(sql, nebelBrandId);
  await sql.query(`UPDATE brand_wallets SET available_cents = 150000 WHERE brand_id = $1`, [nebelBrandId]);

  const [campNebel] = await sql.query(
    `INSERT INTO brand_campaigns (
       public_id, brand_id, title, brand_display_name, compensation_model,
       total_budget_eur, tkp_eur_cents, max_payout_per_creator_cents, counting_ends_at, platforms
     ) VALUES (
       'CMP-5555EEEE', $1, 'Nebelkind Testkampagne', 'Nebelkind', 'tkp',
       1500, 200, 50000, '2027-01-20T22:59:59Z'::timestamptz, ARRAY['tiktok', 'instagram']
     ) RETURNING id`,
    [nebelBrandId],
  );
  const campNebelId = String(campNebel.id);

  const nebelRes = await reserveCampaignBudget(sql, {
    brandId: nebelBrandId,
    campaignId: campNebelId,
    budgetCapCents: 150_000,
    platformFeeBps: 1500,
  });
  assert.equal(nebelRes.creatorPoolCapCents, 127_500, 'Bei 1.500 EUR und 15 % Fee liegt der Creator-Pool bei exakt 1.275 EUR');

  // Creator 0 reicht 2 Clips ein (je 175.000 Views = je 350 EUR -> zusammen 700 EUR, muss bei 500 EUR gedeckelt werden)
  const [nApp0] = await sql.query(
    `INSERT INTO brand_campaign_applications (campaign_id, creator_id, status) VALUES ($1, $2, 'selected') RETURNING id`,
    [campNebelId, creatorIds[0]],
  );
  const [nApp1] = await sql.query(
    `INSERT INTO brand_campaign_applications (campaign_id, creator_id, status) VALUES ($1, $2, 'selected') RETURNING id`,
    [campNebelId, creatorIds[1]],
  );
  const [nApp2] = await sql.query(
    `INSERT INTO brand_campaign_applications (campaign_id, creator_id, status) VALUES ($1, $2, 'selected') RETURNING id`,
    [campNebelId, creatorIds[2]],
  );
  const [nSub0a] = await sql.query(
    `INSERT INTO brand_campaign_submissions (campaign_id, application_id, creator_id, platform, content_url, status)
     VALUES ($1, $2, $3, 'tiktok', 'https://tiktok.com/@c1/video/9001', 'approved') RETURNING id`,
    [campNebelId, nApp0.id, creatorIds[0]],
  );
  const [nSub0b] = await sql.query(
    `INSERT INTO brand_campaign_submissions (campaign_id, application_id, creator_id, platform, content_url, status)
     VALUES ($1, $2, $3, 'tiktok', 'https://tiktok.com/@c1/video/9002', 'approved') RETURNING id`,
    [campNebelId, nApp0.id, creatorIds[0]],
  );
  const [nSub1] = await sql.query(
    `INSERT INTO brand_campaign_submissions (campaign_id, application_id, creator_id, platform, content_url, status)
     VALUES ($1, $2, $3, 'tiktok', 'https://tiktok.com/@c2/video/9003', 'approved') RETURNING id`,
    [campNebelId, nApp1.id, creatorIds[1]],
  );
  const [nSub2] = await sql.query(
    `INSERT INTO brand_campaign_submissions (campaign_id, application_id, creator_id, platform, content_url, status)
     VALUES ($1, $2, $3, 'tiktok', 'https://tiktok.com/@c3/video/9004', 'approved') RETURNING id`,
    [campNebelId, nApp2.id, creatorIds[2]],
  );

  // Concurrent settlement of both clips for Creator 0
  const [settle0a, settle0b] = await Promise.all([
    settleCountedSubmission(sql, {
      campaignId: campNebelId,
      submissionId: String(nSub0a.id),
      creatorId: creatorIds[0],
      viewsAtCutoff: 175_000, // 350 EUR
      ratePer1000Cents: 200,
    }),
    settleCountedSubmission(sql, {
      campaignId: campNebelId,
      submissionId: String(nSub0b.id),
      creatorId: creatorIds[0],
      viewsAtCutoff: 175_000, // 350 EUR
      ratePer1000Cents: 200,
    }),
  ]);
  assert.equal(
    settle0a.grantedCreatorCents + settle0b.grantedCreatorCents,
    50_000,
    'Ein Creator darf ueber mehrere Clips zusammen maximal 500 EUR (50.000 Cent) erhalten',
  );

  const settle1 = await settleCountedSubmission(sql, {
    campaignId: campNebelId,
    submissionId: String(nSub1.id),
    creatorId: creatorIds[1],
    viewsAtCutoff: 300_000, // 600 EUR -> gedeckelt bei 500 EUR
    ratePer1000Cents: 200,
  });
  assert.equal(settle1.grantedCreatorCents, 50_000);

  const settle2 = await settleCountedSubmission(sql, {
    campaignId: campNebelId,
    submissionId: String(nSub2.id),
    creatorId: creatorIds[2],
    viewsAtCutoff: 300_000, // 600 EUR -> Creator-Cap 500 EUR, Pool-Rest 275 EUR -> exakt 275 EUR!
    ratePer1000Cents: 200,
  });
  assert.equal(settle2.grantedCreatorCents, 27_500);

  const [nebelFinalRes] = await sql.query(
    `SELECT released_creator_cents, released_fee_cents, reserved_cents FROM campaign_reservations WHERE campaign_id = $1`,
    [campNebelId],
  );
  assert.equal(Number(nebelFinalRes.released_creator_cents), 127_500);
  assert.equal(Number(nebelFinalRes.released_fee_cents), 22_500);
  assert.equal(Number(nebelFinalRes.reserved_cents), 0);

  await db.close();
  console.log(
    'OK: Etappe 6 + Mig 026 + Mig 027 + Mig 031 Payments Flow (0% SEPA / 3% Karte, Dual-Secret Webhooks, 5x Concurrency Cap-Safety, Per-Creator-Cap 500 EUR + 1.275 EUR Pool-Cap, Close Refund, KYC+DAC7, ZUGFeRD PDFs, Fixed-Video Escrow, Affiliate Kickbacks, Core-Creator Retainer, Portal Chat & High-Risk Shield).',
  );
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
