'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import {
  BadgeCheck,
  Check,
  ChevronDown,
  Copy,
  Eye,
  ExternalLink,
  Film,
  FlaskConical,
  Heart,
  Link2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Unlink,
  Users,
} from 'lucide-react';
import type { CreatorSocialConnection } from '../lib/brand-workspace';
import type {
  InstagramShowcaseData,
  SocialOAuthAvailability,
  TikTokShowcaseData,
} from '../lib/social-oauth';

const fieldClass =
  'w-full rounded-[8px] border border-[#DCE2EA] bg-white px-3.5 py-2.5 text-sm text-[#202124] outline-none transition focus:border-[#06458F] focus:ring-4 focus:ring-[#06458F]/10';

const PLATFORM_NAMES: Record<string, string> = {
  instagram: 'Instagram',
  tiktok: 'TikTok',
  youtube: 'YouTube',
};

const OAUTH_STATUS_MESSAGES: Record<string, { ok: boolean; text: string }> = {
  tiktok_ok: {
    ok: true,
    text: 'TikTok erfolgreich verbunden! Dein Kanal ist verifiziert. Profil, Statistiken und Videos wurden über die TikTok API geladen.',
  },
  instagram_ok: {
    ok: true,
    text: 'Instagram erfolgreich verbunden! Dein Kanal ist verifiziert. Profil, Statistiken und aktuelle Beiträge/Reels wurden über die Meta Graph API geladen.',
  },
  tiktok_denied: {
    ok: false,
    text: 'Du hast die TikTok-Freigabe abgebrochen. Du kannst es jederzeit erneut starten oder den Bio-Code nutzen.',
  },
  instagram_denied: {
    ok: false,
    text: 'Du hast die Instagram-Freigabe im Meta-Dialog abgebrochen. Starte die Verbindung einfach erneut oder nutze unten die Bio-Code-Alternative.',
  },
  tiktok_invalid: {
    ok: false,
    text: 'Die TikTok-Anmeldesitzung ist abgelaufen. Bitte klicke einfach noch einmal auf „Mit TikTok verbinden“.',
  },
  instagram_invalid: {
    ok: false,
    text: 'Die Instagram-Anmeldesitzung ist abgelaufen (z. B. nach längerer Pause im Meta-Dialog). Bitte klicke einfach noch einmal auf „Mit Instagram verbinden“.',
  },
  tiktok_private: {
    ok: false,
    text: 'Die TikTok-Direktverbindung befindet sich aktuell noch im App-Review. Bis zur Freigabe kannst du deinen Kanal unten per Bio-Code verifizieren.',
  },
  instagram_private: {
    ok: false,
    text: 'Die Instagram-Direktverbindung befindet sich aktuell noch im Meta-App-Review. Bis zur Freigabe kannst du deinen Kanal unten per Bio-Code verifizieren.',
  },
  tiktok_error: {
    ok: false,
    text: 'TikTok konnte gerade nicht verbunden werden. Alternativ kannst du unten per Bio-Code verifizieren.',
  },
  instagram_error: {
    ok: false,
    text: 'Instagram konnte gerade nicht verbunden werden. Bitte prüfe die Berechtigungen im Meta-Dialog oder nutze unten die Bio-Code-Alternative.',
  },
  instagram_no_business_account: {
    ok: false,
    text: 'Es wurde kein freigegebenes Instagram-Creator- oder Business-Konto gefunden. Bitte stelle sicher, dass dein Instagram-Profil auf Creator oder Business steht und im Meta-Dialog ausgewählt wurde, oder nutze unten den Bio-Code.',
  },
};

function formatStat(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '–';
  return value.toLocaleString('de-DE');
}

function formatGermanDate(iso: string | null | undefined): string {
  if (!iso) return 'Datum unbekannt';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return 'Datum unbekannt';
  try {
    return new Intl.DateTimeFormat('de-DE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'Europe/Berlin',
    }).format(new Date(parsed));
  } catch {
    return iso.slice(0, 10);
  }
}

