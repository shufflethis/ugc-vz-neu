'use client';

import { FormEvent, useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BadgeCheck,
  BriefcaseBusiness,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Link2,
  LogOut,
  RefreshCw,
  Send,
  Share2,
  ShieldCheck,
  Trash2,
  User,
  Wallet,
} from 'lucide-react';
import type { CreatorProfileView } from '@/app/lib/creator-profile';
import type {
  CreatorCampaignItem,
  CreatorSocialConnection,
  SubmissionStatus,
} from '@/app/lib/brand-workspace';
import type { SharedClipPayload } from '@/app/lib/creator-app-share';
import CreatorPayoutPanel from '@/app/konto/CreatorPayoutPanel';
import OtpInput from '@/app/components/auth/OtpInput';
import ResendTimer from '@/app/components/auth/ResendTimer';
import InlineError from '@/app/components/auth/InlineError';

export type CreatorAppTab = 'kampagnen' | 'auszahlung' | 'kanaele' | 'profil';

const STATUS_BADGE: Record<CreatorCampaignItem['status'], { label: string; className: string }> = {
  open: { label: 'Offen', className: 'bg-[#06458F]/10 text-[#06458F]' },
  invited: { label: 'Eingeladen', className: 'bg-amber-100 text-amber-900' },
  applied: { label: 'Beworben', className: 'bg-sky-100 text-sky-900' },
  shortlisted: { label: 'Shortlist', className: 'bg-[#06458F]/15 text-[#06458F]' },
  selected: { label: 'Ausgewählt', className: 'bg-emerald-50 text-emerald-800' },
  delivered: { label: 'Clip eingereicht', className: 'bg-emerald-50 text-emerald-800' },
  approved: { label: 'Freigegeben', className: 'bg-emerald-100 text-emerald-900' },
  declined: { label: 'Abgelehnt', className: 'bg-[#F5F7FA] text-[#5C6470]' },
};

const SUBMISSION_STATUS_LABEL: Record<SubmissionStatus, { label: string; className: string }> = {
  submitted: { label: 'Eingereicht', className: 'bg-[#06458F]/10 text-[#06458F]' },
  revision_requested: { label: 'Korrektur angefragt', className: 'bg-amber-100 text-amber-900' },
  approved: { label: 'Freigegeben', className: 'bg-emerald-50 text-emerald-800' },
  rejected: { label: 'Abgelehnt', className: 'bg-red-50 text-[#D93025]' },
};

const COMP_LABEL: Record<CreatorCampaignItem['compensationModel'], string> = {
  fixed: 'Festpreis',
  tkp: 'Pay-per-View',
  retainer: 'Retainer',
  hybrid: 'Hybrid',
  affiliate: 'Affiliate',
  barter: 'Produkt',
};

const PLATFORM_LABEL: Record<string, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram Reels',
  youtube: 'YouTube Shorts',
  linkedin: 'LinkedIn',
  tiktok_shop: 'TikTok Shop',
  files_only: 'Nur Videodateien',
  other: 'Sonstige',
};

function formatCompensation(item: CreatorCampaignItem): string {
  const parts: string[] = [];
  if (item.budgetPerVideoEur && item.tkpEurCents) {
    parts.push(`${item.budgetPerVideoEur} € Basis + ${(item.tkpEurCents / 100).toFixed(2).replace('.', ',')} € / 1.000 Views`);
  } else {
    if (item.tkpEurCents) parts.push(`${(item.tkpEurCents / 100).toFixed(2).replace('.', ',')} € / 1.000 Views`);
    if (item.budgetPerVideoEur) parts.push(`${item.budgetPerVideoEur} € / Video`);
  }
  if (item.compensationModel === 'retainer' && item.retainerMonthlyEur) {
    parts.push(`${item.retainerMonthlyEur} € / Monat`);
  }
  if (item.totalBudgetEur) parts.push(`Limit ${item.totalBudgetEur.toLocaleString('de-DE')} €`);
  return parts.length ? parts.join(' · ') : COMP_LABEL[item.compensationModel];
}

