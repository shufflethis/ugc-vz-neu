import type { Metadata } from 'next';
import { pageMetadata } from '@/utils/seo-metadata';
import Link from 'next/link';
import BreadcrumbSchema from '../../components/BreadcrumbSchema';
import JsonLdScript from '../../wissen/[slug]/JsonLdScript';
import SearchBox from '../../components/SearchBox';
import { CREATOR_COUNT_LABEL } from '../../lib/creator-count';

export const metadata: Metadata = pageMetadata({
  path: '/brands/ugc-plattform-deutschland',
  title: 'UGC Plattform Deutschland: UGC Creator & Videos',
  description: `UGC Plattform für Deutschland: ${CREATOR_COUNT_LABEL} Creator im DACH-Raum für effektive UGC-Videos & Werbevideos. View-Kampagnen oder Einzelvideos ohne Monatsabo.`,
});

const PLATFORM_MODELS = [
  {
    modell: 'UGC VZ (Marken-Konto & Verzeichnis)',
    abo: 'Kein Monatsabo',
    preis: 'View-Kampagne (Preis pro 1.000 Views) oder Einzelvideo zum Festpreis; 15 % Servicegebühr im Budget, 0 % für Creator',
    auswahl: 'KI-Suche durchsuchen, Profile & Portfolios selbst prüfen oder Bewerbungen erhalten',
    eignung: 'Marken in DACH, die skalierbar testen wollen ohne Plattform-Bindung',
  },
  {
    modell: 'Stückpreis-Marktplätze (z. B. Speekly, stylink UGC)',
    abo: 'Meist Paket- oder Stückpreise',
    preis: 'Feste Paketpreise pro UGC-Video plus Aufpreise für Hooks, Rohmaterial und Laufzeiten',
    auswahl: 'Standardisiertes Matching über Plattform-Briefing und Creator-Bewerbungen',
    eignung: 'Teams mit klar definiertem Einzelvideo-Bedarf und wenig eigenem Auswahl-Aufwand',
  },
  {
    modell: 'Abo-Plattformen (international)',
    abo: 'Monatliche Grundgebühr',
    preis: 'Laufendes SaaS-Abo zuzüglich Creator-Honoraren und ggf. Marktplatz-Gebühren',
    auswahl: 'Große internationale Pools, oft geringerer Fokus auf deutschsprachige Content Creators',
    eignung: 'Internationale Brands mit hohem monatlichem Dauervolumen in mehreren Märkten',
  },
  {
    modell: 'UGC-Agentur (Full-Service)',
    abo: 'Retainer oder Projektpauschale',
    preis: 'Höherer Preisrahmen inklusive Strategie, Casting, Skripting und Kampagnenmanagement',
    auswahl: 'Agentur übernimmt Casting, Steuerung und Qualitätssicherung komplett',
    eignung: 'Unternehmen ohne interne Kapazität für Briefing, Feedback und Freigaben',
  },
];

