import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  Euro,
  Mic,
  Radio,
  Sparkles,
  Video,
} from 'lucide-react';
import { pageMetadata } from '@/utils/seo-metadata';
import BreadcrumbSchema from '@/app/components/BreadcrumbSchema';
import FAQSchema from '@/app/components/FAQSchema';

export const revalidate = 600;

export const metadata: Metadata = pageMetadata({
  path: '/creator/tiktok-shop-moderator',
  title: 'TikTok Shop Moderator & Live-Host werden (Remote & Studio)',
  description:
    'Verdiene als TikTok Shop Live-Moderator in Deutschland, Österreich oder der Schweiz. Eigener Stundensatz, optionale GMV-Provision, Remote oder Studio und 0 % Plattformgebühr für Creator auf UGC VZ.',
});

const COMPENSATION_MODELS = [
  {
    icon: Euro,
    badge: 'Planbares Stundenhonorar',
    title: '25 – 75 € pro Live-Stunde',
    description:
      'Du legst deinen Stundensatz selbst fest. Marken buchen einzelne Produkt-Livestreams (typischerweise 2 bis 4 Stunden pro Schicht) oder ganze Aktionstage.',
  },
  {
    icon: Sparkles,
    badge: 'Fixum + GMV-Bonus (Hybrid)',
    title: 'Grundhonorar plus Umsatzbeteiligung',
    description:
      'Kombiniere eine sichere Grundvergütung pro Schicht mit einem zusätzlichen Bonus auf die im Livestream generierten TikTok-Shop-Verkäufe.',
  },
  {
    icon: CalendarClock,
    badge: 'Planbares Monatseinkommen',
    title: 'Fester Monats-Retainer',
    description:
      'Viele E-Commerce-Marken suchen feste Stamm-Hosts für 2 bis 4 wiederkehrende Live-Termine pro Woche — ideal neben Studium, UGC-Arbeit oder Selbstständigkeit.',
  },
] as const;

const WHAT_BRANDS_LOOK_FOR = [
  'Kamerasichere, sympathische Ausstrahlung — du brauchst keine 100.000 eigenen Follower.',
  'Schlagfertigkeit im Live-Chat: Fragen zu Größen, Inhaltsstoffen oder Lieferung entspannt beantworten.',
  'Klare Produkt-Struktur: Alle 3 bis 5 Minuten kurz zusammenfassen, was gerade gezeigt wird und welcher Deal gilt.',
  'Zuverlässigkeit bei vereinbarten Live-Slots und professioneller Umgang mit zugeschickten Produktmustern.',
  'Optional: Ein kurzes 30- bis 60-Sekunden-Showreel (z. B. ein Produkt-Pitch auf TikTok, Drive oder YouTube).',
] as const;

const HOME_STUDIO_CHECKLIST = [
  'Aktuelles Smartphone mit sauberer Front- oder Hauptkamera (1080p / 4K) und stabilem Stativ.',
  'Gleichmäßiges Licht (Ringlicht, Softbox oder helles Tageslicht von vorn, kein Gegenlicht).',
  'Gutes Audio über ein Ansteck- oder USB-Mikrofon — klarer Ton hält Zuschauer deutlich länger im Stream.',
  'Ruhiger, aufgeräumter Hintergrund mit genug Platz, um Produkte gut sichtbar in die Kamera zu halten.',
  'Stabile Internetverbindung (WLAN mit gutem Upload oder LAN) — alternativ Einsätze im Studio der Marke.',
] as const;

const ONBOARDING_STEPS = [
  {
    step: '01',
    title: 'Profil anlegen oder einloggen',
    description:
      'Wenn du noch kein Profil hast, trage dich in 2 Minuten kostenlos bei UGC VZ ein. Bestehende Creator loggen sich direkt im Creator-Konto ein.',
  },
  {
    step: '02',
    title: 'Live-Moderator-Option aktivieren',
    description:
      'Setze in deinem Steckbrief unter /konto das Häkchen bei „Auch als TikTok Shop Live-Moderator buchbar sein“.',
  },
  {
    step: '03',
    title: 'Konditionen & Showreel speichern',
    description:
      'Hinterlege deinen Stundensatz, dein Setup (Remote / Studio / Beides), Sprachen, Lieblings-Nischen und optional deinen Showreel-Link. Dein Profil erscheint sofort im Live-Host-Filter.',
  },
] as const;

