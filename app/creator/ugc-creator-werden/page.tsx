import type { Metadata } from 'next';
import Link from 'next/link';
import { pageMetadata } from '@/utils/seo-metadata';
import BreadcrumbSchema from '../../components/BreadcrumbSchema';
import FAQSchema from '../../components/FAQSchema';
import JsonLdScript from '../../wissen/[slug]/JsonLdScript';
import { CREATOR_COUNT_LABEL } from '@/app/lib/creator-count';
import { loadNicheRows, nicheStats } from '@/app/lib/niche-data';

export const revalidate = 3600;

export const metadata: Metadata = pageMetadata({
  path: '/creator/ugc-creator-werden',
  title: 'UGC Creator werden: Anleitung & erster Auftrag',
  description:
    'UGC Creator werden ohne Follower: Authentischen Content für Marken erstellen, Portfolio aufbauen, realistische Preise setzen und kostenlos starten.',
});

const UGC_VS_INFLUENCER = [
  {
    kriterium: 'Was die Marke kauft',
    ugc: 'Fertigen Content (Videos & Fotos) samt Nutzungsrechten für eigene Kanäle und Paid Ads',
    influencer: 'Reichweite, Vertrauen und Veröffentlichung auf dem Kanal des Influencers',
  },
  {
    kriterium: 'Followerzahl nötig?',
    ugc: 'Nein. Entscheidend sind Portfolio, Storytelling, Kamera-Präsenz und saubere Umsetzung des Briefings.',
    influencer: 'Ja. Reichweite und Engagement-Rate bestimmen maßgeblich den Preis.',
  },
  {
    kriterium: 'Einsatzort des Contents',
    ugc: 'TikTok Ads, Instagram Reels Ads, Produktseiten, Newsletter oder organische Marken-Accounts',
    influencer: 'Vorwiegend Storys, Reels oder Posts auf dem Profil des Influencers',
  },
  {
    kriterium: 'Vergütungsmodell',
    ugc: 'Honorar pro Auftrag / Paket, View-Kampagne pro 1.000 geprüfte Views oder Monats-Retainer',
    influencer: 'TKP-/Reichweiten-Pauschale, Affiliate-Links oder Produkt-Sponsorings',
  },
];

const STEPS = [
  {
    title: '1. Passende Nische und Stärken festlegen',
    copy: 'Statt jedes Thema anzubieten, wähle 2 bis 4 Bereiche aus deinem echten Alltag, zum Beispiel Skincare, Fitness, Kochen, Haustiere, Familie oder Apps. Marken suchen glaubwürdige Menschen, die ein Produkt überzeugend vor der Kamera erklären.',
  },
  {
    title: '2. 3 bis 6 starke Beispiel-Videos drehen',
    copy: 'Schnapp dir Produkte, die du bereits zu Hause hast, und drehe kurze Videos im 9:16-Format (20 bis 45 Sekunden): ein Problem-Lösung-Clip für Paid Ads, ein Unboxing, ein ruhiges Testimonial und eine Produktdemo mit Voiceover. Kennzeichne Übungsarbeiten transparent als selbst erstelltes Beispiel.',
  },
  {
    title: '3. Öffentliches UGC-Portfolio aufbauen',
    copy: 'Sammle deine besten Clips auf einer öffentlich erreichbaren Seite (z. B. Canva, Notion oder eigene Website), die jede Brand ohne Login auf dem Smartphone öffnen kann. Zeige kurz deine Nischen, Sprachen, Leistungen und Kontaktmöglichkeiten.',
  },
  {
    title: '4. Klare Preise, Rechte und Gewerbe regeln',
    copy: 'Trenne deinen Grundpreis für Dreh und Schnitt immer von Zusatzleistungen wie Paid-Ads-Nutzungsrechten (3, 6 oder 12 Monate), Rohmaterial und extra Hooks. Kläre vor deinen ersten bezahlten Rechnungen Gewerbeanmeldung und Rechnungsstellung.',
  },
  {
    title: '5. Sichtbar werden und erste Aufträge gewinnen',
    copy: `Lege dein kostenloses Profil bei UGC VZ (${CREATOR_COUNT_LABEL} Profile, 0 % Gebühr) an, bewirb dich auf offene View-Kampagnen oder erhalte Direktanfragen von Marken. Ergänze das durch gezielte, kurze Akquise-Pitches mit passender Video-Idee statt Massenmails.`,
  },
];

