import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { BRAND_SESSION_COOKIE, verifyBrandSession } from '@/app/lib/brand-session';
import { cleanText, getBrandCampaignDetail } from '@/app/lib/brand-workspace';
import { resolveCampaignOwnerBrandId } from '@/app/lib/brand-superadmin';
import { generateCampaignCostSummaryPdf } from '@/app/lib/credit-note-generator';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const COMP_MODEL_LABELS: Record<string, string> = {
  tkp: 'Pay-per-View (Preis pro 1.000 Views)',
  fixed: 'Einzelvideo zum Festpreis',
  retainer: 'Core-Creator Retainer (Monatlich)',
  hybrid: 'Hybrid (Fixpreis + Views)',
  affiliate: 'Affiliate / Kickback',
  barter: 'Produkt / Barter',
};

function fmtEurDe(cents: number): string {
  return `${(cents / 100).toLocaleString('de-DE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} EUR`;
}

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const sessionBrandId = verifyBrandSession(request.cookies.get(BRAND_SESSION_COOKIE)?.value);
  if (!sessionBrandId) {
    return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ success: false, error: 'Datenbank nicht verfügbar.' }, { status: 503 });
  }

  const sql = getDatabase();
  const publicId = cleanText(params.id, 30);
  const access = await resolveCampaignOwnerBrandId(sql, sessionBrandId, publicId);
  if (!access) {
    return NextResponse.json({ success: false, error: 'Kampagne nicht gefunden.' }, { status: 404 });
  }

  const detail = await getBrandCampaignDetail(sql, access.ownerBrandId, publicId);
  if (!detail) {
    return NextResponse.json({ success: false, error: 'Kampagne nicht gefunden.' }, { status: 404 });
  }

  const billing = detail.billingSummary;
  if (!billing || billing.budgetCapCents <= 0) {
    return NextResponse.json(
      { success: false, error: 'Für diese Kampagne ist keine Budget-Obergrenze hinterlegt.' },
      { status: 400 },
    );
  }

  const { campaign, reservation } = detail;
  const rateParts: string[] = [];
  if (campaign.tkpEurCents) rateParts.push(`${fmtEurDe(campaign.tkpEurCents)} / 1.000 Views`);
  if (campaign.budgetPerVideoEur) rateParts.push(`${campaign.budgetPerVideoEur.toLocaleString('de-DE')} EUR / Video`);
  if (campaign.retainerMonthlyEur) rateParts.push(`${campaign.retainerMonthlyEur.toLocaleString('de-DE')} EUR / Monat`);

  const maxCreatorLabel = campaign.maxPayoutPerCreatorCents
    ? fmtEurDe(campaign.maxPayoutPerCreatorCents)
    : undefined;

  const periodParts: string[] = [];
  if (campaign.deadline) periodParts.push(campaign.deadline);
  if (campaign.countingEndsAt) {
    try {
      const formatted = new Intl.DateTimeFormat('de-DE', {
        timeZone: 'Europe/Berlin',
        dateStyle: 'medium',
      }).format(new Date(campaign.countingEndsAt));
      periodParts.push(`Views zählen bis ${formatted}`);
    } catch {
      // ignore invalid date
    }
  }

  try {
    const pdfBytes = await generateCampaignCostSummaryPdf({
      campaignPublicId: campaign.publicId,
      campaignTitle: campaign.title,
      compensationModelLabel: COMP_MODEL_LABELS[campaign.compensationModel] || campaign.compensationModel,
      rateSummary: rateParts.join(' + ') || undefined,
      maxPayoutPerCreatorLabel: maxCreatorLabel,
      periodLabel: periodParts.join(' · ') || undefined,
      issuedAtIso: new Date().toISOString(),
      brandCompany: billing.billingCompany || campaign.brandDisplayName,
      brandEmail: billing.billingEmail,
      brandAddress: billing.billingAddress || undefined,
      brandCountry: billing.billingCountry,
      brandVatId: billing.billingVatId || undefined,
      budgetCapCents: billing.budgetCapCents,
      platformFeeBps: billing.platformFeeBps,
      flatFeeCents: billing.flatFeeCents,
      flatFeeApplied: billing.flatFeeApplied,
      creatorPoolCapCents: billing.creatorPoolCapCents,
      platformFeeCapCents: billing.platformFeeCapCents,
      vatRateType: billing.vatRateType,
      vatCents: billing.vatCents,
      grossTotalCents: billing.grossTotalCents,
      reservationStatus: reservation ? reservation.status : 'draft',
      releasedCreatorCents: reservation?.releasedCreatorCents,
      releasedFeeCents: reservation?.releasedFeeCents,
    });

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="ugc-vz-kostenaufstellung-${publicId.toLowerCase()}.pdf"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (err) {
    console.error('Campaign cost summary PDF failed:', err instanceof Error ? err.message : 'unknown error');
    return NextResponse.json(
      { success: false, error: 'Kostenaufstellung konnte nicht erstellt werden.' },
      { status: 500 },
    );
  }
}
