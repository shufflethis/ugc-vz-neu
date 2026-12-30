import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { BRAND_SESSION_COOKIE, isTrustedSameOrigin, verifyBrandSession } from '@/app/lib/brand-session';
import { cleanText } from '@/app/lib/brand-workspace';
import { requireBrandSuperAdmin } from '@/app/lib/brand-superadmin';
import { isFreeDirectFixedCampaign } from '@/app/lib/platform-pricing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Uebertraegt eine Kampagne (nur Entwuerfe oder kostenlose Direkt-Fixpreis-Kampagnen
 * OHNE jegliche Wallet-Reservierung, Settlement- oder Affiliate-Buchung) fail-closed
 * an ein anderes Marken-Konto. Schuetzt das Buchhaltungs-Ledger strikt vor inkonsistenten
 * brand_id-Zuordnungen.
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
      { success: false, error: 'Nur interne UGC VZ Admins dürfen Kampagnen zuordnen.' },
      { status: 403 },
    );
  }

  const campaignPublicId = cleanText(body.campaignPublicId, 30);
  const targetBrandId = cleanText(body.targetBrandId, 64);
  if (!campaignPublicId || !targetBrandId) {
    return NextResponse.json(
      { success: false, error: 'Bitte wähle eine Kampagne und ein Ziel-Markenkonto aus.' },
      { status: 400 },
    );
  }

  let camp: Record<string, unknown> | undefined;
  try {
    const [row] = (await sql.query(
      `SELECT id, public_id, brand_id, title, status, compensation_model,
              affiliate_enabled, requires_high_risk_billing
       FROM brand_campaigns
       WHERE public_id = $1
       LIMIT 1`,
      [campaignPublicId],
    )) as unknown as Array<Record<string, unknown>>;
    camp = row;
  } catch (err: unknown) {
    if ((err as { code?: string })?.code !== '42703') throw err;
    const [row] = (await sql.query(
      `SELECT id, public_id, brand_id, title, status, compensation_model
       FROM brand_campaigns
       WHERE public_id = $1
       LIMIT 1`,
      [campaignPublicId],
    )) as unknown as Array<Record<string, unknown>>;
    camp = row;
  }

  if (!camp) {
    return NextResponse.json({ success: false, error: 'Kampagne nicht gefunden.' }, { status: 404 });
  }

  const [targetBrand] = (await sql.query(
    `SELECT id, email, company_name, contact_name
     FROM brand_accounts
     WHERE id = $1
     LIMIT 1`,
    [targetBrandId],
  )) as unknown as Array<{
    id: string;
    email: string;
    company_name: string | null;
    contact_name: string | null;
  }>;

  if (!targetBrand) {
    return NextResponse.json({ success: false, error: 'Ziel-Markenkonto nicht gefunden.' }, { status: 404 });
  }

  const currentOwnerId = String(camp.brand_id);
  if (currentOwnerId === String(targetBrand.id)) {
    return NextResponse.json({
      success: true,
      transferredNow: false,
      campaignPublicId: String(camp.public_id),
      targetBrand: {
        id: String(targetBrand.id),
        email: String(targetBrand.email),
        companyName: String(targetBrand.company_name || ''),
        contactName: String(targetBrand.contact_name || ''),
      },
    });
  }

  const campId = String(camp.id);
  const campStatus = String(camp.status || 'draft');
  const isFreeDirectFixed = isFreeDirectFixedCampaign({
    compensationModel: String(camp.compensation_model || ''),
    affiliateEnabled: Boolean(camp.affiliate_enabled),
    requiresHighRiskBilling: Boolean(camp.requires_high_risk_billing),
  });

  // Fail-closed Ledger-Pruefung: niemals eine Kampagne mit Reservierung, Settlement oder Affiliate-Buchung umhaengen!
  for (const check of [
    {
      table: 'campaign_reservations',
      query: `SELECT 1 FROM campaign_reservations WHERE campaign_id = $1 LIMIT 1`,
      reason: 'Für diese Kampagne besteht bereits eine Budget-Reservierung im Wallet.',
    },
    {
      table: 'submission_settlements',
      query: `SELECT 1 FROM submission_settlements WHERE campaign_id = $1 LIMIT 1`,
      reason: 'Für diese Kampagne wurden bereits Creator-Auszahlungen abgerechnet.',
    },
    {
      table: 'affiliate_conversions',
      query: `SELECT 1 FROM affiliate_conversions WHERE campaign_id = $1 LIMIT 1`,
      reason: 'Für diese Kampagne wurden bereits Affiliate-Provisionen verbucht.',
    },
  ]) {
    try {
      const rows = await sql.query(check.query, [campId]);
      if (rows.length > 0) {
        return NextResponse.json(
          {
            success: false,
            code: 'transfer_blocked_ledger',
            error: `${check.reason} Eine nachträgliche Übertragung auf ein anderes Konto ist aus Buchhaltungsgründen gesperrt — lege neue Kampagnen stattdessen direkt im Kundenkonto über „+ Kampagne anlegen“ an.`,
          },
          { status: 409 },
        );
      }
    } catch (err: unknown) {
      if ((err as { code?: string })?.code !== '42P01') throw err;
    }
  }

  if (campStatus !== 'draft' && !isFreeDirectFixed) {
    return NextResponse.json(
      {
        success: false,
        code: 'transfer_blocked_status',
        error:
          'Nur Entwürfe (oder kostenlose Direkt-Fixpreis-Kampagnen ohne Wallet-Buchung) können nachträglich übertragen werden. Lege aktive Wallet-Kampagnen bitte direkt über „+ Kampagne anlegen“ im Kundenkonto an.',
      },
      { status: 409 },
    );
  }

  await sql.query(
    `UPDATE brand_campaigns
     SET brand_id = $2, updated_at = now()
     WHERE id = $1`,
    [campId, targetBrand.id],
  );

  try {
    await sql.query(
      `UPDATE funnel_events SET brand_id = $2 WHERE campaign_id = $1`,
      [campId, targetBrand.id],
    );
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code !== '42P01' && code !== '42703') throw err;
  }

  return NextResponse.json({
    success: true,
    transferredNow: true,
    campaignPublicId: String(camp.public_id),
    targetBrand: {
      id: String(targetBrand.id),
      email: String(targetBrand.email),
      companyName: String(targetBrand.company_name || ''),
      contactName: String(targetBrand.contact_name || ''),
    },
  });
}
