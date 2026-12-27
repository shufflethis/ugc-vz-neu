/**
 * 3-Tier Internal Link Pyramid Audit & Regression Test Suite fuer ugc-vz.de.
 *
 * Prueft deterministisch ueber alle veroeffentlichten /wissen-Artikel und Tier-1/Tier-2-Seiten:
 * 1. Alle Tier-1- und Tier-2-Zielrouten existieren real im App-Router / Nischen- / Vergleichs-Index.
 * 2. Sichtbarer Klartext aller 65 Artikel bleibt nach Inline-Link-Injektion 100 % unveraendert.
 * 3. Keine verschachtelten <a>-Tags, keine Links in <h1>-<h6>, <code>, <pre>, <script>, <button>, <th>.
 * 4. Keine Self-Links, keine doppelten Inline-Ziele pro Artikel, striktes Link-Budget (<= 4 injiziert).
 * 5. Strenge Audience-Trennung: Reine Marken-Artikel verlinken keine reinen Creator-Hubs und umgekehrt.
 * 6. Keine Abwaerts-Verwaesserung: Tier-1-Money-Pages enthalten keine redaktionellen /wissen/*-Links.
 * 7. Alle 6 Tier-1-Money-Pages erhalten gezielt eingehende Upward-Equity aus Tier 3.
 *
 * Optional: `--gsc-pages=pfad/zu/Seiten.csv` (Google Search Console 16-Monats-CSV) fuer
 * priorisierte 2-Wochen-Optimierung nach Impressions & CTR.
 */

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { getContentPost, getPublishedPosts, getRelatedPosts } from '../app/lib/content-repository';
import {
  ALL_PYRAMID_TARGETS,
  TIER_1_TARGETS,
  TIER_2_TARGETS,
  injectTieredInternalLinks,
  normalizeInternalHref,
  stripHtmlToPlainText,
} from '../app/lib/internal-link-pyramid';
import { NICHES, nichePath } from '../app/lib/niches';
import { SUFFIX, getPageCompetitors } from '../app/lib/competitors';

const ROOT = process.cwd();

const TIER_1_SOURCE_FILES: Record<string, string> = {
  '/brands': 'app/brands/page.tsx',
  '/brands/ugc-creator-finden': 'app/brands/ugc-creator-finden/page.tsx',
  '/b2b': 'app/b2b/page.tsx',
  '/tiktok-shop-moderatoren': 'app/tiktok-shop-moderatoren/page.tsx',
  '/preise': 'app/preise/page.tsx',
  '/creator': 'app/creator/page.tsx',
};

function routeExistsInApp(href: string): boolean {
  const normalized = normalizeInternalHref(href);
  if (!normalized) return false;
  if (normalized === '/') return existsSync(path.join(ROOT, 'app/page.tsx'));

  const directPage = path.join(ROOT, 'app', normalized.slice(1), 'page.tsx');
  if (existsSync(directPage)) return true;

  const validNichePaths = new Set(NICHES.map(nichePath));
  if (validNichePaths.has(normalized)) return true;

  const validVergleichPaths = new Set(getPageCompetitors().map((c) => `/vergleich/${c.slug}${SUFFIX}`));
  if (validVergleichPaths.has(normalized)) return true;

  if (normalized.startsWith('/wissen/')) {
    const slug = normalized.slice('/wissen/'.length);
    return Boolean(getContentPost(slug));
  }

  return false;
}

function assertValidInjectedHtml(slug: string, html: string): void {
  // Pruefe verschachtelte <a>-Tags sowie Links innerhalb verbotener Container (h1-h6, code, pre, button)
  const tokens = html.split(/(<[^>]+>)/g);
  const stack: string[] = [];
  const voidTags = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'source', 'wbr']);
  const forbiddenForA = new Set(['a', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'code', 'pre', 'script', 'style', 'button', 'th']);

  for (const token of tokens) {
    if (!token.startsWith('<') || !token.endsWith('>')) continue;
    const m = /^<\s*(\/)?\s*([a-zA-Z0-9-]+)/.exec(token);
    if (!m) continue;
    const isClosing = Boolean(m[1]);
    const tag = m[2].toLowerCase();
    const isSelfClosing = /\/\s*>$/.test(token) || voidTags.has(tag);

    if (isClosing) {
      for (let i = stack.length - 1; i >= 0; i -= 1) {
        if (stack[i] === tag) {
          stack.splice(i);
          break;
        }
      }
      continue;
    }

    if (tag === 'a' && token.includes('data-link-tier=')) {
      const badAncestor = stack.find((openTag) => forbiddenForA.has(openTag));
      assert.equal(
        badAncestor,
        undefined,
        `Injected <a> inside forbidden <${badAncestor}> in ${slug}`,
      );
    }

    if (!isSelfClosing) stack.push(tag);
  }
}