const TIKTOK_SHOP_CREATOR_FAQS = [
  {
    question: 'Brauche ich viele eigene Follower, um TikTok Shop Moderator zu werden?',
    answer:
      'Nein. Bei den meisten Buchungen moderierst du direkt auf dem TikTok-Shop-Account der Marke oder über ein bereitgestelltes Setup. Entscheidend sind Kamera-Präsenz, Energie, Produktverständnis und Verlässlichkeit — nicht deine eigene Followerzahl.',
  },
  {
    question: 'Kann ich komplett remote von zu Hause aus moderieren?',
    answer:
      'Ja. Viele Marken schicken dir die Produktmuster vorab nach Hause, sodass du bequem aus deinem eigenen Home-Studio moderierst. Wenn du zusätzlich in Städten wie Berlin, Hamburg, München oder Köln vor Ort im Studio arbeiten möchtest, kannst du im Steckbrief „Beides (Remote & Studio)“ wählen.',
  },
  {
    question: 'Welche Gebühren zieht UGC VZ von meinem Honorar ab?',
    answer:
      '0 %. Creator und TikTok Shop Live-Moderatoren zahlen bei UGC VZ keine Plattformgebühr. Du erhältst 100 % deiner vereinbarten Vergütung samt sauberer Gutschrift im Creator-Konto.',
  },
  {
    question: 'Muss ich direkt ein Showreel hochladen?',
    answer:
      'Ein Showreel ist optional, erhöht aber deine Buchungschancen enorm. Es reicht völlig aus, ein 30- bis 60-sekündiges Beispielvideo zu verlinken (z. B. ein TikTok-Clip, YouTube-Unlisted-Link oder Google Drive), in dem du ein Produkt wie in einem Livestream vorstellst.',
  },
  {
    question: 'Kann ich gleichzeitig klassische UGC-Videos und Pay-per-View-Kampagnen machen?',
    answer:
      'Auf jeden Fall. Die Live-Moderator-Option ist eine kostenlose Erweiterung deines normalen UGC VZ Steckbriefs. Du bleibst für klassische Produktvideos, View-Kampagnen und Direkt-Kooperationen genauso buchbar.',
  },
];

