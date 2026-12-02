'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Calculator, TrendingUp } from 'lucide-react';

export default function B2bRoiCalculator() {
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

  return (
    <div className="rounded-[20px] border border-[#DCE2EA] bg-white p-6 shadow-[0_12px_36px_rgba(6,69,143,0.08)] sm:p-7">
      <div className="flex items-center justify-between gap-3 border-b border-[#DCE2EA] pb-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EBF2FA] text-[#06458F]">
            <Calculator size={18} aria-hidden="true" />
          </span>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#06458F]">
              B2B Investment- &amp; ROI-Rechner
            </p>
            <p className="text-xs text-[#5C6470]">LinkedIn Creator vs. kalte LinkedIn Ads</p>
          </div>
        </div>
        <span className="rounded-full bg-[#F5F7FA] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#5C6470]">
          0 € Abo
        </span>
      </div>

      <div className="mt-5 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-[#202124]">
              <label htmlFor="b2b-posts">LinkedIn-Posts</label>
              <span className="font-mono text-[#06458F]">{postCount} Posts</span>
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
              <label htmlFor="b2b-rate">Festpreis / Post</label>
              <span className="font-mono text-[#06458F]">{ratePerPostEur.toLocaleString('de-DE')} €</span>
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
              <label htmlFor="b2b-impr">Ø Impressionen / Post</label>
              <span className="font-mono text-[#06458F]">{impressionsPerPost.toLocaleString('de-DE')}</span>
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
              <label htmlFor="b2b-ctr">Erwartete Klickrate (CTR)</label>
              <span className="font-mono text-[#06458F]">{ctrPercent.toFixed(1).replace('.', ',')} %</span>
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
            <label htmlFor="b2b-acv">Ø B2B-Kundenwert (ACV / Auftragswert)</label>
            <span className="font-mono text-[#06458F]">{dealValueEur.toLocaleString('de-DE')} €</span>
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
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5C6470]">Gesamtbudget (inkl. 15 %)</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#202124]">
            {calc.totalBudget.toLocaleString('de-DE')} €
          </p>
          <p className="text-[11px] text-[#5C6470]">
            davon {calc.creatorBudget.toLocaleString('de-DE')} € an Creator
          </p>
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5C6470]">Reichweite &amp; Klicks</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#06458F]">
            {calc.estimatedClicks.toLocaleString('de-DE')} Klicks
          </p>
          <p className="text-[11px] text-[#5C6470]">
            aus {calc.totalImpressions.toLocaleString('de-DE')} Impressionen
          </p>
        </div>
        <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#DCE2EA] pt-3 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#202124]">
            <TrendingUp size={14} className="text-emerald-600" aria-hidden="true" />
            <span>
              Rechnerischer CPC:{' '}
              <strong className="font-mono text-[#06458F]">
                {calc.effectiveCpc.toFixed(2).replace('.', ',')} €
              </strong>{' '}
              (LinkedIn Ads oft 8 bis 12 €)
            </span>
          </span>
          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-800">
            {calc.breakEvenDeals <= 1
              ? '1 Abschluss deckt das Budget'
              : `Break-even ab ${Math.ceil(calc.breakEvenDeals)} Abschlüssen`}
          </span>
        </div>
      </div>

      <p className="mt-3 text-[11px] leading-4 text-[#5C6470]">
        Beispielrechnung zur Budgetplanung, keine Reichweiten- oder Umsatzgarantie. Klicks werden pro Creator über persönliche /r/CODE Tracking-Links gemessen.
      </p>

      <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
        <Link
          href="/brand?tab=signup"
          className="btn-press inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#06458F] px-5 text-sm font-bold text-white hover:bg-[#053673]"
        >
          <span>B2B-Kampagne starten</span>
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
        <a
          href="#b2b-search"
          className="inline-flex min-h-[46px] items-center justify-center rounded-xl border border-[#DCE2EA] bg-white px-4 text-sm font-semibold text-[#202124] hover:border-[#06458F] hover:text-[#06458F]"
        >
          Creator ansehen
        </a>
      </div>
    </div>
  );
}
