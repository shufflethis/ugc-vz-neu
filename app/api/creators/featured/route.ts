import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { restRateLimit } from '@/app/lib/rest-v1';
import { classifyCreatorProfileCategories } from '@/app/lib/creator-taxonomy';
import {
  cleanCreatorCity,
  normalizeCreatorDisplayName,
  normalizeCreatorPrice,
} from '@/app/lib/creator-display';
import type { SearchCreator } from '@/app/lib/creator-public';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** A small public preview. No search model, private contacts, or mail calls. */
export async function GET(request: NextRequest) {
  const { limited, headers } = restRateLimit(request, 1);
  if (limited) return limited;
  if (!isDatabaseConfigured()) return NextResponse.json({ creators: [] }, { status: 503 });

  try {
    const sql = getDatabase();
    const rows = await sql.query(`
      SELECT public_id, display_name, stage_name, city, topics,
             industries, special_traits, preferred_content, rate_text,
             reach_text, total_reach, networks, social_links, contact_reachable
      FROM creator_search_public
      WHERE has_social_avatar = true
        AND NULLIF(TRIM(portfolio_links), '') IS NOT NULL
      ORDER BY contact_reachable DESC,
               profile_quality_score DESC NULLS LAST,
               (NULLIF(TRIM(rate_text), '') IS NOT NULL) DESC,
               public_id
      LIMIT 3
    `);
    // Explicit allowlist: never serialize a database row directly.
    const creators: SearchCreator[] = rows.map((row) => {
      const socialLinks = String(row.social_links || '')
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const networks = Array.isArray(row.networks) ? row.networks.map(String) : [];
      const classified = classifyCreatorProfileCategories({
        topics: String(row.topics || ''),
        industries: String(row.industries || ''),
        specialTraits: String(row.special_traits || ''),
        preferredContent: String(row.preferred_content || ''),
      });
      return {
        id: String(row.public_id),
        name: normalizeCreatorDisplayName({
          displayName: row.display_name ? String(row.display_name) : null,
          stageName: row.stage_name ? String(row.stage_name) : null,
          networks: socialLinks.length ? socialLinks : networks,
        }),
        image: `/api/avatar/${row.public_id}`,
        city: cleanCreatorCity(row.city ? String(row.city) : null),
        topics: String(row.topics || ''),
        preferredContent: String(row.preferred_content || ''),
        primaryCategory: classified.primary,
        categories: classified.categories.map((c) => c.label),
        priceRange: normalizeCreatorPrice(row.rate_text ? String(row.rate_text) : null),
        reach: String(row.reach_text || ''),
        totalReach: Math.max(0, Number(row.total_reach) || 0),
        networks,
        contactReachable: Boolean(row.contact_reachable),
      };
    });
    return NextResponse.json({ creators }, { headers: { ...headers, 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Featured creators unavailable', error instanceof Error ? error.message : 'unknown');
    return NextResponse.json({ creators: [] }, { status: 503 });
  }
}
