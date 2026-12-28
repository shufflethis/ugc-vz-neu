'use client';

import { FormEvent, useState } from 'react';
import { Building2, CreditCard, Landmark, type LucideIcon } from 'lucide-react';
import AnimatedEur from '@/app/components/motion/AnimatedEur';
import { Reveal } from '@/app/components/motion/Reveal';
import {
  BRAND_BILLING_COUNTRY_OPTIONS,
  CARD_SURCHARGE_LABEL,
  calculateBrandTopupBreakdown,
  isEuNonDeCountry,
  type PayInMethod,
} from '@/app/lib/payments-ledger';
import { fmtEur, type BrandWallet } from './useBrandWallet';

const PRESETS_EUR = [500, 1000, 2500, 5000];
const MIN_EUR = 100;
const MAX_EUR = 50000;

const inputClass =
  'min-h-[48px] w-full rounded-input border border-[#DCE2EA] bg-white px-3.5 text-base text-[#202124] outline-none transition-colors focus:border-[#06458F] focus:ring-2 focus:ring-[#06458F]/20 sm:text-sm';
const labelClass = 'mb-1.5 block text-sm font-medium text-[#202124]';

interface BankInfo {
  iban: string | null;
  bic: string | null;
  accountHolder: string | null;
  grossAmountCents?: number;
  hint: string;
}