const faqs = [
  {
    question: 'Brauche ich viele Follower, um UGC Creator zu werden?',
    answer:
      'Nein. Bei User Generated Content bezahlt dich die Marke nicht für deine Reichweite, sondern für authentischen Content und die Nutzungsrechte. Ein überzeugendes Portfolio mit 3 bis 6 Arbeitsproben zählt deutlich mehr als Followerzahlen.',
  },
  {
    question: 'Was verdient man als UGC-Creator pro Auftrag in Deutschland?',
    answer:
      'Einsteiger starten für ein kurzes UGC-Video (15 bis 30 Sekunden) häufig zwischen 150 und 300 Euro netto. Erfahrene Content Creator verlangen je nach Format, Zusatz-Hooks, Rohmaterial und Paid-Ads-Nutzungsrechten zwischen 350 und 2.500 Euro pro Video oder arbeiten auf Monats-Retainer. Feste Einkünfte sind nicht garantiert, sondern hängen von Qualität und Akquise ab.',
  },
  {
    question: 'Welches Equipment brauche ich für den Start?',
    answer:
      'Ein aktuelles Smartphone mit guter Kamera, sauberes Tageslicht am Fenster (oder ein einfaches Stativ mit Licht) und optional ein günstiges Ansteckmikrofon reichen für den Start völlig aus. Geschnitten wird meist direkt in Apps wie CapCut.',
  },
  {
    question: 'Brauche ich als UGC Creator in Deutschland ein Gewerbe?',
    answer:
      'Wer dauerhaft mit Gewinnerzielungsabsicht bezahlte Videos im Auftrag einer Marke erstellt, übt in der Regel eine gewerbliche Tätigkeit aus und braucht eine Gewerbeanmeldung (oft zunächst mit Kleinunternehmerregelung nach § 19 UStG). Lass deinen konkreten Einzelfall kurz vom Steuerberater oder Gewerbeamt bestätigen.',
  },
  {
    question: 'Wo finde ich als Einsteiger seriöse UGC-Aufträge und Plattformen?',
    answer:
      'Im DACH-Raum kombinieren viele Creators ein eigenes Profil auf kostenlosen Verzeichnissen wie UGC VZ (0 % Gebühr, keine Exklusivität) mit Marktplätzen wie Speekly, Influee, stylink UGC oder Creatorjobs sowie gezielter Direkt-Akquise bei passenden Brands.',
  },
  {
    question: 'Was kostet die Anmeldung bei UGC VZ für Creator?',
    answer:
      'Für Creator ist UGC VZ dauerhaft kostenlos, ohne Bewerbungshürde, ohne Exklusivität und mit 0 % Plattformgebühr auf deine Auszahlungen bei View-Kampagnen, Einzelvideos und Retainern.',
  },
];

