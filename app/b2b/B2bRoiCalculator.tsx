'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Calculator, TrendingUp } from 'lucide-react';
import type { SiteLocale } from '@/app/lib/i18n/international';

const CALC_COPY: Record<
  SiteLocale,
  {
    numberLocale: string;
    heading: string;
    subheading: string;
    badge: string;
    postsLabel: string;
    postsUnit: string;
    rateLabel: string;
    imprLabel: string;
    ctrLabel: string;
    acvLabel: string;
    budgetLabel: string;
    toCreatorsPrefix: string;
    toCreatorsSuffix: string;
    clicksLabel: string;
    clicksUnit: string;
    fromImprPrefix: string;
    fromImprSuffix: string;
    cpcPrefix: string;
    cpcCompare: string;
    breakEvenOne: string;
    breakEvenMany: (n: number) => string;
    disclaimer: string;
    ctaHref: string;
    primaryCta: string;
    secondaryCta: string;
  }
> = {
  de: {
    numberLocale: 'de-DE',
    heading: 'B2B Investment- & ROI-Rechner',
    subheading: 'LinkedIn Creator vs. kalte LinkedIn Ads',
    badge: '0 € Abo',
    postsLabel: 'LinkedIn-Posts',
    postsUnit: 'Posts',
    rateLabel: 'Festpreis / Post',
    imprLabel: 'Ø Impressionen / Post',
    ctrLabel: 'Erwartete Klickrate (CTR)',
    acvLabel: 'Ø B2B-Kundenwert (ACV / Auftragswert)',
    budgetLabel: 'Gesamtbudget (inkl. 15 %)',
    toCreatorsPrefix: 'davon ',
    toCreatorsSuffix: ' € an Creator',
    clicksLabel: 'Reichweite & Klicks',
    clicksUnit: 'Klicks',
    fromImprPrefix: 'aus ',
    fromImprSuffix: ' Impressionen',
    cpcPrefix: 'Rechnerischer CPC:',
    cpcCompare: '(LinkedIn Ads oft 8 bis 12 €)',
    breakEvenOne: '1 Abschluss deckt das Budget',
    breakEvenMany: (n) => `Break-even ab ${n} Abschlüssen`,
    disclaimer:
      'Beispielrechnung zur Budgetplanung, keine Reichweiten- oder Umsatzgarantie. Klicks werden pro Creator über persönliche /r/CODE Tracking-Links gemessen.',
    ctaHref: '/brand?tab=signup',
    primaryCta: 'B2B-Kampagne starten',
    secondaryCta: 'Creator ansehen',
  },
  en: {
    numberLocale: 'en-US',
    heading: 'B2B Investment & ROI Calculator',
    subheading: 'German LinkedIn Creators vs. cold LinkedIn Ads',
    badge: '0 € sub',
    postsLabel: 'LinkedIn posts',
    postsUnit: 'posts',
    rateLabel: 'Fixed rate / post',
    imprLabel: 'Avg. impressions / post',
    ctrLabel: 'Expected click rate (CTR)',
    acvLabel: 'Avg. B2B deal value (ACV)',
    budgetLabel: 'Total budget (incl. 15%)',
    toCreatorsPrefix: 'incl. ',
    toCreatorsSuffix: ' € paid to creators',
    clicksLabel: 'Reach & clicks',
    clicksUnit: 'clicks',
    fromImprPrefix: 'from ',
    fromImprSuffix: ' impressions',
    cpcPrefix: 'Est. CPC:',
    cpcCompare: '(DACH LinkedIn Ads often 8 to 12 €)',
    breakEvenOne: '1 closed deal covers budget',
    breakEvenMany: (n) => `Break-even from ${n} deals`,
    disclaimer:
      'Illustrative planning model only, not a guarantee of reach or revenue. Real clicks are tracked per creator via individual /r/CODE links.',
    ctaHref: '/brand?tab=signup&lang=en',
    primaryCta: 'Start B2B campaign',
    secondaryCta: 'Browse creators',
  },
  zh: {
    numberLocale: 'zh-CN',
    heading: '德国 B2B LinkedIn 投放 ROI 计算器',
    subheading: '对比德国本土行业专家发帖 vs 传统 LinkedIn 冷启动广告',
    badge: '0 欧元月费',
    postsLabel: 'LinkedIn 合作贴文数',
    postsUnit: '篇',
    rateLabel: '单篇一口价',
    imprLabel: '单篇预估曝光量',
    ctrLabel: '预估点击率 (CTR)',
    acvLabel: '平均 B2B 客户年单价 (ACV)',
    budgetLabel: '总预算（已含 15% 服务费）',
    toCreatorsPrefix: '其中 ',
    toCreatorsSuffix: ' € 直接付给创作者',
    clicksLabel: '预估覆盖与点击',
    clicksUnit: '次点击',
    fromImprPrefix: '来自 ',
    fromImprSuffix: ' 次曝光',
    cpcPrefix: '折合单次点击成本 CPC：',
    cpcCompare: '（德国 LinkedIn 广告常达 8 至 12 €）',
    breakEvenOne: '成交 1 单即可收回预算',
    breakEvenMany: (n) => `成交 ${n} 单即可回本`,
    disclaimer:
      '以上为投放预算测算示例，不构成曝光或成交承诺。实际点击由每位创作者专属 /r/CODE 短链实时统计。',
    ctaHref: '/brand?tab=signup&lang=zh',
    primaryCta: '创建 B2B 投放',
    secondaryCta: '查看德国达人',
  },
};

