import type { Metadata } from 'next';
import { CREATOR_COUNT_LABEL } from '@/app/lib/creator-count';

export type SiteLocale = 'de' | 'en' | 'zh';
export type IntlLocale = 'en' | 'zh';
export type IntlPageKey = 'home' | 'brands' | 'b2b' | 'pricing' | 'creator';

const SITE_URL = 'https://ugc-vz.de';

const ROUTE_MAP: Record<IntlPageKey, Record<SiteLocale, string>> = {
  home: { de: '/', en: '/en', zh: '/zh' },
  brands: { de: '/brands', en: '/en/brands', zh: '/zh/brands' },
  b2b: { de: '/b2b', en: '/en/b2b', zh: '/zh/b2b' },
  pricing: { de: '/preise', en: '/en/pricing', zh: '/zh/pricing' },
  creator: { de: '/creator', en: '/en/creator', zh: '/zh/creator' },
};

export function detectLocaleFromPath(pathname: string | null | undefined): SiteLocale {
  const clean = (pathname || '/').trim();
  if (clean === '/en' || clean.startsWith('/en/')) return 'en';
  if (clean === '/zh' || clean.startsWith('/zh/')) return 'zh';
  return 'de';
}

export function getLocalizedPath(pathname: string | null | undefined, target: SiteLocale): string {
  const clean = (pathname || '/').replace(/\/+$/, '') || '/';

  for (const key of Object.keys(ROUTE_MAP) as IntlPageKey[]) {
    const entry = ROUTE_MAP[key];
    if (clean === entry.de || clean === entry.en || clean === entry.zh) {
      return entry[target];
    }
  }

  if (clean.startsWith('/brands/')) {
    return ROUTE_MAP.brands[target];
  }
  if (clean.startsWith('/creator/')) {
    return ROUTE_MAP.creator[target];
  }

  return ROUTE_MAP.home[target];
}

