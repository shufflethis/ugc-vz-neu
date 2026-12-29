import { NextRequest, NextResponse } from 'next/server';
import { IncomingWebhook } from '@slack/webhook';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { BRAND_SESSION_COOKIE, isTrustedSameOrigin, verifyBrandSession } from '@/app/lib/brand-session';
import { buildBrandLoginEmail } from '@/app/lib/brand-login-email';
import { dispatchPendingCampaignInvitations } from '@/app/lib/campaign-invitations';
import { AUTH_ERROR_PROVIDER_UNAVAILABLE, sendTransactionalAuthEmail } from '@/app/lib/auth-delivery';
import { FREEMAIL_REJECTION_MESSAGE, isFreeEmailAddress } from '@/app/lib/business-email';
import {
  cleanMultiline,
  cleanText,
  createBrandCampaign,
  createBrandLoginChallenge,
  getBrandAccount,
  sanitizeCampaignPlatforms,
  toPositiveIntOrNull,
  upsertBrandAccount,
  validateCampaignBusinessRules,
  type AffiliateType,
  type CampaignStatus,
  type CampaignVisibility,
  type CompensationModel,
} from '@/app/lib/brand-workspace';
import {
  CAMPAIGN_FLAT_FEE_EUR,
  campaignRequiresBudgetReservation,
  STANDARD_BRAND_FEE_BPS,
} from '@/app/lib/platform-pricing';
import { detectHighRiskKeywords, isHighRiskCategory } from '@/app/lib/high-risk-compliance';
import { reserveCampaignBudget } from '@/app/lib/payments-ledger';
import {
  linkCampaignToFunnel,
  normalizeFunnelId,
  normalizeSearchLogId,
  recordBudgetReservedFunnelStage,
} from '@/app/lib/funnel-tracking';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

/**
 * Nahtloser Uebergang von der offenen Suche in den Brand-Workspace:
 * - Ist die Brand schon eingeloggt: legt die Kampagne direkt an und leitet in /brand/kampagnen/[publicId].
 * - Ist die Brand noch nicht eingeloggt: legt Konto + Kampagne + Creator-Einladungen an und schickt
 *   den Magic-Link direkt in die fertige Kampagne (kein Datenverlust, kein Passwort-Abbruch).
 */
