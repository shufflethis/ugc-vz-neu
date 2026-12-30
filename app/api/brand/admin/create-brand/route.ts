import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { BRAND_SESSION_COOKIE, isTrustedSameOrigin, verifyBrandSession } from '@/app/lib/brand-session';
import { cleanText, upsertBrandAccount } from '@/app/lib/brand-workspace';
import { requireBrandSuperAdmin } from '@/app/lib/brand-superadmin';
import {
  ensureBrandWallet,
  normalizeBrandBillingCountry,
  normalizeBrandVatId,
  saveBrandBillingProfile,
} from '@/app/lib/payments-ledger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Legt fuer den Agentur-/Concierge-Workflow (Gorden & Flo) direkt im Admin-Panel
 * ein verifiziertes Marken-Konto inkl. Wallet und optionaler Rechnungsadresse an,
 * damit Kampagnen & B2B-Rechnungen sofort fuer den Kunden vorbereitet werden koennen.
 */
export async function POST(request: NextRequest) {
  if (!isTrustedSameOrigin(request)) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const sessionBrandId = verifyBrandSession(request.cookies.get(BRAND_SESSION_COOKIE)?.value);
  if (!sessionBrandId) {
    return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ success: false, error: 'Datenbank nicht verfügbar.' }, { status: 503 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Ungültige Anfrage.' }, { status: 400 });
  }

  const sql = getDatabase();
  const adminBrand = await requireBrandSuperAdmin(sql, sessionBrandId);
  if (!adminBrand) {
    return NextResponse.json(
      { success: false, error: 'Nur interne UGC VZ Admins dürfen Kundenkonten anlegen.' },
      { status: 403 },
    );
  }

  const email = cleanText(body.email, 160).toLowerCase();
  if (!email || !EMAIL_RE.test(email)) {
    return NextResponse.json(
      { success: false, error: 'Bitte gib eine gültige geschäftliche E-Mail-Adresse an.' },
      { status: 400 },
    );
  }

  const companyName = cleanText(body.companyName ?? body.company, 140);
  const contactName = cleanText(body.contactName ?? body.name, 120);
  const website = cleanText(body.website, 240);

  if (!companyName && !contactName) {
    return NextResponse.json(
      { success: false, error: 'Bitte gib mindestens einen Firmen- oder Ansprechpartner-Namen an.' },
      { status: 400 },
    );
  }

  try {
    const [existing] = (await sql.query(
      `SELECT id, email, company_name, contact_name, website, email_verified_at
       FROM brand_accounts
       WHERE lower(email) = $1
       LIMIT 1`,
      [email],
    )) as unknown as Array<{
      id: string;
      email: string;
      company_name: string | null;
      contact_name: string | null;
      website: string | null;
      email_verified_at: string | null;
    }>;

    let brandId: string;
    let createdNow = false;
    let finalCompany = companyName;
    let finalContact = contactName;
    let finalWebsite = website;

    if (existing) {
      brandId = String(existing.id);
      finalCompany = String(existing.company_name || '') || companyName;
      finalContact = String(existing.contact_name || '') || contactName;
      finalWebsite = String(existing.website || '') || website;
      await sql.query(
        `UPDATE brand_accounts
         SET company_name = COALESCE(NULLIF(company_name, ''), $2),
             contact_name = COALESCE(NULLIF(contact_name, ''), $3),
             website = COALESCE(NULLIF(website, ''), $4),
             email_verified_at = COALESCE(email_verified_at, now()),
             updated_at = now()
         WHERE id = $1`,
        [brandId, companyName, contactName, website],
      );
    } else {
      const created = await upsertBrandAccount(sql, {
        email,
        companyName: companyName || contactName,
        contactName: contactName || companyName,
        website,
      });
      brandId = created.id;
      createdNow = true;
      finalCompany = created.companyName;
      finalContact = created.contactName;
      finalWebsite = created.website;
      await sql.query(
        `UPDATE brand_accounts
         SET email_verified_at = COALESCE(email_verified_at, now()),
             updated_at = now()
         WHERE id = $1`,
        [brandId],
      );
    }

    const wallet = await ensureBrandWallet(sql, brandId);
    const billingInput =
      body.billing && typeof body.billing === 'object' ? (body.billing as Record<string, unknown>) : null;
    if (billingInput) {
      const country = normalizeBrandBillingCountry(
        cleanText(billingInput.country, 8) || wallet.billingCountry || 'DE',
      );
      const street = cleanText(billingInput.street, 140) || wallet.billingStreet || '';
      const postalCode = cleanText(billingInput.postalCode, 20) || wallet.billingPostalCode || '';
      const city = cleanText(billingInput.city, 100) || wallet.billingCity || '';
      const vatId = normalizeBrandVatId(
        cleanText(billingInput.vatId, 32) || wallet.billingVatId || '',
        country,
      );
      const billingCompany =
        cleanText(billingInput.company, 140) || finalCompany || finalContact || wallet.billingCompany || '';
      if (street || postalCode || city || vatId || billingCompany) {
        await saveBrandBillingProfile(sql, brandId, {
          company: billingCompany,
          country,
          vatId,
          street,
          postalCode,
          city,
        });
      }
    }

    return NextResponse.json(
      {
        success: true,
        createdNow,
        brand: {
          id: brandId,
          email,
          companyName: finalCompany,
          contactName: finalContact,
          website: finalWebsite,
          availableCents: wallet.availableCents,
          reservedCents: wallet.reservedCents,
        },
      },
      { status: createdNow ? 201 : 200 },
    );
  } catch (err) {
    console.error('Admin create-brand failed:', err instanceof Error ? err.message : 'unknown');
    return NextResponse.json(
      { success: false, error: 'Kundenkonto konnte nicht angelegt werden.' },
      { status: 500 },
    );
  }
}