export default function SocialVerifySection({
  initialAccounts,
  initialTikTokShowcase = null,
  initialInstagramShowcase = null,
  oauthEnabled = { tiktok: false, instagram: false },
  oauthPreviewMode = false,
  oauthStatus,
  canManageTikTokReviewCampaign = false,
  initialInternalReviewCampaignPublicId = null,
}: {
  initialAccounts: CreatorSocialConnection[];
  initialTikTokShowcase?: TikTokShowcaseData | null;
  initialInstagramShowcase?: InstagramShowcaseData | null;
  oauthEnabled?: SocialOAuthAvailability;
  oauthPreviewMode?: boolean;
  oauthStatus?: string;
  canManageTikTokReviewCampaign?: boolean;
  initialInternalReviewCampaignPublicId?: string | null;
}) {
  const oauthBanner = oauthStatus ? OAUTH_STATUS_MESSAGES[oauthStatus] : null;
  const [accounts, setAccounts] = useState<CreatorSocialConnection[]>(initialAccounts);
  const [tiktokShowcase, setTikTokShowcase] = useState<TikTokShowcaseData | null>(initialTikTokShowcase);
  const [instagramShowcase, setInstagramShowcase] = useState<InstagramShowcaseData | null>(initialInstagramShowcase);
  const [refreshingTikTok, setRefreshingTikTok] = useState(false);
  const [refreshingInstagram, setRefreshingInstagram] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [igAvatarFailed, setIgAvatarFailed] = useState(false);
  const [failedCovers, setFailedCovers] = useState<Record<string, boolean>>({});
  const [failedIgCovers, setFailedIgCovers] = useState<Record<string, boolean>>({});
  const [platform, setPlatform] = useState<'instagram' | 'tiktok' | 'youtube'>('instagram');
  const [handle, setHandle] = useState('');
  const [busyStart, setBusyStart] = useState(false);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [disconnectingId, setDisconnectingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [reviewCampaignPublicId, setReviewCampaignPublicId] = useState<string | null>(
    initialInternalReviewCampaignPublicId,
  );
  const [busyReviewCampaign, setBusyReviewCampaign] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const hasOAuthOption = Boolean(oauthEnabled.tiktok || oauthEnabled.instagram);
  const supportedAccounts = accounts.filter((a) => ['instagram', 'tiktok', 'youtube'].includes(a.platform.toLowerCase()));
  const hasOpenBioCode = supportedAccounts.some((a) => !a.verifiedAt && Boolean(a.verificationCode));
  const hasVerifiedTikTokOAuth = supportedAccounts.some(
    (a) => a.platform.toLowerCase() === 'tiktok' && a.verificationMethod === 'oauth' && Boolean(a.verifiedAt),
  );
  const hasVerifiedInstagramOAuth = supportedAccounts.some(
    (a) => a.platform.toLowerCase() === 'instagram' && a.verificationMethod === 'oauth' && Boolean(a.verifiedAt),
  );
  const tiktokStartHref = oauthPreviewMode
    ? '/api/auth/tiktok/start?oauth_preview=1'
    : '/api/auth/tiktok/start';
  const instagramStartHref = oauthPreviewMode
    ? '/api/auth/instagram/start?oauth_preview=1'
    : '/api/auth/instagram/start';

  const startVerification = async (e: FormEvent) => {
    e.preventDefault();
    if (!handle.trim()) {
      setError('Bitte gib deinen Benutzernamen (z. B. @deinhandle) oder deine Profil-URL ein.');
      return;
    }
    setBusyStart(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/creator/social-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start', platform, handle: handle.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Code konnte nicht erstellt werden.');
      setAccounts(data.accounts || []);
      setHandle('');
      setNotice(
        `Bio-Code ${data.code} erstellt! Kurz in deine ${PLATFORM_NAMES[platform]}-Bio einfügen, „Bio jetzt prüfen“ klicken und den Code danach sofort wieder löschen.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verifizierung konnte nicht gestartet werden.');
    } finally {
      setBusyStart(false);
    }
  };

  const checkBio = async (accountId: string) => {
    setCheckingId(accountId);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/creator/social-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'check', accountId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Prüfung fehlgeschlagen.');
      setAccounts(data.accounts || []);
      setNotice('Kanal verifiziert! Du kannst den Code jetzt wieder aus deiner Profil-Bio entfernen.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Prüfung fehlgeschlagen.');
    } finally {
      setCheckingId(null);
    }
  };

  const removeAccount = async (accountId: string) => {
    setRemovingId(accountId);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/creator/social-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'remove', accountId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Kanal konnte nicht entfernt werden.');
      setAccounts(data.accounts || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kanal konnte nicht entfernt werden.');
    } finally {
      setRemovingId(null);
    }
  };

  const disconnectAccount = async (accountId: string, accountPlatform: string) => {
    setDisconnectingId(accountId);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/creator/social-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'disconnect', accountId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Verbindung konnte nicht getrennt werden.');
      setAccounts(data.accounts || []);
      if (accountPlatform.toLowerCase() === 'tiktok') {
        setTikTokShowcase(null);
      } else if (accountPlatform.toLowerCase() === 'instagram') {
        setInstagramShowcase(null);
      }
      setNotice(`${PLATFORM_NAMES[accountPlatform.toLowerCase()] || accountPlatform}-Verbindung getrennt. Du kannst das Konto jederzeit neu verbinden.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verbindung konnte nicht getrennt werden.');
    } finally {
      setDisconnectingId(null);
    }
  };

  const refreshTikTokShowcase = async () => {
    setRefreshingTikTok(true);
    setError('');
    try {
      const res = await fetch('/api/creator/tiktok-showcase', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'TikTok-Daten konnten nicht aktualisiert werden.');
      setTikTokShowcase(data.showcase || null);
      setAvatarFailed(false);
      setFailedCovers({});
      setNotice('TikTok-Profil, Statistiken und Videos wurden frisch über die TikTok API geladen.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'TikTok-Daten konnten nicht aktualisiert werden.');
    } finally {
      setRefreshingTikTok(false);
    }
  };

  const refreshInstagramShowcase = async () => {
    setRefreshingInstagram(true);
    setError('');
    try {
      const res = await fetch('/api/creator/instagram-showcase', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Instagram-Daten konnten nicht aktualisiert werden.');
      setInstagramShowcase(data.showcase || null);
      setIgAvatarFailed(false);
      setFailedIgCovers({});
      setNotice('Instagram-Profil, Statistiken und Beiträge/Reels wurden frisch über die Meta Graph API geladen.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Instagram-Daten konnten nicht aktualisiert werden.');
    } finally {
      setRefreshingInstagram(false);
    }
  };

  const createInternalReviewCampaign = async () => {
    setBusyReviewCampaign(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/creator/tiktok-review-campaign', { method: 'POST' });
      const data = await res.json();
      if (!res.ok || !data.success || !data.campaign?.publicId) {
        throw new Error(data.error || 'Interne Testkampagne konnte nicht angelegt werden.');
      }
      setReviewCampaignPublicId(data.campaign.publicId);
      setNotice(
        data.campaign.created
          ? `Interne Review-Testkampagne (${data.campaign.publicId}) angelegt – nur für dein Konto sichtbar, 0 € Budget.`
          : `Interne Review-Testkampagne (${data.campaign.publicId}) ist bereits für dein Konto aktiv.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Interne Testkampagne konnte nicht angelegt werden.');
    } finally {
      setBusyReviewCampaign(false);
    }
  };

  const copyCode = async (accountId: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(accountId);
      setTimeout(() => setCopiedId((curr) => (curr === accountId ? null : curr)), 2000);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const tiktokProfile = tiktokShowcase?.profile || null;
  const tiktokVideos = (tiktokShowcase?.videos || []).slice(0, 5);
  const instagramProfile = instagramShowcase?.profile || null;
  const instagramMedia = (instagramShowcase?.media || []).slice(0, 5);

  return (
    <section
      id="social-verify"
      className="mb-8 rounded-[12px] border border-[#DCE2EA] bg-white p-6 shadow-card sm:p-8"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.14em] text-[#06458F]">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Kanäle verbinden &amp; verifizieren
          </p>
          <h2 className="mt-1 text-xl font-bold text-[#202124]">Instagram, TikTok &amp; YouTube</h2>
          <p className="mt-1.5 max-w-2xl text-sm leading-6 text-[#5C6470]">
            Du brauchst <strong className="text-[#202124]">nur einen der beiden Wege</strong>: Verbinde dein Konto per Klick (empfohlen, kein Bio-Code nötig) oder bestätige es alternativ kurz per Bio-Code.
          </p>
        </div>
      </div>

      {/* Status-Banner */}
      {oauthBanner && (
        <div
          className={`mt-4 rounded-[8px] border px-4 py-3 text-sm font-medium ${
            oauthBanner.ok
              ? 'border-[#1F9D55]/40 bg-[#EAF7EF] text-[#157347]'
              : 'border-[#F2072A]/30 bg-[#FDECEF] text-[#9E0B22]'
          }`}
          role="status"
        >
          {oauthBanner.text}
        </div>
      )}

      {notice && (
        <div className="mt-4 rounded-[8px] border border-[#1F9D55]/40 bg-[#EAF7EF] px-4 py-3 text-sm font-medium text-[#157347]" role="status">
          {notice}
        </div>
      )}
      {error && (
        <div className="mt-4 rounded-[8px] border border-[#F2072A]/30 bg-[#FDECEF] px-4 py-3 text-sm font-medium text-[#9E0B22]" role="alert">
          {error}
        </div>
      )}

      {/* 1. Deine gespeicherten Kanäle (dedupliziert & aufräumbar) */}
      {supportedAccounts.length > 0 && (
        <div className="mt-5">
          <p className="mb-2.5 text-xs font-bold uppercase tracking-[0.12em] text-[#5C6470]">
            Deine Kanäle ({supportedAccounts.length})
          </p>
          <div className="space-y-3">
            {supportedAccounts.map((acc) => {
              const isVerified = Boolean(acc.verifiedAt);
              const isOAuth = acc.verificationMethod === 'oauth';
              const isConnectedTikTok = acc.platform.toLowerCase() === 'tiktok' && isVerified && isOAuth;
              const isConnectedInstagram = acc.platform.toLowerCase() === 'instagram' && isVerified && isOAuth;
              return (
                <div
                  key={acc.id}
                  className="rounded-[10px] border border-[#DCE2EA] bg-[#F5F7FA] px-4 py-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-[6px] border border-[#DCE2EA] bg-white px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#06458F]">
                          {PLATFORM_NAMES[acc.platform.toLowerCase()] || acc.platform}
                        </span>
                        <a
                          href={acc.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-sm font-bold text-[#202124] hover:text-[#06458F] hover:underline"
                        >
                          {acc.handle || acc.canonicalHandle || acc.url}
                          <ExternalLink className="h-3.5 w-3.5 text-[#5C6470]" aria-hidden="true" />
                        </a>
                        {typeof acc.followers === 'number' && acc.followers >= 0 && (
                          <span className="rounded-full border border-[#DCE2EA] bg-white px-2.5 py-0.5 font-mono text-xs font-semibold text-[#202124]">
                            {acc.followers.toLocaleString('de-DE')} Follower
                          </span>
                        )}
                        {isVerified ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF7EF] px-2.5 py-0.5 text-xs font-semibold text-[#157347]">
                            <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            {isOAuth ? 'Verifiziert · Auto-View-Sync aktiv' : 'Verifiziert'}
                          </span>
                        ) : acc.verificationCode ? (
                          <span className="rounded-full bg-[#EBF2FA] px-2.5 py-0.5 text-xs font-semibold text-[#06458F]">
                            Bio-Code offen
                          </span>
                        ) : (
                          <span className="rounded-full border border-[#DCE2EA] bg-white px-2.5 py-0.5 text-xs font-medium text-[#5C6470]">
                            Noch nicht verifiziert
                          </span>
                        )}
                      </div>

                      {!isVerified && acc.verificationCode && (
                        <p className="mt-2 text-xs text-[#5C6470]">
                          Nur falls du den Bio-Code-Weg nutzt: kurz in deine Bio einfügen{' '}
                          <code className="rounded-[6px] border border-[#DCE2EA] bg-white px-2 py-0.5 font-mono font-bold text-[#06458F]">
                            {acc.verificationCode}
                          </code>{' '}
                          und danach wieder löschen.
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!isVerified && acc.verificationCode && (
                        <>
                          <button
                            type="button"
                            onClick={() => copyCode(acc.id, acc.verificationCode!)}
                            className="inline-flex items-center gap-1.5 rounded-[8px] border border-[#DCE2EA] bg-white px-3 py-2 text-xs font-semibold text-[#202124] hover:border-[#06458F] hover:text-[#06458F]"
                          >
                            {copiedId === acc.id ? <Check className="h-3.5 w-3.5 text-[#1F9D55]" /> : <Copy className="h-3.5 w-3.5" />}
                            {copiedId === acc.id ? 'Kopiert' : 'Code kopieren'}
                          </button>
                          <button
                            type="button"
                            disabled={checkingId === acc.id}
                            onClick={() => checkBio(acc.id)}
                            className="inline-flex items-center gap-1.5 rounded-[8px] bg-[#06458F] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#053673] disabled:opacity-50"
                          >
                            <RefreshCw className={`h-3.5 w-3.5 ${checkingId === acc.id ? 'animate-spin' : ''}`} aria-hidden="true" />
                            {checkingId === acc.id ? 'Prüfe Bio …' : 'Bio jetzt prüfen'}
                          </button>
                        </>
                      )}
                      {isConnectedTikTok && (
                        <button
                          type="button"
                          disabled={refreshingTikTok}
                          onClick={refreshTikTokShowcase}
                          className="inline-flex items-center gap-1.5 rounded-[8px] border border-[#DCE2EA] bg-white px-3 py-1.5 text-xs font-semibold text-[#202124] hover:border-[#06458F] hover:text-[#06458F] disabled:opacity-50"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${refreshingTikTok ? 'animate-spin' : ''}`} aria-hidden="true" />
                          {refreshingTikTok ? 'Lädt …' : 'Aktualisieren'}
                        </button>
                      )}
                      {isConnectedInstagram && (
                        <button
                          type="button"
                          disabled={refreshingInstagram}
                          onClick={refreshInstagramShowcase}
                          className="inline-flex items-center gap-1.5 rounded-[8px] border border-[#DCE2EA] bg-white px-3 py-1.5 text-xs font-semibold text-[#202124] hover:border-[#06458F] hover:text-[#06458F] disabled:opacity-50"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${refreshingInstagram ? 'animate-spin' : ''}`} aria-hidden="true" />
                          {refreshingInstagram ? 'Lädt …' : 'Aktualisieren'}
                        </button>
                      )}
                      {isVerified && isOAuth && (
                        <button
                          type="button"
                          disabled={disconnectingId === acc.id}
                          onClick={() => disconnectAccount(acc.id, acc.platform)}
                          className="inline-flex items-center gap-1.5 rounded-[8px] border border-[#DCE2EA] bg-white px-3 py-1.5 text-xs font-semibold text-[#5C6470] hover:border-[#F2072A] hover:text-[#D10523] disabled:opacity-50"
                        >
                          <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
                          {disconnectingId === acc.id ? 'Trenne …' : 'Trennen'}
                        </button>
                      )}
                      {!isVerified && (
                        <button
                          type="button"
                          disabled={removingId === acc.id}
                          onClick={() => removeAccount(acc.id)}
                          title="Eintrag entfernen"
                          aria-label={`Eintrag ${acc.handle || acc.platform} entfernen`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-[#DCE2EA] bg-white text-[#5C6470] hover:border-[#F2072A] hover:text-[#D10523] disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Verbundenes TikTok-Profil (user.info.basic, user.info.profile, user.info.stats) */}
                  {isConnectedTikTok && tiktokProfile && (
                    <div className="mt-4 rounded-[10px] border border-[#DCE2EA] bg-white p-4">
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                        {/* Avatar */}
                        <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#DCE2EA] bg-[#EBF2FA] text-lg font-bold text-[#06458F]">
                          {tiktokProfile.avatarUrl && !avatarFailed ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={tiktokProfile.avatarUrl}
                              alt={`TikTok-Avatar von ${tiktokProfile.displayName}`}
                              referrerPolicy="no-referrer"
                              onError={() => setAvatarFailed(true)}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <span>{(tiktokProfile.displayName || tiktokProfile.username || 'T').slice(0, 1).toUpperCase()}</span>
                          )}
                        </div>

                        {/* Profil-Infos */}
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-bold text-[#202124]">
                              {tiktokProfile.displayName}
                            </h3>
                            {tiktokProfile.username && (
                              <span className="text-xs font-medium text-[#5C6470]">
                                @{tiktokProfile.username}
                              </span>
                            )}
                            {tiktokProfile.isVerified === true ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#EBF2FA] px-2.5 py-0.5 text-xs font-semibold text-[#06458F]">
                                <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                TikTok-Verifiziert: Ja
                              </span>
                            ) : tiktokProfile.isVerified === false ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[#DCE2EA] bg-[#F5F7FA] px-2.5 py-0.5 text-xs font-medium text-[#5C6470]">
                                TikTok-Verifiziert: Nein (Standardkonto)
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[#DCE2EA] bg-[#F5F7FA] px-2.5 py-0.5 text-xs font-medium text-[#5C6470]">
                                TikTok-Verifiziert: Keine Angabe
                              </span>
                            )}
                          </div>

                          <p className="text-xs leading-5 text-[#5C6470]">
                            <strong className="font-semibold text-[#202124]">Bio:</strong>{' '}
                            {tiktokProfile.bio ? tiktokProfile.bio : 'Keine Bio auf TikTok hinterlegt.'}
                          </p>

                          <div className="flex flex-wrap items-center gap-3 text-xs">
                            <a
                              href={tiktokProfile.profileDeepLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-semibold text-[#06458F] hover:underline"
                            >
                              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                              TikTok-Profil öffnen ({tiktokProfile.profileDeepLink.replace(/^https?:\/\//, '')})
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                          </div>

                          {/* 3-Spalten-Statistiken: Follower, Likes, Videoanzahl */}
                          <div className="grid grid-cols-3 gap-2.5 pt-2">
                            <div className="rounded-[8px] border border-[#DCE2EA] bg-[#F5F7FA] px-3 py-2">
                              <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-[#5C6470]">
                                <Users className="h-3 w-3 text-[#06458F]" aria-hidden="true" />
                                Follower
                              </p>
                              <p className="mt-0.5 font-mono text-base font-bold text-[#202124]">
                                {formatStat(tiktokProfile.followerCount)}
                              </p>
                            </div>
                            <div className="rounded-[8px] border border-[#DCE2EA] bg-[#F5F7FA] px-3 py-2">
                              <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-[#5C6470]">
                                <Heart className="h-3 w-3 text-[#06458F]" aria-hidden="true" />
                                Likes
                              </p>
                              <p className="mt-0.5 font-mono text-base font-bold text-[#202124]">
                                {formatStat(tiktokProfile.likesCount)}
                              </p>
                            </div>
                            <div className="rounded-[8px] border border-[#DCE2EA] bg-[#F5F7FA] px-3 py-2">
                              <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-[#5C6470]">
                                <Film className="h-3 w-3 text-[#06458F]" aria-hidden="true" />
                                Videos
                              </p>
                              <p className="mt-0.5 font-mono text-base font-bold text-[#202124]">
                                {formatStat(tiktokProfile.videoCount)}
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Verbundenes Instagram-Profil (instagram_basic via Meta Unified Login) */}
                  {isConnectedInstagram && instagramProfile && (
                    <div className="mt-4 rounded-[10px] border border-[#DCE2EA] bg-white p-4">
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                        <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#DCE2EA] bg-[#EBF2FA] text-lg font-bold text-[#06458F]">
                          {instagramProfile.avatarUrl && !igAvatarFailed ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={instagramProfile.avatarUrl}
                              alt={`Instagram-Avatar von ${instagramProfile.name}`}
                              referrerPolicy="no-referrer"
                              onError={() => setIgAvatarFailed(true)}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <span>{(instagramProfile.name || instagramProfile.username || 'I').slice(0, 1).toUpperCase()}</span>
                          )}
                        </div>

                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-bold text-[#202124]">
                              {instagramProfile.name}
                            </h3>
                            {instagramProfile.username && (
                              <span className="text-xs font-medium text-[#5C6470]">
                                @{instagramProfile.username}
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#EBF2FA] px-2.5 py-0.5 text-xs font-semibold text-[#06458F]">
                              <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              Instagram Professional ({instagramProfile.loginMode === 'unified' ? 'Unified Login' : 'Graph API'})
                            </span>
                          </div>

                          <p className="text-xs leading-5 text-[#5C6470]">
                            <strong className="font-semibold text-[#202124]">Bio:</strong>{' '}
                            {instagramProfile.bio ? instagramProfile.bio : 'Keine Bio auf Instagram hinterlegt.'}
                          </p>

                          <div className="flex flex-wrap items-center gap-3 text-xs">
                            <a
                              href={instagramProfile.profileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-semibold text-[#06458F] hover:underline"
                            >
                              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Instagram-Profil öffnen ({instagramProfile.profileUrl.replace(/^https?:\/\//, '')})
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                          </div>

                          <div className="grid grid-cols-2 gap-2.5 pt-2 sm:max-w-sm">
                            <div className="rounded-[8px] border border-[#DCE2EA] bg-[#F5F7FA] px-3 py-2">
                              <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-[#5C6470]">
                                <Users className="h-3 w-3 text-[#06458F]" aria-hidden="true" />
                                Follower
                              </p>
                              <p className="mt-0.5 font-mono text-base font-bold text-[#202124]">
                                {formatStat(instagramProfile.followerCount)}
                              </p>
                            </div>
                            <div className="rounded-[8px] border border-[#DCE2EA] bg-[#F5F7FA] px-3 py-2">
                              <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-[#5C6470]">
                                <Film className="h-3 w-3 text-[#06458F]" aria-hidden="true" />
                                Beiträge
                              </p>
                              <p className="mt-0.5 font-mono text-base font-bold text-[#202124]">
                                {formatStat(instagramProfile.mediaCount)}
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 1b. Deine letzten TikTok-Videos aus video.list (max. 5) */}
      {hasVerifiedTikTokOAuth && tiktokShowcase && (
        <div className="mt-5 rounded-[10px] border border-[#DCE2EA] bg-[#F5F7FA] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#202124]">Deine letzten TikTok-Videos</h3>
              <p className="mt-0.5 text-xs text-[#5C6470]">
                Öffentliche Videos direkt über die TikTok Display API (<code className="font-mono">video.list</code> · max. 5)
              </p>
            </div>
            <button
              type="button"
              disabled={refreshingTikTok}
              onClick={refreshTikTokShowcase}
              className="inline-flex items-center gap-1.5 rounded-[8px] border border-[#DCE2EA] bg-white px-3 py-1.5 text-xs font-semibold text-[#202124] hover:border-[#06458F] hover:text-[#06458F] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshingTikTok ? 'animate-spin' : ''}`} aria-hidden="true" />
              {refreshingTikTok ? 'Aktualisiere …' : 'Videos aktualisieren'}
            </button>
          </div>

          {tiktokShowcase.videosError && (
            <p className="mt-2.5 rounded-[8px] border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Hinweis: Die Videoliste konnte gerade nicht live aktualisiert werden ({tiktokShowcase.videosError}).
            </p>
          )}

          {tiktokVideos.length > 0 ? (
            <div className="mt-3.5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {tiktokVideos.map((video) => (
                <a
                  key={video.id}
                  href={video.shareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex flex-col overflow-hidden rounded-[10px] border border-[#DCE2EA] bg-white transition hover:border-[#06458F] hover:shadow-sm"
                >
                  <div className="relative aspect-[4/5] w-full overflow-hidden bg-[#EBF2FA]">
                    {video.coverImageUrl && !failedCovers[video.id] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={video.coverImageUrl}
                        alt={video.title}
                        referrerPolicy="no-referrer"
                        onError={() => setFailedCovers((prev) => ({ ...prev, [video.id]: true }))}
                        className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-[#5C6470]">
                        <Film className="h-6 w-6 text-[#06458F]/60" aria-hidden="true" />
                        <span className="text-[11px] font-medium">TikTok-Clip</span>
                      </div>
                    )}
                    <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/75 px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                      <Eye className="h-3 w-3" aria-hidden="true" />
                      {video.views.toLocaleString('de-DE')}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-2.5">
                    <p className="line-clamp-2 text-xs font-semibold leading-4 text-[#202124] group-hover:text-[#06458F]">
                      {video.title}
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-1 text-[11px] text-[#5C6470]">
                      <span>{formatGermanDate(video.createTime)}</span>
                      <span className="font-mono font-semibold text-[#202124]">
                        {video.views.toLocaleString('de-DE')} Views
                      </span>
                    </div>
                  </div>
                </a>
              ))}
            </div>
          ) : (
            <p className="mt-3 rounded-[8px] border border-[#DCE2EA] bg-white px-3.5 py-3 text-xs text-[#5C6470]">
              Aktuell wurden noch keine öffentlichen TikTok-Videos über <code className="font-mono">video.list</code> zurückgegeben. Sobald ein öffentlicher Clip auf diesem TikTok-Konto online ist, erscheint er hier mit Cover, Titel, Datum und Views.
            </p>
          )}
        </div>
      )}

      {/* 1b-IG. Deine letzten Instagram-Beiträge & Reels (instagram_basic + instagram_manage_insights, max. 5) */}
      {hasVerifiedInstagramOAuth && instagramShowcase && (
        <div className="mt-5 rounded-[10px] border border-[#DCE2EA] bg-[#F5F7FA] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#202124]">Deine letzten Instagram-Beiträge &amp; Reels</h3>
              <p className="mt-0.5 text-xs text-[#5C6470]">
                Direkt über die Meta Graph API (<code className="font-mono">instagram_basic</code> &amp; <code className="font-mono">instagram_manage_insights</code> · max. 5)
              </p>
            </div>
            <button
              type="button"
              disabled={refreshingInstagram}
              onClick={refreshInstagramShowcase}
              className="inline-flex items-center gap-1.5 rounded-[8px] border border-[#DCE2EA] bg-white px-3 py-1.5 text-xs font-semibold text-[#202124] hover:border-[#06458F] hover:text-[#06458F] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshingInstagram ? 'animate-spin' : ''}`} aria-hidden="true" />
              {refreshingInstagram ? 'Aktualisiere …' : 'Beiträge aktualisieren'}
            </button>
          </div>

          {instagramShowcase.mediaError && (
            <p className="mt-2.5 rounded-[8px] border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Hinweis: Die Instagram-Beiträge konnten gerade nicht live aktualisiert werden ({instagramShowcase.mediaError}).
            </p>
          )}

          {instagramMedia.length > 0 ? (
            <div className="mt-3.5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {instagramMedia.map((item) => (
                <a
                  key={item.id}
                  href={item.permalink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex flex-col overflow-hidden rounded-[10px] border border-[#DCE2EA] bg-white transition hover:border-[#06458F] hover:shadow-sm"
                >
                  <div className="relative aspect-[4/5] w-full overflow-hidden bg-[#EBF2FA]">
                    {item.thumbnailUrl && !failedIgCovers[item.id] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.thumbnailUrl}
                        alt={item.caption}
                        referrerPolicy="no-referrer"
                        onError={() => setFailedIgCovers((prev) => ({ ...prev, [item.id]: true }))}
                        className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-[#5C6470]">
                        <Film className="h-6 w-6 text-[#06458F]/60" aria-hidden="true" />
                        <span className="text-[11px] font-medium">{item.mediaType}</span>
                      </div>
                    )}
                    <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/75 px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                      <Eye className="h-3 w-3" aria-hidden="true" />
                      {item.views !== null ? item.views.toLocaleString('de-DE') : `${item.likes.toLocaleString('de-DE')} ♥`}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-2.5">
                    <p className="line-clamp-2 text-xs font-semibold leading-4 text-[#202124] group-hover:text-[#06458F]">
                      {item.caption}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#5C6470]">
                      <span>{formatGermanDate(item.timestamp)}</span>
                      <span className="font-mono font-semibold text-[#202124]">
                        {item.views !== null
                          ? `${item.views.toLocaleString('de-DE')} Views`
                          : `${item.likes.toLocaleString('de-DE')} Likes`}
                      </span>
                    </div>
                  </div>
                </a>
              ))}
            </div>
          ) : (
            <p className="mt-3 rounded-[8px] border border-[#DCE2EA] bg-white px-3.5 py-3 text-xs text-[#5C6470]">
              Aktuell wurden noch keine öffentlichen Instagram-Beiträge oder Reels gefunden. Sobald ein Beitrag auf diesem Konto online ist, erscheint er hier mit Vorschaubild, Text, Datum und Insights-Views.
            </p>
          )}
        </div>
      )}

      {/* 1c. Interne App-Review-Testkampagne (nur für explizit freigeschaltete Konten sichtbar) */}
      {canManageTikTokReviewCampaign && (
        <div className="mt-5 rounded-[10px] border border-[#06458F]/30 bg-[#EBF2FA]/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#06458F]">
                <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                Interner Review-Modus · nur für dein Konto sichtbar
              </p>
              <h3 className="mt-0.5 text-sm font-bold text-[#202124]">
                Interne Review-Testkampagne (TikTok &amp; Instagram · 0 € ohne Auszahlung)
              </h3>
              <p className="mt-1 text-xs leading-5 text-[#5C6470]">
                Exklusive <code className="font-mono">invite_only</code>-Testkampagne für das TikTok- und Meta-App-Review. Synchronisiert echte Views über die offiziellen APIs ohne echte Auszahlung und bleibt für alle anderen Creator unsichtbar.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {reviewCampaignPublicId ? (
                <Link
                  href="/konto/kampagnen"
                  className="inline-flex items-center gap-1.5 rounded-[8px] bg-[#06458F] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#053673]"
                >
                  Testkampagne öffnen ({reviewCampaignPublicId}) →
                </Link>
              ) : (
                <button
                  type="button"
                  disabled={busyReviewCampaign}
                  onClick={createInternalReviewCampaign}
                  className="inline-flex items-center gap-1.5 rounded-[8px] bg-[#06458F] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#053673] disabled:opacity-50"
                >
                  <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                  {busyReviewCampaign ? 'Wird angelegt …' : 'Interne Testkampagne anlegen'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. Weg 1 (Empfohlen): Direkt per OAuth verbinden */}
      {hasOAuthOption && (
        <div className="mt-6 rounded-[10px] border border-[#06458F]/25 bg-[#EBF2FA]/60 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.12em] text-[#06458F]">
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              Weg 1 · Empfohlen (kein Bio-Code nötig)
            </p>
            <span className="rounded-full border border-[#C4D7EF] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#06458F]">
              Zählt Views automatisch
            </span>
          </div>
          <p className="mt-1.5 text-xs leading-5 text-[#5C6470]">
            Einmal per offizieller Schnittstelle verbinden, dann wird dein Kanal sofort verifiziert und deine Kampagnen-Views werden automatisch gezählt.
            {oauthEnabled.instagram ? ' Für Instagram genügt ein kostenloses Creator- oder Business-Konto (keine Facebook-Seite nötig).' : ''}
          </p>
          <div className="mt-4 flex flex-wrap gap-2.5">
            {oauthEnabled.instagram && (
              <a
                href={instagramStartHref}
                className="btn-press inline-flex min-h-[42px] items-center gap-2 rounded-[8px] bg-[#06458F] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#053673]"
              >
                Mit Instagram verbinden →
              </a>
            )}
            {oauthEnabled.tiktok && (
              <a
                href={tiktokStartHref}
                className="btn-press inline-flex min-h-[42px] items-center gap-2 rounded-[8px] bg-[#062A59] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#06458F]"
              >
                Mit TikTok verbinden →
              </a>
            )}
          </div>
        </div>
      )}

      {/* 3. Weg 2 (Alternative): Bio-Code (klar getrennt & aufklappbar, wenn OAuth verfuegbar ist) */}
      <details
        open={!hasOAuthOption || hasOpenBioCode}
        className="group mt-5 rounded-[10px] border border-[#DCE2EA] bg-[#F5F7FA]/60"
      >
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 text-sm font-semibold text-[#202124] [&::-webkit-details-marker]:hidden">
          <span>
            {hasOAuthOption
              ? 'Weg 2 · Alternative ohne App-Login (Bio-Code, z. B. für YouTube oder ohne Facebook-Seite)'
              : 'Kanal per Bio-Code verifizieren (ohne Passwort, ohne App-Zugriff)'}
          </span>
          <ChevronDown
            className="h-4 w-4 shrink-0 text-[#5C6470] transition-transform duration-150 group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>
        <div className="border-t border-[#DCE2EA] px-4 pb-4 pt-3.5">
          <p className="text-xs leading-5 text-[#5C6470]">
            Nur nötig, wenn du Weg 1 nicht nutzt: Erzeuge einen kurzen Code, füge ihn 30 Sekunden in deine Profil-Bio ein, klicke auf „Bio jetzt prüfen“ und lösche ihn danach sofort wieder.
          </p>
          <form onSubmit={startVerification} className="mt-3.5 grid gap-3 sm:grid-cols-[160px_1fr_auto] sm:items-end">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-[#202124]">Plattform</span>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value as 'instagram' | 'tiktok' | 'youtube')}
                className={fieldClass}
              >
                <option value="instagram">Instagram</option>
                <option value="tiktok">TikTok</option>
                <option value="youtube">YouTube</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-[#202124]">Handle oder Profil-Link</span>
              <input
                type="text"
                maxLength={250}
                value={handle}
                onChange={(e) => {
                  setHandle(e.target.value);
                  if (error) setError('');
                }}
                placeholder={platform === 'tiktok' ? '@deinhandle oder https://tiktok.com/@...' : '@deinhandle oder Profil-URL'}
                className={fieldClass}
              />
            </label>
            <button
              type="submit"
              disabled={busyStart}
              className="rounded-[8px] border border-[#06458F] bg-white px-4 py-2.5 text-sm font-semibold text-[#06458F] transition hover:bg-[#06458F] hover:text-white disabled:opacity-50"
            >
              {busyStart ? 'Erzeuge Code …' : 'Bio-Code erzeugen'}
            </button>
          </form>
        </div>
      </details>
    </section>
  );
}
