'use client';

import { FormEvent, useState } from 'react';
import { Mail, PhoneCall } from 'lucide-react';
import {
  INDUSTRY_CATEGORIES,
  INDUSTRY_CATEGORY_LIST,
  type IndustryCategory,
  type PreferredHighRiskPsp,
} from '@/app/lib/high-risk-compliance';
import { trackUGCEvents } from '@/app/lib/analytics';
import type { BrandWallet } from './useBrandWallet';

const HIGH_RISK_CATEGORIES = INDUSTRY_CATEGORY_LIST.filter((c) => c.isHighRisk);

export default function HighRiskForm({ wallet, onCancel }: { wallet: BrandWallet; onCancel?: () => void }) {
  const profile = wallet.data?.billingProfile;
  const [hrCategory, setHrCategory] = useState<IndustryCategory>(
    profile?.industryCategory && profile.industryCategory !== 'standard' ? profile.industryCategory : 'crypto_web3',
  );
  const [hrContact, setHrContact] = useState<'call' | 'email'>('call');
  const [hrPhoneOrHandle, setHrPhoneOrHandle] = useState('');
  const [hrPreferredPsp, setHrPreferredPsp] = useState<PreferredHighRiskPsp>('invoice_sepa');
  const [hrBudgetEur, setHrBudgetEur] = useState('2500');
  const [hrWebsite, setHrWebsite] = useState(profile?.website || '');
  const [hrMessage, setHrMessage] = useState('');
  const [hrSubmitting, setHrSubmitting] = useState(false);
  const [hrSuccess, setHrSuccess] = useState('');
  const [hrError, setHrError] = useState('');
  const selectedHrMeta = INDUSTRY_CATEGORIES[hrCategory] || INDUSTRY_CATEGORIES.other_high_risk;

  const handleHighRiskSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setHrSubmitting(true);
    setHrError('');
    setHrSuccess('');
    try {
      const res = await fetch('/api/brand/compliance-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          industryCategory: hrCategory,
          preferredContact: hrContact,
          phoneOrHandle: hrPhoneOrHandle.trim(),
          preferredPsp: hrPreferredPsp,
          estimatedMonthlyBudgetEur: hrBudgetEur ? Number(hrBudgetEur) : null,
          websiteUrl: hrWebsite.trim(),
          message: hrMessage.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Anfrage konnte nicht gesendet werden.');
      }
      trackUGCEvents.highRiskComplianceRequested({
        category: hrCategory,
        contact: hrContact,
        psp: hrPreferredPsp,
      });
      setHrSuccess(json.message || 'Anfrage eingegangen! Wir melden uns kurzfristig.');
      setHrMessage('');
      await wallet.reload();
    } catch (err) {
      setHrError(err instanceof Error ? err.message : 'Fehler beim Senden der Anfrage.');
    } finally {
      setHrSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleHighRiskSubmit}
      className="space-y-5 rounded-card border border-[#DCE2EA] bg-white p-5 sm:p-6"
    >
      <div>
        <h3 className="font-display text-lg font-bold text-[#202124]">
          Sonderbranche anmelden &amp; Abrechnung freischalten
        </h3>
        <p className="mt-1 text-sm leading-6 text-[#5C6470]">
          Für Krypto/Web3 (z. B. Trading-Apps), Peptide/Supplements, CBD oder iGaming richten wir nach einem kurzen Compliance-Check deinen passenden Zahlungsweg ein.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-[#202124]">Sonderbranche *</span>
          <select
            value={hrCategory}
            onChange={(e) => setHrCategory(e.target.value as IndustryCategory)}
            className="min-h-[48px] w-full rounded-input border border-[#DCE2EA] bg-white px-3.5 py-2.5 text-base text-[#202124] sm:text-sm"
          >
            {HIGH_RISK_CATEGORIES.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.shortLabel} (Sonderkonditionen nach Prüfung)
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-[#202124]">Bevorzugter Zahlungsweg *</span>
          <select
            value={hrPreferredPsp}
            onChange={(e) => setHrPreferredPsp(e.target.value as PreferredHighRiskPsp)}
            className="min-h-[48px] w-full rounded-input border border-[#DCE2EA] bg-white px-3.5 py-2.5 text-base text-[#202124] sm:text-sm"
          >
            <option value="invoice_sepa">SEPA-Vorkasse auf Rechnung (schnellster Start)</option>
            <option value="high_risk_psp">High-Risk-PSP (Karte / SEPA Sonderanbieter)</option>
            <option value="crypto_usdc">Stablecoin / USDC-Settlement (Krypto-Partner)</option>
          </select>
        </label>

        <div>
          <span className="mb-1.5 block text-sm font-medium text-[#202124]">Wie sollen wir dich kontaktieren?</span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setHrContact('call')}
              className={`inline-flex items-center justify-center min-h-[48px] gap-1.5 rounded-button border px-3 text-sm font-semibold ${
                hrContact === 'call'
                  ? 'border-[#06458F] bg-[#06458F] text-white'
                  : 'border-[#DCE2EA] bg-[#F5F7FA] text-[#202124]'
              }`}
            >
              <PhoneCall size={13} /> Kurzer Call (15 Min)
            </button>
            <button
              type="button"
              onClick={() => setHrContact('email')}
              className={`inline-flex items-center justify-center min-h-[48px] gap-1.5 rounded-button border px-3 text-sm font-semibold ${
                hrContact === 'email'
                  ? 'border-[#06458F] bg-[#06458F] text-white'
                  : 'border-[#DCE2EA] bg-[#F5F7FA] text-[#202124]'
              }`}
            >
              <Mail size={13} /> Per E-Mail
            </button>
          </div>
        </div>

        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-[#202124]">
            {hrContact === 'call' ? 'Telefon / Telegram / Terminwunsch' : 'Ansprechpartner / Rückfragen'}
          </span>
          <input
            type="text"
            maxLength={120}
            value={hrPhoneOrHandle}
            onChange={(e) => setHrPhoneOrHandle(e.target.value)}
            placeholder={hrContact === 'call' ? 'z. B. +49 170 ... oder @telegram' : 'z. B. bitte Konditionen per Mail'}
            className="min-h-[48px] w-full rounded-input border border-[#DCE2EA] bg-white px-3.5 py-2.5 text-base text-[#202124] sm:text-sm"
          />
        </label>

        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-[#202124]">Website / Shop-URL</span>
          <input
            type="text"
            maxLength={300}
            value={hrWebsite}
            onChange={(e) => setHrWebsite(e.target.value)}
            placeholder="https://deinemarke.de"
            className="min-h-[48px] w-full rounded-input border border-[#DCE2EA] bg-white px-3.5 py-2.5 text-base text-[#202124] sm:text-sm"
          />
        </label>

        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-[#202124]">Geplantes Monatsbudget (€)</span>
          <input
            type="number"
            min={500}
            max={1000000}
            value={hrBudgetEur}
            onChange={(e) => setHrBudgetEur(e.target.value)}
            placeholder="z. B. 2500"
            className="min-h-[48px] w-full rounded-input border border-[#DCE2EA] bg-white px-3.5 py-2.5 text-base text-[#202124] sm:text-sm"
          />
        </label>
      </div>

      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-[#202124]">Kurze Produkt- &amp; Kampagnenbeschreibung</span>
        <textarea
          rows={2}
          maxLength={1500}
          value={hrMessage}
          onChange={(e) => setHrMessage(e.target.value)}
          placeholder="z. B. Skincare mit Peptiden, 4 Creator im Monats-Retainer"
          className="min-h-[48px] w-full rounded-input border border-[#DCE2EA] bg-white px-3.5 py-2.5 text-base text-[#202124] sm:text-sm"
        />
      </label>

      <div className="rounded-input bg-[#F5F7FA] px-3.5 py-2.5 text-sm text-[#5C6470]">
        <strong className="text-[#202124]">Konditionen ({selectedHrMeta.shortLabel}):</strong>{' '}
        Individuelle Servicegebühr je nach Branche, Volumen &amp; Zahlungsanbieter (Klärung im kurzen Call oder per E-Mail). Creator zahlen weiterhin 0 %.
      </div>

      {hrSuccess && (
        <p role="status" className="rounded-input border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-900">
          {hrSuccess}
        </p>
      )}
      {hrError && (
        <p role="alert" className="text-sm font-semibold text-[#D10523]">
          {hrError}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[48px] rounded-button border border-[#DCE2EA] px-4 text-sm font-semibold text-[#5C6470]"
          >
            Abbrechen
          </button>
        )}
        <button
          type="submit"
          disabled={hrSubmitting}
          className="inline-flex btn-press min-h-[48px] items-center rounded-button bg-[#06458F] px-5 text-sm font-semibold text-white hover:bg-[#053673] disabled:opacity-50"
        >
          {hrSubmitting
            ? 'Wird gesendet ...'
            : hrContact === 'call'
              ? 'Compliance-Call & Abrechnung anfragen'
              : 'Konditionen & Rechnung per E-Mail anfragen'}
        </button>
      </div>
    </form>
  );
}