export function buildIntlMetadata(locale: IntlLocale, pageKey: IntlPageKey): Metadata {
  const copy = INTL_COPY[locale].meta[pageKey];
  const paths = ROUTE_MAP[pageKey];
  const canonical = `${SITE_URL}${paths[locale]}`;
  const ogLocale = locale === 'en' ? 'en_US' : 'zh_CN';

  const ogTitle = `${copy.title} | UGC VZ`;

  return {
    title: copy.title,
    description: copy.description,
    alternates: {
      canonical,
      languages: {
        de: `${SITE_URL}${paths.de}`,
        en: `${SITE_URL}${paths.en}`,
        'zh-Hans': `${SITE_URL}${paths.zh}`,
        'x-default': `${SITE_URL}${paths.de}`,
      },
    },
    openGraph: {
      title: ogTitle,
      description: copy.description,
      url: canonical,
      siteName: 'UGC VZ',
      locale: ogLocale,
      type: 'website',
      images: [
        {
          url: `${SITE_URL}/og-image.png`,
          width: 1200,
          height: 630,
          alt: ogTitle,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: ogTitle,
      description: copy.description,
      images: [`${SITE_URL}/og-image.png`],
    },
  };
}

export interface IntlDictionary {
  locale: IntlLocale;
  htmlLang: string;
  brandSignupHref: string;
  contactManagedHref: string;
  creatorSignupHref: string;
  header: {
    nav: Array<{ href: string; label: string }>;
    creatorSignupLabel: string;
    loginLabel: string;
    loginBrandTitle: string;
    loginBrandSub: string;
    loginCreatorTitle: string;
    loginCreatorSub: string;
    loginNewCreatorTitle: string;
    loginNewCreatorSub: string;
    primaryBrandCta: string;
    primaryCreatorCta: string;
    themeLight: string;
    themeDark: string;
  };
  meta: Record<IntlPageKey, { title: string; description: string }>;
  home: {
    badge: string;
    h1: string;
    subheadline: string;
    bullets: string[];
    primaryCta: string;
    secondaryCta: string;
    b2bCta: string;
    whyTitle: string;
    whySubtitle: string;
    whyCards: Array<{ title: string; copy: string }>;
    channelsTitle: string;
    channelsSubtitle: string;
    channels: Array<{ tag: string; title: string; copy: string; href: string; cta: string }>;
    stepsTitle: string;
    stepsSubtitle: string;
    steps: Array<{ step: string; title: string; copy: string }>;
    searchEyebrow: string;
    searchTitle: string;
    searchSubtitle: string;
    searchDefaultQuery: string;
    berlinCard: {
      eyebrow: string;
      quote: string;
      role: string;
      cta: string;
    };
    languageNote?: {
      badge: string;
      title: string;
      copy: string;
      points: string[];
      ctaLabel: string;
      emailHint: string;
    };
    comparison?: {
      title: string;
      subtitle: string;
      headers: string[];
      rows: string[][];
      footnote: string;
    };
    guideBlocks?: {
      title: string;
      subtitle: string;
      cards: Array<{ title: string; copy: string; href?: string; cta?: string }>;
    };
    faqTitle: string;
    faqs: Array<{ question: string; answer: string }>;
  };
  brands: {
    badge: string;
    h1: string;
    subheadline: string;
    directAnswer?: string;
    primaryCta: string;
    secondaryCta: string;
    formatsTitle: string;
    formats: Array<{ tag: string; title: string; priceHint: string; copy: string; points: string[] }>;
    pricingTable?: {
      title: string;
      subtitle: string;
      headers: string[];
      rows: string[][];
      footnote: string;
    };
    briefingGuide?: {
      title: string;
      subtitle: string;
      cards: Array<{ title: string; copy: string }>;
    };
    languageSupport?: {
      badge: string;
      title: string;
      copy: string;
      points: string[];
      ctaLabel: string;
    };
    complianceTitle: string;
    complianceCopy: string;
    compliancePoints: string[];
    searchTitle: string;
    searchSubtitle: string;
    searchDefaultQuery: string;
    faqTitle?: string;
    faqs?: Array<{ question: string; answer: string }>;
  };
  b2b: {
    badge: string;
    h1: string;
    subheadline: string;
    bullets: string[];
    primaryCta: string;
    secondaryCta: string;
    howEyebrow: string;
    howTitle: string;
    steps: Array<{ step: string; title: string; copy: string }>;
    tiersEyebrow: string;
    tiersTitle: string;
    selfServe: {
      badge: string;
      title: string;
      copy: string;
      points: string[];
      cta: string;
    };
    managed: {
      badge: string;
      title: string;
      copy: string;
      points: string[];
      cta: string;
    };
    searchTitle: string;
    searchSubtitle: string;
    searchDefaultQuery: string;
    faqs: Array<{ question: string; answer: string }>;
  };
  pricing: {
    badge: string;
    h1: string;
    subheadline: string;
    plans: Array<{
      badge: string;
      title: string;
      price: string;
      sub: string;
      points: string[];
      cta: string;
      href: string;
      highlighted?: boolean;
    }>;
    billingTitle: string;
    billingPoints: Array<{ title: string; copy: string }>;
    faqTitle: string;
    faqs: Array<{ question: string; answer: string }>;
  };
  creator: {
    badge: string;
    h1: string;
    subheadline: string;
    primaryCta: string;
    secondaryCta: string;
    benefits: Array<{ title: string; copy: string }>;
    stepsTitle: string;
    steps: Array<{ step: string; title: string; copy: string }>;
  };
}

export const INTL_COPY: Record<IntlLocale, IntlDictionary> = {
  en: {
    locale: 'en',
    htmlLang: 'en',
    brandSignupHref: '/brand?tab=signup&lang=en',
    contactManagedHref: '/contact?topic=intl-en',
    creatorSignupHref: '/creator#creator-form',
    header: {
      nav: [
        { href: '/en/brands', label: 'For Brands' },
        { href: '/en/b2b', label: 'B2B LinkedIn' },
        { href: '/brands/ugc-creator-finden', label: 'Find Creators' },
        { href: '/en/creator', label: 'For Creators' },
        { href: '/en/pricing', label: 'Pricing' },
      ],
      creatorSignupLabel: 'Join as Creator',
      loginLabel: 'Sign in',
      loginBrandTitle: 'Brand Portal',
      loginBrandSub: 'Campaigns & live reports',
      loginCreatorTitle: 'Creator Account',
      loginCreatorSub: 'Open existing profile',
      loginNewCreatorTitle: 'New Creator? Join free',
      loginNewCreatorSub: '0% platform fee for creators',
      primaryBrandCta: 'Launch in DACH',
      primaryCreatorCta: 'Join free',
      themeLight: 'Switch to light mode',
      themeDark: 'Switch to dark mode',
    },
    meta: {
      home: {
        title: `UGC Directory & Platform Germany: ${CREATOR_COUNT_LABEL} UGC Creators`,
        description: `UGC platform & directory in Germany: ${CREATOR_COUNT_LABEL} vetted native UGC creators in Germany for TikTok & Meta ads. German UI, English Berlin team, 0 EUR subscription.`,
      },
      brands: {
        title: `Hire German UGC Creators: ${CREATOR_COUNT_LABEL} Vetted Creators`,
        description:
          'Find vetted German UGC creators for TikTok, Meta ads and social media. Market rates 150-2,500 EUR, clear usage rights, German UI & English Berlin team.',
      },
      b2b: {
        title: 'B2B LinkedIn Creators in Germany & DACH',
        description:
          'Reach German B2B decision-makers through founders, operators and industry voices on LinkedIn. Fixed post rates, draft approval before posting and /r/CODE tracking.',
      },
      pricing: {
        title: 'Pricing for International Brands in Germany',
        description:
          '0 EUR monthly subscription, 15% service fee transparently included in your campaign budget, 0% fee for creators. EU & international invoicing from Berlin.',
      },
      creator: {
        title: 'Join UGC VZ as a German or Bilingual Creator',
        description:
          'Work with international and DACH brands on TikTok, Instagram, YouTube & LinkedIn. 0% creator fee, AI-assisted creator profile, fixed and pay-per-view briefs.',
      },
    },
    home: {
      badge: `UGC Directory Germany · ${CREATOR_COUNT_LABEL} Native DACH Creators`,
      h1: 'UGC Platform & Directory Germany: Hire Vetted UGC Creators in Germany',
      subheadline: `UGC VZ is a curated user-generated content platform and creator directory based in Germany with ${CREATOR_COUNT_LABEL} vetted native German-speaking creators across Germany, Austria and Switzerland (DACH). International DTC, TikTok Shop, Amazon DE and B2B SaaS brands use UGC VZ to launch authentic UGC video ads, photo and video packages, pay-per-view campaigns with a hard budget cap, or B2B LinkedIn creator collaborations with 0 EUR monthly subscription.`,
      bullets: [
        `${CREATOR_COUNT_LABEL} vetted native German UGC creators across Germany, Austria and Switzerland`,
        'Pay-per-View (CPM) with hard budget cap, fixed-price UGC video ads or B2B LinkedIn posts',
        '0 EUR monthly subscription, 15% service fee included in budget, 0% fee for creators',
        'German platform UI with full English support & managed DACH launches from our Berlin team',
      ],
      primaryCta: 'Start your German campaign',
      secondaryCta: 'Contact our Berlin team in English',
      b2bCta: 'Explore B2B LinkedIn Creators',
      languageNote: {
        badge: 'Transparent Language Note for International Brands',
        title: 'German platform interface, English-speaking Berlin team',
        copy: 'Our core website, creator profiles and self-serve workspace are in German because 100% of our creators are native German speakers producing content for Germany, Austria and Switzerland. You do not need a German-speaking team to work with us:',
        points: [
          'Speak with us in English: Our Berlin team (track by track GmbH / famefact) answers questions, reviews briefs, builds creator shortlists and runs managed DACH launches in fluent English.',
          'Search the German directory in English: Type your product, niche or target audience in English in the live search below to preview matching German content creators immediately.',
          'English briefs accepted: Most vetted creators based in Germany understand English campaign briefs and write natural German scripts and hooks.',
          'Clean international B2B billing: Formal invoices from Berlin, Germany with EU reverse-charge or non-EU export VAT rules.',
        ],
        ctaLabel: 'Message our Berlin team in English',
        emailHint: 'Or email us directly in English at hi@ugc-vz.de',
      },
      whyTitle: 'Why a dedicated German UGC platform outperforms translated ads and generic marketplaces',
      whySubtitle:
        'DACH is Europe’s largest e-commerce and B2B market with over 100M consumers, and German shoppers spot translated copy, dubbed audio and synthetic AI UGC video immediately.',
      whyCards: [
        {
          title: 'Authentic content from real native creators drives higher conversion',
          copy: 'German audiences expect natural phrasing, cultural fit and credible social proof from real people using your products or services. Native UGC ads consistently outperform dubbed US/UK creatives and AI UGC video tools on TikTok and Instagram.',
        },
        {
          title: 'Built-in German compliance, usage rights and B2B invoicing',
          copy: 'German ad disclosure rules (#Anzeige / Werbung), clear usage rights for paid social and Spark Ads, GDPR contact protection and formal VAT / reverse-charge invoices from track by track GmbH (Berlin) are built into the workflow.',
        },
        {
          title: 'Predictable marketing campaigns with zero subscription lock-in',
          copy: 'Test Germany without monthly SaaS retainers. Pay either per 1,000 verified organic views up to a fixed budget cap or agree fixed per-video rates for high-performing ad creatives.',
        },
      ],
      comparison: {
        title: 'Top user-generated content platforms and agencies in Germany compared',
        subtitle:
          'How UGC VZ compares to per-video marketplaces, traditional UGC agencies in Germany and synthetic AI video tools for DACH marketing strategy.',
        headers: ['Option for Germany / DACH', 'Subscription & Fees', 'Campaign Models', 'Creator Pool & Quality', 'English Support'],
        rows: [
          [
            'UGC VZ (German UGC Directory & Platform)',
            '0 EUR subscription; 15% service fee included in budget, 0% fee for creators',
            'Pay-per-View (hard budget cap), fixed-price UGC videos, retainers, B2B LinkedIn',
            `${CREATOR_COUNT_LABEL} vetted native DACH creators with portfolios and price benchmarks`,
            'German UI; fluent English Berlin team, English search & optional managed launch',
          ],
          [
            'Per-Video Marketplaces (e.g., Speekly, Influee, Youdji)',
            'Per-video packages or monthly SaaS subscriptions plus usage-rights add-ons',
            'Primarily fixed-price single videos and bundles',
            'Mixed local and international pools; variable DACH depth by niche',
            'English UI available; self-serve ticket support',
          ],
          [
            'Traditional UGC Agency in Germany',
            'Monthly retainers or higher project minimums',
            'Managed production packages and creative direction',
            'Agency-selected shortlist; less direct visibility into full directory',
            'Usually bilingual account management at agency pricing',
          ],
          [
            'AI UGC Video Generators',
            'Monthly SaaS subscription',
            'Synthetic avatar video drafts only',
            'No real customers or real product handling; low trust in skeptical German feeds',
            'English UI, weak cultural authenticity for DACH',
          ],
        ],
        footnote:
          'Need a detailed German-language feature and pricing comparison across 11 platforms with sources? See our verified comparison hub at ugc-vz.de/vergleich.',
      },
      channelsTitle: 'Types of content and growth channels on UGC VZ',
      channelsSubtitle: 'Combine short-form UGC video ads for social media platforms with trusted B2B LinkedIn voices in one directory.',
      channels: [
        {
          tag: 'DTC · E-Commerce · TikTok Shop DE',
          title: 'German UGC Ads, Video Ads & Pay-per-View Campaigns',
          copy: 'Commission short-form product demos, unboxings, testimonials, photo and video assets, and Spark Ads in native German for TikTok, Instagram Reels, Meta Ads, YouTube Shorts and Amazon DE. Drive engagement and conversions with real creators.',
          href: '/en/brands',
          cta: 'Hire German UGC Creators',
        },
        {
          tag: 'B2B SaaS · Tech · Enterprise',
          title: 'German B2B LinkedIn Creators & Industry Voices',
          copy: 'Reach German founders, CMOs, RevOps, HR and engineering decision-makers through authentic German LinkedIn posts. Review drafts before publishing and measure real clicks per creator via /r/CODE tracking.',
          href: '/en/b2b',
          cta: 'Explore B2B LinkedIn Creators',
        },
      ],
      stepsTitle: 'How to launch a German UGC campaign in 4 steps',
      stepsSubtitle: 'Run self-serve campaigns or ask our Berlin team to set everything up with you in English.',
      steps: [
        {
          step: '01',
          title: 'Define brief, formats and usage rights',
          copy: 'Share your product, target audience, desired types of content (hooks, unboxing, testimonial, product demo) and usage rights. Choose Pay-per-View, Fixed Price, TikTok Shop or B2B LinkedIn.',
        },
        {
          step: '02',
          title: 'Browse top UGC creators in Germany',
          copy: 'Search our vetted creator directory by niche, city, content style or social media channels and invite matching creators straight into your UGC campaign.',
        },
        {
          step: '03',
          title: 'Review creatives and verify results',
          copy: 'Check submitted videos or B2B drafts before payout. Track verified views, engagement and /r/CODE clicks inside one shareable campaign report.',
        },
        {
          step: '04',
          title: 'Capped budget and German invoice',
          copy: 'Your budget stays strictly capped inside your account. Receive one clean German B2B invoice from track by track GmbH (Berlin) while UGC VZ pays all creators centrally.',
        },
      ],
      guideBlocks: {
        title: 'Best practices and tips for brands entering Germany with UGC',
        subtitle: 'Practical benchmarks for international teams comparing influencer marketing, UGC content creation and local creator sourcing.',
        cards: [
          {
            title: 'User-generated content vs. influencer marketing in Germany',
            copy: 'With classic influencer marketing you pay for follower reach on someone else’s profile. With a UGC creator you buy authentic content creation and usage rights to run as paid video ads on your own TikTok and Instagram ad accounts. Follower count matters far less than hooks, natural delivery and conversion.',
          },
          {
            title: 'UGC video pricing and usage rights in Germany',
            copy: 'Across Germany, a single native UGC video typically ranges from 150 to 2,500 EUR depending on format, length, extra hooks, raw footage and paid-ads usage rights (6 to 24 months). Always separate organic rights from paid social and Spark Ads upfront.',
            href: '/en/pricing',
            cta: 'View transparent platform pricing',
          },
          {
            title: 'Steps to become a UGC creator in Germany',
            copy: 'Are you a German or bilingual content creator looking to become a UGC creator and work with international brands? Build 3 to 6 sample videos, publish a clear portfolio and create your free profile on UGC VZ with 0% creator fees and zero exclusivity.',
            href: '/en/creator',
            cta: 'Join free as a creator',
          },
        ],
      },
      searchEyebrow: 'Live German UGC Creator Directory',
      searchTitle: 'Preview vetted UGC creators in Germany right now',
      searchSubtitle:
        'Describe your product or niche in English or German (e.g. skincare, consumer tech, supplements, fitness, B2B SaaS) to search real DACH creator profiles.',
      searchDefaultQuery: 'Native German skincare and beauty UGC creator for TikTok and Instagram Reels',
      berlinCard: {
        eyebrow: 'Your English-speaking Berlin partner for Germany & DACH',
        quote:
          'Even though our creator directory interface is in German, you can talk to us directly in English anytime. Whether you want quick self-serve testing or a fully managed German UGC launch, our Berlin team bridges the gap.',
        role: 'Florian Runge · Brand Partnerships, UGC VZ (track by track GmbH / famefact Berlin)',
        cta: 'Book a 15-min DACH intro call (EN)',
      },
      faqTitle: 'Frequently asked questions about our German UGC platform',
      faqs: [
        {
          question: 'Is the UGC VZ platform in German, and can international brands work with you in English?',
          answer:
            'Yes, the core website and creator workspace are in German because all creators are native German speakers for DACH. However, our Berlin team speaks fluent English, the directory search understands English queries, creators accept English briefs, and you can contact us directly at hi@ugc-vz.de for English onboarding or managed campaign delivery.',
        },
        {
          question: 'What is a UGC platform and how does UGC VZ differ from agencies or marketplaces?',
          answer:
            'A user-generated content platform connects brands with vetted content creators who produce authentic short-form videos and photos for social media and paid ads. Unlike subscription marketplaces or retainer agencies, UGC VZ charges 0 EUR monthly subscription, includes a flat 15% fee inside your campaign budget cap and charges creators 0%.',
        },
        {
          question: 'How much do UGC videos and campaigns cost in Germany?',
          answer:
            'Market rates for individual German UGC videos typically range from 150 to 2,500 EUR depending on format (social clip, product review, testimonial, tutorial) and paid-ads usage rights. On UGC VZ you can also run pay-per-view campaigns with a hard budget cap (typically 2 to 6 EUR per 1,000 verified views).',
        },
        {
          question: 'Can we run campaigns on UGC VZ if our company is registered outside Germany?',
          answer:
            'Yes. Companies from the US, UK, EU, Asia and worldwide regularly book German creators through UGC VZ. You receive compliant B2B invoices from track by track GmbH in Berlin, Germany with EU reverse-charge or non-EU export VAT treatment.',
        },
        {
          question: 'What are the most popular social media platforms for UGC ads in Germany?',
          answer:
            'For consumer UGC ads and short-form video in Germany, TikTok (including Spark Ads and TikTok Shop DE), Instagram Reels, Meta Ads and YouTube Shorts lead performance. For B2B SaaS and enterprise marketing in DACH, LinkedIn is the top channel.',
        },
        {
          question: 'How does shipping physical products to creators based in Germany work?',
          answer:
            'Once you match with creators inside your campaign, you ship products directly from your EU/German warehouse or coordinate seeding through our Berlin managed service. For apps, SaaS, digital services and B2B LinkedIn campaigns, no physical shipping is required.',
        },
      ],
    },
    brands: {
      badge: `Hire German UGC Creators · ${CREATOR_COUNT_LABEL} Vetted DACH Profiles`,
      h1: 'Hire German UGC Creators for Ads & Social Media Content',
      subheadline:
        'Find vetted UGC creators based in Germany, Austria and Switzerland who produce authentic, high-converting German UGC videos for TikTok, Instagram Reels, Meta Ads, YouTube Shorts and Amazon DE.',
      directAnswer: `To hire UGC creators in Germany without monthly subscriptions, messy spreadsheets or agency retainers, global brands search ${CREATOR_COUNT_LABEL} vetted German content creators on UGC VZ by niche, content style and portfolio. Typical user-generated content rates range from 150 to 2,500 EUR per video depending on types of content and usage rights, or brands launch budget-capped pay-per-view campaigns (15% service fee included in budget, 0% fee for creators).`,
      primaryCta: 'Create free Brand account',
      secondaryCta: 'Contact our Berlin team in English',
      formatsTitle: 'Campaign models to work with creators on UGC videos and UGC ads',
      formats: [
        {
          tag: 'Performance & Awareness',
          title: 'Pay-per-View (CPM / TKP) with Hard Budget Cap',
          priceHint: 'Typical: 2 to 6 EUR / 1,000 verified views',
          copy: 'Vetted German creators publish authentic short-form videos on TikTok and Instagram Reels or YouTube Shorts. You only pay for verified organic views up to your fixed budget cap.',
          points: ['Zero wasted spend on low-view posts', 'Ideal for DACH launches, social proof & engagement and conversions', 'Automatic view tracking & shareable client report'],
        },
        {
          tag: 'Paid Social & Amazon DE',
          title: 'Fixed-Price UGC Videos, Spark Ads & Partnership Ads',
          priceHint: 'Market range: 150 to 2,500 EUR / video (social clips avg. 350 EUR)',
          copy: 'Receive ad-ready German UGC video files (hooks, problem/solution, unboxings, testimonials) tailored to your brand\'s target audience for Meta Partnership Ads, TikTok Spark Ads and Amazon DE listings.',
          points: ['Clear paid-ads usage rights agreed upfront', 'Native German phrasing, pacing & subtitles for ads and social', 'Multiple 3-second hooks for creative testing'],
        },
        {
          tag: 'Social Commerce & Retainers',
          title: 'TikTok Shop Germany, Retainers & Affiliate Bundles',
          priceHint: 'Fixed fee or monthly retainer + optional % commission',
          copy: 'Build ongoing collaboration with the best UGC creators in Germany for TikTok Shop Germany, localized Shopify stores or monthly always-on UGC content marketing batches.',
          points: ['Dedicated /r/CODE click tracking per creator', 'Supports product variant selection on application', 'Scalable from 3 test creators to 50+ without manual spreadsheets'],
        },
      ],
      pricingTable: {
        title: 'What top UGC creators in Germany charge for UGC videos (2026 rates)',
        subtitle:
          'Transparent DACH production benchmarks so international teams can budget a successful UGC campaign accurately before sending a brief for products or services.',
        headers: ['UGC Video Format', 'Typical Length', 'Average Rate (DE)', 'Market Range', 'Common Usage'],
        rows: [
          ['Social Clip / Ad Creative', '15-30 sec', '350 EUR', '150-600 EUR', 'TikTok and Instagram Reels, Meta Ads'],
          ['Product Review / Demo / Unboxing', '45-60 sec', '650 EUR', '300-1,200 EUR', 'Product pages, Amazon DE, YouTube'],
          ['Customer Testimonial', '60-90 sec', '850 EUR', '400-1,500 EUR', 'Landing pages, retargeting, email'],
          ['How-To / App Tutorial', '90-120 sec', '1,100 EUR', '500-2,000 EUR', 'SaaS onboarding, YouTube, help center'],
          ['Branded Story / Multi-Scene', '120+ sec', '1,500 EUR', '800-2,500 EUR', 'High-production ads, launches'],
        ],
        footnote:
          'Add-on benchmarks: Paid-ads usage rights (6-12 months) typically add +30% to +100%; exclusive 24-month rights +80% to +150%; raw footage +30% to +50%; 3/5/10-video bundles often save 10-20% per video.',
      },
      briefingGuide: {
        title: 'Brief and best practices: How global brands hire UGC creators and manage UGC content',
        subtitle: 'Four practical levers that help you find creators, create UGC efficiently and turn creator collaborations into measurable conversions across German social media channels.',
        cards: [
          {
            title: '1. Select suitable creators by portfolio and content style',
            copy: 'Skip follower vanity metrics. Review each creator\'s portfolio for the first three seconds (hook), natural German speech, clean daylight and whether a UGC creator based in Germany matches your brand\'s real target audience.',
          },
          {
            title: '2. Write a sharp 1-page campaign brief',
            copy: 'Give every content creator focused on your niche clear guardrails without over-scripting every word: USP of your products or services, pain point, 2 to 3 hook angles, mandatory shots, compliance no-gos and exact deliverables.',
          },
          {
            title: '3. Separate authentic user generated content from influencer reach',
            copy: 'Unlike an influencer deal built around posting to a personal audience on Instagram or YouTube, authentic content from UGC creators gives you testable high-quality content to scale inside your own paid ad accounts as UGC ads.',
          },
          {
            title: '4. Work with creators directly or via our Berlin team',
            copy: 'Invite creators directly inside UGC VZ with centralized payout and one German invoice, or rely on our Berlin agency team (famefact) with years of experience in social media for German casting, script QA and managed delivery.',
          },
        ],
      },
      languageSupport: {
        badge: 'English Support · Berlin Team',
        title: 'German website interface, direct English contact in Berlin',
        copy: 'Our directory and creator portal run in German to keep onboarding frictionless for native German creators. International brands never get stuck on language:',
        points: [
          'Search our German creator pool using English prompts directly below.',
          'Submit briefs in English or let our Berlin team localize your angles for German consumers.',
          'Contact us directly in English via hi@ugc-vz.de or book an intro call for a curated shortlist.',
        ],
        ctaLabel: 'Talk to our Berlin team in English',
      },
      complianceTitle: 'German market specifics and compliance handled cleanly',
      complianceCopy:
        'Germany enforces strict consumer trust standards, copyright law (§ 31 UrhG) and advertising disclosure rules. UGC VZ is built and operated in Berlin by track by track GmbH (famefact) specifically for DACH.',
      compliancePoints: [
        'Built-in German ad disclosure checklists (#Anzeige / Werbung) for every campaign brief',
        'Vetted creator profiles with real portfolios, niches, formats and Steckbrief media kits',
        'GDPR-compliant private contact protection until a brand explicitly invites or matches',
        'Direct English-speaking support from Berlin plus formal German B2B invoices (EU reverse-charge & non-EU)',
      ],
      searchTitle: 'Find UGC creators in Germany right now',
      searchSubtitle: 'Test our German creator directory in English or German and inspect real portfolios immediately.',
      searchDefaultQuery: 'German UGC creator for consumer electronics unboxing and product demo',
      faqTitle: 'FAQ: Hiring German UGC creators for international brands',
      faqs: [
        {
          question: 'How do I find vetted UGC creators based in Germany?',
          answer:
            'Use the live search above in English or German to filter 800+ native DACH profiles by niche, format and portfolio. You can review sample videos immediately and launch a brief in your free Brand account, or ask our Berlin team in English for a curated shortlist.',
        },
        {
          question: 'How much do German UGC creators actually get paid per video?',
          answer:
            'In Germany, individual UGC videos typically cost between 150 and 2,500 EUR. Short social clips (15-30s) average around 350 EUR, product demos around 650 EUR and testimonials around 850 EUR, plus agreed usage rights for paid social ads.',
        },
        {
          question: 'Can we brief German content creators in English?',
          answer:
            'Yes. Most German UGC creators work comfortably from concise English briefs while delivering natural, idiomatic German scripts and voiceovers. If you prefer localized German briefings and quality review, our Berlin team handles that for you.',
        },
        {
          question: 'What is the difference between hiring an influencer and a UGC creator in Germany?',
          answer:
            'An influencer charges for access to their own followers and reach. A UGC creator is hired specifically to produce authentic video and photo assets that your brand owns usage rights to run on TikTok Ads, Meta Ads, Amazon DE and landing pages.',
        },
        {
          question: 'Are we tied into a monthly subscription or agency retainer?',
          answer:
            'No. UGC VZ has 0 EUR monthly subscription and no setup fee. Our 15% service fee is included transparently inside your campaign budget cap, and creators keep 100% of their rate (0% creator fee).',
        },
        {
          question: 'Can creators in Germany also sign up on UGC VZ?',
          answer:
            'Yes. German and bilingual creators looking for the steps to become a UGC creator and collaborate with global brands can create a free profile at ugc-vz.de/en/creator with 0% platform fee and no exclusivity.',
        },
      ],
    },
    b2b: {
      badge: 'UGC VZ B2B · LinkedIn Creators in Germany & DACH',
      h1: 'Reach German B2B buyers through trusted LinkedIn voices',
      subheadline:
        'Skip expensive, ignored LinkedIn cold ads. Partner with German founders, operators and domain experts who already have the trust of your DACH ICP — with draft approval and click tracking built in.',
      bullets: [
        'Transparent fixed rates per LinkedIn post, zero monthly subscription',
        'Draft review & approval inside the portal before any post goes live',
        'Individual /r/CODE tracking link per creator for clear click attribution',
        'Self-serve workspace or fully managed DACH B2B program from Berlin',
      ],
      primaryCta: 'Launch a B2B LinkedIn campaign',
      secondaryCta: 'Request Managed B2B Shortlist',
      howEyebrow: 'Built for SaaS, AI, FinTech & Enterprise teams',
      howTitle: 'From ICP brief to approved German LinkedIn posts',
      steps: [
        {
          step: '01',
          title: 'Define ICP & match experts',
          copy: 'Select the B2B LinkedIn Post preset in our Campaign Wizard or filter the directory by LinkedIn (B2B), role and audience.',
        },
        {
          step: '02',
          title: 'Approve draft before posting',
          copy: 'Creators write authentic German Fachposts in their own voice. You review and approve every draft before publication.',
        },
        {
          step: '03',
          title: 'Publish + /r/CODE tracking',
          copy: 'Posts go live on the creator’s personal LinkedIn profile with a dedicated /r/CODE link so you measure real clicks per creator.',
        },
        {
          step: '04',
          title: 'Protected payout & report',
          copy: 'Budget stays protected until publication is verified. Export CSV or share a live campaign report link with leadership.',
        },
      ],
      tiersEyebrow: 'Two ways to run B2B in DACH',
      tiersTitle: 'Self-serve testing or Managed B2B program',
      selfServe: {
        badge: 'Self-Serve · 0 EUR / month',
        title: 'Run directly in the Brand Workspace',
        copy: 'Ideal for SaaS and marketing teams testing their first 2 to 6 German LinkedIn creators quickly without retainers.',
        points: ['No subscription, no minimum budget', '15% service fee transparently inside budget', 'Dedicated /r/CODE links & live report'],
        cta: 'Create free Brand account',
      },
      managed: {
        badge: 'Managed B2B · famefact Berlin',
        title: 'Ongoing DACH B2B Creator Program',
        copy: 'Our Berlin team handles German ICP research, creator sourcing, briefing localization, draft QA and monthly executive reporting.',
        points: ['Curated shortlist of vetted German domain voices', 'Editorial German QA before every post goes live', 'Dedicated Berlin contact (Florian Runge)'],
        cta: 'Request Managed B2B setup',
      },
      searchTitle: 'Browse German B2B & Business creators',
      searchSubtitle: 'LinkedIn (B2B) is already pre-selected. Search by your vertical (e.g. B2B SaaS, AI, HR, Finance, Sales) or switch networks anytime.',
      searchDefaultQuery: 'German B2B LinkedIn creator for SaaS, AI and tech decision makers',
      faqs: [
        {
          question: 'What does a German B2B LinkedIn post cost?',
          answer:
            'Typical fixed rates range between 400 and 2,000 EUR per post depending on audience seniority and reach. Our 15% service fee is included in your budget cap; creators pay 0%.',
        },
        {
          question: 'Can international B2B SaaS companies approve German drafts in English?',
          answer:
            'Yes. You can review drafts directly in the portal and request edits prior to posting, or have our Berlin team handle native German editorial review.',
        },
      ],
    },
    pricing: {
      badge: 'Transparent Pricing · No Subscription Lock-In',
      h1: 'Simple pricing for your Germany & DACH launch',
      subheadline:
        'Start self-serve with zero monthly subscription fees, or partner with our Berlin team for a turnkey DACH creator rollout.',
      plans: [
        {
          badge: 'Self-Serve · Most Flexible',
          title: 'Brand Workspace',
          price: '0 EUR / mo',
          sub: '15% service fee transparently included in your campaign budget · 0% fee for creators',
          points: [
            'Unlimited campaign briefs (PPV, Fixed UGC, TikTok Shop, B2B LinkedIn)',
            'Full access to DACH creator search & direct 1-click invites',
            'Voice/URL AI Campaign Wizard + /r/CODE click tracking',
            'Shareable live reports & CSV exports',
          ],
          cta: 'Create free Brand account',
          href: '/brand?tab=signup&lang=en',
        },
        {
          badge: 'Managed DACH Launch · Berlin Team',
          title: 'Turnkey Germany Rollout',
          price: 'Custom package',
          sub: 'Operated by famefact / track by track GmbH in Berlin for international brands',
          points: [
            'German briefing localization & local market angle strategy',
            'Hand-picked German UGC or B2B LinkedIn creator shortlists',
            'End-to-end creator outreach, shipping coordination & QA',
            'Direct English contact in Berlin (Florian Runge)',
          ],
          cta: 'Request DACH launch proposal',
          href: '/contact?topic=intl-en-managed',
          highlighted: true,
        },
      ],
      billingTitle: 'International billing & compliance made simple',
      billingPoints: [
        {
          title: 'Official German B2B invoicing',
          copy: 'All invoices are issued by track by track GmbH (Berlin, Germany) with proper VAT ID handling (EU Reverse Charge / non-EU export rules where applicable).',
        },
        {
          title: 'Hard budget cap protection',
          copy: 'Whether you run Pay-per-View or fixed-price posts, your spend never exceeds your chosen campaign budget cap.',
        },
        {
          title: '0% fee for creators = better talent',
          copy: 'Because creators keep 100% of their rate on UGC VZ, top German UGC and LinkedIn creators respond faster and accept fair pricing.',
        },
      ],
      faqTitle: 'Pricing FAQ',
      faqs: [
        {
          question: 'How is the 15% service fee calculated?',
          answer:
            'The 15% platform service fee is transparently included inside your campaign budget cap (e.g., for a 2,000 EUR total budget, 1,700 EUR goes directly to creators and 300 EUR covers platform & payment infrastructure).',
        },
        {
          question: 'Can we start with a small Germany test budget?',
          answer:
            'Yes. Many international brands start with a 1,000 to 3,000 EUR test campaign (e.g. 5 to 10 German UGC videos or 3 to 4 B2B LinkedIn posts) before scaling.',
        },
      ],
    },
    creator: {
      badge: 'For Creators in Germany, Austria & Switzerland',
      h1: 'Create for international & DACH brands with 0% creator fees',
      subheadline:
        'Keep 100% of your agreed rate or pay-per-view payout. Build your StudiVZ-inspired Creator Steckbrief in 2 minutes with AI auto-fill from your social links or PDF media kit.',
      primaryCta: 'Create free Creator profile',
      secondaryCta: 'Open existing Creator account',
      benefits: [
        {
          title: '0% platform commission for creators',
          copy: 'Brands fund the platform fee. Whatever fixed fee or rate per 1,000 views you see is what you earn.',
        },
        {
          title: 'Bilingual & B2B opportunities',
          copy: 'International brands entering Germany actively look for native German UGC creators and LinkedIn domain voices.',
        },
        {
          title: 'AI Auto-Fill & Opt-in Public Media Kit',
          copy: 'Upload your PDF portfolio or paste your TikTok/Instagram/LinkedIn links to prefill your Steckbrief automatically. Public sharing is strictly opt-in.',
        },
      ],
      stepsTitle: 'How to join UGC VZ',
      steps: [
        { step: '01', title: 'Sign up in 2 minutes', copy: 'Enter your name, email and social links (or upload your PDF media kit for AI auto-fill).' },
        { step: '02', title: 'Verify & customize your Steckbrief', copy: 'Verify your account via 6-digit code, optionally enable B2B LinkedIn Creator status or your shareable /c/ID link.' },
        { step: '03', title: 'Apply or get nudged into briefs', copy: 'Receive direct project invites from brands and apply to open campaigns with clear budgets upfront.' },
      ],
    },
  },

  zh: {
    locale: 'zh',
    htmlLang: 'zh-Hans',
    brandSignupHref: '/brand?tab=signup&lang=zh',
    contactManagedHref: '/contact?topic=intl-zh',
    creatorSignupHref: '/creator#creator-form',
    header: {
      nav: [
        { href: '/zh/brands', label: '品牌出海' },
        { href: '/zh/b2b', label: 'B2B LinkedIn' },
        { href: '/brands/ugc-creator-finden', label: '查找达人' },
        { href: '/zh/creator', label: '创作者入驻' },
        { href: '/zh/pricing', label: '透明定价' },
      ],
      creatorSignupLabel: '创作者注册',
      loginLabel: '登录',
      loginBrandTitle: '品牌工作台',
      loginBrandSub: '管理德国投放与数据报告',
      loginCreatorTitle: '创作者后台',
      loginCreatorSub: '登录已有达人档案',
      loginNewCreatorTitle: '新创作者？免费入驻',
      loginNewCreatorSub: '免费注册 · 创作者 0% 抽成',
      primaryBrandCta: '开启德国投放',
      primaryCreatorCta: '免费入驻',
      themeLight: '切换浅色模式',
      themeDark: '切换深色模式',
    },
    meta: {
      home: {
        title: '德国本土 UGC 与 LinkedIn 达人营销平台 | 中国品牌出海德语区 (DACH)',
        description:
          '助力中国出海品牌、TikTok Shop 德国站、Amazon 德国站及 B2B SaaS 企业对接真实德语母语 UGC 与 LinkedIn 达人。无月费、预算封顶、柏林本土团队合规护航。',
      },
      brands: {
        title: '中国品牌出海德国：本土德语 UGC 视频与 TikTok 达人投放',
        description:
          '直连德国、奥地利、瑞士本土实拍达人，覆盖 TikTok、Instagram Reels、YouTube Shorts、TikTok Shop 德国站与 Amazon DE。按真实播放量付费或一口价买断素材。',
      },
      b2b: {
        title: '德国及德语区 B2B LinkedIn 行业 KOL 营销',
        description:
          '通过德国本土创始人、行业专家与高管的 LinkedIn 个人账号精准触达德语区 B2B 决策者。发布前审稿、专属 /r/CODE 点击追踪、透明一口价。',
      },
      pricing: {
        title: '德国达人投放价格与出海套餐 | 无月费透明定价',
        description:
          '0 欧元月费订阅，15% 平台服务费透明包含在预算上限内，达人 0% 抽成。德国柏林主体 (track by track GmbH) 正规开票，支持自助投放与全托管服务。',
      },
      creator: {
        title: '德语区与中德双语 UGC / LinkedIn 创作者免费入驻',
        description:
          '对接出海德国的国际品牌与德语区本土品牌。创作者 0% 抽成，支持社交主页与 PDF 作品集 AI 自动建档，覆盖 TikTok、Instagram、YouTube 与 LinkedIn。',
      },
    },
    home: {
      badge: '中国品牌出海德国 · 覆盖德国 / 奥地利 / 瑞士 (DACH)',
      h1: '用德国本土真实达人，快速打开德语区市场',
      subheadline:
        '德国消费者对机翻字幕、AI 配音和生硬广告极度敏感。UGC VZ 帮助中国出海品牌、TikTok Shop 德国站、Amazon 德国站及 B2B 科技企业直接对接德语母语 UGC 与 LinkedIn 达人，由柏林本土团队提供合规与落地支持。',
      bullets: [
        '100% 德语母语本土创作者，覆盖德国、奥地利与瑞士（1 亿+ 高消费力市场）',
        '灵活支持按真实播放量付费（TKP/CPM 预算封顶）或一口价买断投放素材',
        '0 欧元月费订阅，15% 平台服务费透明包含在预算内，达人 0% 抽成响应更快',
        '支持自助快速测品，也可选择柏林本土团队（famefact）全托管德语出海服务',
      ],
      primaryCta: '立即创建德国投放任务',
      secondaryCta: '联系柏林团队咨询出海',
      b2bCta: '了解德国 B2B LinkedIn 达人',
      whyTitle: '为什么中国品牌进军德国，必须做本土化达人内容？',
      whySubtitle:
        '德语区（DACH）是欧洲最大的电商与 B2B 市场，但德国买家极度看重真实评测、本土口音与合规背书。',
      whyCards: [
        {
          title: '母语实拍转化率远高于 AI 配音',
          copy: '德国用户一眼就能识别英文直译或 AI 配音素材。由德国本土达人在真实家庭/办公场景拍摄的德语开箱与痛点评测，在 Meta、TikTok 广告和 Amazon 德国站表现更稳健。',
        },
        {
          title: '德国广告合规与正规发票省心落地',
          copy: '内置德国法规要求的广告标注提醒（#Anzeige / Werbung）与明确商用授权流程，并由德国柏林主体 track by track GmbH 开具规范 B2B 账单，方便跨境财务合规。',
        },
        {
          title: '无年框绑定，预算封顶小步快跑',
          copy: '无需动辄数万欧元的传统欧洲代理年框。先用 1,000 至 3,000 欧元预算测试德国本土达人素材与点击转化，所有播放量与 /r/CODE 点击实时可查。',
        },
      ],
      channelsTitle: '两大德语区增长引擎，一站打通 C 端与 B 端',
      channelsSubtitle: '无论是跨境电商爆品打法，还是工业/SaaS/新能源出海获客，都可在同一后台管理。',
      channels: [
        {
          tag: '跨境 DTC · TikTok Shop 德国站 · Amazon DE',
          title: '德国本土 UGC 短视频与按播放量投放',
          copy: '批量产出德语母语产品测评、开箱、痛点对比短视频，支持 TikTok、Instagram Reels、YouTube Shorts 自然流按播放量付费或买断信息流广告素材。',
          href: '/zh/brands',
          cta: '查看出海品牌 UGC 方案',
        },
        {
          tag: 'B2B SaaS · AI 工具 · 工业与科技出海',
          title: '德国 B2B LinkedIn 行业专家 / KOL 推广',
          copy: '通过德国本土企业创始人、高管与垂直行业专家的个人 LinkedIn 发帖，精准触达德语区采购与技术决策者。支持发布前审稿与 /r/CODE 专属点击归因。',
          href: '/zh/b2b',
          cta: '查看德国 B2B LinkedIn 方案',
        },
      ],
      stepsTitle: '4 步启动你的德国本土达人投放',
      stepsSubtitle: '英文或德文皆可沟通，系统与柏林团队帮你跨越语言与时差门槛。',
      steps: [
        {
          step: '01',
          title: '5 步向导快速生成德语投放需求',
          copy: '粘贴产品官网链接或语音/文字口述卖点，AI 向导自动梳理投放 Brief，可选按播放量付费、一口价视频、TikTok Shop 或 B2B LinkedIn。',
        },
        {
          step: '02',
          title: '筛选并一键邀请匹配达人',
          copy: '按类目（3C 电子、美妆护肤、家居户外、健身、SaaS 等）、城市或平台筛选德国达人库，一键“轻戳邀请”加入项目。',
        },
        {
          step: '03',
          title: '审核内容并实时追踪点击与播放',
          copy: '在后台筛选报名达人、B2B 稿件发布前先审后发，统一查看核验播放量、互动率及每位达人的 /r/CODE 专属链接点击数据。',
        },
        {
          step: '04',
          title: '预算封顶保护与德国主体开票',
          copy: '预算安全托管在品牌钱包中，永不超支；完成核验后结算，并获取柏林主体 track by track GmbH 出具的标准商业发票。',
        },
      ],
      searchEyebrow: '实时体验德国达人库',
      searchTitle: '现在就搜索匹配的德语本土达人',
      searchSubtitle:
        '支持直接输入英文或德文关键词（如 3C 电子、护肤、宠物、家居、B2B SaaS），实时预览德语区真实达人档案。',
      searchDefaultQuery: 'German UGC creator for consumer electronics, smart home and tech unboxing',
      berlinCard: {
        eyebrow: '你的柏林本土出海合作伙伴',
        quote:
          '很多海外及中国出海品牌在德国推广时，把大量时间消耗在冷启动找达人和踩坑合规上。无论你想先自助小预算测品，还是需要我们柏林团队全权操盘德国市场，都欢迎直接联系我沟通。',
        role: 'Florian Runge · 品牌合作负责人，UGC VZ（德国柏林 famefact 团队）',
        cta: '预约 15 分钟德国出海沟通',
      },
      faqTitle: '中国及海外品牌出海德国常见问题',
      faqs: [
        {
          question: '中国大陆、香港或新加坡主体可以直接在 UGC VZ 投放吗？',
          answer:
            '可以。海外及中国跨境企业均可免费注册品牌账号并投放德语区达人。我们由德国柏林主体 track by track GmbH 出具正规国际 B2B 发票，按欧盟外企业出口税务规则合规处理。',
        },
        {
          question: '团队里没有会德语的同事，能顺利对接德国达人吗？',
          answer:
            '可以。绝大多数德国达人都能顺畅阅读英文 Brief，并用自然地道的德语母语完成脚本与拍摄。如果您希望由本土专家负责德语脚本本地化、选人把关与寄样协调，可直接选择我们的柏林全托管服务。',
        },
        {
          question: '跨境实物产品如何寄样给德国达人？',
          answer:
            '建议优先使用德国海外仓（如 Amazon FBA 多渠道配送或欧洲仓）直发给已选中的达人，2-3 天即可送达；如选择全托管服务，柏林团队可协助统筹收样与分发。软件、App 与 B2B LinkedIn 推广则无需寄样。',
        },
        {
          question: '有没有月费、年费或最低起投金额？',
          answer:
            '自助版无任何月费或开户费。15% 平台服务费已透明包含在您的活动总预算上限内，达人端 0% 抽成，因此优质德国达人接单意愿更高。',
        },
      ],
    },
    brands: {
      badge: '中国与海外品牌出海德国 · 德语区 UGC 投放方案',
      h1: '用高信任度德语母语视频，拉升 TikTok、Meta 与 Amazon 德国站转化',
      subheadline:
        '把您的爆品卖点转化为地道德语原生内容，覆盖短视频种草、付费信息流广告素材与 TikTok Shop 德国站带货。',
      primaryCta: '免费开通品牌账号',
      secondaryCta: '咨询柏林全托管出海',
      formatsTitle: '专为出海德国设计的 3 种合作模式',
      formats: [
        {
          tag: '自然流曝光 · 品牌破圈',
          title: '按真实播放量付费（TKP/CPM，预算封顶）',
          priceHint: '常见参考：每 1,000 次核验播放 2 至 6 欧元',
          copy: '达人在个人 TikTok、Instagram Reels 或 YouTube Shorts 发布视频，您只为核验后的真实播放量付费，达到预算上限自动封顶。',
          points: ['拒绝无效低播放视频浪费预算', '非常适合新品进军德国快速铺量造势', '自动同步播放数据并生成可分享战报'],
        },
        {
          tag: '信息流广告 · Amazon DE 详情页',
          title: '一口价德语实拍广告素材买断',
          priceHint: '常见参考：每条德语 UGC 视频 150 至 350 欧元',
          copy: '获取可直接用于 Meta Ads、TikTok Ads 与 Amazon 德国站商品页的高清德语原生视频（前 3 秒强钩子、开箱实测、痛点对比）。',
          points: ['提前明确商业投放与二次剪辑授权', '纯正德语母语口播与本地生活化场景', '标准化清单把控交付节奏与画质'],
        },
        {
          tag: '跨境社交电商',
          title: 'TikTok Shop 德国站 & 分销佣金组合',
          priceHint: '固定/TKP + 可选成交分佣 (%)',
          copy: '结合寄样测品、达人挂车带货与专属链接分销，助力品牌在 TikTok Shop 德国站及德语独立站（Shopify 等）持续起量。',
          points: ['每位达人配备独立 /r/CODE 点击追踪链接', '支持报名时直接选择产品型号/尺码规格', '从 5 位测品达人平滑扩展至 50+ 矩阵'],
        },
      ],
      complianceTitle: '德国市场合规与信任细节，一步到位',
      complianceCopy:
        'UGC VZ 由德国柏林资深社媒团队 famefact（track by track GmbH）打造，深谙德语区消费心理与法规要求。',
      compliancePoints: [
        '投放清单内置德国法律要求的广告披露提醒（#Anzeige / Werbung），规避警告函风险',
        '真实达人档案（Steckbrief）透明展示擅长类目、历史案例与验证社交账号',
        '严格遵循欧盟 GDPR 隐私合规，品牌发起匹配后再解锁达人联系渠道',
        '柏林团队提供英文直连支持，协助制定德语区选人策略与内容审校',
      ],
      searchTitle: '在线搜索德国本土 UGC 达人库',
      searchSubtitle: '输入英文或德文产品品类关键词，立刻查看可合作的德语区创作者。',
      searchDefaultQuery: 'German UGC creator for smart home, tech gadgets and unboxing',
    },
    b2b: {
      badge: 'UGC VZ B2B · 德国及德语区 LinkedIn 行业达人',
      h1: '借力德国本土 LinkedIn 意见领袖，高效获取德语区 B2B 商机',
      subheadline:
        '告别昂贵且点击率低迷的 LinkedIn 冷启动信息流广告。与拥有真实德语区企业决策者受众的创始人、高管及行业顾问合作发帖，先审稿后发布，点击全程追踪。',
      bullets: [
        '每篇 LinkedIn 专业帖透明一口价，无任何月费订阅',
        '达人用本土专业口吻撰稿，品牌方在后台审核通过后再正式发布',
        '每位创作者配备专属 /r/CODE 追踪短链，真实点击归因一目了然',
        '支持自助快速投放，或交由柏林团队全托管运营长期 B2B 声量',
      ],
      primaryCta: '创建 B2B LinkedIn 推广',
      secondaryCta: '获取定制德国 B2B 达人名单',
      howEyebrow: '专为出海 B2B SaaS、AI、新能源、智能制造与金融科技打造',
      howTitle: '从目标客户画像（ICP）到德国高管主页上线',
      steps: [
        {
          step: '01',
          title: '锁定德国 ICP 与匹配专家',
          copy: '在向导中选择“B2B LinkedIn Post”预设，或在达人库勾选 LinkedIn (B2B) 筛选德国垂直领域专家。',
        },
        {
          step: '02',
          title: '发布前在线审稿把关',
          copy: '达人以自身行业视角撰写高可信度德语专业贴文，您确认核心卖点与表述无误后再批准上线。',
        },
        {
          step: '03',
          title: '个人主页发布 + /r/CODE 追踪',
          copy: '内容直接发布在达人个人 LinkedIn 主页，附带专属 /r/CODE 追踪链接，精准衡量每篇帖子带来的官网访问。',
        },
        {
          step: '04',
          title: '核验后结算与高管级战报',
          copy: '预算托管更安心，核验上线后放款；一键导出 CSV 或生成对外可分享的实时数据报告页。',
        },
      ],
      tiersEyebrow: '两种合作方式，按需灵活选择',
      tiersTitle: '自助小步测试，或柏林团队全托管',
      selfServe: {
        badge: '自助投放 · 0 欧元 / 月',
        title: '直接在品牌工作台发单管理',
        copy: '适合已有明确卖点、想先快速测试 2 至 6 位德国 LinkedIn 专家发帖效果的出海 SaaS 与营销团队。',
        points: ['零月费、无最低预算限制', '15% 服务费透明包含在总预算内', '自带 /r/CODE 点击追踪与实时报表'],
        cta: '免费创建品牌账号',
      },
      managed: {
        badge: '全托管 B2B · 德国柏林 famefact',
        title: '持续性德语区 B2B 达人增长计划',
        copy: '由柏林团队负责德语区 ICP 调研、精准邀约行业大咖、德语稿件专业把关以及月度线索复盘。',
        points: ['按行业严选的德国本土 B2B 专家名单', '德语母语编辑发布前把控专业度与合规', '柏林专属对接人（Florian Runge）'],
        cta: '咨询全托管 B2B 方案',
      },
      searchTitle: '浏览德国 B2B 与商业领域达人',
      searchSubtitle: '已为您默认预选 LinkedIn (B2B) 平台。直接输入 SaaS、AI、Tech、Finance、HR 等关键词即可搜索，也可随时切换其他平台。',
      searchDefaultQuery: 'German B2B LinkedIn creator for SaaS, AI and enterprise tech',
      faqs: [
        {
          question: '在德国投放一篇 B2B LinkedIn 专家贴大概需要多少预算？',
          answer:
            '根据达人行业资历与德语区精准受众规模，单篇一口价通常在 400 至 2,000 欧元之间。15% 平台服务费已包含在您的总预算内，达人端 0% 抽成。',
        },
        {
          question: '我们团队不懂德语，如何审核达人写的德语 LinkedIn 稿件？',
          answer:
            '您可以在后台直接审阅并提出修改意见（常见翻译工具即可快速核对技术细节），也可以选用柏林全托管服务，由德语母语团队帮您把控专业术语与本地语气。',
        },
      ],
    },
    pricing: {
      badge: '透明定价 · 拒绝隐形收费与年框捆绑',
      h1: '清晰透明的德国出海投放费用',
      subheadline:
        '零月费即可自助启用德国达人平台；如需一站式德语本土落地，柏林团队随时为您提供全托管支持。',
      plans: [
        {
          badge: '自助版 · 灵活测品首选',
          title: '品牌工作台 Self-Serve',
          price: '0 欧元 / 月',
          sub: '15% 平台服务费透明包含在活动预算内 · 创作者 0% 抽成',
          points: [
            '不限次发布活动（按播放量 / 一口价 UGC / TikTok Shop / B2B LinkedIn）',
            '免费检索德国达人库并一键邀请匹配创作者',
            '支持 AI 语音/官网链接建单 + /r/CODE 专属点击追踪',
            '实时可视化数据报告与 CSV 导出',
          ],
          cta: '免费开通品牌账号',
          href: '/brand?tab=signup&lang=zh',
        },
        {
          badge: '全托管出海 · 柏林本土团队',
          title: '德国市场全托管启动包',
          price: '按需定制报价',
          sub: '由德国柏林 famefact / track by track GmbH 专业团队全程执行',
          points: [
            '产品卖点德语本地化改写与本土爆款脚本策略',
            '人工精选高匹配度德国 UGC 或 B2B LinkedIn 达人名单',
            '全流程达人建联、寄样进度跟进、成片质检与合规把关',
            '柏林负责人直连沟通（Florian Runge，英文/德文）',
          ],
          cta: '获取德国出海定制报价',
          href: '/contact?topic=intl-zh-managed',
          highlighted: true,
        },
      ],
      billingTitle: '专为跨境企业设计的账单与资金保障',
      billingPoints: [
        {
          title: '德国正规主体 B2B 发票',
          copy: '由德国柏林注册公司 track by track GmbH 开具规范商业账单，符合跨境企业及欧盟税务合规要求。',
        },
        {
          title: '硬性预算封顶，绝不超支',
          copy: '无论是按播放量付费还是固定单价合作，实际扣费严格受限于您设定的预算上限，方便财务预算审批。',
        },
        {
          title: '达人 0% 抽成，聚集真实优质创作者',
          copy: '相比传统抽成 20%-30% 的中介平台，UGC VZ 让创作者 100% 拿到报价，响应速度与成片用心度显著更高。',
        },
      ],
      faqTitle: '费用与结算常见问题',
      faqs: [
        {
          question: '15% 平台服务费具体怎么计算？',
          answer:
            '15% 服务费直接包含在您设定的总预算上限内，没有额外隐藏加价（例如总预算 2,000 欧元，其中 1,700 欧元直接支付给达人，300 欧元为平台与支付技术服务费）。',
        },
        {
          question: '前期测试德国市场，建议准备多少起步预算？',
          answer:
            '多数出海品牌首次测试会投入 1,000 至 3,000 欧元（例如制作 5-10 条德语母语 UGC 测品视频，或合作 3-4 位德国 B2B LinkedIn 专家），跑通数据后再放量扩投。',
        },
      ],
    },
    creator: {
      badge: '德语区与中德双语创作者免费入驻',
      h1: '对接全球出海品牌与德语本土大牌，创作者 0% 抽成',
      subheadline:
        '你的报价和播放量收益 100% 归你所有。粘贴社交主页或上传 PDF 作品集，AI 两分钟自动生成专属创作者档案（Steckbrief）。',
      primaryCta: '免费创建创作者档案',
      secondaryCta: '登录已有创作者账号',
      benefits: [
        {
          title: '创作者永久 0% 平台抽成',
          copy: '平台服务费由品牌方承担，你在任务中看到的固定报价或千次播放单价即为实际到手金额。',
        },
        {
          title: '抢占中德跨境与 B2B 高单价商单',
          copy: '大量进入德国市场的国际科技、电商与 SaaS 品牌急需德语母语及中德双语 UGC / LinkedIn 创作者。',
        },
        {
          title: 'AI 自动建档 + 可选公开媒体包',
          copy: '支持一键解析 TikTok、Instagram、YouTube、LinkedIn 主页或 PDF 媒体包，公开展示页默认关闭，完全由你自主开关。',
        },
      ],
      stepsTitle: '3 步加入 UGC VZ',
      steps: [
        { step: '01', title: '2 分钟填写基础档案', copy: '填入姓名、邮箱及社交主页链接（或上传 PDF 媒体包启用 AI 自动填充）。' },
        { step: '02', title: '验证码激活并完善特色标签', copy: '输入 6 位邮箱验证码激活账号，按需开启 B2B LinkedIn 创作者身份或个人公开档案链接。' },
        { step: '03', title: '接收品牌邀请或自主报名', copy: '查收来自德国及国际品牌的项目邀请，所有预算与要求上线前透明可见。' },
      ],
    },
  },
};
