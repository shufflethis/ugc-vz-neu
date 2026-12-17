import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  BriefcaseBusiness,
  Check,
  FileCheck2,
  Link2,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { pageMetadata } from '@/utils/seo-metadata';
import BreadcrumbSchema from '@/app/components/BreadcrumbSchema';
import FAQSchema from '@/app/components/FAQSchema';
import JsonLdScript from '@/app/wissen/[slug]/JsonLdScript';
import SearchBox from '@/app/components/SearchBox';
import TrustElements from '@/app/components/TrustElements';
import FloFounderCard from '@/app/components/home/FloFounderCard';
import B2bRoiCalculator from './B2bRoiCalculator';

export const revalidate = 600;

export const metadata: Metadata = pageMetadata({
  path: '/b2b',
  title: 'B2B LinkedIn Creator in DACH: Fachposts zum Festpreis buchen',
  description:
    'Buche echte B2B LinkedIn Creator, Founder und Branchen-Experten in DACH zum transparenten Festpreis. Entwurfs-Freigabe vor Posting, eigenes Klick-Tracking pro Creator, kein Abo, 0 % Gebühr für Creator.',
});

const B2B_STEPS = [
  {
    step: '01',
    icon: Users,
    title: 'ICP & Fach-Creator matchen',
    description:
      'Beschreibe Zielgruppe, Branche und Produkt im 5-Step-Wizard oder per Sprache. Filtere gezielt nach LinkedIn-Profilen, B2B-Rolle und ICP.',
  },
  {
    step: '02',
    icon: FileCheck2,
    title: 'Entwurf vor Posting freigeben',
    description:
      'Creator schreiben den Fachbeitrag in ihrer eigenen, glaubwürdigen Stimme. Du prüfst und gibst den Entwurf in deinem Marken-Konto frei, bevor etwas live geht.',
  },
  {
    step: '03',
    icon: Link2,
    title: 'Posting & eigener Tracking-Link',
    description:
      'Der Beitrag erscheint direkt auf dem persönlichen LinkedIn-Profil des Creators. Jeder Creator erhält einen eigenen Tracking-Link, damit du siehst, welche Klicks von welchem Beitrag kommen.',
  },
  {
    step: '04',
    icon: ShieldCheck,
    title: 'Abgesicherte Auszahlung',
    description:
      'Dein Budget liegt geschützt in deinem Marken-Konto. Die Auszahlung erfolgt nach geprüfter Veröffentlichung. Creator zahlen 0 % Plattformgebühr.',
  },
] as const;

const B2B_USE_CASES = [
  {
    title: 'B2B SaaS & KI-Tools',
    copy: 'Erreiche Product-, RevOps-, Marketing- und IT-Entscheider dort, wo klassische Ad-Blocker und Banner-Blindheit greifen.',
  },
  {
    title: 'Beratung, Agenturen & FinTech',
    copy: 'Baue über glaubwürdige Fachstimmen, Founder und Operatoren schneller Vertrauen für erklärungsbedürftige Leistungen auf.',
  },
  {
    title: 'Event-, Report- & Webinar-Launches',
    copy: 'Bündele 4 bis 10 LinkedIn-Stimmen in einer Launch-Woche für messbare Anmeldungen über individuelle Tracking-Links.',
  },
] as const;

const B2B_FAQS = [
  {
    question: 'Wie unterscheiden sich B2B LinkedIn Creator von klassischen UGC Creatorn?',
    answer:
      'B2B LinkedIn Creator sind Founder, Operatoren, Berater und Branchen-Experten mit gewachsener Entscheider-Reichweite auf LinkedIn. Statt reiner Produktvideos entstehen glaubwürdige Fachposts, Carousels oder Kurzvideos auf persönlichen Profilen.',
  },
  {
    question: 'Was kostet eine B2B LinkedIn Kampagne auf UGC VZ?',
    answer:
      'Dein Marken-Konto ist kostenlos und ohne Abo. Im Self-Serve zahlst du transparente Festpreise pro Post (typisch 400 bis 2.000 Euro je nach Reichweite und Fach-Tiefe), inklusive 15 % Servicegebühr im Budget. Creator zahlen 0 %.',
  },
  {
    question: 'Kann ich LinkedIn-Beiträge vor der Veröffentlichung prüfen?',
    answer:
      'Ja. Jede B2B-Kampagne arbeitet mit einer klaren Checkliste und Entwurfs-Freigabe im Marken-Konto, bevor der Beitrag auf LinkedIn live geht.',
  },
  {
    question: 'Wie werden Klicks und Leads pro Creator gemessen?',
    answer:
      'Jeder ausgewählte Creator erhält im Marken-Konto automatisch seinen eigenen Tracking-Link. So siehst du live im Kampagnen-Dashboard, welcher Beitrag echte Klicks und Anfragen liefert.',
  },
];