export async function POST(request: NextRequest) {
  if (!isTrustedSameOrigin(request)) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ success: false, error: 'Datenbank gerade nicht verfügbar.' }, { status: 503 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Ungültige Anfrage.' }, { status: 400 });
  }

  if (cleanText(body.website, 200)) {
    return NextResponse.json({ success: false, error: 'Ungültige Anfrage.' }, { status: 400 });
  }

  const sql = getDatabase();
  const sessionBrandId = verifyBrandSession(request.cookies.get(BRAND_SESSION_COOKIE)?.value);

  try {
    let brand = sessionBrandId ? await getBrandAccount(sql, sessionBrandId) : null;
    const authenticated = Boolean(brand);

    if (!brand) {
      const email = cleanText(body.email, 254).toLowerCase();
      const name = cleanText(body.name, 120);
      if (!name) {
        return NextResponse.json({ success: false, error: 'Bitte gib deinen Namen an.' }, { status: 400 });
      }
      if (!emailRegex.test(email)) {
        return NextResponse.json({ success: false, error: 'Bitte gib eine gültige geschäftliche E-Mail-Adresse an.' }, { status: 400 });
      }
      if (isFreeEmailAddress(email)) {
        return NextResponse.json(
          { success: false, code: 'freemail_not_allowed', error: FREEMAIL_REJECTION_MESSAGE },
          { status: 400 },
        );
      }
      brand = await upsertBrandAccount(sql, {
        email,
        contactName: name,
        companyName: cleanText(body.company, 140) || name,
        industryCategory: cleanText(body.industryCategory, 40) || undefined,
      });
    }

    const title = cleanText(body.title, 140)
      || cleanText(body.searchQuery, 90)
      || `UGC-Kampagne (${brand.companyName || brand.contactName || 'Brand'})`;

    const creatorPublicIds = Array.isArray(body.creatorIds)
      ? body.creatorIds.map((id) => cleanText(id, 40)).filter(Boolean)
      : [];

    const visibility: CampaignVisibility = body.visibility === 'invite_only' ? 'invite_only' : 'open';
    const compensationModel: CompensationModel = ['fixed', 'tkp', 'hybrid', 'affiliate', 'retainer', 'barter'].includes(String(body.compensationModel))
      ? (body.compensationModel as CompensationModel)
      : 'fixed';
    const affiliateEnabled = compensationModel === 'affiliate' || Boolean(body.affiliateEnabled);
    const affiliateType: AffiliateType = body.affiliateType === 'fixed_per_sale' ? 'fixed_per_sale' : 'percent';
    const affiliateRateBps = toPositiveIntOrNull(body.affiliateRateBps, 8000);
    const affiliateFixedCents = toPositiveIntOrNull(body.affiliateFixedCents, 500_000);
    const affiliateTargetUrl = cleanText(body.affiliateTargetUrl, 400);
    const retainerMonthlyEur = toPositiveIntOrNull(body.retainerMonthlyEur, 100_000);
    const retainerVideosPerMonth = toPositiveIntOrNull(body.retainerVideosPerMonth, 200);
    const retainerMinMonths = toPositiveIntOrNull(body.retainerMinMonths, 36);
    const retainerPerks = cleanText(body.retainerPerks, 300);
    const brandDisplayName = cleanText(body.company, 120) || brand.companyName || brand.contactName || 'Brand';
    const description = cleanMultiline(body.description || body.message, 3000);
    const niche = cleanText(body.niche, 80);
    const platforms = sanitizeCampaignPlatforms(
      Array.isArray(body.platforms) ? body.platforms : ['tiktok', 'instagram'],
    );
    const detectedHighRisk = detectHighRiskKeywords(title, brandDisplayName, niche, description, retainerPerks);
    const requiresHighRiskBilling =
      brand.billingTier === 'high_risk_custom'
      || isHighRiskCategory(brand.industryCategory)
      || detectedHighRisk.flagged;
    const rawBudgetEur = toPositiveIntOrNull(body.totalBudgetEur, 1_000_000);
    const totalBudgetEur =
      rawBudgetEur ?? (['affiliate', 'barter'].includes(compensationModel) ? CAMPAIGN_FLAT_FEE_EUR : null);
    const rulesCheck = validateCampaignBusinessRules({
      compensationModel,
      totalBudgetEur,
      platforms,
      affiliateEnabled,
      requiresHighRiskBilling,
    });
    if (!rulesCheck.ok) {
      return NextResponse.json({ success: false, error: rulesCheck.error }, { status: 400 });
    }

    const budgetPerVideoEur = toPositiveIntOrNull(body.budgetPerVideoEur, 50_000);
    const tkpEurCents = toPositiveIntOrNull(body.tkpEurCents, 50_000);
    const deliverables = cleanText(body.deliverables, 240);

    const requiresBudgetReservation = campaignRequiresBudgetReservation({
      compensationModel,
      affiliateEnabled,
      requiresHighRiskBilling,
    });

    // Sicherheit & Zahlungs-Invariante:
    // - Nicht authentifizierte / unbestaetigte Marken erstellen IMMER zuerst einen 'draft' ohne Creator-Einladungen.
    // - Reine Festpreis-Videos (ohne Affiliate & ohne High-Risk) starten fuer verifizierte Marken kostenlos (0 % Fee).
    // - Alle anderen Modelle (Views, Hybrid, Retainer, Affiliate, Barter, Festpreis+Affiliate, High-Risk) starten erst nach Wallet-Reservierung (mind. 149 EUR Netzwerk-Fee).
    const canStartImmediatelyWithoutBudget =
      authenticated && Boolean(brand.emailVerifiedAt) && !requiresBudgetReservation;
    const created = await createBrandCampaign(sql, brand, {
      title,
      brandDisplayName,
      description,
      niche,
      platforms,
      deliverables,
      compensationModel,
      budgetPerVideoEur,
      totalBudgetEur,
      tkpEurCents,
      affiliateEnabled,
      affiliateType,
      affiliateRateBps,
      affiliateFixedCents,
      affiliateTargetUrl,
      retainerMonthlyEur,
      retainerVideosPerMonth,
      retainerMinMonths,
      retainerPerks,
      requiresProductChoice: Boolean(body.requiresProductChoice),
      productChoicePrompt: cleanText(body.productChoicePrompt, 240),
      discountCode: cleanText(body.discountCode, 160),
      usageRights: cleanText(body.usageRights, 160),
      deadline: cleanText(body.deadline, 120),
      visibility,
      initialStatus: canStartImmediatelyWithoutBudget ? 'active' : 'draft',
      creatorPublicIds,
    });

    let effectiveStatus: CampaignStatus = created.status;
    let budgetReserved = false;
    let reservationError: string | null = null;

    const funnel = await linkCampaignToFunnel(sql, {
      campaignId: created.id,
      campaignPublicId: created.publicId,
      brandId: brand.id,
      searchLogId: normalizeSearchLogId(body.searchLogId),
      funnelId: normalizeFunnelId(body.funnelId),
      compensationModel,
      totalBudgetEur,
      invitedCount: created.invitedCount,
      sourceSurface: 'creator_popup',
    });

    if (authenticated && brand.emailVerifiedAt && requiresBudgetReservation && totalBudgetEur) {
      let feeBps = STANDARD_BRAND_FEE_BPS;
      try {
        const [feeRow] = (await sql.query(
          `SELECT platform_fee_bps FROM brand_campaigns WHERE id = $1 LIMIT 1`,
          [created.id],
        )) as unknown as Array<{ platform_fee_bps?: number | null }>;
        if (feeRow?.platform_fee_bps != null) feeBps = Number(feeRow.platform_fee_bps);
      } catch {
        // Fallback auf Standard-Gebuehr
      }

      try {
        await reserveCampaignBudget(sql, {
          brandId: brand.id,
          campaignId: created.id,
          budgetCapCents: totalBudgetEur * 100,
          platformFeeBps: feeBps,
        });
        await sql.query(
          `UPDATE brand_campaigns SET status = 'active', updated_at = now() WHERE id = $1`,
          [created.id],
        );
        effectiveStatus = 'active';
        budgetReserved = true;
        await recordBudgetReservedFunnelStage(sql, {
          brandId: brand.id,
          campaignId: created.id,
          campaignPublicId: created.publicId,
          budgetCapCents: totalBudgetEur * 100,
          platformFeeBps: feeBps,
        });
      } catch (resErr) {
        reservationError = resErr instanceof Error ? resErr.message : 'Budget-Reservierung ausstehend.';
      }
    }

    // Creator-Einladungs-Benachrichtigungen werden AUSSCHLIESSLICH nach E-Mail-Verifizierung & Aktivierung versendet
    if (effectiveStatus === 'active' && created.invitedCount > 0) {
      await dispatchPendingCampaignInvitations(sql, created.id);
    }

    const campaignPath = `/brand/kampagnen/${created.publicId}`;

    if (process.env.SLACK_WEBHOOK_URL) {
      try {
        const webhook = new IncomingWebhook(process.env.SLACK_WEBHOOK_URL);
        await webhook.send({
          text: `🚀 Neue Brand-Kampagne ${created.publicId} [${effectiveStatus}]: ${title} (${brand.companyName || brand.email}) · ${created.invitedCount} vorgemerkt/eingeladen · ${visibility === 'open' ? 'Offen ausgeschrieben' : 'Nur Einladung'}`,
        });
      } catch (slackErr) {
        console.error('Brand campaign Slack ping failed', slackErr instanceof Error ? slackErr.message : 'unknown');
      }
    }

    if (authenticated) {
      return NextResponse.json({
        success: true,
        authenticated: true,
        campaignPublicId: created.publicId,
        campaignStatus: effectiveStatus,
        funnelId: funnel.funnelId,
        budgetReserved,
        reservationRequired: requiresBudgetReservation && !budgetReserved,
        reservationError,
        invitedCount: created.invitedCount,
        redirectTo: campaignPath,
      });
    }

    const { token, otpCode } = await createBrandLoginChallenge(sql, brand.id, brand.email, campaignPath);
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || request.nextUrl.origin;
    const loginUrl = new URL('/brand/verify', baseUrl);
    loginUrl.searchParams.set('token', token);

    const emailPayload = buildBrandLoginEmail({
      name: brand.contactName,
      company: brand.companyName,
      loginUrl: loginUrl.toString(),
      otpCode,
      campaignTitle: title,
      invitedCount: created.invitedCount,
      isDraft: effectiveStatus === 'draft',
    });

    const delivery = await sendTransactionalAuthEmail({
      flow: 'brand_campaign',
      message: {
        to: brand.email,
        subject: emailPayload.subject,
        html: emailPayload.html,
        text: emailPayload.text,
        tags: [
          { name: 'category', value: 'brand_campaign_login' },
          { name: 'audience', value: 'brand' },
        ],
      },
    });

    if (!delivery.ok) {
      return NextResponse.json(
        { success: false, error: delivery.userMessage || AUTH_ERROR_PROVIDER_UNAVAILABLE },
        {
          status: delivery.status,
          ...(delivery.retryAfterSec ? { headers: { 'Retry-After': String(delivery.retryAfterSec) } } : {}),
        },
      );
    }

    return NextResponse.json({
      success: true,
      authenticated: false,
      campaignPublicId: created.publicId,
      invitedCount: created.invitedCount,
      message: 'Kampagne angelegt! Wir haben dir den direkten Zugangslink zu deinem Marken-Konto per E-Mail geschickt.',
    });
  } catch (error) {
    console.error('start-campaign failed', error instanceof Error ? error.message : 'unknown');
    return NextResponse.json({ success: false, error: 'Kampagne konnte nicht erstellt werden.' }, { status: 500 });
  }
}
