import type { Metadata } from 'next';
import Link from 'next/link';
import BrandOffers from '@/app/components/BrandOffers';
import { MANAGED_PRICE, productionEstimate, productionOffer } from '@/app/lib/production-offer';
import BreadcrumbSchema from '@/app/components/BreadcrumbSchema';
import ViewBudgetCalculator from '@/app/components/ViewBudgetCalculator';
import JsonLdScript from '@/app/wissen/[slug]/JsonLdScript';
import { getActivePromo } from '@/app/lib/platform-pricing';
import { pageMetadata } from '@/utils/seo-metadata';

export const revalidate = 300;

export const metadata: Metadata = pageMetadata({
  path: '/preise',
  title: 'Preise: Was kostet UGC VZ?',
  description:
    `Self-Service mit 15 % Servicegebühr im Budget oder betreute UGC-Produktion mit famefact ${MANAGED_PRICE}. Kein Abo. Creator zahlen 0 %.`,
});

const PRICING_FAQS = [
  {
    q: 'Wie viel kosten mehrere betreute Videos?',
    a: `Drei Videos kosten ${productionEstimate(3)}, fünf Videos ${productionEstimate(5)}. Ab zehn Videos kalkulieren wir individuell. Zusätzliche Varianten, längere Nutzungsrechte und aufwendige Drehs bieten wir separat an. Die 15 % Servicegebühr des Self-Service kommen hier nicht hinzu.`,
  },
  {
    q: 'Wofür ist die Servicegebühr?',
    a: 'Für die Prüfung jedes Beitrags, die Zahlungsabwicklung, Gutschriften für Creator und deinen Report. Sie ist im Budget enthalten.',
  },
  {
    q: 'Kostet mich UGC VZ als Creator etwas?',
    a: 'Nein. Du bekommst 100 % deiner Netto-Vergütung (0 % Plattformgebühr; bei deutscher Regelbesteuerung zzgl. 19 % USt. per automatischer Gutschrift). Standard-SEPA-Auszahlungen sind kostenlos; nur für optionale Sofortauszahlungen (Instant Payout in DE/AT) berechnet Stripe 1 % (mind. 0,40 €).',
  },
  {
    q: 'Welche Zahlungsarten gibt es für Marken und wie läuft die Umsatzsteuer?',
    a: 'SEPA-Lastschrift und Überweisung auf deine virtuelle DE-IBAN sind kostenfrei (0 % Aufschlag); bei Kartenzahlung (inkl. Apple Pay / Google Pay) fallen 3 % Kartengebühr netto an. Alle Beträge verstehen sich netto zzgl. ggf. gesetzlicher USt. (DE: 19 %, EU mit gültiger USt-IdNr.: 0 % Reverse Charge, Drittland wie Schweiz: 0 %).',
  },
  {
    q: 'Gibt es ein Abo oder eine Mindestlaufzeit?',
    a: 'Nein. Dein Konto ist kostenlos, es gibt kein monatliches Abo und keine Einrichtungsgebühr. Im Self-Service legst du dein Kampagnenbudget fest. Für eine betreute Produktion erhältst du ein separates Angebot.',
  },
  {
    q: 'Kann ich mehr ausgeben als meine Budget-Obergrenze?',
    a: 'Nein. Jede View-Kampagne hat eine feste Budget-Obergrenze. Summe aus Creator-Auszahlungen und Servicegebühr liegt nie darüber.',
  },
];

