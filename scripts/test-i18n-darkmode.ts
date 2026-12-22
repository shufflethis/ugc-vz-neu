import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import {
  INTL_COPY,
  buildIntlMetadata,
  detectLocaleFromPath,
  getLocalizedPath,
  type IntlLocale,
  type IntlPageKey,
} from '../app/lib/i18n/international';
import { GET as getMarkdown } from '../app/md/[[...path]]/route';

async function main() {
  const root = process.cwd();
  const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

  // 1. Locale detection & bidirectional route mapping (DE <-> EN <-> ZH)
  assert.equal(detectLocaleFromPath('/'), 'de');
  assert.equal(detectLocaleFromPath('/b2b'), 'de');
  assert.equal(detectLocaleFromPath('/en'), 'en');
  assert.equal(detectLocaleFromPath('/en/b2b'), 'en');
  assert.equal(detectLocaleFromPath('/zh'), 'zh');
  assert.equal(detectLocaleFromPath('/zh/pricing'), 'zh');

  assert.equal(getLocalizedPath('/', 'en'), '/en');
  assert.equal(getLocalizedPath('/', 'zh'), '/zh');
  assert.equal(getLocalizedPath('/preise', 'en'), '/en/pricing');
  assert.equal(getLocalizedPath('/preise', 'zh'), '/zh/pricing');
  assert.equal(getLocalizedPath('/en/pricing', 'de'), '/preise');
  assert.equal(getLocalizedPath('/zh/pricing', 'en'), '/en/pricing');
  assert.equal(getLocalizedPath('/b2b', 'zh'), '/zh/b2b');
  assert.equal(getLocalizedPath('/zh/b2b', 'de'), '/b2b');
  assert.equal(getLocalizedPath('/brands/ugc-creator-berlin', 'en'), '/en/brands');
  assert.equal(getLocalizedPath('/wissen/some-german-article', 'zh'), '/zh');

  // 2. Complete EN & ZH dictionary + hreflang metadata across all 10 routes
  const locales: IntlLocale[] = ['en', 'zh'];
  const pages: IntlPageKey[] = ['home', 'brands', 'b2b', 'pricing', 'creator'];
  for (const locale of locales) {
    assert.ok(INTL_COPY[locale].header.nav.length >= 4);
    for (const pageKey of pages) {
      const meta = buildIntlMetadata(locale, pageKey);
      assert.ok(typeof meta.title === 'string' && meta.title.length > 10, `${locale}/${pageKey} must have title`);
      assert.ok(typeof meta.description === 'string' && meta.description.length > 30, `${locale}/${pageKey} must have description`);
      const langs = meta.alternates?.languages as Record<string, string> | undefined;
      assert.ok(langs?.de?.startsWith('https://ugc-vz.de'), `${locale}/${pageKey} missing de hreflang`);
      assert.ok(langs?.en?.startsWith('https://ugc-vz.de/en'), `${locale}/${pageKey} missing en hreflang`);
      assert.ok(langs?.['zh-Hans']?.startsWith('https://ugc-vz.de/zh'), `${locale}/${pageKey} missing zh-Hans hreflang`);
      assert.equal(langs?.['x-default'], langs?.de, `${locale}/${pageKey} x-default must point to de`);
    }
  }

  // 3. Optional Dark Mode configuration (Light Mode MUST remain default!)
  const tailwindCfg = read('tailwind.config.js');
  assert.ok(tailwindCfg.includes("darkMode: 'class'"), 'Tailwind must enable class-based dark mode');

  const globalsCss = read('app/globals.css');
  assert.ok(globalsCss.includes('html.dark'), 'globals.css must define html.dark token overrides');
  assert.ok(globalsCss.includes('--brand-primary: #06458F'), 'Light mode Directory Blue token must remain intact');
  assert.ok(globalsCss.includes('.bg-\\[\\#edf5e5\\]'), 'globals.css must remap legacy green tint surfaces in dark mode');
  assert.ok(globalsCss.includes('.bg-\\[\\#F5F7FA\\]\\/75'), 'globals.css must remap semi-transparent paper surfaces in dark mode');
  assert.ok(globalsCss.includes('.hover\\:bg-\\[\\#F5F7FA\\]:hover'), 'globals.css must remap light hover surfaces in dark mode');
  assert.ok(globalsCss.includes('.divide-\\[\\#DCE2EA\\]'), 'globals.css must remap light divider lines in dark mode');

  const layout = read('app/layout.tsx');
  assert.ok(layout.includes('suppressHydrationWarning'), 'Root <html> should suppress hydration warnings for theme class');
  assert.ok(layout.includes("t==='dark'"), 'Theme init script must opt-in dark mode only when explicitly stored as dark');
  assert.equal(layout.includes('className="dark'), false, 'Light Mode must remain the default');

  const header = read('app/components/SiteHeader.tsx');
  assert.ok(header.includes('ThemeToggle'), 'SiteHeader must render optional ThemeToggle');
  assert.ok(header.includes('简体中文'), 'SiteHeader must offer Mandarin / Simplified Chinese switch');

  // 4. Markdown content negotiation for /en, /zh, /b2b
  for (const slug of ['b2b', 'en', 'zh']) {
    const res = await getMarkdown(
      new NextRequest(`https://ugc-vz.de/md/${slug}`, { headers: { accept: 'text/markdown' } }),
      { params: { path: [slug] } },
    );
    assert.equal(res.status, 200, `/md/${slug} must return 200`);
    const body = await res.text();
    assert.ok(body.includes('UGC VZ'), `/md/${slug} body must include UGC VZ`);
  }

  console.log('OK: Step 5 International (EN + ZH DACH market entry, 10 routes, hreflang, MD mirrors) & Optional Dark Mode (Light default)');
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
