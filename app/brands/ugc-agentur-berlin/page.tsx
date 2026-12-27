import type { Metadata } from 'next';
import { pageMetadata } from '@/utils/seo-metadata';
import Link from 'next/link';
import { CREATOR_COUNT_LABEL } from '@/app/lib/creator-count';
import { STANDARD_BRAND_FEE_RATE } from '@/app/lib/platform-pricing';
import { MANAGED_PRICE } from '@/app/lib/production-offer';
import BreadcrumbSchema from '../../components/BreadcrumbSchema';
import FAQSchema from '../../components/FAQSchema';

export const metadata: Metadata = pageMetadata({
  path: '/brands/ugc-agentur-berlin',
  title: 'UGC Agentur Berlin & Deutschland oder Plattform?',
  description: `UGC Agentur Berlin gesucht? Vergleiche Self-Service ohne Abo mit betreuter Videoproduktion durch famefact in Berlin, ${MANAGED_PRICE}.`,
});

const FEE = `${STANDARD_BRAND_FEE_RATE * 100} %`;

const VERGLEICH = [
  { punkt: 'Creator-Auswahl', self: 'Du vergleichst Profile und Arbeitsproben selbst', betreut: 'famefact wählt passende Creator aus' },
  { punkt: 'Briefing und Konzept', self: 'Schreibst du', betreut: 'Enthalten, inklusive Einstieg ins Video' },
  { punkt: 'Dreh und Schnitt', self: 'Macht der Creator, du nimmst ab', betreut: 'Enthalten, mit Qualitätskontrolle' },
  { punkt: 'Korrekturen und Rechte', self: 'Vereinbarst du mit dem Creator', betreut: 'Eine Korrekturrunde und 90 Tage Nutzungsrechte für bezahlte Anzeigen' },
  { punkt: 'Kosten', self: `Honorar oder Preis pro 1.000 Views, ${FEE} Servicegebühr im Kampagnenbudget enthalten`, betreut: MANAGED_PRICE },
];

const AGENTUR_FAQS = [
  {
    question: 'Was macht eine User Generated Content Agentur?',
    answer:
      'Eine User Generated Content Agentur organisiert Videos, die Creator im Stil echter Nutzer drehen. Typische Aufgaben sind Creator-Auswahl, Briefing, Konzept, Abstimmung, Schnitt, Qualitätskontrolle und die Klärung der Nutzungsrechte.',
  },
  {
    question: 'Ist UGC VZ eine UGC Agentur?',
    answer:
      'UGC VZ ist eine Plattform mit Creator-Verzeichnis, keine klassische Agentur. Betreiber ist die track by track GmbH in Berlin, das Team hinter der Social-Media-Agentur famefact. Wer die Produktion abgeben möchte, kann sie bei famefact als betreutes Angebot anfragen.',
  },
  {
    question: 'Was kostet die betreute UGC-Produktion?',
    answer: `Die betreute Produktion mit famefact kostet ${MANAGED_PRICE}. Eine Korrekturrunde und 90 Tage Nutzungsrechte für bezahlte Anzeigen sind enthalten. Ab zehn Videos gibt es ein individuelles Angebot.`,
  },
  {
    question: 'Muss eine UGC Agentur in Berlin sitzen, wenn ich in Berlin verkaufe?',
    answer:
      'Meist nicht. Viele Creator drehen bei sich zu Hause, das Produkt kommt per Versand. Der Standort Berlin zählt vor allem, wenn du persönliche Termine möchtest oder Drehorte in der Stadt brauchst.',
  },
];

