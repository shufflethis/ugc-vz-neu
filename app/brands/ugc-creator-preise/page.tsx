import type { Metadata } from 'next';
import { pageMetadata } from '@/utils/seo-metadata';
import Link from 'next/link';
import SearchBox from '../../components/SearchBox';
import BreadcrumbSchema from '../../components/BreadcrumbSchema';
import FAQSchema from '../../components/FAQSchema';
import JsonLdScript from '../../wissen/[slug]/JsonLdScript';
import UgcCostCalculator from '../../components/UgcCostCalculator';
import { NICHES } from '@/app/lib/niches';
import { loadNicheRows, matchesNiche, nicheStats } from '@/app/lib/niche-data';
import type { NichePriceBenchmark } from '@/app/lib/ugc-calculator';

export const revalidate = 3600;

export const metadata: Metadata = pageMetadata({
  path: '/brands/ugc-creator-preise',
  title: 'UGC Creator Preise: Preis-Guide & Kostenrechner',
  description:
    'UGC Creator Preise in Deutschland: 150 bis 2.500 € pro Video je Format und Nutzungsrechte. Mit UGC-Kostenrechner, Paketpreisen und Live-Marktdaten.',
});

// Verbindliche Preisreferenz der Seite. Quelle ist der Detailartikel
// /wissen/ugc-video-preise-komplette-kosten-uebersicht-2025 - diese Seite und der
// Artikel muessen dieselben Zahlen nennen, sonst entsteht wieder der Widerspruch,
// den der SEO-Audit vom 21.07.2026 aufgedeckt hat (siehe docs/seo/ACTION-PLAN.md).
const PREISE = [
  { format: 'Social Clip', laenge: '15-30 Sek.', schnitt: '350 €', spanne: '150-600 €', nutzung: 'Instagram Reels und TikTok-Feed' },
  { format: 'Produkttest', laenge: '45-60 Sek.', schnitt: '650 €', spanne: '300-1.200 €', nutzung: 'Website, Produktseite, YouTube' },
  { format: 'Testimonial', laenge: '60-90 Sek.', schnitt: '850 €', spanne: '400-1.500 €', nutzung: 'Landingpages, E-Mail, Retargeting' },
  { format: 'Tutorial', laenge: '90-120 Sek.', schnitt: '1.100 €', spanne: '500-2.000 €', nutzung: 'YouTube, Help Center, Onboarding' },
  { format: 'Branded Story', laenge: 'ab 120 Sek.', schnitt: '1.500 €', spanne: '800-2.500 €', nutzung: 'Performance Ads, Konferenzen' },
];

const FAKTOREN = [
  { faktor: 'Nutzungsrechte', gering: 'Organische Nutzung, nicht-exklusiv, 6 Monate', hoch: 'Exklusive Paid Ads, 24 Monate', impact: '+80 bis +150 %' },
  { faktor: 'Video-Länge', gering: '15 bis 30 Sekunden', hoch: '60 bis 90 Sekunden', impact: '+35 bis +70 %' },
  { faktor: 'Produktionsaufwand', gering: 'Self-shot, ein Take', hoch: 'Mehrere Locations, Requisiten', impact: '+50 bis +120 %' },
  { faktor: 'Creator-Erfahrung', gering: 'Einsteiger, unter 10 Videos', hoch: 'Profi, über 50 Videos im Portfolio', impact: '+60 bis +100 %' },
  { faktor: 'Revisionsrunden', gering: '1 bis 2 inklusive', hoch: '5 und mehr Korrekturschleifen', impact: '+20 bis +40 % je Runde' },
];