export default async function UGCCreatorWerdenPage() {
  let medianPrice: number | null = null;
  let p25Price: number | null = null;
  let p75Price: number | null = null;
  try {
    const stats = nicheStats(await loadNicheRows());
    medianPrice = stats.price?.median ?? null;
    p25Price = stats.price?.p25 ?? null;
    p75Price = stats.price?.p75 ?? null;
  } catch {
    medianPrice = null;
  }

  const howToSchema = {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: 'UGC Creator werden in Deutschland: In 5 Schritten zum ersten Auftrag',
    description:
      'Praxis-Anleitung für den Einstieg als UGC-Creator im DACH-Raum: Nische wählen, Beispielvideos drehen, Portfolio aufbauen, Preise und Gewerbe klären und erste Aufträge gewinnen.',
    step: STEPS.map((s, idx) => ({
      '@type': 'HowToStep',
      position: idx + 1,
      name: s.title,
      text: s.copy,
    })),
  };

  return (
    <div className="min-h-screen bg-white text-ink px-4 sm:px-8 md:px-16 lg:px-24 py-14">
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: 'https://ugc-vz.de' },
          { name: 'Für Creator', url: 'https://ugc-vz.de/creator' },
          { name: 'UGC Creator werden', url: 'https://ugc-vz.de/creator/ugc-creator-werden' },
        ]}
      />
      <JsonLdScript data={howToSchema} />
      <FAQSchema faqItems={faqs} />

      <div className="max-w-5xl mx-auto">
        <Link href="/creator" className="text-sm text-ink-soft hover:text-ink">
          ← UGC VZ für Creator
        </Link>

        <section className="py-10 sm:py-14">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#dce9d1] bg-[#edf5e5] px-3 py-1.5 text-xs font-semibold text-[#385523]">
            Ohne Mindest-Follower · 0 % Gebühr · Keine Exklusivität
          </p>
          <h1 className="text-4xl sm:text-5xl font-bold mb-6 text-ink">
            UGC Creator werden: Vom ersten Video zum ersten Auftrag
          </h1>
          {/* Direktantwort fuer Suchmaschinen und AI-Systeme (GEO). */}
          <p className="text-lg sm:text-xl text-ink-soft max-w-3xl leading-relaxed mb-8">
            Als <strong className="text-ink">UGC Creator</strong> (User Generated Content Creator) produzierst du im Auftrag einer Marke authentische Produktvideos und Fotos für TikTok, Instagram Reels und Paid Ads, ohne eigene Follower-Reichweite aufbauen zu müssen. Für den Start genügen ein Smartphone mit guter Kamera, 3 bis 6 starke Beispielvideos in einem öffentlichen Portfolio, klare Preis- und Rechteangaben sowie ein kostenloses Profil im Verzeichnis.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/creator#creator-form"
              className="inline-flex min-h-[48px] items-center bg-geo-violet hover:bg-[#053673] text-white font-semibold py-3 px-6 rounded-full"
            >
              Kostenloses Profil bei UGC VZ anlegen →
            </Link>
            <Link
              href="/brands/ugc-creator-preise"
              className="inline-flex min-h-[48px] items-center border border-hairline bg-white hover:border-geo-violet text-ink font-semibold py-3 px-6 rounded-full"
            >
              Marktpreise &amp; Kostenrechner prüfen
            </Link>
          </div>
        </section>

        {/* Echte Orientierungsdaten aus dem Pool */}
        {medianPrice && p25Price && p75Price && (
          <section className="mb-12 rounded-3xl border border-hairline bg-surface p-6 sm:p-8">
            <h2 className="text-xl font-bold text-ink mb-2">Orientierung aus dem aktuellen UGC VZ Verzeichnis</h2>
            <p className="text-sm leading-6 text-ink-soft">
              Unter den aktiven Profilen mit Preisangabe liegt die typische Einstiegsspanne (mittlere 50 %) aktuell bei{' '}
              <strong className="text-ink">
                {p25Price.toLocaleString('de-DE')} € bis {p75Price.toLocaleString('de-DE')} €
              </strong>{' '}
              pro Video (Median <strong className="text-ink">{medianPrice.toLocaleString('de-DE')} €</strong>). Paid-Ads-Nutzungsrechte, Rohmaterial und Zusatz-Hooks werden zusätzlich vereinbart.
            </p>
          </section>
        )}

        {/* Was macht ein UGC Creator & Abgrenzung zu Influencer Marketing */}
        <section className="mb-14">
          <h2 className="text-2xl sm:text-3xl font-bold text-ink mb-4">
            Was macht ein UGC-Creator? Unterschied zum Influencer-Marketing
          </h2>
          <p className="text-ink-soft leading-relaxed mb-5 max-w-3xl">
            Marken setzen UGC-Videos ein, weil klassische Werbung in sozialen Medien schnell übersprungen wird. Ein spezialisierter Content Creator übersetzt das Briefing einer Brand in glaubwürdige Kurzvideos (z. B. Produktdemo, Unboxing oder Erfahrungsbericht), die sich natürlich in den Feed einfügen.
          </p>
          <div className="overflow-x-auto rounded-2xl border border-hairline">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-surface">
                <tr className="border-b border-hairline">
                  <th className="p-3.5 font-semibold text-ink">Kriterium</th>
                  <th className="p-3.5 font-semibold text-geo-violet">UGC-Creator</th>
                  <th className="p-3.5 font-semibold text-ink">Klassischer Influencer</th>
                </tr>
              </thead>
              <tbody>
                {UGC_VS_INFLUENCER.map((row) => (
                  <tr key={row.kriterium} className="border-b border-hairline last:border-b-0 align-top">
                    <td className="p-3.5 font-semibold text-ink">{row.kriterium}</td>
                    <td className="p-3.5 text-ink-soft">{row.ugc}</td>
                    <td className="p-3.5 text-ink-soft">{row.influencer}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 5 Schritte */}
        <section className="mb-14">
          <h2 className="text-2xl sm:text-3xl font-bold text-ink mb-6">
            In 5 Schritten zum ersten Auftrag als Content Creator
          </h2>
          <div className="grid md:grid-cols-2 gap-5">
            {STEPS.map((step) => (
              <div key={step.title} className="surface-card rounded-2xl p-6">
                <h3 className="font-bold text-geo-violet mb-2">{step.title}</h3>
                <p className="text-sm leading-6 text-ink-soft">{step.copy}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Equipment & Content-Erstellung */}
        <section className="mb-14 grid md:grid-cols-2 gap-6">
          <div className="surface-card rounded-2xl p-6 sm:p-8">
            <h2 className="text-2xl font-bold text-ink mb-4">Voraussetzungen und Equipment für den Start</h2>
            <p className="text-sm leading-6 text-ink-soft mb-4">
              Für authentischen Content brauchst du kein Filmstudio. Marken achten vor allem auf natürliche Ausstrahlung, klares Bild und verständlichen Ton:
            </p>
            <ul className="list-disc pl-5 space-y-2 text-sm leading-6 text-ink-soft">
              <li>
                <strong className="text-ink">Smartphone mit guter Kamera:</strong> Aktuelle Modelle liefern in 4K oder 1080p bei 60 fps genau den Look, den TikTok und Reels bevorzugen.
              </li>
              <li>
                <strong className="text-ink">Licht und ruhiger Hintergrund:</strong> Tageslicht vor einem Fenster ist kostenlos und schlägt oft harte LED-Lampen. Ein einfaches Stativ hält den Bildausschnitt stabil.
              </li>
              <li>
                <strong className="text-ink">Sauberer Ton:</strong> Ein günstiges Ansteckmikrofon (20 bis 50 €) verbessert die Sprachqualität sofort und hebt dich von Hobby-Clips ab.
              </li>
              <li>
                <strong className="text-ink">Schnitt &amp; Untertitel:</strong> Mit Apps wie CapCut schneidest du Pausen weg, setzt dynamische Untertitel und exportierst fertigen Content ohne Wasserzeichen.
              </li>
            </ul>
          </div>

          <div className="surface-card rounded-2xl p-6 sm:p-8">
            <h2 className="text-2xl font-bold text-ink mb-4">Typische Fehler bei den ersten Briefings vermeiden</h2>
            <ul className="list-disc pl-5 space-y-2.5 text-sm leading-6 text-ink-soft">
              <li>
                <strong className="text-ink">Langsamer Einstieg:</strong> Vermeide „Hey Leute, heute zeige ich euch...“. Starte in den ersten 2 bis 3 Sekunden direkt mit Problem, Ergebnis oder Neugier-Hook.
              </li>
              <li>
                <strong className="text-ink">Rechte verschenken:</strong> Gib unbegrenzte weltweite Paid-Ads-Nutzungsrechte nie kostenlos zum Grundpreis dazu. Nutze eine klare Vorlage wie unsere{' '}
                <Link href="/brands/ugc-vertrag-vorlage" className="text-geo-violet underline hover:no-underline">
                  UGC Vertrag Vorlage
                </Link>
                .
              </li>
              <li>
                <strong className="text-ink">Ungekennzeichnete Fake-Kooperationen:</strong> Übungs-Clips sind im Portfolio völlig legitim, solange du sie ehrlich als Beispiel kennzeichnest.
              </li>
              <li>
                <strong className="text-ink">Fehlende Erreichbarkeit:</strong> Hinterlege im eigenen Profil eine funktionierende E-Mail-Adresse und funktionierende Portfolio-Links ohne Login-Sperre.
              </li>
            </ul>
          </div>
        </section>

        {/* Verdienst, Gewerbe & Plattformen */}
        <section className="mb-14 space-y-6 max-w-4xl">
          <h2 className="text-2xl sm:text-3xl font-bold text-ink">
            Verdienst, Gewerbe, Buchhaltung und passende Plattformen
          </h2>
          <p className="text-ink-soft leading-relaxed">
            Realistische Honorare pro Auftrag hängen stark von deiner Erfahrung, deiner Nische und dem Rechteumfang ab. Einsteiger starten im deutschen Markt häufig bei <strong className="text-ink">150 bis 300 € pro kurzem Video</strong>, während erfahrene Creators für ausgearbeitete Produktdemos, Paket-Deals und Paid-Ads-Rechte zwischen <strong className="text-ink">350 und 2.500 €</strong> abrechnen (siehe verbindliche Marktübersicht unter{' '}
            <Link href="/brands/ugc-creator-preise" className="text-geo-violet underline hover:no-underline">
              UGC Creator Preise
            </Link>
            ). Denk daran: Honorar ist Brutto-Umsatz, aus dem du Zeit für Konzept, Dreh, Schnitt, Akquise und Steuern deckst.
          </p>
          <p className="text-ink-soft leading-relaxed">
            Sobald du regelmäßig bezahlten Content erstellst, gehören eine <strong className="text-ink">Gewerbeanmeldung</strong>, die steuerliche Erfassung (oft zunächst mit Kleinunternehmerregelung nach § 19 UStG) und ordentliche Rechnungen dazu. Einfache Buchhaltungstools wie sevDesk oder Lexoffice sparen dir von Anfang an Arbeit bei Rechnungen und Belegen.
          </p>
          <p className="text-ink-soft leading-relaxed">
            Für deine Auftragssuche lohnt ein Mix aus mehreren Kanälen statt Abhängigkeit von einem einzigen Anbieter: Auf <strong className="text-ink">UGC VZ</strong> legst du dein eigenes Profil kostenlos an, zahlst <strong className="text-ink">0 % Plattformgebühr</strong> und kannst sowohl an View-Kampagnen (Auszahlung pro 1.000 geprüfte Views) als auch an Einzelvideo- und Retainer-Anfragen teilnehmen. Daneben nutzen viele DACH-Creators Plattformen wie Speekly, Influee, stylink UGC oder Creatorjobs sowie eigene Direkt-Pitches an passende Brands. Einen sachlichen Überblick über alle Plattformen findest du im{' '}
            <Link href="/vergleich" className="text-geo-violet underline hover:no-underline">
              Plattform-Vergleich
            </Link>
            .
          </p>
        </section>

        {/* Weiterfuehrende Ratgeber */}
        <section className="mb-14 grid gap-4 sm:grid-cols-3">
          <Link
            href="/wissen/ugc-portfolio-so-ueberzeugst-du-brands-in-7-schritten"
            className="surface-card rounded-2xl p-5 hover:border-geo-violet transition-colors"
          >
            <h3 className="font-bold text-geo-violet">UGC Portfolio in 7 Schritten</h3>
            <p className="mt-1 text-sm text-ink-soft">Welche Beispielvideos und Infos Marken wirklich überzeugen.</p>
          </Link>
          <Link
            href="/wissen/ugc-verdienst-wie-viel-kann-man-wirklich-verdienen"
            className="surface-card rounded-2xl p-5 hover:border-geo-violet transition-colors"
          >
            <h3 className="font-bold text-geo-violet">Realistischer UGC-Verdienst</h3>
            <p className="mt-1 text-sm text-ink-soft">Umsatz, Aufwand, Steuern und Kalkulation ehrlich eingeordnet.</p>
          </Link>
          <Link
            href="/creator/ugc-creator-jobs"
            className="surface-card rounded-2xl p-5 hover:border-geo-violet transition-colors"
          >
            <h3 className="font-bold text-geo-violet">UGC Creator Jobs &amp; Aufträge</h3>
            <p className="mt-1 text-sm text-ink-soft">Wie Marken Creator finden und was dein Profil enthalten muss.</p>
          </Link>
        </section>

        <section className="max-w-3xl space-y-3">
          <h2 className="text-2xl sm:text-3xl font-bold text-ink mb-4">Häufig gestellte Fragen zum Start als UGC Creator</h2>
          {faqs.map((item, idx) => (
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
