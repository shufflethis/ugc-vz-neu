import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { pageMetadata } from '@/utils/seo-metadata';
import SearchBox from '../../components/SearchBox';
import BreadcrumbSchema from '../../components/BreadcrumbSchema';
import FAQSchema from '../../components/FAQSchema';
import JsonLdScript from '../../wissen/[slug]/JsonLdScript';
import { CREATOR_COUNT_LABEL } from '@/app/lib/creator-count';
import { NICHE_INDEX, nichePath } from '@/app/lib/niche-index';
import { loadNicheRows, nicheStats } from '@/app/lib/niche-data';

export const revalidate = 3600;

export const metadata: Metadata = pageMetadata({
  path: '/brands/ugc-creator-finden',
  title: 'UGC Creator finden: Profile in Deutschland',
  description: `UGC Creator für deine Marke finden: ${CREATOR_COUNT_LABEL} Profile in Deutschland nach Nische, Portfolio und Nutzungsrechten filtern. Ohne Monatsabo.`,
});

const SOURCING_OPTIONS = [
  {
    weg: 'UGC-Plattform & Verzeichnis (UGC VZ)',
    tempo: 'Wenige Minuten bis erste Auswahl',
    kosten: 'Kein Monatsabo; 15 % Servicegebühr im Kampagnenbudget enthalten, Creator zahlen 0 %',
    pruefbarkeit: 'Öffentliche Portfolios, Nischen, Social-Links und Preisvorstellungen direkt prüfbar',
    eignung: 'Marken in Deutschland, Österreich und der Schweiz für laufende Ad-Tests und Einzelvideos',
  },
  {
    weg: 'Direktsuche auf TikTok & Instagram',
    tempo: 'Mehrere Stunden bis Tage manuelle Recherche',
    kosten: 'Keine Plattformgebühr, hoher interner Zeitaufwand für Akquise, Vertrag und Einzelrechnungen',
    pruefbarkeit: 'Oft unklare Verfügbarkeit, fehlende Preisangaben und verstreute Arbeitsproben',
    eignung: 'Einzelne Nischen-Kooperationen mit bereits bekannten Content Creatorn',
  },
  {
    weg: 'UGC-Agentur (Full-Service)',
    tempo: '1 bis 3 Wochen inkl. Casting und Abstimmung',
    kosten: 'Höhere Projektpauschale oder Retainer inkl. Strategie, Skripting und Management',
    pruefbarkeit: 'Vorauswahl erfolgt durch die Agentur statt eigenem Einblick in das Verzeichnis',
    eignung: 'Teams ohne eigene Zeit für Briefing, Feedbackschleifen und Kampagnensteuerung',
  },
];

const faqs = [
  {
    question: 'Wie finde ich schnell passende UGC Creator für meine Marke?',
    answer:
      'Beschreibe oben kurz Produkt, Zielgruppe und Plattform wie TikTok, Instagram Reels oder YouTube Shorts. Die Suche filtert in 20 Kategorien nach echten Profilen und Arbeitsproben, sodass du innerhalb weniger Minuten passende UGC Creator in Deutschland vergleichst.',
  },
  {
    question: 'Was kostet ein UGC-Video, wenn ich Creator direkt oder über UGC VZ buche?',
    answer:
      'Im deutschen Markt liegen die Kosten pro UGC-Video typischerweise zwischen 150 und 2.500 Euro, abhängig von Länge, Aufwand, zusätzlichen Hooks und Nutzungsrechten. Bei UGC VZ gibt es kein Monatsabo: Im Marken-Konto steuerst du Einzelvideos zum Festpreis oder View-Kampagnen mit fester Budget-Obergrenze.',
  },
  {
    question: 'Worauf sollte ich beim Prüfen eines Creator-Profils und Portfolios achten?',
    answer:
      'Schau zuerst in die Arbeitsproben: Greifen die ersten drei Sekunden (Hook), spricht der Creator natürlich vor der Kamera und passen Licht, Ton sowie Alltagsumgebung zu deiner Zielgruppe? Danach prüfst du Nische, Formate und Preisvorstellung.',
  },
  {
    question: 'Was unterscheidet UGC-Creator von klassischen Influencern?',
    answer:
      'Bei Influencern kaufst du vor allem Follower-Reichweite auf deren Kanälen. Bei UGC-Creatorn beauftragst du authentischen Content und Nutzungsrechte für deine eigenen Kanäle, Produktseiten und Social Ads. Deshalb zählt die Qualität der Creatives mehr als die Followerzahl.',
  },
  {
    question: 'Warum brauche ich für Kontakt, Briefing und Kampagnen ein Marken-Konto?',
    answer:
      'Die Suche im Creator-Verzeichnis ist ohne Login nutzbar. Für Kampagnen-Briefings, Einladungen, Nutzungsrechte und geprüfte Abrechnungen schützt das kostenlose Marken-Konto Creator vor Spam und bündelt alle Beiträge an einem Ort.',
  },
  {
    question: 'Wie regle ich Vertrag und Nutzungsrechte mit UGC-Creatorn sauber?',
    answer:
      'Lege vor Drehbeginn schriftlich fest, welche Videos und Hooks geliefert werden, für welche Kanäle und Laufzeiten (z. B. 6 oder 12 Monate) die Nutzungsrechte gelten und ob Paid Ads enthalten sind. Im Marken-Konto hinterlegst du das direkt im Briefing oder nutzt unsere kostenlose Vertragsvorlage.',
  },
];

