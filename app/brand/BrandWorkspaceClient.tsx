'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, LogOut, Mail, Plus, Search, ShieldAlert, X } from 'lucide-react';
import type { BrandAccount, CampaignSummary, CompensationModel } from '@/app/lib/brand-workspace';
import {
  detectHighRiskKeywords,
  INDUSTRY_CATEGORIES,
  INDUSTRY_CATEGORY_LIST,
  isHighRiskCategory,
  type IndustryCategory,
} from '@/app/lib/high-risk-compliance';
import { clearQuickBriefDraft, loadQuickBriefDraft } from '@/app/lib/quick-brief';
import { FREEMAIL_REJECTION_MESSAGE, isFreeEmailAddress } from '@/app/lib/business-email';
import { trackUGCEvents } from '@/app/lib/analytics';
import OtpInput from '@/app/components/auth/OtpInput';
import ResendTimer from '@/app/components/auth/ResendTimer';
import InlineError from '@/app/components/auth/InlineError';
import SearchBox from '@/app/components/SearchBox';
import BrandWalletPanel from './BrandWalletPanel';
import CampaignWizard from './CampaignWizard';

const fieldClass =
  'min-h-[48px] w-full rounded-xl border border-[#DCE2EA] bg-white px-4 py-3 text-sm text-[#202124] outline-none transition-colors focus:border-[#06458F] focus:ring-4 focus:ring-[#06458F]/15';
const labelClass = 'mb-1.5 block text-sm font-medium text-[#202124]';

const MODEL_LABELS: Record<CompensationModel, string> = {
  fixed: 'Fixpreis pro Video',
  tkp: 'Preis pro 1.000 Views',
  hybrid: 'Hybrid (Fix + Views)',
  affiliate: 'Affiliate / Kickback',
  retainer: 'Core-Creator Retainer',
  barter: 'Produkt / Seeding',
};

const STATUS_BADGES: Record<string, string> = {
  active: 'bg-[#edf5e5] text-[#1F9D55]',
  paused: 'bg-amber-50 text-amber-800',
  completed: 'bg-[#F5F7FA] text-[#5C6470]',
  draft: 'bg-[#F5F7FA] text-[#5C6470]',
};

export default function BrandWorkspaceClient({
  brand,
  initialCampaigns,
  initialTab = 'login',
}: {
  brand: BrandAccount | null;
  initialCampaigns: CampaignSummary[];
  initialTab?: 'login' | 'signup';
}) {
  if (!brand) return <BrandLoginView initialTab={initialTab} />;
  return <BrandDashboard brand={brand} initialCampaigns={initialCampaigns} />;
}

