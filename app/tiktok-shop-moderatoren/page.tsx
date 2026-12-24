import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  CalendarClock,
  Check,
  FileCheck2,
  Radio,
  ShieldCheck,
  Store,
  Users,
} from 'lucide-react';
import { pageMetadata } from '@/utils/seo-metadata';
import BreadcrumbSchema from '@/app/components/BreadcrumbSchema';
import FAQSchema from '@/app/components/FAQSchema';
import JsonLdScript from '@/app/wissen/[slug]/JsonLdScript';
import SearchBox from '@/app/components/SearchBox';
import TrustElements from '@/app/components/TrustElements';
import FloFounderCard from '@/app/components/home/FloFounderCard';

export const revalidate = 600;

export const metadata: Metadata = pageMetadata({
  path: '/tiktok-shop-moderatoren',
  title: 'TikTok Shop Live-Moderatoren & Hosts in DACH buchen',
  description:
    'Buche erfahrene TikTok Shop Live-Moderatoren und Live-Shopping-Hosts in Deutschland, Österreich und der Schweiz. Remote aus dem Home-Studio oder vor Ort, nach Stundensatz, Retainer oder Hybrid — kein Abo, 0 % Plattformgebühr für Creator.',
});

const LIVE_HOST_STEPS = [
  {
    step: '01',
    icon: Users,
    title: 'Hosts nach Nische & Setup filtern',
    description:
      'Suche gezielt nach buchbaren TikTok Shop Live-Moderatoren in DACH. Prüfe Stundensatz, Remote- oder Studio-Verfügbarkeit, Sprachen und Showreel direkt im Steckbrief.',
  },
  {
    step: '02',
    icon: FileCheck2,
    title: 'Briefing, Produkte & Run-of-Show',
    description:
      'Sende Produktmuster, Kernargumente, Rabatt-Codes und geplante Live-Zeiten. Dein Host bereitet Hooks, Produktdemos und Einwandbehandlung für den Chat vor.',
  },
  {
    step: '03',
    icon: Radio,
    title: 'Live-Shopping auf deinem TikTok Shop',
    description:
      'Der Host geht im geplanten Slot live, präsentiert deine Produkte glaubwürdig, reagiert in Echtzeit auf Fragen im Chat und lenkt gezielt auf Produkt-Pins und Bundles.',
  },
  {
    step: '04',
    icon: ShieldCheck,
    title: 'Sauber abrechnen & Schichten skalieren',
    description:
      'Teste erst einzelne Schichten und baue erfolgreiche Hosts direkt zum festen Wochen- oder Monats-Retainer aus. Abgesicherte Abrechnung über dein Marken-Konto.',
  },
] as const;

const LIVE_HOST_USE_CASES = [
  {
    title: 'Beauty, Skincare & Kosmetik',
    copy: 'Live-Anwendung, Textur-Check, Vorher-Nachher-Fragen und direkte Hauttyp-Beratung sorgen im TikTok-Shop-Live für besonders starke Kaufimpulse.',
  },
  {
    title: 'Mode, Schmuck & Accessoires',
    copy: 'Anproben live vor der Kamera, Passform-Checks und limitierte Live-Bundles senken Retouren und erhöhen die Verweildauer im Stream.',
  },
  {
    title: 'Food, Supplements & Gadgets',
    copy: 'Live-Tastings, Unboxings und echte Produktdemos im Alltag zeigen in wenigen Minuten mehr Überzeugungskraft als klassische Produktbilder.',
  },
] as const;

const LIVE_HOST_NICHES = [
  'Beauty & Skincare',
  'Mode & Accessoires',
  'Food & Supplements',
  'Tech & Gadgets',
  'Home & Living',
  'Haustiere & Alltag',
] as const;

