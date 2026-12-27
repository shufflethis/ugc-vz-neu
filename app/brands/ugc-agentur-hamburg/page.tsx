import type { Metadata } from 'next';
import { pageMetadata } from '@/utils/seo-metadata';
import Link from 'next/link';

export const metadata: Metadata = pageMetadata({
  path: '/brands/ugc-agentur-hamburg',
  title: 'UGC Agentur Hamburg oder Creator-Plattform?',
  description: 'UGC Agentur Hamburg gesucht? UGC VZ hilft beim Finden passender Creator und bietet optional Support für Kampagnen-Abwicklung.',
});

export default function UGCAgenturHamburgPage() {
  return (
    <div className="min-h-screen bg-white text-ink px-4 sm:px-8 md:px-16 lg:px-24 py-16">
      <div className="max-w-5xl mx-auto">
        <Link href="/brands" className="text-sm text-ink-soft hover:text-ink">UGC VZ für Marken</Link>
        <section className="py-14">
          <h1 className="text-4xl sm:text-5xl font-bold mb-6 text-ink">UGC Agentur Hamburg oder Creator direkt finden?</h1>
          <p className="text-xl text-ink-soft max-w-3xl leading-relaxed mb-8">
            Wenn du UGC für Hamburg, Norddeutschland oder bundesweite Kampagnen suchst, kannst du zuerst passende Creator identifizieren und danach entscheiden, ob du Agentur-Support brauchst.
          </p>
          <Link href="/brands#q=UGC+Creator+Hamburg" className="inline-flex bg-geo-violet hover:bg-geo-violet-soft text-white font-semibold py-3 px-6 rounded-full">
            Creator für Hamburg suchen
          </Link>
        </section>
        <section className="grid md:grid-cols-2 gap-6">
          <div className="surface-card rounded-3xl p-6">
            <h2 className="font-bold text-geo-violet mb-3">Erst Matching, dann Abwicklung</h2>
            <p className="text-ink-soft">UGC VZ zeigt dir Creator-Vorschläge. Bei Bedarf kann das Team Briefing, Rechte, Feedback und Produktion mitdenken.</p>
          </div>
          <div className="surface-card rounded-3xl p-6">
            <h2 className="font-bold text-geo-violet mb-3">Nicht nur lokale Reichweite</h2>
            <p className="text-ink-soft">Oft zählt nicht der Wohnort, sondern Sprache, Stil, Produktfit und ob Creator das Format glaubwürdig umsetzen können.</p>
          </div>
        </section>
        <p className="mt-8 text-sm text-ink-soft flex flex-wrap gap-x-4 gap-y-2">
          <Link href="/brands/ugc-creator-finden" className="font-semibold text-geo-violet underline hover:no-underline">Creator im Verzeichnis finden</Link>
          <Link href="/preise" className="font-semibold text-geo-violet underline hover:no-underline">Preise &amp; Konditionen</Link>
          <Link href="/b2b" className="font-semibold text-geo-violet underline hover:no-underline">B2B LinkedIn Creator</Link>
          <Link href="/brands/ugc-kosten-rechner" className="font-semibold text-geo-violet underline hover:no-underline">UGC Kosten Rechner</Link>
          <Link href="/brands/ugc-vertrag-vorlage" className="font-semibold text-geo-violet underline hover:no-underline">Vertragsvorlage</Link>
        </p>
      </div>
    </div>
  );
}