export default function UGCAgenturBerlinPage() {
  return (
    <div className="min-h-screen bg-white text-ink px-4 sm:px-8 md:px-16 lg:px-24 py-16">
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: 'https://ugc-vz.de' },
          { name: 'Für Marken', url: 'https://ugc-vz.de/brands' },
          { name: 'UGC Agentur Berlin', url: 'https://ugc-vz.de/brands/ugc-agentur-berlin' },
        ]}
      />
      <FAQSchema faqItems={AGENTUR_FAQS} />

      <div className="max-w-5xl mx-auto">
        <Link href="/brands" className="text-sm text-ink-soft hover:text-ink">UGC VZ für Marken</Link>
        <section className="py-14">
          <h1 className="text-4xl sm:text-5xl font-bold mb-6 text-ink">UGC Agentur Berlin oder Creator direkt finden?</h1>
          <p className="text-xl text-ink-soft max-w-3xl leading-relaxed mb-4">
            Eine UGC Agentur lohnt sich, wenn du Auswahl, Briefing und Produktion abgeben willst. Für einzelne Videos und erste Tests reicht oft die direkte Buchung. Bei UGC VZ geht beides: Du wählst selbst aus {CREATOR_COUNT_LABEL} Creator-Profilen oder lässt das Team von famefact in Berlin produzieren, {MANAGED_PRICE}.
          </p>
          <p className="text-ink-soft max-w-3xl leading-relaxed mb-8">
            Ein Abo brauchst du für keinen der beiden Wege.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/brands" className="inline-flex bg-geo-violet hover:bg-geo-violet-soft text-white font-semibold py-3 px-6 rounded-full">
              UGC Creator finden
            </Link>
            <Link href="/preise#videopakete" className="inline-flex border border-hairline bg-white hover:border-geo-violet text-ink font-semibold py-3 px-6 rounded-full">
              Produktion anfragen
            </Link>
          </div>
        </section>

        <section className="surface-card rounded-3xl p-8">
          <h2 className="text-2xl font-bold text-geo-violet mb-4">Wann reicht die Plattform, wann braucht es Agentur-Support?</h2>
          <div className="grid md:grid-cols-2 gap-6 text-ink-soft">
            <div>
              <h3 className="font-bold text-ink mb-2">Plattform reicht oft bei</h3>
              <p>einzelnen Produktvideos, Tests, kleineren Kampagnen, Creator-Recherche und ersten UGC-Experimenten.</p>
            </div>
            <div>
              <h3 className="font-bold text-ink mb-2">Agentur-Support hilft bei</h3>
              <p>Briefing, Rechteklärung, Paid-Social-Adaption, Creator-Steuerung, Reporting und größeren Kampagnen-Setups.</p>
            </div>
          </div>
          <p className="mt-6 pt-5 border-t border-hairline text-sm text-ink-soft flex flex-wrap gap-x-4 gap-y-2">
            <Link href="/brands/ugc-creator-finden" className="font-semibold text-geo-violet underline hover:no-underline">Creator im Verzeichnis finden</Link>
            <Link href="/preise" className="font-semibold text-geo-violet underline hover:no-underline">Preise &amp; Konditionen</Link>
            <Link href="/tiktok-shop-moderatoren" className="font-semibold text-[#C90522] underline hover:no-underline">TikTok Shop Live-Moderatoren</Link>
            <Link href="/b2b" className="font-semibold text-geo-violet underline hover:no-underline">B2B LinkedIn Creator</Link>
            <Link href="/brands/ugc-kosten-rechner" className="font-semibold text-geo-violet underline hover:no-underline">UGC Kosten Rechner</Link>
            <Link href="/brands/ugc-vertrag-vorlage" className="font-semibold text-geo-violet underline hover:no-underline">Vertragsvorlage</Link>
          </p>
        </section>

        <section className="pt-14">
          <h2 className="text-2xl sm:text-3xl font-bold mb-4">User Generated Content Agentur oder Self-Service: der Vergleich</h2>
          <p className="text-ink-soft leading-relaxed mb-5 max-w-3xl">
            Beide Wege führen zu Videos von echten Creatorn. Der Unterschied liegt darin, wer die Arbeit rund um den Dreh übernimmt.
          </p>
          <div className="overflow-x-auto rounded-2xl border border-hairline">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface">
                <tr className="border-b border-hairline">
                  <th scope="col" className="p-3.5 font-semibold">Aufgabe</th>
                  <th scope="col" className="p-3.5 font-semibold">Self-Service auf UGC VZ</th>
                  <th scope="col" className="p-3.5 font-semibold">Betreute Produktion mit famefact</th>
                </tr>
              </thead>
              <tbody>
                {VERGLEICH.map((row) => (
                  <tr key={row.punkt} className="border-b border-hairline last:border-b-0 align-top">
                    <th scope="row" className="p-3.5 font-medium text-geo-violet">{row.punkt}</th>
                    <td className="p-3.5 text-ink-soft">{row.self}</td>
                    <td className="p-3.5 text-ink-soft">{row.betreut}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="pt-14 max-w-3xl">
          <h2 className="text-2xl sm:text-3xl font-bold mb-4">UGC Agentur in Deutschland auswählen: fünf Fragen vor dem Angebot</h2>
          <p className="text-ink-soft leading-relaxed mb-5">
            UGC Agenturen rechnen unterschiedlich ab. Mit diesen Fragen werden Angebote vergleichbar:
          </p>
          <ol className="list-decimal space-y-2.5 pl-5 leading-relaxed text-ink-soft">
            <li>Welche Creator kommen infrage, und siehst du ihre Arbeitsproben vor der Zusage?</li>
            <li>Welche Nutzungsrechte sind enthalten, für welche Kanäle und wie lange?</li>
            <li>Wie viele Korrekturrunden und Hook-Varianten stecken im Preis?</li>
            <li>Gibt es eine Mindestlaufzeit oder eine Mindestmenge an Videos?</li>
            <li>Wie viel vom Budget geht an die Creator und wie viel an die Agentur?</li>
          </ol>
          <p className="text-ink-soft leading-relaxed mt-5">
            Richtwerte für Honorare findest du unter{' '}
            <Link href="/brands/ugc-creator-preise" className="font-semibold text-geo-violet underline hover:no-underline">UGC Creator Preise</Link>
            , andere Anbieter im{' '}
            <Link href="/vergleich" className="font-semibold text-geo-violet underline hover:no-underline">UGC-Plattformen Vergleich</Link>
            . Passende Profile zeigt das{' '}
            <Link href="/brands/ugc-creator-finden" className="font-semibold text-geo-violet underline hover:no-underline">Creator-Verzeichnis</Link>
            .
          </p>
        </section>

        <section className="pt-14 max-w-3xl space-y-3">
          <h2 className="text-2xl sm:text-3xl font-bold text-ink mb-4">Häufige Fragen zur UGC Agentur</h2>
          {AGENTUR_FAQS.map((item, idx) => (
            <details key={item.question} open={idx === 0} className="surface-card rounded-2xl p-5">
              <summary className="cursor-pointer font-semibold text-ink">{item.question}</summary>
              <p className="mt-3 text-sm leading-6 text-ink-soft">{item.answer}</p>
            </details>
          ))}
        </section>
      </div>
    </div>
  );
}
