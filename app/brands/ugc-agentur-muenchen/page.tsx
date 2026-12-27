import type { Metadata } from 'next';
import { pageMetadata } from '@/utils/seo-metadata';
import Link from 'next/link';

export const metadata: Metadata = pageMetadata({
  path: '/brands/ugc-agentur-muenchen',
  title: 'UGC Agentur München oder Creator-Plattform?',
  description: 'UGC Agentur München gesucht? UGC VZ verbindet Marken mit passenden UGC Creatorn und optionaler Kampagnen-Unterstützung.',
});

export default function UGCAgenturMuenchenPage() {
  return (
    <div className="min-h-screen bg-white text-ink px-4 sm:px-8 md:px-16 lg:px-24 py-16">
      <div className="max-w-5xl mx-auto">
        <Link href="/brands" className="text-sm text-ink-soft hover:text-ink">UGC VZ für Marken</Link>
        <section className="py-14">
          <h1 className="text-4xl sm:text-5xl font-bold mb-6 text-ink">UGC Agentur München oder Creator direkt finden?</h1>
          <p className="text-xl text-ink-soft max-w-3xl leading-relaxed mb-8">
            Für Münchner Marken, DTC-Teams und Agenturen ist UGC VZ ein schneller Einstieg ohne Monatsabo: Bedarf beschreiben, passende Creator-Profile prüfen, View-Kampagne mit Budget-Deckel im Marken-Konto starten oder direkt anfragen.
          </p>
          <Link href="/brands#q=UGC+Creator+M%C3%BCnchen" className="inline-flex bg-geo-violet hover:bg-geo-violet-soft text-white font-semibold py-3 px-6 rounded-full">
            Creator für München suchen
          </Link>
        </section>
        <section className="surface-card rounded-3xl p-8">
          <h2 className="text-2xl font-bold text-geo-violet mb-4">Plattform oder Agentur?</h2>
          <p className="text-ink-soft leading-relaxed">
            Wenn du nur Creator entdecken und direkt kontaktieren willst, reicht die Plattform. Wenn du Briefing, Skript, Nutzungsrechte, Creator-Steuerung, Produktion oder Paid-Social-Setup brauchst, kann daraus optional ein betreutes Kampagnenprojekt werden.
          </p>
          <p className="mt-6 pt-5 border-t border-hairline text-sm text-ink-soft flex flex-wrap gap-x-4 gap-y-2">
            <Link href="/brands/ugc-creator-finden" className="font-semibold text-geo-violet underline hover:no-underline">Creator im Verzeichnis finden</Link>
            <Link href="/preise" className="font-semibold text-geo-violet underline hover:no-underline">Preise &amp; Konditionen</Link>
            <Link href="/b2b" className="font-semibold text-geo-violet underline hover:no-underline">B2B LinkedIn Creator</Link>
            <Link href="/brands/ugc-kosten-rechner" className="font-semibold text-geo-violet underline hover:no-underline">UGC Kosten Rechner</Link>
            <Link href="/brands/ugc-vertrag-vorlage" className="font-semibold text-geo-violet underline hover:no-underline">Vertragsvorlage</Link>
          </p>
        </section>
      </div>
    </div>
  );
}