export default function TikTokShopModeratorCreatorPage() {
  return (
    <div className="min-h-screen bg-white text-[#202124]">
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: 'https://ugc-vz.de' },
          { name: 'Für Creator', url: 'https://ugc-vz.de/creator' },
          { name: 'TikTok Shop Moderator werden', url: 'https://ugc-vz.de/creator/tiktok-shop-moderator' },
        ]}
      />
      <FAQSchema faqItems={TIKTOK_SHOP_CREATOR_FAQS} />

      {/* 1. Hero */}
      <section
        aria-labelledby="creator-tsm-hero-title"
        className="home-hero border-b border-[#DCE2EA] px-5 py-12 sm:px-8 sm:py-20"
      >
        <div className="mx-auto max-w-[1100px]">
          <Link href="/creator" className="text-sm font-medium text-[#5C6470] hover:text-[#06458F]">
            ← UGC VZ für Creator
          </Link>

          <div className="mt-6 max-w-3xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-[#F2072A]/30 bg-white px-3.5 py-1 text-xs font-bold text-[#C90522]">
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              <span>0 % Plattformgebühr für Creator · Remote &amp; Studio · DE · AT · CH</span>
            </p>
            <h1
              id="creator-tsm-hero-title"
              className="mt-4 font-display text-[38px] font-extrabold leading-[1.05] tracking-[-0.03em] text-[#202124] sm:text-5xl lg:text-[54px]"
            >
              TikTok Shop Moderator werden: Bezahlt live vor der Kamera stehen<span className="text-[#F2072A]">.</span>
            </h1>
            <p className="mt-5 text-base leading-7 text-[#5C6470] sm:text-lg">
              Marken und TikTok Shop Seller in Deutschland suchen laufend sympathische Live-Hosts für ihre Produkt-Livestreams — oft mit festem Stundensatz, Wochen-Retainer oder GMV-Bonus. Du bestimmst deine Konditionen selbst und behältst 100 % deiner Vergütung.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/creator#creator-form"
                className="btn-press inline-flex min-h-[50px] items-center gap-2 rounded-[10px] bg-[#06458F] px-6 text-sm font-bold text-white shadow-[0_6px_18px_rgba(6,69,143,0.24)] hover:bg-[#053673]"
              >
                <span>Kostenlos als Live-Host eintragen</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link
                href="/konto"
                className="inline-flex min-h-[50px] items-center gap-2 rounded-[10px] border border-[#DCE2EA] bg-white px-5 text-sm font-semibold text-[#202124] hover:border-[#06458F] hover:text-[#06458F]"
              >
                <span>Im bestehenden Konto aktivieren</span>
              </Link>
            </div>
            <p className="mt-4 text-xs text-[#5C6470]">
              Du suchst als Marke oder Agentur einen Live-Host?{' '}
              <Link href="/tiktok-shop-moderatoren" className="font-semibold text-[#06458F] underline hover:no-underline">
                Zur Marken-Seite &amp; Host-Suche →
              </Link>
            </p>
          </div>
        </div>
      </section>

      {/* 2. Vergütungsmodelle */}
      <section aria-labelledby="creator-tsm-pay-title" className="bg-white px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-[1100px]">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold text-[#06458F]">Transparente Verdienstmodelle</p>
            <h2
              id="creator-tsm-pay-title"
              className="mt-1 font-display text-3xl font-bold tracking-[-0.02em] text-[#202124] sm:text-4xl"
            >
              So verdienst du als TikTok Shop Live-Moderator
            </h2>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {COMPENSATION_MODELS.map((model) => {
              const Icon = model.icon;
              return (
                <div
                  key={model.title}
                  className="rounded-[16px] border border-[#DCE2EA] bg-[#F5F7FA] p-6"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#DCE2EA] bg-white text-[#06458F]">
                      <Icon size={19} aria-hidden="true" />
                    </span>
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#06458F] border border-[#DCE2EA]">
                      {model.badge}
                    </span>
                  </div>
                  <h3 className="mt-5 font-display text-xl font-bold text-[#202124]">{model.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-[#5C6470]">{model.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. Was Marken suchen & Home-Studio-Checkliste */}
      <section
        aria-labelledby="creator-tsm-checklist-title"
        className="border-y border-[#DCE2EA] bg-[#F5F7FA] px-5 py-16 sm:px-8 sm:py-20"
      >
        <div className="mx-auto max-w-[1100px]">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold text-[#06458F]">Vorbereitung &amp; Setup</p>
            <h2
              id="creator-tsm-checklist-title"
              className="mt-1 font-display text-3xl font-bold tracking-[-0.02em] text-[#202124] sm:text-4xl"
            >
              Was dich für Marken sofort buchbar macht
            </h2>
          </div>

          <div className="mt-8 grid gap-6 lg:grid-cols-2">
            <div className="rounded-[18px] border border-[#DCE2EA] bg-white p-6 sm:p-8 shadow-card">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FDECEF] text-[#C90522]">
                  <Mic size={18} aria-hidden="true" />
                </span>
                <h3 className="font-display text-xl font-bold text-[#202124]">
                  Was Marken an guten Live-Hosts schätzen
                </h3>
              </div>
              <ul className="mt-5 space-y-3 text-sm leading-6 text-[#202124]">
                {WHAT_BRANDS_LOOK_FOR.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-[#06458F]" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-[18px] border border-[#DCE2EA] bg-white p-6 sm:p-8 shadow-card">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EBF2FA] text-[#06458F]">
                  <Video size={18} aria-hidden="true" />
                </span>
                <h3 className="font-display text-xl font-bold text-[#202124]">
                  Checkliste für dein Remote-Home-Studio
                </h3>
              </div>
              <ul className="mt-5 space-y-3 text-sm leading-6 text-[#202124]">
                {HOME_STUDIO_CHECKLIST.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-[#1F9D55]" strokeWidth={2.75} aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* 4. In 3 Schritten im Steckbrief aktivieren */}
      <section aria-labelledby="creator-tsm-steps-title" className="bg-white px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-[1100px]">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold text-[#C90522]">In 2 Minuten startklar</p>
            <h2
              id="creator-tsm-steps-title"
              className="mt-1 font-display text-3xl font-bold tracking-[-0.02em] text-[#202124] sm:text-4xl"
            >
              So schaltest du dein Live-Moderator-Profil frei
            </h2>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {ONBOARDING_STEPS.map((step) => (
              <div
                key={step.step}
                className="rounded-[16px] border border-[#DCE2EA] bg-[#F5F7FA] p-6"
              >
                <span className="font-mono text-xs font-bold text-[#F2072A]">{step.step}</span>
                <h3 className="mt-3 font-display text-lg font-bold text-[#202124]">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-[#5C6470]">{step.description}</p>
              </div>
            ))}
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-3 rounded-[16px] border border-[#06458F]/20 bg-[#062A59] p-6 text-white sm:justify-between sm:p-8">
            <div className="max-w-xl">
              <p className="font-display text-2xl font-bold">
                Bereit für deine ersten TikTok Shop Live-Anfragen?
              </p>
              <p className="mt-1.5 text-sm text-white/85">
                Kostenloses Profil, 0 % Plattformgebühr für Creator und volle Kontrolle über Stundensatz, Nischen und Verfügbarkeit.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/creator#creator-form"
                className="btn-press inline-flex min-h-[46px] items-center gap-2 rounded-[10px] bg-white px-5 text-sm font-bold text-[#06458F] hover:bg-[#F5F7FA]"
              >
                <span>Jetzt eintragen</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
              <Link
                href="/konto"
                className="inline-flex min-h-[46px] items-center rounded-[10px] border border-white/35 px-5 text-sm font-semibold text-white hover:border-white hover:bg-white/10"
              >
                Zum Creator-Konto
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 5. FAQs */}
      <section aria-labelledby="creator-tsm-faq-title" className="border-t border-[#DCE2EA] bg-[#F5F7FA] px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-[760px]">
          <h2 id="creator-tsm-faq-title" className="text-center font-display text-3xl font-bold text-[#202124]">
            Häufige Fragen für TikTok Shop Moderatoren
          </h2>
          <div className="mt-8 space-y-3">
            {TIKTOK_SHOP_CREATOR_FAQS.map((item, idx) => (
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