const TIKTOK_SHOP_BRAND_FAQS = [
  {
    question: 'Was kostet ein TikTok Shop Live-Moderator in Deutschland?',
    answer:
      'Im DACH-Raum liegen erfahrene Freelance-Live-Hosts typischerweise zwischen 35 und 75 Euro pro Live-Stunde (inklusive kurzer Vorbereitung) oder arbeiten auf Monats-Retainer-Basis für feste wöchentliche Slots. Viele Hosts sind zusätzlich offen für Hybrid-Modelle aus Grundhonorar plus Umsatz-Provision (GMV-Bonus).',
  },
  {
    question: 'Moderieren die Hosts remote aus dem Home-Studio oder bei uns vor Ort?',
    answer:
      'Beides ist möglich. Im Creator-Steckbrief siehst du auf einen Blick, ob ein Host Remote aus dem eigenen Home-Studio mit Licht und Mikrofon moderiert, vor Ort im Marken- oder Agenturstudio verfügbar ist oder beides anbietet.',
  },
  {
    question: 'Worin liegt der Unterschied zu klassischen UGC-Videos?',
    answer:
      'Klassische UGC-Videos werden vorab gedreht und als organische Clips oder Paid Ads ausgespielt. Ein TikTok Shop Live-Moderator verkauft deine Produkte dagegen in Echtzeit im Livestream, reagiert live auf Chat-Fragen und begleitet Produkt-Pins, Flash-Deals und Launch-Events. Viele Creator auf UGC VZ kombinieren beides.',
  },
  {
    question: 'Welche Gebühren fallen für Marken und Moderatoren bei UGC VZ an?',
    answer:
      'Dein Marken-Konto ist kostenlos und ohne Monatsabo. Im Self-Serve sind 15 % Servicegebühr transparent im Kampagnenbudget enthalten. Creator und Live-Moderatoren zahlen 0 % Plattformgebühr und erhalten 100 % ihrer vereinbarten Vergütung.',
  },
  {
    question: 'Können wir den TikTok Shop Live-Betrieb auch komplett betreut abgeben?',
    answer:
      'Ja. Über unser Managed-Live-Team von famefact in Berlin übernehmen wir auf Wunsch Host-Casting, Schichtplanung, Skripting, Produkt-Briefings, laufende Live-Optimierung und auf Wunsch auch den Studio-Betrieb.',
  },
];

