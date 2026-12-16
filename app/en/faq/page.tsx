import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRight } from 'lucide-react';
import FAQSchema from '../../components/FAQSchema';
import BreadcrumbSchema from '../../components/BreadcrumbSchema';
import FaqTabsClient from '../../faq/FaqTabsClient';
import { EN_FAQ_GROUPS } from './faq-data';

export const metadata: Metadata = {
  title: 'Frequently Asked Questions (FAQ) | UGC VZ',
  description:
    'Direct answers about UGC VZ for international brands and German creators: pay-per-view campaigns, 15% included fee, 0% creator fee, B2B invoices, German ad disclosure and GDPR.',
  openGraph: {
    title: 'Frequently Asked Questions (FAQ) | UGC VZ',
    description:
      'Clear answers on hiring 800+ German UGC & B2B LinkedIn creators, budget caps, EU/non-EU invoicing and GDPR.',
    url: 'https://ugc-vz.de/en/faq',
    siteName: 'UGC VZ',
    locale: 'en_US',
    type: 'website',
  },
  alternates: {
    canonical: 'https://ugc-vz.de/en/faq',
    languages: {
      de: 'https://ugc-vz.de/faq',
      en: 'https://ugc-vz.de/en/faq',
      'x-default': 'https://ugc-vz.de/faq',
    },
  },
};

const allFaqItems = EN_FAQ_GROUPS.flatMap((group) => group.items);

export default function EnglishFAQPage() {
  const breadcrumbs = [
    { name: 'Home', url: 'https://ugc-vz.de/en' },
    { name: 'FAQ', url: 'https://ugc-vz.de/en/faq' },
  ];

  return (
    <div className="min-h-screen bg-white text-[#202124]">
      <FAQSchema faqItems={allFaqItems} />
      <BreadcrumbSchema items={breadcrumbs} />

      <section className="bg-[#F5F7FA] px-5 py-14 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-[880px] text-center">
          <p className="text-sm font-medium text-[#06458F]">Help &amp; Direct Answers</p>
          <h1 className="mt-2 font-display text-4xl font-bold leading-tight tracking-[-0.02em] sm:text-5xl">
            Frequently Asked Questions about UGC VZ
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-[#5C6470] sm:text-lg">
            Concise answers for international brands and DACH creators covering pay-per-view campaigns,
            budget caps, B2B invoicing, German disclosure rules and GDPR.
          </p>
        </div>
      </section>

      <section className="bg-white px-5 py-14 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-[820px]">
          <FaqTabsClient groups={EN_FAQ_GROUPS} ariaLabel="FAQ topic sections" />

          <div className="mt-14 rounded-[24px] bg-[#062A59] p-8 text-center text-[#F5F7FA] sm:p-10">
            <h2 className="font-display text-2xl font-bold sm:text-3xl">
              Still have a specific question?
            </h2>
            <p className="mx-auto mt-2.5 max-w-md text-sm leading-6 text-[#F5F7FA]/75 sm:text-base">
              Email hi@ugc-vz.de or book a 15-minute intro call with our Berlin team for DACH market entry.
            </p>
            <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                href="/contact"
                className="btn-press inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[#F5F7FA] px-6 text-sm font-semibold text-[#202124] hover:opacity-90"
              >
                <span>Contact our team</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
              <Link
                href="/brand?tab=signup"
                className="btn-press inline-flex min-h-[48px] items-center rounded-full border border-white/25 px-6 text-sm font-semibold text-[#F5F7FA] hover:border-white/60"
              >
                Start a campaign
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
