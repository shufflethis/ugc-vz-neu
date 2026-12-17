import type { Metadata } from 'next';
import Link from 'next/link';
import { pageMetadata } from '@/utils/seo-metadata';
import SearchBox from '../../components/SearchBox';
import BreadcrumbSchema from '../../components/BreadcrumbSchema';
import FAQSchema from '../../components/FAQSchema';
import JsonLdScript from '../../wissen/[slug]/JsonLdScript';
import { CREATOR_COUNT_LABEL } from '@/app/lib/creator-count';
import { NICHE_INDEX, nichePath } from '@/app/lib/niche-index';
import {
  cleanCreatorCity,
  extractCardTags,
  extractPlatformReaches,
  normalizeCreatorDisplayName,
  normalizeCreatorPrice,
} from '@/app/lib/creator-public';
import { classifyCreatorProfileCategories } from '@/app/lib/creator-taxonomy';
import { loadNicheRows, nicheStats, topCreators, type NicheRow } from '@/app/lib/niche-data';

export const revalidate = 3600;

export const metadata: Metadata = pageMetadata({
  path: '/brands/ugc-creator-deutschland',
  title: 'UGC Creator Deutschland finden: View-Kampagnen & Direktkontakt',
  description: `Über ${CREATOR_COUNT_LABEL} echte UGC Creator in Deutschland & DACH: Profile mit Portfolio und Preisvorstellung vergleichen, View-Kampagnen mit Budget-Deckel starten oder direkt anfragen. Ohne Monatsabo.`,
});

const euro = (value: number) => `${value.toLocaleString('de-DE')} €`;

