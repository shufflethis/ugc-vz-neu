import type { Metadata } from 'next';
import { pageMetadata } from '@/utils/seo-metadata';
import Link from 'next/link';
import BreadcrumbSchema from '../../components/BreadcrumbSchema';
import JsonLdScript from '../../wissen/[slug]/JsonLdScript';
import SearchBox from '../../components/SearchBox';
import { CREATOR_COUNT_LABEL } from '../../lib/creator-count';

export const metadata: Metadata = pageMetadata({
  path: '/brands/ugc-plattform-deutschland',
  title: 'UGC Plattform Deutschland',
  description:
    `UGC VZ ist die UGC Plattform für Deutschland: ${CREATOR_COUNT_LABEL} DACH-Creator finden, View-Kampagnen mit Budget-Deckel im Marken-Konto starten oder Einzelvideos beauftragen. Ohne Monatsabo.`,
});

const faqs = [
  {
    question: 'Was kostet eine UGC Plattform?',
    answer:
      'Das hängt vom Modell ab. Viele Marktplätze verlangen ein Monatsabo oder Stückpreise pro Video. Bei UGC VZ gibt es kein Monatsabo: In deinem Marken-Konto legst du pro Kampagne ein festes Budget-Limit fest (15 % Servicegebühr im Marken-Budget enthalten, 0 % für Creator). Unternehmen zahlen an UGC VZ, und UGC VZ zahlt die Creator nach Prüfung aus.',
  },
  {
    question: 'Wie schnell bekomme ich passende Creator vorgeschlagen?',
    answer:
      'Du beschreibst deine Kampagne in eigenen Worten, ein Sprachmodell strukturiert die Anfrage und du bekommst dazu passende Profile angezeigt. Die Auswahl triffst du selbst. Du kannst direkt im Marken-Konto eine Kampagne starten und ausgewählte Creator einladen.',
  },
  {
    question: 'Brauche ich eine Agentur, um UGC zu produzieren?',
    answer:
      'Nein. Suche und Marken-Konto auf UGC VZ funktionieren komplett im Self-Service ohne Agentur. Wer Kampagnenmanagement abgeben möchte, kann das optional als kostenpflichtige Agenturleistung dazubuchen.',
  },
  {
    question: 'Wem gehören die Nutzungsrechte an einem UGC Video?',
    answer:
      'Zunächst dem Creator, der es produziert hat. Welche Rechte auf die Marke übergehen, regelt ihr vor Drehbeginn: Laufzeit, Kanäle, Märkte und ob Paid Ads eingeschlossen sind. Bei Kampagnen im Marken-Konto legst du den Rechteumfang direkt im Briefing fest; bei individuellen Absprachen nutzt du zum Beispiel unsere kostenlose Vertragsvorlage.',
  },
  {
    question: 'Was unterscheidet UGC von Influencer Marketing?',
    answer:
      'Beim Influencer Marketing kaufst du Reichweite: Der Creator veröffentlicht auf seinem eigenen Kanal. Bei UGC kaufst du Content: Du bekommst Videos, die du selbst ausspielst, meist als UGC Ads über deine eigenen Konten. Deshalb zählt bei UGC nicht die Followerzahl, sondern ob das Material zu deiner Markenidentität passt und in den ersten Sekunden funktioniert.',
  },
];

