import type { FaqTabGroup } from '../../faq/FaqTabsClient';

// All answers <= 60 words, no em-dashes, 100% identical to FAQPage JSON-LD schema.
export const EN_FAQ_GROUPS: FaqTabGroup[] = [
  {
    id: 'brands',
    label: 'For Brands',
    items: [
      {
        question: 'Can companies outside Germany run UGC campaigns on UGC VZ?',
        answer:
          'Yes. International brands from the US, UK, EU and Asia can book 800+ German-speaking creators across Germany, Austria and Switzerland. You get proper B2B invoices from track by track GmbH (Berlin) with EU reverse-charge or non-EU export VAT rules.',
      },
      {
        question: 'What does a pay-per-view UGC campaign cost?',
        answer:
          'Your brand account is free with no monthly subscription. You set your rate per 1,000 verified views and your total budget cap yourself. Our standard 15% platform service fee is already included inside your campaign budget.',
      },
      {
        question: 'What happens once my campaign budget cap is reached?',
        answer:
          'As soon as verified views hit your budget cap, billing stops automatically. You never pay more than the cap you approved and can top up additional budget anytime if you want to scale.',
      },
      {
        question: 'Can we book product videos or B2B LinkedIn creators without pay-per-view?',
        answer:
          'Yes. Besides view-based campaigns, you can commission creators for fixed-fee product videos, ad creatives with clear usage rights, or German B2B LinkedIn posts tailored to SaaS, AI and enterprise audiences.',
      },
      {
        question: 'Do we need the agency famefact to run a campaign?',
        answer:
          'No. UGC VZ runs completely self-serve. If you want hands-on support with German market entry, creator casting, scripting or paid social scaling, our Berlin team at famefact can manage your rollout on request.',
      },
    ],
  },
  {
    id: 'creators',
    label: 'For Creators',
    items: [
      {
        question: 'How and when do creators get paid?',
        answer:
          'Once your submitted post passes the brief check, verified views accrue until the campaign ends. After completion, your full payout is transferred with zero platform deduction because creators pay 0% fees on UGC VZ.',
      },
      {
        question: 'Do creators need a large follower count to join?',
        answer:
          'No. On UGC VZ, strong hooks, authentic delivery and real views matter more than follower counts. You see the exact rate per 1,000 views or fixed fee before applying and choose freely.',
      },
      {
        question: 'Do paid brand posts in Germany require ad disclosure?',
        answer:
          'Yes. Under German media and competition law, every paid collaboration must be clearly labeled as Werbung or Anzeige. Every campaign checklist includes the exact disclosure requirement.',
      },
      {
        question: 'Do creators in Germany need a business registration?',
        answer:
          'If you regularly create paid content for brands with profit intent in Germany, a trade registration (Gewerbe) or freelance tax status is generally required. Please confirm your setup with a tax advisor.',
      },
    ],
  },
  {
    id: 'billing',
    label: 'Billing & Taxes',
    items: [
      {
        question: 'How is the 15% platform service fee calculated?',
        answer:
          'The 15% service fee is included inside your total campaign budget cap with no hidden add-ons. For example, on a 2,000 EUR budget, 1,700 EUR goes directly to creators and 300 EUR covers platform and payout infrastructure.',
      },
      {
        question: 'Which payment methods are supported for brands?',
        answer:
          'You define your campaign budget upfront and pay only for verified results up to your cap. SEPA bank transfers carry no payment surcharge, while card payments carry standard processor fees.',
      },
      {
        question: 'Do we receive compliant B2B invoices for accounting?',
        answer:
          'Yes. Brands receive compliant German B2B invoices from track by track GmbH (Berlin) with German VAT, EU reverse charge or non-EU export treatment as applicable. Creators receive transparent payout statements.',
      },
    ],
  },
  {
    id: 'privacy',
    label: 'Tech & Privacy',
    items: [
      {
        question: 'Why do I need an account to launch campaigns and how does login work?',
        answer:
          'You can preview the German creator directory without an account. Launching briefs, creator invites and verified payouts uses passwordless 6-digit email-code login to block spam and keep campaign reports organized.',
      },
      {
        question: 'How does UGC VZ use AI in creator search and profiles?',
        answer:
          'In search, AI only maps your brief to our 20 creator categories and relevant German niches. Optional AI profile summaries for creators are generated strictly with explicit opt-in consent and can be deleted immediately.',
      },
      {
        question: 'Are creator email addresses or private details shown publicly?',
        answer:
          'No. Email addresses, phone numbers and private tax or payout data remain protected and never appear on public creator profiles or in public search results.',
      },
      {
        question: 'How long does my login session stay active?',
        answer:
          'When you enable stay signed in, your session remains active for 30 days. You never need to manage a password, and every fresh login uses a one-time 6-digit email code.',
      },
    ],
  },
];
