/**
 * Operator-CLI fuer Brand-Wallets (Agentur-Rechnungen, offene Top-ups abbrechen, Rechnungsdaten korrigieren).
 *
 * Standardmaessig immer DRY-RUN (keine DB-Schreibvorgaenge ohne `--apply`).
 *
 * Beispiele auf dem Server (mit .env.local):
 *
 * 1) Offene Aufladung (pending) stornieren:
 *    node --env-file=.env.local --import tsx scripts/credit-brand-wallet.ts \
 *      --cancel-invoice=RE-2026-274656 --apply
 *
 * 2) Netto-Guthaben nach klassischer B2B-Rechnung idempotent ins Brand-Wallet buchen:
 *    node --env-file=.env.local --import tsx scripts/credit-brand-wallet.ts \
 *      --brand-email=kunde@nebelkind.com \
 *      --net-eur=1765 \
 *      --ref=invoice_nebelkind_2026_01 \
 *      --company="Nebelkind GmbH" \
 *      --street="Musterstr. 1" \
 *      --zip="12345" \
 *      --city="Berlin" \
 *      --country=DE \
 *      --apply
 *
 * 3) Rechnungsadresse einer bestehenden Aufladung (und des Wallets) korrigieren:
 *    node --env-file=.env.local --import tsx scripts/credit-brand-wallet.ts \
 *      --fix-invoice=RE-2026-274656 \
 *      --company="Nebelkind GmbH" \
 *      --street="Musterstr. 1" \
 *      --zip="12345" \
 *      --city="Berlin" \
 *      --country=DE \
 *      --apply
 */

import { getDatabase, isDatabaseConfigured } from '../app/lib/database';
import {
  calculateBrandTopupBreakdown,
  ensureBrandWallet,
  formatBrandBillingAddress,
  normalizeBrandBillingCountry,
  normalizeBrandVatId,
  saveBrandBillingProfile,
  settleTopupIdempotently,
  splitBudgetCapCents,
  type BrandBillingProfile,
} from '../app/lib/payments-ledger';
import {
  calculateMinimumBudgetForCreatorPayoutCents,
  STANDARD_BRAND_FEE_BPS,
} from '../app/lib/platform-pricing';

function getArg(name: string): string {
  const prefix = `--${name}=`;
  const hit = process.argv.find((arg) => arg.startsWith(prefix));
  return hit ? hit.slice(prefix.length).trim() : '';
}

function hasFlag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