export default function UGCPlattformDeutschlandPage() {
  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.question,
      acceptedAnswer: { '@type': 'Answer', text: f.answer },
    })),
  };

  return (
    <div className="min-h-screen bg-white text-ink px-4 sm:px-8 md:px-16 lg:px-24 py-16">
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: 'https://ugc-vz.de' },
          { name: 'Marken', url: 'https://ugc-vz.de/brands' },
          { name: 'UGC Plattform Deutschland', url: 'https://ugc-vz.de/brands/ugc-plattform-deutschland' },
        ]}
      />
      <JsonLdScript data={faqSchema} />

      <div className="max-w-5xl mx-auto">
        <Link href="/brands" className="text-sm text-ink-soft hover:text-ink">
          UGC VZ für Marken
        </Link>

        <section className="py-14">
          <h1 className="text-4xl sm:text-5xl font-bold mb-6 text-ink">
            UGC Plattform für Deutschland: Creator finden ohne Agentur
          </h1>
          {/* Direktantwort zuerst: Suchmaschinen und AI-Systeme zitieren bevorzugt
              einen ersten Absatz, der ohne den Rest der Seite verstaendlich ist. */}
          <p className="text-xl text-ink-soft max-w-3xl mb-6 leading-relaxed">
            UGC VZ verbindet ein <strong className="text-ink">kuratiertes Creator-Verzeichnis im DACH-Raum ({CREATOR_COUNT_LABEL} Profile)</strong> mit
            einem eigenen <strong className="text-ink">Marken-Konto für Kampagnen, Beitragsprüfung, zentrale Abrechnung und Live-Reporting</strong>.
            Ohne Pflicht-Abo entscheidest du pro Kampagne, ob du nach geprüften Views (Preis pro 1.000 Views mit festem Budget-Limit)
            oder gezielt einzelne Produktvideos und Produkttests zum Festpreis umsetzt.
          </p>
          <div className="max-w-3xl">
            <SearchBox initialQuery="UGC Creator für Produktvideo auf TikTok" />
          </div>
        </section>

        <article className="max-w-3xl space-y-12 pb-8">
          <section>
            <h2 className="text-3xl font-bold text-ink mb-4">Was ist eine UGC Plattform überhaupt?</h2>
            <p className="text-ink-soft leading-relaxed mb-4">
              Eine UGC Plattform bringt Marken und Content Creator zusammen, die nutzergenerierte Inhalte produzieren,
              also Videos und Fotos, die aussehen wie eine ehrliche Empfehlung und nicht wie ein Werbespot. Der Begriff
              User Generated Content stammt ursprünglich aus einer Zeit, in der damit echte Kundenbewertungen und
              Community-Beiträge gemeint waren. Im Marketing beschreibt UGC heute etwas Spezifischeres: Content, den
              Creator im Auftrag einer Marke erstellen, der aber die visuelle Sprache organischer Beiträge übernimmt.
            </p>
            <p className="text-ink-soft leading-relaxed">
              Technisch lösen UGC-Plattformen dabei verschiedene Aufgaben. Klassische <strong className="text-ink">Festpreis-Marktplätze</strong> verkaufen fertige Einzelclips nach Stückpreis. <strong className="text-ink">Abo-Plattformen</strong> binden Marken über monatliche Grundgebühren. UGC VZ verbindet beide Welten ohne Monatsabo: ein <strong className="text-ink">Marken-Konto für View-Kampagnen mit festem Budget-Deckel und Einzelvideos zum Festpreis</strong> sowie ein <strong className="text-ink">kuratiertes Creator-Verzeichnis im DACH-Raum</strong>.
            </p>
          </section>

          <section>
            <h2 className="text-3xl font-bold text-ink mb-4">Wie funktioniert die Plattform für nutzergenerierte Inhalte?</h2>
            <p className="text-ink-soft leading-relaxed mb-4">
              Der Ablauf hat drei Schritte. Erstens beschreibst du deine Kampagne in normalen Sätzen: Produkt,
              Zielgruppe, gewünschtes Format und Budgetrahmen. Ein Sprachmodell strukturiert diese Anfrage, damit sie gegen
              die Profile im Verzeichnis abgeglichen werden kann. Was das Modell nicht tut: eine Entscheidung für dich
              treffen. Es schlägt vor, die Auswahl triffst du.
            </p>
            <p className="text-ink-soft leading-relaxed mb-4">
              Zweitens siehst du dir die vorgeschlagenen Profile an. Creator hinterlegen bei der Registrierung ihr
              Portfolio, ihre Themen, ihre Preisvorstellung und ihre Social-Links, sodass du vor der Einladung
              einschätzen kannst, ob Stil und Preisniveau passen. Drittens lädst du deine ausgewählten Profile in dein
              Marken-Konto ein oder startest dort eine offene Kampagne mit deinem Briefing.
            </p>
            <p className="text-ink-soft leading-relaxed">
              Diese Reihenfolge ist bewusst so gebaut. In den öffentlichen Suchergebnissen stehen keine privaten
              E-Mail-Adressen und Telefonnummern. Private Kontaktdaten werden getrennt von den öffentlichen
              Creator-Profilen gespeichert und nicht ungefragt ausgespielt. Das schützt die Creator vor
              ungefragter Massenansprache und sorgt dafür, dass die Menschen im Verzeichnis auch tatsächlich antworten.
            </p>
          </section>

          <section>
            <h2 className="text-3xl font-bold text-ink mb-4">Was kostet UGC über diese Plattform?</h2>
            <p className="text-ink-soft leading-relaxed mb-4">
              Es gibt kein Monatsabo und keine versteckte Freischaltgebühr. Für Kampagnen im Marken-Konto legst du
              ein festes Maximalbudget fest: 15 % Servicegebühr sind im Marken-Budget enthalten, 85 % fließen direkt in die
              Creator-Auszahlungen (0 % Abzug für Creator). Unternehmen zahlen das Budget zentral an UGC VZ, und UGC VZ
              zahlt die Creator nach bestandener Beitragsprüfung aus. Einzahlungen per SEPA / DE-IBAN sind kostenfrei, bei
              Karte fallen 3 % Kartengebühr an. Alle Details stehen transparent auf{' '}
              <Link href="/preise" className="underline hover:text-geo-violet">
                ugc-vz.de/preise
              </Link>
              .
            </p>
            <p className="text-ink-soft leading-relaxed">
              Was ein einzelnes UGC-Video realistisch kostet, hängt von Format, Aufwand und Nutzungsrechten ab. Eine
              ausführliche Einordnung findest du unter{' '}
              <Link href="/brands/ugc-creator-preise" className="underline hover:text-geo-violet">
                UGC Creator Preise
              </Link>
              . Optional lässt sich Kampagnenmanagement als bezahlte Agenturleistung dazubuchen.
            </p>
          </section>

          <section>
            <h2 className="text-3xl font-bold text-ink mb-4">Welche Vorteile von UGC haben Marken gegenüber klassischer Werbung?</h2>
            <p className="text-ink-soft leading-relaxed mb-4">
              Der praktische Vorteil ist das Format. Ein hochglanzpolierter Werbespot wird in einem Feed sofort als
              Werbung erkannt und weggewischt. Ein UGC-Video sieht aus wie der Beitrag davor: Handkamera, echte Wohnung,
              jemand, der ein Produkt in der Hand hält und erzählt, warum es taugt. Diese Glaubwürdigkeit ist der Grund,
              warum authentische Inhalte auf sozialen Medien anders funktionieren als produzierte Spots.
            </p>
            <p className="text-ink-soft leading-relaxed mb-4">
              Der zweite Vorteil ist Menge. Für Paid Social brauchst du nicht ein perfektes Video, sondern viele
              Varianten: unterschiedliche Hooks in den ersten drei Sekunden, verschiedene Argumente, verschiedene
              Gesichter. Mit UGC lässt sich diese Bandbreite produzieren, ohne für jede Variante ein Filmteam zu
              buchen. Erst das macht sauberes Testen möglich, aus dem am Ende die Conversions kommen.
            </p>
            <p className="text-ink-soft leading-relaxed">
              Der dritte Vorteil ist Zweitverwertung. Dasselbe Material lässt sich als organischer Beitrag, als UGC Ads,
              auf Produktseiten und in E-Mails einsetzen. Wichtig ist nur, dass die Nutzungsrechte das abdecken. Sonst
              hast du Content, den du nicht überall ausspielen darfst.
            </p>
          </section>

          <section>
            <h2 className="text-3xl font-bold text-ink mb-4">Wie findest du passende Creator für deine Kampagne?</h2>
            <p className="text-ink-soft leading-relaxed mb-4">
              Fang beim Publikum an, nicht beim Creator. Wer soll das Video sehen, in welcher Situation, mit welchem
              Vorwissen? Aus dieser Beschreibung ergibt sich fast von selbst, wer glaubwürdig darüber sprechen kann. Ein
              Fitness-Produkt braucht jemanden, dem man das Training abnimmt; ein B2B-Tool jemanden, der die Arbeit
              tatsächlich macht.
            </p>
            <p className="text-ink-soft leading-relaxed mb-4">
              Danach kommen die harten Filter: Sprache und Markt, Format und Plattform, Ausstattung, Preisrahmen. Für
              TikTok und Reels brauchst du vertikales Material und jemanden, der das Tempo dieser Formate beherrscht.
              Für eine Produktvorstellung auf einer Landingpage darf es ruhiger und länger sein.
            </p>
            <p className="text-ink-soft leading-relaxed">
              Zuletzt: Sieh dir Arbeitsproben an, bevor du anfragst. Die Profile im Verzeichnis verlinken Portfolios und
              Social-Kanäle. Fünf Minuten echtes Anschauen ersparen dir mehr Fehlbesetzungen als jede Filtereinstellung.
              Eine ausführlichere Anleitung steht unter{' '}
              <Link href="/brands/ugc-creator-finden" className="underline hover:text-geo-violet">
                UGC Creator finden
              </Link>
              .
            </p>
          </section>

          <section>
            <h2 className="text-3xl font-bold text-ink mb-4">Was unterscheidet die UGC-Plattformen voneinander?</h2>
            <p className="text-ink-soft leading-relaxed mb-4">
              Vier Fragen trennen die Anbieter zuverlässiger als jede Feature-Liste. Erstens: Zahlst du ein Monatsabo,
              starke Aufschläge oder ein transparentes Kampagnenbudget? Zweitens: Bekommst du Einblick in echte Profile
              und Arbeitsproben, bevor du Geld ausgibst? Drittens: Wie laufen Prüfung, Rechte und Zahlungsabwicklung?
              Viertens: Wie groß ist das Verzeichnis, und wie viel davon ist im deutschsprachigen Raum tatsächlich aktiv?
            </p>
            <p className="text-ink-soft leading-relaxed">
              Bei UGC VZ läuft die Zahlungsabwicklung für Kampagnen zentral über die Plattform: Unternehmen zahlen an
              UGC VZ, und UGC VZ zahlt die Creator nach bestandener Prüfung aus. Gleichzeitig bleiben wir bei der Größe
              ehrlich: Unser kuratiertes DACH-Verzeichnis mit {CREATOR_COUNT_LABEL} Profilen ist deutlich kleiner als
              die internationalen Großverzeichnisse mancher Marktplätze. Wir haben die gängigen Anbieter deshalb sachlich
              gegenübergestellt, mit Quelle und Prüfdatum pro Angabe:{' '}
              <Link href="/vergleich" className="underline hover:text-geo-violet">
                UGC-Plattformen im Vergleich
              </Link>
              .
            </p>
          </section>

          <section>
            <h2 className="text-3xl font-bold text-ink mb-4">Welche Art von UGC funktioniert auf TikTok und in Ads?</h2>
            <p className="text-ink-soft leading-relaxed mb-4">
              Am häufigsten laufen vier Muster. Das Testimonial, in dem jemand das Produkt benutzt und erklärt, was sich
              dadurch ändert. Das Unboxing, das die ersten Sekunden nach dem Auspacken zeigt. Der Problem-Lösung-Clip,
              der mit einer konkreten Alltagsfrustration einsteigt. Und der Vergleich zweier Herangehensweisen, der ohne
              große Behauptung auskommt.
            </p>
            <p className="text-ink-soft leading-relaxed">
              Entscheidend ist in allen vier Fällen der Anfang. Wer nicht in den ersten Sekunden einen Grund zum
              Weiterschauen liefert, verliert das Publikum, bevor das Produkt überhaupt vorkommt. Deshalb lohnt es sich,
              pro Kampagne mehrere Hooks für dasselbe Video einzuplanen: dieselbe Aussage, drei verschiedene Einstiege.
              Das hältst du einfach direkt in deinem Briefing fest.
            </p>
          </section>

          <section>
            <h2 className="text-3xl font-bold text-ink mb-4">Wie sichern Marken sich die Nutzungsrechte?</h2>
            <p className="text-ink-soft leading-relaxed mb-4">
              Klär vier Punkte schriftlich, bevor gedreht wird: Wie lange darfst du das Material verwenden, auf welchen
              Kanälen, in welchen Märkten und ob bezahlte Ausspielung eingeschlossen ist. Der letzte Punkt ist der teure.
              Content nur organisch zu posten ist etwas anderes, als ihn ein Jahr lang als Paid Ad laufen zu lassen, und
              die Preisdifferenz zwischen beiden ist erheblich.
            </p>
            <p className="text-ink-soft leading-relaxed">
              In deinem Marken-Konto definierst du den gewünschten Rechteumfang direkt im Briefing, bevor ein Creator
              mit der Produktion beginnt. So passen Laufzeit und Kanäle genau zu deiner Kampagne, statt dass du ein
              vorgegebenes Standardpaket übernehmen musst. Für individuelle Zusatzabsprachen steht zusätzlich unsere
              kostenlose{' '}
              <Link href="/brands/ugc-vertrag-vorlage" className="underline hover:text-geo-violet">
                UGC-Vertragsvorlage
              </Link>{' '}
              bereit.
            </p>
          </section>

          <section>
            <h2 className="text-3xl font-bold text-ink mb-4">Für wen lohnt sich dieses Modell und für wen nicht?</h2>
            <p className="text-ink-soft leading-relaxed mb-4">
              Es passt gut, wenn du selbst gestalten willst: eigenes Briefing, eigene Creator-Auswahl, feste
              Budget-Obergrenze und zentrale Abrechnung ohne Monatsabo. Die Zahlungsabwicklung läuft zentral über
              UGC VZ: Du zahlst dein Budget an UGC VZ ein, und UGC VZ zahlt die Creator nach Prüfung der Beiträge aus.
              Gerade bei mehreren Creatorn sparst du dir so den manuellen Abrechnungsaufwand mit einzelnen Rechnungen.
            </p>
            <p className="text-ink-soft leading-relaxed">
              Weniger passend ist Self-Service, wenn im Team niemand Zeit für Briefing, Feedback oder die inhaltliche
              Freigabe hat. Auch wenn Zahlung, Prüfung und Reporting über UGC VZ laufen, steuerst du Konzept und Auswahl
              in deinem Marken-Konto selbst. Wer diese operative Arbeit komplett abgeben will, kann das
              Kampagnenmanagement optional als Agenturleistung dazubuchen.
            </p>
          </section>

          <section>
            <h2 className="text-3xl font-bold text-ink mb-4">Häufig gestellte Fragen zu UGC</h2>
            <div className="space-y-6">
              {faqs.map((f) => (
                <div key={f.question}>
                  <h3 className="text-lg font-semibold text-ink mb-2">{f.question}</h3>
                  <p className="text-ink-soft leading-relaxed">{f.answer}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="surface-card rounded-2xl p-8">
            <h2 className="text-2xl font-bold text-ink mb-4">Das Wichtigste in Kürze</h2>
            <ul className="space-y-3 text-ink-soft leading-relaxed list-disc list-inside">
              <li>
                UGC VZ funktioniert <strong className="text-ink">ohne Monatsabo</strong>: View-Kampagnen mit festem Budget-Deckel und Einzelvideos im Marken-Konto (15 % Servicegebühr im Marken-Budget enthalten, 0 % für Creator).
              </li>
              <li>
                Die <strong className="text-ink">Zahlungsabwicklung</strong> läuft zentral über UGC VZ: Unternehmen zahlen an UGC VZ, und UGC VZ zahlt die Creator nach bestandener Prüfung aus.
              </li>
              <li>
                {CREATOR_COUNT_LABEL} kuratierte Creator im deutschsprachigen Raum: kleiner als internationale Großverzeichnisse, dafür gezielt auf den DACH-Markt ausgerichtet.
              </li>
              <li>
                Im Marken-Konto steuerst du Briefing, Beitragsprüfung, Rechteumfang und Live-Reporting an einer Stelle.
              </li>
              <li>
                Nutzungsrechte vor dem Dreh schriftlich festhalten: Laufzeit, Kanäle, Märkte und ob Paid Ads eingeschlossen sind.
              </li>
              <li>
                Für Paid Social lohnen mehrere Hooks pro Video, denn die ersten drei Sekunden entscheiden über die Aufmerksamkeit.
              </li>
              <li>
                Wer feste Einzelvideo-Stückpreise oder internationalen Full-Service sucht, findet alle Alternativen im{' '}
                <Link href="/vergleich" className="underline hover:text-geo-violet">
                  Anbietervergleich
                </Link>{' '}
                mit Quellen und Prüfdatum.
              </li>
            </ul>
          </section>

          <section className="grid sm:grid-cols-2 gap-4">
            <Link
              href="/brands"
              className="surface-card rounded-lg p-6 hover:border-geo-violet transition-colors block"
            >
              <span className="block text-lg font-semibold text-ink mb-1">Creator suchen</span>
              <span className="block text-sm text-ink-soft">
                Kampagne beschreiben und passende Profile aus dem Verzeichnis erhalten.
              </span>
            </Link>
            <Link
              href="/creator"
              className="surface-card rounded-lg p-6 hover:border-geo-violet transition-colors block"
            >
              <span className="block text-lg font-semibold text-ink mb-1">Als Creator anmelden</span>
              <span className="block text-sm text-ink-soft">
                Kostenloses Profil mit Portfolio, Themen und Verfügbarkeit anlegen.
              </span>
            </Link>
          </section>
        </article>
      </div>
    </div>
  );
}