function BrandLoginView({ initialTab }: { initialTab: 'login' | 'signup' }) {
  const [mode, setMode] = useState<'login' | 'signup'>(initialTab);
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [industryCategory, setIndustryCategory] = useState<IndustryCategory>('standard');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [otpCode, setOtpCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [sent, setSent] = useState(false);
  const [switchedNotice, setSwitchedNotice] = useState(false);
  const [suggestSignup, setSuggestSignup] = useState(false);
  const [error, setError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  const [resendKey, setResendKey] = useState(0);
  const [cooldownSec, setCooldownSec] = useState(60);
  const [hasSavedBrief, setHasSavedBrief] = useState(false);

  useEffect(() => {
    setHasSavedBrief(Boolean(loadQuickBriefDraft()));
  }, []);

  const switchMode = (nextMode: 'login' | 'signup') => {
    setMode(nextMode);
    setError('');
    setSuggestSignup(false);
    setSwitchedNotice(false);
  };

  const requestCode = async (targetMode: 'login' | 'signup') => {
    setError('');
    setSuggestSignup(false);
    const trimmedEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(trimmedEmail)) {
      setError('Bitte gib eine gültige geschäftliche E-Mail-Adresse an.');
      return false;
    }
    if (targetMode === 'signup' && isFreeEmailAddress(trimmedEmail)) {
      setError(FREEMAIL_REJECTION_MESSAGE);
      return false;
    }
    if (targetMode === 'signup' && (!name.trim() || !company.trim())) {
      setError('Bitte gib deinen Namen und deine Marke bzw. dein Unternehmen an.');
      return false;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/brand/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: targetMode,
          name: targetMode === 'signup' ? name.trim() : undefined,
          company: targetMode === 'signup' ? company.trim() : undefined,
          industryCategory: targetMode === 'signup' ? industryCategory : undefined,
          email: trimmedEmail,
          website,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        if (data.code === 'account_not_found' && data.suggestedMode === 'signup') {
          setSuggestSignup(true);
        }
        if (typeof data.retryAfterSec === 'number' && data.retryAfterSec > 0) {
          setCooldownSec(Math.min(60, data.retryAfterSec));
          setResendKey((k) => k + 1);
        }
        throw new Error(data.error || 'Gerade klappt der Versand bei uns nicht. Versuch es in ein paar Minuten noch mal oder schreib uns an hi@ugc-vz.de.');
      }
      setSwitchedNotice(Boolean(data.switchedToLogin));
      setCooldownSec(typeof data.resendCooldownSec === 'number' ? data.resendCooldownSec : 60);
      setResendKey((k) => k + 1);
      setSent(true);
      if (targetMode === 'signup' && !data.switchedToLogin) {
        const hrDetect = detectHighRiskKeywords(company, trimmedEmail);
        const effCat = isHighRiskCategory(industryCategory)
          ? industryCategory
          : hrDetect.flagged
            ? hrDetect.suggestedCategory
            : 'standard';
        trackUGCEvents.brandSignup({ industryCategory: effCat, source: 'brand_page' });
        if (effCat !== 'standard') {
          trackUGCEvents.highRiskDetected({ category: effCat, surface: 'brand_signup' });
        }
      }
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Anmeldung fehlgeschlagen.');
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await requestCode(mode);
  };

  const submitVerifyCode = async (rawCode: string) => {
    setError('');
    const cleanCode = rawCode.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      setError('Bitte gib den 6-stelligen Code aus deiner E-Mail ein.');
      setShakeKey((k) => k + 1);
      return;
    }
    setVerifying(true);
    try {
      const res = await fetch('/api/brand/login/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), code: cleanCode, rememberMe }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setShakeKey((k) => k + 1);
        throw new Error(data.error || 'Code ungültig oder abgelaufen.');
      }
      trackUGCEvents.brandOtpVerified('brand_page');
      window.location.assign(data.redirectTo || '/brand');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Code konnte nicht bestätigt werden.');
      setVerifying(false);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    await submitVerifyCode(otpCode);
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] px-4 pb-24 pt-12 text-[#202124] sm:px-8 sm:pt-16">
      <div className="mx-auto max-w-md">
        <div className="mb-6 text-center">
          <p className="text-sm font-medium text-[#5C6470]">UGC VZ für Marken</p>
          <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-[#202124] sm:text-4xl">
            {sent ? 'Code eingeben' : mode === 'login' ? 'Willkommen zurück' : 'Konto anlegen'}
          </h1>
          <p className="mt-2 text-sm leading-6 text-[#5C6470]">
            Wir schicken dir einen 6-stelligen Code an deine geschäftliche E-Mail. Kein Passwort, kein Abo.
          </p>
        </div>

        <div className="rounded-[20px] border border-[#DCE2EA] bg-white p-6 shadow-[0_1px_2px_rgba(18,18,18,.06),0_8px_24px_rgba(18,18,18,.06)] sm:p-8">
          {hasSavedBrief && (
            <div className="mb-5 rounded-xl border border-[#06458F]/15 bg-[#F5F7FA] px-4 py-3 text-xs leading-5 text-[#202124]">
              <span className="inline-block rounded bg-[#EBF2FA] px-1.5 py-0.5 font-bold">Kampagne gespeichert</span>{' '}
              Deine Angaben aus dem 60-Sekunden-Schnellstart werden nach der Anmeldung automatisch im Kampagnen-Builder vorausgefüllt.
            </div>
          )}
          {!sent && (
            <div
              role="tablist"
              aria-label="Marken-Zugang"
              className="mb-6 grid grid-cols-2 rounded-xl bg-[#F5F7FA] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => switchMode('login')}
                className={`min-h-[40px] rounded-lg text-sm font-semibold transition-colors ${
                  mode === 'login' ? 'bg-white text-[#202124] shadow-sm' : 'text-[#5C6470] hover:text-[#202124]'
                }`}
              >
                Anmelden
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                onClick={() => switchMode('signup')}
                className={`min-h-[40px] rounded-lg text-sm font-semibold transition-colors ${
                  mode === 'signup' ? 'bg-white text-[#202124] shadow-sm' : 'text-[#5C6470] hover:text-[#202124]'
                }`}
              >
                Konto anlegen
              </button>
            </div>
          )}

          {sent ? (
            <div className="space-y-5">
              <div className="text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#EBF2FA] text-[#06458F]">
                  <Mail size={22} aria-hidden="true" />
                </span>
                {switchedNotice && (
                  <p className="mt-3 rounded-xl bg-[#EBF2FA] px-3.5 py-2 text-xs font-medium text-[#202124]">
                    Du hast schon ein Konto bei uns. Wir haben dir direkt deinen Anmeldecode geschickt.
                  </p>
                )}
                <p className="mt-3 text-sm leading-6 text-[#5C6470]">
                  Code ist unterwegs an <strong className="text-[#202124]">{email}</strong>. Nichts da? Schau im Spam oder im Gmail-Tab „Benachrichtigungen“.
                </p>
              </div>

              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <div>
                  <span className={`${labelClass} text-center`}>6-stelliger Anmeldecode</span>
                  <OtpInput
                    value={otpCode}
                    onChange={(next) => {
                      setOtpCode(next);
                      if (error) setError('');
                    }}
                    onComplete={(code) => {
                      if (!verifying) void submitVerifyCode(code);
                    }}
                    disabled={verifying}
                    hasError={Boolean(error)}
                    shakeKey={shakeKey}
                    idPrefix="brand-otp"
                  />
                </div>

                <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[#5C6470]">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded border-[#DCE2EA] accent-[#06458F]"
                  />
                  <span>Angemeldet bleiben (30 Tage)</span>
                </label>

                <button
                  type="submit"
                  disabled={verifying}
                  className="min-h-[48px] w-full rounded-xl bg-[#06458F] px-6 text-sm font-semibold text-white hover:bg-[#053673] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {verifying ? 'Code wird geprüft ...' : 'Code bestätigen'}
                </button>

                <InlineError message={error} />
              </form>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DCE2EA] pt-4 text-xs text-[#5C6470]">
                <ResendTimer
                  initialSeconds={cooldownSec}
                  resetTrigger={resendKey}
                  disabled={submitting || verifying}
                  onResend={async () => {
                    await requestCode(switchedNotice ? 'login' : mode);
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    setSent(false);
                    setOtpCode('');
                    setError('');
                    setSwitchedNotice(false);
                  }}
                  className="font-semibold text-[#202124] underline underline-offset-2"
                >
                  E-Mail ändern
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
                <label htmlFor="brand-login-website">Website</label>
                <input
                  id="brand-login-website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                />
              </div>

              <div>
                <label htmlFor="brand-email" className={labelClass}>Geschäftliche E-Mail</label>
                <input
                  id="brand-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError('');
                    if (suggestSignup) setSuggestSignup(false);
                  }}
                  onBlur={() => {
                    if (mode === 'signup' && isFreeEmailAddress(email.trim())) {
                      setError(FREEMAIL_REJECTION_MESSAGE);
                    }
                  }}
                  aria-invalid={Boolean(error && isFreeEmailAddress(email.trim()))}
                  placeholder="name@deinemarke.de"
                  className={fieldClass}
                />
              </div>

              {mode === 'signup' && (
                <>
                  <div>
                    <label htmlFor="brand-name" className={labelClass}>Dein Name</label>
                    <input
                      id="brand-name"
                      type="text"
                      required
                      autoComplete="name"
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        if (error) setError('');
                      }}
                      placeholder="Vor- und Nachname"
                      className={fieldClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="brand-company" className={labelClass}>Marke / Unternehmen</label>
                    <input
                      id="brand-company"
                      type="text"
                      required
                      autoComplete="organization"
                      value={company}
                      onChange={(e) => {
                        setCompany(e.target.value);
                        if (error) setError('');
                      }}
                      placeholder="z. B. Deine Marke GmbH"
                      className={fieldClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="brand-industry" className={labelClass}>Branche / Geschäftsmodell</label>
                    <select
                      id="brand-industry"
                      value={industryCategory}
                      onChange={(e) => setIndustryCategory(e.target.value as IndustryCategory)}
                      className={fieldClass}
                    >
                      {INDUSTRY_CATEGORY_LIST.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                    {(isHighRiskCategory(industryCategory) || detectHighRiskKeywords(company, email).flagged) && (
                      <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-[#F2072A]/30 bg-[#F2072A]/5 p-3 text-xs leading-5 text-[#202124]">
                        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#D10523]" aria-hidden="true" />
                        <div>
                          <p className="font-bold text-[#D10523]">Sonderbranche / High-Risk-Abrechnung</p>
                          <p className="mt-0.5 text-[#5C6470]">
                            {isHighRiskCategory(industryCategory)
                              ? `${INDUSTRY_CATEGORIES[industryCategory].description} Konditionen klären wir individuell nach Zahlungsweg & Umfang (Creator 0 %). Direkt nach dem Login kannst du einen kurzen Call oder E-Mail-Check starten.`
                              : detectHighRiskKeywords(company, email).summary}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}

              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[#5C6470]">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-[#DCE2EA] accent-[#06458F]"
                />
                <span>Angemeldet bleiben (30 Tage)</span>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="min-h-[48px] w-full rounded-xl bg-[#06458F] px-6 text-sm font-semibold text-white hover:bg-[#053673] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting
                  ? 'Code wird gesendet ...'
                  : mode === 'login'
                    ? 'Code schicken'
                    : 'Konto anlegen'}
              </button>

              <InlineError
                message={error}
                actionLabel={suggestSignup ? 'Jetzt Konto anlegen' : undefined}
                onAction={suggestSignup ? () => switchMode('signup') : undefined}
              />

              <p className="pt-1 text-center text-sm text-[#5C6470]">
                {mode === 'login' ? (
                  <>
                    Noch kein Konto?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('signup')}
                      className="font-semibold text-[#202124] underline underline-offset-2"
                    >
                      Konto anlegen
                    </button>
                  </>
                ) : (
                  <>
                    Schon ein Konto?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="font-semibold text-[#202124] underline underline-offset-2"
                    >
                      Anmelden
                    </button>
                  </>
                )}
              </p>
            </form>
          )}
        </div>

        <div className="mt-6 space-y-2 text-center text-xs text-[#5C6470]">
          <p>
            Du bist Creator?{' '}
            <Link href="/konto" className="font-semibold text-[#202124] underline underline-offset-2">
              Zum Creator-Login
            </Link>
            {' · '}
            <Link href="/brands" className="font-semibold text-[#202124] underline underline-offset-2">
              Infos für Marken
            </Link>
          </p>
          <p>
            Klappt gar nicht? Schreib uns an{' '}
            <a href="mailto:hi@ugc-vz.de" className="font-semibold text-[#202124] underline underline-offset-2">
              hi@ugc-vz.de
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}

function BrandDashboard({
  brand,
  initialCampaigns,
}: {
  brand: BrandAccount;
  initialCampaigns: CampaignSummary[];
}) {
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>(initialCampaigns);
  const [showCreate, setShowCreate] = useState(initialCampaigns.length === 0);
  const [showSearch, setShowSearch] = useState(false);
  const [inviteCampaignPublicId, setInviteCampaignPublicId] = useState<string>(() => {
    const activeFirst = initialCampaigns.find((c) => c.status !== 'completed');
    return activeFirst?.publicId || '';
  });

  // Oeffnet den Kampagnen-Wizard automatisch, wenn ein 60-Sekunden-Brief gespeichert ist.
  useEffect(() => {
    if (loadQuickBriefDraft()) {
      setShowCreate(true);
    }
  }, []);

  const totals = campaigns.reduce(
    (acc, c) => ({
      active: acc.active + (c.status === 'active' ? 1 : 0),
      selected: acc.selected + c.counts.selected,
      submissions: acc.submissions + c.counts.submissions,
      views: acc.views + c.metrics.totalViews,
    }),
    { active: 0, selected: 0, submissions: 0, views: 0 },
  );

  const handleLogout = async () => {
    await fetch('/api/brand/logout', { method: 'POST' });
    window.location.href = '/brand';
  };

  const refresh = async () => {
    const res = await fetch('/api/brand/campaigns');
    const data = await res.json();
    if (res.ok && data.success) setCampaigns(data.campaigns);
  };

  return (
    <div className="min-h-screen bg-white px-4 pb-24 pt-10 text-ink sm:px-8">
      <div className="mx-auto max-w-6xl space-y-8">
        {/* Kopf */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-6">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-geo-violet">Marken-Konto</p>
            <h1 className="mt-1 text-3xl font-bold text-ink sm:text-4xl">
              {brand.companyName || brand.contactName || 'Dein Kampagnen-Cockpit'}
            </h1>
            <p className="mt-1 text-sm text-ink-soft">{brand.email}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowSearch((v) => !v)}
              aria-expanded={showSearch}
              className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-colors ${
                showSearch
                  ? 'border-[#06458F] bg-[#EBF2FA] text-[#06458F]'
                  : 'border-hairline text-ink hover:border-geo-violet'
              }`}
            >
              {showSearch ? <X size={15} /> : <Search size={15} />}
              {showSearch ? 'Suche schließen' : 'Creator suchen'}
            </button>
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-geo-violet px-4 text-sm font-semibold text-white hover:bg-[#053673]"
            >
              <Plus size={16} /> {showCreate ? 'Formular schließen' : 'Neue Kampagne'}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-hairline px-3.5 text-sm font-semibold text-ink-soft hover:bg-surface"
            >
              <LogOut size={15} /> Abmelden
            </button>
          </div>
        </div>

        {/* Integrierte Creator-Suche direkt im Brand-Workspace */}
        {showSearch && (() => {
          const invitableCampaigns = campaigns.filter((c) => c.status === 'active' || c.status === 'paused');
          const selectedTarget = invitableCampaigns.find((c) => c.publicId === inviteCampaignPublicId) || null;
          return (
            <section
              aria-labelledby="workspace-search-title"
              className="space-y-4 rounded-[20px] border border-[#06458F]/25 bg-[#F5F7FA] p-5 sm:p-7"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#06458F]">
                    Creator-Suche im Marken-Konto
                  </p>
                  <h2 id="workspace-search-title" className="mt-1 text-xl font-bold text-[#202124]">
                    Passende Creator finden &amp; direkt einladen
                  </h2>
                  <p className="mt-1 text-sm text-[#5C6470]">
                    Beschreibe Produkt, Nische oder Format. Wähle Creator aus und lade sie direkt in eine deiner Kampagnen ein.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {invitableCampaigns.length > 0 && (
                    <label className="flex items-center gap-2 text-xs font-semibold text-[#202124]">
                      <span>Ziel-Kampagne:</span>
                      <select
                        value={inviteCampaignPublicId}
                        onChange={(e) => setInviteCampaignPublicId(e.target.value)}
                        className="min-h-[38px] max-w-[260px] rounded-xl border border-[#DCE2EA] bg-white px-3 text-xs font-semibold text-[#202124] outline-none focus:border-[#06458F]"
                      >
                        {invitableCampaigns.map((c) => (
                          <option key={c.publicId} value={c.publicId}>
                            {c.title} ({c.publicId})
                          </option>
                        ))}
                        <option value="">+ Neue Kampagne aus Auswahl starten</option>
                      </select>
                    </label>
                  )}
                  <Link
                    href="/brands/ugc-creator-finden"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#DCE2EA] bg-white px-3 text-xs font-semibold text-[#06458F] hover:border-[#06458F]"
                  >
                    <span>Creator-Verzeichnis öffnen</span>
                    <ExternalLink size={12} aria-hidden="true" />
                  </Link>
                </div>
              </div>

              <div className="rounded-[16px] border border-[#DCE2EA] bg-white p-4 sm:p-6">
                <SearchBox
                  showFeatured
                  hideNicheChips
                  inviteMode={
                    selectedTarget
                      ? {
                          campaignPublicId: selectedTarget.publicId,
                          campaignTitle: selectedTarget.title,
                          onInvited: () => {
                            void refresh();
                          },
                        }
                      : undefined
                  }
                />
              </div>
            </section>
          );
        })()}

        {/* KPI-Zeile */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['Aktive Kampagnen', String(totals.active), 'Offen oder per Einladung'],
            ['Ausgewählte Creator', String(totals.selected), 'Im aktiven Produktionsfluss'],
            ['Eingereichte Clips', String(totals.submissions), 'TikTok, IG Reels & Shorts'],
            ['Getrackte Views', totals.views.toLocaleString('de-DE'), 'Über alle Kampagnen'],
          ].map(([label, val, sub]) => (
            <div key={label} className="rounded-2xl border border-hairline bg-surface p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{label}</p>
              <p className="mt-2 text-3xl font-extrabold text-ink">{val}</p>
              <p className="mt-1 text-xs text-ink-soft">{sub}</p>
            </div>
          ))}
        </div>

        {/* Kampagnen-Wallet, Aufladen (SEPA / DE-IBAN / Karte +3 %) & Rechnungen */}
        <BrandWalletPanel />

        {/* Neue Kampagne anlegen (Gamifizierter 5-Step-Wizard + Voice-to-Campaign) */}
        {showCreate && (
          <CampaignWizard
            brand={brand}
            onRefresh={refresh}
            onCreated={(campaignPublicId) => {
              clearQuickBriefDraft();
              window.location.href = `/brand/kampagnen/${campaignPublicId}`;
            }}
          />
        )}

        {/* Kampagnen-Liste */}
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-ink">Deine Kampagnen ({campaigns.length})</h2>
          {campaigns.length === 0 ? (
            <div className="rounded-3xl border border-hairline bg-surface p-10 text-center">
              <p className="text-base font-semibold text-ink">Noch keine Kampagne angelegt.</p>
              <p className="mt-2 text-sm text-ink-soft">Erstelle oben deine erste Ausschreibung oder wähle direkt passende Creator in der Suche aus.</p>
              <button
                type="button"
                onClick={() => setShowSearch(true)}
                className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#06458F]/30 bg-white px-4 text-sm font-semibold text-[#06458F] hover:border-[#06458F]"
              >
                <Search size={15} /> Creator-Suche öffnen
              </button>
            </div>
          ) : (
            <div className="grid gap-4">
              {campaigns.map((camp) => (
                <Link
                  key={camp.id}
                  href={`/brand/kampagnen/${camp.publicId}`}
                  className="block rounded-3xl border border-hairline bg-white p-6 transition hover:border-geo-violet hover:shadow-[0_16px_45px_rgba(35,22,47,0.08)]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                        <span className="font-mono text-ink-soft">{camp.publicId}</span>
                        <span className={`rounded-full px-2.5 py-0.5 ${STATUS_BADGES[camp.status] || 'bg-surface text-ink-soft'}`}>
                          {camp.status === 'active' ? 'Aktiv' : camp.status === 'paused' ? 'Pausiert' : camp.status === 'completed' ? 'Abgeschlossen' : 'Entwurf'}
                        </span>
                        <span className="rounded-full bg-geo-violet/10 px-2.5 py-0.5 text-geo-violet">
                          {camp.visibility === 'open' ? 'Offen ausgeschrieben' : 'Nur Einladung'}
                        </span>
                        <span className="rounded-full border border-hairline px-2.5 py-0.5 text-ink-soft">
                          {MODEL_LABELS[camp.compensationModel]}
                        </span>
                      </div>
                      <h3 className="mt-2 text-xl font-bold text-ink">{camp.title}</h3>
                      <p className="mt-1 text-sm text-ink-soft">
                        {[
                          camp.deliverables,
                          camp.tkpEurCents ? `${(camp.tkpEurCents / 100).toFixed(2).replace('.', ',')} € / 1.000 Views` : '',
                          camp.totalBudgetEur ? `Budget-Limit ${camp.totalBudgetEur.toLocaleString('de-DE')} €` : '',
                          camp.deadline,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <span className="rounded-full bg-surface px-4 py-2 text-xs font-bold text-geo-violet">
                      Öffnen &amp; Reporting →
                    </span>
                  </div>

                  {camp.totalBudgetEur && camp.totalBudgetEur > 0 && (
                    <div className="mt-4">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-ink-soft">
                          Budget-Limit: <strong className="text-ink">{camp.metrics.accruedPayoutEur.toLocaleString('de-DE')} €</strong> von {camp.totalBudgetEur.toLocaleString('de-DE')} €
                        </span>
                        <span className={`font-bold ${camp.metrics.capReached ? 'text-red-700' : 'text-[#385523]'}`}>
                          {camp.metrics.capReached
                            ? 'Budget-Limit erreicht'
                            : `Noch ${(camp.metrics.remainingBudgetEur ?? 0).toLocaleString('de-DE')} € frei`}
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-surface">
                        <div
                          className={`h-full rounded-full transition-all ${camp.metrics.capReached ? 'bg-red-500' : 'bg-geo-violet'}`}
                          style={{ width: `${Math.min(100, Math.round((camp.metrics.accruedPayoutEur / camp.totalBudgetEur) * 100))}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="mt-5 grid grid-cols-2 gap-3 border-t border-hairline pt-4 text-xs sm:grid-cols-5">
                    <div>
                      <span className="text-ink-soft">Eingeladen</span>
                      <p className="mt-0.5 text-base font-bold text-ink">{camp.counts.invited}</p>
                    </div>
                    <div>
                      <span className="text-ink-soft">Bewerbungen</span>
                      <p className="mt-0.5 text-base font-bold text-ink">{camp.counts.applied}</p>
                    </div>
                    <div>
                      <span className="text-ink-soft">Ausgewählt</span>
                      <p className="mt-0.5 text-base font-bold text-[#385523]">{camp.counts.selected}</p>
                    </div>
                    <div>
                      <span className="text-ink-soft">Clips (Freigegeben)</span>
                      <p className="mt-0.5 text-base font-bold text-ink">{camp.counts.submissions} ({camp.counts.approvedSubmissions})</p>
                    </div>
                    <div>
                      <span className="text-ink-soft">Views</span>
                      <p className="mt-0.5 text-base font-bold text-geo-violet">{camp.metrics.totalViews.toLocaleString('de-DE')}</p>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
