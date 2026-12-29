import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { BRAND_SESSION_COOKIE, isTrustedSameOrigin, verifyBrandSession } from '@/app/lib/brand-session';
import {
  cleanMultiline,
  cleanText,
  getBrandAccount,
  getBrandCampaignDetail,
  parseCountingEndsAt,
  parseMaxPayoutPerCreatorCents,
  toPositiveIntOrNull,
} from '@/app/lib/brand-workspace';
import { dispatchPendingCampaignInvitations } from '@/app/lib/campaign-invitations';
import {
  CAMPAIGN_FLAT_FEE_EUR,
  calculateMinimumBudgetForCreatorPayoutCents,
  formatEuroFromCents,
  isFreeDirectFixedCampaign,
  STANDARD_BRAND_FEE_BPS,
} from '@/app/lib/platform-pricing';
import { reserveCampaignBudget, splitBudgetCapCents } from '@/app/lib/payments-ledger';
import { recordBudgetReservedFunnelStage } from '@/app/lib/funnel-tracking';
import { resolveCampaignOwnerBrandId } from '@/app/lib/brand-superadmin';
import { sanitizeBrandLogoUrl } from '@/app/lib/brand-logo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const sessionBrandId = verifyBrandSession(request.cookies.get(BRAND_SESSION_COOKIE)?.value);
  if (!sessionBrandId) return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  if (!isDatabaseConfigured()) return NextResponse.json({ success: false, error: 'Datenbank nicht verfügbar.' }, { status: 503 });

  const sql = getDatabase();
  const publicId = cleanText(params.id, 30);
  const access = await resolveCampaignOwnerBrandId(sql, sessionBrandId, publicId);
  if (!access) return NextResponse.json({ success: false, error: 'Kampagne nicht gefunden.' }, { status: 404 });

  const detail = await getBrandCampaignDetail(sql, access.ownerBrandId, publicId);
  if (!detail) return NextResponse.json({ success: false, error: 'Kampagne nicht gefunden.' }, { status: 404 });

  return NextResponse.json(
    {
      success: true,
      ...detail,
      ...(access.actingAsAdmin && access.ownerBrand ? { adminContext: access.ownerBrand } : {}),
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  if (!isTrustedSameOrigin(request)) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  const sessionBrandId = verifyBrandSession(request.cookies.get(BRAND_SESSION_COOKIE)?.value);
  if (!sessionBrandId) return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  if (!isDatabaseConfigured()) return NextResponse.json({ success: false, error: 'Datenbank nicht verfügbar.' }, { status: 503 });

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Ungültige Anfrage.' }, { status: 400 });
  }

  const sql = getDatabase();
  const publicId = cleanText(params.id, 30);
  const access = await resolveCampaignOwnerBrandId(sql, sessionBrandId, publicId);
  if (!access) return NextResponse.json({ success: false, error: 'Kampagne nicht gefunden.' }, { status: 404 });
  const brandId = access.ownerBrandId;

  let existing: any;
  let hasCapCutoffColumns = true;
  try {
    const [row] = (await sql.query(
      `SELECT id, title, description, visibility, status, deliverables, usage_rights, deadline,
              compensation_model, platform_fee_bps, affiliate_enabled, requires_high_risk_billing,
              budget_per_video_eur, total_budget_eur, tkp_eur_cents, max_payout_per_creator_cents,
              counting_ends_at, requires_product_choice, product_choice_prompt, discount_code
       FROM brand_campaigns WHERE brand_id = $1 AND public_id = $2 LIMIT 1`,
      [brandId, publicId],
    )) as unknown as Array<any>;
    existing = row;
  } catch (err: any) {
    if (err?.code !== '42703') throw err;
    hasCapCutoffColumns = false;
    const [row] = (await sql.query(
      `SELECT id, title, description, visibility, status, deliverables, usage_rights, deadline,
              compensation_model, budget_per_video_eur,
              total_budget_eur, tkp_eur_cents, requires_product_choice, product_choice_prompt, discount_code
       FROM brand_campaigns WHERE brand_id = $1 AND public_id = $2 LIMIT 1`,
      [brandId, publicId],
    )) as unknown as Array<any>;
    existing = row;
  }
  if (!existing) return NextResponse.json({ success: false, error: 'Kampagne nicht gefunden.' }, { status: 404 });

  const ALLOWED_COMP_MODELS = new Set(['fixed', 'tkp', 'hybrid', 'affiliate', 'retainer', 'barter']);
  const currentCompModel = String(existing.compensation_model || 'fixed');
  const requestedCompModel =
    body.compensationModel !== undefined && ALLOWED_COMP_MODELS.has(String(body.compensationModel))
      ? String(body.compensationModel)
      : currentCompModel;

  if (requestedCompModel !== currentCompModel && String(existing.status) !== 'draft') {
    const wasFreeFixed = isFreeDirectFixedCampaign({
      compensationModel: currentCompModel,
      affiliateEnabled: Boolean(existing.affiliate_enabled),
      requiresHighRiskBilling: Boolean(existing.requires_high_risk_billing),
    });
    const willBeFreeFixed = isFreeDirectFixedCampaign({
      compensationModel: requestedCompModel,
      affiliateEnabled: Boolean(existing.affiliate_enabled),
      requiresHighRiskBilling: Boolean(existing.requires_high_risk_billing),
    });
    if (wasFreeFixed !== willBeFreeFixed) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Ein Wechsel zwischen kostenloser Direkt-Festpreis-Kampagne (0 €) und Wallet-Modell (z. B. Hybrid / Pay-per-View) ist nur im Entwurf möglich.',
        },
        { status: 400 },
      );
    }
  }
  const nextCompensationModel = requestedCompModel;

  const nextStatus = ['draft', 'active', 'paused', 'completed'].includes(String(body.status))
    ? String(body.status)
    : String(existing.status);
  const nextVisibility = ['open', 'invite_only'].includes(String(body.visibility))
    ? String(body.visibility)
    : String(existing.visibility);
  const nextTitle = body.title !== undefined ? cleanText(body.title, 140) || String(existing.title) : String(existing.title);
  const nextDescription = body.description !== undefined ? cleanMultiline(body.description, 3000) : String(existing.description || '');
  const nextDeliverables = body.deliverables !== undefined ? cleanText(body.deliverables, 240) : String(existing.deliverables || '');
  const nextRights = body.usageRights !== undefined ? cleanText(body.usageRights, 160) : String(existing.usage_rights || '');
  const nextDeadline = body.deadline !== undefined ? cleanText(body.deadline, 120) : String(existing.deadline || '');
  const nextBudgetPerVideo = body.budgetPerVideoEur !== undefined
    ? (body.budgetPerVideoEur === null || body.budgetPerVideoEur === '' || Number(body.budgetPerVideoEur) === 0
        ? null
        : toPositiveIntOrNull(body.budgetPerVideoEur, 50_000))
    : (existing.budget_per_video_eur ?? null);
  const nextBudget = body.totalBudgetEur !== undefined
    ? toPositiveIntOrNull(body.totalBudgetEur, 1_000_000)
    : existing.total_budget_eur;
  const nextTkp = body.tkpEurCents !== undefined
    ? (body.tkpEurCents === null || body.tkpEurCents === '' || Number(body.tkpEurCents) === 0
        ? null
        : toPositiveIntOrNull(body.tkpEurCents, 50_000))
    : existing.tkp_eur_cents;
  const nextMaxCreatorCap =
    body.maxPayoutPerCreatorCents !== undefined || body.maxPayoutPerCreatorEur !== undefined
      ? parseMaxPayoutPerCreatorCents({
          maxPayoutPerCreatorCents: body.maxPayoutPerCreatorCents,
          maxPayoutPerCreatorEur: body.maxPayoutPerCreatorEur,
        })
      : (existing.max_payout_per_creator_cents ?? null);
  const nextCountingEndsAt = body.countingEndsAt !== undefined
    ? parseCountingEndsAt(body.countingEndsAt)
    : (existing.counting_ends_at ? new Date(existing.counting_ends_at).toISOString() : null);
  const nextReqProduct = body.requiresProductChoice !== undefined
    ? Boolean(body.requiresProductChoice)
    : Boolean(existing.requires_product_choice);
  const nextProductPrompt = body.productChoicePrompt !== undefined
    ? cleanText(body.productChoicePrompt, 240)
    : String(existing.product_choice_prompt || '');
  const nextDiscountCode = body.discountCode !== undefined
    ? cleanText(body.discountCode, 160)
    : String(existing.discount_code || '');

  const activatingFromDraft = String(existing.status) === 'draft' && nextStatus === 'active';
  if (activatingFromDraft) {
    const actingBrand = await getBrandAccount(sql, sessionBrandId);
    if (!actingBrand?.emailVerifiedAt) {
      return NextResponse.json(
        { success: false, error: 'Bitte bestätige zuerst deine E-Mail-Adresse, bevor du die Kampagne aktivierst.' },
        { status: 403 },
      );
    }
    const compModel = nextCompensationModel;
    const isFreeFixed = isFreeDirectFixedCampaign({
      compensationModel: compModel,
      affiliateEnabled: Boolean(existing.affiliate_enabled),
      requiresHighRiskBilling: Boolean(existing.requires_high_risk_billing),
    });
    if (isFreeFixed) {
      if (existing.platform_fee_bps !== undefined && Number(existing.platform_fee_bps) !== 0) {
        try {
          await sql.query(
            `UPDATE brand_campaigns SET platform_fee_bps = 0, fee_promo_code = 'FREE_FIXED_DIRECT', updated_at = now() WHERE id = $1`,
            [existing.id],
          );
        } catch (feeErr: any) {
          if (feeErr?.code !== '42703') throw feeErr;
        }
      }
    } else {
      const isFlatDefaultModel = compModel === 'affiliate' || compModel === 'barter';
      const feeBps = existing.platform_fee_bps != null && Number(existing.platform_fee_bps) > 0
        ? Number(existing.platform_fee_bps)
        : STANDARD_BRAND_FEE_BPS;
      if (existing.platform_fee_bps !== undefined && Number(existing.platform_fee_bps) === 0) {
        try {
          await sql.query(
            `UPDATE brand_campaigns SET platform_fee_bps = $2, fee_promo_code = '', updated_at = now() WHERE id = $1`,
            [existing.id, feeBps],
          );
        } catch (feeErr: any) {
          if (feeErr?.code !== '42703') throw feeErr;
        }
      }
      const effectiveBudgetEur =
        nextBudget && Number(nextBudget) > 0
          ? Number(nextBudget)
          : isFlatDefaultModel
            ? CAMPAIGN_FLAT_FEE_EUR
            : 0;

      if (feeBps > 0 && effectiveBudgetEur <= 0) {
        return NextResponse.json(
          {
            success: false,
            code: 'budget_required',
            error: `Bitte hinterlege zuerst eine Budget-Obergrenze (mindestens ${CAMPAIGN_FLAT_FEE_EUR} € netto) und reserviere das Budget im Wallet.`,
          },
          { status: 400 },
        );
      }
      if (feeBps > 0 && effectiveBudgetEur > 0) {
        const budgetCapCents = Math.round(effectiveBudgetEur * 100);
        if (
          (compModel === 'fixed' || compModel === 'hybrid')
          && nextBudgetPerVideo
          && Number(nextBudgetPerVideo) > 0
        ) {
          const videoCents = Math.round(Number(nextBudgetPerVideo) * 100);
          const { creatorPoolCapCents } = splitBudgetCapCents(budgetCapCents, feeBps);
          if (creatorPoolCapCents < videoCents) {
            const minCents = calculateMinimumBudgetForCreatorPayoutCents(videoCents, feeBps);
            return NextResponse.json(
              {
                success: false,
                code: 'budget_underfunded',
                error: `Budget reicht nicht für 1 Video à ${Number(nextBudgetPerVideo)} € zzgl. 149 € Netzwerk-Fee. Mindestbudget: ${formatEuroFromCents(minCents)}.`,
              },
              { status: 400 },
            );
          }
        }
        if (effectiveBudgetEur < CAMPAIGN_FLAT_FEE_EUR) {
          return NextResponse.json(
            {
              success: false,
              code: 'budget_below_flat_fee',
              error: `Die einmalige Netzwerk-Fee pro Kampagne beträgt ${CAMPAIGN_FLAT_FEE_EUR} € netto (inkl. bis zu 1.000 € Volumen). Bitte hinterlege mindestens ${CAMPAIGN_FLAT_FEE_EUR} €.`,
            },
            { status: 400 },
          );
        }
        try {
          const reservation = await reserveCampaignBudget(sql, {
            brandId,
            campaignId: String(existing.id),
            budgetCapCents,
            platformFeeBps: feeBps,
          });
          await recordBudgetReservedFunnelStage(sql, {
            brandId,
            campaignId: String(existing.id),
            campaignPublicId: publicId,
            budgetCapCents: reservation.budgetCapCents,
            platformFeeBps: reservation.platformFeeBps,
          });
        } catch (resErr) {
          const pgCode = (resErr as { code?: string })?.code;
          if (pgCode !== '42P01') {
            const msg = resErr instanceof Error ? resErr.message : 'Bitte reserviere zuerst das Kampagnen-Budget.';
            return NextResponse.json({ success: false, code: 'insufficient_wallet_balance', error: msg }, { status: 402 });
          }
        }
      }
    }
  }

  if (hasCapCutoffColumns) {
    await sql.query(
      `UPDATE brand_campaigns
       SET title = $2, description = $3, visibility = $4, status = $5,
           deliverables = $6, usage_rights = $7, deadline = $8, total_budget_eur = $9,
           tkp_eur_cents = $10, max_payout_per_creator_cents = $11, counting_ends_at = $12::timestamptz,
           requires_product_choice = $13, product_choice_prompt = $14,
           discount_code = $15, compensation_model = $16, budget_per_video_eur = $17,
           updated_at = now()
       WHERE id = $1`,
      [
        existing.id,
        nextTitle,
        nextDescription,
        nextVisibility,
        nextStatus,
        nextDeliverables,
        nextRights,
        nextDeadline,
        nextBudget,
        nextTkp,
        nextMaxCreatorCap,
        nextCountingEndsAt,
        nextReqProduct,
        nextProductPrompt,
        nextDiscountCode,
        nextCompensationModel,
        nextBudgetPerVideo,
      ],
    );
  } else {
    await sql.query(
      `UPDATE brand_campaigns
       SET title = $2, description = $3, visibility = $4, status = $5,
           deliverables = $6, usage_rights = $7, deadline = $8, total_budget_eur = $9,
           tkp_eur_cents = $10, requires_product_choice = $11, product_choice_prompt = $12,
           discount_code = $13, compensation_model = $14, budget_per_video_eur = $15,
           updated_at = now()
       WHERE id = $1`,
      [
        existing.id,
        nextTitle,
        nextDescription,
        nextVisibility,
        nextStatus,
        nextDeliverables,
        nextRights,
        nextDeadline,
        nextBudget,
        nextTkp,
        nextReqProduct,
        nextProductPrompt,
        nextDiscountCode,
        nextCompensationModel,
        nextBudgetPerVideo,
      ],
    );
  }

  if (body.brandLogoUrl !== undefined) {
    const cleanLogoUrl = sanitizeBrandLogoUrl(body.brandLogoUrl);
    if (String(body.brandLogoUrl || '').trim() && !cleanLogoUrl) {
      return NextResponse.json(
        { success: false, error: 'Bitte gib eine gültige Bild-URL (https://…) für das Brand-Logo ein.' },
        { status: 400 },
      );
    }
    try {
      await sql.query(
        `UPDATE brand_campaigns SET brand_logo_url = $2, updated_at = now() WHERE id = $1`,
        [existing.id, cleanLogoUrl],
      );
    } catch (logoErr: any) {
      if (logoErr?.code === '42703') {
        return NextResponse.json(
          {
            success: false,
            error: 'Logo-Spalte noch nicht migriert (Migration 037 ausführen). Bis dahin wird das Logo automatisch über die Website-Domain geladen.',
          },
          { status: 503 },
        );
      }
      throw logoErr;
    }
  }

  if (activatingFromDraft) {
    await dispatchPendingCampaignInvitations(sql, String(existing.id));
  }

  const detail = await getBrandCampaignDetail(sql, brandId, publicId);
  return NextResponse.json({ success: true, ...detail });
}
