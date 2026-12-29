// POST /api/v1/estimate - Live-Budget- und Gebuehrenrechner.
// REST-Spiegel des MCP-Tools estimate_campaign_cost.
// OpenAPI: /openapi.json, operationId estimateCampaignCost.
import { NextRequest, NextResponse } from 'next/server';
import { estimateCampaignCost } from '@/app/lib/agent-pricing-estimator';
import { serverError } from '@/app/lib/api-problem';
import { restRateLimit, toolSchema, zodProblem } from '@/app/lib/rest-v1';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const { limited, headers: rateHeaders } = restRateLimit(request, 1);
  if (limited) return limited;

  let rawBody: unknown = {};
  try {
    const text = await request.text();
    rawBody = text.trim() ? JSON.parse(text) : {};
  } catch {
    return zodProblem(toolSchema('estimate_campaign_cost').safeParse(null).error!);
  }

  const parsed = toolSchema('estimate_campaign_cost').safeParse(rawBody);
  if (!parsed.success) {
    return zodProblem(parsed.error);
  }

  const args = parsed.data as Record<string, any>;
  try {
    const result = await estimateCampaignCost({
      mode: args.mode,
      videoCount: args.video_count,
      format: args.format,
      usageRights: args.usage_rights,
      experience: args.experience,
      extraHooks: args.extra_hooks,
      includeRawFiles: args.include_raw_files,
      includeWhitelisting: args.include_whitelisting,
      niche: args.niche,
      budgetEur: args.budget_eur,
      pricePerVideoEur: args.price_per_video_eur,
      tkpEur: args.tkp_eur,
      targetViews: args.target_views,
      affiliateEnabled: args.affiliate_enabled,
      billingCountry: args.billing_country,
      hasEuVatId: args.has_eu_vat_id,
      paymentMethod: args.payment_method,
    });
    return NextResponse.json(result, {
      headers: {
        ...rateHeaders,
        'Cache-Control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=3600',
      },
    });
  } catch (error) {
    console.error('REST v1 estimate failed', error instanceof Error ? error.message : 'unknown');
    return serverError('Die Kostenkalkulation ist voruebergehend nicht abrufbar.', 'estimate_unavailable');
  }
}
