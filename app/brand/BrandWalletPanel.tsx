'use client';

import { FormEvent, useState } from 'react';
import { CheckCircle2, Download, RotateCcw, ShieldAlert } from 'lucide-react';
import AnimatedEur from '@/app/components/motion/AnimatedEur';
import BudgetBar from '@/app/components/motion/BudgetBar';
import { Reveal } from '@/app/components/motion/Reveal';
import { CARD_SURCHARGE_LABEL } from '@/app/lib/payments-ledger';
import { INDUSTRY_CATEGORIES } from '@/app/lib/high-risk-compliance';
import BalanceBar from './wallet/BalanceBar';
import HighRiskForm from './wallet/HighRiskForm';
import TopupForm from './wallet/TopupForm';
import { fmtEur, sumSpentCents, type BrandWallet, type WalletResponse } from './wallet/useBrandWallet';

const TOPUP_STATUS: Record<string, { text: string; tone: string }> = {
  succeeded: { text: 'Bezahlt', tone: 'bg-emerald-50 text-emerald-800' },
  pending: { text: 'Zahlung offen', tone: 'bg-amber-50 text-amber-800' },
  failed: { text: 'Abgebrochen', tone: 'bg-[#FDECEF] text-[#D10523]' },
  refunded: { text: 'Erstattet', tone: 'bg-[#F5F7FA] text-[#5C6470]' },
};

const REFUND_STATUS: Record<string, { text: string; tone: string }> = {
  requested: { text: 'In Bearbeitung', tone: 'bg-amber-50 text-amber-800' },
  refunded: { text: 'Erstattet', tone: 'bg-emerald-50 text-emerald-800' },
  rejected: { text: 'Zurück im Wallet', tone: 'bg-[#F5F7FA] text-[#5C6470]' },
};

function topupDetails(t: WalletResponse['topups'][number]): string {
  const vat =
    t.vatCents && t.vatCents > 0
      ? `${fmtEur(t.vatCents)} USt.`
      : t.vatRateType === 'eu_reverse_charge'
        ? 'Reverse Charge, 0 % USt.'
        : t.vatRateType === 'non_eu_export'
          ? 'Drittland, 0 % USt.'
          : '';
  return [
    t.surchargeCents > 0 ? `${fmtEur(t.surchargeCents)} ${t.surchargeLabel || CARD_SURCHARGE_LABEL}` : '',
    vat,
  ]
    .filter(Boolean)
    .join(', ');
}

