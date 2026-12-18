import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowRight,
  BriefcaseBusiness,
  Calendar,
  Check,
  Globe2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import BreadcrumbSchema from '@/app/components/BreadcrumbSchema';
import FAQSchema from '@/app/components/FAQSchema';
import JsonLdScript from '@/app/wissen/[slug]/JsonLdScript';
import SearchBox from '@/app/components/SearchBox';
import TrustElements from '@/app/components/TrustElements';
import B2bRoiCalculator from '@/app/b2b/B2bRoiCalculator';
import { INTL_COPY, type IntlLocale } from '@/app/lib/i18n/international';

function BerlinTeamCard({ locale }: { locale: IntlLocale }) {
  const dict = INTL_COPY[locale];
  const card = dict.home.berlinCard;
  const bookingHref = process.env.NEXT_PUBLIC_FLO_BOOKING_URL || dict.contactManagedHref;
  const isExternal = /^https?:\/\//i.test(bookingHref);

  return (
    <section aria-labelledby="intl-berlin-title" className="bg-white px-5 py-16 sm:px-8 sm:py-24">
      <div className="mx-auto max-w-[1200px]">
        <div className="grid items-center gap-8 rounded-[16px] border border-[#DCE2EA] bg-[#F5F7FA] p-6 shadow-[0_2px_4px_rgba(6,69,143,0.04)] sm:p-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-4">
            <div className="relative mx-auto aspect-[4/5] w-full max-w-[280px] overflow-hidden rounded-[14px] border border-[#DCE2EA] bg-black shadow-card lg:mx-0">
              <Image
                src="/team/florian.webp"
                alt="Florian Runge, Brand Partnerships at UGC VZ Berlin"
                fill
                sizes="(max-width: 1024px) 280px, 320px"
                className="object-cover object-top"
              />
            </div>
          </div>

          <div className="lg:col-span-8">
            <p className="text-sm font-semibold text-[#06458F]">{card.eyebrow}</p>
            <h2 id="intl-berlin-title" className="sr-only">
              {card.eyebrow}
            </h2>
            <blockquote className="mt-3 font-display text-xl font-semibold leading-snug tracking-[-0.015em] text-[#202124] sm:text-2xl sm:leading-9">
              “{card.quote}”
            </blockquote>

            <div className="mt-6 flex flex-col items-start justify-between gap-5 border-t border-[#DCE2EA] pt-6 sm:flex-row sm:items-center">
              <div>
                <p className="font-semibold text-[#202124]">Florian Runge</p>
                <p className="text-sm text-[#5C6470]">{card.role}</p>
              </div>
              {isExternal ? (
                <a
                  href={bookingHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-press inline-flex min-h-[48px] items-center gap-2 rounded-[8px] bg-[#06458F] px-6 text-sm font-semibold text-white shadow-[0_4px_14px_rgba(6,69,143,0.22)] hover:bg-[#053673]"
                >
                  <Calendar size={16} aria-hidden="true" />
                  <span>{card.cta}</span>
                </a>
              ) : (
                <Link
                  href={bookingHref}
                  className="btn-press inline-flex min-h-[48px] items-center gap-2 rounded-[8px] bg-[#06458F] px-6 text-sm font-semibold text-white shadow-[0_4px_14px_rgba(6,69,143,0.22)] hover:bg-[#053673]"
                >
                  <Calendar size={16} aria-hidden="true" />
                  <span>{card.cta}</span>
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function FaqList({ title, faqs }: { title: string; faqs: Array<{ question: string; answer: string }> }) {
  return (
    <section aria-labelledby="intl-faq-title" className="bg-[#F5F7FA] px-5 py-16 sm:px-8 sm:py-20">
      <div className="mx-auto max-w-[760px]">
        <h2 id="intl-faq-title" className="text-center font-display text-3xl font-bold text-[#202124]">
          {title}
        </h2>
        <div className="mt-8 space-y-3">
          {faqs.map((item, idx) => (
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
  );
}

export function InternationalHomeView({ locale }: { locale: IntlLocale }) {
  const dict = INTL_COPY[locale];
  const t = dict.home;
  const basePath = `/${locale}`;

  const serviceSchema = {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: locale === 'en' ? 'UGC VZ Germany & DACH Creator Platform' : 'UGC VZ 德国及德语区本土达人营销平台',
    description: dict.meta.home.description,
    provider: { '@type': 'Organization', '@id': 'https://ugc-vz.de/#organization' },
    areaServed: ['DE', 'AT', 'CH'],
    inLanguage: dict.htmlLang,
  };

  return (
    <div lang={dict.htmlLang} className="min-h-screen bg-white text-[#202124]">
      <BreadcrumbSchema
        items={[
          { name: 'UGC VZ', url: 'https://ugc-vz.de' },
          { name: locale === 'en' ? 'International (EN)' : '中文 (出海德国)', url: `https://ugc-vz.de${basePath}` },
        ]}
      />
      <JsonLdScript data={serviceSchema} />
      <FAQSchema faqItems={t.faqs} />

      {/* 1. Hero */}
      <section className="home-hero border-b border-[#DCE2EA] px-5 py-14 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-[1200px]">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-[#06458F]/25 bg-white px-3.5 py-1 text-xs font-bold text-[#06458F]">
              <Globe2 size={14} className="text-[#F2072A]" aria-hidden="true" />
              <span>{t.badge}</span>
            </p>
            <h1 className="mt-4 font-display text-[36px] font-extrabold leading-[1.08] tracking-[-0.03em] text-[#202124] sm:text-5xl lg:text-[54px]">
              {t.h1}
              <span className="text-[#F2072A]">.</span>
            </h1>
            <p className="mt-5 text-base leading-7 text-[#5C6470] sm:text-lg">{t.subheadline}</p>

            <ul className="mt-6 grid gap-2.5 text-sm font-medium text-[#202124] sm:grid-cols-2">
              {t.bullets.map((item) => (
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
                href={dict.brandSignupHref}
                className="btn-press inline-flex min-h-[50px] items-center gap-2 rounded-[10px] bg-[#06458F] px-6 text-sm font-bold text-white shadow-[0_6px_18px_rgba(6,69,143,0.24)] hover:bg-[#053673]"
              >
                <span>{t.primaryCta}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link
                href={dict.contactManagedHref}
                className="inline-flex min-h-[50px] items-center gap-2 rounded-[10px] border border-[#DCE2EA] bg-white px-5 text-sm font-semibold text-[#202124] hover:border-[#06458F] hover:text-[#06458F]"
              >
                <span>{t.secondaryCta}</span>
              </Link>
              <Link
                href={`${basePath}/b2b`}
                className="inline-flex min-h-[50px] items-center gap-2 rounded-[10px] border border-[#F2072A]/40 bg-white px-5 text-sm font-semibold text-[#C90522] hover:border-[#F2072A] hover:bg-[#FFF5F6]"
              >
                <BriefcaseBusiness size={15} aria-hidden="true" />
                <span>{t.b2bCta}</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      <TrustElements compact />

      {/* 1b. Transparent Language & English Berlin Team Note */}
      {t.languageNote && (
        <section className="border-b border-[#DCE2EA] bg-[#EBF2FA]/45 px-5 py-12 sm:px-8 sm:py-16">
          <div className="mx-auto max-w-[1200px] rounded-[20px] border border-[#06458F]/20 bg-white p-6 shadow-[0_2px_8px_rgba(6,69,143,0.06)] sm:p-10">
            <p className="inline-flex items-center gap-2 rounded-full border border-[#06458F]/20 bg-[#EBF2FA] px-3 py-1 text-xs font-bold text-[#06458F]">
              <Globe2 size={14} aria-hidden="true" />
              <span>{t.languageNote.badge}</span>
            </p>
            <h2 className="mt-4 font-display text-2xl font-bold tracking-[-0.02em] text-[#202124] sm:text-3xl">
              {t.languageNote.title}
            </h2>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-[#5C6470] sm:text-base">{t.languageNote.copy}</p>
            <ul className="mt-5 grid gap-3 text-sm leading-6 text-[#202124] sm:grid-cols-2">
              {t.languageNote.points.map((pt) => (
                <li key={pt} className="flex items-start gap-2.5">
                  <span className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#EBF2FA] text-[#06458F]">
                    <Check size={13} strokeWidth={2.75} aria-hidden="true" />
                  </span>
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <Link
                href={dict.contactManagedHref}
                className="btn-press inline-flex min-h-[46px] items-center gap-2 rounded-[10px] bg-[#06458F] px-5 text-sm font-bold text-white hover:bg-[#053673]"
              >
                <span>{t.languageNote.ctaLabel}</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
              <a
                href="mailto:hi@ugc-vz.de"
                className="text-sm font-semibold text-[#06458F] underline underline-offset-2 hover:no-underline"
              >
                {t.languageNote.emailHint}
              </a>
            </div>
          </div>
        </section>
      )}

      {/* 2. Why Native German UGC Wins */}
      <section className="bg-white px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-[1200px]">
          <div className="max-w-2xl">
            <h2 className="font-display text-3xl font-bold tracking-[-0.02em] text-[#202124] sm:text-4xl">
              {t.whyTitle}
            </h2>
            <p className="mt-3 text-sm leading-6 text-[#5C6470] sm:text-base">{t.whySubtitle}</p>
          </div>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {t.whyCards.map((card) => (
              <div key={card.title} className="rounded-[16px] border border-[#DCE2EA] bg-[#F5F7FA] p-6">
                <h3 className="font-display text-lg font-bold text-[#202124]">{card.title}</h3>
                <p className="mt-2.5 text-sm leading-6 text-[#5C6470]">{card.copy}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 2b. Comparison Table for Germany / DACH */}
      {t.comparison && (
        <section className="border-t border-[#DCE2EA] bg-white px-5 py-16 sm:px-8 sm:py-20">
          <div className="mx-auto max-w-[1200px]">
            <div className="max-w-3xl">
              <h2 className="font-display text-3xl font-bold tracking-[-0.02em] text-[#202124] sm:text-4xl">
                {t.comparison.title}
              </h2>
              <p className="mt-3 text-sm leading-6 text-[#5C6470] sm:text-base">{t.comparison.subtitle}</p>
            </div>
            <div className="mt-8 overflow-x-auto rounded-[18px] border border-[#DCE2EA] bg-white shadow-card">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="bg-[#F5F7FA]">
                  <tr className="border-b border-[#DCE2EA]">
                    {t.comparison.headers.map((header) => (
                      <th key={header} className="p-4 font-semibold text-[#202124]">
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {t.comparison.rows.map((row) => (
                    <tr key={row[0]} className="border-b border-[#DCE2EA] last:border-b-0 align-top">
                      {row.map((cell, idx) => (
                        <td
                          key={cell}
                          className={`p-4 leading-6 ${idx === 0 ? 'font-semibold text-[#06458F]' : 'text-[#5C6470]'}`}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-4 text-sm text-[#5C6470]">{t.comparison.footnote}</p>
          </div>
        </section>
      )}

      {/* 3. Two Growth Engines: Consumer UGC + B2B LinkedIn */}
      <section className="border-y border-[#DCE2EA] bg-[#F5F7FA] px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-[1200px]">
          <div className="max-w-2xl">
            <h2 className="font-display text-3xl font-bold tracking-[-0.02em] text-[#202124] sm:text-4xl">
              {t.channelsTitle}
            </h2>
            <p className="mt-2 text-sm leading-6 text-[#5C6470] sm:text-base">{t.channelsSubtitle}</p>
          </div>

          <div className="mt-8 grid gap-6 lg:grid-cols-2">
            {t.channels.map((ch, idx) => (
              <div
                key={ch.title}
                className="flex flex-col justify-between rounded-[20px] border border-[#DCE2EA] bg-white p-7 shadow-card"
              >
                <div>
                  <span
                    className={`inline-block rounded-full px-3 py-1 font-mono text-xs font-bold ${
                      idx === 0 ? 'bg-[#EBF2FA] text-[#06458F]' : 'bg-[#FDECEF] text-[#C90522]'
                    }`}
                  >
                    {ch.tag}
                  </span>
                  <h3 className="mt-4 font-display text-2xl font-bold text-[#202124]">{ch.title}</h3>
                  <p className="mt-3 text-sm leading-6 text-[#5C6470]">{ch.copy}</p>
                </div>
                <Link
                  href={ch.href}
                  className="mt-6 inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#06458F] px-5 text-sm font-bold text-white hover:bg-[#053673]"
                >
                  <span>{ch.cta}</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. 4-Step Process */}
      <section className="bg-white px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-[1200px]">
          <div className="max-w-2xl">
            <h2 className="font-display text-3xl font-bold tracking-[-0.02em] text-[#202124] sm:text-4xl">
              {t.stepsTitle}
            </h2>
            <p className="mt-2 text-sm leading-6 text-[#5C6470] sm:text-base">{t.stepsSubtitle}</p>
          </div>
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {t.steps.map((s) => (
              <div key={s.step} className="rounded-[16px] border border-[#DCE2EA] bg-[#F5F7FA] p-6">
                <span className="font-mono text-xs font-bold text-[#F2072A]">{s.step}</span>
                <h3 className="mt-3 font-display text-lg font-bold text-[#202124]">{s.title}</h3>
                <p className="mt-2 text-sm leading-6 text-[#5C6470]">{s.copy}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4b. Best Practices & Guides */}
      {t.guideBlocks && (
        <section className="border-t border-[#DCE2EA] bg-white px-5 py-16 sm:px-8 sm:py-20">
          <div className="mx-auto max-w-[1200px]">
            <div className="max-w-3xl">
              <h2 className="font-display text-3xl font-bold tracking-[-0.02em] text-[#202124] sm:text-4xl">
                {t.guideBlocks.title}
              </h2>
              <p className="mt-3 text-sm leading-6 text-[#5C6470] sm:text-base">{t.guideBlocks.subtitle}</p>
            </div>
            <div className="mt-8 grid gap-5 md:grid-cols-3">
              {t.guideBlocks.cards.map((card) => (
                <div key={card.title} className="flex flex-col justify-between rounded-[16px] border border-[#DCE2EA] bg-[#F5F7FA] p-6">
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#202124]">{card.title}</h3>
                    <p className="mt-2.5 text-sm leading-6 text-[#5C6470]">{card.copy}</p>
                  </div>
                  {card.href && card.cta && (
                    <Link
                      href={card.href}
                      className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#06458F] hover:underline"
                    >
                      <span>{card.cta}</span>
                      <ArrowRight size={14} aria-hidden="true" />
                    </Link>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 5. Live German Creator Search */}
      <section id="intl-search" className="scroll-mt-20 border-t border-[#DCE2EA] bg-[#F5F7FA] px-5 py-16 sm:px-8 sm:py-24">
        <div className="mx-auto max-w-[1200px]">
          <div className="mb-6 max-w-2xl">
            <p className="text-sm font-semibold text-[#06458F]">{t.searchEyebrow}</p>
            <h2 className="mt-1 font-display text-3xl font-bold tracking-[-0.02em] text-[#202124] sm:text-4xl">
              {t.searchTitle}
            </h2>
            <p className="mt-2 text-sm leading-6 text-[#5C6470] sm:text-base">{t.searchSubtitle}</p>
          </div>
          <div className="rounded-[18px] border border-[#DCE2EA] bg-white p-4 shadow-card sm:p-8">
            <SearchBox initialQuery={t.searchDefaultQuery} showFeatured hideNicheChips />
          </div>
        </div>
      </section>

      {/* 6. Berlin Contact Card */}
      <BerlinTeamCard locale={locale} />

      {/* 7. FAQ */}
      <FaqList title={t.faqTitle} faqs={t.faqs} />
    </div>
  );
}

export function InternationalBrandsView({ locale }: { locale: IntlLocale }) {
  const dict = INTL_COPY[locale];
  const t = dict.brands;

  const serviceSchema = {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: locale === 'en' ? 'Hire German UGC Creators (UGC VZ)' : 'UGC VZ 德国本土 UGC 达人投放服务',
    serviceType: 'UGC Creator Directory and Campaign Platform',
    description: dict.meta.brands.description,
    provider: { '@type': 'Organization', '@id': 'https://ugc-vz.de/#organization' },
    areaServed: ['DE', 'AT', 'CH'],
    inLanguage: dict.htmlLang,
    url: `https://ugc-vz.de/${locale}/brands`,
  };

  return (
    <div lang={dict.htmlLang} className="min-h-screen bg-white text-[#202124]">
      <BreadcrumbSchema
        items={[
          { name: 'UGC VZ', url: 'https://ugc-vz.de' },
          { name: locale === 'en' ? 'International' : '中文', url: `https://ugc-vz.de/${locale}` },
          { name: locale === 'en' ? 'For Brands' : '品牌出海', url: `https://ugc-vz.de/${locale}/brands` },
        ]}
      />
      <JsonLdScript data={serviceSchema} />
      {t.faqs && t.faqs.length > 0 && <FAQSchema faqItems={t.faqs} />}

      <section className="home-hero border-b border-[#DCE2EA] px-5 py-14 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-[1200px]">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-[#06458F]/25 bg-white px-3.5 py-1 text-xs font-bold text-[#06458F]">
              <Sparkles size={14} className="text-[#F2072A]" aria-hidden="true" />
              <span>{t.badge}</span>
            </p>
            <h1 className="mt-4 font-display text-3xl font-extrabold leading-[1.08] tracking-[-0.03em] text-[#202124] sm:text-5xl">
              {t.h1}
              <span className="text-[#F2072A]">.</span>
            </h1>
            <p className="mt-5 text-base leading-7 text-[#5C6470] sm:text-lg">{t.subheadline}</p>
            {t.directAnswer && (
              <p className="mt-4 rounded-[14px] border border-[#DCE2EA] bg-white/90 p-4 text-sm leading-6 text-[#202124]">
                {t.directAnswer}
              </p>
            )}
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href={dict.brandSignupHref}
                className="btn-press inline-flex min-h-[50px] items-center gap-2 rounded-[10px] bg-[#06458F] px-6 text-sm font-bold text-white hover:bg-[#053673]"
              >
                <span>{t.primaryCta}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link
                href={dict.contactManagedHref}
                className="inline-flex min-h-[50px] items-center rounded-[10px] border border-[#DCE2EA] bg-white px-5 text-sm font-semibold text-[#202124] hover:border-[#06458F] hover:text-[#06458F]"
              >
                {t.secondaryCta}
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-white px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-[1200px]">
          <h2 className="font-display text-3xl font-bold text-[#202124] sm:text-4xl">{t.formatsTitle}</h2>
          <div className="mt-8 grid gap-6 lg:grid-cols-3">
            {t.formats.map((f) => (
              <div
                key={f.title}
                className="flex flex-col justify-between rounded-[18px] border border-[#DCE2EA] bg-[#F5F7FA] p-6"
              >
                <div>
                  <span className="inline-block rounded-full bg-white px-3 py-1 font-mono text-[11px] font-bold text-[#06458F] border border-[#DCE2EA]">
                    {f.tag}
                  </span>
                  <h3 className="mt-4 font-display text-xl font-bold text-[#202124]">{f.title}</h3>
                  <p className="mt-1.5 font-mono text-xs font-semibold text-[#C90522]">{f.priceHint}</p>
                  <p className="mt-3 text-sm leading-6 text-[#5C6470]">{f.copy}</p>
                  <ul className="mt-4 space-y-2 text-xs text-[#202124]">
                    {f.points.map((pt) => (
                      <li key={pt} className="flex items-start gap-2">
                        <Check size={14} className="mt-0.5 shrink-0 text-[#06458F]" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-y border-[#DCE2EA] bg-[#F5F7FA] px-5 py-16 sm:px-8">
        <div className="mx-auto max-w-[1200px] space-y-8">
          {t.pricingTable && (
            <div>
              <div className="max-w-3xl">
                <h2 className="font-display text-3xl font-bold text-[#202124] sm:text-4xl">{t.pricingTable.title}</h2>
                <p className="mt-3 text-sm leading-6 text-[#5C6470] sm:text-base">{t.pricingTable.subtitle}</p>
              </div>
              <div className="mt-6 overflow-x-auto rounded-[18px] border border-[#DCE2EA] bg-white shadow-card">
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="bg-[#F5F7FA]">
                    <tr className="border-b border-[#DCE2EA]">
                      {t.pricingTable.headers.map((header) => (
                        <th key={header} className="p-4 font-semibold text-[#202124]">
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {t.pricingTable.rows.map((row) => (
                      <tr key={row[0]} className="border-b border-[#DCE2EA] last:border-b-0 align-top">
                        {row.map((cell, idx) => (
                          <td
                            key={cell}
                            className={`p-4 leading-6 ${
                              idx === 0 ? 'font-semibold text-[#06458F]' : idx === 2 ? 'font-semibold text-[#202124]' : 'text-[#5C6470]'
                            }`}
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs leading-5 text-[#5C6470] sm:text-sm">{t.pricingTable.footnote}</p>
            </div>
          )}

          {t.briefingGuide && (
            <div className="pt-4">
              <div className="max-w-3xl">
                <h2 className="font-display text-3xl font-bold text-[#202124] sm:text-4xl">{t.briefingGuide.title}</h2>
                <p className="mt-3 text-sm leading-6 text-[#5C6470] sm:text-base">{t.briefingGuide.subtitle}</p>
              </div>
              <div className="mt-6 grid gap-5 md:grid-cols-2">
                {t.briefingGuide.cards.map((card) => (
                  <div key={card.title} className="rounded-[16px] border border-[#DCE2EA] bg-white p-6">
                    <h3 className="font-display text-lg font-bold text-[#202124]">{card.title}</h3>
                    <p className="mt-2 text-sm leading-6 text-[#5C6470]">{card.copy}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {t.languageSupport && (
            <div className="rounded-[20px] border border-[#06458F]/20 bg-white p-7 sm:p-10">
              <p className="inline-flex items-center gap-2 rounded-full bg-[#EBF2FA] px-3 py-1 text-xs font-bold text-[#06458F]">
                <Globe2 size={14} aria-hidden="true" />
                <span>{t.languageSupport.badge}</span>
              </p>
              <h2 className="mt-3 font-display text-2xl font-bold text-[#202124]">{t.languageSupport.title}</h2>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-[#5C6470]">{t.languageSupport.copy}</p>
              <ul className="mt-4 space-y-2.5 text-sm text-[#202124]">
                {t.languageSupport.points.map((pt) => (
                  <li key={pt} className="flex items-start gap-2.5">
                    <Check size={15} className="mt-0.5 shrink-0 text-[#06458F]" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-5">
                <Link
                  href={dict.contactManagedHref}
                  className="btn-press inline-flex min-h-[44px] items-center gap-2 rounded-[10px] bg-[#06458F] px-5 text-sm font-bold text-white hover:bg-[#053673]"
                >
                  <span>{t.languageSupport.ctaLabel}</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>
            </div>
          )}

          <div className="rounded-[20px] border border-[#DCE2EA] bg-white p-7 sm:p-10">
            <div className="flex items-center gap-2 text-sm font-bold text-[#06458F]">
              <ShieldCheck size={18} />
              <span>{t.complianceTitle}</span>
            </div>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[#5C6470]">{t.complianceCopy}</p>
            <ul className="mt-5 grid gap-3 text-sm text-[#202124] sm:grid-cols-2">
              {t.compliancePoints.map((pt) => (
                <li key={pt} className="flex items-start gap-2.5">
                  <Check size={15} className="mt-0.5 shrink-0 text-[#06458F]" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="bg-white px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-[1200px]">
          <h2 className="font-display text-3xl font-bold text-[#202124]">{t.searchTitle}</h2>
          <p className="mt-2 text-sm text-[#5C6470]">{t.searchSubtitle}</p>
          <div className="mt-6 rounded-[18px] border border-[#DCE2EA] bg-[#F5F7FA]/80 p-4 shadow-card sm:p-8">
            <SearchBox initialQuery={t.searchDefaultQuery} showFeatured hideNicheChips />
          </div>
        </div>
      </section>

      <BerlinTeamCard locale={locale} />
      {t.faqs && t.faqs.length > 0 && (
        <FaqList title={t.faqTitle || 'Frequently Asked Questions'} faqs={t.faqs} />
      )}
    </div>
  );
}

export function InternationalB2bView({ locale }: { locale: IntlLocale }) {
  const dict = INTL_COPY[locale];
  const t = dict.b2b;

  return (
    <div lang={dict.htmlLang} className="min-h-screen bg-white text-[#202124]">
      <BreadcrumbSchema
        items={[
          { name: 'UGC VZ', url: 'https://ugc-vz.de' },
          { name: locale === 'en' ? 'International' : '中文', url: `https://ugc-vz.de/${locale}` },
          { name: 'B2B LinkedIn', url: `https://ugc-vz.de/${locale}/b2b` },
        ]}
      />
      <FAQSchema faqItems={t.faqs} />

      <section className="home-hero border-b border-[#DCE2EA] px-5 py-12 sm:px-8 sm:py-20">
        <div className="mx-auto grid max-w-[1200px] items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-6">
            <p className="inline-flex items-center gap-2 rounded-full border border-[#06458F]/25 bg-white px-3.5 py-1 text-xs font-bold text-[#06458F]">
              <span className="h-2 w-2 rounded-full bg-[#F2072A]" aria-hidden="true" />
              <span>{t.badge}</span>
            </p>
            <h1 className="mt-4 font-display text-[34px] font-extrabold leading-[1.08] tracking-[-0.03em] text-[#202124] sm:text-5xl">
              {t.h1}
              <span className="text-[#F2072A]">.</span>
            </h1>
            <p className="mt-5 text-base leading-7 text-[#5C6470] sm:text-lg">{t.subheadline}</p>
            <ul className="mt-6 space-y-2.5 text-sm font-medium text-[#202124]">
              {t.bullets.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#EBF2FA] text-[#06458F]">
                    <Check size={13} strokeWidth={2.75} aria-hidden="true" />
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href={dict.brandSignupHref}
                className="btn-press inline-flex min-h-[50px] items-center gap-2 rounded-[10px] bg-[#06458F] px-6 text-sm font-bold text-white hover:bg-[#053673]"
              >
                <span>{t.primaryCta}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link
                href={dict.contactManagedHref}
                className="inline-flex min-h-[50px] items-center rounded-[10px] border border-[#DCE2EA] bg-white px-5 text-sm font-semibold text-[#202124] hover:border-[#06458F] hover:text-[#06458F]"
              >
                {t.secondaryCta}
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <B2bRoiCalculator locale={locale} />
          </div>
        </div>
      </section>

      <section className="bg-white px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-[1200px]">
          <p className="text-sm font-semibold text-[#06458F]">{t.howEyebrow}</p>
          <h2 className="mt-1 font-display text-3xl font-bold text-[#202124] sm:text-4xl">{t.howTitle}</h2>
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {t.steps.map((s) => (
              <div key={s.step} className="rounded-[16px] border border-[#DCE2EA] bg-[#F5F7FA] p-6">
                <span className="font-mono text-xs font-bold text-[#F2072A]">{s.step}</span>
                <h3 className="mt-3 font-display text-lg font-bold text-[#202124]">{s.title}</h3>
                <p className="mt-2 text-sm leading-6 text-[#5C6470]">{s.copy}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-y border-[#DCE2EA] bg-[#F5F7FA] px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-[1200px]">
          <p className="text-sm font-semibold text-[#06458F]">{t.tiersEyebrow}</p>
          <h2 className="mt-1 font-display text-3xl font-bold text-[#202124] sm:text-4xl">{t.tiersTitle}</h2>
          <div className="mt-8 grid gap-6 lg:grid-cols-2">
            <div className="flex flex-col justify-between rounded-[20px] border border-[#DCE2EA] bg-white p-7 shadow-card">
              <div>
                <span className="inline-block rounded-full bg-[#EBF2FA] px-3 py-1 font-mono text-xs font-bold text-[#06458F]">
                  {t.selfServe.badge}
                </span>
                <h3 className="mt-4 font-display text-2xl font-bold text-[#202124]">{t.selfServe.title}</h3>
                <p className="mt-2 text-sm leading-6 text-[#5C6470]">{t.selfServe.copy}</p>
                <ul className="mt-5 space-y-2 text-sm text-[#202124]">
                  {t.selfServe.points.map((pt) => (
                    <li key={pt} className="flex items-center gap-2">
                      <Check size={15} className="text-[#06458F]" /> {pt}
                    </li>
                  ))}
                </ul>
              </div>
              <Link
                href={dict.brandSignupHref}
                className="mt-6 inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#06458F] px-5 text-sm font-bold text-white hover:bg-[#053673]"
              >
                <span>{t.selfServe.cta}</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>

            <div className="flex flex-col justify-between rounded-[20px] border-2 border-[#06458F]/30 bg-white p-7 shadow-card">
              <div>
                <span className="inline-block rounded-full bg-[#FDECEF] px-3 py-1 font-mono text-xs font-bold text-[#C90522]">
                  {t.managed.badge}
                </span>
                <h3 className="mt-4 font-display text-2xl font-bold text-[#202124]">{t.managed.title}</h3>
                <p className="mt-2 text-sm leading-6 text-[#5C6470]">{t.managed.copy}</p>
                <ul className="mt-5 space-y-2 text-sm text-[#202124]">
                  {t.managed.points.map((pt) => (
                    <li key={pt} className="flex items-center gap-2">
                      <Check size={15} className="text-[#F2072A]" /> {pt}
                    </li>
                  ))}
                </ul>
              </div>
              <Link
                href={dict.contactManagedHref}
                className="mt-6 inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[#06458F] bg-[#EBF2FA] px-5 text-sm font-bold text-[#06458F] hover:bg-[#06458F] hover:text-white"
              >
                <span>{t.managed.cta}</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section id="b2b-search" className="scroll-mt-20 bg-white px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-[1200px]">
          <h2 className="font-display text-3xl font-bold text-[#202124]">{t.searchTitle}</h2>
          <p className="mt-2 text-sm text-[#5C6470]">{t.searchSubtitle}</p>
          <div className="mt-6 rounded-[18px] border border-[#DCE2EA] bg-[#F5F7FA]/80 p-4 shadow-card sm:p-8">
            <SearchBox
              initialQuery={t.searchDefaultQuery}
              initialPlatform="linkedin"
              showFeatured
              hideNicheChips
            />
          </div>
        </div>
      </section>

      <BerlinTeamCard locale={locale} />
      <FaqList title={locale === 'en' ? 'B2B LinkedIn FAQ' : '德国 B2B LinkedIn 常见问题'} faqs={t.faqs} />
    </div>
  );
}

export function InternationalPricingView({ locale }: { locale: IntlLocale }) {
  const dict = INTL_COPY[locale];
  const t = dict.pricing;

  return (
    <div lang={dict.htmlLang} className="min-h-screen bg-white text-[#202124]">
      <BreadcrumbSchema
        items={[
          { name: 'UGC VZ', url: 'https://ugc-vz.de' },
          { name: locale === 'en' ? 'International' : '中文', url: `https://ugc-vz.de/${locale}` },
          { name: locale === 'en' ? 'Pricing' : '透明定价', url: `https://ugc-vz.de/${locale}/pricing` },
        ]}
      />
      <FAQSchema faqItems={t.faqs} />

      <section className="home-hero border-b border-[#DCE2EA] px-5 py-14 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-[1200px]">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-[#06458F]/25 bg-white px-3.5 py-1 text-xs font-bold text-[#06458F]">
              <span>{t.badge}</span>
            </p>
            <h1 className="mt-4 font-display text-3xl font-extrabold leading-[1.08] tracking-[-0.03em] text-[#202124] sm:text-5xl">
              {t.h1}
              <span className="text-[#F2072A]">.</span>
            </h1>
            <p className="mt-4 text-base leading-7 text-[#5C6470] sm:text-lg">{t.subheadline}</p>
          </div>

          <div className="mt-10 grid gap-6 lg:grid-cols-2">
            {t.plans.map((plan) => (
              <div
                key={plan.title}
                className={`flex flex-col justify-between rounded-[20px] bg-white p-7 shadow-card ${
                  plan.highlighted ? 'border-2 border-[#06458F]' : 'border border-[#DCE2EA]'
                }`}
              >
                <div>
                  <span
                    className={`inline-block rounded-full px-3 py-1 font-mono text-xs font-bold ${
                      plan.highlighted ? 'bg-[#FDECEF] text-[#C90522]' : 'bg-[#EBF2FA] text-[#06458F]'
                    }`}
                  >
                    {plan.badge}
                  </span>
                  <h2 className="mt-4 font-display text-2xl font-bold text-[#202124]">{plan.title}</h2>
                  <p className="mt-2 font-mono text-3xl font-extrabold text-[#06458F]">{plan.price}</p>
                  <p className="mt-1.5 text-xs text-[#5C6470]">{plan.sub}</p>
                  <ul className="mt-6 space-y-2.5 text-sm text-[#202124]">
                    {plan.points.map((pt) => (
                      <li key={pt} className="flex items-start gap-2.5">
                        <Check size={15} className="mt-0.5 shrink-0 text-[#06458F]" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link
                  href={plan.href}
                  className="mt-8 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#06458F] px-6 text-sm font-bold text-white hover:bg-[#053673]"
                >
                  <span>{plan.cta}</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-white px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-[1200px]">
          <h2 className="font-display text-3xl font-bold text-[#202124]">{t.billingTitle}</h2>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {t.billingPoints.map((b) => (
              <div key={b.title} className="rounded-[16px] border border-[#DCE2EA] bg-[#F5F7FA] p-6">
                <h3 className="font-display text-lg font-bold text-[#202124]">{b.title}</h3>
                <p className="mt-2 text-sm leading-6 text-[#5C6470]">{b.copy}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <FaqList title={t.faqTitle} faqs={t.faqs} />
    </div>
  );
}

export function InternationalCreatorView({ locale }: { locale: IntlLocale }) {
  const dict = INTL_COPY[locale];
  const t = dict.creator;

  return (
    <div lang={dict.htmlLang} className="min-h-screen bg-white text-[#202124]">
      <BreadcrumbSchema
        items={[
          { name: 'UGC VZ', url: 'https://ugc-vz.de' },
          { name: locale === 'en' ? 'International' : '中文', url: `https://ugc-vz.de/${locale}` },
          { name: locale === 'en' ? 'For Creators' : '创作者入驻', url: `https://ugc-vz.de/${locale}/creator` },
        ]}
      />

      <section className="home-hero border-b border-[#DCE2EA] px-5 py-14 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-[1200px]">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-[#F2072A]/30 bg-white px-3.5 py-1 text-xs font-bold text-[#C90522]">
              <span>{t.badge}</span>
            </p>
            <h1 className="mt-4 font-display text-3xl font-extrabold leading-[1.08] tracking-[-0.03em] text-[#202124] sm:text-5xl">
              {t.h1}
              <span className="text-[#F2072A]">.</span>
            </h1>
            <p className="mt-5 text-base leading-7 text-[#5C6470] sm:text-lg">{t.subheadline}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href={dict.creatorSignupHref}
                className="btn-press inline-flex min-h-[50px] items-center gap-2 rounded-[10px] bg-[#06458F] px-6 text-sm font-bold text-white hover:bg-[#053673]"
              >
                <span>{t.primaryCta}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link
                href="/konto"
                className="inline-flex min-h-[50px] items-center rounded-[10px] border border-[#DCE2EA] bg-white px-5 text-sm font-semibold text-[#202124] hover:border-[#06458F] hover:text-[#06458F]"
              >
                {t.secondaryCta}
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-white px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-[1200px]">
          <div className="grid gap-5 md:grid-cols-3">
            {t.benefits.map((b) => (
              <div key={b.title} className="rounded-[16px] border border-[#DCE2EA] bg-[#F5F7FA] p-6">
                <h2 className="font-display text-lg font-bold text-[#202124]">{b.title}</h2>
                <p className="mt-2 text-sm leading-6 text-[#5C6470]">{b.copy}</p>
              </div>
            ))}
          </div>

          <div className="mt-14">
            <h2 className="font-display text-3xl font-bold text-[#202124]">{t.stepsTitle}</h2>
            <div className="mt-6 grid gap-5 md:grid-cols-3">
              {t.steps.map((s) => (
                <div key={s.step} className="rounded-[16px] border border-[#DCE2EA] bg-white p-6 shadow-card">
                  <span className="font-mono text-xs font-bold text-[#F2072A]">{s.step}</span>
                  <h3 className="mt-2 font-display text-lg font-bold text-[#202124]">{s.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-[#5C6470]">{s.copy}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