const faqs = [
  {
    question: 'Was ist eine UGC-Plattform und wofür nutzen Marken sie?',
    answer:
      'Eine UGC-Plattform verbindet Unternehmen mit Content Creators, die authentische Produktvideos, Testimonials und Werbevideos für TikTok, Instagram Reels und Paid Ads erstellen. Marken sparen manuelles Casting und steuern Briefing, Auswahl, Nutzungsrechte und Abrechnung an einem Ort.',
  },
  {
    question: 'Was kostet eine UGC Plattform in Deutschland?',
    answer:
      'Die Preisgestaltung hängt vom Modell ab. Viele Marktplätze arbeiten mit Monatsabo oder festen Stückpreisen pro Video. Bei UGC VZ gibt es kein Monatsabo: Im Marken-Konto legst du pro Kampagne eine feste Budget-Obergrenze fest (15 % Servicegebühr im Marken-Budget enthalten, 0 % für Creator). Unternehmen zahlen an UGC VZ, und UGC VZ zahlt die Creator nach Prüfung aus.',
  },
  {
    question: 'Welche UGC-Plattform ist die beste für den DACH-Raum?',
    answer:
      'Das hängt vom Ziel ab. Für schnelle Einzelvideos mit Standard-Ablauf kommen Stückpreis-Marktplätze infrage; für internationale Kampagnen größere Abo-Pools. Wenn du ohne Monatsabo DACH-Creator nach echten Arbeitsproben selbst auswählen, View-Kampagnen mit Budget-Deckel fahren oder Einzelvideos ohne Bindung beauftragen willst, ist UGC VZ darauf ausgelegt.',
  },
  {
    question: 'Wie schnell kann ich passende UGC Creator finden und beauftragen?',
    answer:
      'Du beschreibst deine Kampagne in eigenen Worten. Eine KI-gestützte Suche strukturiert die Anfrage und zeigt passende Profile aus dem DACH-Verzeichnis. Du prüfst Portfolio und Stil selbst, lädst Favoriten im kostenlosen Marken-Konto ein oder lässt passende Creators sich auf dein Briefing bewerben.',
  },
  {
    question: 'Wem gehören die Nutzungsrechte an einem UGC-Video?',
    answer:
      'Zunächst dem Creator, der den Content produziert hat. Vor Drehbeginn regelt ihr schriftlich Laufzeit, Kanäle, Märkte und ob Paid Ads oder Spark Ads enthalten sind. Im Marken-Konto legst du den Rechteumfang direkt im Briefing fest; für individuelle Absprachen steht unsere kostenlose UGC-Vertragsvorlage bereit.',
  },
  {
    question: 'Was unterscheidet UGC-Plattformen von klassischem Influencer Marketing?',
    answer:
      'Beim Influencer Marketing zahlst du primär für die Follower-Reichweite auf fremden Kanälen. Über eine UGC-Plattform kaufst du authentische Inhalte und Nutzungsrechte für deine eigenen Kanäle, Produktseiten und Performance-Ads. Entscheidend sind Glaubwürdigkeit, visuelle Qualität und starke Hooks statt hoher Followerzahlen.',
  },
];

