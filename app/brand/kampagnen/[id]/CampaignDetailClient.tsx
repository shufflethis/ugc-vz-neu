'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  BarChart3,
  CheckCircle2,
  Coins,
  Copy,
  Download,
  ExternalLink,
  Film,
  Link2,
  Lock,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'react-toastify';
import BudgetBar from '@/app/components/motion/BudgetBar';
import SearchBox from '@/app/components/SearchBox';
import BrandLogoMark from '@/app/components/BrandLogoMark';
import { CREATOR_COUNT_LABEL } from '@/app/lib/creator-count';
import { calculateCountedTkpCents, isFreeDirectFixedCampaign } from '@/app/lib/platform-pricing';
import type {
  ApplicationStatus,
  BrandCampaignDetail,
  CampaignSubmissionView,
  CompensationModel,
  SubmissionStatus,
} from '@/app/lib/brand-workspace';
import type { AffiliateConversionView } from '@/app/lib/payments-ledger';
import { trackUGCEvents } from '@/app/lib/analytics';

const APP_STATUS_LABEL: Record<ApplicationStatus, { text: string; tone: string }> = {
  invited: { text: 'Eingeladen', tone: 'bg-[#F5F7FA] text-[#5C6470]' },
  applied: { text: 'Bewerbung / Antwort', tone: 'bg-[#06458F]/10 text-[#06458F]' },
  shortlisted: { text: 'Shortlist', tone: 'bg-sky-50 text-sky-800' },
  selected: { text: 'Ausgewählt', tone: 'bg-emerald-50 text-emerald-800' },
  delivered: { text: 'Clip eingereicht', tone: 'bg-[#06458F]/15 text-[#06458F]' },
  approved: { text: 'Freigegeben', tone: 'bg-emerald-100 text-emerald-900' },
  declined: { text: 'Abgelehnt', tone: 'bg-[#F2072A]/10 text-[#D10523]' },
};

const SUB_STATUS_LABEL: Record<SubmissionStatus, { text: string; tone: string }> = {
  submitted: { text: 'Zur Prüfung', tone: 'bg-[#06458F]/10 text-[#06458F]' },
  revision_requested: { text: 'Korrektur angefragt', tone: 'bg-amber-50 text-amber-800' },
  approved: { text: 'Freigegeben', tone: 'bg-emerald-50 text-emerald-800' },
  rejected: { text: 'Abgelehnt', tone: 'bg-[#F2072A]/10 text-[#D10523]' },
};

const TARGET_PLATFORM_LABELS: Record<string, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram Reels',
  youtube: 'YouTube Shorts',
  linkedin: 'LinkedIn (B2B)',
  tiktok_shop: 'TikTok Shop',
  files_only: 'Nur Videodateien',
  meta_ads: 'Meta Ads',
};

const COMP_MODEL_BADGE: Record<string, string> = {
  tkp: 'Preis pro 1.000 Views',
  fixed: 'Einzelvideo zum Festpreis',
  retainer: 'Core-Creator Retainer (Monatlich)',
  hybrid: 'Hybrid (Basis + Views)',
  affiliate: 'Affiliate / Kickback',
  barter: 'Produkt / Barter',
};

function formatAffiliateRate(campaign: BrandCampaignDetail['campaign']): string {
  if (!campaign.affiliateEnabled && campaign.compensationModel !== 'affiliate') return '';
  if (campaign.affiliateType === 'fixed_per_sale') {
    const eur = ((campaign.affiliateFixedCents ?? 1500) / 100).toFixed(2).replace('.', ',');
    return `${eur} € Kickback / Sale`;
  }
  const pct = ((campaign.affiliateRateBps ?? 1000) / 100).toFixed(1).replace(/\.0$/, '').replace('.', ',');
  return `${pct} % Affiliate-Kickback`;
}

