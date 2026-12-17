import type { Metadata } from 'next';
import Link from 'next/link';
import BreadcrumbSchema from '../components/BreadcrumbSchema';
import JsonLdScript from '../wissen/[slug]/JsonLdScript';
import ComparisonTable from '../components/ComparisonTable';
import MethodikNote from '../components/MethodikNote';
import { SUFFIX, competitors } from '../lib/competitors';
import { CREATOR_COUNT_LABEL } from '../lib/creator-count';

export const metadata: Metadata = {
  title: 'UGC-Plattformen im Vergleich 2026',
  description:
    'Speekly, Noovid, Contentmarkt, Influee, stylink UGC, Boksi, Refluenced und Youdji im sachlichen Vergleich: Kosten, Provisionen, Creator-Verzeichnisse und Direktkontakt.',
  alternates: { canonical: 'https://ugc-vz.de/vergleich' },
  openGraph: {
    title: 'UGC-Plattformen im Vergleich 2026',
    description: 'Kosten, Provisionen und Creator-Verzeichnisse der wichtigsten UGC-Plattformen im deutschsprachigen Raum.',
    url: 'https://ugc-vz.de/vergleich',
    siteName: 'UGC VZ',
    locale: 'de_DE',
    type: 'website',
  },
};

export default function VergleichPage() {
  const breadcrumbs = [
    { name: 'Startseite', url: 'https://ugc-vz.de' },
    { name: 'Vergleich', url: 'https://ugc-vz.de/vergleich' },
  ];

  const itemListSchema = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'UGC-Plattformen im Vergleich',
    numberOfItems: competitors.length,
    itemListElement: competitors.map((c, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: c.name,
      url: c.url,
    })),
  };

  return (
    <div className="min-h-screen text-ink">
      <BreadcrumbSchema items={breadcrumbs} />
      <JsonLdScript data={itemListSchema} />

      <div className="py-12 px-4 sm:px-8 md:px-16 lg:px-24">
        <section className="max-w-5xl mx-auto mb-12">
          <h1 className="text-4xl sm:text-5xl font-bold mb-6 text-ink">
            UGC-Plattformen <span className="gradient-text">im Vergleich</span>
          </h1>
          <p className="text-lg text-ink-soft mb-4">
            Die meisten Anbieter in diesem Markt arbeiten entweder als Festpreis-Marktplatz, als Abo-Plattform oder als Agentur.
            UGC VZ verbindet beide Welten ohne Monatsabo: Du kannst im Marken-Konto View-Kampagnen mit festem Budget-Deckel starten
            (15 % Servicegebühr im Marken-Budget enthalten, 0 % für Creator) oder Creator direkt für einzelne Produktvideos anfragen.
            Diese Tabelle zeigt sachlich, welches Modell zu deinem Bedarf passt.
          </p>
          <p className="text-sm text-ink-soft/80">
            Alle Zahlen stammen von den Websites der Anbieter, mit Quelle und Prüfdatum. Wo ein Anbieter keine Preise
            veröffentlicht, steht &bdquo;nicht öffentlich&quot;. Wir schätzen nichts.
          </p>
        </section>

        <section className="max-w-6xl mx-auto mb-16">
          <ComparisonTable rows={competitors} />
        </section>

        <section className="max-w-5xl mx-auto mb-16">
          <h2 className="text-3xl font-bold mb-6 text-ink">Die Anbieter im Einzelnen</h2>
          <div className="grid md:grid-cols-2 gap-6">
            {competitors
              .filter((c) => !c.isOwn)
              .map((c) => (
                <div key={c.slug} className="border border-hairline rounded-2xl p-6">
                  <h3 className="text-xl font-bold text-ink mb-2">{c.name}</h3>
                  <p className="text-sm text-ink-soft mb-3">{c.model}</p>
                  <p className="text-sm text-ink mb-4">
                    <strong>Am besten geeignet für:</strong> {c.bestFor}
                  </p>
                  <ul className="text-sm text-ink-soft space-y-1 mb-4 list-disc list-inside">
                    {c.strengths.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                  {c.hasOwnPage && (
                    <Link href={`/vergleich/${c.slug}${SUFFIX}`} className="text-sm underline hover:text-geo-violet">
                      {c.name} und UGC VZ im Detail vergleichen
                    </Link>
                  )}
                </div>
              ))}
          </div>
        </section>

        <section className="max-w-5xl mx-auto text-center mb-16">
          <h2 className="text-3xl font-bold mb-4 text-ink">Creator finden oder Kampagne starten</h2>
          <p className="text-ink-soft mb-6">
            {CREATOR_COUNT_LABEL} kuratierte Creator im deutschsprachigen Raum: ohne Monatsabo, nach geprüften Views mit festem Budget-Deckel oder im Direktkontakt.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link
              href="/brands"
              className="inline-block px-8 py-4 rounded-full bg-geo-violet text-white font-semibold hover:opacity-90 transition-opacity"
            >
              Zur Creator-Suche
            </Link>
            <Link
              href="/preise"
              className="inline-block px-8 py-4 rounded-full border border-hairline bg-white text-ink font-semibold hover:border-geo-violet transition-colors"
            >
              Preise &amp; Modell ansehen
            </Link>
          </div>
          <p className="text-sm text-ink-soft/80 mt-6">
            Wie UGC VZ funktioniert und wo die Grenzen liegen, steht auf der Seite{' '}
            <Link href="/brands/ugc-plattform-deutschland" className="underline hover:text-geo-violet">
              UGC Plattform für Deutschland
            </Link>
            .
          </p>
        </section>

        <MethodikNote className="max-w-5xl mx-auto" />
      </div>
    </div>
  );
}