async function main() {
  if (!isDatabaseConfigured()) {
    throw new Error('DATABASE_URL fehlt. Starte mit: node --env-file=.env.local --import tsx scripts/credit-brand-wallet.ts ...');
  }

  const apply = hasFlag('apply');
  const listBrands = hasFlag('list-brands');
  const renameBrandEmail = getArg('rename-brand-email').toLowerCase();
  const cancelInvoice = getArg('cancel-invoice');
  const fixInvoice = getArg('fix-invoice');
  const brandEmail = getArg('brand-email').toLowerCase();
  const netEurRaw = getArg('net-eur');
  const creatorPoolEurRaw = getArg('creator-pool-eur');
  const ref = getArg('ref');
  const feeBpsRaw = getArg('fee-bps');

  const sql = getDatabase();

  // Modus 0: Alle Brand-Konten inkl. Guthaben & offenen Zahlungen anzeigen
  if (listBrands) {
    const rows = (await sql.query(`
      SELECT
        b.email,
        b.company_name,
        b.contact_name,
        COALESCE(w.available_cents, 0)::bigint AS available_cents,
        COALESCE(w.reserved_cents, 0)::bigint AS reserved_cents,
        COALESCE(
          (
            SELECT array_agg(t.invoice_number || ' (' || (t.amount_cents / 100)::text || ' EUR)' ORDER BY t.created_at DESC)
            FROM wallet_topups t
            WHERE t.brand_id = b.id AND t.status = 'pending'
          ),
          ARRAY[]::text[]
        ) AS pending_topups
      FROM brand_accounts b
      LEFT JOIN brand_wallets w ON w.brand_id = b.id
      ORDER BY b.created_at DESC
      LIMIT 40
    `)) as unknown as Array<Record<string, unknown>>;

    console.log(
      JSON.stringify(
        rows.map((r) => ({
          email: r.email,
          companyName: r.company_name || '',
          contactName: r.contact_name || '',
          availableEur: Number(r.available_cents || 0) / 100,
          reservedEur: Number(r.reserved_cents || 0) / 100,
          pendingTopups: r.pending_topups || [],
        })),
        null,
        2,
      ),
    );
    return;
  }

  // Modus 0b: Firmennamen eines Brand-Kontos aendern (z. B. QA Test Brand GmbH umbenennen)
  if (renameBrandEmail) {
    const nextCompany = getArg('company');
    if (!nextCompany) {
      throw new Error('Bitte --company="Neuer Firmenname" angeben.');
    }
    const [brand] = (await sql.query(
      `SELECT id, email, company_name FROM brand_accounts WHERE lower(email) = $1 LIMIT 1`,
      [renameBrandEmail],
    )) as unknown as Array<{ id: string; email: string; company_name: string | null }>;
    if (!brand) {
      throw new Error(`Kein Brand-Konto mit E-Mail ${renameBrandEmail} gefunden.`);
    }
    const preview = {
      mode: apply ? 'APPLY' : 'DRY_RUN',
      action: 'rename_brand_company',
      email: brand.email,
      beforeCompany: brand.company_name || '',
      afterCompany: nextCompany,
    };
    if (!apply) {
      console.log(JSON.stringify(preview, null, 2));
      console.log('Hinweis: Fuege --apply hinzu, um den Firmennamen zu aendern.');
      return;
    }
    await sql.query(
      `UPDATE brand_accounts SET company_name = $2, updated_at = now() WHERE id = $1`,
      [brand.id, nextCompany],
    );
    console.log(JSON.stringify({ ...preview, applied: true }, null, 2));
    return;
  }

  // Modus 1: Offene (pending) Aufladung abbrechen
  if (cancelInvoice) {
    const [row] = (await sql.query(
      `SELECT t.id, t.brand_id, t.amount_cents, t.total_charged_cents, t.status, t.method, t.invoice_number, b.email, b.company_name
       FROM wallet_topups t
       JOIN brand_accounts b ON b.id = t.brand_id
       WHERE t.invoice_number = $1
       LIMIT 1`,
      [cancelInvoice],
    )) as unknown as Array<Record<string, unknown>>;

    if (!row) {
      throw new Error(`Keine Aufladung mit Rechnungsnummer ${cancelInvoice} gefunden.`);
    }
    if (String(row.status) !== 'pending') {
      throw new Error(`Aufladung ${cancelInvoice} hat Status '${row.status}' (nur 'pending' darf abgebrochen werden).`);
    }

    const preview = {
      mode: apply ? 'APPLY' : 'DRY_RUN',
      action: 'cancel_pending_topup',
      invoiceNumber: row.invoice_number,
      brandEmail: row.email,
      company: row.company_name,
      amountEur: Number(row.amount_cents) / 100,
      totalChargedEur: Number(row.total_charged_cents) / 100,
      previousStatus: row.status,
      nextStatus: 'failed',
    };

    if (!apply) {
      console.log(JSON.stringify(preview, null, 2));
      console.log('Hinweis: Fuege --apply hinzu, um die Aenderung auszufuehren.');
      return;
    }

    await sql.query(
      `UPDATE wallet_topups SET status = 'failed' WHERE id = $1 AND status = 'pending'`,
      [row.id],
    );
    console.log(JSON.stringify({ ...preview, applied: true }, null, 2));
    return;
  }

  // Modus 2: Rechnungsadresse auf einer bestehenden Aufladung + Brand-Wallet korrigieren
  if (fixInvoice) {
    const [row] = (await sql.query(
      `SELECT t.id, t.brand_id, t.status, t.invoice_number, t.billing_company, t.billing_address, t.billing_country, t.billing_vat_id, b.email
       FROM wallet_topups t
       JOIN brand_accounts b ON b.id = t.brand_id
       WHERE t.invoice_number = $1
       LIMIT 1`,
      [fixInvoice],
    )) as unknown as Array<Record<string, unknown>>;

    if (!row) {
      throw new Error(`Keine Aufladung mit Rechnungsnummer ${fixInvoice} gefunden.`);
    }

    const country = normalizeBrandBillingCountry(getArg('country') || String(row.billing_country || 'DE'));
    const billing: BrandBillingProfile = {
      company: getArg('company') || String(row.billing_company || ''),
      country,
      vatId: normalizeBrandVatId(getArg('vat-id') || String(row.billing_vat_id || ''), country),
      street: getArg('street'),
      postalCode: getArg('zip'),
      city: getArg('city'),
    };
    const formattedAddress = formatBrandBillingAddress(billing).slice(0, 280);
    if (!billing.company || !formattedAddress) {
      throw new Error('Bitte mindestens --company, --street, --zip und --city angeben.');
    }

    const preview = {
      mode: apply ? 'APPLY' : 'DRY_RUN',
      action: 'fix_invoice_billing',
      invoiceNumber: row.invoice_number,
      brandEmail: row.email,
      status: row.status,
      before: {
        company: row.billing_company,
        address: row.billing_address,
        country: row.billing_country,
        vatId: row.billing_vat_id,
      },
      after: {
        company: billing.company,
        address: formattedAddress,
        country: billing.country,
        vatId: billing.vatId,
      },
    };

    if (!apply) {
      console.log(JSON.stringify(preview, null, 2));
      console.log('Hinweis: Fuege --apply hinzu, um die Rechnungsdaten zu speichern.');
      return;
    }

    await saveBrandBillingProfile(sql, String(row.brand_id), billing);
    await sql.query(
      `UPDATE wallet_topups
       SET billing_company = $2,
           billing_address = $3,
           billing_country = $4,
           billing_vat_id = $5
       WHERE id = $1`,
      [row.id, billing.company, formattedAddress, billing.country, billing.vatId],
    );
    console.log(JSON.stringify({ ...preview, applied: true }, null, 2));
    return;
  }

  // Modus 3: Netto-Guthaben nach klassischer Rechnung idempotent einbuchen
  if (!brandEmail || (!netEurRaw && !creatorPoolEurRaw) || !ref) {
    throw new Error(
      'Fehlende Parameter. Nutze --list-brands, --cancel-invoice=RE-..., --fix-invoice=RE-..., --rename-brand-email=... oder --brand-email=... (--net-eur=1765 | --creator-pool-eur=1500) --ref=invoice_nebelkind_2026_01 [--company=... --street=... --zip=... --city=... --country=DE] [--apply]',
    );
  }

  const feeBps = feeBpsRaw ? Number(feeBpsRaw) : STANDARD_BRAND_FEE_BPS;
  let netEur: number;
  if (creatorPoolEurRaw) {
    const desiredPoolEur = Number(creatorPoolEurRaw);
    if (!Number.isFinite(desiredPoolEur) || desiredPoolEur < 85 || desiredPoolEur > 42_500) {
      throw new Error('--creator-pool-eur muss zwischen 85 und 42500 liegen.');
    }
    const minBudgetCents = calculateMinimumBudgetForCreatorPayoutCents(Math.round(desiredPoolEur * 100), feeBps);
    netEur = Math.ceil(minBudgetCents / 100);
  } else {
    netEur = Number(netEurRaw);
  }

  if (!Number.isFinite(netEur) || netEur < 100 || netEur > 50_000) {
    throw new Error('--net-eur muss zwischen 100 und 50000 liegen.');
  }
  const amountCents = Math.round(netEur * 100);

  const [brand] = (await sql.query(
    `SELECT id, email, company_name, contact_name
     FROM brand_accounts
     WHERE lower(email) = $1
     LIMIT 1`,
    [brandEmail],
  )) as unknown as Array<{ id: string; email: string; company_name: string | null; contact_name: string | null }>;

  if (!brand) {
    throw new Error(`Kein Brand-Konto mit E-Mail ${brandEmail} gefunden.`);
  }

  const walletBefore = await ensureBrandWallet(sql, brand.id);
  const country = normalizeBrandBillingCountry(getArg('country') || walletBefore.billingCountry || 'DE');
  const billing: BrandBillingProfile = {
    company: getArg('company') || walletBefore.billingCompany || brand.company_name || brand.contact_name || '',
    country,
    vatId: normalizeBrandVatId(getArg('vat-id') || walletBefore.billingVatId || '', country),
    street: getArg('street') || walletBefore.billingStreet || '',
    postalCode: getArg('zip') || walletBefore.billingPostalCode || '',
    city: getArg('city') || walletBefore.billingCity || '',
  };

  const breakdown = calculateBrandTopupBreakdown(amountCents, 'bank_transfer', billing);
  const campaignSplit = splitBudgetCapCents(amountCents, feeBps);

  const preview = {
    mode: apply ? 'APPLY' : 'DRY_RUN',
    action: 'credit_brand_wallet_invoice',
    brandId: brand.id,
    brandEmail: brand.email,
    providerRef: ref,
    billing,
    walletAvailableBeforeEur: walletBefore.availableCents / 100,
    creditNetEur: breakdown.amountCents / 100,
    vatEur: breakdown.vatCents / 100,
    grossInvoiceEur: breakdown.totalChargedCents / 100,
    vatRateType: breakdown.vatRateType,
    campaignBudgetPreviewAtFeeBps: {
      feeBps,
      creatorPoolEur: campaignSplit.creatorPoolCapCents / 100,
      platformFeeEur: campaignSplit.platformFeeCapCents / 100,
    },
    walletAvailableAfterEur: (walletBefore.availableCents + breakdown.amountCents) / 100,
  };

  if (!apply) {
    console.log(JSON.stringify(preview, null, 2));
    console.log('Hinweis: Fuege --apply hinzu, um die Gutschrift idempotent auszufuehren.');
    return;
  }

  await saveBrandBillingProfile(sql, brand.id, billing);
  const settled = await settleTopupIdempotently(sql, {
    providerRef: ref,
    brandId: brand.id,
    amountCents,
    method: 'bank_transfer',
  });
  const walletAfter = await ensureBrandWallet(sql, brand.id);

  console.log(
    JSON.stringify(
      {
        ...preview,
        settledNow: settled.settledNow,
        creditedCents: settled.creditedCents,
        walletAvailableAfterEur: walletAfter.availableCents / 100,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
