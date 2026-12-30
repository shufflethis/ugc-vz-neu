'use client';

import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRightLeft,
  Banknote,
  CheckCircle2,
  Download,
  ExternalLink,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  UserPlus,
  Wallet,
  XCircle,
} from 'lucide-react';
import BrandLogoMark from '@/app/components/BrandLogoMark';
import type {
  AdminBrandOverviewItem,
  AdminBrandsOverviewPayload,
  AdminCampaignOverviewItem,
  AdminCreatorBalanceItem,
  AdminRefundRequestItem,
} from '@/app/lib/brand-superadmin';
import type { CompensationModel } from '@/app/lib/brand-workspace';
import { fmtEur } from './wallet/useBrandWallet';

export interface ConciergeTargetBrand {
  id: string;
  email: string;
  companyName: string;
  contactName: string;
  website: string;
  availableCents: number;
}

const STATUS_BADGES: Record<string, { label: string; cls: string }> = {
  active: { label: 'Aktiv', cls: 'bg-emerald-50 text-emerald-800' },
  draft: { label: 'Entwurf', cls: 'bg-amber-50 text-amber-800' },
  paused: { label: 'Pausiert', cls: 'bg-[#F5F7FA] text-[#5C6470]' },
  completed: { label: 'Abgeschlossen', cls: 'bg-[#EBF2FA] text-[#06458F]' },
};

const MODEL_LABELS: Record<CompensationModel, string> = {
  fixed: 'Fixpreis / Video',
  tkp: 'Pay-per-View (TKP)',
  hybrid: 'Hybrid (Fix + Views)',
  affiliate: 'Affiliate / Kickback',
  retainer: 'Retainer',
  barter: 'Produkt / Barter',
};

const fieldClass =
  'min-h-[42px] w-full rounded-input border border-[#DCE2EA] bg-white px-3 py-2 text-sm text-[#202124] outline-none transition-colors focus:border-[#06458F] focus:ring-2 focus:ring-[#06458F]/15';

