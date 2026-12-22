const isDevelopment = process.env.NODE_ENV !== 'production';

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDevelopment ? " 'unsafe-eval'" : ''} https://analytics.polymarkt.de https://agenttracking.co`,
  "style-src 'self' 'unsafe-inline'",
  // https: ist noetig, damit von Creatorn selbst eingetragene Bild-URLs
  // (beliebige Hosts) laden. Die Middleware-CSP hatte das bereits; live gewinnt
  // aber diese Header-Definition, darum muss es auch hier stehen.
  "img-src 'self' data: blob: https:",
  "font-src 'self'",
  "connect-src 'self' https://analytics.polymarkt.de https://agenttracking.co",
  "media-src 'self'",
  "frame-src 'self' https://www.youtube-nocookie.com https://www.youtube.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ');

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Isolate local demo verification from the running production build.
  distDir: process.env.UGCVZ_BUILD_DIR || '.next',
  // Disable static optimization for problematic pages during build
  experimental: {
    missingSuspenseWithCSRBailout: false,
    cpus: 1,
    workerThreads: false,
    webpackBuildWorker: false,
  },

  trailingSlash: false,

  // Kein remotePatterns-Eintrag: ein Wildcard-Pattern wuerde den
  // next/image-Optimizer zum offenen Bild-Proxy machen (SSRF-/Abuse-Flaeche).
  // Remote-Bilder (von Creatorn hinterlegte Bild-URLs) rendert CreatorCard
  // deshalb mit unoptimized direkt im Browser; automatische Avatare kommen
  // von der eigenen Domain (/api/avatar/...) und brauchen den Optimizer nicht.

  // Redirects für alte/nicht existierende URLs (SEO fix für Seobility 404s)
  async redirects() {
    return [
      // Kaputte mailto-Links die als relative URLs gecrawlt wurden → redirect zur Homepage
      { source: '/mailto\\:hi@ugc-vz.de', destination: '/', permanent: true },
      { source: '/wissen/mailto\\:hi@ugc-vz.de', destination: '/', permanent: true },

      // Duplicate Content Redirects (WordPress Duplikate)
      { source: '/wissen/ugc-recht-was-ist-zu-beachten-2', destination: '/wissen/ugc-recht-was-ist-zu-beachten', permanent: true },
      { source: '/wissen/ugc-success-stories-2', destination: '/wissen/ugc-success-stories', permanent: true },
      { source: '/wissen/ugc-success-stories-3', destination: '/wissen/ugc-success-stories', permanent: true },
      { source: '/wissen/ugc-trends-2025-2', destination: '/wissen/ugc-trends-2025', permanent: true },
      { source: '/wissen/warum-ugc-guenstiger-als-influencer-marketing-ist-2', destination: '/wissen/warum-ugc-guenstiger-als-influencer-marketing-ist', permanent: true },
      { source: '/wissen/ugc-in-der-beauty-branche-2', destination: '/wissen/ugc-in-der-beauty-branche', permanent: true },
      { source: '/wissen/ugc-in-der-beauty-branche-3', destination: '/wissen/ugc-in-der-beauty-branche', permanent: true },
      { source: '/wissen/ugc-bewertungen-so-werden-sie-authentisch-2', destination: '/wissen/ugc-bewertungen-so-werden-sie-authentisch', permanent: true },
      { source: '/wissen/ugc-bewertungen-so-werden-sie-authentisch-3', destination: '/wissen/ugc-bewertungen-so-werden-sie-authentisch', permanent: true },
      { source: '/wissen/ugc-bewertungen-so-werden-sie-authentisch-4', destination: '/wissen/ugc-bewertungen-so-werden-sie-authentisch', permanent: true },
      { source: '/wissen/ugc-bewertungen-so-werden-sie-authentisch-5', destination: '/wissen/ugc-bewertungen-so-werden-sie-authentisch', permanent: true },

      // Thematisch passende Redirects
      { source: '/wissen/was-ist-ugc', destination: '/wissen/ugc-faqs-fuer-brands', permanent: true },
      { source: '/wissen/ugc-creator-werden', destination: '/wissen/ugc-faqs-fuer-creator', permanent: true },
      { source: '/wissen/creator-werden', destination: '/wissen/ugc-faqs-fuer-creator', permanent: true },
      { source: '/wissen/ugc-creator-werden-anleitung', destination: '/wissen/ugc-faqs-fuer-creator', permanent: true },
      { source: '/wissen/ugc-creator-finden', destination: '/wissen/ugc-creator-finden-17-wege-ohne-agentur-fuer-erfolgreiches-marketing', permanent: true },
      { source: '/wissen/creator-finden', destination: '/wissen/ugc-creator-finden-17-wege-ohne-agentur-fuer-erfolgreiches-marketing', permanent: true },
      { source: '/wissen/ugc-agentur', destination: '/wissen/ugc-agentur-vs-plattform-was-ist-besser', permanent: true },
      { source: '/wissen/preise', destination: '/wissen/ugc-preise-was-kostet-ugc', permanent: true },
      { source: '/wissen/ugc-creator-kosten', destination: '/wissen/ugc-preise-was-kostet-ugc', permanent: true },
      { source: '/wissen/trends', destination: '/wissen/ugc-trends-2025', permanent: true },
      { source: '/wissen/ugc-trends', destination: '/wissen/ugc-trends-2025', permanent: true },
      { source: '/wissen/ugc-entwicklung-trends-2023', destination: '/wissen/ugc-trends-2025', permanent: true },
      { source: '/wissen/rechtliches-ugc', destination: '/wissen/ugc-recht-was-ist-zu-beachten', permanent: true },
      { source: '/wissen/ugc-marketing-definition-vorteile-best-practices', destination: '/wissen/ugc-faqs-fuer-brands', permanent: true },
      { source: '/wissen/ugc-marketing-strategie-aufbauen', destination: '/wissen/ugc-content-strategie-entwickeln', permanent: true },
      { source: '/wissen/ugc-strategie-aufbauen', destination: '/wissen/ugc-content-strategie-entwickeln', permanent: true },
      { source: '/wissen/ugc-vs-influencer-marketing-unterschiede-und-gemeinsamkeiten', destination: '/wissen/warum-ugc-guenstiger-als-influencer-marketing-ist', permanent: true },
      { source: '/wissen/warum-micro-influencer-die-zukunft-des-influencer-marketings-sind', destination: '/wissen/warum-ugc-guenstiger-als-influencer-marketing-ist', permanent: true },
      { source: '/wissen/warum-ugc-das-vertrauen-in-marken-staerkt', destination: '/wissen/ugc-und-social-proof', permanent: true },
      { source: '/wissen/nano-influencer', destination: '/wissen/warum-ugc-guenstiger-als-influencer-marketing-ist', permanent: true },
      { source: '/wissen/erfolgreiche-ugc-kampagnen', destination: '/wissen/ugc-success-stories', permanent: true },
      { source: '/wissen/erfolgsgeschichten', destination: '/wissen/ugc-success-stories', permanent: true },
      { source: '/wissen/case-studies', destination: '/wissen/ugc-success-stories', permanent: true },
      { source: '/wissen/erfolgsgeheimnisse-top-ugc-creator', destination: '/wissen/ugc-faqs-fuer-creator', permanent: true },
      { source: '/wissen/erfolgsmetriken-fuer-content-creators', destination: '/wissen/wie-messe-ich-ugc-roi', permanent: true },
      { source: '/wissen/creator-erfolgsstatistiken-2023', destination: '/wissen/wie-messe-ich-ugc-roi', permanent: true },
      { source: '/wissen/creator-portfolio', destination: '/wissen/ugc-creator-portfolio-so-baust-du-es-auf', permanent: true },
      { source: '/wissen/creator-profil-erstellen', destination: '/wissen/ugc-creator-portfolio-so-baust-du-es-auf', permanent: true },
      { source: '/wissen/ugc-creator-ressourcen', destination: '/wissen/ugc-faqs-fuer-creator', permanent: true },
      { source: '/wissen/ressourcen-fuer-creator', destination: '/wissen/ugc-faqs-fuer-creator', permanent: true },
      { source: '/wissen/user-generated-content-erstellen-lassen', destination: '/wissen/ugc-briefing-so-briefest-du-creator-richtig', permanent: true },
      { source: '/wissen/ugc-academy', destination: '/wissen/ugc-faqs-fuer-creator', permanent: true },
      { source: '/wissen/ugc-creator-academy', destination: '/wissen/ugc-faqs-fuer-creator', permanent: true },
      { source: '/wissen/creator-academy', destination: '/wissen/ugc-faqs-fuer-creator', permanent: true },
      { source: '/wissen/creator-guide', destination: '/wissen/ugc-faqs-fuer-creator', permanent: true },
      { source: '/wissen/lifestyle', destination: '/wissen/ugc-content-strategie-entwickeln', permanent: true },
      { source: '/wissen/podcaster', destination: '/wissen/ugc-content-repurposing', permanent: true },
      { source: '/wissen/plattform-vergleich', destination: '/wissen/ugc-plattformen-im-vergleich', permanent: true },
      { source: '/wissen/ugc-monetarisierung', destination: '/wissen/ugc-preise-was-kostet-ugc', permanent: true },
      { source: '/wissen/erfolgreiche-ugc-strategien', destination: '/wissen/ugc-content-strategie-entwickeln', permanent: true },

      // Begriffsvereinheitlichung: UGC Brief -> UGC-Briefing (301 Redirect)
      {
        source: '/wissen/ugc-brief-das-1-seiten-briefing-fuer-schnelle-produktionen',
        destination: '/wissen/ugc-briefing-das-1-seiten-briefing-fuer-schnelle-produktionen',
        permanent: true,
      },

      // Allgemeine Redirects zur Hauptseite /wissen
      { source: '/wissen/creator-anmeldung', destination: '/wissen', permanent: true },
      { source: '/wissen/tiktok-content-creators', destination: '/wissen', permanent: true },
      { source: '/wissen/anmeldung', destination: '/wissen', permanent: true },
      { source: '/wissen/arten-von-user-generated-content', destination: '/wissen', permanent: true },
      { source: '/wissen/blog', destination: '/wissen', permanent: true },
      { source: '/wissen/community', destination: '/wissen', permanent: true },
      { source: '/wissen/community-events', destination: '/wissen', permanent: true },
      { source: '/wissen/creator-kategorien', destination: '/wissen', permanent: true },
      { source: '/wissen/creator-ranking', destination: '/wissen', permanent: true },
      { source: '/wissen/creator-services', destination: '/wissen', permanent: true },
      { source: '/wissen/creator-typen', destination: '/wissen', permanent: true },
      { source: '/wissen/creator-verifizierung', destination: '/wissen', permanent: true },
      { source: '/wissen/creator-verzeichnis', destination: '/wissen', permanent: true },
      { source: '/wissen/creators', destination: '/wissen', permanent: true },
      { source: '/wissen/events', destination: '/wissen', permanent: true },
      { source: '/wissen/formate', destination: '/wissen', permanent: true },
      { source: '/wissen/formats', destination: '/wissen', permanent: true },
      { source: '/wissen/fuer-creator', destination: '/wissen', permanent: true },
      { source: '/wissen/fuer-creator-registrieren', destination: '/wissen', permanent: true },
      { source: '/wissen/fuer-unternehmen', destination: '/wissen', permanent: true },
      { source: '/wissen/kategorien', destination: '/wissen', permanent: true },
      { source: '/wissen/leistungen', destination: '/wissen', permanent: true },
      { source: '/wissen/marken', destination: '/wissen', permanent: true },
      { source: '/wissen/marken-ressourcen', destination: '/wissen', permanent: true },
      { source: '/wissen/premium-profil-vorteile', destination: '/wissen', permanent: true },
      { source: '/wissen/ratgeber', destination: '/wissen', permanent: true },
      { source: '/wissen/registration', destination: '/wissen', permanent: true },
      { source: '/wissen/registrierung', destination: '/wissen', permanent: true },
      { source: '/wissen/ueber-uns', destination: '/wissen', permanent: true },
      { source: '/wissen/unternehmen', destination: '/wissen', permanent: true },
      { source: '/wissen/verifizierung', destination: '/wissen', permanent: true },
      { source: '/wissen/verzeichnis', destination: '/wissen', permanent: true },
      { source: '/wissen/workshops', destination: '/wissen', permanent: true },
      { source: '/wissen/ugc-vz.de', destination: '/wissen', permanent: true },

      // Nach der WordPress-Migration (36a731e) auf 'gone' gesetzt, aber weiterhin
      // von Google gerankt: 404 statt Signal-Konsolidierung. Ziele einzeln geprueft;
      // Slugs ohne thematisch passendes Ziel bleiben bewusst 404 statt Soft-404 zu erzeugen.
      { source: '/wissen/welche-brands-setzen-auf-ugc', destination: '/wissen/ugc-brands-strategien-fuer-authentisches-marketing', permanent: true },
      { source: '/wissen/ugc-vertragsmuster-fuer-creator', destination: '/brands/ugc-vertrag-vorlage', permanent: true },
      { source: '/wissen/was-muss-in-einem-ugc-vertrag-stehen', destination: '/wissen/ugc-vertrag-12-schutz-klauseln-fuer-brands-creator', permanent: true },
      { source: '/wissen/welche-ugc-plattform-ist-die-beste-fuer-deutsche-unternehmen', destination: '/brands/ugc-plattform-deutschland', permanent: true },
      { source: '/wissen/die-besten-nischen-fuer-ugc-content', destination: '/wissen/ugc-creator-deutschland-die-10-bestzahlenden-branchen', permanent: true },
      { source: '/wissen/ugc-fuer-food-marken', destination: '/wissen/ugc-food-marketing-12-content-angles-mit-appetit-kaufdruck', permanent: true },
      { source: '/wissen/lohnt-sich-ugc-creator-als-nebenverdienst', destination: '/wissen/ugc-verdienst-wie-viel-kann-man-wirklich-verdienen', permanent: true },
      { source: '/wissen/ugc-creator-agency-model-agentur-fuer-ugc-gruenden', destination: '/wissen/ugc-creator-management-retainer-modelle-fuer-nachhaltigen-erfolg', permanent: true },
      { source: '/wissen/ugc-fuer-b2b-marketing', destination: '/wissen/ugc-fuer-b2b-9-serioese-video-formate-ohne-lifestyle', permanent: true },
      { source: '/wissen/ugc-creator-brand-collaborations-markenpartnerschaften-nutzen', destination: '/wissen/ugc-partner-strategische-kooperationen-fuer-authentisches-marketing', permanent: true },
      { source: '/wissen/welche-ugc-agentur-in-berlin-passt-zu-meinem-unternehmen', destination: '/brands/ugc-agentur-berlin', permanent: true },
      { source: '/wissen/ugc-fuer-lokale-unternehmen', destination: '/wissen/ugc-fuer-lokale-unternehmen-10-ideen-fuer-mehr-laufkundschaft', permanent: true },
      { source: '/wissen/ugc-plattformen-im-vergleich', destination: '/vergleich', permanent: true },
      { source: '/wissen/wie-starte-ich-als-ugc-creator-in-deutschland', destination: '/creator/ugc-creator-werden', permanent: true },
      { source: '/wissen/wie-viel-kostet-es-mit-ugc-creators-zu-arbeiten', destination: '/brands/ugc-creator-preise', permanent: true },
      { source: '/wissen/brauche-ich-eine-ugc-agentur-oder-kann-ich-direkt-creator-finden', destination: '/wissen/ugc-creator-finden-17-wege-ohne-agentur-fuer-erfolgreiches-marketing', permanent: true },
      { source: '/wissen/b2b-ugc-geschaeftskunden-zum-content-erstellen-motivieren', destination: '/wissen/ugc-fuer-b2b-9-serioese-video-formate-ohne-lifestyle', permanent: true },
      { source: '/wissen/was-ist-ein-ugc-creator', destination: '/wissen/ugc-was-ist-user-generated-content-strategie-guide-2026', permanent: true },
      { source: '/wissen/ugc-kampagnen-von-der-idee-zur-umsetzung', destination: '/wissen/ugc-kampagne-launch-checkliste-in-10-punkten-von-idee-bis-umsetzung', permanent: true },
    ];
  },

  // Sicherheits-Header für alle Routen
  async headers() {
    return [
      {
        // Also apply to cached/static HTML responses. Middleware headers alone
        // are not guaranteed to survive every CDN cache path on Vercel.
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: contentSecurityPolicy,
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(self), geolocation=()',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          {
            key: 'Content-Signal',
            value: 'ai-train=no, search=yes, ai-input=yes',
          },
        ],
      },
      {
        // API-Routen
        source: '/api/:path*',
        headers: [
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'X-XSS-Protection',
            value: '1; mode=block',
          },
          {
            key: 'Cache-Control',
            value: 'no-store, no-cache, must-revalidate, proxy-revalidate',
          },
          {
            key: 'Pragma',
            value: 'no-cache',
          },
          {
            key: 'Expires',
            value: '0',
          },
        ],
      },
      {
        // Markdown-Content-Negotiation (acceptmarkdown.com): die HTML-Variante
        // der ausgehandelten Pfade braucht "Vary: Accept", damit CDNs die
        // HTML- und die Markdown-Antwort (src/middleware.ts -> /md/...) nicht
        // im selben Cache-Slot mischen. Additiv als eigener Header - Nexts
        // eigenes Vary (rsc, ...) bleibt unberuehrt, beide werden per
        // HTTP-Semantik kombiniert. Pfadliste muss zu
        // isMarkdownNegotiatedPath() in src/middleware.ts passen.
        source: '/:slug(developers|brands|b2b|creator|en|zh|vergleich|about|contact|privacy|wissen)',
        headers: [{ key: 'Vary', value: 'Accept' }],
      },
      {
        source: '/',
        headers: [
          { key: 'Vary', value: 'Accept' },
          {
            key: 'Link',
            value:
              '<https://ugc-vz.de/llms.txt>; rel="describedby"; type="text/markdown", <https://ugc-vz.de/.well-known/webmcp>; rel="webmcp"; type="application/json", <https://ugc-vz.de/.well-known/oauth-protected-resource>; rel="oauth-protected-resource"; type="application/json", <https://ugc-vz.de/auth.md>; rel="authenticate"; type="text/markdown"',
          },
        ],
      },
      {
        source: '/wissen/:slug',
        headers: [{ key: 'Vary', value: 'Accept' }],
      },
      {
        source: '/md/:path*',
        headers: [{ key: 'Vary', value: 'Accept' }],
      },
      {
        // Service Worker fuer die Creator App (/konto/app): immer frisch laden
        source: '/konto/sw.js',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate',
          },
          {
            key: 'Service-Worker-Allowed',
            value: '/konto/',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
        ],
      },
      {
        // Statische Assets (_next/static/*)
        source: '/_next/static/:path*',
        headers: [
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        // Favicon und andere Root-Assets
        source: '/:asset(favicon.ico|robots.txt|sitemap.xml|manifest.json)',
        headers: [
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
        ],
      },
      {
        // CSS Assets
        source: '/:path*.css',
        headers: [
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
        ],
      },
      {
        // JavaScript Assets
        source: '/:path*.js',
        headers: [
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
        ],
      },
      {
        // Image Assets
        source: '/:path*.(png|jpg|jpeg|gif|svg|ico|webp)',
        headers: [
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
        ],
      },
      {
        // Font Assets
        source: '/:path*.(woff|woff2|ttf|eot)',
        headers: [
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
        ],
      },
    ]
  },
}

module.exports = nextConfig
