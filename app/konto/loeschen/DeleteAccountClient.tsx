'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft, CheckCircle2, Mail, ShieldAlert, Trash2 } from 'lucide-react';
import type { CreatorDeletionPreview } from '@/app/lib/creator-account-deletion';
import OtpInput from '@/app/components/auth/OtpInput';
import ResendTimer from '@/app/components/auth/ResendTimer';
import InlineError from '@/app/components/auth/InlineError';

function formatEur(cents: number): string {
  return `${(cents / 100).toLocaleString('de-DE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} €`;
}

export default function DeleteAccountClient({
  initialPreview,
  fromApp = false,
}: {
  initialPreview: CreatorDeletionPreview | null;
  fromApp?: boolean;
}) {
  const [preview, setPreview] = useState<CreatorDeletionPreview | null>(initialPreview);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [deletedResult, setDeletedResult] = useState<{
    mode: 'hard_delete' | 'anonymize_retain_tax';
    hasOpenBalance: boolean;
  } | null>(null);

  // Inline-OTP-Login fuer Nutzer, die ueber den Play-Store-Weblink kommen
  const [email, setEmail] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loginNotice, setLoginNotice] = useState('');
  const [cooldown, setCooldown] = useState(60);
  const [resendTrigger, setResendTrigger] = useState(0);

  const backHref = fromApp ? '/konto/app?tab=profil' : '/konto';

  const requestCode = async (e?: FormEvent) => {
    e?.preventDefault();
    setLoginBusy(true);
    setLoginError('');
    setLoginNotice('');
    try {
      const res = await fetch('/api/creator/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Code konnte nicht angefordert werden.');
      }
      setOtpSent(true);
      setLoginNotice(data.message || 'Der 6-stellige Code wurde versendet.');
      setCooldown(Number(data.resendCooldownSec || 60));
      setResendTrigger((n) => n + 1);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Anmeldung fehlgeschlagen.');
    } finally {
      setLoginBusy(false);
    }
  };

  const verifyCode = async (codeValue: string) => {
    setLoginBusy(true);
    setLoginError('');
    try {
      const res = await fetch('/api/creator/login/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code: codeValue, rememberMe: false }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Code ungültig.');
      }
      const previewRes = await fetch('/api/creator/account/delete', { cache: 'no-store' });
      const previewData = await previewRes.json();
      if (!previewRes.ok || !previewData.success) {
        throw new Error(previewData.error || 'Kontostatus konnte nicht geladen werden.');
      }
      setPreview(previewData.preview);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Code-Prüfung fehlgeschlagen.');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleDelete = async (e: FormEvent) => {
    e.preventDefault();
    setDeleting(true);
    setDeleteError('');
    try {
      const res = await fetch('/api/creator/account/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: confirmText }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Konto konnte nicht gelöscht werden.');
      }
      setDeletedResult({
        mode: data.mode,
        hasOpenBalance: Boolean(data.hasOpenBalance),
      });
      setPreview(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Löschung fehlgeschlagen.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="mb-6">
        <Link
          href={backHref}
          className="inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-[#06458F] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{fromApp ? 'Zurück zur App' : 'Zurück zum Creator-Konto'}</span>
        </Link>
      </div>

      <div className="rounded-2xl border border-[#DCE2EA] bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-[#D93025]">
            <Trash2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-[#202124]">
              UGC VZ Creator-Konto löschen
            </h1>
            <p className="mt-1 text-sm text-[#5C6470]">
              Selbstständige Kontolöschung gemäß DSGVO Art. 17 für die UGC VZ Creator App und ugc-vz.de.
            </p>
          </div>
        </div>

        {/* Transparenzhinweis: Pflichtangaben fuer DSGVO & Google Play */}
        <div className="mt-6 space-y-3 rounded-xl border border-[#DCE2EA] bg-[#F5F7FA] p-4 text-sm text-[#202124]">
          <p className="font-semibold">Was bei der Löschung passiert:</p>
          <ul className="list-disc space-y-1.5 pl-5 text-[#5C6470]">
            <li>
              <strong className="text-[#202124]">Sofort entfernt:</strong> Öffentliches Creator-Profil,
              Kontakt-E-Mail, Telefonnummer, verknüpfte Social-Media-Kanäle inkl. OAuth-Tokens,
              Portfolio-Links, Profilbild/Avatar, KI-Steckbrief und aktive Login-Sitzungen.
            </li>
            <li>
              <strong className="text-[#202124]">Ohne Abrechnungen:</strong> Dein Datensatz wird
              sofort und vollständig aus der Datenbank gelöscht.
            </li>
            <li>
              <strong className="text-[#202124]">Mit Auszahlungen / Gutschriften:</strong> Dein Profil
              wird sofort anonymisiert, aus der Suche entfernt und dauerhaft gesperrt. Lediglich
              gesetzlich aufbewahrungspflichtige Abrechnungs- und Steuerbelege (Gutschriften,
              Auszahlungen, DAC7-Angaben) bleiben gemäß § 147 AO / § 257 HGB für 10 Jahre archiviert.
            </li>
          </ul>
        </div>

        {deletedResult ? (
          <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-950">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
              <div className="space-y-2">
                <p className="font-bold">Dein Creator-Konto wurde erfolgreich gelöscht.</p>
                {deletedResult.mode === 'hard_delete' ? (
                  <p>
                    Alle Profildaten, Kontaktdaten, Social-Verknüpfungen und Sitzungen wurden
                    vollständig und unwiderruflich entfernt.
                  </p>
                ) : (
                  <p>
                    Dein Profil wurde sofort anonymisiert, aus dem Verzeichnis entfernt und dein
                    Zugang dauerhaft gesperrt. Bestehende Abrechnungs- und Steuerbelege bleiben
                    ausschließlich zur Erfüllung gesetzlicher Aufbewahrungspflichten (10 Jahre)
                    gesichert.
                  </p>
                )}
                {deletedResult.hasOpenBalance && (
                  <p className="font-medium">
                    Hinweis zu offenem Guthaben: Falls noch eine Auszahlung aussteht, melde dich
                    bitte mit deiner bisherigen E-Mail-Adresse unter{' '}
                    <a href="mailto:hi@ugc-vz.de" className="underline">
                      hi@ugc-vz.de
                    </a>
                    .
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : preview ? (
          <form onSubmit={handleDelete} className="mt-6 space-y-5">
            <div className="rounded-xl border border-[#DCE2EA] p-4 text-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#5C6470]">
                Angemeldetes Konto
              </p>
              <p className="mt-1 font-bold text-[#202124]">
                {preview.displayName || preview.publicId}
              </p>
              <p className="text-xs text-[#5C6470]">
                ID: {preview.publicId}
                {preview.email ? ` · ${preview.email}` : ''}
              </p>

              <div className="mt-3">
                {preview.mode === 'hard_delete' ? (
                  <span className="inline-flex rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
                    Vollständige Sofort-Löschung (keine Finanzbelege vorhanden)
                  </span>
                ) : (
                  <span className="inline-flex rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
                    Sofort-Anonymisierung + gesetzliche Aufbewahrung bestehender Belege (
                    {preview.financialRecords.creditNotesCount} Gutschriften,{' '}
                    {preview.financialRecords.payoutsCount} Auszahlungen)
                  </span>
                )}
              </div>
            </div>

            {preview.hasOpenBalance && (
              <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
                <div>
                  <p className="font-bold">Hinweis: Es besteht noch offenes Guthaben</p>
                  <p className="mt-1">
                    Ausstehend: <strong>{formatEur(preview.financialRecords.pendingCents)}</strong> ·
                    Verfügbar: <strong>{formatEur(preview.financialRecords.availableCents)}</strong>.
                    Wenn du dein Konto jetzt löschst, sperren wir den Zugang sofort. Du kannst dir
                    verfügbares Guthaben vorher noch im Auszahlungsbereich auszahlen lassen.
                  </p>
                </div>
              </div>
            )}

            <div>
              <label htmlFor="confirm-delete" className="mb-1.5 block text-sm font-semibold text-[#202124]">
                Zur Bestätigung bitte <span className="font-mono text-[#D93025]">LOESCHEN</span> eintippen:
              </label>
              <input
                id="confirm-delete"
                type="text"
                autoComplete="off"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="LOESCHEN"
                required
                className="w-full rounded-xl border border-[#DCE2EA] px-4 py-3 text-sm text-[#202124] outline-none focus:border-[#D93025] focus:ring-4 focus:ring-red-100"
              />
            </div>

            {deleteError && <InlineError message={deleteError} />}

            <button
              type="submit"
              disabled={deleting || !['loeschen', 'löschen'].includes(confirmText.trim().toLowerCase())}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#D93025] px-5 text-sm font-semibold text-white transition hover:bg-[#B3261E] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              <span>{deleting ? 'Konto wird gelöscht…' : 'Creator-Konto unwiderruflich löschen'}</span>
            </button>
          </form>
        ) : (
          <div className="mt-6 space-y-6">
            <div className="rounded-xl border border-[#DCE2EA] p-5">
              <h2 className="text-base font-bold text-[#202124]">
                1. Anmelden und Konto direkt löschen
              </h2>
              <p className="mt-1 text-sm text-[#5C6470]">
                Bestätige kurz deine E-Mail-Adresse mit einem 6-stelligen Einmalcode, damit niemand
                anders dein Profil löschen kann.
              </p>

              {!otpSent ? (
                <form onSubmit={requestCode} className="mt-4 space-y-3">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="deine-email@beispiel.de"
                    className="w-full rounded-xl border border-[#DCE2EA] px-4 py-3 text-sm text-[#202124] outline-none focus:border-[#06458F] focus:ring-4 focus:ring-[#06458F]/10"
                  />
                  {loginError && <InlineError message={loginError} />}
                  <button
                    type="submit"
                    disabled={loginBusy}
                    className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#06458F] px-5 text-sm font-semibold text-white hover:bg-[#053673] disabled:opacity-50"
                  >
                    {loginBusy ? 'Code wird gesendet…' : '6-stelligen Bestätigungscode anfordern'}
                  </button>
                </form>
              ) : (
                <div className="mt-4 space-y-4">
                  {loginNotice && (
                    <p className="rounded-lg bg-[#EBF2FA] px-3.5 py-2.5 text-xs text-[#06458F]">
                      {loginNotice}
                    </p>
                  )}
                  <OtpInput
                    value={otpCode}
                    onChange={setOtpCode}
                    onComplete={verifyCode}
                    disabled={loginBusy}
                    hasError={Boolean(loginError)}
                  />
                  {loginError && <InlineError message={loginError} />}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5C6470]">
                    <ResendTimer
                      initialSeconds={cooldown}
                      resetTrigger={resendTrigger}
                      onResend={() => requestCode()}
                      disabled={loginBusy}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setOtpSent(false);
                        setOtpCode('');
                        setLoginError('');
                      }}
                      className="font-semibold text-[#06458F] underline"
                    >
                      Andere E-Mail nutzen
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[#DCE2EA] bg-[#F5F7FA] p-4 text-sm text-[#5C6470]">
              <p className="flex items-center gap-2 font-semibold text-[#202124]">
                <Mail className="h-4 w-4 text-[#06458F]" aria-hidden="true" />
                <span>2. Alternativ per E-Mail (kein Zugriff mehr aufs Postfach)</span>
              </p>
              <p className="mt-1">
                Schreib uns einfach an{' '}
                <a
                  href="mailto:hi@ugc-vz.de?subject=Konto%20l%C3%B6schen%20(UGC%20VZ%20Creator)"
                  className="font-semibold text-[#06458F] underline"
                >
                  hi@ugc-vz.de
                </a>{' '}
                mit dem Betreff „Konto löschen“ und deinem Handle bzw. deiner bisherigen E-Mail-Adresse.
                Wir bearbeiten Löschanfragen innerhalb von 72 Stunden.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
