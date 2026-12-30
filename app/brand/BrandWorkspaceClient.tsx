'use client';

import { type FormEvent, type KeyboardEvent, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, LogOut, Mail, Plus, ShieldAlert, ShieldCheck } from 'lucide-react';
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
import BudgetBar from '@/app/components/motion/BudgetBar';
import { StepSlide } from '@/app/components/motion/Reveal';
import BrandLogoMark from '@/app/components/BrandLogoMark';
import AdminBrandsPanel, { type ConciergeTargetBrand } from './AdminBrandsPanel';
import BrandWalletPanel from './BrandWalletPanel';
import BalanceBar from './wallet/BalanceBar';
import { fmtEur, useBrandWallet, type BrandWallet } from './wallet/useBrandWallet';
import CampaignWizard from './CampaignWizard';

const fieldClass =
  'min-h-[48px] w-full rounded-input border border-[#DCE2EA] bg-white px-4 py-3 text-base sm:text-sm text-[#202124] outline-none transition-colors focus:border-[#06458F] focus:ring-4 focus:ring-[#06458F]/15';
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
  active: 'bg-emerald-50 text-emerald-800',
  paused: 'bg-amber-50 text-amber-800',
  completed: 'bg-[#F5F7FA] text-[#5C6470]',
  draft: 'bg-[#F5F7FA] text-[#5C6470]',
};