export default function B2bLinkedinCreatorsPage() {
  const serviceSchema = {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: 'UGC VZ B2B LinkedIn Creator Plattform',
    description:
      'Marktplatz für B2B LinkedIn Creator in DACH mit Festpreisen pro Post, Entwurfs-Freigabe und Klick-Tracking über ugc-vz.de/r/CODE.',
    provider: { '@type': 'Organization', '@id': 'https://ugc-vz.de/#organization' },
    areaServed: ['DE', 'AT', 'CH'],
    serviceType: 'B2B Influencer & Creator Marketing Platform',
  };

  return (
    <div className="min-h-screen bg-white text-[#202124]">
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: 'https://ugc-vz.de' },
          { name: 'B2B LinkedIn Creator', url: 'https://ugc-vz.de/b2b' },
        ]}
      />
      <JsonLdScript data={serviceSchema} />
      <FAQSchema faqItems={B2B_FAQS} />

      {/* 1. Hero + Interaktiver B2B ROI-Rechner */}
      <section aria-labelledby="b2b-hero-title" className="home-hero border-b border-[#DCE2EA] px-5 py-12 sm:px-8 sm:py-20">
        <div className="mx-auto grid max-w-[1200px] items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-6">
            <p className="inline-flex items-center gap-2 rounded-full border border-[#06458F]/25 bg-white px-3.5 py-1 text-xs font-bold text-[#06458F]">
              <span className="h-2 w-2 rounded-full bg-[#F2072A]" aria-hidden="true" />
              <span>UGC VZ B2B · LinkedIn Creator in DACH</span>
            </p>
            <h1
              id="b2b-hero-title"
              className="mt-4 font-display text-[38px] font-extrabold leading-[1.05] tracking-[-0.03em] text-[#202124] sm:text-5xl lg:text-[56px]"
            >
              B2B LinkedIn Creator statt kalter Ads<span className="text-[#F2072A]">.</span>
            </h1>
            <p className="mt-5 text-base leading-7 text-[#5C6470] sm:text-lg">
              Erreiche echte B2B-Entscheider über die persönlichen LinkedIn-Profile von Foundern, Beratern und Branchen-Experten. Feste Preise pro Post, Entwurfs-Freigabe vor Livegang und direktes Klick-Tracking im Marken-Konto.
            </p>

            <ul className="mt-6 space-y-2.5 text-sm font-medium text-[#202124]">
              {[
                'Transparente Festpreise pro LinkedIn-Post, kein Abo',
                'Entwurfs-Freigabe & klare Checkliste vor Veröffentlichung',
                'Eigener Tracking-Link pro Creator, damit du siehst, welche Klicks von welchem Beitrag kommen',
                'Self-Serve im Marken-Konto oder komplett betreut mit unserem Team in Berlin',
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
                <span>B2B-Kampagne anlegen</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link
                href="/creator#creator-form"
                className="inline-flex min-h-[50px] items-center gap-2 rounded-[10px] border border-[#F2072A]/40 bg-white px-5 text-sm font-semibold text-[#C90522] hover:border-[#F2072A] hover:bg-[#FFF5F6]"
              >
                <BriefcaseBusiness size={15} aria-hidden="true" />
                <span>Als B2B-Creator eintragen</span>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <B2bRoiCalculator />
          </div>
        </div>
      </section>

      {/* 2. Vertrauensleiste */}
      <TrustElements compact />

      {/* 3. So läuft eine B2B LinkedIn Kampagne */}
      <section aria-labelledby="b2b-how-title" className="bg-white px-5 py-16 sm:px-8 sm:py-24">
        <div className="mx-auto max-w-[1200px]">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold text-[#06458F]">So läuft eine B2B-Kampagne</p>
            <h2
              id="b2b-how-title"
              className="mt-1 font-display text-3xl font-bold tracking-[-0.02em] text-[#202124] sm:text-4xl"
            >
              Vom Briefing zum freigegebenen LinkedIn-Post
            </h2>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {B2B_STEPS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="flex flex-col rounded-[16px] border border-[#DCE2EA] bg-[#F5F7FA] p-6"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-[#06458F] border border-[#DCE2EA]">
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

      {/* 4. Self-Serve vs. Managed B2B-Programm */}
      <section aria-labelledby="b2b-tiers-title" className="border-y border-[#DCE2EA] bg-[#F5F7FA] px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-[1200px]">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold text-[#06458F]">Zwei Wege für B2B-Teams</p>
            <h2
              id="b2b-tiers-title"
              className="mt-1 font-display text-3xl font-bold tracking-[-0.02em] text-[#202124] sm:text-4xl"
            >
              Self-Serve ohne Abo oder voll betreut
            </h2>
          </div>

          <div className="mt-8 grid gap-6 lg:grid-cols-2">
            <div className="flex flex-col justify-between rounded-[20px] border border-[#DCE2EA] bg-white p-7 shadow-card">
              <div>
                <span className="inline-block rounded-full bg-[#EBF2FA] px-3 py-1 font-mono text-xs font-bold text-[#06458F]">
                  Self-Serve · 0 € / Monat
                </span>
                <h3 className="mt-4 font-display text-2xl font-bold text-[#202124]">
                  Direkt im Marken-Konto buchen
                </h3>
                <p className="mt-2 text-sm leading-6 text-[#5C6470]">
                  Ideal für SaaS- und Marketing-Teams, die schnell erste LinkedIn-Creator testen wollen. Du lädst Budget ins Marken-Konto, wählst die B2B-LinkedIn-Vorlage und gibst Beiträge direkt frei.
                </p>
                <ul className="mt-5 space-y-2 text-sm text-[#202124]">
                  <li className="flex items-center gap-2"><Check size={15} className="text-[#06458F]" /> Kein Monatsabo, kein Mindestbudget</li>
                  <li className="flex items-center gap-2"><Check size={15} className="text-[#06458F]" /> 15 % Servicegebühr transparent im Budget enthalten</li>
                  <li className="flex items-center gap-2"><Check size={15} className="text-[#06458F]" /> Persönliche Tracking-Links pro Creator &amp; Live-Report</li>
                </ul>
              </div>
              <Link
                href="/brand?tab=signup"
                className="mt-6 inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#06458F] px-5 text-sm font-bold text-white hover:bg-[#053673]"
              >
                <span>Kostenloses Marken-Konto anlegen</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>

            <div className="flex flex-col justify-between rounded-[20px] border-2 border-[#06458F]/30 bg-white p-7 shadow-card">
              <div>
                <span className="inline-block rounded-full bg-[#FDECEF] px-3 py-1 font-mono text-xs font-bold text-[#C90522]">
                  Managed B2B · famefact Berlin
                </span>
                <h3 className="mt-4 font-display text-2xl font-bold text-[#202124]">
                  Laufendes B2B-Creator-Programm
                </h3>
                <p className="mt-2 text-sm leading-6 text-[#5C6470]">
                  Für B2B-Teams mit laufendem Pipeline-Ziel: Unser Team übernimmt ICP-Research, Creator-Akquise, Briefing-Redaktion, Freigabe-Steuerung und monatliches Executive-Reporting.
                </p>
                <ul className="mt-5 space-y-2 text-sm text-[#202124]">
                  <li className="flex items-center gap-2"><Check size={15} className="text-[#F2072A]" /> Kuratierte Shortlist aus passenden DACH-Fachstimmen</li>
                  <li className="flex items-center gap-2"><Check size={15} className="text-[#F2072A]" /> Redaktionelle Begleitung &amp; Qualitätsprüfung vor Posting</li>
                  <li className="flex items-center gap-2"><Check size={15} className="text-[#F2072A]" /> Fester Ansprechpartner in Berlin (Florian Runge)</li>
                </ul>
              </div>
              <Link
                href="/contact?topic=b2b-managed"
                className="mt-6 inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[#06458F] bg-[#EBF2FA] px-5 text-sm font-bold text-[#06458F] hover:bg-[#06458F] hover:text-white"
              >
                <span>Managed B2B-Setup anfragen</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {B2B_USE_CASES.map((uc) => (
              <div key={uc.title} className="rounded-[14px] border border-[#DCE2EA] bg-white p-5">
                <h3 className="font-display text-base font-bold text-[#202124]">{uc.title}</h3>
                <p className="mt-1.5 text-xs leading-5 text-[#5C6470]">{uc.copy}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5. B2B LinkedIn Creator Suche */}
      <section id="b2b-search" aria-labelledby="b2b-search-title" className="scroll-mt-20 bg-white px-5 py-16 sm:px-8 sm:py-24">
        <div className="mx-auto max-w-[1200px]">
          <div className="mb-6 max-w-2xl">
            <p className="text-sm font-semibold text-[#06458F]">B2B &amp; Business im Verzeichnis testen</p>
            <h2
              id="b2b-search-title"
              className="mt-1 font-display text-3xl font-bold tracking-[-0.02em] text-[#202124] sm:text-4xl"
            >
              Passende B2B- &amp; LinkedIn-Creator suchen
            </h2>
            <p className="mt-2 text-sm leading-6 text-[#5C6470] sm:text-base">
              Beschreibe dein Produkt und deine Zielgruppe (z. B. HR, SaaS, FinTech, Vertrieb). Der Netzwerk-Filter „LinkedIn (B2B)“ ist bereits vorausgewählt.
            </p>
          </div>

          <div className="rounded-[18px] border border-[#DCE2EA] bg-[#F5F7FA]/80 p-4 shadow-card sm:p-8">
            <SearchBox
              initialQuery="B2B LinkedIn Creator für SaaS, Tech und Business in DACH"
              initialPlatform="linkedin"
              showFeatured
              hideNicheChips
            />
          </div>
        </div>
      </section>

      {/* 6. B2B Creator Supply CTA Band */}
      <section
        aria-labelledby="b2b-creator-band-title"
        className="border-y-2 border-[#F2072A]/80 bg-[#062A59] px-5 py-16 text-white sm:px-8"
      >
        <div className="mx-auto flex max-w-[1200px] flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <p className="inline-flex rounded-[6px] bg-[#D10523] px-3 py-1 text-xs font-bold uppercase tracking-[0.14em] text-white">
              Für B2B LinkedIn Creator
            </p>
            <h2 id="b2b-creator-band-title" className="mt-3 font-display text-3xl font-bold sm:text-4xl">
              Du hast Fach-Reichweite auf LinkedIn? Verdiene mit klaren Festpreisen.
            </h2>
            <p className="mt-3 text-sm leading-6 text-white/85 sm:text-base">
              Trage dein LinkedIn-Profil ein, lege deinen eigenen Festpreis pro Post fest und nimm nur Kooperationen an, die fachlich zu deiner Community passen. 0 % Plattformgebühr für Creator.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/creator#creator-form"
              className="btn-press inline-flex min-h-[48px] items-center gap-2 rounded-[10px] bg-white px-6 text-sm font-bold text-[#06458F] hover:bg-[#F5F7FA]"
            >
              <span>Als B2B-Creator anmelden</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
            <Link
              href="/konto"
              className="inline-flex min-h-[48px] items-center rounded-[10px] border border-white/35 px-5 text-sm font-semibold text-white hover:border-white hover:bg-white/10"
            >
              Im Konto B2B aktivieren
            </Link>
          </div>
        </div>
      </section>

      {/* 7. Direkter Ansprechpartner Florian Runge */}
      <FloFounderCard />

      {/* 8. B2B FAQs */}
      <section aria-labelledby="b2b-faq-title" className="bg-[#F5F7FA] px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-[760px]">
          <h2 id="b2b-faq-title" className="text-center font-display text-3xl font-bold text-[#202124]">
            Häufige Fragen zu B2B LinkedIn Creatorn
          </h2>
          <div className="mt-8 space-y-3">
            {B2B_FAQS.map((item, idx) => (
              <details
                key={item.question}
                open={idx === 0}
                className="group rounded-[14px] border border-[#DCE2EA] bg-white px-5 sm:px-6"
              >
                <summary className="flex min-h-[58px] cursor-pointer list-none items-center justify-between gap-4 py-3 font-display text-base font-semibold text-[#202124] [&::-webkit-details-marker]:hidden">
                  <span>{item.question}</span>
                  <span className="shrink-0 text-xl text-[#5C6470] transition-transform group-open:rotate-45" aria-hidden="true">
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