export default async function UGCCreatorFindenPage() {
  let medianPrice: number | null = null;
  try {
    const rows = await loadNicheRows();
    const stats = nicheStats(rows);
    medianPrice = stats.price?.median ?? null;
  } catch {
    medianPrice = null;
  }

  const serviceSchema = {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: 'UGC Creator-Verzeichnis für Marken in Deutschland',
    serviceType: 'UGC Creator Suche und Kampagnen-Plattform',
    description: `Creator-Suche in 20 Kategorien für Marken in Deutschland, Österreich und der Schweiz (${CREATOR_COUNT_LABEL} Profile) inkl. Portfolio-Prüfung, Briefing und Kampagnen-Abrechnung.`,
    provider: { '@type': 'Organization', '@id': 'https://ugc-vz.de/#organization' },
    areaServed: ['DE', 'AT', 'CH'],
    url: 'https://ugc-vz.de/brands/ugc-creator-finden',
  };

  return (
    <div className="min-h-screen bg-white text-[#202124]">
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: 'https://ugc-vz.de' },
          { name: 'Für Marken', url: 'https://ugc-vz.de/brands' },
          { name: 'UGC Creator finden', url: 'https://ugc-vz.de/brands/ugc-creator-finden' },
        ]}
      />
      <JsonLdScript data={serviceSchema} />
      <FAQSchema faqItems={faqs} />

      {/* Header & Suchbereich */}
      <section className="bg-[#F5F7FA] px-5 py-12 sm:px-8 sm:py-16">
        <div className="mx-auto max-w-[1200px]">
          <Link href="/brands" className="text-sm font-medium text-[#5C6470] hover:text-[#202124]">
            ← Zurück zu Für Marken
          </Link>

          <div className="mt-6 max-w-3xl">
            <p className="inline-flex flex-wrap items-center gap-2 rounded-full border border-[#DCE2EA] bg-white px-3.5 py-1 text-xs font-semibold text-[#202124]">
              <span>{CREATOR_COUNT_LABEL} aktive Profile</span>
              {medianPrice ? <span>· Median Preisvorstellung {medianPrice.toLocaleString('de-DE')} €</span> : null}
              <span>· Creator-Verzeichnis DACH</span>
            </p>
            <h1 className="mt-4 font-display text-4xl font-bold leading-tight tracking-[-0.02em] sm:text-5xl">
              UGC Creator finden: Echte Content Creator für deine Marke
            </h1>
            {/* Direktantwort fuer Suchmaschinen und AI-Systeme (GEO). */}
            <p className="mt-4 text-base leading-7 text-[#5C6470] sm:text-lg">
              Um passende <strong className="text-[#202124]">UGC Creator in Deutschland</strong> zu finden, vergleichst du im Verzeichnis von UGC VZ{' '}
              <strong className="text-[#202124]">{CREATOR_COUNT_LABEL} aktive Profile</strong> in 20 Branchen anhand echter Arbeitsproben, Nische, Sprache und Preisvorstellung. Ohne Monatsabo startest du anschließend in deinem kostenlosen Marken-Konto entweder View-Kampagnen mit fester Budget-Obergrenze oder beauftragst einzelne UGC-Videos direkt zum Festpreis.
            </p>
          </div>

          <div className="mt-8 rounded-[24px] border border-[#DCE2EA] bg-white p-4 shadow-card sm:p-8">
            <SearchBox
              initialQuery="UGC Creator für Produktvideos auf TikTok und Instagram Reels"
              showFeatured
              hideNicheChips
            />
          </div>
        </div>
      </section>

      {/* 4 Schritte */}
      <section className="bg-white px-5 py-16 sm:px-8">
        <div className="mx-auto max-w-[1200px]">
          <h2 className="font-display text-2xl font-bold tracking-[-0.02em] sm:text-3xl">
            In 4 Schritten passende Creator finden und Kampagne starten
          </h2>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-[#5C6470] sm:text-base">
            Statt stundenlang Hashtags zu durchsuchen oder ungeprüfte Direktnachrichten zu verschicken, führt dich das Verzeichnis strukturiert von der ersten Suche bis zu fertigen Creatives für TikTok, Instagram Reels und Meta Ads.
          </p>
          <div className="mt-7 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            {[
              [
                '1. Bedarf und Nische beschreiben',
                'Nenne Produkt, Zielgruppe, Tonalität und gewünschte Art von Content wie Unboxing, Testimonial, Produktdemo oder Problem-Lösung-Ad.',
              ],
              [
                '2. Profile und Portfolios prüfen',
                'Filtere nach 20 Kategorien, Plattform, Region und Preisvorstellung. Öffne Arbeitsproben direkt im Profil und prüfe Glaubwürdigkeit und Stil.',
              ],
              [
                '3. Briefing im Marken-Konto anlegen',
                'Lege dein kostenloses Marken-Konto per 6-stelligem Code an, speichere dein Kampagnen-Briefing und definiere Deliverables sowie Nutzungsrechte.',
              ],
              [
                '4. Creator direkt einladen oder Kampagne öffnen',
                'Lade deine Favoriten für Einzelvideos ein oder starte eine View-Kampagne mit fester Budget-Obergrenze und zentraler Abrechnung über UGC VZ.',
              ],
            ].map(([title, copy]) => (
              <div key={title} className="rounded-[20px] border border-[#DCE2EA] bg-[#F5F7FA] p-6">
                <h3 className="font-display text-lg font-bold text-[#202124]">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-[#5C6470]">{copy}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Vergleich der Suchwege (GEO-Tabelle) */}
      <section className="bg-[#F5F7FA] px-5 py-16 sm:px-8">
        <div className="mx-auto max-w-[1200px]">
          <h2 className="font-display text-2xl font-bold tracking-[-0.02em] text-[#202124] sm:text-3xl">
            UGC-Plattform, Direktsuche oder UGC-Agentur: Welcher Weg passt zu deiner Brand?
          </h2>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-[#5C6470] sm:text-base">
            Marken in Deutschland nutzen im Wesentlichen drei Wege, um die richtigen Creator für nutzergenerierte Inhalte (User Generated Content) zu finden. Der Vergleich zeigt Zeitaufwand, Kostenstruktur und Kontrollmöglichkeiten auf einen Blick:
          </p>
          <div className="mt-6 overflow-x-auto rounded-[20px] border border-[#DCE2EA] bg-white shadow-card">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="bg-[#F5F7FA]">
                <tr className="border-b border-[#DCE2EA]">
                  <th className="p-4 font-semibold text-[#202124]">Suchweg</th>
                  <th className="p-4 font-semibold text-[#202124]">Zeit bis Auswahl</th>
                  <th className="p-4 font-semibold text-[#202124]">Kostenmodell</th>
                  <th className="p-4 font-semibold text-[#202124]">Prüfbarkeit</th>
                  <th className="p-4 font-semibold text-[#202124]">Ideal für</th>
                </tr>
              </thead>
              <tbody>
                {SOURCING_OPTIONS.map((row) => (
                  <tr key={row.weg} className="border-b border-[#DCE2EA] last:border-b-0 align-top">
                    <td className="p-4 font-semibold text-[#06458F]">{row.weg}</td>
                    <td className="p-4 text-[#5C6470]">{row.tempo}</td>
                    <td className="p-4 text-[#5C6470]">{row.kosten}</td>
                    <td className="p-4 text-[#5C6470]">{row.pruefbarkeit}</td>
                    <td className="p-4 text-[#5C6470]">{row.eignung}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-4 text-sm text-[#5C6470]">
            Du möchtest verschiedene Plattform-Anbieter sachlich anhand geprüfter Konditionen vergleichen?{' '}
            <Link href="/vergleich" className="font-semibold text-[#06458F] underline hover:no-underline">
              Zum UGC-Plattform-Vergleich →
            </Link>
          </p>
        </div>
      </section>

      {/* Qualitaetscheck & Brand Tools */}
      <section className="bg-white px-5 py-16 sm:px-8">
        <div className="mx-auto grid max-w-[1200px] gap-6 md:grid-cols-2">
          <div className="rounded-[20px] border border-[#DCE2EA] bg-[#F5F7FA] p-6 sm:p-8">
            <h2 className="font-display text-2xl font-bold text-[#202124]">
              Worauf Performance-Teams bei Content Creatorn achten
            </h2>
            <p className="mt-2 text-sm leading-6 text-[#5C6470]">
              Gute UGC-Videos verkaufen nicht durch glatte Studio-Optik, sondern durch Glaubwürdigkeit und Engagement im Feed. Prüfe diese fünf Punkte in jedem Portfolio:
            </p>
            <ul className="mt-4 list-disc space-y-2.5 pl-5 text-sm leading-6 text-[#5C6470]">
              <li>
                <strong className="text-[#202124]">Erste 3 Sekunden (Hooks):</strong> Stoppt der Einstieg das Scrollen auf TikTok und Instagram Reels ohne gekünstelten Werbeton?
              </li>
              <li>
                <strong className="text-[#202124]">Nische und Zielgruppen-Passung:</strong> Passen Alltag, Alter, Umgebung und Sprache glaubwürdig zu deiner konkreten Käufergruppe?
              </li>
              <li>
                <strong className="text-[#202124]">Klare Produkt-Demonstration:</strong> Wird das Produkt sichtbar im Einsatz gezeigt, statt nur abstrakt darüber zu sprechen?
              </li>
              <li>
                <strong className="text-[#202124]">Ton, Licht und Schnitt-Tempo:</strong> Klar verständliche Stimme, sauberes Tageslicht und ein lebendiger Schnitt ohne lange Pausen.
              </li>
              <li>
                <strong className="text-[#202124]">Zuverlässigkeit bei Briefing und Rechten:</strong> Klare Kommunikation zu Lieferzeit, Korrekturrunden, Rohmaterial und Paid-Ads-Nutzungsrechten.
              </li>
            </ul>
          </div>

          <div className="flex flex-col justify-between rounded-[20px] border border-[#DCE2EA] bg-[#F5F7FA] p-6 sm:p-8">
            <div>
              <h2 className="font-display text-2xl font-bold text-[#202124]">
                Nächste Schritte für Marken
              </h2>
              <p className="mt-2 text-sm leading-6 text-[#5C6470]">
                Kalkuliere dein Budget je Format, erstelle eine rechtssichere Vertragsgrundlage oder starte direkt deine erste Kampagne ohne Monatsabo.
              </p>
            </div>
            <div className="mt-5 space-y-2.5">
              {[
                { href: '/brand?tab=signup', label: 'Kampagne im Marken-Konto starten' },
                { href: '/preise', label: 'Plattformpreise & 15 % Servicegebühr ansehen' },
                { href: '/brands/ugc-creator-preise', label: 'UGC Creator Preise & Kostenrechner (150 bis 2.500 €)' },
                { href: '/brands/ugc-vertrag-vorlage', label: 'Kostenlose UGC Vertrag Vorlage erstellen' },
                { href: '/brands/ugc-plattform-deutschland', label: 'So funktioniert die UGC Plattform Deutschland' },
              ].map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="flex min-h-[46px] items-center justify-between rounded-xl border border-[#DCE2EA] bg-white px-4 text-sm font-semibold text-[#202124] transition-colors hover:border-[#06458F]"
                >
                  <span>{link.label}</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Briefing, Budget, Nutzungsrechte & Influencer-Abgrenzung */}
      <section className="bg-[#F5F7FA] px-5 py-16 sm:px-8">
        <div className="mx-auto max-w-[1200px] grid gap-6 md:grid-cols-3">
          <div className="rounded-[20px] border border-[#DCE2EA] bg-white p-6 shadow-card">
            <h2 className="font-display text-xl font-bold text-[#202124]">
              UGC-Creator vs. Influencer: Was ist der Unterschied?
            </h2>
            <p className="mt-3 text-sm leading-6 text-[#5C6470]">
              Bei Influencern bezahlt deine Marke für Reichweite auf deren eigenem Account. Bei UGC-Creatorn kaufst du gezielte Content-Produktion für deine eigenen Kanäle, Landingpages und Social Ads. Deshalb liefern auch Creators mit wenigen Followern starke Performance-Creatives.
            </p>
          </div>
          <div className="rounded-[20px] border border-[#DCE2EA] bg-white p-6 shadow-card">
            <h2 className="font-display text-xl font-bold text-[#202124]">
              Briefing und Content-Erstellung ohne Korrekturschleifen
            </h2>
            <p className="mt-3 text-sm leading-6 text-[#5C6470]">
              Ein präzises 1-Seiten-Briefing benennt Zielplattform (TikTok, Reels, Shorts), Kernaussage, 2 bis 3 gewünschte Hooks, visuelle Pflicht-Szenen und rechtliche No-Gos. Je klarer dein Briefing ist, desto treffsicherer entsteht der fertige Content im ersten Wurf.
            </p>
          </div>
          <div className="rounded-[20px] border border-[#DCE2EA] bg-white p-6 shadow-card">
            <h2 className="font-display text-xl font-bold text-[#202124]">
              Budget, Vertrag und Nutzungsrechte klären
            </h2>
            <p className="mt-3 text-sm leading-6 text-[#5C6470]">
              Rechne im deutschen Markt mit 150 bis 2.500 € pro Video je nach Format und Laufzeit der Paid-Ads-Rechte. Halte Nutzungskanäle, Laufzeit, Korrekturrunden und Vergütung vor dem Dreh im Briefing oder in einem kurzen Vertrag schriftlich fest.
            </p>
          </div>
        </div>
      </section>

      {/* Branchen: einmalige kompakte Chip-Leiste */}
      <section aria-labelledby="branchen-heading" className="bg-white px-5 py-14 sm:px-8">
        <div className="mx-auto max-w-[1200px]">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 id="branchen-heading" className="font-display text-2xl font-bold text-[#202124]">
                UGC Creator nach Nische und Branche finden
              </h2>
              <p className="mt-1 text-sm text-[#5C6470]">
                Wähle direkt eine bestimmte Nische aus, um spezialisierte Content Creator mit passenden Arbeitsproben zu sehen.
              </p>
            </div>
            <Link href="/alle-seiten#branchen" className="text-sm font-semibold text-[#202124] hover:text-[#06458F]">
              Alle Branchen ansehen →
            </Link>
          </div>
          <ul className="mt-5 flex gap-2.5 overflow-x-auto pb-2 [scrollbar-width:thin]">
            {NICHE_INDEX.map((niche) => (
              <li key={niche.slug} className="shrink-0">
                <Link
                  href={nichePath(niche)}
                  className="inline-flex min-h-[44px] items-center rounded-full border border-[#DCE2EA] bg-[#F5F7FA] px-4 text-sm font-medium text-[#202124] hover:border-[#06458F]"
                >
                  {niche.chip}
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-sm text-[#5C6470]">
            Du bist selbst Creator und suchst bezahlte Aufträge ohne Gebühren?{' '}
            <Link href="/creator/ugc-creator-jobs" className="font-semibold text-[#06458F] underline hover:no-underline">
              Zu den UGC Creator Jobs &amp; Aufträgen →
            </Link>
          </p>
        </div>
      </section>

      {/* FAQ */}
      <section className="bg-white px-5 pb-20 pt-6 sm:px-8">
        <div className="mx-auto max-w-[780px]">
          <h2 className="font-display text-2xl font-bold text-[#202124] sm:text-3xl">
            Häufig gestellte Fragen (FAQ): UGC Creator finden
          </h2>
          <div className="mt-6 space-y-3">
            {faqs.map((item, idx) => (
              <details
                key={item.question}
                open={idx === 0}
                className="group rounded-[20px] border border-[#DCE2EA] bg-white px-5"
              >
                <summary className="flex min-h-[58px] cursor-pointer list-none items-center justify-between gap-4 py-3 font-semibold text-[#202124] [&::-webkit-details-marker]:hidden">
                  <span>{item.question}</span>
                  <span className="shrink-0 text-xl text-[#5C6470] transition-transform group-open:rotate-45" aria-hidden="true">
                    +
                  </span>
                </summary>
                <p className="pb-4 text-sm leading-6 text-[#5C6470]">{item.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