export default function BrandWorkspaceClient({
  brand,
  initialCampaigns,
  initialTab = 'login',
  isSuperAdmin = false,
}: {
  brand: BrandAccount | null;
  initialCampaigns: CampaignSummary[];
  initialTab?: 'login' | 'signup';
  isSuperAdmin?: boolean;
}) {
  if (!brand) return <BrandLoginView initialTab={initialTab} />;
  return <BrandDashboard brand={brand} initialCampaigns={initialCampaigns} isSuperAdmin={isSuperAdmin} />;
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

        <div className="rounded-card border border-[#DCE2EA] bg-white p-6 shadow-card sm:p-8">
          {hasSavedBrief && (
            <div className="mb-5 rounded-input border border-[#06458F]/15 bg-[#F5F7FA] px-4 py-3 text-xs leading-5 text-[#202124]">
              <span className="inline-block rounded bg-[#EBF2FA] px-1.5 py-0.5 font-bold">Kampagne gespeichert</span>{' '}
              Deine Angaben aus dem 60-Sekunden-Schnellstart werden nach der Anmeldung automatisch im Kampagnen-Builder vorausgefüllt.
            </div>
          )}
          {!sent && (
            <div
              role="tablist"
              aria-label="Marken-Zugang"
              className="mb-6 grid grid-cols-2 rounded-input bg-[#F5F7FA] p-1"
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

          <StepSlide stepKey={sent ? 'code' : 'email'} direction={sent ? 1 : -1}>
          {sent ? (
            <div className="space-y-5">
              <div className="text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#EBF2FA] text-[#06458F]">
                  <Mail size={22} aria-hidden="true" />
                </span>
                {switchedNotice && (
                  <p className="mt-3 rounded-input bg-[#EBF2FA] px-3.5 py-2 text-xs font-medium text-[#202124]">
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
                  className="min-h-[48px] w-full btn-press rounded-button bg-[#06458F] px-6 text-sm font-semibold text-white hover:bg-[#053673] disabled:cursor-not-allowed disabled:opacity-60"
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
                      <div className="mt-2.5 flex items-start gap-2 rounded-input border border-[#F2072A]/30 bg-[#F2072A]/5 p-3 text-xs leading-5 text-[#202124]">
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
                className="min-h-[48px] w-full btn-press rounded-button bg-[#06458F] px-6 text-sm font-semibold text-white hover:bg-[#053673] disabled:cursor-not-allowed disabled:opacity-60"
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
          </StepSlide>
        </div>

        <div className="mt-6 space-y-2 text-center text-xs text-[#5C6470]">
          <p>
            Du bist Creator?{' '}
            <Link href="/konto" className="font-semibold text-[#202124] underline underline-offset-2">
              Zum Creator-Login
            </Link>
            {' oder '}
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

type DashboardTab = 'campaigns' | 'wallet' | 'search' | 'admin';

const BASE_TABS: Array<{ id: DashboardTab; label: string; hash: string }> = [
  { id: 'campaigns', label: 'Kampagnen', hash: '' },
  { id: 'wallet', label: 'Guthaben', hash: '#wallet' },
  { id: 'search', label: 'Creator', hash: '#creator' },
];

const ADMIN_TAB: { id: DashboardTab; label: string; hash: string } = {
  id: 'admin',
  label: 'Alle Marken',
  hash: '#admin',
};

function BrandDashboard({
  brand,
  initialCampaigns,
  isSuperAdmin = false,
}: {
  brand: BrandAccount;
  initialCampaigns: CampaignSummary[];
  isSuperAdmin?: boolean;
}) {
  const tabs = useMemo(
    () => (isSuperAdmin ? [...BASE_TABS, ADMIN_TAB] : BASE_TABS),
    [isSuperAdmin],
  );
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>(initialCampaigns);
  const [tab, setTab] = useState<DashboardTab>('campaigns');
  const [creating, setCreating] = useState(initialCampaigns.length === 0);
  // Der Wizard bleibt nach dem ersten Oeffnen gemountet, damit beim Wechseln keine Eingaben verloren gehen.
  const [wizardMounted, setWizardMounted] = useState(initialCampaigns.length === 0);
  const [conciergeTarget, setConciergeTarget] = useState<ConciergeTargetBrand | null>(null);
  const [showTopup, setShowTopup] = useState(false);
  const [topupResult, setTopupResult] = useState<'success' | 'cancelled' | null>(null);
  const [prefillTopupEur, setPrefillTopupEur] = useState<number | null>(null);
  const [returnCampaignPublicId, setReturnCampaignPublicId] = useState<string | null>(null);
  const [inviteCampaignPublicId, setInviteCampaignPublicId] = useState<string>(() => {
    const activeFirst = initialCampaigns.find((c) => c.status !== 'completed');
    return activeFirst?.publicId || '';
  });
  const wallet = useBrandWallet();

  const openWizard = () => {
    setConciergeTarget(null);
    setWizardMounted(true);
    setCreating(true);
    selectTab('campaigns');
  };

  const openWizardForCustomerBrand = (target: ConciergeTargetBrand) => {
    setConciergeTarget(target);
    setWizardMounted(true);
    setCreating(true);
    selectTab('campaigns');
  };

  const selectTab = (next: DashboardTab) => {
    setTab(next);
    const hash = tabs.find((t) => t.id === next)?.hash || '';
    window.history.replaceState(null, '', `${window.location.pathname}${hash}`);
  };

  useEffect(() => {
    // Oeffnet den Kampagnen-Wizard automatisch, wenn ein 60-Sekunden-Brief gespeichert ist.
    if (loadQuickBriefDraft()) {
      setWizardMounted(true);
      setCreating(true);
    }
    const syncFromHash = () => {
      const match = tabs.find((t) => t.hash && t.hash === window.location.hash);
      if (match) setTab(match.id);
    };
    syncFromHash();
    // Rueckkehr aus dem Stripe-Checkout ODER Deep-Link mit vorausgefuelltem Betrag (?topup=500&campaign=CMP-...)
    const params = new URLSearchParams(window.location.search);
    const topupParam = params.get('topup');
    const campaignParam = params.get('campaign');
    if (campaignParam && /^CMP-[A-F0-9]{8}$/i.test(campaignParam.trim())) {
      setReturnCampaignPublicId(campaignParam.trim().toUpperCase());
    }
    if (topupParam === 'success' || topupParam === 'cancelled') {
      setTopupResult(topupParam);
      setShowTopup(topupParam === 'cancelled');
      setTab('wallet');
      window.history.replaceState(null, '', `${window.location.pathname}#wallet`);
    } else if (topupParam && /^\d+$/.test(topupParam.trim())) {
      const parsedEur = Math.max(100, Math.min(50000, Math.round(Number(topupParam.trim()))));
      setPrefillTopupEur(parsedEur);
      setShowTopup(true);
      setTab('wallet');
      window.history.replaceState(null, '', `${window.location.pathname}#wallet`);
    }
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, [tabs]);

  const handleTabKeys = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const index = tabs.findIndex((t) => t.id === tab);
    const next = tabs[(index + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    selectTab(next.id);
    document.getElementById(`brand-tab-${next.id}`)?.focus();
  };

  const handleLogout = async () => {
    await fetch('/api/brand/logout', { method: 'POST' });
    window.location.href = '/brand';
  };

  const refresh = async () => {
    const res = await fetch('/api/brand/campaigns');
    const data = await res.json();
    if (res.ok && data.success) setCampaigns(data.campaigns);
  };

  const isEmpty = campaigns.length === 0;
  const showWizard = creating || isEmpty;
  const invitableCampaigns = campaigns.filter((c) => c.status === 'active' || c.status === 'paused');
  const selectedTarget = invitableCampaigns.find((c) => c.publicId === inviteCampaignPublicId) || null;
  const activeTabIndex = Math.max(0, tabs.findIndex((t) => t.id === tab));

  return (
    <div className="min-h-screen bg-white px-4 pb-24 pt-8 text-[#202124] sm:px-8 sm:pt-10">
      <div className="mx-auto max-w-[1200px]">
        <header className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-6">
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold sm:text-3xl">
              {brand.companyName || brand.contactName || 'Dein Marken-Konto'}
            </h1>
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              <p className="truncate text-sm text-[#5C6470]">{brand.email}</p>
              {isSuperAdmin && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#EBF2FA] px-2.5 py-0.5 text-xs font-semibold text-[#06458F]">
                  <ShieldCheck size={12} aria-hidden="true" /> Team-Admin
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-[#5C6470] hover:text-[#202124]"
          >
            <LogOut size={16} aria-hidden="true" /> Abmelden
          </button>

          <div className="col-span-2 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="tablist"
              aria-label="Marken-Konto"
              onKeyDown={handleTabKeys}
              className={`relative grid rounded-input bg-[#EAEFF5] p-1 ${
                isSuperAdmin ? 'grid-cols-4 sm:w-[540px]' : 'grid-cols-3 sm:w-[400px]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`absolute inset-y-1 left-1 rounded-[6px] bg-white shadow-sm transition-transform duration-300 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none ${
                  isSuperAdmin ? 'w-[calc((100%-0.5rem)/4)]' : 'w-[calc((100%-0.5rem)/3)]'
                }`}
                style={{ transform: `translateX(${activeTabIndex * 100}%)` }}
              />
              {tabs.map((t) => (
                <button
                  key={t.id}
                  id={`brand-tab-${t.id}`}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  aria-controls={`brand-panel-${t.id}`}
                  tabIndex={tab === t.id ? 0 : -1}
                  onClick={() => selectTab(t.id)}
                  className={`relative min-h-[44px] rounded-[6px] px-2 text-sm font-semibold transition-colors ${
                    tab === t.id ? 'text-[#06458F]' : 'text-[#5C6470] hover:text-[#202124]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            {!(tab === 'campaigns' && showWizard) && (
              <button
                type="button"
                onClick={openWizard}
                className="btn-press inline-flex min-h-[48px] items-center justify-center gap-2 rounded-button bg-[#06458F] px-5 text-sm font-semibold text-white hover:bg-[#053673]"
              >
                <Plus size={17} aria-hidden="true" /> Neue Kampagne
              </button>
            )}
          </div>
        </header>

        {/* Kampagnen */}
        <div
          id="brand-panel-campaigns"
          role="tabpanel"
          aria-labelledby="brand-tab-campaigns"
          hidden={tab !== 'campaigns'}
          className="mt-8"
        >
          {wizardMounted && (
            <div hidden={!showWizard}>
              {(!isEmpty || conciergeTarget) && (
                <button
                  type="button"
                  onClick={() => {
                    if (conciergeTarget) {
                      setConciergeTarget(null);
                      setCreating(false);
                      selectTab('admin');
                    } else {
                      setCreating(false);
                    }
                  }}
                  className="mb-4 inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-[#06458F]"
                >
                  <ArrowLeft size={16} aria-hidden="true" />{' '}
                  {conciergeTarget ? 'Zurück zu Alle Marken (Admin)' : 'Zurück zu deinen Kampagnen'}
                </button>
              )}
              <CampaignWizard
                key={conciergeTarget?.id || 'self'}
                brand={brand}
                conciergeTarget={conciergeTarget}
                onClearConciergeTarget={() => setConciergeTarget(null)}
                onCreated={(campaignPublicId) => {
                  clearQuickBriefDraft();
                  window.location.href = `/brand/kampagnen/${campaignPublicId}`;
                }}
              />
            </div>
          )}

          {!showWizard && (
            <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
              <section
                aria-label="Deine Kampagnen"
                className={`grid gap-5 lg:col-span-8 ${campaigns.length > 1 ? 'md:grid-cols-2' : 'grid-cols-1'}`}
              >
                {campaigns.map((camp) => (
                  <CampaignCard key={camp.id} camp={camp} brandEmail={brand.email} />
                ))}
              </section>
              <aside className="space-y-6 lg:sticky lg:top-24 lg:col-span-4">
                <WalletSummary
                  wallet={wallet}
                  onOpen={() => selectTab('wallet')}
                  onTopup={() => {
                    setShowTopup(true);
                    selectTab('wallet');
                  }}
                />
                <CampaignTotals campaigns={campaigns} />
              </aside>
            </div>
          )}
        </div>

        {/* Guthaben */}
        <div
          id="brand-panel-wallet"
          role="tabpanel"
          aria-labelledby="brand-tab-wallet"
          hidden={tab !== 'wallet'}
          className="mt-8"
        >
          <BrandWalletPanel
            wallet={wallet}
            topupResult={topupResult}
            showTopup={showTopup}
            onToggleTopup={setShowTopup}
            prefillAmountEur={prefillTopupEur}
            returnCampaignPublicId={returnCampaignPublicId}
          />
        </div>

        {/* Creator-Suche */}
        <div
          id="brand-panel-search"
          role="tabpanel"
          aria-labelledby="brand-tab-search"
          hidden={tab !== 'search'}
          className="mt-8"
        >
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-xl">
              <h2 className="text-2xl font-bold">Creator finden und einladen</h2>
              <p className="mt-1 text-sm leading-6 text-[#5C6470]">
                Beschreibe Produkt, Zielgruppe oder Format und lade passende Profile direkt ein.
              </p>
            </div>
            {invitableCampaigns.length > 0 && (
              <label className="w-full text-sm font-medium sm:w-auto">
                <span className="mb-1.5 block">Einladen zu</span>
                <select
                  value={inviteCampaignPublicId}
                  onChange={(e) => setInviteCampaignPublicId(e.target.value)}
                  className="min-h-[48px] w-full rounded-input border border-[#DCE2EA] bg-white px-3.5 text-base outline-none focus:border-[#06458F] sm:w-[300px] sm:text-sm"
                >
                  {invitableCampaigns.map((c) => (
                    <option key={c.publicId} value={c.publicId}>{c.title}</option>
                  ))}
                  <option value="">Neue Kampagne aus Auswahl starten</option>
                </select>
              </label>
            )}
          </div>
          {tab === 'search' && (
            <SearchBox
              showFeatured
              hideNicheChips
              inviteMode={
                selectedTarget
                  ? {
                      campaignPublicId: selectedTarget.publicId,
                      campaignTitle: selectedTarget.title,
                      brandName: selectedTarget.brandDisplayName || brand.companyName || brand.contactName,
                      compensationSummary: formatCampaignRateHighlight(selectedTarget),
                      deliverables: selectedTarget.deliverables,
                      maxPayoutPerCreatorEur: selectedTarget.maxPayoutPerCreatorCents
                        ? Math.round(selectedTarget.maxPayoutPerCreatorCents / 100)
                        : null,
                      deadline: selectedTarget.deadline,
                      onInvited: () => {
                        void refresh();
                      },
                    }
                  : undefined
              }
            />
          )}
        </div>

        {/* Team-Admin: Alle Marken & Kampagnen */}
        {isSuperAdmin && (
          <div
            id="brand-panel-admin"
            role="tabpanel"
            aria-labelledby="brand-tab-admin"
            hidden={tab !== 'admin'}
            className="mt-8"
          >
            {tab === 'admin' && (
              <AdminBrandsPanel onStartCampaignForBrand={openWizardForCustomerBrand} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const STATUS_LABELS: Record<string, string> = {
  active: 'Aktiv',
  paused: 'Pausiert',
  completed: 'Abgeschlossen',
  draft: 'Entwurf',
};

const PLATFORM_SHORT_LABELS: Record<string, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
  tiktok_shop: 'TikTok Shop',
  files_only: 'Videodateien',
  meta_ads: 'Meta Ads',
};

function formatCampaignRateHighlight(camp: CampaignSummary): string {
  if (camp.budgetPerVideoEur && camp.budgetPerVideoEur > 0 && camp.tkpEurCents && camp.tkpEurCents > 0) {
    return `${camp.budgetPerVideoEur.toLocaleString('de-DE')}\u00a0€ Basis + ${(camp.tkpEurCents / 100).toFixed(2).replace('.', ',')}\u00a0€ / 1k Views`;
  }
  if (camp.tkpEurCents && camp.tkpEurCents > 0) {
    return `${(camp.tkpEurCents / 100).toFixed(2).replace('.', ',')}\u00a0€ / 1.000 Views`;
  }
  if (camp.compensationModel === 'retainer' && camp.retainerMonthlyEur) {
    return `${camp.retainerMonthlyEur.toLocaleString('de-DE')}\u00a0€ / Monat`;
  }
  if (camp.budgetPerVideoEur && camp.budgetPerVideoEur > 0) {
    return `${camp.budgetPerVideoEur.toLocaleString('de-DE')}\u00a0€ / Video`;
  }
  return MODEL_LABELS[camp.compensationModel] || camp.compensationModel;
}

function CampaignCard({ camp, brandEmail }: { camp: CampaignSummary; brandEmail?: string }) {
  const openClips = Math.max(0, camp.counts.submissions - camp.counts.approvedSubmissions);
  const budgetEur = camp.totalBudgetEur || 0;
  const isDraft = camp.status === 'draft';
  const rateHighlight = formatCampaignRateHighlight(camp);
  const maxCreatorEur = camp.maxPayoutPerCreatorCents ? Math.round(camp.maxPayoutPerCreatorCents / 100) : null;

  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-card border border-[#DCE2EA] bg-white shadow-[0_1px_3px_rgba(6,69,143,0.05)] transition-all hover:-translate-y-0.5 hover:border-[#06458F] hover:shadow-[0_10px_28px_rgba(6,69,143,0.10)] focus-within:border-[#06458F]">
      {/* UGC VZ Brand CI Kopfstreifen */}
      <div className="flex h-1.5 w-full" aria-hidden="true">
        {isDraft ? (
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
              brandName={camp.brandDisplayName}
              logoUrl={camp.brandLogoUrl}
              website={camp.brandWebsite}
              targetUrl={camp.affiliateTargetUrl}
              email={brandEmail}
              size="md"
            />
            <div className="min-w-0">
              <p className="truncate text-xs font-bold uppercase tracking-[0.08em] text-[#06458F]">
                {camp.brandDisplayName}
              </p>
              <p className="font-mono text-[11px] text-[#5C6470]">{camp.publicId}</p>
            </div>
          </div>
          <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_BADGES[camp.status] || STATUS_BADGES.draft}`}>
            {STATUS_LABELS[camp.status] || 'Entwurf'}
          </span>
        </div>

        <h2 className="mt-3 text-lg font-bold leading-snug text-[#202124] group-hover:text-[#06458F]">
          <Link
            href={`/brand/kampagnen/${camp.publicId}`}
            className="outline-none after:absolute after:inset-0 after:rounded-card focus-visible:after:ring-2 focus-visible:after:ring-[#06458F]"
          >
            {camp.title}
          </Link>
        </h2>

        {/* UGC VZ Highlight-Leiste: Verguetung + Max-Cap + Budget */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          <span className="inline-flex items-center rounded-md bg-[#EBF2FA] px-2.5 py-1 text-xs font-bold tabular-nums text-[#06458F]">
            {rateHighlight}
          </span>
          {maxCreatorEur ? (
            <span className="inline-flex items-center rounded-md bg-[#FFF5F6] px-2.5 py-1 text-xs font-bold tabular-nums text-[#C90522]">
              Max. {maxCreatorEur.toLocaleString('de-DE')}&nbsp;€ / Creator
            </span>
          ) : null}
          {budgetEur > 0 && (
            <span className="inline-flex items-center rounded-md border border-[#DCE2EA] bg-[#F5F7FA] px-2.5 py-1 text-xs font-semibold tabular-nums text-[#202124]">
              Budget {budgetEur.toLocaleString('de-DE')}&nbsp;€
            </span>
          )}
        </div>

        <p className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5C6470]">
          <span>{camp.visibility === 'open' ? 'Offen ausgeschrieben' : 'Nur Einladung'}</span>
          {camp.platforms.length > 0 && (
            <>
              <span>·</span>
              <span>{camp.platforms.slice(0, 3).map((p) => PLATFORM_SHORT_LABELS[p] || p).join(', ')}</span>
            </>
          )}
          {camp.deadline && (
            <>
              <span>·</span>
              <span>{camp.deadline}</span>
            </>
          )}
        </p>

        <div className="mt-auto pt-4">
          {isDraft ? (
            <p className="rounded-input border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium leading-5 text-amber-900">
              Noch nicht online. Öffne die Kampagne, um das Budget zu reservieren und sie zu aktivieren.
            </p>
          ) : (
            <>
              {budgetEur > 0 && (
                <div className="mb-3.5">
                  <BudgetBar
                    usedPercent={(camp.metrics.accruedPayoutEur / budgetEur) * 100}
                    label={`Budget ${camp.title}`}
                    neutral={camp.status === 'completed'}
                  />
                  <p className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs tabular-nums text-[#5C6470]">
                    <span>
                      <strong className="font-semibold text-[#202124]">{fmtEur(Math.round(camp.metrics.accruedPayoutEur * 100))}</strong> /{' '}
                      {fmtEur(budgetEur * 100)}
                    </span>
                    <span className={camp.metrics.capReached ? 'font-semibold text-[#D10523]' : ''}>
                      {camp.metrics.capReached
                        ? 'Budget voll'
                        : `${fmtEur(Math.round((camp.metrics.remainingBudgetEur ?? 0) * 100))} übrig`}
                    </span>
                  </p>
                </div>
              )}

              <dl className="grid grid-cols-4 gap-2 rounded-input border border-[#EAEFF5] bg-[#F5F7FA] px-3 py-2.5 text-center">
                {[
                  ['Bewerb.', camp.counts.applied.toLocaleString('de-DE')],
                  ['Ausgew.', camp.counts.selected.toLocaleString('de-DE')],
                  ['Clips', camp.counts.submissions.toLocaleString('de-DE')],
                  ['Views', camp.metrics.totalViews.toLocaleString('de-DE')],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-[11px] text-[#5C6470]">{label}</dt>
                    <dd className="mt-0.5 text-sm font-bold tabular-nums text-[#202124]">{value}</dd>
                  </div>
                ))}
              </dl>

              {camp.status === 'active' && openClips > 0 && (
                <p className="mt-3 inline-flex items-center rounded-full bg-[#FFF5F6] px-3 py-1 text-xs font-bold text-[#C90522]">
                  {openClips === 1 ? '1 Clip wartet auf Freigabe →' : `${openClips} Clips warten auf Freigabe →`}
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </article>
  );
}

function WalletSummary({ wallet, onOpen, onTopup }: { wallet: BrandWallet; onOpen: () => void; onTopup: () => void }) {
  const { data, status, reload } = wallet;
  if (!data) {
    return status === 'error' ? (
      <div role="alert" className="rounded-card border border-[#DCE2EA] bg-[#F5F7FA] p-5 text-sm">
        <p className="font-semibold">Guthaben gerade nicht abrufbar</p>
        <button type="button" onClick={() => void reload()} className="mt-1 min-h-[44px] font-semibold text-[#06458F] underline underline-offset-4">
          Erneut laden
        </button>
      </div>
    ) : (
      <div role="status" aria-label="Guthaben wird geladen" className="h-52 animate-pulse rounded-card bg-[#EAEFF5] motion-reduce:animate-none" />
    );
  }
  return (
    <section aria-label="Guthaben" className="rounded-card bg-[#062A59] p-5 text-white sm:p-6">
      <p className="text-sm text-white/80">Verfügbares Guthaben</p>
      <p className="mt-1 text-3xl font-bold tabular-nums">{fmtEur(data.wallet.availableCents)}</p>
      <BalanceBar data={data} className="mt-5" />
      <p className="mt-2.5 text-sm tabular-nums text-white/80">{fmtEur(data.wallet.reservedCents)} für Kampagnen reserviert</p>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <button type="button" onClick={onTopup} className="btn-press min-h-[48px] rounded-button bg-white px-3 text-sm font-semibold text-[#06458F] hover:bg-[#EBF2FA]">
          Aufladen
        </button>
        <button type="button" onClick={onOpen} className="btn-press min-h-[48px] rounded-button border border-white/35 px-3 text-sm font-semibold text-white hover:bg-white/10">
          Rechnungen
        </button>
      </div>
    </section>
  );
}

function CampaignTotals({ campaigns }: { campaigns: CampaignSummary[] }) {
  const sum = (pick: (c: CampaignSummary) => number) => campaigns.reduce((total, c) => total + pick(c), 0).toLocaleString('de-DE');
  return (
    <section aria-labelledby="brand-totals-title">
      <h2 id="brand-totals-title" className="text-base font-bold">Alle Kampagnen</h2>
      <dl className="mt-2 divide-y divide-[#DCE2EA] text-sm">
        {[
          ['Gerade aktiv', sum((c) => (c.status === 'active' ? 1 : 0))],
          ['Ausgewählte Creator', sum((c) => c.counts.selected)],
          ['Eingereichte Clips', sum((c) => c.counts.submissions)],
          ['Views', sum((c) => c.metrics.totalViews)],
        ].map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 py-2.5">
            <dt className="text-[#5C6470]">{label}</dt>
            <dd className="font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