function CreatorPreviewCard({ row }: { row: NicheRow }) {
  const displayName = normalizeCreatorDisplayName({
    displayName: row.display_name,
    stageName: row.stage_name,
    networks: row.networks || [],
  });
  const displayCity = cleanCreatorCity(row.city);
  const classified = classifyCreatorProfileCategories({
    topics: row.topics,
    industries: row.industries,
    specialTraits: row.special_traits,
    preferredContent: row.preferred_content,
  });
  const tags = extractCardTags({
    categories: classified.categories.map((c) => c.label),
    topics: row.topics,
    max: 3,
  });
  const reachSummary = extractPlatformReaches({
    reachText: row.reach_text,
    totalReach: row.total_reach,
    networks: row.networks,
  });
  const price = normalizeCreatorPrice(row.rate_text);

  return (
    <li className="surface-card rounded-2xl p-5 flex flex-col">
      <div className="flex items-center gap-3">
        {row.has_social_avatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/avatar/${row.public_id}`}
            alt={`Profilbild von ${displayName}`}
            width={52}
            height={52}
            loading="lazy"
            className="h-13 w-13 shrink-0 rounded-full object-cover"
          />
        ) : (
          <div aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-geo-violet/10 text-base font-bold text-geo-violet">
            {displayName.charAt(0).toUpperCase()}
          </div>
        )}
        <div className="min-w-0">
          <h3 className="font-bold text-ink break-words">{displayName}</h3>
          <p className="text-xs text-ink-soft truncate">{displayCity}</p>
        </div>
      </div>

      {tags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <span key={tag} className="rounded-full bg-[#F5F7FA] px-2.5 py-0.5 text-[11px] font-semibold text-[#202124]">
              {tag}
            </span>
          ))}
        </div>
      )}

      {reachSummary.items.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px] font-semibold text-[#202124]">
          {reachSummary.items.map((item) => (
            <span key={item.platform} className="rounded-full border border-[#DCE2EA] bg-white px-2.5 py-0.5">
              {item.label}{item.reachLabel ? ` ${item.reachLabel}` : ''}
            </span>
          ))}
          {reachSummary.totalReachLabel && (
            <span className="rounded-full border border-[#DCE2EA] bg-white px-2.5 py-0.5">
              {reachSummary.totalReachLabel} gesamt
            </span>
          )}
        </div>
      )}

      <p className="mt-3 text-sm text-[#202124]">
        <span className="font-semibold text-[#5C6470]">Preisvorstellung: </span>
        <span className="font-semibold">{price}</span>
      </p>

      <div className="mt-auto pt-4">
        <Link
          href={`/c/${row.public_id}`}
          className="block w-full rounded-xl border border-hairline bg-white px-3 py-2.5 text-center text-sm font-semibold text-ink transition hover:border-geo-violet hover:text-geo-violet"
        >
          Steckbrief ansehen
        </Link>
      </div>
    </li>
  );
}

const CITY_LINKS = [
  { href: '/brands/ugc-agentur-berlin', label: 'Berlin', query: 'UGC Creator Berlin' },
  { href: '/brands/ugc-agentur-hamburg', label: 'Hamburg', query: 'UGC Creator Hamburg' },
  { href: '/brands/ugc-agentur-muenchen', label: 'München', query: 'UGC Creator München' },
  { href: '/brands#q=' + encodeURIComponent('UGC Creator Köln oder NRW für Produktvideos'), label: 'Köln & NRW', query: 'UGC Creator Köln' },
  { href: '/brands#q=' + encodeURIComponent('UGC Creator Frankfurt oder Rhein-Main für Produktvideos'), label: 'Frankfurt', query: 'UGC Creator Frankfurt' },
  { href: '/brands#q=' + encodeURIComponent('UGC Creator Stuttgart oder Süddeutschland für Produktvideos'), label: 'Stuttgart', query: 'UGC Creator Stuttgart' },
  { href: '/brands#q=' + encodeURIComponent('UGC Creator Österreich deutschsprachig für Produktvideos'), label: 'Österreich (AT)', query: 'UGC Creator Österreich' },
  { href: '/brands#q=' + encodeURIComponent('UGC Creator Schweiz deutschsprachig für Produktvideos'), label: 'Schweiz (CH)', query: 'UGC Creator Schweiz' },
];

export default async function UGCCreatorDeutschlandPage() {
  let rows: NicheRow[] = [];
  try {
    rows = await loadNicheRows();
  } catch {
    rows = [];
  }
  const stats = nicheStats(rows);
  const featured = topCreators(rows, 8);
  const share = (count: number) => (stats.count ? Math.round((count / stats.count) * 100) : 0);

  const priceSummary = stats.price
    ? `Aus ${stats.price.n} Profilen mit Preisangabe im UGC VZ Verzeichnis liegt der Einstieg pro Video meist zwischen ${euro(stats.price.p25)} und ${euro(stats.price.p75)} (Median ${euro(stats.price.median)}). Umfangreichere Pakete mit Paid-Ads-Nutzungsrechten, Zusatz-Hooks oder Rohmaterial liegen darüber.`
    : 'Die Einstiegspreise deutscher UGC Creator liegen je nach Format, Länge und Nutzungsrechten typischerweise zwischen 150 und 2.500 € pro Video, im Social-Clip-Bereich oft im unteren bis mittleren dreistelligen Bereich.';

  const faqs = [
    {
      question: 'Was kosten UGC Creator in Deutschland?',
      answer: `${priceSummary} Im interaktiven UGC-Kosten-Rechner kannst du dein Projekt nach Format, Hooks und Paid-Ads-Rechten konkret durchkalkulieren.`,
    },
    {
      question: 'Worin unterscheidet sich UGC VZ von Festpreis-Plattformen wie Noovid oder Speekly?',
      answer:
        'Festpreis-Plattformen verkaufen standardisierte Einzelvideos zum Stückpreis, wobei der Kontakt innerhalb der Plattform bleibt. UGC VZ funktioniert ohne Monatsabo flexibel: Du kannst im Marken-Konto View-Kampagnen mit festem Budget-Deckel starten (15 % Servicegebühr im Marken-Budget enthalten, 0 % für Creator) oder Creator direkt für individuelle Produktvideos und Paid-Ads-Pakete anfragen.',
    },
    {
      question: 'Muss der Creator in derselben Stadt wie meine Marke sitzen?',
      answer:
        'Meist nicht. Über 90 % aller UGC-Produktionen im E-Commerce laufen remote: Du schickst ein Produktmuster per Post an den Creator, der das Video in seiner Alltagsumgebung dreht. Lokale Creator aus Berlin, Hamburg, München oder Köln sind vor allem für Vor-Ort-Drehs, Gastronomie, Retail und lokale Dienstleistungen wichtig.',
    },
    {
      question: 'Wie regle ich Nutzungsrechte und Vertrag bei deutschen UGC Creatorn?',
      answer:
        'Nach deutschem Urheberrecht (§ 31 UrhG) solltest du vor Drehbeginn schriftlich klären, für welche Kanäle (organisch vs. Paid Ads vs. Whitelisting), welche Laufzeit und welche Märkte die Freigabe gilt. Dafür kannst du direkt unseren kostenlosen Vertrags- und Briefing-Generator nutzen.',
    },
    {
      question: 'Kann ich Creator für deutschsprachige Kampagnen auch ohne Agentur buchen?',
      answer:
        'Ja. Suche, Profilprüfung und Kontaktanfrage über UGC VZ funktionieren ohne Agentur. Wenn du bei größeren Kampagnen Briefing, Koordination oder Paid-Social-Aussteuerung abgeben möchtest, ist Agentur-Support optional zubuchbar.',
    },
  ];

  const serviceSchema = {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: 'UGC Creator Plattform Deutschland',
    description: `Creator-Kampagnen nach geprüften Views mit Budget-Deckel und direkte Suche nach deutschsprachigen UGC Creatorn in Deutschland und dem DACH-Raum (${CREATOR_COUNT_LABEL} Profile, kein Monatsabo).`,
    provider: { '@type': 'Organization', '@id': 'https://ugc-vz.de/#organization' },
    areaServed: [
      { '@type': 'Country', name: 'Deutschland' },
      { '@type': 'Country', name: 'Österreich' },
      { '@type': 'Country', name: 'Schweiz' },
    ],
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
  };

  return (
    <div className="min-h-screen bg-white text-ink px-4 sm:px-8 md:px-16 lg:px-24 py-14">
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: 'https://ugc-vz.de' },
          { name: 'Für Marken', url: 'https://ugc-vz.de/brands' },
          { name: 'UGC Creator Deutschland', url: 'https://ugc-vz.de/brands/ugc-creator-deutschland' },
        ]}
      />
      <JsonLdScript data={serviceSchema} />
      <FAQSchema faqItems={faqs} />

      <div className="max-w-5xl mx-auto">
        <Link href="/brands" className="text-sm text-ink-soft hover:text-ink">
          ← UGC VZ für Marken
        </Link>

        {/* Hero + direkte Suche */}
        <section className="py-10 sm:py-14 text-center">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#dce9d1] bg-[#edf5e5] px-3 py-1.5 text-xs font-semibold text-[#385523]">
            {CREATOR_COUNT_LABEL} echte DACH-Profile · Kein Monatsabo · View-Kampagnen &amp; Direktkontakt
          </p>
          <h1 className="text-4xl sm:text-5xl md:text-6xl font-bold mb-6 text-ink leading-tight">
            UGC Creator in <span className="gradient-text">Deutschland</span> finden
          </h1>
          <p className="text-lg sm:text-xl text-ink-soft max-w-3xl mx-auto mb-8 leading-relaxed">
            Finde authentische deutschsprachige UGC Creator für TikTok, Instagram Reels, YouTube Shorts und Meta Ads.
            Vergleiche echte Arbeitsproben und Preisvorstellungen direkt im Verzeichnis, starte View-Kampagnen mit festem Budget-Deckel im Marken-Konto oder frage deine Favoriten direkt an. Ohne Monatsabo.
          </p>
          {stats.count > 0 && (
            <ul className="mb-8 flex flex-wrap justify-center gap-2 text-xs font-semibold sm:text-sm">
              <li className="rounded-full border border-hairline bg-surface px-3.5 py-1.5 text-ink">{CREATOR_COUNT_LABEL} aktive Profile im Verzeichnis</li>
              {stats.price && (
                <li className="rounded-full border border-hairline bg-surface px-3.5 py-1.5 text-ink">
                  Median Preisvorstellung: {euro(stats.price.median)} / Video
                </li>
              )}
              <li className="rounded-full border border-hairline bg-surface px-3.5 py-1.5 text-ink">{share(stats.withPortfolio)} % mit Portfolio</li>
              <li className="rounded-full border border-hairline bg-surface px-3.5 py-1.5 text-ink">Marken-Konto &amp; Live-Reporting</li>
            </ul>
          )}
          <div className="rounded-3xl border border-hairline bg-white p-4 text-left shadow-[0_24px_70px_rgba(35,22,47,0.08)] sm:p-8">
            <SearchBox initialQuery="UGC Creator aus Deutschland für Produktvideos auf TikTok und Instagram Reels" />
          </div>
        </section>

        {/* Echte Creator-Auswahl aus dem Verzeichnis */}
        {featured.length > 0 && (
          <section className="py-10" aria-labelledby="de-creators-heading">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end mb-6">
              <div>
                <h2 id="de-creators-heading" className="text-2xl sm:text-3xl font-bold text-ink">
                  Einblick in deutsche UGC-Creator-Profile
                </h2>
                <p className="mt-1 text-sm text-ink-soft">
                  Profile mit hinterlegtem Portfolio zuerst. Für ein genaues Matching nutze die Suche oben.
                </p>
              </div>
              <Link href="/brands/ugc-kosten-rechner" className="text-sm font-semibold text-geo-violet underline hover:no-underline">
                Budget vorher kalkulieren →
              </Link>
            </div>
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {featured.map((row) => (
                <CreatorPreviewCard key={row.public_id} row={row} />
              ))}
            </ul>
          </section>
        )}

        {/* Echte Pool-Kennzahlen */}
        {stats.count > 0 && (
          <section className="py-10" aria-labelledby="de-data-heading">
            <h2 id="de-data-heading" className="text-2xl sm:text-3xl font-bold text-ink mb-4">
              Zahlen aus dem deutschen UGC-VZ-Verzeichnis
            </h2>
            <p className="text-ink-soft leading-7 max-w-3xl mb-6">
              Statt pauschaler Schätzungen zeigen diese Kennzahlen den aktuellen Stand der aktiven Profile im deutschsprachigen Verzeichnis (Selbstangaben der Creator).
            </p>
            <div className="overflow-x-auto rounded-2xl border border-hairline">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-hairline bg-surface">
                    <th className="px-4 py-3 font-semibold text-ink">Kennzahl</th>
                    <th className="px-4 py-3 font-semibold text-ink">Aktueller Wert im Verzeichnis</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline text-ink-soft">
                  <tr>
                    <td className="px-4 py-3">Aktive deutschsprachige Creator-Profile</td>
                    <td className="px-4 py-3 font-semibold text-ink">{CREATOR_COUNT_LABEL}</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3">Profile mit verlinkten Arbeitsproben / Portfolio</td>
                    <td className="px-4 py-3">{share(stats.withPortfolio)} %</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3">Direkt per E-Mail erreichbare Creator</td>
                    <td className="px-4 py-3">{share(stats.reachable)} %</td>
                  </tr>
                  {stats.platforms.length > 0 && (
                    <tr>
                      <td className="px-4 py-3">Häufigste Plattformen</td>
                      <td className="px-4 py-3">
                        {stats.platforms.map((p) => `${p.name.charAt(0).toUpperCase()}${p.name.slice(1)} (${share(p.count)} %)`).join(', ')}
                      </td>
                    </tr>
                  )}
                  {stats.price && (
                    <>
                      <tr>
                        <td className="px-4 py-3">Einstiegspreis pro Video (mittlere 50 % der Profile)</td>
                        <td className="px-4 py-3 font-semibold text-ink">{euro(stats.price.p25)} bis {euro(stats.price.p75)}</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-3">Median-Einstiegspreis (Basis: n = {stats.price.n} Profile)</td>
                        <td className="px-4 py-3 font-semibold text-ink">{euro(stats.price.median)}</td>
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Direkter Vergleich: Direktverzeichnis vs. Festpreis-Plattform vs. Agentur */}
        <section className="py-10" aria-labelledby="de-compare-heading">
          <h2 id="de-compare-heading" className="text-2xl sm:text-3xl font-bold text-ink mb-4">
            UGC in Deutschland einkaufen: Verzeichnis, Festpreis-Plattform oder Agentur?
          </h2>
          <p className="text-ink-soft leading-7 max-w-3xl mb-6">
            Im deutschen Markt hast du drei grundlegende Wege, um UGC-Videos produzieren zu lassen. Welcher am besten passt, hängt vor allem davon ab, wie viel Kontrolle vs. Abwicklung dein Team braucht.
          </p>
          <div className="grid gap-5 md:grid-cols-3">
            <div className="rounded-2xl border-2 border-geo-violet/30 bg-[#FBF8FE] p-6">
              <p className="font-mono text-xs font-bold uppercase tracking-wider text-geo-violet">Pay-per-View &amp; Direktkontakt</p>
              <h3 className="mt-2 text-lg font-bold text-ink">UGC VZ (ohne Monatsabo)</h3>
              <p className="mt-2 text-sm leading-6 text-ink-soft">
                Starte im Marken-Konto View-Kampagnen mit fester Budget-Obergrenze (15 % Servicegebühr im Marken-Budget enthalten, 0 % für Creator) oder wähle Creator anhand echter Portfolios direkt aus und verhandle individuelle Ad-Pakete frei.
              </p>
            </div>
            <div className="surface-card rounded-2xl p-6">
              <p className="font-mono text-xs font-bold uppercase tracking-wider text-ink-soft">Festpreis- &amp; Abo-Marktplätze</p>
              <h3 className="mt-2 text-lg font-bold text-ink">z. B. Noovid, Speekly, Influee</h3>
              <p className="mt-2 text-sm leading-6 text-ink-soft">
                Standardisierte Bestellung mit Plattform-Abwicklung, fester Lieferzeit und integrierten Nutzungsrechten, dafür ohne direkte Creator-Beziehung und je nach Anbieter mit Abo oder Plattform-Marge.{' '}
                <Link href="/vergleich" className="font-semibold text-geo-violet underline">
                  Zum detaillierten Vergleich →
                </Link>
              </p>
            </div>
            <div className="surface-card rounded-2xl p-6">
              <p className="font-mono text-xs font-bold uppercase tracking-wider text-ink-soft">Full-Service / Managed</p>
              <h3 className="mt-2 text-lg font-bold text-ink">UGC Agentur</h3>
              <p className="mt-2 text-sm leading-6 text-ink-soft">
                Sinnvoll bei großen Paid-Social-Tests, wenn Konzeption, Skripting, Casting, Schnitt und Media-Buying komplett ausgelagert werden sollen. Bei UGC VZ optional über unser Team zubuchbar, nie Voraussetzung.
              </p>
            </div>
          </div>
        </section>

        {/* Branchen & Staedte */}
        <section className="py-10" aria-labelledby="de-niches-heading">
          <h2 id="de-niches-heading" className="text-2xl sm:text-3xl font-bold text-ink mb-4">
            Deutsche UGC Creator nach Branche &amp; Region
          </h2>
          <p className="text-ink-soft mb-6">
            Starte direkt in einer spezialisierten Kategorie mit eigenen Preis-Benchmarks und Kampagnen-Ideen:
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 mb-8">
            {NICHE_INDEX.map((niche) => (
              <Link
                key={niche.slug}
                href={nichePath(niche)}
                className="surface-card rounded-2xl px-5 py-4 hover:border-geo-violet transition-colors flex items-center justify-between"
              >
                <span className="font-semibold text-ink">{niche.chip}</span>
                <span className="text-geo-violet text-sm font-semibold">Profile →</span>
              </Link>
            ))}
          </div>

          <h3 className="text-lg font-bold text-ink mb-3">Regionale Schwerpunkte (Deutschland &amp; DACH)</h3>
          <div className="flex flex-wrap gap-2">
            {CITY_LINKS.map((city) => (
              <Link
                key={city.label}
                href={city.href}
                className="rounded-full border border-hairline bg-surface px-4 py-2 text-sm font-medium text-ink hover:border-geo-violet hover:bg-white transition-colors"
              >
                UGC Creator {city.label}
              </Link>
            ))}
          </div>
        </section>

        {/* Hilfreiche Brand-Tools */}
        <section className="py-10 grid gap-5 md:grid-cols-3">
          <Link href="/brands/ugc-kosten-rechner" className="surface-card rounded-2xl p-6 hover:border-geo-violet transition-colors">
            <h2 className="font-bold text-geo-violet">UGC Kosten Rechner</h2>
            <p className="mt-2 text-sm text-ink-soft">Videos, Hooks, Rohmaterial und Paid-Ads-Nutzungsrechte in 60 Sek. kalkulieren.</p>
          </Link>
          <Link href="/brands/ugc-vertrag-vorlage" className="surface-card rounded-2xl p-6 hover:border-geo-violet transition-colors">
            <h2 className="font-bold text-geo-violet">Vertrags- &amp; Briefing-Generator</h2>
            <p className="mt-2 text-sm text-ink-soft">Rechte nach § 31 UrhG und Anfrage-Text direkt konfigurieren und kopieren.</p>
          </Link>
          <Link href="/vergleich/noovid-alternative" className="surface-card rounded-2xl p-6 hover:border-geo-violet transition-colors">
            <h2 className="font-bold text-geo-violet">Noovid &amp; Contentmarkt im Vergleich</h2>
            <p className="mt-2 text-sm text-ink-soft">Sachlicher Faktenvergleich mit Quellen zu Kosten, Rechten und Direktkontakt.</p>
          </Link>
        </section>

        {/* FAQ */}
        <section className="py-10 max-w-3xl" aria-labelledby="de-faq-heading">
          <h2 id="de-faq-heading" className="text-2xl sm:text-3xl font-bold text-ink mb-5">
            Häufige Fragen zu UGC Creatorn in Deutschland
          </h2>
          <div className="space-y-3">
            {faqs.map((item) => (
              <details key={item.question} className="surface-card rounded-2xl p-5">
                <summary className="cursor-pointer font-semibold text-ink">{item.question}</summary>
                <p className="mt-3 text-sm leading-6 text-ink-soft">{item.answer}</p>
              </details>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