function parseGscPagesCsv(csvPath: string): Array<{ path: string; clicks: number; impressions: number; ctr: number; position: number }> {
  const raw = readFileSync(csvPath, 'utf8').replace(/^\uFEFF/, '');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim());
  const rows: Array<{ path: string; clicks: number; impressions: number; ctr: number; position: number }> = [];
  for (const line of lines.slice(1)) {
    const cols = line.split(',').map((c) => c.replace(/^"|"$/g, '').trim());
    const normalized = normalizeInternalHref(cols[0] || '');
    if (!normalized) continue;
    const clicks = Number(cols[1]) || 0;
    const impressions = Number(cols[2]) || 0;
    const ctr = Number(String(cols[3] || '').replace('%', '').replace(',', '.')) || 0;
    const position = Number(String(cols[4] || '').replace(',', '.')) || 0;
    rows.push({ path: normalized, clicks, impressions, ctr, position });
  }
  return rows;
}

function main() {
  // 1. Alle Tier-1- und Tier-2-Zielrouten muessen existieren und eindeutig sein
  const targetHrefs = new Set<string>();
  for (const target of ALL_PYRAMID_TARGETS) {
    assert.equal(targetHrefs.has(target.href), false, `Duplicate pyramid target href: ${target.href}`);
    targetHrefs.add(target.href);
    assert.equal(routeExistsInApp(target.href), true, `Broken pyramid target route: ${target.href}`);
  }

  // 2. Unit-Guards auf HTML-Edge-Cases (Headings, existierende Links, Entities, Self-Link)
  const syntheticHtml = [
    '<h2>B2B-Bereich und UGC-Vertrag</h2>',
    '<p>Einleitung mit <a href="/brands">bestehendem Link</a> und <code>UGC-Vertrag</code> im Code-Block.</p>',
    '<p>Hier folgt genug normaler Fliesstext fuer den Startabstand, damit die ersten zweihundert Zeichen sauber uebersprungen werden und danach erst echte kontextuelle Verlinkungen fuer Marketing-Entscheider im Alltag entstehen.</p>',
    '<p>Im B2B-Bereich achten Teams besonders auf einen sauberen UGC-Vertrag sowie klare Nutzungsrechte &amp; transparente Budgetplanung fuer wiederkehrende UGC-Kampagnen im DACH-Raum.</p>',
  ].join('\n');

  const synthetic = injectTieredInternalLinks({
    slug: 'test-b2b-vertrag',
    title: 'B2B UGC-Vertrag & Budgetplanung',
    excerpt: 'Leitfaden fuer B2B-Unternehmen',
    contentHtml: syntheticHtml,
    relatedPosts: [],
  });
  assert.equal(
    stripHtmlToPlainText(syntheticHtml),
    stripHtmlToPlainText(synthetic.result.html),
    'Synthetic HTML plain text must remain 100% identical',
  );
  assertValidInjectedHtml('synthetic', synthetic.result.html);
  assert.equal(
    synthetic.result.injected.some((i) => i.href === '/brands'),
    false,
    'Must not duplicate already-existing /brands link',
  );
  assert.ok(
    synthetic.result.injected.some((i) => i.href === '/b2b' || i.href === '/brands/ugc-vertrag-vorlage'),
    'Synthetic test must inject relevant Tier 1/Tier 2 contextual link',
  );

  // 3. Keine Abwaerts-Verwaesserung: Tier-1-Money-Pages duerfen im Body nicht auf /wissen/* verlinken
  for (const [href, filePath] of Object.entries(TIER_1_SOURCE_FILES)) {
    const src = readFileSync(path.join(ROOT, filePath), 'utf8');
    const wissenLinks = src.match(/href\s*=\s*["'`]\/wissen\/[^"'`]+["'`]/g) || [];
    assert.equal(
      wissenLinks.length,
      0,
      `Tier 1 Money Page ${href} (${filePath}) must not leak downward links to Tier 3 /wissen/*: ${wissenLinks.join(', ')}`,
    );
  }

  // 4. Vollstaendiger Audit ueber alle veroeffentlichten Tier-3-Artikel
  const posts = getPublishedPosts();
  assert.ok(posts.length >= 60, `Expected >= 60 published Wissen posts, found ${posts.length}`);

  const inlineIncoming: Record<string, number> = {};
  const hubIncoming: Record<string, number> = {};
  const tierInlineTotals = { 1: 0, 2: 0, 3: 0 };
  let totalInjected = 0;
  let zeroInlineArticles = 0;

  for (const summary of posts) {
    const post = getContentPost(summary.slug);
    assert.ok(post, `Published post missing JSON: ${summary.slug}`);
    const related = getRelatedPosts(post.slug);
    const { plan, result } = injectTieredInternalLinks({
      slug: post.slug,
      title: post.title,
      excerpt: post.excerpt,
      contentHtml: post.contentHtml,
      relatedPosts: related,
    });

    // Sichtbarer Text exakt unveraendert
    assert.equal(
      stripHtmlToPlainText(post.contentHtml),
      stripHtmlToPlainText(result.html),
      `Plain text mutated in ${post.slug}`,
    );

    // HTML-Struktur sauber
    assertValidInjectedHtml(post.slug, result.html);

    // Budget, keine Duplikate, keine Self-Links, alle Ziele valide
    assert.ok(result.injected.length <= 4, `Exceeded inline link cap in ${post.slug}`);
    const seenInPost = new Set<string>(result.existingInternalTargets);
    for (const inj of result.injected) {
      assert.notEqual(inj.href, `/wissen/${post.slug}`, `Self-link injected in ${post.slug}`);
      assert.equal(seenInPost.has(inj.href), false, `Duplicate inline link ${inj.href} in ${post.slug}`);
      seenInPost.add(inj.href);
      assert.equal(routeExistsInApp(inj.href), true, `Broken injected target ${inj.href} in ${post.slug}`);
      tierInlineTotals[inj.tier] += 1;
      inlineIncoming[inj.href] = (inlineIncoming[inj.href] || 0) + 1;
    }

    // Audience-Trennung fuer Hub-Karten pruefen
    assert.equal(plan.tier2Hubs.length, 2, `Expected exactly 2 Tier-2 hubs for ${post.slug}`);
    for (const hub of [plan.primaryTier1, ...plan.tier2Hubs]) {
      if (plan.audience === 'brand') {
        assert.notEqual(hub.audience, 'creator', `Brand post ${post.slug} must not link to creator-only hub ${hub.href}`);
      }
      if (plan.audience === 'creator') {
        assert.notEqual(hub.audience, 'brand', `Creator post ${post.slug} must not link to brand-only hub ${hub.href}`);
      }
      hubIncoming[hub.href] = (hubIncoming[hub.href] || 0) + 1;
    }

    if (result.injected.length === 0) zeroInlineArticles += 1;
    totalInjected += result.injected.length;
  }

  // 5. Jede der 6 Tier-1 Money Pages muss Upward-Links erhalten
  for (const t1 of TIER_1_TARGETS) {
    const combined = (inlineIncoming[t1.href] || 0) + (hubIncoming[t1.href] || 0);
    assert.ok(
      combined >= 2,
      `Tier 1 Money Page ${t1.href} must receive >= 2 upward links from Tier 3 (got ${combined})`,
    );
  }

  // Optionales GSC-CSV-Overlay fuer 2-Wochen-Loop
  const gscArg = process.argv.find((arg) => arg.startsWith('--gsc-pages='));
  let gscOpportunities: Array<{ path: string; impressions: number; ctr: number; position: number; upwardLinks: number }> = [];
  if (gscArg) {
    const csvPath = gscArg.slice('--gsc-pages='.length);
    const gscRows = parseGscPagesCsv(csvPath);
    gscOpportunities = gscRows
      .filter((r) => r.impressions >= 50 && targetHrefs.has(r.path))
      .map((r) => ({
        path: r.path,
        impressions: r.impressions,
        ctr: r.ctr,
        position: r.position,
        upwardLinks: (inlineIncoming[r.path] || 0) + (hubIncoming[r.path] || 0),
      }))
      .sort((a, b) => b.impressions - a.impressions)
      .slice(0, 15);
  }

  const tier1Summary = TIER_1_TARGETS.map((t) => ({
    href: t.href,
    inline: inlineIncoming[t.href] || 0,
    hubCards: hubIncoming[t.href] || 0,
    total: (inlineIncoming[t.href] || 0) + (hubIncoming[t.href] || 0),
  })).sort((a, b) => b.total - a.total);

  const tier2Summary = TIER_2_TARGETS.map((t) => ({
    href: t.href,
    inline: inlineIncoming[t.href] || 0,
    hubCards: hubIncoming[t.href] || 0,
    total: (inlineIncoming[t.href] || 0) + (hubIncoming[t.href] || 0),
  }))
    .filter((t) => t.total > 0)
    .sort((a, b) => b.total - a.total);

  console.log(
    JSON.stringify(
      {
        status: 'OK',
        publishedPosts: posts.length,
        totalInjectedInlineLinks: totalInjected,
        avgInlineLinksPerPost: Number((totalInjected / posts.length).toFixed(2)),
        zeroInlineArticles,
        inlineByTier: tierInlineTotals,
        tier1DownwardLeaks: 0,
        tier1Equity: tier1Summary,
        tier2ActiveHubs: tier2Summary.length,
        tier2TopEquity: tier2Summary.slice(0, 12),
        ...(gscOpportunities.length ? { gscOpportunities } : {}),
      },
      null,
      2,
    ),
  );
}

main();
