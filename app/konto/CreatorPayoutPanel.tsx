'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Download, ExternalLink, FileSpreadsheet, ShieldCheck, Wallet } from 'lucide-react';
import {
  calculateCreatorPayoutPreview,
  type PayoutSpeed,
  type TaxCountry,
} from '@/app/lib/payments-ledger';

interface PayoutDashboardData {
  success: boolean;
  stripeConfigured: boolean;
  minPayoutCents: number;
  suggestedCountry?: TaxCountry;
  balance: {
    stripeConnectAccountId: string | null;
    stripeOnboardingStatus: 'not_started' | 'pending' | 'verified' | 'restricted';
    pendingCents: number;
    availableCents: number;
    paidOutCents: number;
  };
  taxProfile: {
    legalName: string;
    country: TaxCountry;
    smallBusiness: boolean;
    euSmeExemption: boolean;
    euSmeId: string;
    taxNumber: string;
    vatId: string;
    taxId: string;
    dateOfBirth: string | null;
    street: string;
    postalCode: string;
    city: string;
    selfBillingAgreedAt: string | null;
  } | null;
  taxValidation: { valid: boolean; missingFields: string[] };
  creditNotes: Array<{
    id: string;
    number: string;
    period: string;
    netCents: number;
    vatRateType: string;
    vatCents: number;
    grossCents: number;
    issuedAt: string;
  }>;
  settlements: Array<{
    id: string;
    campaignTitle: string;
    viewsAtCutoff: number;
    countedThousands: number;
    amountCents: number;
    status: string;
  }>;
}

const SUBMISSION_STATUS_META: Record<string, { label: string; className: string }> = {
  submitted: { label: 'Eingereicht', className: 'bg-[#F5F7FA] text-[#5C6470]' },
  in_review: { label: 'In Prüfung', className: 'bg-amber-50 text-amber-800' },
  counted: { label: 'Zählt', className: 'bg-[#EBF2FA] text-[#202124]' },
  rejected: { label: 'Zählt nicht', className: 'bg-red-50 text-[#D93025]' },
  appealed: { label: 'Einspruch offen', className: 'bg-[#EBF2FA] text-[#06458F]' },
};

function fmtEur(cents: number): string {
  return `${(cents / 100).toLocaleString('de-DE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} €`;
}