export default function TopupForm({
  wallet,
  onHighRiskBlocked,
  initialAmountEur,
  returnCampaignPublicId,
}: {
  wallet: BrandWallet;
  onHighRiskBlocked: (message: string) => void;
  initialAmountEur?: number | null;
  returnCampaignPublicId?: string | null;
}) {
  const saved = wallet.data?.wallet;
  const clampedInitial =
    initialAmountEur && Number.isFinite(initialAmountEur)
      ? Math.max(MIN_EUR, Math.min(MAX_EUR, Math.round(initialAmountEur)))
      : 1000;
  const [amountEur, setAmountEur] = useState(clampedInitial);
  // Spec 8.9: SEPA-Lastschrift & Ueberweisung zuerst (0 % Aufschlag), Karte danach (+3 % Kartengebuehr)
  const [method, setMethod] = useState<PayInMethod>('sepa_debit');
  const [company, setCompany] = useState(saved?.billingCompany || '');
  const [country, setCountry] = useState(saved?.billingCountry || 'DE');
  const [vatId, setVatId] = useState(saved?.billingVatId || '');
  const [street, setStreet] = useState(saved?.billingStreet || '');
  const [postalCode, setPostalCode] = useState(saved?.billingPostalCode || '');
  const [city, setCity] = useState(saved?.billingCity || '');
  const [billingOpen, setBillingOpen] = useState(
    !(saved?.billingCompany && saved.billingStreet && saved.billingPostalCode && saved.billingCity),
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [bankInfo, setBankInfo] = useState<BankInfo | null>(null);

  const isEuNonDe = isEuNonDeCountry(country);
  const isThirdCountry = country !== 'DE' && !isEuNonDe;
  const virtualIbanAvailable = Boolean(wallet.data?.virtualIbanEnabled || saved?.virtualIban);
  const amountCents = Math.max(0, Math.round(amountEur * 100));
  const breakdown = calculateBrandTopupBreakdown(amountCents, method, { country, vatId });
  const countryLabel = BRAND_BILLING_COUNTRY_OPTIONS.find((opt) => opt.code === country)?.label || country;

  const methods: Array<{ id: PayInMethod; Icon: LucideIcon; title: string; sub: string; fee: string }> = [
    { id: 'sepa_debit', Icon: Landmark, title: 'SEPA-Lastschrift', sub: 'Wir buchen von deinem Konto ab', fee: 'Ohne Aufschlag' },
    ...(virtualIbanAvailable
      ? [{ id: 'bank_transfer' as const, Icon: Building2, title: 'Überweisung', sub: 'Auf deine eigene DE-IBAN', fee: 'Ohne Aufschlag' }]
      : []),
    { id: 'card', Icon: CreditCard, title: 'Karte, Apple Pay, Google Pay', sub: 'Bezahlen im Stripe-Checkout', fee: `+ 3 % ${CARD_SURCHARGE_LABEL}` },
  ];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setBankInfo(null);
    try {
      const res = await fetch('/api/brand/wallet/topup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountCents,
          method,
          billing: { company, country, vatId, street, postalCode, city },
          ...(returnCampaignPublicId ? { returnCampaignPublicId } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        const message = json.error || 'Die Aufladung konnte nicht gestartet werden.';
        if (json.code === 'high_risk_stripe_blocked') {
          onHighRiskBlocked(message);
          return;
        }
        // 400 betrifft Betrag oder Rechnungsdaten: Felder zum Korrigieren zeigen
        if (res.status === 400) setBillingOpen(true);
        throw new Error(message);
      }
      if (json.checkoutUrl) {
        window.location.href = json.checkoutUrl;
        return;
      }
      if (json.bankTransfer) {
        setBankInfo(json.bankTransfer);
        await wallet.reload();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Die Aufladung konnte nicht gestartet werden.');
    } finally {
      setSubmitting(false);
    }
  };

  const vatNote =
    breakdown.vatRateType === 'eu_reverse_charge'
      ? 'Reverse Charge: 0 % USt. Beide USt-IdNrn. stehen auf der Rechnung.'
      : breakdown.vatRateType === 'non_eu_export'
        ? 'Steuerfreie B2B-Leistung ins Drittland (0 % USt., § 3a Abs. 2 UStG).'
        : breakdown.euVatIdMissingFallback
          ? 'Mit gültiger EU-USt-IdNr. zahlst du 0 % USt. Ohne sie fallen 19 % deutsche USt. an.'
          : 'Die 19 % USt. stehen auf deiner Rechnung. Das Netto-Guthaben kommt vollständig in deinem Konto an.';

  const iban = bankInfo?.iban || saved?.virtualIban;
  const bic = bankInfo?.bic || saved?.virtualBic;

  return (
    <form
      onSubmit={handleSubmit}
      aria-labelledby="topup-title"
      className="grid rounded-card border border-[#DCE2EA] bg-white lg:grid-cols-12"
    >
      <div className="space-y-8 p-5 sm:p-7 lg:col-span-7 xl:col-span-8">
        <div>
          <h3 id="topup-title" className="font-display text-xl font-bold text-[#202124]">Guthaben aufladen</h3>
          <p className="mt-1 text-sm leading-6 text-[#5C6470]">
            Aus diesem Guthaben reservierst du das Budget deiner Kampagnen.
          </p>
        </div>

        <div>
          <label htmlFor="wallet-topup-eur" className={labelClass}>Betrag in Euro, netto</label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {PRESETS_EUR.map((preset) => (
              <button
                key={preset}
                type="button"
                aria-pressed={amountEur === preset}
                onClick={() => setAmountEur(preset)}
                className={`btn-press min-h-[48px] rounded-button border text-sm font-semibold tabular-nums ${
                  amountEur === preset
                    ? 'border-[#06458F] bg-[#06458F] text-white'
                    : 'border-[#DCE2EA] bg-white text-[#202124] hover:border-[#06458F]'
                }`}
              >
                {preset.toLocaleString('de-DE')}&nbsp;€
              </button>
            ))}
          </div>
          <input
            id="wallet-topup-eur"
            type="number"
            inputMode="numeric"
            required
            min={MIN_EUR}
            max={MAX_EUR}
            step={1}
            value={amountEur || ''}
            onChange={(e) => setAmountEur(Number(e.target.value))}
            aria-describedby="wallet-topup-hint"
            className={`${inputClass} mt-2 tabular-nums`}
          />
          <p id="wallet-topup-hint" className="mt-1.5 text-sm text-[#5C6470]">
            Oder eigener Netto-Betrag von 100 € bis 50.000 € (auf ganze Euro genau, z. B. 1.765 €).
          </p>
        </div>

        <fieldset>
          <legend className={labelClass}>Zahlungsart</legend>
          <div className="divide-y divide-[#DCE2EA] overflow-hidden rounded-input border border-[#DCE2EA]">
            {methods.map(({ id, Icon, title, sub, fee }) => (
              <label
                key={id}
                className={`flex min-h-[64px] cursor-pointer items-center gap-3 px-4 py-3 transition-colors focus-within:ring-2 focus-within:ring-inset focus-within:ring-[#06458F] ${
                  method === id ? 'bg-[#EBF2FA]' : 'bg-white hover:bg-[#F5F7FA]'
                }`}
              >
                <input
                  type="radio"
                  name="topup-method"
                  value={id}
                  checked={method === id}
                  onChange={() => setMethod(id)}
                  className="h-4 w-4 shrink-0 accent-[#06458F]"
                />
                <Icon size={18} className="hidden shrink-0 text-[#06458F] sm:block" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-[#202124]">{title}</span>
                  <span className="block text-sm text-[#5C6470]">{sub}</span>
                  <span className="block text-sm text-[#5C6470] sm:hidden">{fee}</span>
                </span>
                <span className="hidden shrink-0 text-sm text-[#5C6470] sm:block">{fee}</span>
              </label>
            ))}
          </div>
          {!virtualIbanAvailable && (
            <p className="mt-1.5 text-sm text-[#5C6470]">Lieber per Überweisung auf Rechnung? Schreib uns an hi@ugc-vz.de.</p>
          )}
        </fieldset>

        <div>
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#202124]">Rechnungsdaten</p>
              {!billingOpen && (
                <p className="mt-1 text-sm leading-6 text-[#5C6470]">
                  {[company, street, `${postalCode} ${city}`.trim(), countryLabel, vatId].filter(Boolean).join(', ')}
                </p>
              )}
            </div>
            <button
              type="button"
              aria-expanded={billingOpen}
              aria-controls="topup-billing"
              onClick={() => setBillingOpen((v) => !v)}
              className="-my-2 min-h-[44px] shrink-0 text-sm font-semibold text-[#06458F] underline underline-offset-4"
            >
              {billingOpen ? 'Einklappen' : 'Ändern'}
            </button>
          </div>
          <div id="topup-billing">
            <Reveal open={billingOpen} className="grid grid-cols-6 gap-4 pb-1 pt-3">
              <div className="col-span-6 sm:col-span-3">
                <label htmlFor="brand-billing-company" className={labelClass}>
                  Firma{isThirdCountry ? ' (Pflicht)' : ''}
                </label>
                <input id="brand-billing-company" autoComplete="organization" value={company} onChange={(e) => setCompany(e.target.value)} className={inputClass} />
              </div>
              <div className="col-span-6 sm:col-span-3">
                <label htmlFor="brand-billing-country" className={labelClass}>Land</label>
                <select id="brand-billing-country" value={country} onChange={(e) => setCountry(e.target.value)} className={inputClass}>
                  {BRAND_BILLING_COUNTRY_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>{opt.label}</option>
                  ))}
                </select>
              </div>
              <div className="col-span-6">
                <label htmlFor="brand-billing-street" className={labelClass}>
                  Straße und Hausnummer{isThirdCountry ? ' (Pflicht)' : ''}
                </label>
                <input id="brand-billing-street" autoComplete="street-address" value={street} onChange={(e) => setStreet(e.target.value)} className={inputClass} />
              </div>
              <div className="col-span-2">
                <label htmlFor="brand-billing-zip" className={labelClass}>PLZ</label>
                <input id="brand-billing-zip" autoComplete="postal-code" value={postalCode} onChange={(e) => setPostalCode(e.target.value)} className={inputClass} />
              </div>
              <div className="col-span-4">
                <label htmlFor="brand-billing-city" className={labelClass}>Ort{isThirdCountry ? ' (Pflicht)' : ''}</label>
                <input id="brand-billing-city" autoComplete="address-level2" value={city} onChange={(e) => setCity(e.target.value)} className={inputClass} />
              </div>
              <div className="col-span-6">
                <label htmlFor="brand-billing-vat" className={labelClass}>
                  {isEuNonDe ? 'EU-USt-IdNr. (für 0 % Reverse Charge)' : country === 'CH' ? 'Schweizer UID (optional)' : 'USt-IdNr. (optional)'}
                </label>
                <input
                  id="brand-billing-vat"
                  value={vatId}
                  onChange={(e) => setVatId(e.target.value)}
                  placeholder={country === 'AT' ? 'ATU12345678' : isEuNonDe ? 'z. B. NL123456789B01' : country === 'CH' ? 'CHE-123.456.789 MWST' : 'DE123456789'}
                  className={inputClass}
                />
              </div>
            </Reveal>
          </div>
        </div>
      </div>

      {/* Summe bleibt beim Ausfuellen neben dem Formular sichtbar */}
      <div className="rounded-b-card border-t border-[#DCE2EA] bg-[#F5F7FA] p-5 sm:p-7 lg:col-span-5 lg:rounded-r-card lg:rounded-bl-none lg:border-l lg:border-t-0 xl:col-span-4">
        <div className="lg:sticky lg:top-24">
          <p className="text-sm font-medium text-[#5C6470]">Du zahlst</p>
          <AnimatedEur cents={breakdown.totalChargedCents} className="mt-1 block font-display text-3xl font-bold tracking-tight text-[#202124]" />
          <dl className="mt-5 space-y-2.5 border-t border-[#DCE2EA] pt-4 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-[#5C6470]">Guthaben, netto</dt>
              <dd className="font-semibold tabular-nums text-[#202124]">{fmtEur(breakdown.amountCents)}</dd>
            </div>
            {breakdown.surchargeCents > 0 && (
              <div className="flex justify-between gap-4">
                <dt className="text-[#5C6470]">{CARD_SURCHARGE_LABEL} (3 %)</dt>
                <dd className="font-semibold tabular-nums text-[#202124]">{fmtEur(breakdown.surchargeCents)}</dd>
              </div>
            )}
            <div className="flex justify-between gap-4">
              <dt className="text-[#5C6470]">USt. ({breakdown.vatRateType === 'de_19' ? '19 %' : '0 %'})</dt>
              <dd className="font-semibold tabular-nums text-[#202124]">{fmtEur(breakdown.vatCents)}</dd>
            </div>
          </dl>
          <p className="mt-4 text-sm leading-6 text-[#5C6470]">{vatNote}</p>

          {method === 'bank_transfer' && iban && (
            <div className="mt-5 rounded-input border border-[#DCE2EA] bg-white p-4 text-sm leading-6 text-[#202124]">
              <p className="font-semibold">Überweise {fmtEur(bankInfo?.grossAmountCents ?? breakdown.totalChargedCents)} an</p>
              <p className="break-all tabular-nums">IBAN {iban}</p>
              {bic && <p>BIC {bic}</p>}
              <p>Empfänger {bankInfo?.accountHolder || saved?.virtualAccountHolder || 'Stripe Payments Europe Ltd.'}</p>
              {bankInfo?.hint && <p className="mt-2 text-[#5C6470]">{bankInfo.hint}</p>}
            </div>
          )}

          {error && (
            <p role="alert" className="mt-5 rounded-input bg-[#FDECEF] px-3.5 py-3 text-sm font-medium text-[#D10523]">{error}</p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="btn-press mt-5 min-h-[52px] w-full rounded-button bg-[#06458F] px-5 text-base font-semibold text-white hover:bg-[#053673] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting
              ? 'Wird vorbereitet ...'
              : method === 'bank_transfer'
                ? 'IBAN anzeigen'
                : `${fmtEur(breakdown.totalChargedCents)} bezahlen`}
          </button>
          {method !== 'bank_transfer' && (
            <p className="mt-2.5 text-center text-sm text-[#5C6470]">Du bezahlst im nächsten Schritt bei Stripe.</p>
          )}
        </div>
      </div>
    </form>
  );
}