export default function CreatorAppShell({
  profile,
  initialMyCampaigns,
  initialOpenCampaigns,
  socialConnections,
  initialTab = 'kampagnen',
  sharedClip = null,
  unavailable = false,
}: {
  profile: CreatorProfileView | null;
  initialMyCampaigns: CreatorCampaignItem[];
  initialOpenCampaigns: CreatorCampaignItem[];
  socialConnections: CreatorSocialConnection[];
  initialTab?: CreatorAppTab;
  sharedClip?: SharedClipPayload | null;
  unavailable?: boolean;
}) {
  if (!profile) {
    return <AppLoginView sharedClip={sharedClip} unavailable={unavailable} />;
  }

  return (
    <AuthenticatedAppView
      profile={profile}
      initialMyCampaigns={initialMyCampaigns}
      initialOpenCampaigns={initialOpenCampaigns}
      socialConnections={socialConnections}
      initialTab={initialTab}
      sharedClip={sharedClip}
    />
  );
}

function AppLoginView({
  sharedClip,
  unavailable,
}: {
  sharedClip: SharedClipPayload | null;
  unavailable: boolean;
}) {
  const [email, setEmail] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [cooldown, setCooldown] = useState(60);
  const [resendTrigger, setResendTrigger] = useState(0);
  const [shakeKey, setShakeKey] = useState(0);

  const requestCode = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/creator/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Code konnte nicht versendet werden.');
      setOtpSent(true);
      setNotice(data.message || 'Wir haben dir deinen 6-stelligen Code per E-Mail geschickt.');
      setCooldown(Number(data.resendCooldownSec || 60));
      setResendTrigger((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Anmeldung fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async (otpValue: string) => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/creator/login/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code: otpValue, rememberMe: true }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setShakeKey((k) => k + 1);
        throw new Error(data.error || 'Code stimmt nicht oder ist abgelaufen.');
      }
      const nextUrl = sharedClip
        ? `/konto/app?shared_url=${encodeURIComponent(sharedClip.url)}${sharedClip.title ? `&shared_title=${encodeURIComponent(sharedClip.title)}` : ''}`
        : '/konto/app';
      window.location.replace(nextUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Anmeldung fehlgeschlagen.');
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-between px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-[max(32px,env(safe-area-inset-top))]">
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/web-app-manifest-192x192.png"
            alt="UGC VZ"
            width={44}
            height={44}
            className="h-11 w-11 rounded-xl border border-[#DCE2EA] bg-white shadow-sm"
          />
          <div>
            <p className="font-display text-lg font-bold leading-tight text-[#202124]">UGC VZ Creator</p>
            <p className="text-xs text-[#5C6470]">Kampagnen · Clips · Auszahlungen</p>
          </div>
        </div>

        {sharedClip && (
          <div className="rounded-xl border border-[#06458F]/25 bg-[#EBF2FA] p-3.5 text-xs text-[#06458F]">
            <p className="font-bold">Geteilter Clip wartet nach dem Login</p>
            <p className="mt-0.5 truncate">{sharedClip.url}</p>
          </div>
        )}

        {unavailable && (
          <InlineError message="Die Verbindung zur Datenbank ist gerade nicht erreichbar. Bitte versuche es gleich erneut." />
        )}

        <div className="rounded-2xl border border-[#DCE2EA] bg-white p-5 shadow-sm">
          <h1 className="font-display text-xl font-bold text-[#202124]">
            {otpSent ? '6-stelligen Code eingeben' : 'Als Creator anmelden'}
          </h1>
          <p className="mt-1 text-sm text-[#5C6470]">
            {otpSent
              ? `Gib den Code ein, den wir an ${email} gesendet haben.`
              : 'Kein Passwort nötig, wir schicken dir einen 6-stelligen Einmalcode per E-Mail.'}
          </p>

          {!otpSent ? (
            <form onSubmit={requestCode} className="mt-5 space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-[#202124]">Creator-E-Mail</span>
                <input
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@beispiel.de"
                  className="min-h-[48px] w-full rounded-xl border border-[#DCE2EA] bg-white px-4 text-base text-[#202124] outline-none focus:border-[#06458F] focus:ring-4 focus:ring-[#06458F]/10"
                />
              </label>

              {error && <InlineError message={error} />}

              <button
                type="submit"
                disabled={busy}
                className="min-h-[48px] w-full rounded-xl bg-[#06458F] px-5 text-sm font-semibold text-white transition active:scale-[0.99] disabled:opacity-50"
              >
                {busy ? 'Code wird gesendet…' : 'Anmeldecode anfordern'}
              </button>
            </form>
          ) : (
            <div className="mt-5 space-y-4">
              {notice && (
                <p className="rounded-xl bg-[#EBF2FA] px-3.5 py-2.5 text-xs leading-5 text-[#06458F]">
                  {notice}
                </p>
              )}

              <OtpInput
                value={code}
                onChange={setCode}
                onComplete={verifyCode}
                disabled={busy}
                hasError={Boolean(error)}
                shakeKey={shakeKey}
                idPrefix="app-otp"
              />

              {error && <InlineError message={error} />}

              <div className="flex items-center justify-between pt-1">
                <ResendTimer
                  initialSeconds={cooldown}
                  resetTrigger={resendTrigger}
                  onResend={() => requestCode()}
                  disabled={busy}
                />
                <button
                  type="button"
                  onClick={() => {
                    setOtpSent(false);
                    setCode('');
                    setError('');
                  }}
                  className="text-xs font-semibold text-[#06458F] underline"
                >
                  E-Mail ändern
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[#DCE2EA] bg-white p-4 text-center text-sm text-[#5C6470]">
          Noch kein UGC-VZ-Profil?{' '}
          <Link href="/creator" className="font-semibold text-[#06458F] underline">
            Kostenlos registrieren
          </Link>
        </div>
      </div>

      <footer className="mt-8 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-[#5C6470]">
        <Link href="/datenschutz" className="hover:underline">Datenschutz</Link>
        <Link href="/agb" className="hover:underline">AGB</Link>
        <Link href="/impressum" className="hover:underline">Impressum</Link>
        <Link href="/konto/loeschen?from=app" className="hover:underline">Konto löschen</Link>
      </footer>
    </div>
  );
}

function AuthenticatedAppView({
  profile,
  initialMyCampaigns,
  initialOpenCampaigns,
  socialConnections,
  initialTab,
  sharedClip,
}: {
  profile: CreatorProfileView;
  initialMyCampaigns: CreatorCampaignItem[];
  initialOpenCampaigns: CreatorCampaignItem[];
  socialConnections: CreatorSocialConnection[];
  initialTab: CreatorAppTab;
  sharedClip: SharedClipPayload | null;
}) {
  const [tab, setTab] = useState<CreatorAppTab>(initialTab);
  const [myCampaigns, setMyCampaigns] = useState<CreatorCampaignItem[]>(initialMyCampaigns);
  const [openCampaigns, setOpenCampaigns] = useState<CreatorCampaignItem[]>(initialOpenCampaigns);
  const [campaignSegment, setCampaignSegment] = useState<'mine' | 'open'>(
    initialMyCampaigns.length > 0 || sharedClip ? 'mine' : 'open',
  );
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [pendingShare, setPendingShare] = useState<SharedClipPayload | null>(sharedClip);

  const reloadCampaigns = useCallback(async () => {
    setRefreshing(true);
    setError('');
    try {
      const res = await fetch('/api/creator/campaigns', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Kampagnen konnten nicht geladen werden.');
      setMyCampaigns(data.myCampaigns || []);
      setOpenCampaigns(data.openCampaigns || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Aktualisierung fehlgeschlagen.');
    } finally {
      setRefreshing(false);
    }
  }, []);

  const submittableCampaigns = useMemo(
    () => myCampaigns.filter((c) => ['selected', 'delivered', 'approved'].includes(c.status)),
    [myCampaigns],
  );

  const revisionCount = useMemo(
    () =>
      myCampaigns.reduce(
        (acc, c) => acc + c.submissions.filter((s) => s.status === 'revision_requested').length,
        0,
      ),
    [myCampaigns],
  );

  const verifiedSocialCount = useMemo(
    () => socialConnections.filter((s) => Boolean(s.verifiedAt)).length,
    [socialConnections],
  );

  const tabHeading: Record<CreatorAppTab, string> = {
    kampagnen: 'Kampagnen',
    auszahlung: 'Auszahlung',
    kanaele: 'Kanäle',
    profil: 'Profil',
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col bg-[#F5F7FA]">
      {/* Sticky Native-like Header */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-[#DCE2EA] bg-white/95 px-4 pb-3 pt-[max(12px,env(safe-area-inset-top))] backdrop-blur">
        <div className="flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/web-app-manifest-192x192.png"
            alt=""
            width={28}
            height={28}
            className="h-7 w-7 rounded-lg border border-[#DCE2EA]"
          />
          <div>
            <p className="font-display text-base font-bold leading-tight text-[#202124]">
              {tabHeading[tab]}
            </p>
            <p className="text-[11px] text-[#5C6470]">
              {profile.stageName || profile.name} · {profile.publicId}
            </p>
          </div>
        </div>

        {tab === 'kampagnen' && (
          <button
            type="button"
            onClick={reloadCampaigns}
            disabled={refreshing}
            aria-label="Kampagnen aktualisieren"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#DCE2EA] bg-white text-[#202124] active:bg-[#F5F7FA] disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 space-y-4 px-4 pb-28 pt-4">
        {feedback && (
          <div className="flex items-start justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs font-medium text-emerald-900">
            <span className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              <span>{feedback}</span>
            </span>
            <button type="button" onClick={() => setFeedback('')} className="font-bold">×</button>
          </div>
        )}
        {error && <InlineError message={error} />}

        {tab === 'kampagnen' && (
          <div className="space-y-4">
            {pendingShare && (
              <ShareTargetQuickSubmit
                sharedClip={pendingShare}
                campaigns={submittableCampaigns}
                onDismiss={() => setPendingShare(null)}
                onSubmitted={async (msg) => {
                  setFeedback(msg);
                  setPendingShare(null);
                  await reloadCampaigns();
                }}
                onError={setError}
              />
            )}

            {revisionCount > 0 && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-950">
                {revisionCount} eingereichte{revisionCount === 1 ? 'r Clip hat' : ' Clips haben'} einen
                Korrekturhinweis der Marke.
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#E9EEF5] p-1">
              <button
                type="button"
                onClick={() => setCampaignSegment('mine')}
                className={`min-h-[40px] rounded-lg text-xs font-semibold transition ${
                  campaignSegment === 'mine'
                    ? 'bg-white text-[#06458F] shadow-sm'
                    : 'text-[#5C6470]'
                }`}
              >
                Meine ({myCampaigns.length})
              </button>
              <button
                type="button"
                onClick={() => setCampaignSegment('open')}
                className={`min-h-[40px] rounded-lg text-xs font-semibold transition ${
                  campaignSegment === 'open'
                    ? 'bg-white text-[#06458F] shadow-sm'
                    : 'text-[#5C6470]'
                }`}
              >
                Offen ({openCampaigns.length})
              </button>
            </div>

            {campaignSegment === 'mine' ? (
              myCampaigns.length === 0 ? (
                <div className="rounded-2xl border border-[#DCE2EA] bg-white p-6 text-center text-sm text-[#5C6470]">
                  <p className="font-semibold text-[#202124]">Noch keine aktiven Kampagnen</p>
                  <p className="mt-1 text-xs">
                    Schau in „Offen“ vorbei oder verbinde deine Kanäle für Brand-Einladungen.
                  </p>
                  {openCampaigns.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setCampaignSegment('open')}
                      className="mt-4 min-h-[44px] rounded-xl bg-[#06458F] px-4 text-xs font-semibold text-white"
                    >
                      Offene Kampagnen ansehen
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {myCampaigns.map((item) => (
                    <MobileCampaignCard
                      key={item.campaignPublicId}
                      item={item}
                      onUpdated={async (msg) => {
                        setFeedback(msg);
                        await reloadCampaigns();
                      }}
                      onError={setError}
                    />
                  ))}
                </div>
              )
            ) : openCampaigns.length === 0 ? (
              <div className="rounded-2xl border border-[#DCE2EA] bg-white p-6 text-center text-sm text-[#5C6470]">
                <p className="font-semibold text-[#202124]">Aktuell keine offenen Ausschreibungen</p>
                <p className="mt-1 text-xs">
                  Halte dein Profil und deine verifizierten Kanäle aktuell. Marken laden passende Creator direkt ein.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {openCampaigns.map((item) => (
                  <MobileCampaignCard
                    key={item.campaignPublicId}
                    item={item}
                    onUpdated={async (msg) => {
                      setFeedback(msg);
                      setCampaignSegment('mine');
                      await reloadCampaigns();
                    }}
                    onError={setError}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'auszahlung' && (
          <div className="space-y-3">
            <CreatorPayoutPanel />
          </div>
        )}

        {tab === 'kanaele' && (
          <div className="space-y-3">
            <div className="rounded-2xl border border-[#DCE2EA] bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#202124]">Verifizierte Kanäle</h2>
                  <p className="text-xs text-[#5C6470]">
                    {verifiedSocialCount} verifiziert · {socialConnections.length} hinterlegt
                  </p>
                </div>
                <Link
                  href="/konto#social-verify"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#06458F] px-3.5 text-xs font-semibold text-white"
                >
                  <span>Verbinden</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>

              {socialConnections.length === 0 ? (
                <p className="mt-4 rounded-xl bg-[#F5F7FA] p-3.5 text-xs text-[#5C6470]">
                  Noch keine Social-Kanäle verknüpft. Verbinde TikTok, Instagram oder YouTube über
                  „Verbinden“, damit deine Views automatisch gezählt werden.
                </p>
              ) : (
                <div className="mt-4 space-y-2">
                  {socialConnections.map((conn) => (
                    <div
                      key={conn.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#DCE2EA] bg-[#F5F7FA] px-3.5 py-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#202124]">
                          {PLATFORM_LABEL[conn.platform.toLowerCase()] || conn.platform}
                          {conn.handle ? ` · @${conn.handle.replace(/^@/, '')}` : ''}
                        </p>
                        <p className="text-xs text-[#5C6470]">
                          {conn.followers != null ? `${conn.followers.toLocaleString('de-DE')} Follower` : 'Kanal verbunden'}
                        </p>
                      </div>
                      {conn.verifiedAt ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
                          <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          Verifiziert
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-900">
                          Offen
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-[#DCE2EA] bg-white p-4 text-xs text-[#5C6470]">
              <p className="font-semibold text-[#202124]">Tipp: Clips direkt aus TikTok & Instagram teilen</p>
              <p className="mt-1 leading-5">
                Tippe in TikTok, Instagram oder YouTube auf <strong>Teilen → UGC VZ Creator</strong>.
                Der Link landet direkt im Kampagnen-Tab zum Einreichen.
              </p>
            </div>
          </div>
        )}

        {tab === 'profil' && (
          <AppProfileTab profile={profile} onFeedback={setFeedback} onError={setError} />
        )}
      </main>

      {/* Fixed Bottom Navigation */}
      <nav
        aria-label="App-Navigation"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#DCE2EA] bg-white/95 backdrop-blur"
      >
        <div className="mx-auto grid max-w-lg grid-cols-4 pb-[env(safe-area-inset-bottom)]">
          {(
            [
              { id: 'kampagnen', label: 'Kampagnen', icon: BriefcaseBusiness, badge: revisionCount },
              { id: 'auszahlung', label: 'Auszahlung', icon: Wallet, badge: 0 },
              { id: 'kanaele', label: 'Kanäle', icon: ShieldCheck, badge: 0 },
              { id: 'profil', label: 'Profil', icon: User, badge: 0 },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex min-h-[56px] flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${
                  active ? 'text-[#06458F]' : 'text-[#5C6470]'
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{item.label}</span>
                {item.badge > 0 && (
                  <span className="absolute right-4 top-2 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#D93025] px-1 text-[10px] font-bold text-white">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

function ShareTargetQuickSubmit({
  sharedClip,
  campaigns,
  onDismiss,
  onSubmitted,
  onError,
}: {
  sharedClip: SharedClipPayload;
  campaigns: CreatorCampaignItem[];
  onDismiss: () => void;
  onSubmitted: (msg: string) => Promise<void>;
  onError: (msg: string) => void;
}) {
  const [selectedPublicId, setSelectedPublicId] = useState(campaigns[0]?.campaignPublicId || '');
  const [title, setTitle] = useState(sharedClip.title || '');
  const [authenticityConfirmed, setAuthenticityConfirmed] = useState(false);
  const [containsAi, setContainsAi] = useState(false);
  const [aiNote, setAiNote] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedPublicId) return;
    setBusy(true);
    onError('');
    try {
      const res = await fetch(`/api/creator/campaigns/${encodeURIComponent(selectedPublicId)}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contentUrl: sharedClip.url,
          title: title || undefined,
          authenticityConfirmed,
          aiDisclosureStatus: containsAi ? 'ai_assisted' : 'human_only',
          aiDisclosureNote: containsAi ? aiNote : '',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Clip konnte nicht eingereicht werden.');
      await onSubmitted('Geteilter Clip wurde erfolgreich eingereicht.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Einreichen fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border-2 border-[#06458F] bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 text-[#06458F]">
          <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="text-sm font-bold">Geteilter Clip-Link</p>
        </div>
        <button type="button" onClick={onDismiss} className="text-xs font-semibold text-[#5C6470]">
          Schließen
        </button>
      </div>
      <p className="mt-1 truncate rounded-lg bg-[#F5F7FA] px-2.5 py-1.5 text-xs text-[#202124]">
        {sharedClip.url}
      </p>

      {campaigns.length === 0 ? (
        <p className="mt-3 text-xs text-[#5C6470]">
          Du bist aktuell für keine Kampagne zum Clip-Einreichen freigeschaltet. Bewirb dich zuerst
          auf eine offene Kampagne.
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="mt-3 space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#202124]">Kampagne wählen</span>
            <select
              value={selectedPublicId}
              onChange={(e) => setSelectedPublicId(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[#DCE2EA] bg-white px-3 text-sm text-[#202124]"
            >
              {campaigns.map((c) => (
                <option key={c.campaignPublicId} value={c.campaignPublicId}>
                  {c.title} ({c.brandDisplayName})
                </option>
              ))}
            </select>
          </label>

          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Kurzer Titel (optional)"
            className="min-h-[44px] w-full rounded-xl border border-[#DCE2EA] bg-white px-3 text-sm text-[#202124]"
          />

          <label className="flex items-start gap-2.5 text-xs text-[#202124]">
            <input
              type="checkbox"
              checked={authenticityConfirmed}
              onChange={(e) => setAuthenticityConfirmed(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-[#DCE2EA]"
            />
            <span>Ich bestätige, dass es sich um echten Creator-Content handelt und etwaige KI-Elemente offengelegt sind.</span>
          </label>

          <label className="flex items-center gap-2.5 text-xs text-[#5C6470]">
            <input
              type="checkbox"
              checked={containsAi}
              onChange={(e) => setContainsAi(e.target.checked)}
              className="h-4 w-4 rounded border-[#DCE2EA]"
            />
            <span>Enthält KI-Elemente (z. B. Voiceover/Schnitt)</span>
          </label>

          {containsAi && (
            <input
              type="text"
              required
              value={aiNote}
              onChange={(e) => setAiNote(e.target.value)}
              placeholder="Welche KI-Elemente wurden genutzt?"
              className="min-h-[44px] w-full rounded-xl border border-[#DCE2EA] bg-white px-3 text-sm"
            />
          )}

          <button
            type="submit"
            disabled={busy || !authenticityConfirmed}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#06458F] px-4 text-sm font-semibold text-white disabled:opacity-50"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            <span>{busy ? 'Wird eingereicht…' : 'Clip jetzt einreichen'}</span>
          </button>
        </form>
      )}
    </div>
  );
}

function MobileCampaignCard({
  item,
  onUpdated,
  onError,
}: {
  item: CreatorCampaignItem;
  onUpdated: (msg: string) => Promise<void>;
  onError: (msg: string) => void;
}) {
  const [expanded, setExpanded] = useState(
    item.submissions.some((s) => s.status === 'revision_requested'),
  );
  const [pitch, setPitch] = useState(item.creatorPitch || '');
  const [productChoice, setProductChoice] = useState(item.productChoice || '');
  const [contentUrl, setContentUrl] = useState('');
  const [clipTitle, setClipTitle] = useState('');
  const [authenticityConfirmed, setAuthenticityConfirmed] = useState(false);
  const [containsAi, setContainsAi] = useState(false);
  const [aiNote, setAiNote] = useState('');
  const [busy, setBusy] = useState(false);

  const badge = STATUS_BADGE[item.status] || STATUS_BADGE.open;
  const canApply = item.status === 'open' || item.status === 'invited';
  const canSubmit = ['selected', 'delivered', 'approved'].includes(item.status);

  const handleApply = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    onError('');
    try {
      const res = await fetch(`/api/creator/campaigns/${encodeURIComponent(item.campaignPublicId)}/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pitch,
          productChoice: productChoice || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Bewerbung fehlgeschlagen.');
      await onUpdated(item.status === 'invited' ? 'Einladung angenommen.' : 'Bewerbung abgeschickt.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Bewerbung fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitClip = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    onError('');
    try {
      const res = await fetch(`/api/creator/campaigns/${encodeURIComponent(item.campaignPublicId)}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contentUrl,
          title: clipTitle || undefined,
          authenticityConfirmed,
          aiDisclosureStatus: containsAi ? 'ai_assisted' : 'human_only',
          aiDisclosureNote: containsAi ? aiNote : '',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Einreichen fehlgeschlagen.');
      setContentUrl('');
      setClipTitle('');
      setAuthenticityConfirmed(false);
      await onUpdated('Clip wurde eingereicht.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Einreichen fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="rounded-2xl border border-[#DCE2EA] bg-white p-4 shadow-sm">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-start justify-between gap-3 text-left"
      >
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.className}`}>
              {badge.label}
            </span>
            <span className="text-[11px] font-medium text-[#5C6470]">{item.brandDisplayName}</span>
          </div>
          <h3 className="text-sm font-bold leading-snug text-[#202124]">{item.title}</h3>
          <p className="text-xs font-medium text-[#06458F]">{formatCompensation(item)}</p>
        </div>
        <span className="mt-1 shrink-0 text-[#5C6470]">
          {expanded ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
        </span>
      </button>

      {expanded && (
        <div className="mt-3 space-y-3 border-t border-[#DCE2EA] pt-3 text-xs">
          {item.description && (
            <p className="whitespace-pre-line leading-5 text-[#5C6470]">{item.description}</p>
          )}
          {item.deliverables && (
            <p className="rounded-lg bg-[#F5F7FA] px-3 py-2 text-[#202124]">
              <strong>Deliverables:</strong> {item.deliverables}
            </p>
          )}

          {item.submissions.length > 0 && (
            <div className="space-y-2">
              <p className="font-bold text-[#202124]">Eingereichte Clips ({item.submissions.length})</p>
              {item.submissions.map((sub) => {
                const subBadge = SUBMISSION_STATUS_LABEL[sub.status] || SUBMISSION_STATUS_LABEL.submitted;
                return (
                  <div key={sub.id} className="space-y-1.5 rounded-xl border border-[#DCE2EA] bg-[#F5F7FA] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-semibold text-[#202124]">{sub.title || 'Clip'}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${subBadge.className}`}>
                        {subBadge.label}
                      </span>
                    </div>
                    {sub.reviewNote && (
                      <p
                        className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                          sub.status === 'revision_requested'
                            ? 'border-amber-200 bg-amber-50 text-amber-950'
                            : sub.status === 'rejected'
                              ? 'border-red-200 bg-red-50 text-red-900'
                              : 'border-[#DCE2EA] bg-white text-[#202124]'
                        }`}
                      >
                        <strong>
                          {sub.status === 'revision_requested'
                            ? 'Korrekturhinweis: '
                            : 'Feedback: '}
                        </strong>
                        {sub.reviewNote}
                      </p>
                    )}
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#5C6470]">
                      <a
                        href={sub.contentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-w-0 items-center gap-1 text-[#06458F] underline"
                      >
                        <Link2 className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{sub.contentUrl}</span>
                      </a>
                      <span className="shrink-0 font-semibold text-[#202124]">
                        {sub.views.toLocaleString('de-DE')} Views
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {canApply && (
            <form onSubmit={handleApply} className="space-y-2.5 rounded-xl bg-[#F5F7FA] p-3">
              <p className="font-bold text-[#202124]">
                {item.status === 'invited' ? 'Einladung annehmen' : 'Auf Kampagne bewerben'}
              </p>
              <textarea
                rows={2}
                value={pitch}
                onChange={(e) => setPitch(e.target.value)}
                placeholder="Kurzer Pitch / Idee für deinen Clip (optional)"
                className="w-full rounded-xl border border-[#DCE2EA] bg-white px-3 py-2 text-xs text-[#202124]"
              />
              {item.requiresProductChoice && (
                <input
                  type="text"
                  required
                  value={productChoice}
                  onChange={(e) => setProductChoice(e.target.value)}
                  placeholder="Gewünschtes Produkt / Variante *"
                  className="min-h-[42px] w-full rounded-xl border border-[#DCE2EA] bg-white px-3 text-xs text-[#202124]"
                />
              )}
              <button
                type="submit"
                disabled={busy}
                className="min-h-[44px] w-full rounded-xl bg-[#06458F] px-4 text-xs font-semibold text-white disabled:opacity-50"
              >
                {busy ? 'Wird gesendet…' : item.status === 'invited' ? 'Einladung annehmen' : 'Jetzt bewerben'}
              </button>
            </form>
          )}

          {canSubmit && (
            <form onSubmit={handleSubmitClip} className="space-y-2.5 rounded-xl bg-[#F5F7FA] p-3">
              <p className="font-bold text-[#202124]">Neuen Clip-Link einreichen</p>
              <input
                type="url"
                required
                value={contentUrl}
                onChange={(e) => setContentUrl(e.target.value)}
                placeholder="https://www.tiktok.com/@handle/video/..."
                className="min-h-[44px] w-full rounded-xl border border-[#DCE2EA] bg-white px-3 text-xs text-[#202124]"
              />
              <input
                type="text"
                value={clipTitle}
                onChange={(e) => setClipTitle(e.target.value)}
                placeholder="Kurzer Titel (optional)"
                className="min-h-[42px] w-full rounded-xl border border-[#DCE2EA] bg-white px-3 text-xs text-[#202124]"
              />
              <label className="flex items-start gap-2 text-[11px] text-[#202124]">
                <input
                  type="checkbox"
                  checked={authenticityConfirmed}
                  onChange={(e) => setAuthenticityConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4"
                />
                <span>Echter Creator-Content, etwaige KI-Elemente offengelegt.</span>
              </label>
              <label className="flex items-center gap-2 text-[11px] text-[#5C6470]">
                <input
                  type="checkbox"
                  checked={containsAi}
                  onChange={(e) => setContainsAi(e.target.checked)}
                  className="h-4 w-4"
                />
                <span>Enthält KI-Elemente</span>
              </label>
              {containsAi && (
                <input
                  type="text"
                  required
                  value={aiNote}
                  onChange={(e) => setAiNote(e.target.value)}
                  placeholder="Welche KI-Elemente?"
                  className="min-h-[42px] w-full rounded-xl border border-[#DCE2EA] bg-white px-3 text-xs"
                />
              )}
              <button
                type="submit"
                disabled={busy || !authenticityConfirmed}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#06458F] px-4 text-xs font-semibold text-white disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{busy ? 'Wird eingereicht…' : 'Clip einreichen'}</span>
              </button>
            </form>
          )}
        </div>
      )}
    </article>
  );
}

function AppProfileTab({
  profile,
  onFeedback,
  onError,
}: {
  profile: CreatorProfileView;
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const [notifyEnabled, setNotifyEnabled] = useState(Boolean(profile.projectNotifications));
  const [busyNotify, setBusyNotify] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const toggleNotifications = async () => {
    setBusyNotify(true);
    onError('');
    try {
      const next = !notifyEnabled;
      const res = await fetch('/api/creator/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: next }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Einstellung konnte nicht gespeichert werden.');
      setNotifyEnabled(next);
      onFeedback(next ? 'Projektanfragen per E-Mail aktiviert.' : 'Projektanfragen pausiert.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
    } finally {
      setBusyNotify(false);
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await fetch('/api/creator/logout', { method: 'POST' });
    } finally {
      window.location.replace('/konto/app');
    }
  };

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-[#DCE2EA] bg-white p-4">
        <p className="text-base font-bold text-[#202124]">{profile.stageName || profile.name}</p>
        <p className="text-xs text-[#5C6470]">
          {profile.email} · {profile.city || 'DACH'}
        </p>
        {profile.topics && (
          <p className="mt-2 line-clamp-2 text-xs text-[#5C6470]">{profile.topics}</p>
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            href="/konto"
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#DCE2EA] bg-[#F5F7FA] px-3 text-xs font-semibold text-[#202124]"
          >
            <span>Vollständiges Profil bearbeiten</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div className="rounded-2xl border border-[#DCE2EA] bg-white p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-[#202124]">Projektanfragen per E-Mail</p>
            <p className="text-xs text-[#5C6470]">
              Erhalte Einladungen und Anfragen direkt in dein Postfach.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={notifyEnabled}
            disabled={busyNotify}
            onClick={toggleNotifications}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition ${
              notifyEnabled ? 'bg-[#06458F]' : 'bg-[#CBD5E1]'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white transition ${
                notifyEnabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-[#DCE2EA] bg-white p-4 space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#5C6470]">Rechtliches & Konto</p>
        <div className="divide-y divide-[#EEF2F6] text-sm">
          <Link href="/datenschutz" className="flex min-h-[44px] items-center justify-between text-[#202124]">
            <span>Datenschutzerklärung</span>
            <ExternalLink className="h-4 w-4 text-[#5C6470]" aria-hidden="true" />
          </Link>
          <Link href="/agb" className="flex min-h-[44px] items-center justify-between text-[#202124]">
            <span>AGB</span>
            <ExternalLink className="h-4 w-4 text-[#5C6470]" aria-hidden="true" />
          </Link>
          <Link href="/impressum" className="flex min-h-[44px] items-center justify-between text-[#202124]">
            <span>Impressum</span>
            <ExternalLink className="h-4 w-4 text-[#5C6470]" aria-hidden="true" />
          </Link>
          <Link
            href="/konto/loeschen?from=app"
            className="flex min-h-[44px] items-center justify-between font-semibold text-[#D93025]"
          >
            <span className="flex items-center gap-2">
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>Konto löschen</span>
            </span>
          </Link>
        </div>
      </div>

      <button
        type="button"
        onClick={handleLogout}
        disabled={loggingOut}
        className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-[#DCE2EA] bg-white px-4 text-sm font-semibold text-[#202124] disabled:opacity-50"
      >
        <LogOut className="h-4 w-4" aria-hidden="true" />
        <span>{loggingOut ? 'Abmelden…' : 'Abmelden'}</span>
      </button>
    </div>
  );
}