export default function CreatorPayoutPanel() {
  const [data, setData] = useState<PayoutDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingTax, setSavingTax] = useState(false);
  const [startingStripe, setStartingStripe] = useState(false);
  const [requestingPayout, setRequestingPayout] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  // Steuer- & DAC7-Formular
  const [legalName, setLegalName] = useState('');
  const [country, setCountry] = useState<TaxCountry>('DE');
  const [smallBusiness, setSmallBusiness] = useState(true);
  const [euSmeExemption, setEuSmeExemption] = useState(false);
  const [euSmeId, setEuSmeId] = useState('');
  const [taxNumber, setTaxNumber] = useState('');
  const [vatId, setVatId] = useState('');
  const [taxId, setTaxId] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [street, setStreet] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [city, setCity] = useState('');
  const [agreeSelfBilling, setAgreeSelfBilling] = useState(false);

  // Auszahlung
  const [payoutSpeed, setPayoutSpeed] = useState<PayoutSpeed>('standard');

  const loadData = useCallback(async (opts?: { syncStripe?: boolean }) => {
    try {
      const url = opts?.syncStripe ? '/api/creator/payouts?sync_stripe=1' : '/api/creator/payouts';
      const res = await fetch(url, { cache: 'no-store' });
      const json = (await res.json()) as PayoutDashboardData;
      if (res.ok && json.success) {
        setData(json);
        if (opts?.syncStripe) {
          if (json.balance.stripeOnboardingStatus === 'verified') {
            setStatusMessage('Bankkonto & Verifizierung über Stripe Connect erfolgreich bestätigt! Du kannst ab sofort auszahlen.');
          } else {
            setStatusMessage('Stripe-Status aktualisiert. Falls noch Angaben offen sind, kannst du die Verifizierung unten fortsetzen.');
          }
        }
        if (json.taxProfile) {
          setLegalName(json.taxProfile.legalName);
          setCountry(json.taxProfile.country);
          setSmallBusiness(json.taxProfile.smallBusiness);
          setEuSmeExemption(Boolean(json.taxProfile.euSmeExemption));
          setEuSmeId(json.taxProfile.euSmeId || '');
          setTaxNumber(json.taxProfile.taxNumber);
          setVatId(json.taxProfile.vatId);
          setTaxId(
            json.taxProfile.taxId ||
              (json.taxProfile.country === 'AT' ? json.taxProfile.taxNumber : ''),
          );
          setDateOfBirth(
            json.taxProfile.dateOfBirth && /^\d{4}-\d{2}-\d{2}$/.test(json.taxProfile.dateOfBirth)
              ? json.taxProfile.dateOfBirth
              : '',
          );
          setStreet(json.taxProfile.street);
          setPostalCode(json.taxProfile.postalCode);
          setCity(json.taxProfile.city);
          setAgreeSelfBilling(Boolean(json.taxProfile.selfBillingAgreedAt));
        } else if (json.suggestedCountry) {
          setCountry(json.suggestedCountry);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const stripeReturn = params?.get('stripe_onboarding');
    const shouldSync = stripeReturn === 'return' || stripeReturn === 'refresh';
    if (shouldSync && typeof window !== 'undefined') {
      params?.delete('stripe_onboarding');
      const nextSearch = params?.toString();
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`,
      );
    }
    void loadData({ syncStripe: shouldSync });
  }, [loadData]);

  const handleCountryChange = (next: TaxCountry) => {
    setCountry(next);
    if (next !== 'AT') {
      setEuSmeExemption(false);
    }
  };

  const handleSaveTax = async (e: FormEvent) => {
    e.preventDefault();
    setSavingTax(true);
    setStatusMessage('');
    setErrorMessage('');
    try {
      const res = await fetch('/api/creator/tax-profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          legalName,
          country,
          smallBusiness: country === 'AT' && euSmeExemption ? true : smallBusiness,
          euSmeExemption: country === 'AT' ? euSmeExemption : false,
          euSmeId: country === 'AT' && euSmeExemption ? euSmeId : '',
          taxNumber: country === 'AT' ? taxId : taxNumber,
          vatId,
          taxId,
          dateOfBirth,
          street,
          postalCode,
          city,
          agreeSelfBilling,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Steuerprofil konnte nicht gespeichert werden.');
      }
      setStatusMessage(
        json.validation?.valid
          ? 'Steuer- und DAC7-Daten vollständig gespeichert.'
          : 'Zwischenstand gespeichert. Du kannst fehlende Angaben vor deiner ersten Auszahlung ergänzen.',
      );
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Fehler beim Speichern.');
    } finally {
      setSavingTax(false);
    }
  };

  const handleStartStripeOnboarding = async () => {
    setStartingStripe(true);
    setErrorMessage('');
    try {
      const res = await fetch('/api/creator/payouts/onboarding', { method: 'POST' });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Stripe-Verifizierung konnte nicht gestartet werden.');
      }
      if (json.onboardingUrl) {
        window.location.href = json.onboardingUrl;
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Onboarding fehlgeschlagen.');
    } finally {
      setStartingStripe(false);
    }
  };

  const handleRequestPayout = async () => {
    if (!data) return;
    setRequestingPayout(true);
    setStatusMessage('');
    setErrorMessage('');
    try {
      const res = await fetch('/api/creator/payouts/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountCents: data.balance.availableCents,
          payoutSpeed,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Auszahlung konnte nicht gestartet werden.');
      }
      setStatusMessage('Auszahlung wurde gestartet. Nach Ausführung findest du deine Gutschrift unten.');
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Auszahlung fehlgeschlagen.');
    } finally {
      setRequestingPayout(false);
    }
  };

  if (loading) {
    return (
      <section className="mb-8 rounded-[20px] border border-[#DCE2EA] bg-[#F5F7FA] p-6">
        <p className="text-sm text-[#5C6470]">Guthaben &amp; Gutschriften werden geladen...</p>
      </section>
    );
  }

  const availableCents = data?.balance.availableCents || 0;
  const effectiveCountry = data?.taxProfile?.country ?? country;
  const effectiveSmallBusiness = data?.taxProfile?.smallBusiness ?? smallBusiness;
  const canInstant = effectiveCountry === 'DE' || effectiveCountry === 'AT';
  let preview = null;
  if (availableCents > 0) {
    try {
      preview = calculateCreatorPayoutPreview(
        availableCents,
        canInstant ? payoutSpeed : 'standard',
        effectiveCountry,
        effectiveSmallBusiness,
      );
    } catch {
      preview = null;
    }
  }

  const hasStripeAccount = Boolean(data?.balance.stripeConnectAccountId);
  const needsCountrySaveBeforeStripe =
    !hasStripeAccount && (!data?.taxProfile || data.taxProfile.country !== country);
  const stripeCountryMismatch =
    hasStripeAccount && Boolean(data?.taxProfile) && data?.taxProfile?.country !== country;

  const accountableUrl = process.env.NEXT_PUBLIC_ACCOUNTABLE_URL;

  return (
    <section
      aria-labelledby="creator-payouts-title"
      className="mb-10 rounded-[24px] border border-[#DCE2EA] bg-[#F5F7FA] p-6 sm:p-8"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-[#06458F]">
            <Wallet size={14} aria-hidden="true" />
            Guthaben, Auszahlung &amp; Gutschriften
          </p>
          <h2 id="creator-payouts-title" className="mt-1 font-display text-2xl font-bold text-[#202124]">
            Deine Vergütung (0 % Gebühr für Creator)
          </h2>
        </div>
        <span className="rounded-full bg-[#EBF2FA] px-3 py-1 text-xs font-bold text-[#202124]">
          Der Satz gehört dir. Wir ziehen nichts ab.
        </span>
      </div>

      {/* 3 Guthaben-Kacheln */}
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-[16px] border border-[#DCE2EA] bg-white p-4">
          <p className="text-xs font-medium text-[#5C6470]">Auszahlbar (netto)</p>
          <p className="mt-2 inline-block rounded-md bg-[#EBF2FA] px-2 py-0.5 font-mono text-xl font-bold tabular-nums text-[#202124]">
            {fmtEur(availableCents)}
          </p>
        </div>
        <div className="rounded-[16px] border border-[#DCE2EA] bg-white p-4">
          <p className="text-xs font-medium text-[#5C6470]">Ausstehend / in Auszahlung</p>
          <p className="mt-2 font-mono text-xl font-bold tabular-nums text-[#202124]">
            {fmtEur(data?.balance.pendingCents || 0)}
          </p>
        </div>
        <div className="rounded-[16px] border border-[#DCE2EA] bg-white p-4">
          <p className="text-xs font-medium text-[#5C6470]">Bereits ausgezahlt (netto)</p>
          <p className="mt-2 font-mono text-xl font-bold tabular-nums text-[#202124]">
            {fmtEur(data?.balance.paidOutCents || 0)}
          </p>
        </div>
      </div>

      {/* Gepruefte Beitraege mit Status-Chips (Spec 8.10 submission_status_chip) */}
      {data && data.settlements.length > 0 && (
        <div className="mt-6">
          <h3 className="text-sm font-bold text-[#202124]">Eingereichte Kampagnen-Beiträge</h3>
          <div className="mt-2 divide-y divide-[#DCE2EA] rounded-[16px] border border-[#DCE2EA] bg-white px-4">
            {data.settlements.map((s) => {
              const meta = SUBMISSION_STATUS_META[s.status] || SUBMISSION_STATUS_META.submitted;
              return (
                <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                  <div>
                    <p className="font-semibold text-[#202124]">{s.campaignTitle}</p>
                    <p className="font-mono text-xs tabular-nums text-[#5C6470]">
                      {s.viewsAtCutoff.toLocaleString('de-DE')} Views ({s.countedThousands} × 1.000) · {fmtEur(s.amountCents)}
                    </p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-bold ${meta.className}`}>
                    {meta.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Schritt 1: Steuer- & DAC7-Profil */}
      <form onSubmit={handleSaveTax} className="mt-6 rounded-[20px] border border-[#DCE2EA] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-lg font-bold text-[#202124]">
            1. Steuerdaten &amp; DAC7 (vor erster Auszahlung)
          </h3>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
              data?.taxValidation.valid
                ? 'bg-[#EBF2FA] text-[#202124]'
                : 'bg-[#F5F7FA] text-[#5C6470]'
            }`}
          >
            {data?.taxValidation.valid ? 'Vollständig' : 'Noch offen'}
          </span>
        </div>

        <p className="mt-1.5 text-xs leading-5 text-[#5C6470]">
          Wähle zuerst dein Land – Felder und Steuerhinweise passen sich automatisch für Deutschland, Österreich und die Schweiz an. Du kannst dich auch ohne fertige Steuerdaten bereits auf Kampagnen bewerben.
        </p>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="tax-country" className="mb-1 block text-xs font-semibold text-[#202124]">
              Land / Steuerlicher Sitz *
            </label>
            <select
              id="tax-country"
              value={country}
              onChange={(e) => handleCountryChange(e.target.value as TaxCountry)}
              className="min-h-[44px] w-full rounded-xl border border-[#DCE2EA] bg-white px-3 text-sm"
            >
              <option value="DE">Deutschland (DE)</option>
              <option value="AT">Österreich (AT · Reverse Charge / EU-KUG)</option>
              <option value="CH">Schweiz (CH · Drittland / § 13b UStG)</option>
            </select>
          </div>
          <div>
            <label htmlFor="tax-legal-name" className="mb-1 block text-xs font-semibold text-[#202124]">
              Vollständiger Name / Firma *
            </label>
            <input
              id="tax-legal-name"
              value={legalName}
              onChange={(e) => setLegalName(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[#DCE2EA] px-3 text-sm"
            />
          </div>

          {/* AT: Auswahl zwischen Reverse Charge (Standard, auch fuer AT-Kleinunternehmer) und EU-KUG (-EX) */}
          {country === 'AT' && (
            <div className="sm:col-span-2 rounded-xl border border-[#DCE2EA] bg-[#F5F7FA] p-4">
              <p className="text-xs font-bold text-[#202124]">
                Umsatzsteuer-Regelung für Österreich (Leistung an track by track GmbH, Berlin)
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label
                  className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs transition ${
                    !euSmeExemption
                      ? 'border-[#06458F] bg-white shadow-sm'
                      : 'border-[#DCE2EA] bg-white/60 hover:bg-white'
                  }`}
                >
                  <input
                    type="radio"
                    name="at-tax-regime"
                    checked={!euSmeExemption}
                    onChange={() => setEuSmeExemption(false)}
                    className="mt-0.5 h-4 w-4 accent-[#06458F]"
                  />
                  <span>
                    <strong className="block text-[#202124]">
                      Reverse Charge mit UID (Standard)
                    </strong>
                    <span className="mt-1 block leading-5 text-[#5C6470]">
                      Für regelbesteuerte Unternehmen <strong>und österreichische Kleinunternehmer (§ 6 Abs. 1 Z 27 UStG AT)</strong>. 0 % USt. auf der Gutschrift; erfordert eine UID (<code>ATU...</code>, Antrag über FinanzOnline / Formular U 15 – dein Kleinunternehmerstatus im Inland bleibt unberührt).
                    </span>
                  </span>
                </label>

                <label
                  className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs transition ${
                    euSmeExemption
                      ? 'border-[#06458F] bg-white shadow-sm'
                      : 'border-[#DCE2EA] bg-white/60 hover:bg-white'
                  }`}
                >
                  <input
                    type="radio"
                    name="at-tax-regime"
                    checked={euSmeExemption}
                    onChange={() => {
                      setEuSmeExemption(true);
                      setSmallBusiness(true);
                    }}
                    className="mt-0.5 h-4 w-4 accent-[#06458F]"
                  />
                  <span>
                    <strong className="block text-[#202124]">
                      EU-Kleinunternehmerregelung (-EX)
                    </strong>
                    <span className="mt-1 block leading-5 text-[#5C6470]">
                      Nur wählen, wenn du dich über FinanzOnline explizit für die grenzüberschreitende EU-Kleinunternehmerregelung für Deutschland registriert und eine <strong><code>-EX</code>-Nummer</strong> erhalten hast (§ 19 Abs. 4 UStG DE). Kein Reverse Charge, keine ZM.
                    </span>
                  </span>
                </label>
              </div>
            </div>
          )}

          {/* CH: Klarer Hinweis fuer Schweizer Creator */}
          {country === 'CH' && (
            <div className="sm:col-span-2 rounded-xl border border-[#DCE2EA] bg-[#F5F7FA] p-4 text-xs leading-5 text-[#5C6470]">
              <strong className="text-[#202124]">Hinweis Schweiz (Drittland):</strong> Deine Vergütung wird netto (0 % USt.) im Reverse-Charge-Verfahren abgerechnet (§ 13b Abs. 2 Nr. 1 UStG, keine EU-ZM). Falls du eine Schweizer UID (<code>CHE-...</code>) hast, trage sie gerne zur Dokumentation ein. Für Schweizer Ansässige gilt keine EU-DAC7-Pflicht.
            </div>
          )}

          {/* DE-spezifische Steuerfelder */}
          {country === 'DE' && (
            <>
              <div>
                <label htmlFor="tax-dob" className="mb-1 block text-xs font-semibold text-[#202124]">
                  Geburtsdatum (DAC7 Pflicht) *
                </label>
                <input
                  id="tax-dob"
                  type="date"
                  autoComplete="bday"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-[#DCE2EA] px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="tax-id" className="mb-1 block text-xs font-semibold text-[#202124]">
                  Persönliche Steuer-ID (DAC7) *
                </label>
                <input
                  id="tax-id"
                  value={taxId}
                  onChange={(e) => setTaxId(e.target.value)}
                  placeholder="11-stellige Steuer-ID"
                  className="min-h-[44px] w-full rounded-xl border border-[#DCE2EA] px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="tax-number" className="mb-1 block text-xs font-semibold text-[#202124]">
                  Steuernummer
                </label>
                <input
                  id="tax-number"
                  value={taxNumber}
                  onChange={(e) => setTaxNumber(e.target.value)}
                  placeholder="z. B. 12/345/67890"
                  className="min-h-[44px] w-full rounded-xl border border-[#DCE2EA] px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="tax-vat" className="mb-1 block text-xs font-semibold text-[#202124]">
                  USt-IdNr. (falls vorhanden)
                </label>
                <input
                  id="tax-vat"
                  value={vatId}
                  onChange={(e) => setVatId(e.target.value)}
                  placeholder="DE123456789"
                  className="min-h-[44px] w-full rounded-xl border border-[#DCE2EA] px-3 text-sm"
                />
              </div>
            </>
          )}

          {/* AT-spezifische Steuerfelder */}
          {country === 'AT' && (
            <>
              <div>
                <label htmlFor="tax-dob" className="mb-1 block text-xs font-semibold text-[#202124]">
                  Geburtsdatum (DAC7 Pflicht) *
                </label>
                <input
                  id="tax-dob"
                  type="date"
                  autoComplete="bday"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-[#DCE2EA] px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="tax-id" className="mb-1 block text-xs font-semibold text-[#202124]">
                  Österreichische Steuernummer (DAC7 TIN) *
                </label>
                <input
                  id="tax-id"
                  value={taxId}
                  onChange={(e) => setTaxId(e.target.value)}
                  placeholder="9-stellig, z. B. 12-345/6789"
                  className="min-h-[44px] w-full rounded-xl border border-[#DCE2EA] px-3 text-sm"
                />
              </div>
              {euSmeExemption ? (
                <>
                  <div>
                    <label htmlFor="tax-eu-sme-id" className="mb-1 block text-xs font-semibold text-[#202124]">
                      EU-Kleinunternehmer-ID (-EX) *
                    </label>
                    <input
                      id="tax-eu-sme-id"
                      value={euSmeId}
                      onChange={(e) => setEuSmeId(e.target.value)}
                      placeholder="z. B. ATU12345678-EX"
                      className="min-h-[44px] w-full rounded-xl border border-[#DCE2EA] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="tax-vat" className="mb-1 block text-xs font-semibold text-[#202124]">
                      Österreichische UID-Nummer (optional)
                    </label>
                    <input
                      id="tax-vat"
                      value={vatId}
                      onChange={(e) => setVatId(e.target.value)}
                      placeholder="ATU12345678 (optional)"
                      className="min-h-[44px] w-full rounded-xl border border-[#DCE2EA] px-3 text-sm"
                    />
                  </div>
                </>
              ) : (
                <div className="sm:col-span-2">
                  <label htmlFor="tax-vat" className="mb-1 block text-xs font-semibold text-[#202124]">
                    Österreichische UID-Nummer (Pflicht für AT Reverse Charge) *
                  </label>
                  <input
                    id="tax-vat"
                    value={vatId}
                    onChange={(e) => setVatId(e.target.value)}
                    placeholder="ATU12345678"
                    className="min-h-[44px] w-full rounded-xl border border-[#DCE2EA] px-3 text-sm"
                  />
                  <span className="mt-1 block text-[11px] text-[#5C6470]">
                    Noch beantragt? Du kannst dein Profil jetzt schon speichern und die UID-Nummer vor deiner ersten Auszahlung nachtragen.
                  </span>
                </div>
              )}
            </>
          )}

          {/* CH-spezifische Steuerfelder */}
          {country === 'CH' && (
            <>
              <div>
                <label htmlFor="tax-vat" className="mb-1 block text-xs font-semibold text-[#202124]">
                  Schweizer UID (falls vorhanden)
                </label>
                <input
                  id="tax-vat"
                  value={vatId}
                  onChange={(e) => setVatId(e.target.value)}
                  placeholder="z. B. CHE-123.456.789 MWST"
                  className="min-h-[44px] w-full rounded-xl border border-[#DCE2EA] px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="tax-number" className="mb-1 block text-xs font-semibold text-[#202124]">
                  Kantonale Steuernummer (optional)
                </label>
                <input
                  id="tax-number"
                  value={taxNumber}
                  onChange={(e) => setTaxNumber(e.target.value)}
                  placeholder="Optional"
                  className="min-h-[44px] w-full rounded-xl border border-[#DCE2EA] px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="tax-dob" className="mb-1 block text-xs font-semibold text-[#202124]">
                  Geburtsdatum (optional)
                </label>
                <input
                  id="tax-dob"
                  type="date"
                  autoComplete="bday"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-[#DCE2EA] px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="tax-id" className="mb-1 block text-xs font-semibold text-[#202124]">
                  AHV-Nummer / Steuer-ID (optional)
                </label>
                <input
                  id="tax-id"
                  value={taxId}
                  onChange={(e) => setTaxId(e.target.value)}
                  placeholder="z. B. 756.1234.5678.90"
                  className="min-h-[44px] w-full rounded-xl border border-[#DCE2EA] px-3 text-sm"
                />
              </div>
            </>
          )}

          <div className="sm:col-span-2 grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-1">
              <label htmlFor="tax-street" className="mb-1 block text-xs font-semibold text-[#202124]">
                Straße &amp; Hausnummer *
              </label>
              <input
                id="tax-street"
                value={street}
                onChange={(e) => setStreet(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-[#DCE2EA] px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="tax-zip" className="mb-1 block text-xs font-semibold text-[#202124]">
                PLZ *
              </label>
              <input
                id="tax-zip"
                value={postalCode}
                onChange={(e) => setPostalCode(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-[#DCE2EA] px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="tax-city" className="mb-1 block text-xs font-semibold text-[#202124]">
                Ort *
              </label>
              <input
                id="tax-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-[#DCE2EA] px-3 text-sm"
              />
            </div>
          </div>
        </div>

        <div className="mt-4 space-y-2.5 text-xs text-[#5C6470]">
          {country === 'DE' && (
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={smallBusiness}
                onChange={(e) => setSmallBusiness(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#06458F]"
              />
              <span>
                Kleinunternehmer gemäß § 19 UStG (0 % Umsatzsteuer). Ohne Haken rechnen wir als Regelbesteuerung deine Netto-Vergütung zzgl. 19 % Umsatzsteuer ab.
              </span>
            </label>
          )}
          {country === 'AT' && !euSmeExemption && (
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={smallBusiness}
                onChange={(e) => setSmallBusiness(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#06458F]"
              />
              <span>
                Ich bin österreichische:r Kleinunternehmer:in gemäß § 6 Abs. 1 Z 27 UStG AT (informativer Hinweis – die Abrechnung nach Deutschland erfolgt im Reverse Charge mit 0 % USt.).
              </span>
            </label>
          )}
          {country === 'CH' && (
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={smallBusiness}
                onChange={(e) => setSmallBusiness(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#06458F]"
              />
              <span>
                Ich bin in der Schweiz nicht MWST-pflichtig (Jahresumsatz unter CHF 100.000).
              </span>
            </label>
          )}
          <label className="flex cursor-pointer items-start gap-2.5">
            <input
              type="checkbox"
              checked={agreeSelfBilling}
              onChange={(e) => setAgreeSelfBilling(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#06458F]"
            />
            <span>
              Ich stimme zu, dass UGC VZ (track by track GmbH) meine Vergütung im Gutschriftverfahren gemäß § 14 Abs. 2 UStG abrechnet.
            </span>
          </label>
        </div>

        {data?.taxProfile && !data.taxValidation.valid && data.taxValidation.missingFields.length > 0 && (
          <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            <strong>Noch offen vor deiner ersten Auszahlung:</strong>{' '}
            {data.taxValidation.missingFields.join(', ')}.
          </p>
        )}

        {stripeCountryMismatch && (
          <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            Dein Stripe-Auszahlungskonto wurde bereits für <strong>{data?.taxProfile?.country}</strong> angelegt. Bei einem dauerhaften Wohnsitzwechsel schreib uns bitte kurz an hi@ugc-vz.de.
          </p>
        )}

        <div className="mt-4 flex justify-end">
          <button
            type="submit"
            disabled={savingTax}
            className="btn-press inline-flex min-h-[44px] items-center rounded-full bg-[#06458F] px-5 text-xs font-semibold text-white hover:bg-[#053673] hover:opacity-90 disabled:opacity-60"
          >
            {savingTax ? 'Wird gespeichert...' : 'Steuerdaten speichern'}
          </button>
        </div>
      </form>

      {/* Schritt 2 & 3: Stripe Onboarding (erst nach gespeichertem Land!) + Auszahlungs-Vorschau */}
      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <div className="rounded-[20px] border border-[#DCE2EA] bg-white p-5">
          <h3 className="font-display text-lg font-bold text-[#202124]">
            2. Auszahlungs-Konto (Stripe Connect)
          </h3>
          <p className="mt-1.5 text-xs leading-5 text-[#5C6470]">
            Die Verifizierung deines SEPA-Bankkontos (DE, AT, CH) läuft direkt über Stripe und wird erst vor deiner ersten Auszahlung benötigt.
          </p>
          {needsCountrySaveBeforeStripe && (
            <p className="mt-2.5 rounded-lg bg-[#F5F7FA] px-3 py-2 text-xs text-[#5C6470]">
              Bitte speichere zuerst dein ausgewähltes Land (<strong>{country}</strong>) in Schritt 1, damit dein Stripe-Konto für das richtige Land eingerichtet wird.
            </p>
          )}
          <div className="mt-4 flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#202124]">
              <ShieldCheck size={15} className="text-[#1F9D55]" aria-hidden="true" />
              Status: {data?.balance.stripeOnboardingStatus || 'not_started'}
            </span>
            <button
              type="button"
              onClick={handleStartStripeOnboarding}
              disabled={startingStripe || needsCountrySaveBeforeStripe}
              className="btn-press inline-flex min-h-[42px] items-center rounded-full border border-[#06458F] px-4 text-xs font-semibold text-[#202124] hover:bg-[#F5F7FA] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {startingStripe ? 'Weiterleitung...' : 'Bankkonto über Stripe verifizieren'}
            </button>
          </div>
        </div>

        <div className="rounded-[20px] border border-[#DCE2EA] bg-white p-5">
          <h3 className="font-display text-lg font-bold text-[#202124]">
            3. Auszahlung anfordern
          </h3>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => setPayoutSpeed('standard')}
              className={`min-h-[38px] flex-1 rounded-xl border px-3 text-xs font-semibold ${
                payoutSpeed === 'standard'
                  ? 'border-[#06458F] bg-[#06458F] text-white'
                  : 'border-[#DCE2EA] text-[#202124]'
              }`}
            >
              Standard SEPA (0,00 €)
            </button>
            {canInstant && (
              <button
                type="button"
                onClick={() => setPayoutSpeed('instant')}
                className={`min-h-[38px] flex-1 rounded-xl border px-3 text-xs font-semibold ${
                  payoutSpeed === 'instant'
                    ? 'border-[#06458F] bg-[#06458F] text-white'
                    : 'border-[#DCE2EA] text-[#202124]'
                }`}
              >
                Instant Payout (1 % Stripe)
              </button>
            )}
          </div>

          <dl className="mt-4 space-y-1.5 rounded-xl bg-[#F5F7FA] p-3.5 text-xs">
            <div className="flex justify-between">
              <dt className="text-[#5C6470]">Vergütung (netto)</dt>
              <dd className="font-mono font-semibold tabular-nums">{fmtEur(availableCents)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#5C6470]">Plattformgebühr UGC VZ</dt>
              <dd className="font-mono font-semibold tabular-nums text-[#1F9D55]">0,00 €</dd>
            </div>
            {preview && preview.vatCents > 0 && (
              <div className="flex justify-between">
                <dt className="text-[#5C6470]">Umsatzsteuer (19 %, Regelbesteuerung DE)</dt>
                <dd className="font-mono font-semibold tabular-nums">+{fmtEur(preview.vatCents)}</dd>
              </div>
            )}
            {preview && preview.instantFeeCents > 0 && (
              <div className="flex justify-between">
                <dt className="text-[#5C6470]">Stripe Instant-Gebühr (1 %)</dt>
                <dd className="font-mono font-semibold tabular-nums">-{fmtEur(preview.instantFeeCents)}</dd>
              </div>
            )}
            <div className="flex justify-between border-t border-[#DCE2EA] pt-1.5 text-sm font-bold text-[#202124]">
              <dt>Auszahlungsbetrag{preview && preview.vatCents > 0 ? ' (brutto)' : ''}</dt>
              <dd className="font-mono tabular-nums">{fmtEur(preview ? preview.netPayoutCents : availableCents)}</dd>
            </div>
          </dl>

          <button
            type="button"
            disabled={requestingPayout || availableCents < (data?.minPayoutCents || 2500)}
            onClick={handleRequestPayout}
            className="btn-press mt-4 min-h-[44px] w-full rounded-full bg-[#06458F] px-5 text-xs font-semibold text-white hover:bg-[#053673] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {requestingPayout
              ? 'Auszahlung wird gestartet...'
              : availableCents < (data?.minPayoutCents || 2500)
                ? `Ab ${fmtEur(data?.minPayoutCents || 2500)} auszahlbar`
                : 'Auszahlung jetzt anfordern'}
          </button>
        </div>
      </div>

      {statusMessage && (
        <p role="status" className="mt-4 text-sm font-medium text-[#1F9D55]">
          {statusMessage}
        </p>
      )}
      {errorMessage && (
        <p role="alert" className="mt-4 text-sm font-medium text-[#D93025]">
          {errorMessage}
        </p>
      )}

      {/* Gutschriften (PDF + ZUGFeRD) & CSV Steuerexport */}
      <div className="mt-6 rounded-[20px] border border-[#DCE2EA] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-[#202124]">
              Gutschriften (PDF &amp; ZUGFeRD)
            </h3>
            <p className="text-xs text-[#5C6470]">
              Nach jeder Auszahlung findest du hier deine steuerkonforme Gutschrift ohne Gebührenabzug.
            </p>
          </div>
          <a
            href="/api/creator/credit-notes?format=csv"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[#DCE2EA] px-3.5 text-xs font-semibold text-[#202124] hover:border-[#06458F]"
          >
            <FileSpreadsheet size={14} aria-hidden="true" />
            CSV-Steuerexport
          </a>
        </div>

        {data && data.creditNotes.length > 0 ? (
          <div className="mt-4 divide-y divide-[#DCE2EA]">
            {data.creditNotes.map((note) => (
              <div key={note.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div>
                  <p className="font-mono font-bold text-[#202124]">{note.number}</p>
                  <p className="text-xs text-[#5C6470]">
                    Zeitraum {note.period} · Brutto {fmtEur(note.grossCents)}
                  </p>
                </div>
                <a
                  href={`/api/creator/credit-notes/${note.id}/pdf`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#06458F] hover:underline"
                >
                  <Download size={14} aria-hidden="true" />
                  PDF + ZUGFeRD
                </a>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-xs text-[#5C6470]">
            Noch keine Gutschriften vorhanden. Nach deiner ersten Auszahlung erscheinen sie automatisch hier.
          </p>
        )}

        {accountableUrl && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DCE2EA] bg-[#F5F7FA] p-3.5 text-xs">
            <p className="text-[#5C6470]">
              <strong className="text-[#202124]">Steuern erledigen:</strong> Importiere deine UGC VZ Gutschriften direkt in deine Buchhaltung.
            </p>
            <a
              href={accountableUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[#202124] underline"
            >
              <span>Zu Accountable</span>
              <ExternalLink size={12} aria-hidden="true" />
            </a>
          </div>
        )}
      </div>
    </section>
  );
}