const ADDONS = [
  {
    leistung: 'Paid-Ads-Nutzungsrechte (3 / 6 / 12 Monate)',
    richtwert: '+25 bis +100 % auf den Grundpreis',
    hinweis: 'Erforderlich, sobald das UGC-Video als bezahlte Anzeige auf Meta Ads oder TikTok Ads läuft.',
  },
  {
    leistung: 'Whitelisting / Spark Ads (Ausspielung über Creator-Profil)',
    richtwert: '+20 bis +50 % pro Monat Laufzeit',
    hinweis: 'Creator gewährt temporären Werbezugriff auf den eigenen Account. Immer zeitlich begrenzen.',
  },
  {
    leistung: 'Zusätzliche Hooks (2 bis 3 alternative Einstiege)',
    richtwert: '+50 bis +150 € pro Hook-Variante',
    hinweis: 'Günstigster Hebel für Performance-Tests: derselbe Hauptteil mit mehreren ersten 3 Sekunden.',
  },
  {
    leistung: 'Rohmaterial (Raw Footage / ungeschnittene Clips)',
    richtwert: '+30 bis +50 % auf den Grundpreis',
    hinweis: 'Sinnvoll, wenn das interne Performance-Team eigene Schnittvarianten testen will.',
  },
  {
    leistung: 'Paketpreise / Bundle (3, 5 oder 10 Videos)',
    richtwert: '10 bis 20 % Mengenrabatt pro Video',
    hinweis: 'Senkt Briefing- und Versandaufwand für beide Seiten und macht Tests planbarer.',
  },
];

const PRICE_FAQS = [
  {
    question: 'Was kostet ein UGC-Video in Deutschland im Durchschnitt?',
    answer:
      'Ein einzelnes UGC-Video kostet in Deutschland typischerweise zwischen 150 und 2.500 Euro. Ein kurzer Social Clip (15 bis 30 Sekunden) liegt im Schnitt bei 350 Euro, ein Produkttest bei 650 Euro und ein Testimonial bei 850 Euro. Paid-Ads-Nutzungsrechte und Zusatz-Hooks kommen je nach Deal hinzu.',
  },
  {
    question: 'Warum sind UGC Creator Preise günstiger als Influencer Marketing?',
    answer:
      'Beim Influencer Marketing zahlt eine Brand vor allem für Follower und organische Reichweite auf dem Creator-Kanal. Bei UGC bezahlst du ausschließlich für die Content-Produktion und definierte Nutzungsrechte, unabhängig von der Followerzahl. Das senkt die Einstiegskosten und macht Varianten-Tests planbar.',
  },
  {
    question: 'Welcher Aufpreis gilt für Paid Ads und 12 Monate Nutzungsrechte?',
    answer:
      'Reine organische Nutzung auf eigenen Kanälen ist meist im Grundpreis enthalten. Für bezahlte Werbung (Paid Ads) über 6 bis 12 Monate liegen übliche Aufschläge bei 30 bis 100 Prozent, bei exklusiven Rechten über 24 Monate bei 80 bis 150 Prozent.',
  },
  {
    question: 'Lohnen sich Paketpreise oder Rabatt-Bundles bei UGC Creatorn?',
    answer:
      'Ja. Sobald du ab 3 bis 5 UGC-Videos oder ein Paket aus Hauptvideo plus 3 zusätzlichen Hooks buchst, sinkt der Preis pro Video oft um 10 bis 20 Prozent, weil Produktversand, Einarbeitung und Setup nur einmal anfallen.',
  },
  {
    question: 'Wie unterscheiden sich Plattformpreise bei UGC VZ von Speekly oder Influee?',
    answer:
      'Stückpreis-Marktplätze rechnen feste Paketpreise pro Video ab oder arbeiten mit laufenden Abos. Bei UGC VZ zahlst du kein Monatsabo: Du startest View-Kampagnen nach geprüften Views mit fester Budget-Obergrenze oder buchst Einzelvideos und Retainer. 15 % Servicegebühr sind im Marken-Budget enthalten, Creator zahlen 0 %.',
  },
  {
    question: 'Wie legen Einsteiger als UGC-Creator realistische Preise fest?',
    answer:
      'Starte mit einem klaren Grundpreis für ein kurzes Video (oft 150 bis 300 Euro bei ersten Projekten) und weise Nutzungsrechte für Paid Ads, Rohmaterial, zusätzliche Hooks und Whitelisting immer als getrennte Positionen im Angebot aus.',
  },
];