function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('de-DE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'Europe/Berlin',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

interface CreditPreview {
  brandId: string;
  brandEmail: string;
  brandCompanyName: string;
  mode: 'creator_pool' | 'net_budget';
  providerRef: string;
  alreadySettled: boolean;
  existingInvoiceNumber: string | null;
  billing: {
    company: string;
    street: string;
    postalCode: string;
    city: string;
    country: string;
    vatId: string;
  };
  walletAvailableBeforeCents: number;
  creditNetCents: number;
  vatCents: number;
  grossInvoiceCents: number;
  vatRateType: string;
  feeBps: number;
  creatorPoolCapCents: number;
  platformFeeCapCents: number;
  walletAvailableAfterCents: number;
}

export default function AdminBrandsPanel({
  onStartCampaignForBrand,
}: {
  onStartCampaignForBrand?: (target: ConciergeTargetBrand) => void;
} = {}) {
  const [data, setData] = useState<AdminBrandsOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'draft' | 'paused' | 'completed'>('all');
  const [cancellingTopupId, setCancellingTopupId] = useState<string | null>(null);

  // Neues Kundenkonto im Concierge-Modus anlegen
  const [createBrandOpen, setCreateBrandOpen] = useState(false);
  const [newBrandEmail, setNewBrandEmail] = useState('');
  const [newBrandCompany, setNewBrandCompany] = useState('');
  const [newBrandContact, setNewBrandContact] = useState('');
  const [newBrandWebsite, setNewBrandWebsite] = useState('');
  const [newBrandStreet, setNewBrandStreet] = useState('');
  const [newBrandZip, setNewBrandZip] = useState('');
  const [newBrandCity, setNewBrandCity] = useState('');
  const [newBrandCountry, setNewBrandCountry] = useState('DE');
  const [newBrandVatId, setNewBrandVatId] = useState('');
  const [createBrandBusy, setCreateBrandBusy] = useState(false);
  const [createBrandError, setCreateBrandError] = useState('');

  // Entwurf / unreservierte Kampagne an Kundenkonto uebertragen
  const [transferBusyPublicId, setTransferBusyPublicId] = useState<string | null>(null);

  // Agentur-Guthaben-Buchung (Inline-Panel pro Brand-Konto)
  const [creditTargetBrand, setCreditTargetBrand] = useState<AdminBrandOverviewItem | null>(null);
  const [creditMode, setCreditMode] = useState<'creator_pool' | 'net_budget'>('creator_pool');
  const [creditAmountEur, setCreditAmountEur] = useState('1500');
  const [creditRef, setCreditRef] = useState('');
  const [billingCompany, setBillingCompany] = useState('');
  const [billingStreet, setBillingStreet] = useState('');
  const [billingZip, setBillingZip] = useState('');
  const [billingCity, setBillingCity] = useState('');
  const [billingCountry, setBillingCountry] = useState('DE');
  const [billingVatId, setBillingVatId] = useState('');
  const [creditPreview, setCreditPreview] = useState<CreditPreview | null>(null);
  const [creditBusy, setCreditBusy] = useState(false);
  const [creditError, setCreditError] = useState('');

  // Brand-Rueckerstattungen (Inline-Bearbeitung)
  const [activeRefundId, setActiveRefundId] = useState<string | null>(null);
  const [refundMethodChoice, setRefundMethodChoice] = useState<'stripe_refund' | 'sepa_manual'>('sepa_manual');
  const [refundManualRef, setRefundManualRef] = useState('');
  const [refundAdminNote, setRefundAdminNote] = useState('');
  const [refundBusyId, setRefundBusyId] = useState<string | null>(null);
  const [refundActionError, setRefundActionError] = useState('');

  // Manuelle SEPA-Creator-Auszahlung (Fallback zu Stripe Connect)
  const [activeCreatorPayoutId, setActiveCreatorPayoutId] = useState<string | null>(null);
  const [creatorPayoutEur, setCreatorPayoutEur] = useState('');
  const [creatorPayoutRef, setCreatorPayoutRef] = useState('');
  const [creatorPayoutBusy, setCreatorPayoutBusy] = useState(false);
  const [creatorPayoutError, setCreatorPayoutError] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/brand/admin/overview', { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Marken-Übersicht konnte nicht geladen werden.');
      }
      setData({
        summary: json.summary,
        brands: json.brands || [],
        campaigns: json.campaigns || [],
        refundRequests: json.refundRequests || [],
        creatorBalances: json.creatorBalances || [],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Marken-Übersicht konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleCreateBrand = async (e: FormEvent) => {
    e.preventDefault();
    setCreateBrandBusy(true);
    setCreateBrandError('');
    setNotice('');
    try {
      const res = await fetch('/api/brand/admin/create-brand', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: newBrandEmail.trim(),
          companyName: newBrandCompany.trim(),
          contactName: newBrandContact.trim(),
          website: newBrandWebsite.trim(),
          billing: {
            company: newBrandCompany.trim() || newBrandContact.trim(),
            street: newBrandStreet.trim(),
            postalCode: newBrandZip.trim(),
            city: newBrandCity.trim(),
            country: newBrandCountry,
            vatId: newBrandVatId.trim(),
          },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Kundenkonto konnte nicht angelegt werden.');
      }
      setCreateBrandOpen(false);
      setNewBrandEmail('');
      setNewBrandCompany('');
      setNewBrandContact('');
      setNewBrandWebsite('');
      setNewBrandStreet('');
      setNewBrandZip('');
      setNewBrandCity('');
      setNewBrandVatId('');
      setNotice(
        json.createdNow
          ? `Kundenkonto „${json.brand?.companyName || json.brand?.email}“ (${json.brand?.email}) angelegt & verifiziert — du kannst jetzt direkt Guthaben einbuchen oder Kampagnen im Kundenkonto anlegen.`
          : `Kundenkonto „${json.brand?.companyName || json.brand?.email}“ (${json.brand?.email}) existiert bereits und ist sofort einsatzbereit.`,
      );
      await loadOverview();
    } catch (err) {
      setCreateBrandError(err instanceof Error ? err.message : 'Kundenkonto konnte nicht angelegt werden.');
    } finally {
      setCreateBrandBusy(false);
    }
  };

  const handleTransferCampaign = async (campaignPublicId: string, targetBrandId: string) => {
    setTransferBusyPublicId(campaignPublicId);
    setNotice('');
    setError('');
    try {
      const res = await fetch('/api/brand/admin/transfer-campaign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaignPublicId, targetBrandId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Kampagne konnte nicht zugeordnet werden.');
      }
      setNotice(
        json.transferredNow
          ? `Kampagne ${campaignPublicId} wurde sauber an „${json.targetBrand?.companyName || json.targetBrand?.email}“ übertragen.`
          : `Kampagne ${campaignPublicId} gehört bereits diesem Kundenkonto.`,
      );
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kampagne konnte nicht zugeordnet werden.');
    } finally {
      setTransferBusyPublicId(null);
    }
  };

  const openRefundAction = (req: AdminRefundRequestItem) => {
    if (activeRefundId === req.id) {
      setActiveRefundId(null);
      setRefundActionError('');
      return;
    }
    const ymd = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    setActiveRefundId(req.id);
    setRefundMethodChoice(req.canStripeRefund ? 'stripe_refund' : 'sepa_manual');
    setRefundManualRef(req.canStripeRefund ? '' : `SEPA-REFUND-${ymd}-${req.id.slice(0, 6).toUpperCase()}`);
    setRefundAdminNote('');
    setRefundActionError('');
  };

  const handleProcessRefund = async (req: AdminRefundRequestItem, action: 'approve' | 'reject') => {
    setRefundBusyId(req.id);
    setRefundActionError('');
    setNotice('');
    try {
      const res = await fetch('/api/brand/admin/process-refund', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          refundRequestId: req.id,
          action,
          refundMethod: refundMethodChoice,
          manualReference: refundManualRef.trim(),
          adminNote: refundAdminNote.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Erstattungsanfrage konnte nicht bearbeitet werden.');
      }
      setActiveRefundId(null);
      setNotice(
        action === 'approve'
          ? `Erstattung abgeschlossen (${fmtEur(req.grossRefundCents)} brutto) — Stornorechnung ${json.refundRequest?.stornoInvoiceNumber || ''} erstellt und Marke benachrichtigt.`
          : `Erstattungsanfrage abgelehnt — ${fmtEur(req.amountCents)} netto wurden zurück ins Marken-Wallet gebucht.`,
      );
      await loadOverview();
    } catch (err) {
      setRefundActionError(err instanceof Error ? err.message : 'Bearbeitung fehlgeschlagen.');
    } finally {
      setRefundBusyId(null);
    }
  };

  const openCreatorPayoutForm = (creator: AdminCreatorBalanceItem) => {
    if (activeCreatorPayoutId === creator.creatorId) {
      setActiveCreatorPayoutId(null);
      setCreatorPayoutError('');
      return;
    }
    const ymd = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const shortId = (creator.publicId || creator.creatorId.slice(0, 6)).replace(/[^a-zA-Z0-9]/g, '').slice(-6);
    setActiveCreatorPayoutId(creator.creatorId);
    setCreatorPayoutEur((creator.availableCents / 100).toFixed(2).replace('.', ','));
    setCreatorPayoutRef(`SEPA-CREATOR-${ymd}-${shortId.toUpperCase()}`);
    setCreatorPayoutError('');
  };

  const handleManualCreatorPayout = async (e: FormEvent, creator: AdminCreatorBalanceItem) => {
    e.preventDefault();
    setCreatorPayoutBusy(true);
    setCreatorPayoutError('');
    setNotice('');
    try {
      const amountEur = Number(creatorPayoutEur.replace(',', '.'));
      if (!Number.isFinite(amountEur) || amountEur < 1) {
        throw new Error('Bitte gib einen Betrag von mindestens 1,00 € an.');
      }
      const res = await fetch('/api/brand/admin/creator-payout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          creatorId: creator.creatorId,
          amountEur,
          bankReference: creatorPayoutRef.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Manuelle Creator-Auszahlung fehlgeschlagen.');
      }
      setActiveCreatorPayoutId(null);
      setNotice(
        `SEPA-Auszahlung für ${creator.displayName || creator.publicId} verbucht (${fmtEur(json.creditNote?.grossCents || 0)} brutto) — Gutschrift ${json.creditNote?.number || ''} erzeugt${json.emailSent ? ' und per E-Mail versendet' : ''}.`,
      );
      await loadOverview();
    } catch (err) {
      setCreatorPayoutError(err instanceof Error ? err.message : 'Auszahlung fehlgeschlagen.');
    } finally {
      setCreatorPayoutBusy(false);
    }
  };

  const openCreditForm = (brand: AdminBrandOverviewItem) => {
    if (creditTargetBrand?.id === brand.id) {
      setCreditTargetBrand(null);
      setCreditPreview(null);
      setCreditError('');
      return;
    }
    const slug = (brand.companyName || brand.email.split('@')[0] || 'kunde')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 24);
    const ym = new Date().toISOString().slice(0, 7).replace('-', '_');
    setCreditTargetBrand(brand);
    setCreditMode('creator_pool');
    setCreditAmountEur('1500');
    setCreditRef(`invoice_${slug}_${ym}_01`);
    setBillingCompany(brand.billingCompany || brand.companyName || brand.contactName || '');
    setBillingStreet(brand.billingStreet || '');
    setBillingZip(brand.billingPostalCode || '');
    setBillingCity(brand.billingCity || '');
    setBillingCountry(brand.billingCountry || 'DE');
    setBillingVatId(brand.billingVatId || '');
    setCreditPreview(null);
    setCreditError('');
  };

  const runCreditRequest = async (dryRun: boolean) => {
    if (!creditTargetBrand) return;
    setCreditBusy(true);
    setCreditError('');
    setNotice('');
    try {
      const res = await fetch('/api/brand/admin/credit-wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brandId: creditTargetBrand.id,
          mode: creditMode,
          amountEur: Number(creditAmountEur.replace(',', '.')),
          reference: creditRef.trim(),
          dryRun,
          billing: {
            company: billingCompany.trim(),
            street: billingStreet.trim(),
            postalCode: billingZip.trim(),
            city: billingCity.trim(),
            country: billingCountry,
            vatId: billingVatId.trim(),
          },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Gutschrift konnte nicht berechnet werden.');
      }
      if (dryRun) {
        setCreditPreview(json.preview);
      } else {
        setCreditPreview(null);
        setCreditTargetBrand(null);
        setNotice(
          json.settledNow
            ? `Guthaben eingebucht: ${fmtEur(json.creditedCents)} netto für ${creditTargetBrand.companyName || creditTargetBrand.email} (Referenz ${creditRef.trim()}).`
            : `Referenz ${creditRef.trim()} war bereits verbucht (Idempotenz-Schutz — keine Doppelbuchung).`,
        );
        await loadOverview();
      }
    } catch (err) {
      setCreditError(err instanceof Error ? err.message : 'Fehler bei der Guthaben-Buchung.');
    } finally {
      setCreditBusy(false);
    }
  };

  const handlePreviewSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runCreditRequest(true);
  };

  const handleCancelTopup = async (topupId: string, invoiceNumber: string) => {
    setCancellingTopupId(topupId);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/brand/admin/cancel-topup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topupId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Offene Aufladung konnte nicht abgebrochen werden.');
      }
      setNotice(`Offene Aufladung ${invoiceNumber || topupId.slice(0, 8)} wurde abgebrochen.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Offene Aufladung konnte nicht abgebrochen werden.');
    } finally {
      setCancellingTopupId(null);
    }
  };

  const normalizedQuery = query.trim().toLowerCase();

  const filteredCampaigns = useMemo(() => {
    if (!data) return [];
    return data.campaigns.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!normalizedQuery) return true;
      const haystack = [
        c.title,
        c.publicId,
        c.brandDisplayName,
        c.brandCompanyName,
        c.brandEmail,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [data, normalizedQuery, statusFilter]);

  const filteredBrands = useMemo(() => {
    if (!data) return [];
    if (!normalizedQuery) return data.brands;
    return data.brands.filter((b) => {
      const haystack = [b.companyName, b.contactName, b.email, b.billingCompany, b.website]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [data, normalizedQuery]);

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="h-24 animate-pulse rounded-card bg-[#EAEFF5] motion-reduce:animate-none" />
          ))}
        </div>
        <div className="h-64 animate-pulse rounded-card bg-[#EAEFF5] motion-reduce:animate-none" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Admin Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-card border border-[#06458F]/20 bg-[#EBF2FA]/70 p-5 sm:p-6">
        <div className="max-w-2xl">
          <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.12em] text-[#06458F]">
            <ShieldCheck size={14} aria-hidden="true" /> Team-Admin · Alle Marken &amp; Kampagnen
          </p>
          <h2 className="mt-1 text-xl font-bold text-[#202124]">
            Plattform-Übersicht für Produkt &amp; Agentur-Kunden
          </h2>
          <p className="mt-1 text-sm leading-6 text-[#5C6470]">
            Hier siehst du alle Marken-Konten, laufende Kampagnen, Wallets und offenen Zahlungen. Jede Kampagne lässt
            sich direkt öffnen — Budget-Aktionen laufen dabei immer sauber über das jeweilige Kunden-Konto.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadOverview()}
          disabled={loading}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-button border border-[#DCE2EA] bg-white px-4 text-sm font-semibold text-[#202124] hover:border-[#06458F] hover:text-[#06458F] disabled:opacity-60"
        >
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
          Aktualisieren
        </button>
      </div>

      {notice && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-input border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
        >
          <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-700" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-input border border-[#F2072A]/30 bg-[#FDECEF] px-4 py-3 text-sm font-medium text-[#9E0B22]"
        >
          <XCircle size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Cards */}
      {data && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-card border border-emerald-200 bg-emerald-50/60 p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-900">
              Netzwerk-Fee (netto)
            </p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-800">
              {fmtEur(data.summary.totalEarnedNetworkFeeCents || 0)}
            </p>
            <p className="mt-1 text-xs tabular-nums text-emerald-900/80">
              verdient (Views, Affiliate &amp; Retainer · Fixpreis 0 €)
              {(data.summary.totalActiveFeeHeadroomCents || 0) > 0
                ? ` · +${fmtEur(data.summary.totalActiveFeeHeadroomCents)} offen`
                : ''}
            </p>
          </div>
          <div className="rounded-card border border-[#DCE2EA] bg-white p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#5C6470]">Marken-Konten</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-[#202124]">
              {data.summary.brandCount.toLocaleString('de-DE')}
            </p>
            <p className="mt-1 text-xs text-[#5C6470]">
              {data.summary.totalViews.toLocaleString('de-DE')} getrackte Views gesamt
            </p>
          </div>
          <div className="rounded-card border border-[#DCE2EA] bg-white p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#5C6470]">Kampagnen gesamt</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-[#202124]">
              {data.summary.campaignCount.toLocaleString('de-DE')}
            </p>
            <p className="mt-1 text-xs text-[#5C6470]">
              {data.summary.activeCampaignCount} aktiv · {data.summary.draftCampaignCount} Entwürfe
            </p>
          </div>
          <div className="rounded-card border border-[#DCE2EA] bg-white p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#5C6470]">Wallets (Verfügbar)</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-[#06458F]">
              {fmtEur(data.summary.totalAvailableWalletCents)}
            </p>
            <p className="mt-1 text-xs tabular-nums text-[#5C6470]">
              {fmtEur(data.summary.totalReservedWalletCents)} in Kampagnen reserviert
            </p>
          </div>
          <div className="rounded-card border border-[#DCE2EA] bg-white p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#5C6470]">Zahlungen &amp; Erstattungen</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-[#202124]">
              {data.summary.pendingTopupCount.toLocaleString('de-DE')}{' '}
              <span className="text-sm font-medium text-[#5C6470]">Aufladungen</span>
            </p>
            <p className="mt-1 text-xs tabular-nums text-[#5C6470]">
              {fmtEur(data.summary.pendingTopupTotalCents)} pending ·{' '}
              {data.summary.openRefundCount > 0 ? (
                <a href="#admin-refunds-heading" className="font-semibold text-[#C90522] underline">
                  {data.summary.openRefundCount} Erstattung{data.summary.openRefundCount === 1 ? '' : 'en'} offen
                </a>
              ) : (
                '0 Erstattungen offen'
              )}
              {data.summary.creatorAvailableTotalCents > 0 ? (
                <>
                  {' '}
                  ·{' '}
                  <a href="#admin-creator-payouts-heading" className="font-semibold text-[#06458F] underline">
                    {fmtEur(data.summary.creatorAvailableTotalCents)} Creator-Guthaben
                  </a>
                </>
              ) : null}
            </p>
          </div>
        </div>
      )}

      {/* Search + Status Filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-md">
          <Search
            size={16}
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5C6470]"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Suche nach Marke, E-Mail, Kampagne oder CMP-ID …"
            className="min-h-[44px] w-full rounded-input border border-[#DCE2EA] bg-white pl-10 pr-4 text-sm text-[#202124] outline-none focus:border-[#06458F] focus:ring-2 focus:ring-[#06458F]/15"
          />
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kampagnen-Status filtern">
          {(
            [
              ['all', 'Alle'],
              ['active', 'Aktiv'],
              ['draft', 'Entwurf'],
              ['paused', 'Pausiert'],
              ['completed', 'Abgeschlossen'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setStatusFilter(id)}
              className={`min-h-[38px] rounded-full px-3.5 text-xs font-semibold transition-colors ${
                statusFilter === id
                  ? 'bg-[#06458F] text-white'
                  : 'border border-[#DCE2EA] bg-white text-[#5C6470] hover:border-[#06458F] hover:text-[#06458F]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Section 1: Alle Kampagnen */}
      <section aria-labelledby="admin-all-campaigns-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 id="admin-all-campaigns-heading" className="text-lg font-bold text-[#202124]">
            Kampagnen aller Marken ({filteredCampaigns.length})
          </h3>
        </div>

        {filteredCampaigns.length === 0 ? (
          <div className="rounded-card border border-[#DCE2EA] bg-[#F5F7FA] p-6 text-sm text-[#5C6470]">
            Keine Kampagnen für den aktuellen Filter gefunden.
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {filteredCampaigns.map((camp) => (
              <AdminCampaignCard
                key={camp.id}
                camp={camp}
                brands={data?.brands || []}
                transferBusy={transferBusyPublicId === camp.publicId}
                onTransfer={handleTransferCampaign}
              />
            ))}
          </div>
        )}
      </section>

      {/* Section 2: Alle Brand-Konten & Wallets */}
      <section aria-labelledby="admin-all-brands-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="admin-all-brands-heading" className="text-lg font-bold text-[#202124]">
            Marken-Konten &amp; Wallets ({filteredBrands.length})
          </h3>
          <button
            type="button"
            onClick={() => {
              setCreateBrandOpen((v) => !v);
              setCreateBrandError('');
            }}
            className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-button px-4 text-xs font-semibold transition-colors ${
              createBrandOpen
                ? 'border border-[#06458F] bg-[#EBF2FA] text-[#06458F]'
                : 'bg-[#06458F] text-white hover:bg-[#053673]'
            }`}
          >
            <UserPlus size={14} aria-hidden="true" />
            {createBrandOpen ? 'Formular schließen' : 'Neues Kundenkonto anlegen'}
          </button>
        </div>

        {createBrandOpen && (
          <form
            onSubmit={handleCreateBrand}
            className="space-y-4 rounded-card border border-[#06458F]/30 bg-[#F5F7FA] p-5"
          >
            <div>
              <h4 className="text-sm font-bold text-[#202124]">
                Neues Kundenkonto im Concierge-Modus anlegen
              </h4>
              <p className="mt-0.5 text-xs text-[#5C6470]">
                Legt das Konto direkt verifiziert inkl. Wallet &amp; Rechnungsadresse an. Du kannst danach sofort
                Guthaben einbuchen, die B2B-Rechnung herunterladen und Kampagnen im Namen des Kunden erstellen. Der
                Kunde loggt sich später einfach per 6-stelligem Code mit seiner E-Mail ein.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="text-xs font-semibold text-[#202124]">
                <span className="mb-1 block">Geschäftliche E-Mail *</span>
                <input
                  type="email"
                  required
                  value={newBrandEmail}
                  onChange={(e) => setNewBrandEmail(e.target.value)}
                  placeholder="gruender@deepsakedeck.de"
                  className={fieldClass}
                />
              </label>
              <label className="text-xs font-semibold text-[#202124]">
                <span className="mb-1 block">Firma / Brand-Name *</span>
                <input
                  type="text"
                  required
                  value={newBrandCompany}
                  onChange={(e) => setNewBrandCompany(e.target.value)}
                  placeholder="Deep Sake Deck GmbH"
                  className={fieldClass}
                />
              </label>
              <label className="text-xs font-semibold text-[#202124]">
                <span className="mb-1 block">Ansprechpartner</span>
                <input
                  type="text"
                  value={newBrandContact}
                  onChange={(e) => setNewBrandContact(e.target.value)}
                  placeholder="Max Mustermann"
                  className={fieldClass}
                />
              </label>
              <label className="text-xs font-semibold text-[#202124]">
                <span className="mb-1 block">Website / Shop-URL</span>
                <input
                  type="text"
                  value={newBrandWebsite}
                  onChange={(e) => setNewBrandWebsite(e.target.value)}
                  placeholder="https://deepsakedeck.de"
                  className={fieldClass}
                />
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <label className="text-xs font-semibold text-[#202124] lg:col-span-2">
                <span className="mb-1 block">Straße &amp; Hausnr. (optional für Rechnung)</span>
                <input
                  type="text"
                  value={newBrandStreet}
                  onChange={(e) => setNewBrandStreet(e.target.value)}
                  placeholder="Musterstraße 12"
                  className={fieldClass}
                />
              </label>
              <label className="text-xs font-semibold text-[#202124]">
                <span className="mb-1 block">PLZ</span>
                <input
                  type="text"
                  value={newBrandZip}
                  onChange={(e) => setNewBrandZip(e.target.value)}
                  placeholder="10115"
                  className={fieldClass}
                />
              </label>
              <label className="text-xs font-semibold text-[#202124]">
                <span className="mb-1 block">Ort</span>
                <input
                  type="text"
                  value={newBrandCity}
                  onChange={(e) => setNewBrandCity(e.target.value)}
                  placeholder="Berlin"
                  className={fieldClass}
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs font-semibold text-[#202124]">
                  <span className="mb-1 block">Land</span>
                  <select
                    value={newBrandCountry}
                    onChange={(e) => setNewBrandCountry(e.target.value)}
                    className={fieldClass}
                  >
                    <option value="DE">DE</option>
                    <option value="AT">AT</option>
                    <option value="CH">CH</option>
                    <option value="EU">EU</option>
                  </select>
                </label>
                <label className="text-xs font-semibold text-[#202124]">
                  <span className="mb-1 block">USt-IdNr.</span>
                  <input
                    type="text"
                    value={newBrandVatId}
                    onChange={(e) => setNewBrandVatId(e.target.value)}
                    placeholder="DE..."
                    className={fieldClass}
                  />
                </label>
              </div>
            </div>

            {createBrandError && (
              <p role="alert" className="text-xs font-semibold text-[#D10523]">
                {createBrandError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateBrandOpen(false)}
                className="min-h-[40px] rounded-button border border-[#DCE2EA] bg-white px-4 text-xs font-semibold text-[#202124] hover:border-[#06458F]"
              >
                Abbrechen
              </button>
              <button
                type="submit"
                disabled={createBrandBusy}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-button bg-[#06458F] px-5 text-xs font-semibold text-white hover:bg-[#053673] disabled:opacity-50"
              >
                <UserPlus size={14} aria-hidden="true" />
                {createBrandBusy ? 'Lege an …' : 'Kundenkonto anlegen'}
              </button>
            </div>
          </form>
        )}

        {filteredBrands.length === 0 ? (
          <div className="rounded-card border border-[#DCE2EA] bg-[#F5F7FA] p-6 text-sm text-[#5C6470]">
            Keine Marken-Konten für diese Suche gefunden.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredBrands.map((brand) => {
              const isCreditOpen = creditTargetBrand?.id === brand.id;
              return (
                <article
                  key={brand.id}
                  className="rounded-card border border-[#DCE2EA] bg-white p-5 transition-colors hover:border-[#06458F]/40"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex min-w-0 items-start gap-3">
                      <BrandLogoMark
                        brandName={brand.companyName || brand.contactName || brand.email}
                        logoUrl={brand.logoUrl}
                        website={brand.website}
                        email={brand.email}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-base font-bold text-[#202124]">
                            {brand.companyName || brand.contactName || 'Ohne Firmennamen'}
                          </h4>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              brand.emailVerifiedAt
                                ? 'bg-emerald-50 text-emerald-800'
                                : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {brand.emailVerifiedAt ? 'Verifiziert' : 'E-Mail offen'}
                          </span>
                          <span className="rounded-full bg-[#F5F7FA] px-2.5 py-0.5 text-xs font-medium text-[#5C6470]">
                            {brand.campaignCount} {brand.campaignCount === 1 ? 'Kampagne' : 'Kampagnen'}
                            {brand.activeCampaignCount > 0 ? ` (${brand.activeCampaignCount} aktiv)` : ''}
                          </span>
                        </div>
                        <p className="mt-1 text-sm text-[#5C6470]">
                          {brand.email}
                          {brand.contactName && brand.companyName ? ` · ${brand.contactName}` : ''}
                          {brand.createdAt ? ` · seit ${formatShortDate(brand.createdAt)}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <div className="rounded-input border border-[#DCE2EA] bg-[#F5F7FA] px-3.5 py-2 text-right">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5C6470]">
                          Wallet verfügbar / reserviert
                        </p>
                        <p className="text-sm font-bold tabular-nums text-[#202124]">
                          <span className="text-[#06458F]">{fmtEur(brand.availableCents)}</span>
                          <span className="mx-1.5 text-[#5C6470]">/</span>
                          <span>{fmtEur(brand.reservedCents)}</span>
                        </p>
                      </div>
                      {onStartCampaignForBrand && (
                        <button
                          type="button"
                          onClick={() =>
                            onStartCampaignForBrand({
                              id: brand.id,
                              email: brand.email,
                              companyName: brand.companyName,
                              contactName: brand.contactName,
                              website: brand.website,
                              availableCents: brand.availableCents,
                            })
                          }
                          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-button border border-[#06458F] bg-white px-3.5 text-xs font-semibold text-[#06458F] transition-colors hover:bg-[#EBF2FA]"
                        >
                          <Plus size={14} aria-hidden="true" />
                          Kampagne anlegen
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openCreditForm(brand)}
                        className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-button px-3.5 text-xs font-semibold transition-colors ${
                          isCreditOpen
                            ? 'border border-[#06458F] bg-[#EBF2FA] text-[#06458F]'
                            : 'bg-[#06458F] text-white hover:bg-[#053673]'
                        }`}
                      >
                        <Wallet size={14} aria-hidden="true" />
                        {isCreditOpen ? 'Schließen' : 'Guthaben einbuchen'}
                      </button>
                    </div>
                  </div>

                  {/* Offene Aufladungen mit Abbrechen-Button */}
                  {brand.pendingTopups.length > 0 && (
                    <div className="mt-4 space-y-2 rounded-input border border-amber-200 bg-amber-50/80 p-3.5">
                      <p className="text-xs font-bold uppercase tracking-wide text-amber-900">
                        Offene Aufladungen ({brand.pendingTopups.length})
                      </p>
                      {brand.pendingTopups.map((t) => (
                        <div
                          key={t.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950"
                        >
                          <span className="tabular-nums">
                            <strong>{t.invoiceNumber || t.id.slice(0, 8)}</strong> ·{' '}
                            {fmtEur(t.amountCents)} netto ({fmtEur(t.totalChargedCents)} gesamt) ·{' '}
                            {t.method} · {formatShortDate(t.createdAt)}
                          </span>
                          <button
                            type="button"
                            disabled={cancellingTopupId === t.id}
                            onClick={() => void handleCancelTopup(t.id, t.invoiceNumber)}
                            className="inline-flex min-h-[32px] items-center rounded-input border border-amber-400 bg-white px-3 text-xs font-semibold text-amber-950 hover:border-[#D10523] hover:text-[#D10523] disabled:opacity-50"
                          >
                            {cancellingTopupId === t.id ? 'Breche ab …' : 'Abbrechen'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Letzte bezahlte Aufladungen inkl. PDF-Download */}
                  {brand.recentSucceededTopups.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#EAEFF5] pt-3 text-xs text-[#5C6470]">
                      <span className="font-semibold text-[#202124]">Bezahlte Aufladungen:</span>
                      {brand.recentSucceededTopups.map((t) => (
                        <a
                          key={t.id}
                          href={`/api/brand/invoices/${encodeURIComponent(t.id)}/pdf`}
                          className="inline-flex items-center gap-1 rounded-full border border-[#DCE2EA] bg-[#F5F7FA] px-2.5 py-1 font-medium tabular-nums text-[#06458F] hover:border-[#06458F] hover:bg-[#EBF2FA]"
                        >
                          <Download size={12} aria-hidden="true" />
                          {t.invoiceNumber || t.id.slice(0, 8)} · {fmtEur(t.amountCents)}
                        </a>
                      ))}
                    </div>
                  )}

                  {/* Agentur-Guthaben einbuchen (2-Schritt: Dry-Run -> Verbindlich) */}
                  {isCreditOpen && (
                    <form
                      onSubmit={handlePreviewSubmit}
                      className="mt-4 space-y-4 rounded-card border border-[#06458F]/25 bg-[#F5F7FA] p-4 sm:p-5"
                    >
                      <div>
                        <h5 className="text-sm font-bold text-[#202124]">
                          Agentur-Guthaben per Rechnung einbuchen ({brand.email})
                        </h5>
                        <p className="mt-0.5 text-xs text-[#5C6470]">
                          Bucht Netto-Guthaben idempotent als <code className="font-mono">bank_transfer</code> in
                          dieses Marken-Wallet — identisch zu <code className="font-mono">scripts/agentur-wallet.sh</code>.
                        </p>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-3">
                        <label className="text-xs font-semibold text-[#202124]">
                          <span className="mb-1 block">Berechnungsmodus</span>
                          <select
                            value={creditMode}
                            onChange={(e) => {
                              setCreditMode(e.target.value as 'creator_pool' | 'net_budget');
                              setCreditPreview(null);
                            }}
                            className={fieldClass}
                          >
                            <option value="creator_pool">Creator-Pool (inkl. 15 % Gebühr rechnen)</option>
                            <option value="net_budget">Direktes Netto-Budget (Wallet-Gutschrift)</option>
                          </select>
                        </label>
                        <label className="text-xs font-semibold text-[#202124]">
                          <span className="mb-1 block">
                            {creditMode === 'creator_pool'
                              ? 'Gewünschter Creator-Pool (€)'
                              : 'Netto-Gutschrift im Wallet (€)'}
                          </span>
                          <input
                            type="number"
                            min={creditMode === 'creator_pool' ? 85 : 100}
                            max={creditMode === 'creator_pool' ? 42500 : 50000}
                            step={1}
                            required
                            value={creditAmountEur}
                            onChange={(e) => {
                              setCreditAmountEur(e.target.value);
                              setCreditPreview(null);
                            }}
                            className={fieldClass}
                          />
                        </label>
                        <label className="text-xs font-semibold text-[#202124]">
                          <span className="mb-1 block">Eindeutige Rechnungs-Referenz *</span>
                          <input
                            type="text"
                            required
                            value={creditRef}
                            onChange={(e) => {
                              setCreditRef(e.target.value);
                              setCreditPreview(null);
                            }}
                            placeholder="invoice_nebelkind_2026_01"
                            className={fieldClass}
                          />
                        </label>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-3">
                        <label className="text-xs font-semibold text-[#202124]">
                          <span className="mb-1 block">Firma (Rechnungsempfänger) *</span>
                          <input
                            type="text"
                            required
                            value={billingCompany}
                            onChange={(e) => {
                              setBillingCompany(e.target.value);
                              setCreditPreview(null);
                            }}
                            className={fieldClass}
                          />
                        </label>
                        <label className="text-xs font-semibold text-[#202124]">
                          <span className="mb-1 block">Straße &amp; Hausnummer</span>
                          <input
                            type="text"
                            value={billingStreet}
                            onChange={(e) => {
                              setBillingStreet(e.target.value);
                              setCreditPreview(null);
                            }}
                            className={fieldClass}
                          />
                        </label>
                        <div className="grid grid-cols-[90px_1fr] gap-2">
                          <label className="text-xs font-semibold text-[#202124]">
                            <span className="mb-1 block">PLZ</span>
                            <input
                              type="text"
                              value={billingZip}
                              onChange={(e) => {
                                setBillingZip(e.target.value);
                                setCreditPreview(null);
                              }}
                              className={fieldClass}
                            />
                          </label>
                          <label className="text-xs font-semibold text-[#202124]">
                            <span className="mb-1 block">Ort</span>
                            <input
                              type="text"
                              value={billingCity}
                              onChange={(e) => {
                                setBillingCity(e.target.value);
                                setCreditPreview(null);
                              }}
                              className={fieldClass}
                            />
                          </label>
                        </div>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-3">
                        <label className="text-xs font-semibold text-[#202124]">
                          <span className="mb-1 block">Land (USt.-Regel)</span>
                          <select
                            value={billingCountry}
                            onChange={(e) => {
                              setBillingCountry(e.target.value);
                              setCreditPreview(null);
                            }}
                            className={fieldClass}
                          >
                            <option value="DE">Deutschland (19 % USt.)</option>
                            <option value="AT">Österreich (Reverse Charge)</option>
                            <option value="CH">Schweiz (Drittland 0 %)</option>
                            <option value="EU">EU-Ausland (Reverse Charge)</option>
                            <option value="NON_EU">Nicht-EU (Export 0 %)</option>
                          </select>
                        </label>
                        <label className="text-xs font-semibold text-[#202124]">
                          <span className="mb-1 block">USt-IdNr. (optional)</span>
                          <input
                            type="text"
                            value={billingVatId}
                            onChange={(e) => {
                              setBillingVatId(e.target.value);
                              setCreditPreview(null);
                            }}
                            placeholder="DE123456789"
                            className={fieldClass}
                          />
                        </label>
                      </div>

                      {creditError && (
                        <p role="alert" className="text-xs font-semibold text-[#D10523]">
                          {creditError}
                        </p>
                      )}

                      {creditPreview && (
                        <div className="rounded-input border border-[#06458F]/30 bg-white p-4 text-xs">
                          <p className="font-bold text-[#06458F]">
                            Vorschau (Dry-Run — noch nichts gebucht)
                          </p>
                          {creditPreview.alreadySettled && (
                            <p className="mt-1.5 rounded bg-amber-50 px-2.5 py-1.5 font-semibold text-amber-900">
                              Achtung: Referenz <code className="font-mono">{creditPreview.providerRef}</code> wurde
                              bereits verbucht ({creditPreview.existingInvoiceNumber || 'Bezahlt'}).
                            </p>
                          )}
                          <dl className="mt-2.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                            <div>
                              <dt className="text-[#5C6470]">Netto-Gutschrift im Wallet</dt>
                              <dd className="font-bold tabular-nums text-[#202124]">
                                {fmtEur(creditPreview.creditNetCents)}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-[#5C6470]">Brutto inkl. USt.</dt>
                              <dd className="font-bold tabular-nums text-[#202124]">
                                {fmtEur(creditPreview.grossInvoiceCents)} ({fmtEur(creditPreview.vatCents)} USt.)
                              </dd>
                            </div>
                            <div>
                              <dt className="text-[#5C6470]">Kampagne (Pool + 15 % Gebühr)</dt>
                              <dd className="font-bold tabular-nums text-[#202124]">
                                {fmtEur(creditPreview.creatorPoolCapCents)} + {fmtEur(creditPreview.platformFeeCapCents)}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-[#5C6470]">Wallet vorher → nachher</dt>
                              <dd className="font-bold tabular-nums text-[#06458F]">
                                {fmtEur(creditPreview.walletAvailableBeforeCents)} →{' '}
                                {fmtEur(creditPreview.walletAvailableAfterCents)}
                              </dd>
                            </div>
                          </dl>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="submit"
                          disabled={creditBusy}
                          className="inline-flex min-h-[42px] items-center rounded-button border border-[#06458F] bg-white px-4 text-xs font-semibold text-[#06458F] hover:bg-[#EBF2FA] disabled:opacity-50"
                        >
                          {creditBusy ? 'Berechne …' : '1. Vorschau berechnen (Dry-Run)'}
                        </button>
                        {creditPreview && !creditPreview.alreadySettled && (
                          <button
                            type="button"
                            disabled={creditBusy}
                            onClick={() => void runCreditRequest(false)}
                            className="inline-flex min-h-[42px] items-center rounded-button bg-[#06458F] px-4 text-xs font-semibold text-white hover:bg-[#053673] disabled:opacity-50"
                          >
                            {creditBusy
                              ? 'Buche ein …'
                              : `2. Verbindlich ${fmtEur(creditPreview.creditNetCents)} einbuchen`}
                          </button>
                        )}
                      </div>
                    </form>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 3: Rückerstattungsanfragen (Marken) */}
      <section aria-labelledby="admin-refunds-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="admin-refunds-heading" className="text-lg font-bold text-[#202124]">
            Rückerstattungsanfragen (Marken) ({data?.refundRequests.length ?? 0})
          </h3>
          {data && data.summary.openRefundCount > 0 && (
            <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
              {data.summary.openRefundCount} offen · {fmtEur(data.summary.openRefundGrossCents)} brutto
            </span>
          )}
        </div>

        {!data || data.refundRequests.length === 0 ? (
          <div className="rounded-card border border-[#DCE2EA] bg-[#F5F7FA] p-5 text-sm text-[#5C6470]">
            Keine Rückerstattungsanfragen vorhanden. Marken können ungenutztes Restguthaben direkt im Tab „Guthaben“ anfordern.
          </div>
        ) : (
          <div className="space-y-3">
            {data.refundRequests.map((req) => {
              const isOpen = activeRefundId === req.id;
              const isBusy = refundBusyId === req.id;
              const badge =
                req.status === 'requested'
                  ? { label: 'Offen', cls: 'bg-amber-50 text-amber-800' }
                  : req.status === 'refunded'
                    ? { label: 'Erstattet', cls: 'bg-emerald-50 text-emerald-800' }
                    : { label: 'Abgelehnt (zurück im Wallet)', cls: 'bg-[#F5F7FA] text-[#5C6470]' };

              return (
                <article
                  key={req.id}
                  className="rounded-card border border-[#DCE2EA] bg-white p-5 transition-colors hover:border-[#06458F]/40"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-base font-bold text-[#202124]">
                          {req.brandCompanyName || req.brandEmail}
                        </h4>
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.cls}`}>
                          {badge.label}
                        </span>
                        {req.stornoInvoiceNumber && (
                          <span className="rounded-full bg-[#EBF2FA] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#06458F]">
                            {req.stornoInvoiceNumber}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-[#5C6470]">
                        {req.brandEmail} · angefragt am {formatShortDate(req.createdAt)}
                        {req.sourceInvoiceNumber ? ` · Ursprungsrechnung ${req.sourceInvoiceNumber}` : ''}
                      </p>
                      <p className="text-sm font-semibold tabular-nums text-[#202124]">
                        {fmtEur(req.grossRefundCents)} brutto ({fmtEur(req.amountCents)} netto
                        {req.vatCents > 0 ? ` + ${fmtEur(req.vatCents)} USt.` : ''})
                      </p>
                      {(req.iban || req.accountHolder || req.reason) && (
                        <p className="text-xs text-[#5C6470]">
                          {req.accountHolder ? `Kontoinhaber: ${req.accountHolder}` : ''}
                          {req.iban ? `${req.accountHolder ? ' · ' : ''}IBAN: ${req.iban}` : ''}
                          {req.reason ? `${req.iban || req.accountHolder ? ' · ' : ''}Grund: ${req.reason}` : ''}
                        </p>
                      )}
                      {req.adminNote && (
                        <p className="text-xs text-[#5C6470]">Hinweis: {req.adminNote}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {req.status === 'refunded' && (
                        <a
                          href={`/api/brand/refunds/${encodeURIComponent(req.id)}/pdf`}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-button border border-[#06458F] bg-white px-3.5 text-xs font-semibold text-[#06458F] hover:bg-[#EBF2FA]"
                        >
                          <Download size={14} aria-hidden="true" />
                          Storno-PDF
                        </a>
                      )}
                      {req.status === 'requested' && (
                        <button
                          type="button"
                          onClick={() => openRefundAction(req)}
                          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-button px-3.5 text-xs font-semibold transition-colors ${
                            isOpen
                              ? 'border border-[#06458F] bg-[#EBF2FA] text-[#06458F]'
                              : 'bg-[#06458F] text-white hover:bg-[#053673]'
                          }`}
                        >
                          <RotateCcw size={14} aria-hidden="true" />
                          {isOpen ? 'Schließen' : 'Erstattung bearbeiten'}
                        </button>
                      )}
                    </div>
                  </div>

                  {isOpen && req.status === 'requested' && (
                    <div className="mt-4 space-y-3 rounded-card border border-[#06458F]/25 bg-[#F5F7FA] p-4">
                      <div className="grid gap-3 sm:grid-cols-3">
                        <label className="text-xs font-semibold text-[#202124]">
                          <span className="mb-1 block">Erstattungsweg</span>
                          <select
                            value={refundMethodChoice}
                            onChange={(e) =>
                              setRefundMethodChoice(e.target.value as 'stripe_refund' | 'sepa_manual')
                            }
                            className={fieldClass}
                          >
                            {req.canStripeRefund && (
                              <option value="stripe_refund">Stripe-Refund (ursprüngliches Zahlungsmittel)</option>
                            )}
                            <option value="sepa_manual">Manuelle SEPA-Überweisung (Bank)</option>
                          </select>
                        </label>
                        <label className="text-xs font-semibold text-[#202124]">
                          <span className="mb-1 block">
                            {refundMethodChoice === 'stripe_refund'
                              ? 'Stripe-Referenz (wird automatisch erzeugt)'
                              : 'SEPA-Überweisungsreferenz *'}
                          </span>
                          <input
                            type="text"
                            value={refundManualRef}
                            disabled={refundMethodChoice === 'stripe_refund'}
                            onChange={(e) => setRefundManualRef(e.target.value)}
                            placeholder="SEPA-REFUND-2026-001"
                            className={`${fieldClass} disabled:bg-[#EAEFF5] disabled:text-[#5C6470]`}
                          />
                        </label>
                        <label className="text-xs font-semibold text-[#202124]">
                          <span className="mb-1 block">Notiz an Marke (optional)</span>
                          <input
                            type="text"
                            value={refundAdminNote}
                            onChange={(e) => setRefundAdminNote(e.target.value)}
                            placeholder="z. B. Überwiesen am …"
                            className={fieldClass}
                          />
                        </label>
                      </div>

                      {refundActionError && (
                        <p role="alert" className="text-xs font-semibold text-[#D10523]">
                          {refundActionError}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleProcessRefund(req, 'approve')}
                          className="inline-flex min-h-[40px] items-center rounded-button bg-[#06458F] px-4 text-xs font-semibold text-white hover:bg-[#053673] disabled:opacity-50"
                        >
                          {isBusy ? 'Verarbeite …' : 'Erstatten & Storno-PDF erzeugen'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleProcessRefund(req, 'reject')}
                          className="inline-flex min-h-[40px] items-center rounded-button border border-[#F2072A]/40 bg-white px-4 text-xs font-semibold text-[#C90522] hover:bg-[#FDECEF] disabled:opacity-50"
                        >
                          Ablehnen (zurück ins Wallet)
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 4: Creator-Guthaben & manuelle SEPA-Auszahlung */}
      <section aria-labelledby="admin-creator-payouts-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 id="admin-creator-payouts-heading" className="text-lg font-bold text-[#202124]">
              Creator-Guthaben &amp; manuelle SEPA-Auszahlung ({data?.creatorBalances.length ?? 0})
            </h3>
            <p className="text-xs text-[#5C6470]">
              Fallback zu Stripe Connect: Manuelle SEPA-Auszahlung verbuchen und sofort rechtssichere Gutschrift (PDF + ZUGFeRD-XML) erzeugen. DAC7- &amp; § 14 Abs. 2 UStG-Steuerprofil bleibt Pflicht.
            </p>
          </div>
        </div>

        {!data || data.creatorBalances.length === 0 ? (
          <div className="rounded-card border border-[#DCE2EA] bg-[#F5F7FA] p-5 text-sm text-[#5C6470]">
            Aktuell sind noch keine offenen oder ausgezahlten Creator-Guthaben vorhanden.
          </div>
        ) : (
          <div className="space-y-3">
            {data.creatorBalances.map((creator) => {
              const isOpen = activeCreatorPayoutId === creator.creatorId;
              const canPay = creator.availableCents >= 100 && creator.taxValid;

              return (
                <article
                  key={creator.creatorId}
                  className="rounded-card border border-[#DCE2EA] bg-white p-5 transition-colors hover:border-[#06458F]/40"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-base font-bold text-[#202124]">
                          {creator.displayName || creator.legalName || creator.publicId}
                        </h4>
                        <span className="rounded-full bg-[#F5F7FA] px-2.5 py-0.5 font-mono text-xs font-medium text-[#5C6470]">
                          {creator.publicId}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            creator.taxValid
                              ? 'bg-emerald-50 text-emerald-800'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {creator.taxValid
                            ? `DAC7/Steuer bereit (${creator.taxCountry}${creator.smallBusiness ? ' · Kleinunt.' : ''})`
                            : 'Steuerdaten unvollständig'}
                        </span>
                        <span className="rounded-full bg-[#F5F7FA] px-2.5 py-0.5 text-xs font-medium text-[#5C6470]">
                          Stripe KYC: {creator.stripeOnboardingStatus}
                        </span>
                      </div>
                      <p className="text-sm text-[#5C6470]">
                        {creator.email || 'Keine E-Mail hinterlegt'}
                        {creator.latestCreditNoteNumber ? ` · Letzte Gutschrift: ${creator.latestCreditNoteNumber}` : ''}
                      </p>
                      {!creator.taxValid && creator.missingTaxFields.length > 0 && (
                        <p className="text-xs text-amber-800">
                          Fehlend in /konto: {creator.missingTaxFields.join(', ')}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <div className="rounded-input border border-[#DCE2EA] bg-[#F5F7FA] px-3.5 py-2 text-right">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5C6470]">
                          Verfügbar / Ausgezahlt
                        </p>
                        <p className="text-sm font-bold tabular-nums text-[#202124]">
                          <span className="text-[#06458F]">{fmtEur(creator.availableCents)}</span>
                          <span className="mx-1.5 text-[#5C6470]">/</span>
                          <span>{fmtEur(creator.paidOutCents)}</span>
                        </p>
                      </div>
                      {creator.availableCents >= 100 && (
                        <button
                          type="button"
                          disabled={!canPay}
                          title={
                            canPay
                              ? 'Manuelle SEPA-Auszahlung verbuchen'
                              : 'Creator muss zuerst Steuerdaten & Gutschriftverfahren unter /konto speichern.'
                          }
                          onClick={() => openCreatorPayoutForm(creator)}
                          className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-button px-3.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                            isOpen
                              ? 'border border-[#06458F] bg-[#EBF2FA] text-[#06458F]'
                              : 'bg-[#06458F] text-white hover:bg-[#053673]'
                          }`}
                        >
                          <Banknote size={14} aria-hidden="true" />
                          {isOpen ? 'Schließen' : 'SEPA auszahlen'}
                        </button>
                      )}
                    </div>
                  </div>

                  {isOpen && canPay && (
                    <form
                      onSubmit={(e) => void handleManualCreatorPayout(e, creator)}
                      className="mt-4 space-y-3 rounded-card border border-[#06458F]/25 bg-[#F5F7FA] p-4"
                    >
                      <p className="text-xs text-[#5C6470]">
                        Verbucht den gewählten Nettobetrag als per SEPA überwiesen (0 % Creator-Gebühr), addiert ggf. 19 % USt. gemäß Steuerprofil und erzeugt sofort die Gutschrift <code className="font-mono">GS-…</code> (PDF + ZUGFeRD-XML inkl. E-Mail-Versand).
                      </p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="text-xs font-semibold text-[#202124]">
                          <span className="mb-1 block">
                            Netto-Auszahlungsbetrag in € (max. {fmtEur(creator.availableCents)}) *
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            required
                            value={creatorPayoutEur}
                            onChange={(e) => setCreatorPayoutEur(e.target.value)}
                            className={fieldClass}
                          />
                        </label>
                        <label className="text-xs font-semibold text-[#202124]">
                          <span className="mb-1 block">SEPA-Überweisungsreferenz *</span>
                          <input
                            type="text"
                            required
                            value={creatorPayoutRef}
                            onChange={(e) => setCreatorPayoutRef(e.target.value)}
                            placeholder="SEPA-CREATOR-2026-001"
                            className={fieldClass}
                          />
                        </label>
                      </div>

                      {creatorPayoutError && (
                        <p role="alert" className="text-xs font-semibold text-[#D10523]">
                          {creatorPayoutError}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="submit"
                          disabled={creatorPayoutBusy}
                          className="inline-flex min-h-[40px] items-center rounded-button bg-[#06458F] px-4 text-xs font-semibold text-white hover:bg-[#053673] disabled:opacity-50"
                        >
                          {creatorPayoutBusy
                            ? 'Verbuche & erzeuge Gutschrift …'
                            : 'SEPA-Auszahlung verbuchen & Gutschrift erzeugen'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveCreatorPayoutId(null)}
                          className="inline-flex min-h-[40px] items-center rounded-button border border-[#DCE2EA] bg-white px-3.5 text-xs font-semibold text-[#5C6470] hover:text-[#202124]"
                        >
                          Abbrechen
                        </button>
                      </div>
                    </form>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

const PLATFORM_LABELS: Record<string, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
  tiktok_shop: 'TikTok Shop',
  files_only: 'Videodateien',
  meta_ads: 'Meta Ads',
};

function formatAdminRate(camp: AdminCampaignOverviewItem): string {
  if (camp.budgetPerVideoEur && camp.budgetPerVideoEur > 0 && camp.tkpEurCents && camp.tkpEurCents > 0) {
    return `${camp.budgetPerVideoEur.toLocaleString('de-DE')} € Basis + ${(camp.tkpEurCents / 100).toFixed(2).replace('.', ',')} € / 1k Views`;
  }
  if (camp.tkpEurCents && camp.tkpEurCents > 0) {
    return `${(camp.tkpEurCents / 100).toFixed(2).replace('.', ',')} € / 1.000 Views`;
  }
  if (camp.budgetPerVideoEur && camp.budgetPerVideoEur > 0) {
    return `${camp.budgetPerVideoEur.toLocaleString('de-DE')} € / Video`;
  }
  return MODEL_LABELS[camp.compensationModel] || camp.compensationModel;
}

function AdminCampaignCard({
  camp,
  brands,
  transferBusy,
  onTransfer,
}: {
  camp: AdminCampaignOverviewItem;
  brands: AdminBrandOverviewItem[];
  transferBusy: boolean;
  onTransfer: (campaignPublicId: string, targetBrandId: string) => Promise<void>;
}) {
  const statusInfo = STATUS_BADGES[camp.status] || STATUS_BADGES.draft;
  const openClips = Math.max(0, camp.counts.submissions - camp.counts.approvedSubmissions);
  const maxCreatorEur = camp.maxPayoutPerCreatorCents
    ? Math.round(camp.maxPayoutPerCreatorCents / 100)
    : null;
  const displayBrand = camp.brandDisplayName || camp.brandCompanyName || 'Unbekannte Marke';
  const otherBrands = brands.filter((b) => b.id !== camp.brandId);
  const canTransfer =
    !camp.reservation
    && (camp.status === 'draft' || camp.compensationModel === 'fixed')
    && otherBrands.length > 0;
  const [transferOpen, setTransferOpen] = useState(false);
  const [selectedBrandId, setSelectedBrandId] = useState('');

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-card border border-[#DCE2EA] bg-white shadow-[0_1px_3px_rgba(6,69,143,0.05)] transition-all hover:-translate-y-0.5 hover:border-[#06458F] hover:shadow-[0_10px_28px_rgba(6,69,143,0.10)]">
      {/* UGC VZ Brand CI Kopfstreifen */}
      <div className="flex h-1.5 w-full" aria-hidden="true">
        {camp.status === 'draft' ? (
          <span className="w-full bg-amber-400" />
        ) : camp.status === 'completed' ? (
          <span className="w-full bg-[#94A3B8]" />
        ) : (
          <>
            <span className="w-4/5 bg-[#06458F]" />
            <span className="w-1/5 bg-[#F2072A]" />
          </>
        )}
      </div>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <BrandLogoMark
              brandName={displayBrand}
              logoUrl={camp.brandLogoUrl}
              website={camp.brandWebsite}
              targetUrl={camp.affiliateTargetUrl}
              email={camp.brandEmail}
              size="md"
            />
            <div className="min-w-0">
              <p className="truncate text-xs font-bold uppercase tracking-[0.08em] text-[#06458F]">
                {displayBrand}
              </p>
              <p className="truncate text-[11px] text-[#5C6470]" title={camp.brandEmail}>
                {camp.brandEmail}
              </p>
            </div>
          </div>
          <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusInfo.cls}`}>
            {statusInfo.label}
          </span>
        </div>

        <div className="mt-3">
          <h4 className="line-clamp-2 text-base font-bold leading-snug text-[#202124] group-hover:text-[#06458F]">
            <Link href={`/brand/kampagnen/${camp.publicId}`} className="hover:underline">
              {camp.title}
            </Link>
          </h4>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-[#5C6470]">
            <span className="font-mono font-semibold">{camp.publicId}</span>
            <span>·</span>
            <span>{camp.visibility === 'open' ? 'Offen' : 'Nur Einladung'}</span>
            {camp.platforms.length > 0 && (
              <>
                <span>·</span>
                <span>{camp.platforms.slice(0, 2).map((p) => PLATFORM_LABELS[p] || p).join(', ')}</span>
              </>
            )}
          </p>
        </div>

        {/* UGC VZ Highlight-Box: Verguetung & Budget */}
        <div className="mt-3.5 grid grid-cols-2 gap-2 rounded-input border border-[#DCE2EA] bg-[#F5F7FA] p-3">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-[#5C6470]">Vergütung</p>
            <p className="mt-0.5 truncate text-xs font-bold tabular-nums text-[#06458F]" title={formatAdminRate(camp)}>
              {formatAdminRate(camp)}
            </p>
            {maxCreatorEur ? (
              <p className="mt-0.5 text-[11px] font-bold tabular-nums text-[#C90522]">
                Max. {maxCreatorEur.toLocaleString('de-DE')} € / Creator
              </p>
            ) : null}
          </div>
          <div className="min-w-0 border-l border-[#DCE2EA] pl-2.5">
            <p className="text-[11px] font-medium text-[#5C6470]">Budget / Status</p>
            <p className="mt-0.5 text-xs font-bold tabular-nums text-[#202124]">
              {camp.totalBudgetEur ? `${camp.totalBudgetEur.toLocaleString('de-DE')} € netto` : '–'}
            </p>
            {camp.reservation ? (
              <>
                <p className="mt-0.5 truncate text-[11px] tabular-nums text-[#5C6470]">
                  {fmtEur(camp.reservation.reservedCents)} reserviert
                </p>
                {camp.reservation.releasedFeeCents > 0 && (
                  <p className="mt-0.5 truncate text-[11px] font-semibold tabular-nums text-emerald-700">
                    Fee verdient: {fmtEur(camp.reservation.releasedFeeCents)}
                  </p>
                )}
              </>
            ) : (
              <p
                className={`mt-0.5 truncate text-[11px] font-semibold ${
                  camp.status === 'active' ? 'text-amber-700' : 'text-[#5C6470]'
                }`}
              >
                {camp.status === 'draft' ? 'Noch nicht reserviert' : 'Ohne Wallet-Reservierung'}
              </p>
            )}
          </div>
        </div>

        {/* 4-KPI-Leiste */}
        <dl className="mt-3.5 grid grid-cols-4 gap-1.5 rounded-input border border-[#EAEFF5] bg-white px-2.5 py-2 text-center">
          <div>
            <dt className="text-[10px] text-[#5C6470]">Bewerb.</dt>
            <dd className="text-xs font-bold tabular-nums text-[#202124]">
              {camp.counts.applied.toLocaleString('de-DE')}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] text-[#5C6470]">Ausgew.</dt>
            <dd className="text-xs font-bold tabular-nums text-[#202124]">
              {camp.counts.selected.toLocaleString('de-DE')}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] text-[#5C6470]">Clips</dt>
            <dd className="text-xs font-bold tabular-nums text-[#202124]">
              {camp.counts.submissions.toLocaleString('de-DE')}
              {openClips > 0 ? <span className="ml-0.5 text-[#D10523]">*</span> : null}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] text-[#5C6470]">Views</dt>
            <dd className="text-xs font-bold tabular-nums text-[#202124]">
              {camp.metrics.totalViews.toLocaleString('de-DE')}
            </dd>
          </div>
        </dl>

        <div className="mt-auto space-y-2 pt-4">
          {openClips > 0 && (
            <p className="text-xs font-bold text-[#C90522]">
              {openClips === 1 ? '1 Clip wartet auf Prüfung' : `${openClips} Clips warten auf Prüfung`}
            </p>
          )}
          {canTransfer && transferOpen && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!selectedBrandId) return;
                void onTransfer(camp.publicId, selectedBrandId).then(() => {
                  setTransferOpen(false);
                  setSelectedBrandId('');
                });
              }}
              className="space-y-2 rounded-input border border-[#06458F]/25 bg-[#F5F7FA] p-2.5"
            >
              <select
                required
                value={selectedBrandId}
                onChange={(e) => setSelectedBrandId(e.target.value)}
                className="min-h-[36px] w-full rounded-input border border-[#DCE2EA] bg-white px-2.5 text-xs text-[#202124] outline-none focus:border-[#06458F]"
              >
                <option value="">Kundenkonto auswählen …</option>
                {otherBrands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.companyName || b.contactName || b.email} ({b.email})
                  </option>
                ))}
              </select>
              <div className="flex gap-1.5">
                <button
                  type="submit"
                  disabled={transferBusy || !selectedBrandId}
                  className="min-h-[34px] flex-1 rounded-button bg-[#06458F] px-3 text-xs font-semibold text-white hover:bg-[#053673] disabled:opacity-50"
                >
                  {transferBusy ? 'Ordne zu …' : 'Übertragen'}
                </button>
                <button
                  type="button"
                  onClick={() => setTransferOpen(false)}
                  className="min-h-[34px] rounded-button border border-[#DCE2EA] bg-white px-2.5 text-xs font-semibold text-[#5C6470] hover:text-[#202124]"
                >
                  Abbrechen
                </button>
              </div>
            </form>
          )}
          <div className="flex gap-2">
            <Link
              href={`/brand/kampagnen/${camp.publicId}`}
              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-button border border-[#06458F] bg-white px-3 text-xs font-semibold text-[#06458F] transition-colors hover:bg-[#06458F] hover:text-white"
            >
              Kampagne öffnen
              <ExternalLink size={13} aria-hidden="true" />
            </Link>
            {canTransfer && (
              <button
                type="button"
                onClick={() => setTransferOpen((v) => !v)}
                title="Kampagne einem anderen Kundenkonto zuordnen"
                className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1 rounded-button border border-[#DCE2EA] bg-[#F5F7FA] px-3 text-xs font-semibold text-[#202124] hover:border-[#06458F] hover:text-[#06458F]"
              >
                <ArrowRightLeft size={13} aria-hidden="true" />
                Zuordnen
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