export default function CampaignDetailClient({
  initialDetail,
  adminContext = null,
}: {
  initialDetail: BrandCampaignDetail;
  adminContext?: {
    id: string;
    email: string;
    companyName: string;
    contactName: string;
  } | null;
}) {
  const [detail, setDetail] = useState<BrandCampaignDetail>(initialDetail);
  const [tab, setTab] = useState<'creators' | 'submissions' | 'affiliate' | 'report'>('creators');
  const [showCreatorSearch, setShowCreatorSearch] = useState(false);
  const [busyId, setBusyId] = useState('');

  const { campaign, applications, submissions, report, reservation, billingSummary } = detail;
  const [draftBudgetInput, setDraftBudgetInput] = useState<string>(
    campaign.totalBudgetEur ? String(campaign.totalBudgetEur) : '',
  );
  const [logoEditorOpen, setLogoEditorOpen] = useState(false);
  const [brandLogoInput, setBrandLogoInput] = useState<string>(campaign.brandLogoUrl || '');
  const [conditionsEditorOpen, setConditionsEditorOpen] = useState(false);
  const [editCompModel, setEditCompModel] = useState<CompensationModel>(campaign.compensationModel);
  const [editBudgetPerVideo, setEditBudgetPerVideo] = useState<string>(
    campaign.budgetPerVideoEur ? String(campaign.budgetPerVideoEur) : '',
  );
  const [editTkpEur, setEditTkpEur] = useState<string>(
    campaign.tkpEurCents ? (campaign.tkpEurCents / 100).toFixed(2) : '',
  );
  const [editMaxCreatorEur, setEditMaxCreatorEur] = useState<string>(
    campaign.maxPayoutPerCreatorCents ? String(Math.round(campaign.maxPayoutPerCreatorCents / 100)) : '',
  );
  const [editCountingEndsAt, setEditCountingEndsAt] = useState<string>(
    campaign.countingEndsAt ? campaign.countingEndsAt.slice(0, 10) : '',
  );
  const [editDeliverables, setEditDeliverables] = useState<string>(campaign.deliverables || '');
  const [editUsageRights, setEditUsageRights] = useState<string>(campaign.usageRights || '');
  const [editDeadline, setEditDeadline] = useState<string>(campaign.deadline || '');
  const hasAffiliate = Boolean(campaign.affiliateEnabled || campaign.compensationModel === 'affiliate');
  const affiliateRateLabel = formatAffiliateRate(campaign);
  const isFreeDirectFixed = isFreeDirectFixedCampaign({
    compensationModel: campaign.compensationModel,
    affiliateEnabled: campaign.affiliateEnabled,
    requiresHighRiskBilling: campaign.requiresHighRiskBilling,
  });
  const requiresBudgetReservation = !isFreeDirectFixed;
  const fmtEurCents = (cents: number) =>
    `${(cents / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

  const [affiliateState, setAffiliateState] = useState<{
    loading: boolean;
    loaded: boolean;
    webhookSecret: string;
    conversions: AffiliateConversionView[];
  }>({
    loading: false,
    loaded: false,
    webhookSecret: '',
    conversions: [],
  });

  const [saleAppId, setSaleAppId] = useState('');
  const [saleOrderRef, setSaleOrderRef] = useState('');
  const [saleOrderAmountEur, setSaleOrderAmountEur] = useState('');
  const [saleOverrideCommissionEur, setSaleOverrideCommissionEur] = useState('');
  const [saleNote, setSaleNote] = useState('');
  const [savingSale, setSavingSale] = useState(false);

  const syncConditionInputsFromCampaign = (c: BrandCampaignDetail['campaign']) => {
    setEditCompModel(c.compensationModel);
    setEditBudgetPerVideo(c.budgetPerVideoEur ? String(c.budgetPerVideoEur) : '');
    setEditTkpEur(c.tkpEurCents ? (c.tkpEurCents / 100).toFixed(2) : '');
    setEditMaxCreatorEur(c.maxPayoutPerCreatorCents ? String(Math.round(c.maxPayoutPerCreatorCents / 100)) : '');
    setEditCountingEndsAt(c.countingEndsAt ? c.countingEndsAt.slice(0, 10) : '');
    setEditDeliverables(c.deliverables || '');
    setEditUsageRights(c.usageRights || '');
    setEditDeadline(c.deadline || '');
  };

  const applyDetailResponse = (data: Record<string, any>) => {
    setDetail({
      campaign: data.campaign,
      applications: data.applications,
      submissions: data.submissions,
      report: data.report,
      reservation: data.reservation ?? null,
      billingSummary: data.billingSummary ?? null,
    });
    if (data.campaign?.totalBudgetEur != null) {
      setDraftBudgetInput(String(data.campaign.totalBudgetEur));
    }
    if (data.campaign?.brandLogoUrl !== undefined) {
      setBrandLogoInput(String(data.campaign.brandLogoUrl || ''));
    }
    if (data.campaign) {
      syncConditionInputsFromCampaign(data.campaign);
    }
  };

  const reload = async () => {
    const res = await fetch(`/api/brand/campaigns/${encodeURIComponent(campaign.publicId)}`);
    const data = await res.json();
    if (res.ok && data.success) {
      applyDetailResponse(data);
    }
  };

  const loadAffiliate = useCallback(async () => {
    if (!hasAffiliate) return;
    setAffiliateState((prev) => ({ ...prev, loading: true }));
    try {
      const res = await fetch(`/api/brand/campaigns/${encodeURIComponent(campaign.publicId)}/affiliate`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setAffiliateState({
          loading: false,
          loaded: true,
          webhookSecret: String(data.affiliate?.webhookSecret || ''),
          conversions: Array.isArray(data.conversions) ? data.conversions : [],
        });
      } else {
        setAffiliateState((prev) => ({ ...prev, loading: false }));
      }
    } catch {
      setAffiliateState((prev) => ({ ...prev, loading: false }));
    }
  }, [campaign.publicId, hasAffiliate]);

  useEffect(() => {
    if (tab === 'affiliate' && hasAffiliate && !affiliateState.loaded && !affiliateState.loading) {
      loadAffiliate();
    }
  }, [tab, hasAffiliate, affiliateState.loaded, affiliateState.loading, loadAffiliate]);

  const affiliateEligibleApps = applications.filter((a) =>
    Boolean(a.affiliateCode) || ['selected', 'delivered', 'approved'].includes(a.status),
  );

  useEffect(() => {
    if (!saleAppId && affiliateEligibleApps.length > 0) {
      setSaleAppId(affiliateEligibleApps[0].id);
    }
  }, [saleAppId, affiliateEligibleApps]);

  const patchCampaign = async (patch: Record<string, unknown>): Promise<boolean> => {
    setBusyId('campaign');
    try {
      const res = await fetch(`/api/brand/campaigns/${encodeURIComponent(campaign.publicId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Speichern fehlgeschlagen');
      applyDetailResponse(data);
      toast.success('Kampagnen-Einstellungen aktualisiert.');
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Fehler beim Speichern.');
      return false;
    } finally {
      setBusyId('');
    }
  };

  const reserveBudgetAndActivate = async () => {
    setBusyId('reserve');
    try {
      const res = await fetch(`/api/brand/campaigns/${encodeURIComponent(campaign.publicId)}/reserve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Budget-Reservierung fehlgeschlagen.');
      }
      if (data.campaign) {
        applyDetailResponse(data);
      } else {
        await reload();
      }
      toast.success(
        data.invitationsDispatched > 0
          ? `Budget reserviert, Kampagne aktiviert und ${data.invitationsDispatched} Creator-Einladungen versendet.`
          : 'Budget reserviert und Kampagne aktiviert.',
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Budget konnte nicht reserviert werden.');
    } finally {
      setBusyId('');
    }
  };

  const settleCampaignViews = async (closeReservation: boolean) => {
    setBusyId(closeReservation ? 'close-settle' : 'settle');
    try {
      const res = await fetch(`/api/brand/campaigns/${encodeURIComponent(campaign.publicId)}/settle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ closeReservation }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Abrechnung fehlgeschlagen.');
      }
      if (data.campaign) {
        applyDetailResponse(data);
      } else {
        await reload();
      }
      const parts: string[] = [];
      if (data.settledCount > 0) {
        parts.push(`${data.settledCount} Beiträge abgerechnet (${fmtEurCents(data.totalGrantedCreatorCents)} an Creator)`);
      } else if (data.alreadySettledCount > 0) {
        parts.push('Alle freigegebenen Beiträge waren bereits abgerechnet');
      }
      if (data.closedReservation?.closedNow) {
        parts.push(`Restguthaben ${fmtEurCents(data.closedReservation.returnedCents)} auf dein Guthaben zurückgebucht`);
      }
      toast.success(parts.join(' · ') || 'Abrechnung abgeschlossen.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Abrechnung fehlgeschlagen.');
    } finally {
      setBusyId('');
    }
  };

  const updateApplication = async (appId: string, status: ApplicationStatus) => {
    setBusyId(appId);
    try {
      const res = await fetch(
        `/api/brand/campaigns/${encodeURIComponent(campaign.publicId)}/applications/${encodeURIComponent(appId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status }),
        },
      );
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Update fehlgeschlagen');
      await reload();
      if (status === 'selected' && data.application?.affiliateCode) {
        toast.success(`Creator ausgewählt · Persönlicher Affiliate-Code ${data.application.affiliateCode} wurde erzeugt und per E-Mail versendet.`);
      } else {
        toast.success('Creator-Status aktualisiert.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Fehler beim Aktualisieren.');
    } finally {
      setBusyId('');
    }
  };

  const handleRecordAffiliateSale = async (e: FormEvent) => {
    e.preventDefault();
    if (!saleAppId) {
      toast.error('Bitte wähle zuerst einen Creator aus.');
      return;
    }
    setSavingSale(true);
    try {
      const res = await fetch(`/api/brand/campaigns/${encodeURIComponent(campaign.publicId)}/affiliate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicationId: saleAppId,
          externalOrderRef: saleOrderRef.trim(),
          orderAmountEur: saleOrderAmountEur.trim() || '0',
          commissionEur: saleOverrideCommissionEur.trim() || '0',
          note: saleNote.trim(),
          autoApprove: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Sale konnte nicht verbucht werden.');
      setAffiliateState((prev) => ({
        ...prev,
        loaded: true,
        conversions: Array.isArray(data.conversions) ? data.conversions : prev.conversions,
      }));
      setSaleOrderRef('');
      setSaleOrderAmountEur('');
      setSaleOverrideCommissionEur('');
      setSaleNote('');
      const eur = ((Number(data.conversion?.commissionCents || 0)) / 100).toLocaleString('de-DE', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
      toast.success(
        data.conversion?.createdNow
          ? `Sale verbucht · ${eur} € Kickback sofort im Creator-Guthaben gutgeschrieben!`
          : 'Diese Bestellnummer wurde bereits verbucht (Duplikat-Schutz).',
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Fehler beim Verbuchen des Affiliate-Sales.');
    } finally {
      setSavingSale(false);
    }
  };

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} kopiert!`);
      if (/tracking-link|affiliate/i.test(label)) {
        trackUGCEvents.affiliateCodeCopied({
          role: 'brand',
          kind: /link/i.test(label) ? 'link' : 'code',
        });
      }
    } catch {
      toast.error('Konnte nicht in die Zwischenablage kopiert werden.');
    }
  };

  const totalAffiliateClicks = applications.reduce((sum, a) => sum + (a.affiliateClicks || 0), 0);
  const totalAffiliateCommissionCents = affiliateState.conversions
    .filter((c) => c.status === 'approved')
    .reduce((sum, c) => sum + c.commissionCents, 0);

  const previewOrderEur = Number(saleOrderAmountEur.replace(',', '.')) || 0;
  const previewKickbackEur =
    Number(saleOverrideCommissionEur.replace(',', '.')) > 0
      ? Number(saleOverrideCommissionEur.replace(',', '.'))
      : campaign.affiliateType === 'fixed_per_sale'
        ? (campaign.affiliateFixedCents ?? 1500) / 100
        : (previewOrderEur * (campaign.affiliateRateBps ?? 1000)) / 10_000;

  const eur = (cents: number) => `${(cents / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\u00a0€`;
  const isHybridDualRate = Boolean(
    campaign.compensationModel === 'hybrid'
    || (campaign.budgetPerVideoEur && campaign.budgetPerVideoEur > 0 && campaign.tkpEurCents && campaign.tkpEurCents > 0),
  );
  const facts = (
    [
      ['Lieferung', campaign.deliverables],
      [
        'Monats-Honorar',
        campaign.compensationModel === 'retainer' && campaign.retainerMonthlyEur
          ? `${campaign.retainerMonthlyEur.toLocaleString('de-DE')} €${campaign.retainerVideosPerMonth ? ` für ${campaign.retainerVideosPerMonth} Videos` : ''}`
          : '',
      ],
      [
        'Mindestlaufzeit',
        campaign.compensationModel === 'retainer' && campaign.retainerMinMonths
          ? `${campaign.retainerMinMonths} ${campaign.retainerMinMonths === 1 ? 'Monat' : 'Monate'}`
          : '',
      ],
      [
        isHybridDualRate ? 'Basis-Honorar / Video' : 'Preis pro Video',
        campaign.budgetPerVideoEur ? eur(campaign.budgetPerVideoEur * 100) : '',
      ],
      [
        isHybridDualRate && campaign.budgetPerVideoEur ? 'View-Bonus / 1.000 Views (on top)' : 'Preis pro 1.000 Views',
        campaign.tkpEurCents ? `${isHybridDualRate && campaign.budgetPerVideoEur ? '+' : ''}${eur(campaign.tkpEurCents)}` : '',
      ],
      ['Höchstens je Creator', campaign.maxPayoutPerCreatorCents ? eur(campaign.maxPayoutPerCreatorCents) : ''],
      ['Provision', affiliateRateLabel],
      ['Budget-Obergrenze', campaign.totalBudgetEur ? eur(campaign.totalBudgetEur * 100) : ''],
      [
        'Views zählen bis',
        campaign.countingEndsAt
          ? new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'medium' }).format(new Date(campaign.countingEndsAt))
          : '',
      ],
      ['Nutzungsrechte', campaign.usageRights],
      ['Zeitraum', campaign.deadline],
    ] as Array<[string, string | null | undefined]>
  ).filter((fact): fact is [string, string] => Boolean(fact[1]));

  const handleSaveConditions = async (e: FormEvent) => {
    e.preventDefault();
    const parsedVideo = editBudgetPerVideo.trim() === '' ? null : Math.round(Number(editBudgetPerVideo.replace(',', '.')));
    if (parsedVideo !== null && (!Number.isFinite(parsedVideo) || parsedVideo < 0)) {
      toast.error('Bitte gib ein gültiges Basis-Honorar pro Video in Euro ein (oder leer lassen).');
      return;
    }
    const parsedTkpEur = editTkpEur.trim() === '' ? null : Number(editTkpEur.replace(',', '.'));
    if (parsedTkpEur !== null && (!Number.isFinite(parsedTkpEur) || parsedTkpEur < 0)) {
      toast.error('Bitte gib einen gültigen Preis pro 1.000 Views in Euro ein (z. B. 2,00).');
      return;
    }
    const parsedMaxCreator = editMaxCreatorEur.trim() === '' ? null : Number(editMaxCreatorEur.replace(',', '.'));
    if (parsedMaxCreator !== null && (!Number.isFinite(parsedMaxCreator) || parsedMaxCreator < 0)) {
      toast.error('Bitte gib einen gültigen Höchstbetrag je Creator in Euro ein.');
      return;
    }

    const ok = await patchCampaign({
      compensationModel: editCompModel,
      budgetPerVideoEur: parsedVideo && parsedVideo > 0 ? parsedVideo : null,
      tkpEurCents: parsedTkpEur && parsedTkpEur > 0 ? Math.round(parsedTkpEur * 100) : null,
      maxPayoutPerCreatorEur: parsedMaxCreator && parsedMaxCreator > 0 ? parsedMaxCreator : null,
      countingEndsAt: editCountingEndsAt.trim() || null,
      deliverables: editDeliverables.trim(),
      usageRights: editUsageRights.trim(),
      deadline: editDeadline.trim(),
    });
    if (ok) {
      setConditionsEditorOpen(false);
    }
  };

  const canSwitchToFreeFixed = campaign.status === 'draft' || isFreeDirectFixed;
  const canSwitchToPaidModels = campaign.status === 'draft' || !isFreeDirectFixed;

  return (
    <div className="min-h-screen bg-white px-4 pb-24 pt-10 text-[#202124] sm:px-8">
      <div className="mx-auto max-w-[1200px] space-y-8">
        {adminContext && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-[#06458F]/30 bg-[#EBF2FA] px-4 py-3 text-sm text-[#202124]"
          >
            <div className="flex items-start gap-2.5">
              <ShieldCheck size={18} className="mt-0.5 shrink-0 text-[#06458F]" aria-hidden="true" />
              <p>
                <strong className="text-[#06458F]">Team-Admin-Ansicht:</strong>{' '}
                Konto <strong>{adminContext.companyName || adminContext.contactName || 'Marken-Konto'}</strong>{' '}
                ({adminContext.email}). Budget-Reservierungen und Abrechnungen laufen direkt über das Wallet dieses
                Kontos.
              </p>
            </div>
            <Link
              href="/brand#admin"
              className="shrink-0 font-semibold text-[#06458F] underline underline-offset-2 hover:text-[#053673]"
            >
              Zurück zu Alle Marken
            </Link>
          </div>
        )}
        <div>
          <Link
            href={adminContext ? '/brand#admin' : '/brand'}
            className="text-sm font-medium text-[#5C6470] hover:text-[#06458F]"
          >
            {adminContext ? 'Zurück zu Alle Marken (Admin)' : 'Zurück zum Marken-Konto'}
          </Link>
          <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-4">
              <BrandLogoMark
                brandName={campaign.brandDisplayName}
                logoUrl={logoEditorOpen ? brandLogoInput : campaign.brandLogoUrl}
                website={campaign.brandWebsite}
                targetUrl={campaign.affiliateTargetUrl}
                email={billingSummary?.billingEmail}
                size="lg"
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                  <span className="font-bold uppercase tracking-[0.08em] text-[#06458F]">{campaign.brandDisplayName}</span>
                  <span className="font-mono text-[#5C6470]">{campaign.publicId}</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 ${
                      campaign.status === 'active'
                        ? 'bg-emerald-50 text-emerald-800'
                        : campaign.status === 'draft'
                          ? 'bg-amber-50 text-amber-800'
                          : campaign.status === 'paused'
                            ? 'bg-[#F5F7FA] text-[#5C6470]'
                            : 'bg-[#EBF2FA] text-[#06458F]'
                    }`}
                  >
                    {campaign.status === 'active'
                      ? 'Aktiv'
                      : campaign.status === 'draft'
                        ? 'Entwurf'
                        : campaign.status === 'paused'
                          ? 'Pausiert'
                          : 'Abgeschlossen'}
                  </span>
                  <span className="rounded-full bg-[#06458F]/10 px-2.5 py-0.5 text-[#06458F]">
                    {COMP_MODEL_BADGE[campaign.compensationModel] || campaign.compensationModel}
                  </span>
                  <span className="rounded-full border border-[#DCE2EA] bg-[#F5F7FA] px-2.5 py-0.5 text-[#5C6470]">
                    {campaign.visibility === 'open' ? 'Offen ausgeschrieben' : 'Nur Direkteinladung'}
                  </span>
                  {campaign.requiresHighRiskBilling && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#F2072A]/10 px-2.5 py-0.5 text-[#D10523]">
                      <ShieldAlert size={11} /> Sonderbranche / High-Risk-Abrechnung
                    </span>
                  )}
                </div>
                <h1 className="mt-1.5 text-3xl font-bold text-[#202124] sm:text-4xl">{campaign.title}</h1>
                <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => setLogoEditorOpen((v) => !v)}
                    className="font-semibold text-[#06458F] underline underline-offset-2 hover:text-[#053673]"
                  >
                    {logoEditorOpen
                      ? 'Logo-Bearbeitung schließen'
                      : campaign.brandLogoUrl
                        ? 'Brand-Logo ändern'
                        : 'Brand-Logo-URL hinterlegen'}
                  </button>
                  <span className="text-[#DCE2EA]" aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (!conditionsEditorOpen) syncConditionInputsFromCampaign(campaign);
                      setConditionsEditorOpen((v) => !v);
                    }}
                    className="inline-flex items-center gap-1 font-semibold text-[#06458F] underline underline-offset-2 hover:text-[#053673]"
                  >
                    <Pencil size={12} aria-hidden="true" />
                    {conditionsEditorOpen ? 'Konditionen schließen' : 'Konditionen & Honorar bearbeiten'}
                  </button>
                </div>
                {logoEditorOpen && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void patchCampaign({ brandLogoUrl: brandLogoInput.trim() }).then((ok) => {
                        if (ok) setLogoEditorOpen(false);
                      });
                    }}
                    className="mt-2.5 flex flex-wrap items-center gap-2 rounded-input border border-[#DCE2EA] bg-[#F5F7FA] p-2.5"
                  >
                    <input
                      type="url"
                      value={brandLogoInput}
                      onChange={(e) => setBrandLogoInput(e.target.value)}
                      placeholder="https://nebelkind.com/logo.png"
                      className="min-h-[36px] min-w-[240px] flex-1 rounded-input border border-[#DCE2EA] bg-white px-3 text-xs text-[#202124] outline-none focus:border-[#06458F]"
                    />
                    <button
                      type="submit"
                      disabled={busyId === 'campaign'}
                      className="min-h-[36px] rounded-button bg-[#06458F] px-3 text-xs font-semibold text-white hover:bg-[#053673] disabled:opacity-50"
                    >
                      Logo speichern
                    </button>
                  </form>
                )}
                {campaign.retainerPerks && (
                  <p className="mt-2 inline-flex items-center rounded-full border border-[#06458F]/20 bg-[#F5F7FA] px-3 py-1 text-xs font-semibold text-[#202124]">
                    Retainer-Perks: {campaign.retainerPerks}
                  </p>
                )}
                {campaign.discountCode && (
                  <p className="mt-2 inline-flex items-center rounded-full border border-[#06458F]/25 bg-[#06458F]/5 px-3 py-1 text-xs font-semibold text-[#06458F]">
                    Aktions-Hinweis / Code: {campaign.discountCode}
                  </p>
                )}
                {hasAffiliate && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-semibold text-emerald-800">
                      <Coins size={12} aria-hidden="true" />
                      {affiliateRateLabel}
                    </span>
                    {campaign.affiliateTargetUrl && (
                      <a
                        href={campaign.affiliateTargetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full border border-[#DCE2EA] bg-[#F5F7FA] px-3 py-1 font-medium text-[#06458F] hover:underline"
                      >
                        <Link2 size={12} aria-hidden="true" />
                        Ziel-URL: {campaign.affiliateTargetUrl.replace(/^https?:\/\//i, '')}
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setTab('affiliate')}
                      className="font-semibold text-[#06458F] underline underline-offset-2 hover:text-[#D10523]"
                    >
                      Tracking-Links ansehen
                    </button>
                  </div>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busyId === 'campaign'}
                onClick={() => patchCampaign({ visibility: campaign.visibility === 'open' ? 'invite_only' : 'open' })}
                className="rounded-button border border-[#DCE2EA] min-h-[44px] px-4 py-2 text-sm font-semibold text-[#202124] hover:border-[#06458F]"
              >
                {campaign.visibility === 'open' ? 'Auf „Nur Einladung“ umstellen' : `Für ${CREATOR_COUNT_LABEL} Creator öffnen`}
              </button>
              {campaign.status !== 'draft' && (
                <button
                  type="button"
                  disabled={busyId === 'campaign'}
                  onClick={() => patchCampaign({ status: campaign.status === 'active' ? 'paused' : 'active' })}
                  className="rounded-button border border-[#DCE2EA] min-h-[44px] px-4 py-2 text-sm font-semibold text-[#202124] hover:border-[#06458F]"
                >
                  {campaign.status === 'active' ? 'Pausieren' : 'Wieder aktivieren'}
                </button>
              )}
              {campaign.reportShareToken && (
                <button
                  type="button"
                  onClick={() => copyText(`${window.location.origin}/report/${campaign.reportShareToken}`, 'Live-Report-Link')}
                  className="inline-flex items-center gap-1.5 rounded-button border border-[#06458F]/35 bg-[#06458F]/5 min-h-[44px] px-4 py-2 text-sm font-semibold text-[#06458F] hover:bg-[#06458F]/10"
                >
                  <Copy size={13} /> Report-Link teilen
                </button>
              )}
              <a
                href={`/api/brand/campaigns/${encodeURIComponent(campaign.publicId)}/report.csv`}
                className="inline-flex items-center gap-1.5 rounded-button bg-[#202124] min-h-[44px] px-4 py-2 text-sm font-semibold text-white hover:bg-[#06458F]"
              >
                <Download size={14} /> CSV-Report
              </a>
            </div>
          </div>

          {conditionsEditorOpen && (
            <form
              onSubmit={handleSaveConditions}
              className="mt-5 space-y-4 rounded-card border border-[#06458F]/30 bg-[#F5F7FA] p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#06458F]">
                    Konditionen &amp; Vergütung bearbeiten
                  </p>
                  <p className="mt-0.5 text-xs text-[#5C6470]">
                    Bei Hybrid gilt: Basis-Honorar pro freigegebenem Video + View-Bonus pro 1.000 Views on top (bis zum Creator-Deckel).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setConditionsEditorOpen(false)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#5C6470] hover:text-[#202124]"
                >
                  <X size={14} /> Schließen
                </button>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <label className="block">
                  <span className="block text-xs font-semibold text-[#202124]">Vergütungsmodell</span>
                  <select
                    value={editCompModel}
                    onChange={(e) => setEditCompModel(e.target.value as CompensationModel)}
                    className="mt-1 min-h-[42px] w-full rounded-input border border-[#DCE2EA] bg-white px-3 text-sm text-[#202124] outline-none focus:border-[#06458F]"
                  >
                    {canSwitchToPaidModels && <option value="hybrid">Hybrid (Basis + Views on top)</option>}
                    {canSwitchToPaidModels && <option value="tkp">Preis pro 1.000 Views (TKP)</option>}
                    {canSwitchToFreeFixed && <option value="fixed">Einzelvideo zum Festpreis</option>}
                    {canSwitchToPaidModels && <option value="retainer">Monats-Retainer</option>}
                    {canSwitchToPaidModels && <option value="affiliate">Affiliate / Kickback</option>}
                    {canSwitchToPaidModels && <option value="barter">Produkt / Seeding</option>}
                  </select>
                </label>

                <label className="block">
                  <span className="block text-xs font-semibold text-[#202124]">
                    {editCompModel === 'hybrid' ? 'Basis-Honorar / Video (€)' : 'Preis pro Video (€)'}
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={50000}
                    step="1"
                    value={editBudgetPerVideo}
                    onChange={(e) => setEditBudgetPerVideo(e.target.value)}
                    placeholder="z. B. 50"
                    className="mt-1 min-h-[42px] w-full rounded-input border border-[#DCE2EA] bg-white px-3 text-sm font-semibold text-[#202124] outline-none focus:border-[#06458F]"
                  />
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {['50', '100', '150', '250'].map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setEditBudgetPerVideo(val)}
                        className="rounded-full border border-[#DCE2EA] bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-[#202124] hover:border-[#06458F]"
                      >
                        {val} €
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setEditBudgetPerVideo('')}
                      className="rounded-full border border-[#DCE2EA] bg-white px-2 py-0.5 text-[11px] font-medium text-[#5C6470] hover:border-[#06458F]"
                    >
                      Leeren
                    </button>
                  </div>
                </label>

                <label className="block">
                  <span className="block text-xs font-semibold text-[#202124]">
                    {editCompModel === 'hybrid' ? 'View-Bonus / 1.000 Views (€)' : 'Preis pro 1.000 Views (€)'}
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    step="0.10"
                    value={editTkpEur}
                    onChange={(e) => setEditTkpEur(e.target.value)}
                    placeholder="z. B. 2.00"
                    className="mt-1 min-h-[42px] w-full rounded-input border border-[#DCE2EA] bg-white px-3 text-sm font-semibold text-[#202124] outline-none focus:border-[#06458F]"
                  />
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {['1.50', '2.00', '3.00', '5.00'].map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setEditTkpEur(val)}
                        className="rounded-full border border-[#DCE2EA] bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-[#202124] hover:border-[#06458F]"
                      >
                        {val.replace('.', ',')} €
                      </button>
                    ))}
                  </div>
                </label>

                <label className="block">
                  <span className="block text-xs font-semibold text-[#202124]">Höchstens je Creator (€)</span>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    step="1"
                    value={editMaxCreatorEur}
                    onChange={(e) => setEditMaxCreatorEur(e.target.value)}
                    placeholder="z. B. 500"
                    className="mt-1 min-h-[42px] w-full rounded-input border border-[#DCE2EA] bg-white px-3 text-sm font-semibold text-[#202124] outline-none focus:border-[#06458F]"
                  />
                  <span className="mt-1 block text-[11px] text-[#5C6470]">Gesamtdeckel inkl. Basis + Views</span>
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <label className="block sm:col-span-2">
                  <span className="block text-xs font-semibold text-[#202124]">Lieferung</span>
                  <input
                    type="text"
                    maxLength={240}
                    value={editDeliverables}
                    onChange={(e) => setEditDeliverables(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-input border border-[#DCE2EA] bg-white px-3 text-sm text-[#202124] outline-none focus:border-[#06458F]"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-semibold text-[#202124]">Views zählen bis</span>
                  <input
                    type="date"
                    value={editCountingEndsAt}
                    onChange={(e) => setEditCountingEndsAt(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-input border border-[#DCE2EA] bg-white px-3 text-sm text-[#202124] outline-none focus:border-[#06458F]"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-semibold text-[#202124]">Zeitraum / Deadline</span>
                  <input
                    type="text"
                    maxLength={120}
                    value={editDeadline}
                    onChange={(e) => setEditDeadline(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-input border border-[#DCE2EA] bg-white px-3 text-sm text-[#202124] outline-none focus:border-[#06458F]"
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className="block text-xs font-semibold text-[#202124]">Nutzungsrechte</span>
                  <input
                    type="text"
                    maxLength={160}
                    value={editUsageRights}
                    onChange={(e) => setEditUsageRights(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-input border border-[#DCE2EA] bg-white px-3 text-sm text-[#202124] outline-none focus:border-[#06458F]"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#DCE2EA] pt-3">
                <p className="text-xs font-medium text-[#202124]">
                  {Number(editBudgetPerVideo) > 0 && Number(editTkpEur.replace(',', '.')) > 0 ? (
                    <>
                      Vorschau:{' '}
                      <strong className="text-[#06458F]">
                        {Math.round(Number(editBudgetPerVideo)).toLocaleString('de-DE')} € Basis / Video +{' '}
                        {Number(editTkpEur.replace(',', '.')).toFixed(2).replace('.', ',')} € / 1.000 Views on top
                      </strong>
                      {Number(editMaxCreatorEur) > 0
                        ? ` · max. ${Math.round(Number(editMaxCreatorEur)).toLocaleString('de-DE')} € je Creator`
                        : ''}
                    </>
                  ) : (
                    'Änderungen gelten sofort für die Kampagnenseite, Einladungen und neue Auszahlungen.'
                  )}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConditionsEditorOpen(false)}
                    className="min-h-[40px] rounded-button border border-[#DCE2EA] bg-white px-4 text-xs font-semibold text-[#202124] hover:border-[#06458F]"
                  >
                    Abbrechen
                  </button>
                  <button
                    type="submit"
                    disabled={busyId === 'campaign'}
                    className="min-h-[40px] rounded-button bg-[#06458F] px-5 text-xs font-semibold text-white hover:bg-[#053673] disabled:opacity-50"
                  >
                    {busyId === 'campaign' ? 'Speichert …' : 'Konditionen speichern'}
                  </button>
                </div>
              </div>
            </form>
          )}

          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-y border-[#DCE2EA] py-5 sm:grid-cols-3 lg:grid-cols-4">
            {facts.map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-sm text-[#5C6470]">{label}</dt>
                <dd className="mt-0.5 break-words text-sm font-semibold leading-6 text-[#202124]">{value}</dd>
              </div>
            ))}
          </dl>

          {/* 4-Schritte-Leitfaden: klarer naechster Schritt fuer jede Kampagne */}
          {(() => {
            const isFixedLike =
              campaign.compensationModel === 'fixed'
              || campaign.compensationModel === 'hybrid'
              || campaign.compensationModel === 'retainer';
            const step1Done = campaign.status !== 'draft' && (!requiresBudgetReservation || Boolean(reservation));
            const step2Done = campaign.counts.selected > 0;
            const step3Done = report.approvedSubmissions > 0;
            const step4Done = campaign.status === 'completed' || reservation?.status === 'closed';
            const neededCents = Math.max(
              0,
              (billingSummary?.budgetCapCents ?? (campaign.totalBudgetEur ? campaign.totalBudgetEur * 100 : 0))
                - (billingSummary?.walletAvailableCents ?? 0),
            );
            const neededEur = neededCents > 0 ? Math.max(100, Math.ceil(neededCents / 100)) : campaign.totalBudgetEur || 500;
            const walletTopupHref = `/brand?topup=${neededEur}&campaign=${encodeURIComponent(campaign.publicId)}#wallet`;

            const steps = [
              {
                num: 1,
                title: isFreeDirectFixed && !reservation
                  ? step1Done ? 'Kostenlos gestartet' : 'Kostenlos aktivieren'
                  : 'Guthaben & Aktivierung',
                desc: isFreeDirectFixed && !reservation
                  ? step1Done
                    ? '0 € Gebühr · direkt live'
                    : 'Jetzt kostenlos aktivieren (keine Vorkasse)'
                  : step1Done
                    ? 'Budget reserviert & live'
                    : neededCents > 0
                      ? `Noch ${fmtEurCents(neededCents)} netto im Wallet aufladen`
                      : 'Jetzt Budget reservieren & starten',
                done: step1Done,
                active: !step1Done,
              },
              {
                num: 2,
                title: 'Creator auswählen',
                desc: step2Done
                  ? `${campaign.counts.selected} ausgewählt`
                  : step1Done
                    ? 'Passende Profile einladen oder bestätigen'
                    : 'Freigeschaltet nach Schritt 1',
                done: step2Done,
                active: step1Done && !step2Done,
              },
              {
                num: 3,
                title: isFreeDirectFixed && !reservation
                  ? 'Video prüfen & freigeben'
                  : isFixedLike
                    ? 'Video freigeben & auszahlen'
                    : 'Clips prüfen & Views zählen',
                desc: step3Done
                  ? `${report.approvedSubmissions} Beitrag/Beiträge freigegeben`
                  : isFreeDirectFixed && !reservation
                    ? '0 % Plattformgebühr · Direktabrechnung mit Creator'
                    : isFixedLike
                      ? 'Klick auf „Freigeben“ zahlt Honorar direkt aus'
                      : 'Geprüfte Views werden bis zum Deckel gezählt',
                done: step3Done,
                active: step1Done && step2Done && !step3Done,
              },
              {
                num: 4,
                title: isFreeDirectFixed && !reservation ? 'Abschluss & Export' : 'Abschluss & Rest zurück',
                desc: step4Done
                  ? isFreeDirectFixed && !reservation ? 'Abgeschlossen' : 'Abgeschlossen & abgerechnet'
                  : isFreeDirectFixed && !reservation
                    ? 'Report & CSV-Export jederzeit abrufbar'
                    : 'Ungenutztes Budget jederzeit zurückbuchen',
                done: step4Done,
                active: step1Done && step3Done && !step4Done,
              },
            ];

            return (
              <div className="mt-5 space-y-4">
                <ol
                  aria-label="Kampagnen-Ablauf"
                  className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
                >
                  {steps.map((s) => (
                    <li
                      key={s.num}
                      className={`rounded-input border px-3.5 py-3 text-xs transition ${
                        s.done
                          ? 'border-emerald-200 bg-emerald-50/70'
                          : s.active
                            ? 'border-[#06458F] bg-[#EBF2FA]/70 ring-1 ring-[#06458F]/20'
                            : 'border-[#DCE2EA] bg-[#F5F7FA]/70'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                            s.done
                              ? 'bg-emerald-600 text-white'
                              : s.active
                                ? 'bg-[#06458F] text-white'
                                : 'bg-[#DCE2EA] text-[#5C6470]'
                          }`}
                        >
                          {s.done ? '✓' : s.num}
                        </span>
                        <span className={`font-bold ${s.active ? 'text-[#06458F]' : 'text-[#202124]'}`}>
                          {s.title}
                        </span>
                      </div>
                      <p className="mt-1.5 leading-5 text-[#5C6470]">{s.desc}</p>
                    </li>
                  ))}
                </ol>

                {/* Kostenlose Direktvermittlung (reine Festpreis-Videos) */}
                {isFreeDirectFixed && !reservation && (
                  <div
                    className={`rounded-card border p-4 ${
                      campaign.status === 'draft'
                        ? 'border-amber-200 bg-amber-50/70'
                        : 'border-emerald-200 bg-emerald-50/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1">
                        <p className={`text-xs font-bold ${campaign.status === 'draft' ? 'text-amber-900' : 'text-emerald-900'}`}>
                          {campaign.status === 'draft'
                            ? 'Entwurf: Jetzt kostenlos aktivieren (0 € Plattformgebühr)'
                            : 'Kostenlose Direktvermittlung aktiv (0 € Netzwerk-Fee · 0 % Plattformgebühr)'}
                        </p>
                        <p className="text-xs leading-5 text-[#5C6470]">
                          {campaign.status === 'draft'
                            ? 'Bei Einzelvideos zum Festpreis ohne Affiliate fallen derzeit 0 € Gebühren an — direkt ohne Vorkasse starten oder optional aus dem Kunden-Wallet (inkl. Creator-Gutschrift) auszahlen.'
                            : 'Standardmäßig laufen Abnahme & Auszahlung direkt zwischen dir und dem Creator (0 % Gebühr). Optional kannst du das Video-Budget auch aus dem Marken-Wallet reservieren, damit UGC VZ die Creator direkt auszahlt & Gutschriften erstellt.'}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {campaign.status === 'draft' && (
                          <button
                            type="button"
                            disabled={busyId === 'campaign' || busyId === 'reserve'}
                            onClick={() => patchCampaign({ status: 'active' })}
                            className="rounded-button bg-[#06458F] min-h-[44px] px-4 py-2 text-sm font-semibold text-white hover:bg-[#053673] disabled:opacity-50"
                          >
                            {busyId === 'campaign' ? 'Aktiviere …' : 'Kostenlos aktivieren (Direktabrechnung)'}
                          </button>
                        )}
                        {campaign.totalBudgetEur && campaign.totalBudgetEur > 0 && (
                          <button
                            type="button"
                            disabled={busyId === 'reserve' || busyId === 'campaign'}
                            onClick={reserveBudgetAndActivate}
                            className="rounded-button border border-[#06458F]/40 bg-white min-h-[44px] px-4 py-2 text-xs font-semibold text-[#06458F] hover:bg-[#EBF2FA] disabled:opacity-50"
                          >
                            {busyId === 'reserve'
                              ? 'Reserviere …'
                              : `${campaign.totalBudgetEur.toLocaleString('de-DE')} € aus Wallet reservieren (0 % Gebühr)`}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Budget-Reservierung & Abrechnungsstatus (View, Hybrid, Retainer, Affiliate, Barter, High-Risk oder bestehende Reservierung) */}
                {!(isFreeDirectFixed && !reservation) && (campaign.status === 'draft' || reservation || requiresBudgetReservation) && (
                  <div
                    className={`rounded-card border p-4 ${
                      campaign.status === 'draft'
                        ? 'border-amber-200 bg-amber-50/70'
                        : 'border-[#DCE2EA] bg-[#F5F7FA]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-xs font-bold text-[#06458F]">
                          {campaign.status === 'draft'
                            ? 'Entwurf: Budget muss noch reserviert werden'
                            : reservation?.status === 'closed'
                              ? 'Budget-Reservierung abgeschlossen'
                              : reservation
                                ? 'Budget reserviert'
                                : 'Budget noch nicht reserviert'}
                        </p>
                        {reservation ? (
                          <dl className="flex flex-wrap gap-x-8 gap-y-3 pt-1">
                            {[
                              ['Budget-Limit', reservation.budgetCapCents],
                              ['Für Creator', reservation.creatorPoolCapCents],
                              ['Ausgezahlt', reservation.releasedCreatorCents],
                              ['Gebühr', reservation.releasedFeeCents],
                              ['Noch reserviert', reservation.reservedCents],
                            ].map(([label, cents]) => (
                              <div key={label}>
                                <dt className="text-sm text-[#5C6470]">{label}</dt>
                                <dd className="text-sm font-semibold tabular-nums text-[#202124]">{fmtEurCents(Number(cents))}</dd>
                              </div>
                            ))}
                          </dl>
                        ) : (
                          <p className="text-xs leading-5 text-[#5C6470]">
                            {applications.length > 0
                              ? `Du hast ${applications.length} Creator vorgemerkt — sie wurden noch NICHT benachrichtigt. `
                              : ''}
                            Einladungen und Creator-Auswahl starten erst, sobald das Budget
                            {campaign.totalBudgetEur ? ` (${campaign.totalBudgetEur.toLocaleString('de-DE')} € netto)` : ''} aus deinem Guthaben reserviert ist.
                            {neededCents > 0
                              ? ` Aktuell fehlen noch ${fmtEurCents(neededCents)} im Wallet.`
                              : ' Dein Wallet reicht bereits aus — du kannst direkt starten!'}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {!reservation && requiresBudgetReservation && (
                          <>
                            <button
                              type="button"
                              disabled={busyId === 'reserve'}
                              onClick={reserveBudgetAndActivate}
                              className="rounded-button bg-[#06458F] min-h-[44px] px-4 py-2 text-sm font-semibold text-white hover:bg-[#053673] disabled:opacity-50"
                            >
                              {busyId === 'reserve' ? 'Reserviere ...' : 'Budget reservieren & aktivieren'}
                            </button>
                            <Link
                              href={walletTopupHref}
                              className="inline-flex min-h-[44px] items-center rounded-button border border-[#06458F]/40 bg-white px-4 py-2 text-sm font-semibold text-[#06458F] hover:bg-[#EBF2FA]"
                            >
                              {neededCents > 0
                                ? `${neededEur.toLocaleString('de-DE')} € im Wallet aufladen →`
                                : 'Guthaben aufladen'}
                            </Link>
                          </>
                        )}
                        {!reservation && !requiresBudgetReservation && campaign.status === 'draft' && (
                          <button
                            type="button"
                            disabled={busyId === 'campaign'}
                            onClick={() => patchCampaign({ status: 'active' })}
                            className="rounded-button bg-[#06458F] min-h-[44px] px-4 py-2 text-sm font-semibold text-white hover:bg-[#053673] disabled:opacity-50"
                          >
                            Kampagne aktivieren &amp; Einladungen senden
                          </button>
                        )}
                        {reservation && reservation.status === 'active' && (
                          <>
                            {(campaign.compensationModel === 'tkp' || campaign.compensationModel === 'hybrid') &&
                              report.approvedSubmissions > 0 && (
                                <button
                                  type="button"
                                  disabled={busyId === 'settle' || busyId === 'close-settle'}
                                  onClick={() => settleCampaignViews(false)}
                                  className="rounded-button bg-[#06458F] min-h-[44px] px-4 py-2 text-sm font-semibold text-white hover:bg-[#053673] disabled:opacity-50"
                                >
                                  {busyId === 'settle' ? 'Rechne ab ...' : 'Freigegebene Views abrechnen'}
                                </button>
                              )}
                            <button
                              type="button"
                              disabled={busyId === 'settle' || busyId === 'close-settle'}
                              onClick={() => settleCampaignViews(true)}
                              className="rounded-button border border-[#06458F]/35 bg-white min-h-[44px] px-4 py-2 text-sm font-semibold text-[#06458F] hover:bg-[#EBF2FA] disabled:opacity-50"
                            >
                              {busyId === 'close-settle' ? 'Schließe ab ...' : 'Abschließen & Rest zurückbuchen'}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Kostenstruktur & Abrechnungsvorlage (Creator-Pool, Gebuehr, Netto, USt., Brutto + PDF & Rechnungen) */}
          {billingSummary && billingSummary.budgetCapCents > 0 && (() => {
            const isFreeBilling = billingSummary.platformFeeBps === 0 && !billingSummary.flatFeeApplied;
            const feePct = (billingSummary.platformFeeBps / 100).toFixed(1).replace(/\.0$/, '').replace('.', ',');
            const poolPct = ((10_000 - billingSummary.platformFeeBps) / 100).toFixed(1).replace(/\.0$/, '').replace('.', ',');
            const feeTitle = isFreeBilling
              ? 'Plattformgebühr (0 % Direktvermittlung)'
              : billingSummary.flatFeeApplied
                ? 'Netzwerk-Fee (149 € Flat bis 1.000 €)'
                : `Servicegebühr (${feePct} % ab 1.000 €)`;
            const poolTitle = isFreeBilling
              ? 'Geplantes Creator-Budget (100 %)'
              : billingSummary.flatFeeApplied
                ? 'Creator-Pool (erstattungsfähig)'
                : `Creator-Pool (${poolPct} %)`;
            const vatShortLabel =
              billingSummary.vatRateType === 'de_19'
                ? 'USt. (19 %)'
                : billingSummary.vatRateType === 'eu_reverse_charge'
                  ? 'USt. (0 % Reverse Charge)'
                  : 'USt. (0 % Drittland)';
            const copyAccountingSummary = () => {
              const lines = [
                `UGC VZ Kostenaufstellung — ${campaign.title} (${campaign.publicId})`,
                `Auftraggeber: ${billingSummary.billingCompany || campaign.brandDisplayName}${billingSummary.billingEmail ? ` (${billingSummary.billingEmail})` : ''}`,
                ...(billingSummary.billingAddress ? [`Rechnungsadresse: ${billingSummary.billingAddress}`] : []),
                ...(billingSummary.billingVatId ? [`USt-IdNr.: ${billingSummary.billingVatId}`] : []),
                '',
                `${poolTitle}${isFreeBilling ? ' (direkt an Creator)' : ' (max. Auszahlung an Creator)'}: ${fmtEurCents(billingSummary.creatorPoolCapCents)}`,
                `${feeTitle}: ${fmtEurCents(billingSummary.platformFeeCapCents)}`,
                `Kampagnen-Budget (Netto${isFreeBilling ? '' : ' / Wallet'}): ${fmtEurCents(billingSummary.budgetCapCents)}`,
                `${vatShortLabel}: ${fmtEurCents(billingSummary.vatCents)}`,
                `Gesamtbetrag (Brutto): ${fmtEurCents(billingSummary.grossTotalCents)}`,
                '',
                isFreeBilling
                  ? 'Hinweis: Unverbindliche Kostenaufstellung / Abrechnungsvorlage (keine Rechnung). Reine Festpreis-Videokampagnen ohne Affiliate sind über UGC VZ aktuell mit 0 % Plattformgebühr verbunden; die Bezahlung erfolgt direkt zwischen Marke und Creator.'
                  : 'Hinweis: Unverbindliche Kostenaufstellung / Abrechnungsvorlage (keine Rechnung). Die einmalige 149-€-Netzwerk-Fee ist nach Kampagnenaktivierung nicht erstattbar; nicht genutztes Creator-Budget wird bei Abschluss zu 100 % ins Wallet zurückgebucht.',
              ];
              void copyText(lines.join('\n'), 'Kostenaufstellung für Buchhaltung');
            };
            const handleDraftBudgetSave = (e: FormEvent) => {
              e.preventDefault();
              const nextEur = Math.round(Number(draftBudgetInput.replace(',', '.')));
              const minEur = isFreeBilling ? 1 : 149;
              if (!Number.isFinite(nextEur) || nextEur < minEur || nextEur > 1_000_000) {
                toast.error(
                  isFreeBilling
                    ? 'Bitte gib ein Netto-Budget zwischen 1 € und 1.000.000 € ein.'
                    : 'Bitte gib ein Netto-Budget zwischen 149 € und 1.000.000 € ein (inkl. 149 € Netzwerk-Fee).',
                );
                return;
              }
              void patchCampaign({ totalBudgetEur: nextEur });
            };

            return (
              <section
                aria-labelledby="campaign-cost-structure-heading"
                className="mt-5 rounded-card border border-[#DCE2EA] bg-white p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#06458F]">
                      Kostenstruktur &amp; Abrechnungsvorlage
                    </p>
                    <h2 id="campaign-cost-structure-heading" className="mt-0.5 text-base font-bold text-[#202124]">
                      {isFreeBilling
                        ? 'Geplantes Video-Budget (0 % Plattformgebühr · Direktvermittlung)'
                        : 'Budget-Aufteilung (Netto, Netzwerk-Fee & USt.) zum Weiterreichen'}
                    </h2>
                    <p className="mt-0.5 text-xs text-[#5C6470]">
                      Wallet dieses Kontos: <strong className="tabular-nums text-[#202124]">{fmtEurCents(billingSummary.walletAvailableCents)}</strong> verfügbar
                      {' · '}
                      <strong className="tabular-nums text-[#202124]">{fmtEurCents(billingSummary.walletReservedCents)}</strong> reserviert
                      {billingSummary.billingCountry ? ` · Steuerland ${billingSummary.billingCountry}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={`/api/brand/campaigns/${encodeURIComponent(campaign.publicId)}/cost-summary.pdf`}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-button bg-[#06458F] px-3.5 text-xs font-semibold text-white hover:bg-[#053673]"
                    >
                      <Download size={14} aria-hidden="true" />
                      Kostenaufstellung (PDF)
                    </a>
                    <button
                      type="button"
                      onClick={copyAccountingSummary}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-button border border-[#DCE2EA] bg-white px-3.5 text-xs font-semibold text-[#202124] hover:border-[#06458F] hover:text-[#06458F]"
                    >
                      <Copy size={13} aria-hidden="true" />
                      Für Buchhaltung kopieren
                    </button>
                  </div>
                </div>

                <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <div className="rounded-input border border-[#DCE2EA] bg-[#F5F7FA] px-3.5 py-2.5">
                    <dt className="text-xs text-[#5C6470]">{poolTitle}</dt>
                    <dd className="mt-0.5 text-base font-bold tabular-nums text-[#202124]">
                      {fmtEurCents(billingSummary.creatorPoolCapCents)}
                    </dd>
                  </div>
                  <div className="rounded-input border border-[#DCE2EA] bg-[#F5F7FA] px-3.5 py-2.5">
                    <dt className="text-xs text-[#5C6470]">{feeTitle}</dt>
                    <dd className="mt-0.5 text-base font-bold tabular-nums text-[#202124]">
                      {fmtEurCents(billingSummary.platformFeeCapCents)}
                    </dd>
                  </div>
                  <div className="rounded-input border border-[#DCE2EA] bg-[#F5F7FA] px-3.5 py-2.5">
                    <dt className="text-xs text-[#5C6470]">{isFreeBilling ? 'Budget Netto' : 'Budget Netto (Wallet)'}</dt>
                    <dd className="mt-0.5 text-base font-bold tabular-nums text-[#202124]">
                      {fmtEurCents(billingSummary.budgetCapCents)}
                    </dd>
                  </div>
                  <div className="rounded-input border border-[#DCE2EA] bg-[#F5F7FA] px-3.5 py-2.5">
                    <dt className="text-xs text-[#5C6470]">{vatShortLabel}</dt>
                    <dd className="mt-0.5 text-base font-bold tabular-nums text-[#202124]">
                      {fmtEurCents(billingSummary.vatCents)}
                    </dd>
                  </div>
                  <div className="rounded-input border border-[#06458F]/30 bg-[#EBF2FA] px-3.5 py-2.5">
                    <dt className="text-xs font-semibold text-[#06458F]">Gesamt (Brutto)</dt>
                    <dd className="mt-0.5 text-base font-bold tabular-nums text-[#06458F]">
                      {fmtEurCents(billingSummary.grossTotalCents)}
                    </dd>
                  </div>
                </dl>

                {campaign.status === 'draft' && !reservation && (
                  <form
                    onSubmit={handleDraftBudgetSave}
                    className="mt-4 flex flex-wrap items-end gap-2.5 border-t border-[#EAEFF5] pt-3.5"
                  >
                    <label className="text-xs font-medium text-[#5C6470]">
                      <span className="mb-1 block">
                        {isFreeBilling
                          ? 'Geplantes Netto-Budget im Entwurf anpassen (€, 0 % Gebühr)'
                          : `Netto-Budget im Entwurf anpassen (€, inkl. ${feePct} % Gebühr)`}
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={1000000}
                        step={1}
                        value={draftBudgetInput}
                        onChange={(e) => setDraftBudgetInput(e.target.value)}
                        className="min-h-[38px] w-40 rounded-input border border-[#DCE2EA] bg-white px-3 text-sm font-semibold tabular-nums text-[#202124] outline-none focus:border-[#06458F]"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={busyId === 'campaign'}
                      className="min-h-[38px] rounded-button border border-[#06458F] bg-white px-3.5 text-xs font-semibold text-[#06458F] hover:bg-[#EBF2FA] disabled:opacity-50"
                    >
                      {busyId === 'campaign' ? 'Speichere …' : 'Budget aktualisieren'}
                    </button>
                    {!isFreeBilling && (
                      <span className="text-xs text-[#5C6470]">
                        Tipp: Für 1.500 € vollen Creator-Pool bei 15 % Gebühr beträgt das Netto-Budget 1.765 € (2.100,35 € brutto).
                      </span>
                    )}
                  </form>
                )}

                {isFreeBilling ? (
                  <p className="mt-3 text-xs text-[#5C6470]">
                    Keine Vorab-Zahlung an UGC VZ erforderlich: Bei reinen Festpreis-Videokampagnen ohne Affiliate erfolgt die Bezahlung direkt zwischen dir und dem Creator (0 % UGC VZ Plattformgebühr).
                  </p>
                ) : billingSummary.settledInvoices.length > 0 ? (
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#EAEFF5] pt-3.5 text-xs text-[#5C6470]">
                    <span className="font-semibold text-[#202124]">Bezahlte Wallet-Rechnungen (PDF):</span>
                    {billingSummary.settledInvoices.map((inv) => (
                      <a
                        key={inv.id}
                        href={`/api/brand/invoices/${encodeURIComponent(inv.id)}/pdf`}
                        className="inline-flex items-center gap-1 rounded-full border border-[#DCE2EA] bg-[#F5F7FA] px-3 py-1 font-semibold tabular-nums text-[#06458F] hover:border-[#06458F] hover:bg-[#EBF2FA]"
                      >
                        <Download size={12} aria-hidden="true" />
                        {inv.invoiceNumber} · {fmtEurCents(inv.amountCents)} netto ({fmtEurCents(inv.totalChargedCents)} brutto)
                      </a>
                    ))}
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-[#5C6470]">
                    Die steuerkonforme Rechnung (<code className="font-mono">RE-…</code>) wird automatisch erzeugt, sobald das Guthaben für dieses Konto eingebucht bzw. aufgeladen wurde.
                  </p>
                )}
              </section>
            );
          })()}

          {(campaign.description || campaign.briefingChecklist.length > 0 || campaign.requiredMention || campaign.requiredHashtags) && (
            <div className="mt-4 space-y-3 rounded-card border border-[#DCE2EA] bg-[#F5F7FA] p-4 text-sm leading-6 text-[#5C6470]">
              {campaign.description && <p className="whitespace-pre-line">{campaign.description}</p>}
              {(campaign.requiredMention || campaign.requiredHashtags) && (
                <div className="flex flex-wrap gap-2 text-xs">
                  {campaign.requiredMention && (
                    <span className="rounded-full bg-white px-3 py-1 font-semibold text-[#202124]">Pflicht-Tag: {campaign.requiredMention}</span>
                  )}
                  {campaign.requiredHashtags && (
                    <span className="rounded-full bg-white px-3 py-1 font-semibold text-[#202124]">Hashtags: {campaign.requiredHashtags}</span>
                  )}
                </div>
              )}
              {campaign.briefingChecklist.length > 0 && (
                <div>
                  <p className="text-xs font-bold text-[#202124]">Briefing-Checkliste für die Beitragsprüfung</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-[#202124]">
                    {campaign.briefingChecklist.map((point) => (
                      <li key={point}>{point}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Budget-Limit & Fortschritt */}
        {campaign.totalBudgetEur && campaign.totalBudgetEur > 0 && (
          <div
            className={`rounded-card border p-5 ${
              report.capReached
                ? 'border-[#F2072A]/40 bg-[#F2072A]/5'
                : (report.budgetUtilizationPct ?? 0) >= 80
                  ? 'border-amber-300 bg-amber-50/80'
                  : 'border-[#06458F]/20 bg-[#F5F7FA]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-[#06458F]">
                  {campaign.budgetPerVideoEur && campaign.tkpEurCents
                    ? `Hybrid-Budget · ${campaign.budgetPerVideoEur} € Basis + ${(campaign.tkpEurCents / 100).toFixed(2).replace('.', ',')} € / 1.000 Views`
                    : campaign.tkpEurCents
                      ? `Performance-Budget · ${(campaign.tkpEurCents / 100).toFixed(2).replace('.', ',')} € / 1.000 Views`
                      : campaign.budgetPerVideoEur
                        ? `Kampagnenbudget-Limit · ${campaign.budgetPerVideoEur} € / Video`
                        : 'Kampagnen-Budget-Limit'}
                </p>
                <p className="mt-1 text-lg font-extrabold text-[#202124]">
                  {report.cappedPayoutEur.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €{' '}
                  <span className="text-sm font-medium text-[#5C6470]">
                    von {campaign.totalBudgetEur.toLocaleString('de-DE')} € ({Math.min(100, report.budgetUtilizationPct ?? 0).toFixed(1).replace('.', ',')} %)
                  </span>
                </p>
              </div>
              <div className="text-xs sm:text-right">
                {report.capReached ? (
                  <span className="inline-flex rounded-full bg-[#F2072A] px-3 py-1 font-bold text-white">
                    Budget-Limit erreicht · Kampagne pausierbar
                  </span>
                ) : (report.budgetUtilizationPct ?? 0) >= 80 ? (
                  <div className="space-y-0.5">
                    <span className="inline-flex rounded-full bg-amber-600 px-3 py-1 font-bold text-white">
                      Über 80 % Budget ausgeschöpft
                    </span>
                    <p className="font-bold text-amber-900">
                      Restbudget: {(report.remainingBudgetEur ?? 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
                    </p>
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    <p className="font-bold text-emerald-800">
                      Restbudget: {(report.remainingBudgetEur ?? 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
                    </p>
                    {report.viewsUntilCap !== null && (
                      <p className="text-[#5C6470]">
                        Noch ca. {report.viewsUntilCap.toLocaleString('de-DE')} Views im Budget (max. {(report.maxCapViews ?? 0).toLocaleString('de-DE')})
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
            <BudgetBar
              usedPercent={report.budgetUtilizationPct ?? 0}
              label="Budget der Kampagne"
              neutral={campaign.status === 'completed'}
              className="mt-4"
            />
          </div>
        )}

        {/* Kennzahlen; das Budget steht bei gesetzter Obergrenze im Balken darueber */}
        <div className={`grid grid-cols-2 gap-3 sm:gap-4 ${campaign.totalBudgetEur ? 'lg:grid-cols-4' : 'lg:grid-cols-5'}`}>
          {!campaign.totalBudgetEur && (
          <div className="rounded-card border border-[#DCE2EA] bg-[#F5F7FA] p-4">
            <p className="text-xs font-semibold text-[#5C6470]">Budget-Status</p>
            <p className="mt-1 text-xl font-extrabold text-[#202124]">
              {report.cappedPayoutEur.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
            </p>
            <p className="mt-0.5 text-xs text-[#5C6470]">
              {campaign.totalBudgetEur ? `von ${campaign.totalBudgetEur.toLocaleString('de-DE')} € Limit` : 'Offenes Budget'}
            </p>
          </div>
          )}
          <div className="rounded-card border border-[#DCE2EA] bg-[#F5F7FA] p-4">
            <p className="text-xs font-semibold text-[#5C6470]">Geprüfte Views</p>
            <p className="mt-1 text-xl font-extrabold text-[#06458F]">{report.approvedViews.toLocaleString('de-DE')}</p>
            <p className="mt-0.5 text-xs text-[#5C6470]">Gesamt: {report.totalViews.toLocaleString('de-DE')}</p>
          </div>
          <div className="rounded-card border border-[#DCE2EA] bg-[#F5F7FA] p-4">
            <p className="text-xs font-semibold text-[#5C6470]">Beiträge</p>
            <p className="mt-1 text-xl font-extrabold text-[#202124]">{report.totalSubmissions}</p>
            <p className="mt-0.5 text-xs text-[#5C6470]">
              {report.approvedSubmissions} frei · {submissions.filter((s) => s.status === 'submitted').length} in Prüfung
            </p>
          </div>
          <div className="rounded-card border border-[#DCE2EA] bg-[#F5F7FA] p-4">
            <p className="text-xs font-semibold text-[#5C6470]">{hasAffiliate ? 'Affiliate-Klicks' : 'Effektiver TKP'}</p>
            <p className="mt-1 text-xl font-extrabold text-[#202124]">
              {hasAffiliate
                ? totalAffiliateClicks.toLocaleString('de-DE')
                : report.effectiveCpmEur !== null
                  ? `${report.effectiveCpmEur.toFixed(2).replace('.', ',')} €`
                  : '-'}
            </p>
            <p className="mt-0.5 text-xs text-[#5C6470]">
              {hasAffiliate ? affiliateRateLabel : `Ø ER: ${report.engagementRatePct.toFixed(2).replace('.', ',')} %`}
            </p>
          </div>
          <div className="rounded-card border border-[#DCE2EA] bg-[#F5F7FA] p-4">
            <p className="text-xs font-semibold text-[#5C6470]">Aktive Creator</p>
            <p className="mt-1 text-xl font-extrabold text-emerald-700">{campaign.counts.selected}</p>
            <p className="mt-0.5 text-xs text-[#5C6470]">{applications.length} im Funnel</p>
          </div>
        </div>

        {/* Tabs */}
        <div className="-mx-4 flex gap-2 overflow-x-auto border-b border-[#DCE2EA] px-4 pb-3 sm:mx-0 sm:px-0" role="tablist">
          {[
            { id: 'creators', label: `Creator & Bewerbungen (${applications.length})`, Icon: Users },
            { id: 'submissions', label: `Content & Freigabe (${submissions.length})`, Icon: Film },
            ...(hasAffiliate ? [{ id: 'affiliate', label: `Affiliate & Kickbacks`, Icon: Coins }] : []),
            { id: 'report', label: 'Performance-Reporting', Icon: BarChart3 },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id as typeof tab)}
              className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-button px-4 text-sm font-semibold transition-colors ${
                tab === id
                  ? 'bg-[#06458F] text-white'
                  : 'bg-[#F5F7FA] text-[#5C6470] hover:text-[#202124]'
              }`}
            >
              <Icon size={15} /> {label}
            </button>
          ))}
        </div>

        {/* TAB 1: CREATOR & BEWERBUNGEN */}
        {tab === 'creators' && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-[#5C6470]">
                Eingeladene Creator &amp; Bewerbungen aus dem UGC VZ Verzeichnis. Alle Status-Updates, Videofreigaben und Auszahlungen laufen direkt über dein Marken-Konto.
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowCreatorSearch((v) => !v)}
                  aria-expanded={showCreatorSearch}
                  className={`inline-flex min-h-[44px] items-center gap-2 rounded-button px-4 text-sm font-semibold transition-colors ${
                    showCreatorSearch
                      ? 'border border-[#06458F] bg-[#EBF2FA] text-[#06458F]'
                      : 'bg-[#06458F] text-white hover:bg-[#053673]'
                  }`}
                >
                  {showCreatorSearch ? <X size={14} /> : <Search size={14} />}
                  {showCreatorSearch ? 'Creator-Suche schließen' : 'Creator suchen & einladen'}
                </button>
                <Link
                  href="/brands/ugc-creator-finden"
                  className="text-xs font-semibold text-[#06458F] underline underline-offset-2"
                >
                  Pool-Seite ↗
                </Link>
              </div>
            </div>

            {showCreatorSearch && (
              <div className="rounded-card border border-[#06458F]/25 bg-[#F5F7FA] p-4 sm:p-6">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-[#06458F]">
                      Direkt-Einladung in diese Kampagne
                    </p>
                    <p className="text-xs text-[#5C6470]">
                      Wähle passende Profile aus und lade sie per Klick direkt in „{campaign.title}“ ein.
                    </p>
                  </div>
                </div>
                <div className="rounded-card border border-[#DCE2EA] bg-white p-4 sm:p-5">
                  <SearchBox
                    initialQuery={campaign.niche || ''}
                    showFeatured
                    hideNicheChips
                    inviteMode={{
                      campaignPublicId: campaign.publicId,
                      campaignTitle: campaign.title,
                      brandName: campaign.brandDisplayName,
                      compensationSummary:
                        campaign.budgetPerVideoEur && campaign.budgetPerVideoEur > 0 && campaign.tkpEurCents && campaign.tkpEurCents > 0
                          ? `${campaign.budgetPerVideoEur.toLocaleString('de-DE')} € Basis + ${(campaign.tkpEurCents / 100).toFixed(2).replace('.', ',')} € / 1.000 Views`
                          : campaign.tkpEurCents && campaign.tkpEurCents > 0
                            ? `${(campaign.tkpEurCents / 100).toFixed(2).replace('.', ',')} € / 1.000 Views`
                            : campaign.compensationModel === 'retainer' && campaign.retainerMonthlyEur
                              ? `${campaign.retainerMonthlyEur.toLocaleString('de-DE')} € / Monat`
                              : campaign.budgetPerVideoEur && campaign.budgetPerVideoEur > 0
                                ? `${campaign.budgetPerVideoEur.toLocaleString('de-DE')} € / Video`
                                : COMP_MODEL_BADGE[campaign.compensationModel] || campaign.compensationModel,
                      deliverables: campaign.deliverables,
                      maxPayoutPerCreatorEur: campaign.maxPayoutPerCreatorCents
                        ? Math.round(campaign.maxPayoutPerCreatorCents / 100)
                        : null,
                      deadline: campaign.deadline,
                      alreadyInvitedCreatorIds: applications.map((a) => a.creatorPublicId),
                      onInvited: () => {
                        void reload();
                      },
                    }}
                  />
                </div>
              </div>
            )}

            {applications.length === 0 ? (
              <div className="rounded-card border border-[#DCE2EA] bg-[#F5F7FA] p-8 text-center text-sm text-[#5C6470]">
                <p>
                  Noch keine Creator in dieser Kampagne.
                  {campaign.visibility === 'open'
                    ? ' Deine Ausschreibung ist live im Creator-Konto sichtbar. Bewerbungen erscheinen automatisch hier.'
                    : ' Stelle die Kampagne auf „Offen ausschreiben“ oder lade Creator über die Suche ein.'}
                </p>
                {!showCreatorSearch && (
                  <button
                    type="button"
                    onClick={() => setShowCreatorSearch(true)}
                    className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-card bg-[#06458F] px-5 text-xs font-bold text-white hover:bg-[#053673]"
                  >
                    <Search size={14} /> Jetzt Creator suchen &amp; einladen
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {applications.map((app) => {
                  const badge = APP_STATUS_LABEL[app.status];
                  const isConnectedInPortal = ['applied', 'shortlisted', 'selected', 'delivered', 'approved'].includes(app.status);
                  // Erneutes Auswaehlen wuerde die Mail an den Creator noch einmal ausloesen
                  const isSelected = ['selected', 'delivered', 'approved'].includes(app.status);
                  const trackingUrl = app.affiliateCode ? `https://ugc-vz.de/r/${app.affiliateCode}` : '';
                  return (
                    <article key={app.id} className="rounded-card border border-[#DCE2EA] bg-white p-5">
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-lg font-bold text-[#202124]">{app.creatorName}</h3>
                            {app.creatorCity && <span className="text-xs text-[#5C6470]">· {app.creatorCity}</span>}
                            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.tone}`}>{badge.text}</span>
                            <span className="rounded-full border border-[#DCE2EA] px-2 py-0.5 text-xs text-[#5C6470]">
                              {app.source === 'applied' ? 'Eigenbewerbung' : 'Eingeladen'}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-[#5C6470]">
                            Profil-Preis: <strong className="text-[#202124]">{app.creatorPrice}</strong>
                            {app.proposedFeeEur !== null && (
                              <> · Angebot für diese Kampagne: <strong className="text-[#06458F]">{app.proposedFeeEur.toLocaleString('de-DE')} €</strong></>
                            )}
                            {app.availabilityNote && <> · Verfügbarkeit: <strong className="text-[#202124]">{app.availabilityNote}</strong></>}
                          </p>
                          {app.creatorPitch && (
                            <p className="mt-3 rounded-button bg-[#F5F7FA] p-3 text-sm leading-6 text-[#202124]">{app.creatorPitch}</p>
                          )}

                          {(app.targetPlatforms.length > 0 || app.productChoice) && (
                            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                              {app.targetPlatforms.length > 0 && (
                                <span className="font-semibold text-[#5C6470]">Postet auf:</span>
                              )}
                              {app.targetPlatforms.map((plat) => (
                                <span
                                  key={plat}
                                  className="rounded-full bg-[#06458F]/10 px-2.5 py-0.5 font-semibold text-[#06458F]"
                                >
                                  {TARGET_PLATFORM_LABELS[plat] || plat}
                                </span>
                              ))}
                              {app.productChoice && (
                                <span className="rounded-button border border-amber-200 bg-amber-50 px-3 py-1 font-medium text-amber-950">
                                  Produkt-Wunsch: <strong>{app.productChoice}</strong>
                                </span>
                              )}
                            </div>
                          )}

                          {/* Verifizierte Social-Accounts, Portfolio & Portal-Status (kein Off-Platform-Mail-Bypass) */}
                          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                            {app.verifiedSocials.map((s, idx) => (
                              <a
                                key={`${s.url}-${idx}`}
                                href={s.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium ${
                                  s.verifiedAt
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                    : 'border-[#DCE2EA] bg-white text-[#5C6470]'
                                }`}
                              >
                                {s.verifiedAt && <ShieldCheck size={12} />}
                                {s.platform} {s.handle ? `(${s.handle})` : ''}
                                {s.verifiedAt ? ' · Verifiziert' : ''}
                              </a>
                            ))}
                            {app.creatorPortfolio.map((url, idx) => (
                              <a
                                key={`${url}-${idx}`}
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-full border border-[#DCE2EA] px-2.5 py-1 font-semibold text-[#06458F] hover:border-[#06458F]"
                              >
                                Arbeitsprobe {idx + 1} <ExternalLink size={11} />
                              </a>
                            ))}
                            {isConnectedInPortal && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[#06458F]/20 bg-[#06458F]/5 px-2.5 py-1 font-semibold text-[#06458F]">
                                <Lock size={11} /> Über Portal verbunden
                              </span>
                            )}
                          </div>

                          {/* Persönlicher Affiliate-Code & Tracking-Link */}
                          {app.affiliateCode && (
                            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-button border border-[#06458F]/20 bg-[#F5F7FA] px-3 py-2 text-xs">
                              <span className="font-semibold text-[#202124]">
                                Affiliate-Code: <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[#06458F]">{app.affiliateCode}</code>
                              </span>
                              <span className="text-[#5C6470]">·</span>
                              <button
                                type="button"
                                onClick={() => copyText(trackingUrl, 'Tracking-Link')}
                                className="inline-flex items-center gap-1 font-semibold text-[#06458F] hover:underline"
                              >
                                <Link2 size={12} /> {trackingUrl} <Copy size={11} />
                              </button>
                              <span className="ml-auto rounded-full bg-white px-2.5 py-0.5 font-bold text-[#202124]">
                                {(app.affiliateClicks ?? 0).toLocaleString('de-DE')} Klicks
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-2 sm:shrink-0">
                          {!isSelected && app.status !== 'shortlisted' && (
                            <button
                              type="button"
                              disabled={busyId === app.id}
                              onClick={() => updateApplication(app.id, 'shortlisted')}
                              className="min-h-[44px] flex-1 rounded-button px-4 py-2 text-sm font-semibold disabled:opacity-50 sm:flex-none border border-[#DCE2EA] text-[#202124] hover:border-[#06458F]"
                            >
                              Shortlist
                            </button>
                          )}
                          {!isSelected && (
                            <button
                              type="button"
                              disabled={busyId === app.id || campaign.status === 'draft'}
                              title={
                                campaign.status === 'draft'
                                  ? isFreeDirectFixed
                                    ? 'Erst nach Aktivierung der Kampagne oben möglich (0 € Gebühr)'
                                    : 'Erst nach Budget-Reservierung und Aktivierung der Kampagne möglich'
                                  : undefined
                              }
                              onClick={() => updateApplication(app.id, 'selected')}
                              className="min-h-[44px] flex-1 rounded-button px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-45 sm:flex-none order-first bg-[#06458F] text-white hover:bg-[#053673] sm:order-none"
                            >
                              {campaign.status === 'draft' ? 'Auswählen (nach Aktivierung)' : 'Auswählen'}
                            </button>
                          )}
                          {app.status !== 'declined' && (
                            <button
                              type="button"
                              disabled={busyId === app.id}
                              onClick={() => updateApplication(app.id, 'declined')}
                              className="min-h-[44px] flex-1 rounded-button px-4 py-2 text-sm font-semibold disabled:opacity-50 sm:flex-none border border-[#DCE2EA] text-[#5C6470] hover:border-[#F2072A] hover:text-[#D10523]"
                            >
                              Ablehnen
                            </button>
                          )}
                        </div>
                      </div>
                      {campaign.status === 'draft' ? (
                        <p className="mt-4 flex items-center gap-1.5 border-t border-[#DCE2EA] pt-3 text-xs text-[#5C6470]">
                          <Lock size={12} aria-hidden="true" />
                          {isFreeDirectFixed
                            ? 'Vorgemerkt: Einladung, Auswahl und Portal-Chat starten, sobald du die Kampagne oben mit 0 € Gebühr aktiviert hast.'
                            : 'Vorgemerkt: Einladung, Auswahl und Portal-Chat starten erst, sobald das Kampagnen-Budget oben reserviert wurde.'}
                        </p>
                      ) : (
                        <BrandPortalMessageDrawer
                          campaignPublicId={campaign.publicId}
                          applicationId={app.id}
                          creatorName={app.creatorName}
                        />
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 2: CONTENT & FREIGABE */}
        {tab === 'submissions' && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-[#5C6470]">
                {isFreeDirectFixed && !reservation
                  ? 'Prüfe eingereichte Videos deiner ausgewählten Creator und gib sie direkt frei. Bei reinen Festpreis-Videokampagnen ohne Affiliate erfolgt die Abrechnung direkt zwischen dir und dem Creator (0 % Plattformgebühr).'
                  : campaign.compensationModel === 'fixed' || campaign.compensationModel === 'hybrid'
                    ? 'Prüfe eingereichte Videos deiner ausgewählten Creator. Mit Klick auf „Freigeben & Honorar auszahlen“ wird das Fixpreis-Honorar direkt aus deinem Guthaben im Creator-Konto gutgeschrieben (0 % Gebühr für Creator).'
                    : 'Eingereichte TikTok-, Instagram-Reels- oder YouTube-Links deiner ausgewählten Creator. Prüfe Clips, gib sie frei und pflege aktuelle Performance-Metriken für dein Reporting.'}
              </p>
              <Link href="/brand#wallet" className="text-xs font-bold text-[#06458F] underline">
                Guthaben verwalten
              </Link>
            </div>
            {submissions.length === 0 ? (
              <div className="rounded-card border border-[#DCE2EA] bg-[#F5F7FA] p-8 text-center text-sm text-[#5C6470]">
                Noch keine Clips eingereicht. Sobald du Creator ausgewählt hast, können diese ihre Video-URLs direkt über ihr UGC VZ Konto einreichen.
              </div>
            ) : (
              <div className="space-y-4">
                {submissions.map((sub) => {
                  const matchingApp = applications.find((a) => a.id === sub.applicationId);
                  return (
                    <SubmissionTrackerRow
                      key={sub.id}
                      campaignPublicId={campaign.publicId}
                      tkpEurCents={campaign.tkpEurCents}
                      budgetPerVideoEur={campaign.budgetPerVideoEur}
                      proposedFeeEur={matchingApp?.proposedFeeEur ?? null}
                      compensationModel={campaign.compensationModel}
                      isDirectFreeFixed={isFreeDirectFixed && !reservation}
                      sub={sub}
                      onUpdated={reload}
                    />
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 3 (OPTIONAL): AFFILIATE & KICKBACKS */}
        {tab === 'affiliate' && hasAffiliate && (
          <section className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-card border border-[#06458F]/20 bg-[#F5F7FA] p-5">
                <p className="text-xs font-bold text-[#06458F]">Kickback-Modell</p>
                <p className="mt-1 text-2xl font-extrabold text-[#202124]">{affiliateRateLabel}</p>
                <p className="mt-1 text-xs text-[#5C6470]">
                  {campaign.affiliateTargetUrl ? `Ziel-URL: ${campaign.affiliateTargetUrl}` : 'Tracking über persönlichen Creator-Code'}
                </p>
              </div>
              <div className="rounded-card border border-[#DCE2EA] bg-white p-5">
                <p className="text-xs font-bold text-[#5C6470]">Klicks über /r/CODE</p>
                <p className="mt-1 text-2xl font-extrabold text-[#06458F]">{totalAffiliateClicks.toLocaleString('de-DE')}</p>
                <p className="mt-1 text-xs text-[#5C6470]">
                  {applications.filter((a) => Boolean(a.affiliateCode)).length} aktive Creator-Links
                </p>
              </div>
              <div className="rounded-card border border-[#DCE2EA] bg-white p-5">
                <p className="text-xs font-bold text-[#5C6470]">Freigegebene Kickbacks</p>
                <p className="mt-1 text-2xl font-extrabold text-emerald-700">
                  {(totalAffiliateCommissionCents / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
                </p>
                <p className="mt-1 text-xs text-[#5C6470]">
                  {affiliateState.conversions.filter((c) => c.status === 'approved').length} bestätigte Sales (0 % Creator-Gebühr)
                </p>
              </div>
            </div>

            {/* Aktive Creator-Codes & Tracking-Links */}
            <div className="rounded-card border border-[#DCE2EA] bg-white p-6">
              <h2 className="text-base font-bold text-[#202124]">Persönliche Creator-Codes &amp; Tracking-Links</h2>
              <p className="mt-1 text-xs text-[#5C6470]">
                Jeder ausgewählte Creator erhält automatisch seinen eigenen Kurzlink mit UTM-Parametern. Klicks werden in Echtzeit gezählt.
              </p>
              {affiliateEligibleApps.length === 0 ? (
                <p className="mt-4 rounded-button bg-[#F5F7FA] p-4 text-xs text-[#5C6470]">
                  Wähle zuerst Creator im Tab „Creator &amp; Bewerbungen“ aus, damit persönliche Affiliate-Codes erzeugt werden.
                </p>
              ) : (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {affiliateEligibleApps.map((app) => {
                    const link = app.affiliateCode ? `https://ugc-vz.de/r/${app.affiliateCode}` : '';
                    return (
                      <div key={app.id} className="flex items-center justify-between gap-3 rounded-button border border-[#DCE2EA] bg-[#F5F7FA] px-4 py-3 text-xs">
                        <div className="min-w-0">
                          <p className="font-bold text-[#202124]">{app.creatorName}</p>
                          {app.affiliateCode ? (
                            <p className="mt-0.5 truncate font-mono text-[#06458F]">{app.affiliateCode} · {link}</p>
                          ) : (
                            <p className="mt-0.5 text-[#5C6470]">Code wird bei nächster Auswahl erzeugt</p>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="rounded-full bg-white px-2.5 py-1 font-bold text-[#202124]">
                            {(app.affiliateClicks ?? 0).toLocaleString('de-DE')} Klicks
                          </span>
                          {link && (
                            <button
                              type="button"
                              onClick={() => copyText(link, 'Affiliate-Link')}
                              className="rounded-button border border-[#DCE2EA] bg-white p-1.5 text-[#06458F] hover:border-[#06458F]"
                              title="Tracking-Link kopieren"
                            >
                              <Copy size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Bestätigten Sale verbuchen & sofort auszahlen */}
            <form onSubmit={handleRecordAffiliateSale} className="rounded-card border border-[#06458F]/25 bg-[#F5F7FA] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[#202124]">Bestätigten Sale verbuchen &amp; Kickback freigeben</h2>
                  <p className="mt-0.5 text-xs text-[#5C6470]">
                    Der Kickback wird direkt aus dem Kampagnenbudget oder deinem Guthaben an den Creator gutgeschrieben (Creator wird per E-Mail benachrichtigt).
                  </p>
                </div>
                <Link href="/brand#brand-wallet-title" className="text-xs font-bold text-[#06458F] underline">
                  Guthaben aufladen
                </Link>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-[#202124]">Creator / Code *</span>
                  <select
                    value={saleAppId}
                    onChange={(e) => setSaleAppId(e.target.value)}
                    required
                    className="w-full rounded-button border border-[#DCE2EA] bg-white px-3 py-2 text-xs font-semibold text-[#202124]"
                  >
                    <option value="">Creator wählen ...</option>
                    {affiliateEligibleApps.map((app) => (
                      <option key={app.id} value={app.id}>
                        {app.creatorName} {app.affiliateCode ? `(${app.affiliateCode})` : ''}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-[#202124]">Bestellnummer (optional)</span>
                  <input
                    type="text"
                    maxLength={120}
                    value={saleOrderRef}
                    onChange={(e) => setSaleOrderRef(e.target.value)}
                    placeholder="z. B. ORD-10482"
                    className="w-full rounded-button border border-[#DCE2EA] bg-white px-3 py-2 text-xs text-[#202124]"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-[#202124]">Bestellwert netto (€)</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={saleOrderAmountEur}
                    onChange={(e) => setSaleOrderAmountEur(e.target.value)}
                    placeholder="z. B. 89.90"
                    className="w-full rounded-button border border-[#DCE2EA] bg-white px-3 py-2 text-xs text-[#202124]"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-[#202124]">
                    Kickback (€, leer = auto)
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={saleOverrideCommissionEur}
                    onChange={(e) => setSaleOverrideCommissionEur(e.target.value)}
                    placeholder={previewKickbackEur > 0 ? `${previewKickbackEur.toFixed(2)}` : 'auto'}
                    className="w-full rounded-button border border-[#DCE2EA] bg-white px-3 py-2 text-xs text-[#202124]"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  type="text"
                  maxLength={280}
                  value={saleNote}
                  onChange={(e) => setSaleNote(e.target.value)}
                  placeholder="Optionaler Vermerk (z. B. Retourenfrist abgelaufen)"
                  className="min-w-[240px] flex-1 rounded-button border border-[#DCE2EA] bg-white px-3 py-2 text-xs text-[#202124]"
                />
                <button
                  type="submit"
                  disabled={savingSale || affiliateEligibleApps.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-button bg-[#06458F] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#053673] disabled:opacity-50"
                >
                  <Plus size={14} />
                  {savingSale
                    ? 'Wird verbucht ...'
                    : previewKickbackEur > 0
                      ? `Sale verbuchen & ${previewKickbackEur.toFixed(2).replace('.', ',')} € gutschreiben`
                      : 'Sale verbuchen & Kickback auszahlen'}
                </button>
              </div>
            </form>

            {/* Verbuchte Sales Tabelle */}
            <div className="rounded-card border border-[#DCE2EA] bg-white p-6">
              <h2 className="text-base font-bold text-[#202124]">Erfasste Affiliate-Conversions ({affiliateState.conversions.length})</h2>
              {affiliateState.loading ? (
                <p className="mt-4 text-xs text-[#5C6470]">Lade Affiliate-Daten ...</p>
              ) : affiliateState.conversions.length === 0 ? (
                <p className="mt-4 text-xs text-[#5C6470]">Noch keine Sales verbucht. Erfasse bestätigte Bestellungen oben manuell oder per Shop-Webhook.</p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#DCE2EA] uppercase text-[#5C6470]">
                        <th className="py-2 pr-4">Creator</th>
                        <th className="py-2 pr-4">Code</th>
                        <th className="py-2 pr-4">Bestell-Nr.</th>
                        <th className="py-2 pr-4">Bestellwert</th>
                        <th className="py-2 pr-4">Kickback</th>
                        <th className="py-2 pr-4">Quelle</th>
                        <th className="py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DCE2EA]">
                      {affiliateState.conversions.map((c) => (
                        <tr key={c.id}>
                          <td className="py-2.5 pr-4 font-semibold text-[#202124]">{c.creatorName}</td>
                          <td className="py-2.5 pr-4 font-mono text-[#06458F]">{c.affiliateCode || '-'}</td>
                          <td className="py-2.5 pr-4 text-[#5C6470]">{c.externalOrderRef || '-'}</td>
                          <td className="py-2.5 pr-4 text-[#5C6470]">
                            {(c.orderAmountCents / 100).toLocaleString('de-DE', { minimumFractionDigits: 2 })} €
                          </td>
                          <td className="py-2.5 pr-4 font-bold text-emerald-700">
                            {(c.commissionCents / 100).toLocaleString('de-DE', { minimumFractionDigits: 2 })} €
                          </td>
                          <td className="py-2.5 pr-4 uppercase text-[#5C6470]">{c.source}</td>
                          <td className="py-2.5">
                            <span
                              className={`rounded-full px-2 py-0.5 font-semibold ${
                                c.status === 'approved'
                                  ? 'bg-emerald-50 text-emerald-800'
                                  : c.status === 'rejected'
                                    ? 'bg-[#F2072A]/10 text-[#D10523]'
                                    : 'bg-amber-50 text-amber-800'
                              }`}
                            >
                              {c.status === 'approved' ? 'Ausgezahlt' : c.status === 'rejected' ? 'Abgelehnt' : 'Offen'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Shop-Webhook Integration */}
            <div className="rounded-card border border-[#DCE2EA] bg-[#F5F7FA] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#202124]">Shop-Webhook (Shopify, Shopware, WooCommerce, Custom)</h3>
                  <p className="text-xs text-[#5C6470]">
                    Optional für automatische Sale-Übermittlung direkt aus deinem Shop nach Ablauf der Retourenfrist.
                  </p>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 text-xs">
                <div className="rounded-button border border-[#DCE2EA] bg-white p-3">
                  <span className="block font-semibold text-[#5C6470]">POST Endpoint</span>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <code className="truncate font-mono text-[#06458F]">
                      https://ugc-vz.de/api/webhooks/affiliate/{campaign.publicId}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyText(`https://ugc-vz.de/api/webhooks/affiliate/${campaign.publicId}`, 'Webhook-URL')}
                      className="shrink-0 text-[#06458F] hover:underline"
                    >
                      <Copy size={13} />
                    </button>
                  </div>
                </div>
                <div className="rounded-button border border-[#DCE2EA] bg-white p-3">
                  <span className="block font-semibold text-[#5C6470]">Header: X-UGCVZ-Affiliate-Secret</span>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <code className="truncate font-mono text-[#202124]">
                      {affiliateState.webhookSecret || 'Wird beim Laden angezeigt ...'}
                    </code>
                    {affiliateState.webhookSecret && (
                      <button
                        type="button"
                        onClick={() => copyText(affiliateState.webhookSecret, 'Webhook-Secret')}
                        className="shrink-0 text-[#06458F] hover:underline"
                      >
                        <Copy size={13} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <pre className="overflow-x-auto rounded-button bg-[#202124] p-3 text-xs text-white/90">
{`{ "affiliateCode": "MIA-8F2A", "orderRef": "ORD-10482", "orderAmountEur": 89.90, "autoApprove": true }`}
              </pre>
            </div>
          </section>
        )}

        {/* TAB 4: PERFORMANCE-REPORTING */}
        {tab === 'report' && (
          <section className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-card bg-[#06458F] p-5 text-white">
                <p className="text-xs text-white/75">Gesamtreichweite</p>
                <p className="mt-2 text-3xl font-extrabold">{report.totalViews.toLocaleString('de-DE')}</p>
                <p className="mt-1 text-xs text-white/80">{report.approvedSubmissions} von {report.totalSubmissions} Clips freigegeben</p>
              </div>
              <div className="rounded-card border border-[#DCE2EA] bg-white p-5">
                <p className="text-xs text-[#5C6470]">Engagements gesamt</p>
                <p className="mt-2 text-3xl font-extrabold text-[#202124]">{report.totalEngagements.toLocaleString('de-DE')}</p>
                <p className="mt-1 text-xs text-[#5C6470]">
                  {report.totalLikes.toLocaleString('de-DE')} Likes · {report.totalComments.toLocaleString('de-DE')} Comm. · {report.totalShares.toLocaleString('de-DE')} Shares
                </p>
              </div>
              <div className="rounded-card border border-[#DCE2EA] bg-white p-5">
                <p className="text-xs text-[#5C6470]">Ø Engagement-Rate</p>
                <p className="mt-2 text-3xl font-extrabold text-[#06458F]">{report.engagementRatePct.toFixed(2).replace('.', ',')} %</p>
                <p className="mt-1 text-xs text-[#5C6470]">(Likes + Comments + Shares) / Views</p>
              </div>
              <div className="rounded-card border border-[#DCE2EA] bg-white p-5">
                <p className="text-xs text-[#5C6470]">Auszahlung &amp; Eff. TKP</p>
                <p className="mt-2 text-3xl font-extrabold text-[#202124]">
                  {report.cappedPayoutEur.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
                </p>
                <p className="mt-1 text-xs text-[#5C6470]">
                  Eff. TKP: {report.effectiveCpmEur !== null ? `${report.effectiveCpmEur.toFixed(2).replace('.', ',')} €` : 'noch offen'}
                  {report.remainingBudgetEur !== null ? ` · Rest ${report.remainingBudgetEur.toLocaleString('de-DE')} €` : ''}
                </p>
              </div>
            </div>

            {report.byPlatform.length > 0 && (
              <div className="rounded-card border border-[#DCE2EA] bg-white p-6">
                <h2 className="text-lg font-bold text-[#202124]">Aufschlüsselung nach Plattform</h2>
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  {report.byPlatform.map((p) => (
                    <div key={p.platform} className="rounded-button bg-[#F5F7FA] p-4">
                      <p className="text-xs font-bold text-[#06458F]">{p.platform}</p>
                      <p className="mt-1 text-xl font-extrabold text-[#202124]">{p.views.toLocaleString('de-DE')} Views</p>
                      <p className="mt-0.5 text-xs text-[#5C6470]">
                        {p.submissions} Clip(s) · {p.engagements.toLocaleString('de-DE')} Engagements ({p.engagementRatePct.toFixed(2).replace('.', ',')} %)
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-card border border-[#DCE2EA] bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-[#202124]">Performance pro Creator</h2>
                <a
                  href={`/api/brand/campaigns/${encodeURIComponent(campaign.publicId)}/report.csv`}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#06458F] underline"
                >
                  <Download size={13} /> Vollständigen CSV-Report herunterladen
                </a>
              </div>
              {report.byCreator.length === 0 ? (
                <p className="mt-4 text-sm text-[#5C6470]">Noch keine Leistungsdaten erfasst. Pflege Views &amp; Engagements im Tab „Content &amp; Freigabe“.</p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#DCE2EA] text-xs text-[#5C6470]">
                        <th className="py-2.5 pr-4">Creator</th>
                        <th className="py-2.5 pr-4">Clips</th>
                        <th className="py-2.5 pr-4">Views</th>
                        <th className="py-2.5 pr-4">Engagements</th>
                        <th className="py-2.5 pr-4">ER %</th>
                        {campaign.tkpEurCents ? <th className="py-2.5 pr-4">TKP-Verdienst</th> : null}
                        <th className="py-2.5 pr-4">Honorar / Spend</th>
                        <th className="py-2.5">Eff. TKP</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DCE2EA]">
                      {report.byCreator.map((row) => (
                        <tr key={row.creatorPublicId}>
                          <td className="py-3 pr-4 font-semibold text-[#202124]">{row.creatorName}</td>
                          <td className="py-3 pr-4 text-[#5C6470]">{row.submissions}</td>
                          <td className="py-3 pr-4 font-bold text-[#202124]">{row.views.toLocaleString('de-DE')}</td>
                          <td className="py-3 pr-4 text-[#5C6470]">{row.engagements.toLocaleString('de-DE')}</td>
                          <td className="py-3 pr-4 text-[#5C6470]">{row.engagementRatePct.toFixed(2).replace('.', ',')} %</td>
                          {campaign.tkpEurCents ? (
                            <td className="py-3 pr-4 font-bold text-emerald-700">
                              {row.tkpEarnedEur.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
                            </td>
                          ) : null}
                          <td className="py-3 pr-4 text-[#5C6470]">{row.spendEur.toLocaleString('de-DE')} €</td>
                          <td className="py-3 font-semibold text-[#06458F]">
                            {row.effectiveCpmEur !== null ? `${row.effectiveCpmEur.toFixed(2).replace('.', ',')} €` : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

function SubmissionTrackerRow({
  campaignPublicId,
  tkpEurCents,
  budgetPerVideoEur,
  proposedFeeEur,
  compensationModel,
  isDirectFreeFixed = false,
  sub,
  onUpdated,
}: {
  campaignPublicId: string;
  tkpEurCents: number | null;
  budgetPerVideoEur: number | null;
  proposedFeeEur?: number | null;
  compensationModel: string;
  isDirectFreeFixed?: boolean;
  sub: CampaignSubmissionView;
  onUpdated: () => Promise<void>;
}) {
  const isHybridModel = compensationModel === 'hybrid';
  const isFixedModel = compensationModel === 'fixed' || isHybridModel || compensationModel === 'retainer';
  const initialSpendEur =
    sub.spendEurCents > 0
      ? String(sub.spendEurCents / 100)
      : isHybridModel && budgetPerVideoEur
        ? String(budgetPerVideoEur)
        : isFixedModel && proposedFeeEur && proposedFeeEur > 0
          ? String(proposedFeeEur)
          : isFixedModel && budgetPerVideoEur
            ? String(budgetPerVideoEur)
            : '0';

  const [views, setViews] = useState(String(sub.views));
  const [likes, setLikes] = useState(String(sub.likes));
  const [comments, setComments] = useState(String(sub.comments));
  const [shares, setShares] = useState(String(sub.shares));
  const [spendEur, setSpendEur] = useState(initialSpendEur);
  const [autoTkp, setAutoTkp] = useState(compensationModel === 'tkp' && Boolean(tkpEurCents));
  const [checklistPassed, setChecklistPassed] = useState(Boolean(sub.checklistPassed));
  const [reviewNote, setReviewNote] = useState(sub.reviewNote || '');
  const [saving, setSaving] = useState(false);
  const [payoutBlockError, setPayoutBlockError] = useState('');

  useEffect(() => {
    if (sub.spendEurCents === 0 && isHybridModel && budgetPerVideoEur) {
      setSpendEur(String(budgetPerVideoEur));
    }
  }, [sub.spendEurCents, isHybridModel, budgetPerVideoEur]);

  const liveViews = Number(views) || 0;
  const liveBlocks = Math.floor(liveViews / 1000);
  const liveTkpPreview =
    tkpEurCents && tkpEurCents > 0
      ? calculateCountedTkpCents(liveViews, tkpEurCents) / 100
      : null;

  const badge = SUB_STATUS_LABEL[sub.status];

  const save = async (nextStatus?: SubmissionStatus) => {
    setSaving(true);
    setPayoutBlockError('');
    try {
      const releasePayout = nextStatus === 'approved' && isFixedModel && !isDirectFreeFixed;
      const res = await fetch(
        `/api/brand/campaigns/${encodeURIComponent(campaignPublicId)}/submissions/${encodeURIComponent(sub.id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(nextStatus ? { status: nextStatus } : {}),
            ...(releasePayout ? { releasePayout: true } : {}),
            views: liveViews,
            likes: Number(likes) || 0,
            comments: Number(comments) || 0,
            shares: Number(shares) || 0,
            checklistPassed: nextStatus === 'approved' ? true : checklistPassed,
            reviewNote: reviewNote.trim(),
            ...(!isHybridModel && autoTkp && tkpEurCents ? { autoCalculateTkp: true } : { spendEur: Number(spendEur) || 0 }),
          }),
        },
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        if (res.status === 402 || data.code === 'insufficient_wallet_balance') {
          setPayoutBlockError(data.error || 'Nicht genügend Guthaben im Marken-Wallet für diese Freigabe.');
        }
        throw new Error(data.error || 'Speichern fehlgeschlagen');
      }
      if (!isHybridModel && autoTkp && data.submission?.spendEurCents !== undefined) {
        setSpendEur(String(data.submission.spendEurCents / 100));
      }
      await onUpdated();
      if (data.directSettlement || (nextStatus === 'approved' && isDirectFreeFixed)) {
        toast.success('Video freigegeben! Direktabrechnung mit dem Creator (0 % Plattformgebühr).');
      } else if (data.settlement?.settledNow && data.settlement.grantedCreatorCents > 0) {
        const creditedEur = (data.settlement.grantedCreatorCents / 100).toLocaleString('de-DE', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });
        toast.success(
          isHybridModel
            ? `Video freigegeben · ${creditedEur} € Basis-Honorar gutgeschrieben! View-Bonus rechnest du danach über „Freigegebene Views abrechnen“ ab.`
            : `Video freigegeben · ${creditedEur} € direkt im Creator-Guthaben gutgeschrieben!`,
        );
      } else if (data.settlementWarning) {
        toast.warning(`Video freigegeben, Auszahlung offen: ${data.settlementWarning}`);
      } else {
        toast.success('Beitragsprüfung & Metriken gespeichert (Snapshot erfasst).');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Fehler beim Speichern.');
    } finally {
      setSaving(false);
    }
  };

  const missingTopupEur = Math.max(100, Math.ceil(((Number(spendEur) || budgetPerVideoEur || 200) / 0.85)));

  return (
    <article className="space-y-4 rounded-card border border-[#DCE2EA] bg-white p-5">
      {payoutBlockError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-input border border-[#F2072A]/35 bg-[#FFF5F6] px-4 py-3 text-xs text-[#9E0B22]"
        >
          <p className="font-medium leading-5">{payoutBlockError}</p>
          <Link
            href={`/brand?topup=${missingTopupEur}&campaign=${encodeURIComponent(campaignPublicId)}#wallet`}
            className="shrink-0 rounded-button bg-[#06458F] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#053673]"
          >
            {missingTopupEur.toLocaleString('de-DE')} € im Wallet aufladen →
          </Link>
        </div>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#F5F7FA] px-2.5 py-0.5 text-xs font-bold uppercase text-[#202124]">{sub.platform}</span>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.tone}`}>{badge.text}</span>
            {sub.aiDisclosureStatus === 'human_only' && (
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                Echter Content (bestätigt)
              </span>
            )}
            {sub.aiDisclosureStatus === 'ai_assisted' && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                KI-Elemente deklariert
              </span>
            )}
            <span className="text-xs text-[#5C6470]">von <strong className="text-[#202124]">{sub.creatorName}</strong></span>
          </div>
          {sub.aiDisclosureStatus === 'ai_assisted' && sub.aiDisclosureNote && (
            <p className="mt-1.5 rounded-button border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
              <strong>KI-Offenlegung (Creator):</strong> {sub.aiDisclosureNote}
            </p>
          )}
          <h3 className="mt-1.5 text-base font-bold text-[#202124]">{sub.title}</h3>
          <a
            href={sub.contentUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 inline-flex items-center gap-1 break-all text-xs font-semibold text-[#06458F] underline"
          >
            {sub.contentUrl} <ExternalLink size={12} />
          </a>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => save('approved')}
            className="inline-flex items-center gap-1 rounded-button bg-[#06458F] min-h-[44px] px-4 py-2 text-sm font-semibold text-white hover:bg-[#053673] disabled:opacity-50"
          >
            <CheckCircle2 size={13} />
            {isDirectFreeFixed
              ? 'Video freigeben'
              : isHybridModel
                ? 'Freigeben & Basis-Honorar auszahlen'
                : isFixedModel
                  ? 'Freigeben & Honorar auszahlen'
                  : 'Freigeben (Zählt)'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => save('revision_requested')}
            className="rounded-button border border-[#DCE2EA] min-h-[44px] px-4 py-2 text-sm font-semibold text-[#202124] hover:border-amber-400 disabled:opacity-50"
          >
            Korrektur anfragen
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => save('rejected')}
            className="rounded-button border border-[#DCE2EA] min-h-[44px] px-4 py-2 text-sm font-semibold text-[#D10523] hover:border-[#F2072A] disabled:opacity-50"
          >
            Ablehnen (Zählt nicht)
          </button>
        </div>
      </div>

      <div className="grid gap-3 rounded-button border border-[#DCE2EA] bg-white p-3 sm:grid-cols-[auto_1fr] sm:items-center">
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#202124]">
          <input
            type="checkbox"
            checked={checklistPassed}
            onChange={(e) => setChecklistPassed(e.target.checked)}
            className="h-4 w-4 accent-[#06458F]"
          />
          <span>Briefing-Checkliste erfüllt (Link aktiv, Thema &amp; CTA drin)</span>
        </label>
        <input
          type="text"
          maxLength={400}
          value={reviewNote}
          onChange={(e) => setReviewNote(e.target.value)}
          placeholder="Prüfnotiz / Korrekturhinweis für den Creator (optional)"
          className="w-full rounded-button border border-[#DCE2EA] bg-[#F5F7FA] min-h-[44px] px-3 text-base text-[#202124] sm:text-sm"
        />
      </div>

      <div className="space-y-2.5 rounded-button bg-[#F5F7FA] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          {isHybridModel && liveTkpPreview !== null ? (
            <span className="font-semibold text-[#06458F]">
              Hybrid: Basis-Honorar bei Freigabe + {((tkpEurCents || 0) / 100).toFixed(2).replace('.', ',')} € / 1.000 Views on top
            </span>
          ) : liveTkpPreview !== null ? (
            <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-[#202124]">
              <input
                type="checkbox"
                checked={autoTkp}
                onChange={(e) => setAutoTkp(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#06458F]"
              />
              <span>Automatisch berechnen ({((tkpEurCents || 0) / 100).toFixed(2).replace('.', ',')} € / 1.000 Views)</span>
            </label>
          ) : (
            <span className="font-semibold text-[#5C6470]">
              {isFixedModel ? 'Fixpreis-Freigabe & Performance-Metriken' : 'Metriken & Abrechnung'}
            </span>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[#5C6470]">
              Gezählte Tausender: <strong className="text-[#202124]">{liveBlocks.toLocaleString('de-DE')}</strong>
            </span>
            {liveTkpPreview !== null && (
              <span className="font-bold text-emerald-700">
                {isHybridModel
                  ? `View-Bonus: +${liveTkpPreview.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € · Gesamt: ${((Number(spendEur) || 0) + liveTkpPreview).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
                  : `Verdienst: ${liveTkpPreview.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`}
              </span>
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            ['Views', views, setViews, false],
            ['Likes', likes, setLikes, false],
            ['Kommentare', comments, setComments, false],
            ['Shares', shares, setShares, false],
            [
              isHybridModel ? 'Basis-Honorar (€)' : isFixedModel ? 'Fixpreis-Honorar (€)' : 'Ausgaben (€)',
              !isHybridModel && autoTkp && liveTkpPreview !== null ? liveTkpPreview.toFixed(2) : spendEur,
              setSpendEur,
              !isHybridModel && autoTkp && liveTkpPreview !== null,
            ],
          ].map(([lbl, val, setter, disabled]) => (
            <label key={lbl as string} className="block">
              <span className="block text-xs font-semibold text-[#5C6470]">{lbl as string}</span>
              <input
                type="number"
                min={0}
                step={String(lbl).includes('(€)') ? '0.01' : '1'}
                disabled={Boolean(disabled)}
                value={val as string}
                onChange={(e) => (setter as (v: string) => void)(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-button border border-[#DCE2EA] bg-white px-3 text-base font-semibold sm:text-sm text-[#202124] disabled:bg-[#F5F7FA] disabled:text-[#5C6470]"
              />
            </label>
          ))}
          <button
            type="button"
            disabled={saving}
            onClick={() => save()}
            className="min-h-[44px] rounded-button bg-[#202124] px-3 text-sm font-semibold text-white hover:bg-[#06458F] disabled:opacity-50"
          >
            {saving ? '...' : 'Werte speichern'}
          </button>
        </div>
      </div>
    </article>
  );
}

interface PortalMessageItem {
  id: string;
  senderRole: 'brand' | 'creator';
  senderName: string;
  body: string;
  createdAt: string;
}

function BrandPortalMessageDrawer({
  campaignPublicId,
  applicationId,
  creatorName,
}: {
  campaignPublicId: string;
  applicationId: string;
  creatorName: string;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<PortalMessageItem[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const loadMessages = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/brand/campaigns/${encodeURIComponent(campaignPublicId)}/messages?applicationId=${encodeURIComponent(applicationId)}`,
        { cache: 'no-store' },
      );
      const data = await res.json();
      if (res.ok && data.success) {
        setMessages(Array.isArray(data.messages) ? data.messages : []);
      }
    } finally {
      setLoading(false);
    }
  }, [campaignPublicId, applicationId]);

  useEffect(() => {
    if (open) void loadMessages();
  }, [open, loadMessages]);

  const sendMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    setSending(true);
    try {
      const res = await fetch(`/api/brand/campaigns/${encodeURIComponent(campaignPublicId)}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ applicationId, body: draft.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Senden fehlgeschlagen.');
      setMessages((prev) => [...prev, data.message]);
      setDraft('');
      toast.success(`Nachricht an ${creatorName} gesendet (E-Mail-Benachrichtigung raus).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nachricht konnte nicht gesendet werden.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mt-4 border-t border-[#DCE2EA] pt-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#06458F] hover:underline"
      >
        <MessageSquare size={13} aria-hidden="true" />
        {open ? 'Portal-Nachrichten schließen' : `Direkt im Portal mit ${creatorName} schreiben`}
        {messages.length > 0 ? ` (${messages.length})` : ''}
      </button>

      {open && (
        <div className="mt-3 space-y-3 rounded-card border border-[#DCE2EA] bg-[#F5F7FA] p-4">
          <p className="text-xs text-[#5C6470]">
            Klärt Briefing, Retainer-Konditionen, Produktversand und Hooks direkt hier. {creatorName} wird automatisch per E-Mail benachrichtigt.
          </p>
          {loading ? (
            <p className="text-xs text-[#5C6470]">Lade Nachrichten ...</p>
          ) : messages.length === 0 ? (
            <p className="text-xs text-[#5C6470]">Noch keine Nachrichten in diesem Thread.</p>
          ) : (
            <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-button px-3 py-2 text-xs leading-5 ${
                    m.senderRole === 'brand'
                      ? 'ml-6 bg-[#06458F] text-white'
                      : 'mr-6 border border-[#DCE2EA] bg-white text-[#202124]'
                  }`}
                >
                  <div className={`flex items-center justify-between gap-2 text-xs ${m.senderRole === 'brand' ? 'text-white/75' : 'text-[#5C6470]'}`}>
                    <span className="font-bold">{m.senderName}</span>
                    <span>{new Date(m.createdAt).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
                  </div>
                  <p className="mt-1 whitespace-pre-line">{m.body}</p>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={sendMessage} className="flex flex-wrap gap-2">
            <input
              type="text"
              maxLength={2000}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={`Nachricht an ${creatorName} (z. B. Retainer-Paket, Produktwunsch, Hook-Idee) ...`}
              className="min-w-[200px] flex-1 rounded-button border border-[#DCE2EA] bg-white px-3 py-2 text-xs text-[#202124]"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              className="inline-flex items-center gap-1.5 rounded-button bg-[#06458F] min-h-[44px] px-4 py-2 text-sm font-semibold text-white hover:bg-[#053673] disabled:opacity-50"
            >
              <Send size={12} /> {sending ? '...' : 'Senden'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
