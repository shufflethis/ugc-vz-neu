import type { Metadata } from 'next';
import { pageMetadata } from '@/utils/seo-metadata';
import Link from 'next/link';

export const metadata: Metadata = pageMetadata({
  path: '/brands/ugc-agentur-berlin',
  title: 'UGC Agentur Berlin oder Creator-Plattform?',
  description: 'UGC Agentur Berlin gesucht? UGC VZ hilft beim Einstieg ohne Abo: Creator finden, View-Kampagne mit Budget-Deckel starten oder direkt anfragen.',
});

export default function UGCAgenturBerlinPage() {
  return (
    <div className="min-h-screen bg-white text-ink px-4 sm:px-8 md:px-16 lg:px-24 py-16">
      <div className="max-w-5xl mx-auto">
        <Link href="/brands" className="text-sm text-ink-soft hover:text-ink">UGC VZ für Marken</Link>
        <section className="py-14">
          <h1 className="text-4xl sm:text-5xl font-bold mb-6 text-ink">UGC Agentur Berlin oder Creator direkt finden?</h1>
          <p className="text-xl text-ink-soft max-w-3xl leading-relaxed mb-8">
            Wenn du UGC Creator für Berlin oder den deutschen Markt suchst, muss der erste Schritt nicht direkt ein Agentur-Retainer sein. UGC VZ hilft dir, passende Profile zu finden und eine konkrete Anfrage zu stellen.
          </p>
          <Link href="/brands" className="inline-flex bg-geo-violet hover:bg-geo-violet-soft text-white font-semibold py-3 px-6 rounded-full">
            UGC Creator finden
          </Link>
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
      </div>
    </div>
  );
}