export default function B2bRoiCalculator({ locale = 'de' }: { locale?: SiteLocale }) {
  const t = CALC_COPY[locale];
  const [postCount, setPostCount] = useState(4);
  const [ratePerPostEur, setRatePerPostEur] = useState(750);
  const [impressionsPerPost, setImpressionsPerPost] = useState(20000);
  const [ctrPercent, setCtrPercent] = useState(1.0);
  const [dealValueEur, setDealValueEur] = useState(6000);

  const calc = useMemo(() => {
    const creatorBudget = postCount * ratePerPostEur;
    // 15 % Servicegebuehr im Gesamtbudget enthalten (analog zur Plattform-Preislogik)
    const totalBudget = Math.round(creatorBudget / 0.85);
    const serviceFee = totalBudget - creatorBudget;
    const totalImpressions = postCount * impressionsPerPost;
    const estimatedClicks = Math.max(1, Math.round(totalImpressions * (ctrPercent / 100)));
    const effectiveCpc = totalBudget / estimatedClicks;
    const linkedinAdsEquivalent = estimatedClicks * 9.5; // typischer DACH B2B LinkedIn Ads CPC (~8-12 EUR)
    const breakEvenDeals = dealValueEur > 0 ? totalBudget / dealValueEur : 0;

    return {
      creatorBudget,
      totalBudget,
      serviceFee,
      totalImpressions,
      estimatedClicks,
      effectiveCpc,
      linkedinAdsEquivalent,
      breakEvenDeals,
    };
  }, [postCount, ratePerPostEur, impressionsPerPost, ctrPercent, dealValueEur]);

  const formatDecimal = (val: number, digits: number) =>
    locale === 'de' ? val.toFixed(digits).replace('.', ',') : val.toFixed(digits);

  return (
    <div className="rounded-[20px] border border-[#DCE2EA] bg-white p-6 shadow-[0_12px_36px_rgba(6,69,143,0.08)] sm:p-7">
      <div className="flex items-center justify-between gap-3 border-b border-[#DCE2EA] pb-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EBF2FA] text-[#06458F]">
            <Calculator size={18} aria-hidden="true" />
          </span>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#06458F]">{t.heading}</p>
            <p className="text-xs text-[#5C6470]">{t.subheading}</p>
          </div>
        </div>
        <span className="rounded-full bg-[#F5F7FA] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#5C6470]">
          {t.badge}
        </span>
      </div>

      <div className="mt-5 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-[#202124]">
              <label htmlFor="b2b-posts">{t.postsLabel}</label>
              <span className="font-mono text-[#06458F]">
                {postCount} {t.postsUnit}
              </span>
            </div>
            <input
              id="b2b-posts"
              type="range"
              min={1}
              max={16}
              step={1}
              value={postCount}
              onChange={(e) => setPostCount(Number(e.target.value))}
              className="mt-2 w-full accent-[#06458F]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-[#202124]">
              <label htmlFor="b2b-rate">{t.rateLabel}</label>
              <span className="font-mono text-[#06458F]">{ratePerPostEur.toLocaleString(t.numberLocale)} €</span>
            </div>
            <input
              id="b2b-rate"
              type="range"
              min={300}
              max={2500}
              step={50}
              value={ratePerPostEur}
              onChange={(e) => setRatePerPostEur(Number(e.target.value))}
              className="mt-2 w-full accent-[#06458F]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-[#202124]">
              <label htmlFor="b2b-impr">{t.imprLabel}</label>
              <span className="font-mono text-[#06458F]">{impressionsPerPost.toLocaleString(t.numberLocale)}</span>
            </div>
            <input
              id="b2b-impr"
              type="range"
              min={5000}
              max={80000}
              step={2500}
              value={impressionsPerPost}
              onChange={(e) => setImpressionsPerPost(Number(e.target.value))}
              className="mt-2 w-full accent-[#06458F]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-[#202124]">
              <label htmlFor="b2b-ctr">{t.ctrLabel}</label>
              <span className="font-mono text-[#06458F]">{formatDecimal(ctrPercent, 1)} %</span>
            </div>
            <input
              id="b2b-ctr"
              type="range"
              min={0.3}
              max={2.5}
              step={0.1}
              value={ctrPercent}
              onChange={(e) => setCtrPercent(Number(e.target.value))}
              className="mt-2 w-full accent-[#06458F]"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs font-semibold text-[#202124]">
            <label htmlFor="b2b-acv">{t.acvLabel}</label>
            <span className="font-mono text-[#06458F]">{dealValueEur.toLocaleString(t.numberLocale)} €</span>
          </div>
          <input
            id="b2b-acv"
            type="range"
            min={1000}
            max={30000}
            step={500}
            value={dealValueEur}
            onChange={(e) => setDealValueEur(Number(e.target.value))}
            className="mt-2 w-full accent-[#06458F]"
          />
        </div>
      </div>

      {/* Ergebnisse */}
      <div className="mt-5 grid grid-cols-2 gap-3 rounded-2xl border border-[#DCE2EA] bg-[#F5F7FA] p-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5C6470]">{t.budgetLabel}</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#202124]">
            {calc.totalBudget.toLocaleString(t.numberLocale)} €
          </p>
          <p className="text-[11px] text-[#5C6470]">
            {t.toCreatorsPrefix}
            {calc.creatorBudget.toLocaleString(t.numberLocale)}
            {t.toCreatorsSuffix}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5C6470]">{t.clicksLabel}</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#06458F]">
            {calc.estimatedClicks.toLocaleString(t.numberLocale)} {t.clicksUnit}
          </p>
          <p className="text-[11px] text-[#5C6470]">
            {t.fromImprPrefix}
            {calc.totalImpressions.toLocaleString(t.numberLocale)}
            {t.fromImprSuffix}
          </p>
        </div>
        <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#DCE2EA] pt-3 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#202124]">
            <TrendingUp size={14} className="text-emerald-600" aria-hidden="true" />
            <span>
              {t.cpcPrefix}{' '}
              <strong className="font-mono text-[#06458F]">{formatDecimal(calc.effectiveCpc, 2)} €</strong>{' '}
              {t.cpcCompare}
            </span>
          </span>
          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-800">
            {calc.breakEvenDeals <= 1 ? t.breakEvenOne : t.breakEvenMany(Math.ceil(calc.breakEvenDeals))}
          </span>
        </div>
      </div>

      <p className="mt-3 text-[11px] leading-4 text-[#5C6470]">{t.disclaimer}</p>

      <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
        <Link
          href={t.ctaHref}
          className="btn-press inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#06458F] px-5 text-sm font-bold text-white hover:bg-[#053673]"
        >
          <span>{t.primaryCta}</span>
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
        <a
          href="#b2b-search"
          className="inline-flex min-h-[46px] items-center justify-center rounded-xl border border-[#DCE2EA] bg-white px-4 text-sm font-semibold text-[#202124] hover:border-[#06458F] hover:text-[#06458F]"
        >
          {t.secondaryCta}
        </a>
      </div>
    </div>
  );
}