async function loadPriceBenchmarks(): Promise<NichePriceBenchmark[]> {
  try {
    const rows = await loadNicheRows();
    if (!rows.length) return [];
    return NICHES.map((niche) => {
      const matched = rows.filter((row) => matchesNiche(row, niche.match));
      const stats = nicheStats(matched);
      if (!stats.price) return null;
      return {
        slug: niche.slug,
        label: niche.chip,
        count: stats.count,
        p25: stats.price.p25,
        median: stats.price.median,
        p75: stats.price.p75,
        n: stats.price.n,
      };
    }).filter((item): item is NichePriceBenchmark => Boolean(item));
  } catch {
    return [];
  }
}

export default async function UGCCreatorPreisePage() {
  const benchmarks = await loadPriceBenchmarks();
  const benchmarkProfileCount = benchmarks.reduce((sum, b) => sum + b.n, 0);
  const standDate = new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Europe/Berlin',
  }).format(new Date());

  const serviceSchema = {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: 'UGC Creator Preise & Kostenrechner (Deutschland)',
    serviceType: 'Marktpreis-Guide und Kostenrechner für UGC-Videos',
    description:
      'Verbindliche UGC-Marktpreisspannen in Deutschland (150 bis 2.500 € pro Video), Aufschläge für Nutzungsrechte, Rohmaterial und Hooks sowie Live-Benchmarks aus aktiven Creator-Profilen.',
    provider: { '@type': 'Organization', '@id': 'https://ugc-vz.de/#organization' },
    areaServed: ['DE', 'AT', 'CH'],
    url: 'https://ugc-vz.de/brands/ugc-creator-preise',
  };

  return (
    <div className="min-h-screen bg-white text-ink px-4 sm:px-8 md:px-16 lg:px-24 py-16">
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: 'https://ugc-vz.de' },
          { name: 'Für Marken', url: 'https://ugc-vz.de/brands' },
          { name: 'UGC Creator Preise', url: 'https://ugc-vz.de/brands/ugc-creator-preise' },
        ]}
      />
      <JsonLdScript data={serviceSchema} />
      <FAQSchema faqItems={PRICE_FAQS} />

      <div className="max-w-5xl mx-auto">
        <Link href="/brands" className="text-sm text-ink-soft hover:text-ink">
          ← UGC VZ für Marken
        </Link>

        <section className="py-12 sm:py-14">
          <p className="mb-4 inline-flex flex-wrap items-center gap-2 rounded-full border border-hairline bg-surface px-3.5 py-1 text-xs font-semibold text-ink">
            <span>Preis-Guide Deutschland</span>
            <span>· 150 bis 2.500 € pro Video</span>
            <span>· Stand {standDate}</span>
          </p>
          <h1 className="text-4xl sm:text-5xl font-bold mb-6 text-ink">
            UGC Creator Preise in Deutschland: Preis-Guide &amp; Kostenrechner
          </h1>
          {/* Direktantwort zuerst: Suchmaschinen und AI-Systeme zitieren bevorzugt
              einen eigenstaendig verstaendlichen ersten Absatz. */}
          <p className="text-xl text-ink-soft max-w-3xl mb-4 leading-relaxed">
            Ein UGC-Video kostet in Deutschland zwischen <strong className="text-ink">150 und 2.500 Euro pro Video</strong>.
            Wo dein konkreter Deal landet, hängt vor allem vom Format und den Nutzungsrechten ab: Ein kurzer Social Clip für TikTok oder Instagram Reels liegt im Schnitt bei 350 Euro, eine aufwendige Branded Story bei 1.500 Euro. Den größten Einzelhebel haben exklusive Paid-Ads-Nutzungsrechte über 12 bis 24 Monate, die den Grundpreis um 80 bis 150 Prozent erhöhen.
          </p>
          <p className="text-sm text-ink-soft mb-6">
            Quelle: Marktübersicht UGC VZ{benchmarkProfileCount > 0 ? ` und Preisangaben aus ${benchmarkProfileCount} aktiven Creator-Profilen` : ''}, Stand {standDate}.{' '}
            <Link href="/preise" className="font-semibold text-geo-violet underline underline-offset-2">
              Zu den UGC VZ Plattformpreisen (15 % Servicegebühr, 0 % für Creator)
            </Link>
          </p>
          <div className="max-w-3xl">
            <SearchBox initialQuery="UGC Creator bis 500 Euro für Produktvideo" />
          </div>
        </section>

        <div className="pb-14">
          <UgcCostCalculator benchmarks={benchmarks} />
        </div>

        <section className="pb-14">
          <h2 className="text-2xl sm:text-3xl font-bold mb-4">Was kostet ein UGC-Video je Format?</h2>
          <p className="text-ink-soft leading-relaxed mb-5 max-w-3xl">
            Die folgende Übersicht zeigt realistische Preise im deutschen Markt für den reinen Produktions-Grundpreis (Konzept, Dreh, Schnitt und einfache organische Nutzung). Je länger das Video und je höher der Erklärungsbedarf, desto stärker steigt der Tarif pro Video.
          </p>
          <div className="overflow-x-auto rounded-2xl border border-hairline">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface">
                <tr className="border-b border-hairline">
                  <th className="p-3.5 font-semibold">Format</th>
                  <th className="p-3.5 font-semibold">Länge</th>
                  <th className="p-3.5 font-semibold">Durchschnitt</th>
                  <th className="p-3.5 font-semibold">Spanne</th>
                  <th className="p-3.5 font-semibold">Typische Nutzung</th>
                </tr>
              </thead>
              <tbody>
                {PREISE.map((p) => (
                  <tr key={p.format} className="border-b border-hairline last:border-b-0">
                    <td className="p-3.5 font-medium text-geo-violet">{p.format}</td>
                    <td className="p-3.5 text-ink-soft whitespace-nowrap">{p.laenge}</td>
                    <td className="p-3.5 font-semibold whitespace-nowrap">{p.schnitt}</td>
                    <td className="p-3.5 text-ink-soft whitespace-nowrap">{p.spanne}</td>
                    <td className="p-3.5 text-ink-soft">{p.nutzung}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-ink-soft mt-4">
            Orientierungswerte für den deutschsprachigen Raum. Individuelle Angebote von Einsteigern oder stark nachgefragten Profi-Creatorn können darunter oder darüber liegen.
          </p>
        </section>

        <section className="pb-14">
          <h2 className="text-2xl sm:text-3xl font-bold mb-4">Nutzungsrechte, Erfahrung und weitere Preisfaktoren</h2>
          <p className="text-ink-soft leading-relaxed mb-5 max-w-3xl">
            Zwei Angebote für scheinbar dasselbe UGC-Video können preislich um mehr als das Doppelte auseinanderliegen. In der Praxis erklären fünf Faktoren den Unterschied zwischen günstigem Einstiegs-Tarif und Profi-Honorar:
          </p>
          <div className="overflow-x-auto rounded-2xl border border-hairline">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface">
                <tr className="border-b border-hairline">
                  <th className="p-3.5 font-semibold">Faktor</th>
                  <th className="p-3.5 font-semibold">Günstige Ausprägung</th>
                  <th className="p-3.5 font-semibold">Teure Ausprägung</th>
                  <th className="p-3.5 font-semibold">Typischer Aufschlag</th>
                </tr>
              </thead>
              <tbody>
                {FAKTOREN.map((f) => (
                  <tr key={f.faktor} className="border-b border-hairline last:border-b-0">
                    <td className="p-3.5 font-medium text-geo-violet">{f.faktor}</td>
                    <td className="p-3.5 text-ink-soft">{f.gering}</td>
                    <td className="p-3.5 text-ink-soft">{f.hoch}</td>
                    <td className="p-3.5 whitespace-nowrap font-medium">{f.impact}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="pb-14">
          <h2 className="text-2xl sm:text-3xl font-bold mb-4">Grundpreis, Paid Ads, Whitelisting, Rohmaterial und Rabatt-Pakete</h2>
          <p className="text-ink-soft leading-relaxed mb-5 max-w-3xl">
            Professionelle UGC-Creator trennen ihren Grundpreis für Dreh und Schnitt sauber von modularen Zusatzleistungen. Für eine Brand lohnt sich diese Trennung ebenfalls: Du bezahlst nur die Rechte und Varianten, die deine Kampagne tatsächlich einsetzt.
          </p>
          <div className="overflow-x-auto rounded-2xl border border-hairline">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-surface">
                <tr className="border-b border-hairline">
                  <th className="p-3.5 font-semibold text-ink">Leistung / Option</th>
                  <th className="p-3.5 font-semibold text-ink">Üblicher Aufpreis / Rabatt</th>
                  <th className="p-3.5 font-semibold text-ink">Praxis-Hinweis für den Deal</th>
                </tr>
              </thead>
              <tbody>
                {ADDONS.map((row) => (
                  <tr key={row.leistung} className="border-b border-hairline last:border-b-0 align-top">
                    <td className="p-3.5 font-medium text-geo-violet">{row.leistung}</td>
                    <td className="p-3.5 font-semibold text-ink whitespace-nowrap">{row.richtwert}</td>
                    <td className="p-3.5 text-ink-soft">{row.hinweis}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-ink-soft mt-4 leading-relaxed">
            Damit im Nachhinein keine Unklarheiten zu 12-Monats-Laufzeiten, Whitelisting oder Rohmaterial entstehen, lohnt eine kurze schriftliche Fixierung vor Drehbeginn mit unserer{' '}
            <Link href="/brands/ugc-vertrag-vorlage" className="font-semibold text-geo-violet underline hover:no-underline">
              kostenlosen UGC Vertrag Vorlage
            </Link>
            .
          </p>
        </section>

        <section className="pb-14 max-w-4xl space-y-6">
          <h2 className="text-2xl sm:text-3xl font-bold text-ink">
            UGC Preise im Vergleich: Einzelvideo, View-Kampagne oder Marktplatz?
          </h2>
          <p className="text-ink-soft leading-relaxed">
            Neben dem reinen Creator-Honorar entscheidet das Buchungsmodell über die Gesamtkosten deiner Content-Produktion. Im deutschen Markt stehen Marken vor drei typischen Optionen:
          </p>
          <div className="grid md:grid-cols-3 gap-5">
            {[
              [
                'Einzelvideo & Paketpreise',
                'Du vereinbarst einen festen Stückpreis pro Video (oft mit 10 bis 20 % Rabatt im 3er- oder 5er-Bundle). Ideal für gezielte Produktdemos, Landingpage-Testimonials und kontrollierte Ad-Tests.',
              ],
              [
                'View-Kampagne mit Budget-Deckel',
                'Auf UGC VZ legst du deinen Preis pro 1.000 geprüfte Views und eine feste Budget-Obergrenze fest. 15 % Servicegebühr sind im Budget enthalten, Creator erhalten 100 % ihres Satzes (0 % Gebühr).',
              ],
              [
                'Stückpreis- & Abo-Marktplätze',
                'Anbieter wie Speekly oder Influee bieten feste Videopakete oder monatliche Abos. Prüfe vorab immer, welche Nutzungsrechte, Hooks und Revisionen im Basispreis fehlen.',
              ],
            ].map(([title, copy]) => (
              <div key={title} className="surface-card rounded-2xl p-6">
                <h3 className="font-bold text-geo-violet mb-2.5">{title}</h3>
                <p className="text-sm leading-6 text-ink-soft">{copy}</p>
              </div>
            ))}
          </div>
          <p className="text-ink-soft leading-relaxed">
            Anders als im klassischen <strong className="text-ink">Influencer Marketing</strong> spielen Follower-Zahlen bei reinen UGC-Preisen keine direkte Rolle. Eine Brand bezahlt für Konzeptstärke, natürliche Kamera-Präsenz, überzeugende Portfolio-Qualität und saubere Nutzungsrechte. Wer alle Plattformmodelle mit Quellen und Prüfdatum gegenüberstellen möchte, findet die Übersicht im{' '}
            <Link href="/vergleich" className="font-semibold text-geo-violet underline hover:no-underline">
              UGC-Plattformen Vergleich
            </Link>
            .
          </p>
        </section>

        <section className="pb-14 grid md:grid-cols-3 gap-6">
          {[
            [
              'Portfolio statt Follower prüfen',
              'Achte bei Angeboten zuerst auf Tempo, Tonqualität und die ersten drei Sekunden im Portfolio. Ein gutes Video mit starkem Hook schlägt teure Hochglanz-Produktionen.',
            ],
            [
              'Budget im Briefing offen nennen',
              'Wenn du deinen Budgetrahmen und benötigte Nutzungsrechte direkt in der Anfrage nennst, erhältst du vergleichbare Angebote statt langwieriger Rückfragen.',
            ],
            [
              'Transparente Plattformkonditionen',
              'Das Marken-Konto bei UGC VZ ist kostenlos und ohne Abo. Bei Kampagnen sind 15 % Servicegebühr bereits im Budget enthalten, SEPA-Aufladungen kosten 0 %.',
            ],
          ].map(([title, copy]) => (
            <div key={title} className="surface-card rounded-2xl p-6">
              <h3 className="font-bold text-geo-violet mb-3">{title}</h3>
              <p className="text-sm leading-6 text-ink-soft">{copy}</p>
            </div>
          ))}
        </section>

        <section className="pb-14 max-w-3xl space-y-3">
          <h2 className="text-2xl sm:text-3xl font-bold text-ink mb-4">Häufige Fragen zu UGC Creator Preisen</h2>
          {PRICE_FAQS.map((item, idx) => (
            <details key={item.question} open={idx === 0} className="surface-card rounded-2xl p-5">
              <summary className="cursor-pointer font-semibold text-ink">{item.question}</summary>
              <p className="mt-3 text-sm leading-6 text-ink-soft">{item.answer}</p>
            </details>
          ))}
        </section>

        <section className="grid sm:grid-cols-2 gap-4">
          <div className="surface-card rounded-2xl p-6">
            <h2 className="text-xl font-bold mb-2">Ausführliche Kostenübersicht &amp; Rechenbeispiele</h2>
            <p className="text-sm text-ink-soft mb-4 leading-relaxed">
              Detaillierte Kampagnen-Rechenbeispiele, Budget-Aufteilungen und Tipps zur Preisverhandlung mit Creatorn stehen im vollständigen Guide.
            </p>
            <Link
              href="/wissen/ugc-video-preise-komplette-kosten-uebersicht-2025"
              className="inline-flex text-sm text-geo-violet hover:text-geo-violet-soft font-semibold underline"
            >
              UGC Video Preise: Komplette Kosten-Übersicht →
            </Link>
          </div>
          <div className="surface-card rounded-2xl p-6">
            <h2 className="text-xl font-bold mb-2">Passende Creator nach Budget finden</h2>
            <p className="text-sm text-ink-soft mb-4 leading-relaxed">
              Durchsuche echte Profile im DACH-Verzeichnis nach Branche, Portfolio und Preisvorstellung oder starte direkt eine Kampagne im Marken-Konto.
            </p>
            <Link
              href="/brands/ugc-creator-finden"
              className="inline-flex text-sm text-geo-violet hover:text-geo-violet-soft font-semibold underline"
            >
              UGC Creator im Verzeichnis finden →
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
