import Link from 'next/link';
import { ArrowRight, Check, Clapperboard, Search } from 'lucide-react';
import { CAMPAIGN_FLAT_FEE_EUR, STANDARD_BRAND_FEE_RATE } from '@/app/lib/platform-pricing';
import { VIDEO_PRICE_EUR } from '@/app/lib/production-offer';
import ProductionInquiry from './ProductionInquiry';

type Surface = 'home' | 'brands' | 'preise';

export default function BrandOffers({ surface }: { surface: Surface }) {
  const selfServiceHref = { home: '#schnell-brief', brands: '#search', preise: '/brands/ugc-creator-finden' }[surface];
  return (
    <section aria-label="Angebote für Marken" className="grid gap-5 md:grid-cols-2">
      <article className="flex flex-col rounded-[20px] border border-[#DCE2EA] bg-white p-6 text-[#202124] sm:p-8">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#06458F]">
          <Search size={18} aria-hidden="true" /> Self-Service
        </div>
        <h2 className="mt-4 font-display text-3xl font-bold tracking-tight">Selbst organisieren</h2>
        <p className="mt-2 text-sm">
          Fixpreis-Video <strong className="text-xl">0 € Fee</strong> · Views, Retainer &amp; Affiliate{' '}
          <strong>{CAMPAIGN_FLAT_FEE_EUR} €</strong> bis 1.000 €, danach{' '}
          <strong>{STANDARD_BRAND_FEE_RATE * 100} %</strong>
        </p>
        <p className="mt-5 leading-6 text-[#5C6470]">
          Du wählst Creator aus, schreibst das Briefing und nimmst die Videos selbst ab.
        </p>
        <ul className="mb-6 mt-4 space-y-2 text-sm leading-5">
          {[
            'Einzelvideos & Pakete zum Festpreis ohne Affiliate: 0 % Plattformgebühr (Direktvermittlung)',
            'Pay-per-View, Hybrid, Retainer, Affiliate & Barter (0 % für Creator)',
            'Kein Abo · ungenutztes Creator-Budget 100 % zurück',
          ].map(item => (
            <li key={item} className="flex gap-2"><Check aria-hidden="true" size={17} className="mt-0.5 shrink-0 text-[#06458F]" />{item}</li>
          ))}
        </ul>
        <Link href={selfServiceHref} className="mt-auto inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#DCE2EA] px-4 text-sm font-semibold text-[#06458F] hover:bg-[#EBF2FA]">
          {surface === 'home' ? 'Kampagne planen' : 'Creator finden'} <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </article>
      <article id="videopakete" className="flex scroll-mt-24 flex-col rounded-[20px] bg-void p-6 text-white sm:p-8">
        <div className="flex items-center gap-2 text-sm font-semibold text-blue-100">
          <Clapperboard size={18} aria-hidden="true" /> Mit dem Team von famefact
        </div>
        <h2 className="mt-4 font-display text-3xl font-bold tracking-tight text-white">Produzieren lassen</h2>
        <p className="mt-2 text-sm">Ab <strong className="text-xl">{VIDEO_PRICE_EUR} €</strong> netto pro Video</p>
        <p className="mt-5 leading-6 text-blue-50">
          Du zeigst uns dein Produkt. Wir wählen passende Creator aus und liefern dir das fertige Werbevideo.
        </p>
        <ul className="mb-6 mt-4 space-y-2 text-sm leading-5">
          {['Briefing, Konzept und Einstieg ins Video', 'Dreh, Schnitt und Qualitätskontrolle', 'Eine Korrekturrunde und 90 Tage Nutzungsrechte für bezahlte Anzeigen'].map(item => (
            <li key={item} className="flex gap-2"><Check aria-hidden="true" size={17} className="mt-0.5 shrink-0 text-blue-200" />{item}</li>
          ))}
        </ul>
        <ProductionInquiry surface={surface} />
      </article>
    </section>
  );
}