export default function TikTokShopModeratorenPage() {
  const serviceSchema = {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: 'UGC VZ TikTok Shop Live-Moderatoren & Hosts DACH',
    description:
      'Verzeichnis und Buchungsplattform für TikTok Shop Live-Moderatoren und Live-Shopping-Hosts in Deutschland, Österreich und der Schweiz — Remote, im Studio oder als Managed Live-Programm.',
    provider: { '@type': 'Organization', '@id': 'https://ugc-vz.de/#organization' },
    areaServed: ['DE', 'AT', 'CH'],
    serviceType: 'TikTok Shop Live-Shopping Host & Moderator Marketplace',
  };

  return (
    <div className="min-h-screen bg-white text-[#202124]">
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: 'https://ugc-vz.de' },
          { name: 'TikTok Shop Live-Moderatoren', url: 'https://ugc-vz.de/tiktok-shop-moderatoren' },
        ]}
      />
      <JsonLdScript data={serviceSchema} />
      <FAQSchema faqItems={TIKTOK_SHOP_BRAND_FAQS} />

      {/* 1. Hero + Live-Shopping Buchungs-Steckkarte */}
      <section
        aria-labelledby="tiktok-shop-hero-title"
        className="home-hero border-b border-[#DCE2EA] px-5 py-12 sm:px-8 sm:py-20"
      >
        <div className="mx-auto grid max-w-[1200px] items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-7">
            <p className="inline-flex items-center gap-2 rounded-full border border-[#F2072A]/30 bg-white px-3.5 py-1 text-xs font-bold text-[#C90522]">
              <span className="h-2 w-2 rounded-full bg-[#F2072A] animate-pulse" aria-hidden="true" />
              <span>UGC VZ Live-Shopping · TikTok Shop Hosts in DACH</span>
            </p>
            <h1
              id="tiktok-shop-hero-title"
              className="mt-4 font-display text-[38px] font-extrabold leading-[1.05] tracking-[-0.03em] text-[#202124] sm:text-5xl lg:text-[54px]"
            >
              TikTok Shop Live-Moderatoren für echte Verkäufe<span className="text-[#F2072A]">.</span>
            </h1>
            <p className="mt-5 text-base leading-7 text-[#5C6470] sm:text-lg">
              Finde kamerasichere, schlagfertige Live-Hosts für deinen TikTok Shop in Deutschland, Österreich und der Schweiz. Direkt buchbar für Produkt-Livestreams, Flash-Deals und laufende Wochen-Schichten — remote aus dem Home-Studio oder vor Ort.
            </p>

            <ul className="mt-6 space-y-2.5 text-sm font-medium text-[#202124]">
              {[
                'Gezielter Host-Filter nach Remote/Studio, Stundensatz, Nische & Showreel',
                'Flexibel buchbar: Einzel-Schicht, Monats-Retainer oder Fixum + GMV-Bonus',
                'Kostenloses Marken-Konto ohne Abo — 0 % Plattformgebühr für Creator & Hosts',
                'Optional voll betreut: Managed TikTok Shop Live-Betrieb über unser Team in Berlin',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#EBF2FA] text-[#06458F]">
                    <Check size={13} strokeWidth={2.75} aria-hidden="true" />
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/brand?tab=signup"
                className="btn-press inline-flex min-h-[50px] items-center gap-2 rounded-[10px] bg-[#06458F] px-6 text-sm font-bold text-white shadow-[0_6px_18px_rgba(6,69,143,0.24)] hover:bg-[#053673]"
              >
                <span>Live-Host-Kampagne anlegen</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link
                href="/creator/tiktok-shop-moderator"
                className="inline-flex min-h-[50px] items-center gap-2 rounded-[10px] border border-[#F2072A]/40 bg-white px-5 text-sm font-semibold text-[#C90522] hover:border-[#F2072A] hover:bg-[#FFF5F6]"
              >
                <Radio size={15} aria-hidden="true" />
                <span>Als Live-Moderator eintragen</span>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-[20px] border border-[#DCE2EA] bg-white shadow-card">
              <div className="flex items-center justify-between bg-[#062A59] px-5 py-3.5 text-white">
                <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em]">
                  <span className="h-2 w-2 rounded-full bg-[#F2072A]" aria-hidden="true" />
                  LIVE · Host-Pool DACH
                </span>
                <span className="font-mono text-xs text-white/80">DE · AT · CH</span>
              </div>
              <div className="space-y-4 p-6">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-[12px] border border-[#DCE2EA] bg-[#F5F7FA] p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5C6470]">
                      Typischer Stundensatz
                    </p>
                    <p className="mt-1 font-mono text-lg font-extrabold text-[#202124]">
                      35 – 75 €
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#5C6470]">pro Live-Stunde (zzgl. optional GMV)</p>
                  </div>
                  <div className="rounded-[12px] border border-[#DCE2EA] bg-[#F5F7FA] p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5C6470]">
                      Setup &amp; Einsatz
                    </p>
                    <p className="mt-1 font-display text-lg font-extrabold text-[#06458F]">
                      Remote &amp; Studio
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#5C6470]">Home-Studio oder vor Ort</p>
                  </div>
                </div>

                <div className="rounded-[12px] border border-[#DCE2EA] bg-[#F5F7FA] p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5C6470]">
                    Gefragte Live-Shopping-Kategorien
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {LIVE_HOST_NICHES.map((niche) => (
                      <span
                        key={niche}
                        className="rounded-full border border-[#DCE2EA] bg-white px-2.5 py-0.5 text-xs font-semibold text-[#202124]"
                      >
                        {niche}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-[12px] border border-[#06458F]/20 bg-[#EBF2FA] px-4 py-3 text-xs text-[#202124]">
                  <span className="inline-flex items-center gap-2 font-semibold text-[#06458F]">
                    <Store className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Auch für TikTok Shop Partner (TSPs) &amp; Agenturen
                  </span>
                </div>

                <a
                  href="#live-host-search"
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[10px] border border-[#06458F] bg-white px-4 text-sm font-bold text-[#06458F] hover:bg-[#06458F] hover:text-white"
                >
                  <span>Direkt nach Live-Hosts suchen</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Vertrauensleiste */}
      <TrustElements compact />

      {/* 3. So buchst du deinen TikTok Shop Live-Host */}
      <section aria-labelledby="live-host-how-title" className="bg-white px-5 py-16 sm:px-8 sm:py-24">
        <div className="mx-auto max-w-[1200px]">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold text-[#06458F]">So läuft eine Live-Host-Buchung</p>
            <h2
              id="live-host-how-title"
              className="mt-1 font-display text-3xl font-bold tracking-[-0.02em] text-[#202124] sm:text-4xl"
            >
              Vom Briefing zum ersten verkaufsstarken Livestream
            </h2>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {LIVE_HOST_STEPS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="flex flex-col rounded-[16px] border border-[#DCE2EA] bg-[#F5F7FA] p-6"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#DCE2EA] bg-white text-[#06458F]">
                      <Icon size={19} aria-hidden="true" />
                    </span>
                    <span className="font-mono text-xs font-bold text-[#F2072A]">{item.step}</span>
                  </div>
                  <h3 className="mt-5 font-display text-lg font-bold text-[#202124]">{item.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-[#5C6470]">{item.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. Drei Buchungsmodelle für Marken & TSPs */}
      <section
        aria-labelledby="live-host-tiers-title"
        className="border-y border-[#DCE2EA] bg-[#F5F7FA] px-5 py-16 sm:px-8 sm:py-20"
      >
        <div className="mx-auto max-w-[1200px]">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold text-[#06458F]">Flexible Buchungsmodelle</p>
            <h2
              id="live-host-tiers-title"
              className="mt-1 font-display text-3xl font-bold tracking-[-0.02em] text-[#202124] sm:text-4xl"
            >
              Einzel-Schicht, Monats-Retainer oder voll betreuter Live-Betrieb
            </h2>
          </div>

          <div className="mt-8 grid gap-6 lg:grid-cols-3">
            <div className="flex flex-col justify-between rounded-[20px] border border-[#DCE2EA] bg-white p-7 shadow-card">
              <div>
                <span className="inline-block rounded-full bg-[#EBF2FA] px-3 py-1 font-mono text-xs font-bold text-[#06458F]">
                  Self-Serve · Stunden &amp; Schichten
                </span>
                <h3 className="mt-4 font-display text-2xl font-bold text-[#202124]">
                  Einzelne Live-Schichten testen
                </h3>
                <p className="mt-2 text-sm leading-6 text-[#5C6470]">
                  Ideal für Produkt-Launches, Aktionstage oder erste TikTok-Shop-Tests. Buche 2 bis 4 Stunden Live-Moderation ohne langfristige Bindung.
                </p>
                <ul className="mt-5 space-y-2 text-sm text-[#202124]">
                  <li className="flex items-center gap-2">
                    <Check size={15} className="shrink-0 text-[#06458F]" /> Kein Abo, kein Mindestumsatz
                  </li>
                  <li className="flex items-center gap-2">
                    <Check size={15} className="shrink-0 text-[#06458F]" /> 15 % Servicegebühr transparent im Budget
                  </li>
                  <li className="flex items-center gap-2">
                    <Check size={15} className="shrink-0 text-[#06458F]" /> Direkte Auswahl nach Showreel &amp; Stundensatz
                  </li>
                </ul>
              </div>
              <Link
                href="/brand?tab=signup"
                className="mt-6 inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#06458F] px-5 text-sm font-bold text-white hover:bg-[#053673]"
              >
                <span>Marken-Konto anlegen</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>

            <div className="flex flex-col justify-between rounded-[20px] border border-[#DCE2EA] bg-white p-7 shadow-card">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EBF2FA] px-3 py-1 font-mono text-xs font-bold text-[#06458F]">
                  <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                  Wachstum · Retainer &amp; Hybrid
                </span>
                <h3 className="mt-4 font-display text-2xl font-bold text-[#202124]">
                  Feste Wochen-Slots &amp; GMV-Bonus
                </h3>
                <p className="mt-2 text-sm leading-6 text-[#5C6470]">
                  Für Marken mit regelmäßigem Live-Kalender: Arbeite mit 1 bis 3 festen Stamm-Hosts pro Woche und kombiniere ein klares Fixum mit optionalem Umsatz-Bonus.
                </p>
                <ul className="mt-5 space-y-2 text-sm text-[#202124]">
                  <li className="flex items-center gap-2">
                    <Check size={15} className="shrink-0 text-[#06458F]" /> Wiederkehrende Gesichter für deine Community
                  </li>
                  <li className="flex items-center gap-2">
                    <Check size={15} className="shrink-0 text-[#06458F]" /> Kombinierbar mit Pay-per-View-Clips auf TikTok
                  </li>
                  <li className="flex items-center gap-2">
                    <Check size={15} className="shrink-0 text-[#06458F]" /> 0 % Plattformgebühr für deine Hosts
                  </li>
                </ul>
              </div>
              <Link
                href="/brand?tab=signup"
                className="mt-6 inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[#06458F] bg-white px-5 text-sm font-bold text-[#06458F] hover:bg-[#EBF2FA]"
              >
                <span>Retainer-Briefing starten</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>

            <div className="flex flex-col justify-between rounded-[20px] border-2 border-[#D10523]/35 bg-white p-7 shadow-card">
              <div>
                <span className="inline-block rounded-full bg-[#FDECEF] px-3 py-1 font-mono text-xs font-bold text-[#C90522]">
                  Managed Live · famefact Berlin
                </span>
                <h3 className="mt-4 font-display text-2xl font-bold text-[#202124]">
                  Komplett betreuter TikTok Shop Live-Betrieb
                </h3>
                <p className="mt-2 text-sm leading-6 text-[#5C6470]">
                  Kein internes Live-Team? Unser Berliner Team übernimmt Host-Casting, Schichtplan, Skripting, Produkt-Regie und laufende Optimierung für deinen TikTok Shop.
                </p>
                <ul className="mt-5 space-y-2 text-sm text-[#202124]">
                  <li className="flex items-center gap-2">
                    <Check size={15} className="shrink-0 text-[#F2072A]" /> Kuratierte Host-Shortlist &amp; Backup-Pool
                  </li>
                  <li className="flex items-center gap-2">
                    <Check size={15} className="shrink-0 text-[#F2072A]" /> Run-of-Show, Angebots-Dramaturgie &amp; Reporting
                  </li>
                  <li className="flex items-center gap-2">
                    <Check size={15} className="shrink-0 text-[#F2072A]" /> Fester Ansprechpartner in Berlin (Florian Runge)
                  </li>
                </ul>
              </div>
              <Link
                href="/contact?topic=tiktok-shop-live"
                className="mt-6 inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#D10523] px-5 text-sm font-bold text-white hover:bg-[#B0041D]"
              >
                <span>Managed Live-Setup anfragen</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {LIVE_HOST_USE_CASES.map((uc) => (
              <div key={uc.title} className="rounded-[14px] border border-[#DCE2EA] bg-white p-5">
                <h3 className="font-display text-base font-bold text-[#202124]">{uc.title}</h3>
                <p className="mt-1.5 text-xs leading-5 text-[#5C6470]">{uc.copy}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Eingebettete Live-Host-Suche */}
      <section
        id="live-host-search"
        aria-labelledby="live-host-search-title"
        className="scroll-mt-20 bg-white px-5 py-16 sm:px-8 sm:py-24"
      >
        <div className="mx-auto max-w-[1200px]">
          <div className="mb-6 max-w-2xl">
            <p className="text-sm font-semibold text-[#C90522]">Host-Verzeichnis live durchsuchen</p>
            <h2
              id="live-host-search-title"
              className="mt-1 font-display text-3xl font-bold tracking-[-0.02em] text-[#202124] sm:text-4xl"
            >
              Passende TikTok Shop Live-Moderatoren finden
            </h2>
            <p className="mt-2 text-sm leading-6 text-[#5C6470] sm:text-base">
              Der Filter „TikTok Shop Live-Host“ und das Netzwerk „TikTok“ sind bereits vorausgewählt. Beschreibe dein Produkt, deine Nische (z. B. Beauty, Gadgets, Mode) oder deine Wunschstadt — oder schalte den Filter aus, um alle TikTok-Creator zu durchsuchen.
            </p>
          </div>

          <div className="rounded-[18px] border border-[#DCE2EA] bg-[#F5F7FA]/80 p-4 shadow-card sm:p-8">
            <SearchBox
              initialQuery="TikTok Shop Live-Moderator für Produkt-Livestreams in DACH"
              initialPlatform="tiktok"
              initialTikTokShopModeratorOnly
              showFeatured
              hideNicheChips
            />
          </div>
        </div>
      </section>

      {/* 6. Creator / Live-Host Supply CTA Band */}
      <section
        aria-labelledby="live-host-creator-band-title"
        className="border-y-2 border-[#F2072A]/80 bg-[#062A59] px-5 py-16 text-white sm:px-8"
      >
        <div className="mx-auto flex max-w-[1200px] flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-1.5 rounded-[6px] bg-[#D10523] px-3 py-1 text-xs font-bold uppercase tracking-[0.14em] text-white">
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              Für Live-Moderatoren &amp; Creator
            </p>
            <h2 id="live-host-creator-band-title" className="mt-3 font-display text-3xl font-bold sm:text-4xl">
              Du bist kamerasicher und liebst Live-Formate? Lass dich als TikTok Shop Host buchen.
            </h2>
            <p className="mt-3 text-sm leading-6 text-white/85 sm:text-base">
              Lege deinen eigenen Stundensatz fest, gib Remote oder Studio an und verlinke optional ein kurzes Showreel. Auch ohne riesige eigene Followerzahl suchen Marken genau deine Präsenz — bei 0 % Plattformgebühr für Creator.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/creator/tiktok-shop-moderator"
              className="btn-press inline-flex min-h-[48px] items-center gap-2 rounded-[10px] bg-white px-6 text-sm font-bold text-[#06458F] hover:bg-[#F5F7FA]"
            >
              <span>Alle Infos für Live-Hosts</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
            <Link
              href="/konto"
              className="inline-flex min-h-[48px] items-center rounded-[10px] border border-white/35 px-5 text-sm font-semibold text-white hover:border-white hover:bg-white/10"
            >
              Im Creator-Konto aktivieren
            </Link>
          </div>
        </div>
      </section>

      {/* 7. Direkter Ansprechpartner Florian Runge */}
      <FloFounderCard />

      {/* 8. FAQs */}
      <section aria-labelledby="live-host-faq-title" className="bg-[#F5F7FA] px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-[760px]">
          <h2 id="live-host-faq-title" className="text-center font-display text-3xl font-bold text-[#202124]">
            Häufige Fragen zu TikTok Shop Live-Moderatoren
          </h2>
          <div className="mt-8 space-y-3">
            {TIKTOK_SHOP_BRAND_FAQS.map((item, idx) => (
              <details
                key={item.question}
                open={idx === 0}
                className="group rounded-[14px] border border-[#DCE2EA] bg-white px-5 sm:px-6"
              >
                <summary className="flex min-h-[58px] cursor-pointer list-none items-center justify-between gap-4 py-3 font-display text-base font-semibold text-[#202124] [&::-webkit-details-marker]:hidden">
                  <span>{item.question}</span>
                  <span
                    className="shrink-0 text-xl text-[#5C6470] transition-transform group-open:rotate-45"
                    aria-hidden="true"
                  >
                    +
                  </span>
                </summary>
                <p className="pb-5 text-sm leading-6 text-[#5C6470]">{item.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