export default function UGCPlattformDeutschlandPage() {
  const serviceSchema = {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: 'UGC Plattform Deutschland (UGC VZ)',
    serviceType: 'UGC-Plattform und Creator-Verzeichnis',
    description: `Kuratiertes UGC-Creator-Verzeichnis (${CREATOR_COUNT_LABEL} Profile) und Marken-Konto für View-Kampagnen, Einzelvideos und Retainer im DACH-Raum ohne Monatsabo.`,
    provider: { '@type': 'Organization', '@id': 'https://ugc-vz.de/#organization' },
    areaServed: ['DE', 'AT', 'CH'],
    url: 'https://ugc-vz.de/brands/ugc-plattform-deutschland',
  };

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
      <JsonLdScript data={serviceSchema} />
      <JsonLdScript data={faqSchema} />

      <div className="max-w-5xl mx-auto">
        <Link href="/brands" className="text-sm text-ink-soft hover:text-ink">
          ← UGC VZ für Marken
        </Link>

        <section className="py-12 sm:py-14">
          <p className="mb-4 inline-flex flex-wrap items-center gap-2 rounded-full border border-hairline bg-surface px-3.5 py-1 text-xs font-semibold text-ink">
            <span>{CREATOR_COUNT_LABEL} DACH-Creator</span>
            <span>· Kein Monatsabo</span>
            <span>· 15 % Marken-Servicegebühr im Budget, 0 % für Creator</span>
          </p>
          <h1 className="text-4xl sm:text-5xl font-bold mb-6 text-ink">
            UGC Plattform Deutschland: Authentische UGC-Videos &amp; Creator
          </h1>
          {/* Direktantwort zuerst: eigenstaendig zitierfaehiger Faktenblock fuer SEO und GEO. */}
          <p className="text-xl text-ink-soft max-w-3xl mb-6 leading-relaxed">
            Eine <strong className="text-ink">UGC Plattform</strong> verbindet Unternehmen mit spezialisierten Content Creators, die authentische Produktvideos und Werbevideos für soziale Medien erstellen.{' '}
            <strong className="text-ink">UGC VZ</strong> kombiniert ein kuratiertes Verzeichnis mit{' '}
            <strong className="text-ink">{CREATOR_COUNT_LABEL} aktiven DACH-Profilen</strong> und ein kostenloses Marken-Konto ohne Monatsabo: Marken starten View-Kampagnen (Preis pro 1.000 geprüfte Views mit fester Budget-Obergrenze), buchen Einzelvideos zum Festpreis oder vereinbaren laufende Monats-Retainer.
          </p>
          <div className="max-w-3xl">
            <SearchBox initialQuery="UGC Creator für authentisches Produktvideo auf TikTok und Instagram Reels" />
          </div>
        </section>

        <article className="max-w-4xl space-y-12 pb-8">
          <section>
            <h2 className="text-3xl font-bold text-ink mb-4">Was ist eine UGC-Plattform und was bedeutet User Generated Content?</h2>
            <p className="text-ink-soft leading-relaxed mb-4">
              Eine UGC-Plattform (Plattform für nutzergenerierte Inhalte) bringt Brands und Content Creators zusammen, die Videos und Fotos produzieren, die visuell wie ehrliche Empfehlungen statt wie klassische Werbespots wirken. Ursprünglich meinte der Begriff <strong className="text-ink">User Generated Content (UGC)</strong> unbezahlte Kundenbewertungen und organische Community-Beiträge. Im modernen Performance Marketing beschreibt UGC vor allem authentische Inhalte, die spezialisierte UGC Creators im Auftrag einer Brand nach einem Briefing erstellen.
            </p>
            <p className="text-ink-soft leading-relaxed">
              Im Unterschied zu klassischen Influencern verkaufst du über eine Plattform für UGC nicht fremde Follower-Reichweite, sondern das fertige Video samt vereinbarter Nutzungsrechte. Marken setzen diese Creatives organisch auf TikTok und Instagram, als effektive Werbevideos in Paid Ads (z. B. Meta Ads und TikTok Spark Ads), auf Produktdetailseiten oder in E-Mail-Kampagnen ein.
            </p>
          </section>

          <section>
            <h2 className="text-3xl font-bold text-ink mb-4">UGC-Plattformen in Deutschland im Vergleich: Preisgestaltung und Modelle</h2>
            <p className="text-ink-soft leading-relaxed mb-5">
              Wer die besten UGC-Plattformen in Deutschland vergleicht, stößt auf vier grundlegende Modelle. Sie unterscheiden sich vor allem bei Monatsabo, Transparenz der Creator-Auswahl, Abrechnung und Rechteumfang.
            </p>
            <div className="overflow-x-auto rounded-2xl border border-hairline">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="bg-surface">
                  <tr className="border-b border-hairline">
                    <th className="p-3.5 font-semibold text-ink">Modell / Anbieter</th>
                    <th className="p-3.5 font-semibold text-ink">Abo / Bindung</th>
                    <th className="p-3.5 font-semibold text-ink">Preisgestaltung</th>
                    <th className="p-3.5 font-semibold text-ink">Creator-Auswahl</th>
                    <th className="p-3.5 font-semibold text-ink">Geeignet für</th>
                  </tr>
                </thead>
                <tbody>
                  {PLATFORM_MODELS.map((row) => (
                    <tr key={row.modell} className="border-b border-hairline last:border-b-0 align-top">
                      <td className="p-3.5 font-semibold text-geo-violet">{row.modell}</td>
                      <td className="p-3.5 text-ink-soft whitespace-nowrap">{row.abo}</td>
                      <td className="p-3.5 text-ink-soft">{row.preis}</td>
                      <td className="p-3.5 text-ink-soft">{row.auswahl}</td>
                      <td className="p-3.5 text-ink-soft">{row.eignung}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-sm text-ink-soft mt-4 leading-relaxed">
              Einen detaillierten, faktengeprüften Anbietervergleich mit Quelle und Prüfdatum pro Angabe (inkl. Speekly, Influee, stylink UGC, Boksi und weiteren) findest du unter{' '}
              <Link href="/vergleich" className="font-semibold text-geo-violet underline hover:no-underline">
                UGC-Plattformen im Vergleich
              </Link>
              .
            </p>
          </section>

          <section>
            <h2 className="text-3xl font-bold text-ink mb-4">Wie funktioniert eine Plattform für UGC mit KI-Suche und Marken-Konto?</h2>
            <p className="text-ink-soft leading-relaxed mb-4">
              Der Ablauf bei UGC VZ verzichtet auf lange Sales-Calls und monatliche Grundgebühren und gliedert sich in drei klare Schritte:
            </p>
            <ol className="list-decimal pl-5 space-y-3 text-ink-soft leading-relaxed mb-4">
              <li>
                <strong className="text-ink">Bedarf beschreiben und Verzeichnis durchsuchen:</strong> Du gibst Produkt, Zielgruppe, Plattform (z. B. TikTok oder Instagram) und Format in eigenen Worten ein. Unsere KI strukturiert deine Suche gegen die 20 Kategorien im Verzeichnis. Die Entscheidung bleibt komplett bei deinem Team.
              </li>
              <li>
                <strong className="text-ink">Portfolios prüfen und passende Creator auswählen:</strong> Jedes öffentliche Profil zeigt Themen, Portfolio-Beispiele, Social-Kanäle und Preisvorstellung. So prüfst du Stil, Sprache und visuelle Qualität, bevor Budget fließt.
              </li>
              <li>
                <strong className="text-ink">Kampagne starten, Bewerbungen erhalten und Inhalte anfordern:</strong> Im kostenlosen Marken-Konto hinterlegst du dein Briefing, lädst Favoriten direkt ein oder öffnest eine Kampagne, auf die sich passende Creators bewerben. Nach Beitragsprüfung und Abnahme läuft die Auszahlung zentral über UGC VZ.
              </li>
            </ol>
            <p className="text-ink-soft leading-relaxed">
              Datenschutz ist dabei als festes Feature eingebaut: Private E-Mail-Adressen und Telefonnummern der Creator erscheinen niemals in öffentlichen Suchergebnissen. Das verhindert ungefragte Massenmails und hält die Antwortqualität hoch.
            </p>
          </section>

          <section>
            <h2 className="text-3xl font-bold text-ink mb-4">Kosten für UGC über diese Plattform: Transparent ohne Monatsabo</h2>
            <p className="text-ink-soft leading-relaxed mb-4">
              Marken zahlen bei UGC VZ kein Monatsabo und keine Einrichtungsgebühr. Für jede Kampagne im Marken-Konto legst du eine verbindliche Budget-Obergrenze fest: <strong className="text-ink">15 % Servicegebühr</strong> sind bereits im Marken-Budget enthalten, <strong className="text-ink">85 % fließen direkt an die Creator</strong> (0 % Abzug für Creator). Unternehmen zahlen einmalig an UGC VZ, und UGC VZ übernimmt Beitragsprüfung, Reporting und die Gutschriften an alle teilnehmenden Creator. Aufladungen per SEPA sind kostenfrei, bei Kartenzahlung fallen 3 % Zahlungsgebühr an. Alle Konditionen stehen auf{' '}
              <Link href="/preise" className="underline hover:text-geo-violet">
                ugc-vz.de/preise
              </Link>
              .
            </p>
            <p className="text-ink-soft leading-relaxed">
              Für die Budgetplanung einzelner Clips gilt im deutschen Markt eine typische Spanne von <strong className="text-ink">150 bis 2.500 Euro pro UGC-Video</strong> je nach Format, Länge und Nutzungsrechten. Eine ausführliche Aufschlüsselung mit interaktivem Kalkulator findest du unter{' '}
              <Link href="/brands/ugc-creator-preise" className="underline hover:text-geo-violet">
                UGC Creator Preise &amp; Kostenrechner
              </Link>
              . Optional kannst du das komplette Kampagnenmanagement als separate Agenturleistung dazubuchen.
            </p>
          </section>

          <section>
            <h2 className="text-3xl font-bold text-ink mb-4">Welche Vorteile haben effektive UGC-Videos gegenüber klassischer Werbung?</h2>
            <p className="text-ink-soft leading-relaxed mb-4">
              <strong className="text-ink">1. Authentizität im Feed:</strong> Hochglanz-Werbespots werden in sozialen Medien binnen einer Sekunde als Anzeige erkannt und übersprungen. Authentische Inhalte im Stil organischer Beiträge (Handkamera, echte Alltagsumgebung, natürliche Sprache) halten die Aufmerksamkeit deutlich länger.
            </p>
            <p className="text-ink-soft leading-relaxed mb-4">
              <strong className="text-ink">2. Skalierbare Creative-Tests:</strong> Performance-Marketing lebt von Varianten. Statt ein teures Filmteam für einen einzigen Spot zu buchen, lassen Marken über UGC Creators mehrere Hooks, Blickwinkel und Gesichter parallel erstellen und testen systematisch, welche Creatives die besten Conversions liefern.
            </p>
            <p className="text-ink-soft leading-relaxed">
              <strong className="text-ink">3. Mehrfachnutzung über alle Kanäle:</strong> Mit sauber vereinbarten Nutzungsrechten nutzt deine Brand dasselbe UGC-Video organisch, als bezahlte Anzeige auf TikTok und Meta, auf Produktseiten im E-Commerce und im Newsletter.
            </p>
          </section>

          <section>
            <h2 className="text-3xl font-bold text-ink mb-4">Welche Art von UGC-Video funktioniert auf TikTok, Instagram und als Spark Ads?</h2>
            <p className="text-ink-soft leading-relaxed mb-4">
              Vier bewährte Video-Formate decken den Großteil erfolgreicher Kooperationen im DACH-Raum ab:
            </p>
            <ul className="list-disc pl-5 space-y-2.5 text-ink-soft leading-relaxed mb-4">
              <li>
                <strong className="text-ink">Problem-Lösung-Clip:</strong> Einstieg über eine konkrete Alltagsfrustration, gefolgt vom Produkt im Einsatz und dem spürbaren Ergebnis.
              </li>
              <li>
                <strong className="text-ink">Unboxing &amp; Erster Eindruck:</strong> Zeigt Verpackung, Haptik und direkte Reaktion in den ersten Sekunden nach dem Auspacken, besonders stark in Kosmetik, Mode, Food und Gadgets.
              </li>
              <li>
                <strong className="text-ink">Ehrliches Testimonial:</strong> Ein Creator erklärt ruhig und glaubwürdig, warum ein Produkt im eigenen Alltag funktioniert. Ideal für Landingpages und Retargeting.
              </li>
              <li>
                <strong className="text-ink">Vergleich &amp; Demo:</strong> Vorher-Nachher oder zwei Lösungswege im direkten Vergleich ohne übertriebene Werbeversprechen.
              </li>
            </ul>
            <p className="text-ink-soft leading-relaxed">
              Entscheidend für Paid Ads und TikTok Spark Ads bleiben die ersten drei Sekunden. Plane im Briefing pro UGC-Video am besten 2 bis 3 unterschiedliche Hooks ein, damit dein Media-Buying-Team denselben Hauptteil mit verschiedenen Einstiegen testen kann. Wie du gezielt passende Profile auswählst, zeigt unser Leitfaden{' '}
              <Link href="/brands/ugc-creator-finden" className="underline hover:text-geo-violet">
                UGC Creator finden
              </Link>
              .
            </p>
          </section>

          <section>
            <h2 className="text-3xl font-bold text-ink mb-4">Nutzungsrechte, Spark Ads und rechtssichere Kooperationen</h2>
            <p className="text-ink-soft leading-relaxed mb-4">
              Vor jeder Produktion sollten vier Punkte schriftlich geklärt sein: Nutzungsdauer (z. B. 6 oder 12 Monate), Kanäle (organisch, Website, Paid Social), geografischer Markt (z. B. DACH) und ob Whitelisting beziehungsweise Spark Ads über das Creator-Profil eingeschlossen sind. Ohne ausdrückliche Vereinbarung verbleiben wesentliche Nutzungsrechte nach § 31 UrhG beim Ersteller.
            </p>
            <p className="text-ink-soft leading-relaxed">
              Im Marken-Konto von UGC VZ legst du den Rechteumfang direkt im Kampagnen-Briefing fest, bevor Creator mit der Erstellung beginnen. Für individuelle Einzelvereinbarungen kannst du zusätzlich unsere kostenlose{' '}
              <Link href="/brands/ugc-vertrag-vorlage" className="underline hover:text-geo-violet">
                UGC-Vertragsvorlage
              </Link>{' '}
              nutzen.
            </p>
          </section>

          <section>
            <h2 className="text-3xl font-bold text-ink mb-4">Für welche Brand lohnt sich eine UGC-Plattform und wann eher eine Agentur?</h2>
            <p className="text-ink-soft leading-relaxed mb-4">
              Eine Self-Service-Plattform wie UGC VZ passt ideal, wenn deine Brand eigenes Briefing, direkte Creator-Auswahl, feste Budget-Kontrolle und schnelle Iteration ohne Abo-Verpflichtung sucht. Gerade bei mehreren Creatorn gleichzeitig spart die zentrale Beitragsprüfung und Sammelabrechnung über UGC VZ deutlich interne Zeit im Vergleich zu manueller Direktakquise.
            </p>
            <p className="text-ink-soft leading-relaxed">
              Eine klassische UGC-Agentur ist sinnvoller, wenn im Marketing-Team überhaupt keine Kapazität für Konzeption, Skripting, Feedbackschleifen oder Freigaben vorhanden ist. Auch für diesen Fall lässt sich bei UGC VZ auf Wunsch eine betreute Agentur-Umsetzung durch unser Team in Berlin separat vereinbaren.
            </p>
          </section>

          <section>
            <h2 className="text-3xl font-bold text-ink mb-4">Häufig gestellte Fragen zu UGC-Plattformen</h2>
            <div className="space-y-4">
              {faqs.map((f, idx) => (
                <details key={f.question} open={idx === 0} className="surface-card rounded-2xl p-5">
                  <summary className="cursor-pointer font-semibold text-ink">{f.question}</summary>
                  <p className="mt-3 text-ink-soft leading-relaxed text-sm sm:text-base">{f.answer}</p>
                </details>
              ))}
            </div>
          </section>

          <section className="surface-card rounded-2xl p-8">
            <h2 className="text-2xl font-bold text-ink mb-4">Das Wichtigste in Kürze</h2>
            <ul className="space-y-3 text-ink-soft leading-relaxed list-disc list-inside">
              <li>
                <strong className="text-ink">Kein Monatsabo:</strong> View-Kampagnen mit Budget-Deckel, Einzelvideos zum Festpreis und Monats-Retainer in einem kostenlosen Marken-Konto (15 % Servicegebühr im Budget, 0 % für Creator).
              </li>
              <li>
                <strong className="text-ink">Fokus DACH-Markt:</strong> {CREATOR_COUNT_LABEL} kuratierte Creator-Profile mit Portfolios, Themen und Preisvorstellungen statt anonymer internationaler Massenpools.
              </li>
              <li>
                <strong className="text-ink">Zentrale Abwicklung:</strong> Unternehmen zahlen an UGC VZ, Beitragsprüfung und Creator-Auszahlungen laufen gebündelt über die Plattform.
              </li>
              <li>
                <strong className="text-ink">Rechte &amp; Hooks vorab klären:</strong> Laufzeit, Kanäle, Paid Ads / Spark Ads und 2 bis 3 Hook-Varianten immer vor Drehbeginn im Briefing festhalten.
              </li>
              <li>
                <strong className="text-ink">Sachlicher Marktvergleich:</strong> Konditionen von Speekly, Influee, stylink UGC und weiteren Anbietern stehen quellengeprüft im{' '}
                <Link href="/vergleich" className="underline hover:text-geo-violet">
                  UGC-Plattform-Vergleich
                </Link>
                .
              </li>
            </ul>
          </section>

          <section className="grid sm:grid-cols-3 gap-4">
            <Link
              href="/brands/ugc-creator-finden"
              className="surface-card rounded-lg p-6 hover:border-geo-violet transition-colors block"
            >
              <span className="block text-lg font-semibold text-ink mb-1">UGC Creator finden</span>
              <span className="block text-sm text-ink-soft">
                Verzeichnis nach Branche, Format und Portfolio durchsuchen.
              </span>
            </Link>
            <Link
              href="/brands/ugc-creator-preise"
              className="surface-card rounded-lg p-6 hover:border-geo-violet transition-colors block"
            >
              <span className="block text-lg font-semibold text-ink mb-1">UGC Creator Preise</span>
              <span className="block text-sm text-ink-soft">
                Marktpreisspannen von 150 bis 2.500 € und Kostenrechner prüfen.
              </span>
            </Link>
            <Link
              href="/creator/ugc-creator-werden"
              className="surface-card rounded-lg p-6 hover:border-geo-violet transition-colors block"
            >
              <span className="block text-lg font-semibold text-ink mb-1">Als Creator starten</span>
              <span className="block text-sm text-ink-soft">
                Kostenloses Profil anlegen und ohne Gebühr auf Kampagnen bewerben.
              </span>
            </Link>
          </section>
        </article>
      </div>
    </div>
  );
}