export default function BrandWalletPanel({
  wallet,
  topupResult,
  showTopup,
  onToggleTopup,
  prefillAmountEur,
  returnCampaignPublicId,
}: {
  wallet: BrandWallet;
  /** Rueckkehr aus dem Stripe-Checkout (?topup=success | cancelled). */
  topupResult: 'success' | 'cancelled' | null;
  showTopup: boolean;
  onToggleTopup: (open: boolean) => void;
  prefillAmountEur?: number | null;
  returnCampaignPublicId?: string | null;
}) {
  const [showHighRiskForm, setShowHighRiskForm] = useState(false);
  const [showRefundForm, setShowRefundForm] = useState(false);
  const [refundEur, setRefundEur] = useState('');
  const [refundIban, setRefundIban] = useState('');
  const [refundHolder, setRefundHolder] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [submittingRefund, setSubmittingRefund] = useState(false);
  const [refundFeedback, setRefundFeedback] = useState('');
  const [refundError, setRefundError] = useState('');
  const [blockedNotice, setBlockedNotice] = useState('');
  const [cancellingTopupId, setCancellingTopupId] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState('');
  const { data, status, reload } = wallet;

  const handleRequestRefund = async (e: FormEvent) => {
    e.preventDefault();
    setSubmittingRefund(true);
    setRefundError('');
    setRefundFeedback('');
    try {
      const eurNum = Number(refundEur.replace(',', '.'));
      if (!Number.isFinite(eurNum) || eurNum < 1) {
        throw new Error('Bitte gib einen Erstattungsbetrag von mindestens 1 € an.');
      }
      const res = await fetch('/api/brand/wallet/refund-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountEur: eurNum,
          iban: refundIban.trim(),
          accountHolder: refundHolder.trim(),
          reason: refundReason.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Erstattungsanfrage konnte nicht gespeichert werden.');
      }
      setRefundFeedback(
        `Erstattungsanfrage über ${fmtEur(json.refundRequest.grossRefundCents)} brutto (${fmtEur(json.refundRequest.amountCents)} netto) eingegangen. Wir erstatten in der Regel innerhalb von 2 Werktagen inkl. Stornorechnung.`,
      );
      setShowRefundForm(false);
      setRefundReason('');
      await reload();
    } catch (err) {
      setRefundError(err instanceof Error ? err.message : 'Erstattungsanfrage fehlgeschlagen.');
    } finally {
      setSubmittingRefund(false);
    }
  };

  const handleCancelPendingTopup = async (topupId: string) => {
    setCancellingTopupId(topupId);
    setCancelError('');
    try {
      const res = await fetch(`/api/brand/wallet/topup/${encodeURIComponent(topupId)}/cancel`, {
        method: 'POST',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Offene Aufladung konnte nicht abgebrochen werden.');
      }
      await reload();
    } catch (err) {
      setCancelError(err instanceof Error ? err.message : 'Offene Aufladung konnte nicht abgebrochen werden.');
    } finally {
      setCancellingTopupId(null);
    }
  };

  if (!data) {
    return status === 'error' ? (
      <div role="alert" className="rounded-card border border-[#DCE2EA] bg-[#F5F7FA] p-6 sm:p-8">
        <h2 className="text-lg font-bold text-[#202124]">Guthaben konnte nicht geladen werden</h2>
        <p className="mt-1 text-sm leading-6 text-[#5C6470]">
          Dein Guthaben ist davon nicht betroffen, wir können den Stand nur gerade nicht anzeigen.
        </p>
        <button
          type="button"
          onClick={() => void reload()}
          className="btn-press mt-4 min-h-[48px] rounded-button bg-[#06458F] px-5 text-sm font-semibold text-white hover:bg-[#053673]"
        >
          Erneut laden
        </button>
      </div>
    ) : (
      <div role="status" aria-label="Guthaben wird geladen" className="animate-pulse space-y-4 motion-reduce:animate-none">
        <div className="h-56 rounded-card bg-[#EAEFF5]" />
        <div className="h-32 rounded-card bg-[#F5F7FA]" />
      </div>
    );
  }

  const profile = data.billingProfile;
  const isHighRiskBrand = profile?.billingTier === 'high_risk_custom';
  const industry = INDUSTRY_CATEGORIES[profile?.industryCategory || 'standard'] || INDUSTRY_CATEGORIES.standard;
  const request = profile?.latestComplianceRequest;
  const highRiskFormOpen = showHighRiskForm || (isHighRiskBrand && !request);

  return (
    <div className="space-y-6">
      {topupResult === 'success' && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm text-emerald-900">
          <p className="flex items-start gap-2.5 leading-6">
            <CheckCircle2 size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              <strong>Zahlung übermittelt.</strong> Dein Guthaben erscheint hier, sobald die Zahlung bestätigt ist. Bei SEPA-Lastschrift kann das einige Werktage dauern.
            </span>
          </p>
          <button type="button" onClick={() => void reload()} className="min-h-[44px] font-semibold underline underline-offset-4">
            Stand aktualisieren
          </button>
        </div>
      )}
      {topupResult === 'cancelled' && (
        <p role="status" className="rounded-card border border-amber-200 bg-amber-50 px-5 py-4 text-sm leading-6 text-amber-900">
          <strong>Aufladung abgebrochen.</strong> Du kannst sie unten jederzeit neu starten.
        </p>
      )}
      {status === 'error' && (
        <p role="alert" className="rounded-card border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900">
          Der Stand konnte gerade nicht aktualisiert werden. Du siehst die zuletzt geladenen Werte.
        </p>
      )}
      {refundFeedback && (
        <p role="status" className="rounded-card border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm leading-6 text-emerald-900">
          {refundFeedback}
        </p>
      )}
      {blockedNotice && (
        <p role="alert" className="rounded-card border border-amber-200 bg-amber-50 px-5 py-4 text-sm leading-6 text-amber-900">
          {blockedNotice}
        </p>
      )}

      {/* Guthaben */}
      <section aria-labelledby="brand-wallet-title" className="rounded-card bg-[#062A59] p-5 text-white sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <h2 id="brand-wallet-title" className="text-sm font-medium text-white/80">Verfügbares Guthaben</h2>
            <AnimatedEur
              cents={data.wallet.availableCents}
              className="mt-1 block font-display text-4xl font-bold tracking-tight sm:text-5xl"
            />
          </div>
          <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
            {!isHighRiskBrand && data.wallet.availableCents >= 100 && (
              <button
                type="button"
                aria-expanded={showRefundForm}
                onClick={() => {
                  if (!showRefundForm) {
                    onToggleTopup(false);
                    setShowHighRiskForm(false);
                    setRefundError('');
                    setRefundEur((data.wallet.availableCents / 100).toFixed(2).replace('.', ','));
                    setRefundHolder((prev) => prev || data.wallet.billingCompany || '');
                  }
                  setShowRefundForm((v) => !v);
                }}
                className="btn-press inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-button border border-white/25 bg-white/10 px-4 text-sm font-semibold text-white hover:bg-white/20 sm:w-auto"
              >
                <RotateCcw size={15} aria-hidden="true" />
                {showRefundForm ? 'Erstattung schließen' : 'Restguthaben erstatten'}
              </button>
            )}
            <button
              type="button"
              aria-expanded={isHighRiskBrand ? highRiskFormOpen : showTopup}
              onClick={() => {
                if (isHighRiskBrand) {
                  setShowHighRiskForm((v) => !v);
                } else {
                  setShowHighRiskForm(false);
                  setShowRefundForm(false);
                  onToggleTopup(!showTopup);
                }
              }}
              className="btn-press min-h-[48px] w-full rounded-button bg-white px-6 text-sm font-semibold text-[#06458F] hover:bg-[#EBF2FA] sm:w-auto"
            >
              {isHighRiskBrand ? 'Abrechnung klären' : showTopup ? 'Aufladen schließen' : 'Guthaben aufladen'}
            </button>
          </div>
        </div>
        <BalanceBar data={data} className="mt-7" />
        <dl className="mt-4 grid grid-cols-2 gap-4 text-sm sm:max-w-md">
          <div>
            <dt className="flex items-center gap-2 text-white/80">
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[#0A5BB8]" />
              Reserviert
            </dt>
            <dd className="mt-0.5 text-base font-semibold tabular-nums">{fmtEur(data.wallet.reservedCents)}</dd>
          </div>
          <div>
            <dt className="flex items-center gap-2 text-white/80">
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-white/40" />
              Ausgegeben
            </dt>
            <dd className="mt-0.5 text-base font-semibold tabular-nums">{fmtEur(sumSpentCents(data))}</dd>
          </div>
        </dl>
      </section>

      {isHighRiskBrand && (
        <section className="flex items-start gap-3 rounded-card border border-[#DCE2EA] bg-white p-5 text-sm leading-6 text-[#5C6470] sm:p-6">
          <ShieldAlert size={18} className="mt-0.5 shrink-0 text-[#D10523]" aria-hidden="true" />
          <div>
            <p className="font-semibold text-[#202124]">
              {profile?.complianceStatus === 'custom_psp_active'
                ? `Eigener Zahlungsweg für ${industry.shortLabel} ist aktiv`
                : `Für ${industry.shortLabel} richten wir einen eigenen Zahlungsweg ein`}
            </p>
            <p className="mt-1">
              Stripe nimmt Zahlungen aus dieser Branche nicht regulär an, deshalb ist das normale Aufladen aus. Möglich sind Vorkasse per SEPA, ein spezialisierter Zahlungsanbieter oder USDC. Die Konditionen klären wir individuell, Creator zahlen 0 %.
            </p>
            {request && (
              <p className="mt-2 font-medium text-[#202124]">
                Deine Anfrage vom {new Date(request.createdAt).toLocaleDateString('de-DE')} ist eingegangen. Wir melden uns per{' '}
                {request.preferredContact === 'call' ? 'Telefon' : 'E-Mail'}.
              </p>
            )}
          </div>
        </section>
      )}

      <Reveal open={highRiskFormOpen}>
        <HighRiskForm wallet={wallet} onCancel={isHighRiskBrand ? undefined : () => setShowHighRiskForm(false)} />
      </Reveal>

      <Reveal open={!isHighRiskBrand && showTopup}>
        <TopupForm
          key={prefillAmountEur ?? 'default'}
          wallet={wallet}
          initialAmountEur={prefillAmountEur}
          returnCampaignPublicId={returnCampaignPublicId}
          onHighRiskBlocked={(message) => {
            setBlockedNotice(message);
            onToggleTopup(false);
            setShowHighRiskForm(true);
          }}
        />
      </Reveal>

      <Reveal open={!isHighRiskBrand && showRefundForm}>
        <form
          onSubmit={(e) => void handleRequestRefund(e)}
          className="space-y-4 rounded-card border border-[#DCE2EA] bg-white p-5 sm:p-6"
        >
          <div>
            <h3 className="text-base font-bold text-[#202124]">Ungenutztes Restguthaben erstatten</h3>
            <p className="mt-1 text-sm leading-6 text-[#5C6470]">
              Nicht verbrauchtes Guthaben (netto) erstatten wir dir inklusive anteiliger USt. über dein ursprüngliches Zahlungsmittel (Stripe) oder per SEPA-Überweisung zurück. Danach steht hier sofort deine Stornorechnung als PDF bereit.
            </p>
          </div>
          {refundError && (
            <p role="alert" className="rounded-input border border-[#F2072A]/30 bg-[#FDECEF] px-4 py-3 text-sm text-[#9E0B22]">
              {refundError}
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="brand-refund-eur" className="block text-xs font-semibold uppercase tracking-wide text-[#5C6470]">
                Netto-Betrag in € (max. {fmtEur(data.wallet.availableCents)}) *
              </label>
              <input
                id="brand-refund-eur"
                type="text"
                inputMode="decimal"
                required
                value={refundEur}
                onChange={(e) => setRefundEur(e.target.value)}
                placeholder="z. B. 500,00"
                className="mt-1.5 min-h-[44px] w-full rounded-input border border-[#DCE2EA] bg-white px-3.5 text-sm text-[#202124] outline-none focus:border-[#06458F] focus:ring-2 focus:ring-[#06458F]/15"
              />
            </div>
            <div>
              <label htmlFor="brand-refund-holder" className="block text-xs font-semibold uppercase tracking-wide text-[#5C6470]">
                Kontoinhaber (optional)
              </label>
              <input
                id="brand-refund-holder"
                type="text"
                value={refundHolder}
                onChange={(e) => setRefundHolder(e.target.value)}
                placeholder="Firma / Kontoinhaber"
                className="mt-1.5 min-h-[44px] w-full rounded-input border border-[#DCE2EA] bg-white px-3.5 text-sm text-[#202124] outline-none focus:border-[#06458F] focus:ring-2 focus:ring-[#06458F]/15"
              />
            </div>
            <div>
              <label htmlFor="brand-refund-iban" className="block text-xs font-semibold uppercase tracking-wide text-[#5C6470]">
                IBAN für SEPA-Rücküberweisung (optional)
              </label>
              <input
                id="brand-refund-iban"
                type="text"
                value={refundIban}
                onChange={(e) => setRefundIban(e.target.value)}
                placeholder="DE89 3704 0044 … (falls nicht via Stripe)"
                className="mt-1.5 min-h-[44px] w-full rounded-input border border-[#DCE2EA] bg-white px-3.5 font-mono text-sm text-[#202124] outline-none focus:border-[#06458F] focus:ring-2 focus:ring-[#06458F]/15"
              />
            </div>
            <div>
              <label htmlFor="brand-refund-reason" className="block text-xs font-semibold uppercase tracking-wide text-[#5C6470]">
                Hinweis / Grund (optional)
              </label>
              <input
                id="brand-refund-reason"
                type="text"
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="z. B. Kampagne beendet, Restbudget auszahlen"
                className="mt-1.5 min-h-[44px] w-full rounded-input border border-[#DCE2EA] bg-white px-3.5 text-sm text-[#202124] outline-none focus:border-[#06458F] focus:ring-2 focus:ring-[#06458F]/15"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={submittingRefund}
              className="btn-press min-h-[44px] rounded-button bg-[#06458F] px-5 text-sm font-semibold text-white hover:bg-[#053673] disabled:opacity-50"
            >
              {submittingRefund ? 'Anfrage wird gespeichert …' : 'Erstattung anfragen'}
            </button>
            <button
              type="button"
              onClick={() => setShowRefundForm(false)}
              className="min-h-[44px] rounded-button border border-[#DCE2EA] bg-white px-4 text-sm font-semibold text-[#5C6470] hover:border-[#06458F] hover:text-[#202124]"
            >
              Abbrechen
            </button>
          </div>
        </form>
      </Reveal>

      <div className="grid gap-6 lg:grid-cols-12">
        <section aria-labelledby="wallet-reservations" className="lg:col-span-5">
          <h3 id="wallet-reservations" className="text-lg font-bold text-[#202124]">Budget je Kampagne</h3>
          {data.reservations.length === 0 ? (
            <p className="mt-2 text-sm leading-6 text-[#5C6470]">
              Noch nichts reserviert. Sobald du für eine Kampagne Budget reservierst, siehst du hier, wie viel davon ausgegeben ist.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-[#DCE2EA] rounded-card border border-[#DCE2EA] bg-white px-5">
              {data.reservations.map((res) => {
                const used = res.releasedCreatorCents + res.releasedFeeCents;
                const pct = res.budgetCapCents > 0 ? Math.min(100, Math.round((used / res.budgetCapCents) * 100)) : 0;
                return (
                  <li key={res.campaignId} className="py-4">
                    <p className="font-semibold text-[#202124]">{res.title}</p>
                    <BudgetBar usedPercent={pct} label={`Budget ${res.title}`} className="mt-2.5" />
                    <p className="mt-2 text-sm tabular-nums text-[#5C6470]">
                      {fmtEur(used)} von {fmtEur(res.budgetCapCents)} ausgegeben
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby="wallet-invoices" className="space-y-6 lg:col-span-7">
          <div>
            <h3 id="wallet-invoices" className="text-lg font-bold text-[#202124]">Aufladungen und Rechnungen</h3>
            {cancelError && (
              <p role="alert" className="mt-3 rounded-card border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">
                {cancelError}
              </p>
            )}
            {data.topups.length === 0 ? (
              <p className="mt-2 text-sm leading-6 text-[#5C6470]">
                Nach deiner ersten Aufladung findest du hier die Rechnung als PDF.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[#DCE2EA] rounded-card border border-[#DCE2EA] bg-white px-5">
                {data.topups.map((t) => {
                  const badge = TOPUP_STATUS[t.status] || { text: t.status, tone: 'bg-[#F5F7FA] text-[#5C6470]' };
                  const details = topupDetails(t);
                  const isCancelling = cancellingTopupId === t.id;
                  return (
                    <li key={t.id} className="grid grid-cols-[1fr_auto] items-start gap-x-4 gap-y-1 py-4 text-sm">
                      <p className="font-semibold tabular-nums text-[#202124]">
                        {fmtEur(t.amountCents)} Guthaben
                      </p>
                      <span className={`justify-self-end rounded-full px-2.5 py-0.5 font-medium ${badge.tone}`}>{badge.text}</span>
                      <p className="leading-6 text-[#5C6470]">
                        {new Date(t.createdAt).toLocaleDateString('de-DE')}
                        {t.invoiceNumber ? `, ${t.invoiceNumber}` : ''}
                        <span className="block tabular-nums">
                          {fmtEur(t.totalChargedCents)} gesamt{details ? `, davon ${details}` : ''}
                        </span>
                      </p>
                      {t.status === 'succeeded' && (
                        <a
                          href={`/api/brand/invoices/${t.id}/pdf`}
                          aria-label={`Rechnung ${t.invoiceNumber || ''} als PDF`}
                          className="inline-flex min-h-[44px] items-center gap-1.5 justify-self-end font-semibold text-[#06458F] hover:underline"
                        >
                          <Download size={16} aria-hidden="true" />
                          PDF
                        </a>
                      )}
                      {t.status === 'pending' && (
                        <button
                          type="button"
                          disabled={isCancelling}
                          onClick={() => void handleCancelPendingTopup(t.id)}
                          aria-label={`Offene Aufladung ${t.invoiceNumber || ''} abbrechen`}
                          className="inline-flex min-h-[44px] items-center justify-self-end font-semibold text-[#C90522] hover:underline disabled:opacity-50"
                        >
                          {isCancelling ? 'Bricht ab …' : 'Abbrechen'}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {(data.refundRequests || []).length > 0 && (
            <div>
              <h3 id="wallet-refunds" className="text-lg font-bold text-[#202124]">
                Rückerstattungen &amp; Stornorechnungen
              </h3>
              <ul className="mt-3 divide-y divide-[#DCE2EA] rounded-card border border-[#DCE2EA] bg-white px-5">
                {(data.refundRequests || []).map((r) => {
                  const badge = REFUND_STATUS[r.status] || { text: r.status, tone: 'bg-[#F5F7FA] text-[#5C6470]' };
                  return (
                    <li key={r.id} className="grid grid-cols-[1fr_auto] items-start gap-x-4 gap-y-1 py-4 text-sm">
                      <p className="font-semibold tabular-nums text-[#202124]">
                        {fmtEur(r.grossRefundCents)} brutto ({fmtEur(r.amountCents)} netto)
                      </p>
                      <span className={`justify-self-end rounded-full px-2.5 py-0.5 font-medium ${badge.tone}`}>
                        {badge.text}
                      </span>
                      <p className="leading-6 text-[#5C6470]">
                        {new Date(r.createdAt).toLocaleDateString('de-DE')}
                        {r.stornoInvoiceNumber ? `, ${r.stornoInvoiceNumber}` : ''}
                        {r.vatCents > 0 ? ` · inkl. ${fmtEur(r.vatCents)} USt.` : ''}
                        {r.adminNote ? (
                          <span className="block text-xs text-[#5C6470]">{r.adminNote}</span>
                        ) : null}
                      </p>
                      {r.status === 'refunded' && (
                        <a
                          href={`/api/brand/refunds/${r.id}/pdf`}
                          aria-label={`Stornorechnung ${r.stornoInvoiceNumber || ''} als PDF`}
                          className="inline-flex min-h-[44px] items-center gap-1.5 justify-self-end font-semibold text-[#06458F] hover:underline"
                        >
                          <Download size={16} aria-hidden="true" />
                          Storno-PDF
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>
      </div>

      {!isHighRiskBrand && !showHighRiskForm && (
        <p className="border-t border-[#DCE2EA] pt-5 text-sm leading-6 text-[#5C6470]">
          Krypto, Peptide, CBD oder iGaming? Dafür brauchst du einen eigenen Zahlungsweg.{' '}
          <button
            type="button"
            onClick={() => {
              onToggleTopup(false);
              setShowHighRiskForm(true);
            }}
            className="font-semibold text-[#06458F] underline underline-offset-4"
          >
            Sonderabrechnung anfragen
          </button>
        </p>
      )}
    </div>
  );
}
