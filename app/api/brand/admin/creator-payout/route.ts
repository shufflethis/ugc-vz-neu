import { NextRequest, NextResponse } from 'next/server';
import { Resend } from 'resend';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { BRAND_SESSION_COOKIE, isTrustedSameOrigin, verifyBrandSession } from '@/app/lib/brand-session';
import { getBrandAccount } from '@/app/lib/brand-workspace';
import { isBrandSuperAdminAccount } from '@/app/lib/brand-superadmin';
import { recordManualAdminCreatorPayout } from '@/app/lib/payments-ledger';
import { issueCreditNoteForPayout } from '@/app/lib/credit-note-generator';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Team-Admin-Route: Verbucht eine manuelle SEPA-Auszahlung an einen Creator
 * (Fallback zu Stripe Connect, z. B. bei Agentur-Rechnungskunden), erzeugt
 * sofort die rechtssichere Gutschrift (GS-YYYY-NNNNNN · PDF + ZUGFeRD-XML)
 * und sendet sie dem Creator per E-Mail.
 * Erzwingt weiterhin vollstaendige DAC7- & § 14 Abs. 2 UStG Steuerdaten!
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
    return NextResponse.json({ success: false, error: 'Datenbank nicht konfiguriert.' }, { status: 503 });
  }

  const sql = getDatabase();
  const actingBrand = await getBrandAccount(sql, sessionBrandId);
  if (!isBrandSuperAdminAccount(actingBrand)) {
    return NextResponse.json({ success: false, error: 'Kein Admin-Zugriff.' }, { status: 403 });
  }

  let body: {
    creatorId?: unknown;
    amountCents?: unknown;
    amountEur?: unknown;
    bankReference?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Ungültige Anfrage.' }, { status: 400 });
  }

  const creatorId = String(body.creatorId || '').trim();
  const bankReference = String(body.bankReference || '').trim();
  const rawCents =
    typeof body.amountCents === 'number' && Number.isFinite(body.amountCents)
      ? Math.round(body.amountCents)
      : typeof body.amountEur === 'number' && Number.isFinite(body.amountEur)
        ? Math.round(body.amountEur * 100)
        : NaN;

  if (!creatorId) {
    return NextResponse.json({ success: false, error: 'creatorId erforderlich.' }, { status: 400 });
  }
  if (!Number.isInteger(rawCents) || rawCents < 100) {
    return NextResponse.json(
      { success: false, error: 'Bitte gib einen Auszahlungsbetrag von mindestens 1,00 € an.' },
      { status: 400 },
    );
  }
  if (!bankReference) {
    return NextResponse.json(
      { success: false, error: 'Bitte gib eine eindeutige SEPA-Überweisungsreferenz an.' },
      { status: 400 },
    );
  }

  try {
    const manual = await recordManualAdminCreatorPayout(sql, {
      creatorId,
      amountCents: rawCents,
      bankReference,
      processedByEmail: actingBrand!.email,
    });

    const creditNote = await issueCreditNoteForPayout(sql, {
      payoutId: manual.payoutId,
      creatorId,
      amountCents: manual.preview.amountCents,
      taxProfile: manual.taxProfile,
    });

    let emailSent = false;
    if (process.env.RESEND_API_KEY) {
      const [contact] = (await sql.query(
        `SELECT email FROM creator_private_contacts WHERE creator_id = $1 LIMIT 1`,
        [creatorId],
      )) as unknown as Array<{ email?: string }>;
      if (contact?.email) {
        const resend = new Resend(process.env.RESEND_API_KEY);
        const payoutGrossLabel = (creditNote.tax.grossCents / 100).toLocaleString('de-DE', {
          minimumFractionDigits: 2,
        });
        const vatSuffix = creditNote.tax.vatCents > 0 ? ' (inkl. 19 % USt.)' : '';
        await resend.emails
          .send({
            from: process.env.RESEND_FROM || 'UGC VZ <hi@ugc-vz.de>',
            to: String(contact.email),
            subject: `Deine UGC VZ Gutschrift ${creditNote.number}`,
            text: `Hallo ${manual.taxProfile.legalName},\n\ndeine Auszahlung über ${payoutGrossLabel} €${vatSuffix} wurde per SEPA-Überweisung (Referenz: ${bankReference}) veranlasst. Im Anhang findest du deine steuerkonforme Gutschrift ${creditNote.number} (PDF inkl. ZUGFeRD-XML) — sie steht außerdem jederzeit unter https://ugc-vz.de/konto bereit.\n\nViele Grüße\nUGC VZ`,
            attachments: [
              {
                filename: `${creditNote.number}.pdf`,
                content: Buffer.from(creditNote.pdfBytes).toString('base64'),
              },
            ],
          })
          .then(() => {
            emailSent = true;
          })
          .catch(() => {});
      }
    }

    return NextResponse.json({
      success: true,
      payoutId: manual.payoutId,
      preview: manual.preview,
      creditNote: {
        id: creditNote.id,
        number: creditNote.number,
        netCents: creditNote.tax.netCents,
        vatCents: creditNote.tax.vatCents,
        grossCents: creditNote.tax.grossCents,
      },
      emailSent,
    });
  } catch (err: unknown) {
    const pgCode = (err as { code?: string })?.code;
    if (pgCode === '42P01') {
      return NextResponse.json(
        { success: false, error: 'Payment-Tabellen sind noch nicht migriert.' },
        { status: 503 },
      );
    }
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Manuelle Creator-Auszahlung fehlgeschlagen.',
      },
      { status: 400 },
    );
  }
}
