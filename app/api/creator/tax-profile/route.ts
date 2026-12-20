import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { CREATOR_SESSION_COOKIE, verifySession } from '@/app/lib/creator-session';
import {
  getCreatorTaxProfile,
  isValidAtEuSmeId,
  isValidAtVatId,
  normalizeEuSmeId,
  normalizeIsoDate,
  normalizeVatId,
  upsertCreatorTaxProfile,
  validateCreatorTaxProfileForPayout,
  type TaxCountry,
} from '@/app/lib/payments-ledger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const creatorId = verifySession(cookies().get(CREATOR_SESSION_COOKIE)?.value);
  if (!creatorId) {
    return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ success: false, error: 'Datenbank nicht konfiguriert.' }, { status: 503 });
  }

  try {
    const sql = getDatabase();
    const profile = await getCreatorTaxProfile(sql, creatorId);
    const validation = validateCreatorTaxProfileForPayout(profile);
    return NextResponse.json({
      success: true,
      taxProfile: profile,
      validation,
    });
  } catch (err: unknown) {
    if ((err as { code?: string })?.code === '42P01') {
      return NextResponse.json({
        success: true,
        migrationPending: true,
        taxProfile: null,
        validation: validateCreatorTaxProfileForPayout(null),
      });
    }
    return NextResponse.json({ success: false, error: 'Steuerprofil konnte nicht geladen werden.' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const creatorId = verifySession(cookies().get(CREATOR_SESSION_COOKIE)?.value);
  if (!creatorId) {
    return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ success: false, error: 'Datenbank nicht konfiguriert.' }, { status: 503 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const countryRaw = String(body.country || 'DE').toUpperCase();
  const country: TaxCountry = ['DE', 'AT', 'CH'].includes(countryRaw)
    ? (countryRaw as TaxCountry)
    : 'DE';

  const dateOfBirthRaw = typeof body.dateOfBirth === 'string' ? body.dateOfBirth.trim() : '';
  const dateOfBirth = dateOfBirthRaw ? normalizeIsoDate(dateOfBirthRaw) : null;
  if (dateOfBirthRaw && !dateOfBirth) {
    return NextResponse.json(
      { success: false, error: 'Bitte gib ein gültiges Geburtsdatum im Format JJJJ-MM-TT (oder TT.MM.JJJJ) ein.' },
      { status: 400 },
    );
  }
  if (dateOfBirth && dateOfBirth > new Date().toISOString().slice(0, 10)) {
    return NextResponse.json(
      { success: false, error: 'Das Geburtsdatum darf nicht in der Zukunft liegen.' },
      { status: 400 },
    );
  }

  const euSmeExemption = country === 'AT' && Boolean(body.euSmeExemption);
  const rawVatId = String(body.vatId || '');
  const rawEuSmeId = String(body.euSmeId || '');
  const cleanVatId = normalizeVatId(rawVatId, country);
  const cleanEuSmeId = euSmeExemption ? normalizeEuSmeId(rawEuSmeId) : '';

  if (country === 'AT' && euSmeExemption && cleanEuSmeId && !isValidAtEuSmeId(cleanEuSmeId)) {
    return NextResponse.json(
      {
        success: false,
        error:
          'Die EU-Kleinunternehmer-ID muss mit AT beginnen und auf -EX enden (z. B. ATU12345678-EX, über FinanzOnline vom Finanzamt vergeben).',
      },
      { status: 400 },
    );
  }
  if (country === 'AT' && !euSmeExemption && cleanVatId) {
    if (cleanVatId.endsWith('-EX')) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Eine Nummer mit der Endung -EX gehört zur EU-Kleinunternehmerregelung. Bitte wähle oben die Option „EU-Kleinunternehmerregelung (-EX)“.',
        },
        { status: 400 },
      );
    }
    if (!isValidAtVatId(cleanVatId)) {
      return NextResponse.json(
        {
          success: false,
          error: 'Bitte gib eine gültige österreichische UID-Nummer im Format ATU12345678 ein (oder lasse das Feld bis zur Vergabe noch leer).',
        },
        { status: 400 },
      );
    }
  }

  try {
    const sql = getDatabase();
    const saved = await upsertCreatorTaxProfile(sql, {
      creatorId,
      legalName: String(body.legalName || ''),
      country,
      smallBusiness: euSmeExemption ? true : Boolean(body.smallBusiness),
      euSmeExemption,
      euSmeId: cleanEuSmeId,
      taxNumber: String(body.taxNumber || ''),
      vatId: cleanVatId,
      taxId: String(body.taxId || ''),
      dateOfBirth,
      street: String(body.street || ''),
      postalCode: String(body.postalCode || ''),
      city: String(body.city || ''),
      agreeSelfBilling: Boolean(body.agreeSelfBilling),
    });

    const validation = validateCreatorTaxProfileForPayout(saved);
    return NextResponse.json({
      success: true,
      taxProfile: saved,
      validation,
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Steuerprofil konnte nicht gespeichert werden.' },
      { status: 500 },
    );
  }
}