export default function PreisePage() {
  const promo = getActivePromo(new Date());

  const serviceSchema = {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: 'UGC VZ Plattformpreise & Gebührenmodell',
    serviceType: 'UGC Creator Kampagnen-Plattform',
    url: 'https://ugc-vz.de/preise',
    description:
      'Kein Monatsabo, 15 % Servicegebühr transparent im Marken-Budget enthalten, 0 % Plattformgebühr für Creator. View-Kampagnen mit Budget-Obergrenze, Einzelvideos und Retainer.',
    provider: { '@type': 'Organization', '@id': 'https://ugc-vz.de/#organization', name: 'UGC VZ' },
    areaServed: ['DE', 'AT', 'CH'],
    offers: [
      {
        '@type': 'Offer',
        name: 'Marken- und Creator-Konto ohne Monatsabo',
        price: '0',
        priceCurrency: 'EUR',
        description: 'Kostenloses Konto ohne Grundgebühr. 15 % Servicegebühr im Kampagnenbudget enthalten, 0 % Gebühr für Creator.',
      },
      productionOffer,
    ],
  };

  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: PRICING_FAQS.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.a,
      },
    })),
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#202124]">
      <BreadcrumbSchema
        items={[
          { name: 'Startseite', url: 'https://ugc-vz.de' },
          { name: 'Preise', url: 'https://ugc-vz.de/preise' },
        ]}
      />
      <JsonLdScript data={serviceSchema} />
      <JsonLdScript data={faqSchema} />

      <div className="mx-auto max-w-5xl px-4 pb-24 pt-14 sm:px-8 sm:pt-20">
        <section className="max-w-3xl">
          <p className="text-sm font-medium text-[#5C6470]">Transparente Preise ohne Abo</p>
          <h1 className="mt-2 text-4xl font-bold leading-tight tracking-tight text-[#202124] sm:text-6xl">
            Was kostet UGC VZ?
          </h1>
          <p className="mt-5 text-lg leading-7 text-[#5C6470]">
            Wähle deine Creator selbst oder überlass die Produktion dem Team von famefact. Beides geht ohne Abo.
          </p>
          {promo.active && (
            <div className="mt-5 inline-flex flex-wrap items-center gap-2 rounded-2xl border border-[#06458F]/15 bg-[#EBF2FA] px-4 py-2.5 text-sm font-semibold text-[#202124]">
              <span>
                Black Friday bis Cyber Monday: 10 % statt regulär 15 % Servicegebühr. Gilt für Buchungen und Aufladungen bis Mo 30.11.2026, 23:59 Uhr.
              </span>
            </div>
          )}
        </section>

        <div className="mt-8">
          <BrandOffers surface="preise" />
        </div>

        {/* Einfache Preistabelle */}
        <section className="mt-12 space-y-6">
          <div className="rounded-[20px] border border-[#DCE2EA] bg-white p-6 shadow-[0_1px_2px_rgba(18,18,18,.06),0_8px_24px_rgba(18,18,18,.06)] sm:p-8">
            <h2 className="text-2xl font-bold tracking-tight text-[#202124]">Self-Service für Marken</h2>
            <dl className="mt-6 grid gap-x-10 lg:grid-cols-2">
              {[
                {
                  t: 'Konto',
                  v: 'Kostenlos, kein Abo',
                },
                {
                  t: 'Einzelvideo',
                  v: '1 oder mehrere fertige UGC-Videos zum Festpreis (auch ohne Posting als reine Ad-Datei), Auszahlung erst nach Abnahme',
                },
                {
                  t: 'View-Kampagne',
                  v: 'Dein Preis pro 1.000 geprüfte Views, höchstens bis zu deiner festen Budget-Obergrenze',
                },
                {
                  t: 'Servicegebühr',
                  v: promo.active
                    ? 'Aktionssatz 10 % bis Mo 30.11., 23:59 Uhr (regulär 15 % fest, schon im Budget enthalten)'
                    : '15 % fest, schon in deinem Budget enthalten (Sonderbranchen individuell)',
                },
                {
                  t: 'Monats-Retainer',
                  v: 'Dauerhafte Zusammenarbeit wie mit einem externen Dienstleister: festes Monats-Honorar für laufende Clips (z. B. 4 Videos/Monat), optional plus Affiliate-Provision',
                },
                {
                  t: 'Zahlungsarten & USt.',
                  v: 'SEPA-Lastschrift & Überweisung (virtuelle DE-IBAN): 0 % Aufschlag · Karte / Apple Pay / Google Pay: +3 % Kartengebühr (separat ausgewiesen). Alle Beträge netto zzgl. ggf. gesetzlicher USt. (DE 19 %, EU mit gültiger USt-IdNr. 0 % Reverse Charge, Drittland 0 %).',
                },
              ].map((row) => (
                <div key={row.t} className="border-t border-[#DCE2EA] py-4">
                  <dt className="text-sm font-semibold text-[#202124]">{row.t}</dt>
                  <dd className="mt-1 text-sm leading-6 text-[#5C6470]">{row.v}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href="/brand?tab=signup"
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#06458F] px-6 text-sm font-semibold text-white hover:bg-[#053673] transition-opacity hover:opacity-90"
              >
                Kampagne starten
              </Link>
              <Link
                href="/brands"
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-[#DCE2EA] bg-white px-5 text-sm font-semibold text-[#202124] transition-colors hover:border-[#06458F]"
              >
                So läuft eine Kampagne
              </Link>
            </div>
          </div>

          {/* Creator-Box */}
          <div className="grid gap-6 rounded-[20px] bg-[#062A59] p-6 text-[#F5F7FA] sm:p-8 lg:grid-cols-12 lg:items-center">
            <p className="font-display text-6xl font-bold tabular-nums text-white lg:col-span-3 lg:text-7xl">0&nbsp;%</p>
            <div className="lg:col-span-6">
            <p className="text-sm font-medium text-white/80">Für Creator</p>
            <h2 className="mt-1 text-2xl font-bold text-white">Der Satz gehört dir. Wir ziehen nichts ab.</h2>
            <p className="mt-3 text-sm leading-6 text-[#F5F7FA]/80">
              Anmeldung und Teilnahme sind für Creator kostenlos. Ob Einzelvideo zum Festpreis (z. B. 250 €), View-Satz pro 1.000 Views oder dauerhafter Monats-Retainer wie ein externer Dienstleister: 100 % deines Honorars kommen bei dir an.
            </p>
            </div>
            <div className="lg:col-span-3">
              <Link
                href="/creator"
                className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#EBF2FA] px-5 text-sm font-bold text-[#202124] transition-opacity hover:opacity-90"
              >
                Kostenlos mitmachen
              </Link>
            </div>
          </div>
        </section>

        {/* Budget-Rechner */}
        <section id="rechner" className="mt-14">
          <ViewBudgetCalculator initialPromo={promo} />
        </section>

        {/* FAQ */}
        <section className="mx-auto mt-16 max-w-3xl">
          <h2 className="text-2xl font-bold tracking-tight text-[#202124] sm:text-3xl">Häufige Fragen zu den Preisen</h2>
          <div className="mt-6 space-y-3">
            {PRICING_FAQS.map((item) => (
              <details
                key={item.q}
                className="group rounded-card border border-[#DCE2EA] bg-white px-5"
              >
                <summary className="flex min-h-[60px] cursor-pointer list-none items-center justify-between gap-4 py-4 text-base font-semibold text-[#202124] [&::-webkit-details-marker]:hidden">
                  <span>{item.q}</span>
                  <span aria-hidden="true" className="shrink-0 text-xl font-normal text-[#5C6470] transition-transform duration-200 group-open:rotate-45 motion-reduce:transition-none">+</span>
                </summary>
                <p className="pb-5 text-sm leading-6 text-[#5C6470]">{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Weitere Rechner- & Marktpreis-Links */}
        <section className="mt-14 rounded-[20px] border border-[#DCE2EA] bg-white p-6 sm:p-8">
          <h2 className="text-lg font-bold text-[#202124]">Weiterführende Preisinfos</h2>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link
              href="/brands/ugc-kosten-rechner"
              className="inline-flex min-h-[44px] items-center rounded-xl border border-[#DCE2EA] px-4 text-sm font-semibold text-[#202124] transition-colors hover:border-[#06458F]"
            >
              UGC-Kostenrechner
            </Link>
            <Link
              href="/brands/ugc-creator-preise"
              className="inline-flex min-h-[44px] items-center rounded-xl border border-[#DCE2EA] px-4 text-sm font-semibold text-[#202124] transition-colors hover:border-[#06458F]"
            >
              Creator-Preise in Deutschland
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
