'use client';

import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Check, FileText, Mail, Plus, Sparkles, Upload, X } from 'lucide-react';
import { trackUGCEvents } from '../lib/analytics';
import { CREATOR_TAXONOMY } from '../lib/creator-taxonomy';
import OtpInput from '../components/auth/OtpInput';
import ResendTimer from '../components/auth/ResendTimer';
import InlineError from '../components/auth/InlineError';
import NetworkLogo from '../components/NetworkLogo';

type SocialPlatformChoice = 'tiktok' | 'instagram' | 'youtube' | 'linkedin';

type ExtraSocialEntry = {
  platform: SocialPlatformChoice;
  handle: string;
};

type CreatorFormState = {
  email: string;
  socialPlatform: SocialPlatformChoice;
  socialHandle: string;
  extraSocials: ExtraSocialEntry[];
  selectedTopics: string[];
  selectedFormats: string[];
  city: string;
  portfolioLinks: string;
  rateText: string;
  equipment: string;
  industries: string;
  reachText: string;
  specialTraits: string;
  steckbriefMotto: string;
  steckbriefGroups: string[];
  platformConsent: boolean;
  projectConsent: boolean;
  newsletterConsent: boolean;
  website: string;
};

const DRAFT_KEY = 'ugc-vz-creator-draft-v2';

const initialState: CreatorFormState = {
  email: '',
  socialPlatform: 'tiktok',
  socialHandle: '',
  extraSocials: [],
  selectedTopics: [],
  selectedFormats: ['TikTok', 'Instagram Reels'],
  city: '',
  portfolioLinks: '',
  rateText: '',
  equipment: '',
  industries: '',
  reachText: '',
  specialTraits: '',
  steckbriefMotto: '',
  steckbriefGroups: [],
  platformConsent: false,
  projectConsent: false,
  newsletterConsent: false,
  website: '',
};

const STEPS = [
  { title: "Los geht's", description: 'Deine E-Mail und dein Kanalname reichen für den Start. Optional füllt unsere KI deinen Steckbrief direkt vor.' },
  { title: 'Was du machst', description: 'Wähle bis zu 3 Themen, deine Formate und optional deine Stadt.' },
  { title: 'Fast fertig', description: 'Portfolio, Preis und Steckbrief-Motto sind optional. Danach kommt dein 6-stelliger Code.' },
];

const FORMAT_CHIPS = [
  'TikTok',
  'Instagram Reels',
  'YouTube Shorts',
  'YouTube-Videos',
  'LinkedIn-Posts',
  'Produktdemo',
  'Unboxing',
  'Testimonial',
  'Voiceover',
  'Fotos',
];

const fieldClass =
  'min-h-[48px] w-full rounded-[12px] border border-[#DCE2EA] bg-white px-4 py-3 text-sm text-[#202124] outline-none transition-colors focus:border-[#06458F] focus:ring-4 focus:ring-[#06458F]/15';
const labelClass = 'mb-1.5 block text-sm font-semibold text-[#202124]';

const splitLinks = (value: string) =>
  value
    .split(/[\n,]+/)
    .map((link) => link.trim())
    .filter(Boolean);

function buildSocialUrl(platform: SocialPlatformChoice, rawHandle: string): string {
  const trimmed = rawHandle.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^(?:www\.|tiktok\.|instagram\.|youtube\.|youtu\.be\/|linkedin\.)/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  const clean = trimmed.replace(/^@+/, '').replace(/\s+/g, '');
  if (!clean) return '';
  if (platform === 'instagram') return `https://instagram.com/${clean}`;
  if (platform === 'youtube') return `https://www.youtube.com/@${clean}`;
  if (platform === 'linkedin') return `https://www.linkedin.com/in/${clean.replace(/^in\//i, '')}`;
  return `https://tiktok.com/@${clean}`;
}

function detectSocialPlatform(url: string): SocialPlatformChoice {
  if (/instagram/i.test(url)) return 'instagram';
  if (/youtube|youtu\.be/i.test(url)) return 'youtube';
  if (/linkedin/i.test(url)) return 'linkedin';
  return 'tiktok';
}

function getPlatformPlaceholder(platform: SocialPlatformChoice): string {
  if (platform === 'instagram') return '@dein.instagram';
  if (platform === 'linkedin') return 'linkedin.com/in/dein-profil';
  if (platform === 'youtube') return '@dein.kanal oder youtube.com/@...';
  return '@dein.tiktok';
}

function extractDisplayHandle(rawHandle: string, socialUrl: string): string {
  const trimmed = rawHandle.trim();
  if (trimmed && (/^https?:\/\//i.test(trimmed) || /^(?:www\.|tiktok\.|instagram\.|youtube\.|youtu\.be\/|linkedin\.)/i.test(trimmed))) {
    try {
      const segments = new URL(socialUrl).pathname.split('/').filter(Boolean);
      const segment = segments.length >= 2 && ['channel', 'c', 'user', 'in'].includes(segments[0].toLowerCase())
        ? segments[1]
        : segments[0];
      if (segment) return segment.replace(/^@+/, '');
    } catch {
      // Fallback below
    }
  }
  return trimmed.replace(/^@+/, '');
}

export default function CreatorRegistrationForm({
  verified: verifiedProp = false,
  newlyVerified: newlyVerifiedProp = false,
  invalid: invalidProp = false,
  failed: failedProp = false,
}: {
  verified?: boolean;
  newlyVerified?: boolean;
  invalid?: boolean;
  failed?: boolean;
}) {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<CreatorFormState>(initialState);
  const [hydrated, setHydrated] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  const [resendKey, setResendKey] = useState(0);
  const [message, setMessage] = useState('');
  const [autofillConsent, setAutofillConsent] = useState(false);
  const [autofillPdf, setAutofillPdf] = useState<File | null>(null);
  const [autofillBusy, setAutofillBusy] = useState(false);
  const [autofillNotice, setAutofillNotice] = useState('');
  const [autofillExtraSocials, setAutofillExtraSocials] = useState<string[]>([]);
  const [urlFlags, setUrlFlags] = useState({ verified: false, newlyVerified: false, invalid: false, failed: false });
  const startedRef = useRef(false);
  const confirmedRef = useRef(false);

  const verified = verifiedProp || urlFlags.verified;
  const newlyVerified = newlyVerifiedProp || urlFlags.newlyVerified;
  const invalid = invalidProp || urlFlags.invalid;
  const failed = failedProp || urlFlags.failed;

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const isVerified = params.get('verified') === '1';
      const isConfirmed = isVerified && params.get('confirmed') === '1';
      const isInvalid = params.get('invalid') === '1';
      const isFailed = params.get('error') === '1';
      if (isVerified || isInvalid || isFailed) {
        setUrlFlags({ verified: isVerified, newlyVerified: isConfirmed, invalid: isInvalid, failed: isFailed });
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!newlyVerified || confirmedRef.current) return;
    confirmedRef.current = true;
    trackUGCEvents.registrationConfirmed();
    const url = new URL(window.location.href);
    url.searchParams.delete('confirmed');
    window.history.replaceState(window.history.state, '', url);
  }, [newlyVerified]);

  useEffect(() => {
    try {
      const draft = window.localStorage.getItem(DRAFT_KEY);
      if (draft) {
        const parsed = JSON.parse(draft);
        setForm({
          ...initialState,
          ...parsed,
          extraSocials: Array.isArray(parsed?.extraSocials)
            ? parsed.extraSocials
                .filter((item: unknown): item is ExtraSocialEntry => Boolean(item && typeof item === 'object'))
                .slice(0, 7)
            : [],
        });
      }
    } catch {
      // ignore
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated || submittedEmail) return;
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(form));
    } catch {
      // ignore
    }
  }, [form, hydrated, submittedEmail]);

  const progressPct = useMemo(() => Math.round(((step + 1) / STEPS.length) * 100), [step]);

  const update = <K extends keyof CreatorFormState>(key: K, value: CreatorFormState[K]) => {
    if (!startedRef.current) {
      startedRef.current = true;
      trackUGCEvents.registrationStart();
      trackUGCEvents.registrationStep(1);
    }
    setForm((current) => ({ ...current, [key]: value }));
    if (message) setMessage('');
  };

  const addExtraSocial = () => {
    setMessage('');
    setForm((current) => {
      if (current.extraSocials.length >= 7) return current;
      const used = new Set<SocialPlatformChoice>([
        current.socialPlatform,
        ...current.extraSocials.map((item) => item.platform),
      ]);
      const order: SocialPlatformChoice[] = ['tiktok', 'instagram', 'youtube', 'linkedin'];
      const nextPlatform = order.find((p) => !used.has(p)) || 'instagram';
      return {
        ...current,
        extraSocials: [...current.extraSocials, { platform: nextPlatform, handle: '' }],
      };
    });
  };

  const updateExtraSocial = (index: number, patch: Partial<ExtraSocialEntry>) => {
    setMessage('');
    setForm((current) => ({
      ...current,
      extraSocials: current.extraSocials.map((item, idx) => (idx === index ? { ...item, ...patch } : item)),
    }));
  };

  const removeExtraSocial = (index: number) => {
    setMessage('');
    setForm((current) => ({
      ...current,
      extraSocials: current.extraSocials.filter((_, idx) => idx !== index),
    }));
  };

  const toggleTopic = (label: string) => {
    setMessage('');
    setForm((current) => {
      if (current.selectedTopics.includes(label)) {
        return { ...current, selectedTopics: current.selectedTopics.filter((item) => item !== label) };
      }
      if (current.selectedTopics.length >= 3) {
        setMessage('Wähle bitte maximal 3 Themenkategorien aus.');
        return current;
      }
      return { ...current, selectedTopics: [...current.selectedTopics, label] };
    });
  };

  const toggleFormat = (label: string) => {
    setMessage('');
    setForm((current) => ({
      ...current,
      selectedFormats: current.selectedFormats.includes(label)
        ? current.selectedFormats.filter((item) => item !== label)
        : [...current.selectedFormats, label],
    }));
  };

  const validateStep = () => {
    if (step === 0) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(form.email.trim())) {
        setMessage('Bitte gib eine gültige E-Mail-Adresse an.');
        return false;
      }
      if (!buildSocialUrl(form.socialPlatform, form.socialHandle)) {
        setMessage('Bitte gib deinen TikTok-, Instagram-, YouTube- oder LinkedIn-Kanal an.');
        return false;
      }
    }
    if (step === 1) {
      if (form.selectedTopics.length === 0) {
        setMessage('Bitte wähle mindestens ein Thema aus.');
        return false;
      }
      if (form.selectedFormats.length === 0) {
        setMessage('Bitte wähle mindestens ein Format aus.');
        return false;
      }
    }
    if (step === 2) {
      if (!form.platformConsent || !form.projectConsent) {
        setMessage('Bitte bestätige die beiden Pflicht-Einwilligungen.');
        return false;
      }
    }
    return true;
  };

  const next = () => {
    if (!validateStep()) return;
    trackUGCEvents.registrationStep(Math.min(step + 2, STEPS.length));
    setStep((current) => Math.min(current + 1, STEPS.length - 1));
  };

  const runAiAutofill = async () => {
    setMessage('');
    setAutofillNotice('');
    const currentSocialUrl = buildSocialUrl(form.socialPlatform, form.socialHandle);
    const allSocialUrls = Array.from(
      new Set(
        [
          currentSocialUrl,
          ...form.extraSocials.map((item) => buildSocialUrl(item.platform, item.handle)),
        ].filter(Boolean),
      ),
    );
    if (allSocialUrls.length === 0 && !autofillPdf) {
      setMessage('Gib zuerst deinen Kanal-Link an oder wähle ein PDF-Portfolio zum Auslesen aus.');
      return;
    }
    if (!autofillConsent) {
      setMessage('Bitte setze zuerst das Häkchen für die einmalige KI-Steckbrief-Analyse.');
      return;
    }

    setAutofillBusy(true);
    try {
      const fd = new FormData();
      fd.append('consent', 'true');
      if (allSocialUrls.length > 0) fd.append('socialUrls', allSocialUrls.join('\n'));
      if (form.portfolioLinks.trim()) fd.append('portfolioUrls', form.portfolioLinks.trim());
      if (autofillPdf) fd.append('pdf', autofillPdf);

      const res = await fetch('/api/creators/autofill', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !data.autofill) {
        throw new Error(data?.error || 'Automatisches Ausfüllen hat gerade nicht geklappt.');
      }

      const ai = data.autofill as {
        city?: string;
        topicLabels?: string[];
        formats?: string[];
        rateText?: string;
        equipment?: string;
        industries?: string;
        reachText?: string;
        specialTraits?: string;
        steckbriefMotto?: string;
        steckbriefGroups?: string[];
        detectedSocialUrls?: string[];
        detectedPortfolioUrls?: string[];
      };

      const detectedSocials = Array.isArray(ai.detectedSocialUrls) ? ai.detectedSocialUrls : [];
      if (detectedSocials.length > 0) {
        setAutofillExtraSocials(detectedSocials);
      }

      setForm((current) => {
        let nextPlatform = current.socialPlatform;
        let nextHandle = current.socialHandle;
        if (!nextHandle.trim() && detectedSocials[0]) {
          const firstUrl = detectedSocials[0];
          nextHandle = firstUrl;
          nextPlatform = detectSocialPlatform(firstUrl);
        }

        const primaryResolved = buildSocialUrl(nextPlatform, nextHandle).toLowerCase();
        const existingExtras = [...current.extraSocials];
        const existingUrls = new Set(
          [
            primaryResolved,
            ...existingExtras.map((item) => buildSocialUrl(item.platform, item.handle).toLowerCase()),
          ].filter(Boolean),
        );
        for (const detectedUrl of detectedSocials) {
          if (existingExtras.length >= 7) break;
          const normalized = detectedUrl.trim().toLowerCase();
          if (!normalized || existingUrls.has(normalized)) continue;
          existingUrls.add(normalized);
          existingExtras.push({
            platform: detectSocialPlatform(detectedUrl),
            handle: detectedUrl,
          });
        }

        const mergedPortfolio = Array.from(
          new Set([
            ...splitLinks(current.portfolioLinks),
            ...(Array.isArray(ai.detectedPortfolioUrls) ? ai.detectedPortfolioUrls : []),
          ]),
        ).slice(0, 15);

        return {
          ...current,
          socialPlatform: nextPlatform,
          socialHandle: nextHandle,
          extraSocials: existingExtras,
          selectedTopics:
            Array.isArray(ai.topicLabels) && ai.topicLabels.length > 0
              ? ai.topicLabels.slice(0, 3)
              : current.selectedTopics,
          selectedFormats:
            Array.isArray(ai.formats) && ai.formats.length > 0
              ? ai.formats.filter((f) => FORMAT_CHIPS.includes(f))
              : current.selectedFormats,
          city: ai.city || current.city,
          rateText: ai.rateText || current.rateText,
          equipment: ai.equipment || current.equipment,
          industries: ai.industries || current.industries,
          reachText: ai.reachText || current.reachText,
          specialTraits: ai.specialTraits || current.specialTraits,
          steckbriefMotto: ai.steckbriefMotto || current.steckbriefMotto,
          steckbriefGroups:
            Array.isArray(ai.steckbriefGroups) && ai.steckbriefGroups.length > 0
              ? ai.steckbriefGroups.slice(0, 8)
              : current.steckbriefGroups,
          portfolioLinks: mergedPortfolio.join('\n'),
        };
      });

      const summaryParts = [
        ai.topicLabels?.length ? `${ai.topicLabels.length} Themen` : '',
        ai.formats?.length ? `${ai.formats.length} Formate` : '',
        ai.steckbriefGroups?.length ? `${ai.steckbriefGroups.length} Gruppen` : '',
        ai.city ? `Stadt ${ai.city}` : '',
        ai.rateText ? 'Preisvorstellung' : '',
      ].filter(Boolean);

      setAutofillNotice(
        summaryParts.length > 0
          ? `Steckbrief vorbefüllt (${summaryParts.join(', ')}). Prüfe kurz die nächsten Schritte und passe alles nach Wunsch an.`
          : 'Links ausgelesen und übernommen. Prüfe jetzt kurz die nächsten Schritte.',
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Automatisches Ausfüllen fehlgeschlagen.');
    } finally {
      setAutofillBusy(false);
    }
  };

  const sendRegistration = async () => {
    setSubmitting(true);
    setMessage('');
    try {
      const socialUrl = buildSocialUrl(form.socialPlatform, form.socialHandle);
      const cleanHandle = extractDisplayHandle(form.socialHandle, socialUrl);
      const extraSocialUrls = form.extraSocials
        .map((item) => buildSocialUrl(item.platform, item.handle))
        .filter(Boolean);
      const mergedSocialLinks = Array.from(
        new Set([socialUrl, ...extraSocialUrls, ...autofillExtraSocials].filter(Boolean)),
      ).slice(0, 8);
      const response = await fetch('/api/creators/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanHandle,
          stageName: cleanHandle,
          email: form.email.trim(),
          socialPlatform: form.socialPlatform,
          socialHandle: form.socialHandle.trim(),
          socialLinks: mergedSocialLinks,
          topics: form.selectedTopics.join(', '),
          preferredContent: form.selectedFormats.join(', '),
          city: form.city.trim(),
          portfolioLinks: splitLinks(form.portfolioLinks),
          rateText: form.rateText.trim(),
          equipment: form.equipment.trim(),
          industries: form.industries.trim(),
          reachText: form.reachText.trim(),
          specialTraits: form.specialTraits.trim(),
          steckbriefMotto: form.steckbriefMotto.trim(),
          steckbriefGroups: form.steckbriefGroups,
          platformConsent: form.platformConsent,
          projectConsent: form.projectConsent,
          newsletterConsent: form.newsletterConsent,
          website: form.website,
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || 'Anmeldung fehlgeschlagen.');
      }

      setSubmittedEmail(form.email.trim().toLowerCase());
      setResendKey((k) => k + 1);
      trackUGCEvents.registrationSubmitted();
      try {
        window.localStorage.removeItem(DRAFT_KEY);
      } catch {
        // ignore
      }
    } catch (error) {
      trackUGCEvents.registrationError();
      setMessage(error instanceof Error ? error.message : 'Anmeldung fehlgeschlagen. Bitte versuche es erneut.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!validateStep()) return;
    await sendRegistration();
  };

  const verifyOtpCode = async (rawCode: string) => {
    setMessage('');
    const cleanCode = rawCode.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      setMessage('Bitte gib den 6-stelligen Code aus deiner E-Mail ein.');
      setShakeKey((k) => k + 1);
      return;
    }
    setVerifying(true);
    try {
      const res = await fetch('/api/creators/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: submittedEmail, code: cleanCode }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setShakeKey((k) => k + 1);
        throw new Error(data.error || 'Code ungültig oder abgelaufen.');
      }
      trackUGCEvents.registrationConfirmed();
      window.location.assign(data.redirectTo || '/konto/kampagnen');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Bestätigung fehlgeschlagen.');
      setVerifying(false);
    }
  };

  const handleVerifyForm = async (event: FormEvent) => {
    event.preventDefault();
    await verifyOtpCode(otpCode);
  };

  return (
    <section id="creator-form" className="scroll-mt-20 bg-white px-5 py-16 sm:px-8 sm:py-20">
      <div className="mx-auto max-w-[680px]">
        {verified && (
          <div className="mb-6 rounded-[20px] border border-[#1F9D55]/30 bg-[#EBF2FA]/25 p-5" role="status">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#062A59] text-[#F2072A]">
                <Check size={15} aria-hidden="true" />
              </span>
              <div>
                <p className="font-display font-bold text-[#202124]">Dein Konto ist bestätigt</p>
                <p className="mt-1 text-sm text-[#5C6470]">
                  Du kannst dich jetzt direkt in deinem Konto anmelden und offene Kampagnen ansehen.
                </p>
                <Link
                  href="/konto"
                  className="mt-3 inline-flex min-h-[40px] items-center rounded-full bg-[#06458F] px-4 text-xs font-semibold text-[#F5F7FA]"
                >
                  Zum Creator-Konto
                </Link>
              </div>
            </div>
          </div>
        )}

        {(invalid || failed) && (
          <div className="mb-6 rounded-[20px] border border-[#E8A317]/40 bg-amber-50 p-5 text-sm text-[#202124]" role="alert">
            {invalid
              ? 'Der Bestätigungslink ist ungültig oder abgelaufen. Melde dich unten einfach erneut an, um einen frischen Code zu erhalten.'
              : 'Die Bestätigung konnte gerade nicht abgeschlossen werden. Versuch es erneut oder schreib uns an hi@ugc-vz.de.'}
          </div>
        )}

        <div className="rounded-[24px] border border-[#DCE2EA] bg-[#F5F7FA] p-6 shadow-card sm:p-10">
          {submittedEmail ? (
            <div className="space-y-6 text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#EBF2FA] text-[#06458F]">
                <Mail size={22} aria-hidden="true" />
              </span>
              <div>
                <h2 className="font-display text-2xl font-bold text-[#202124] sm:text-3xl">
                  Code eingeben
                </h2>
                <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#5C6470]">
                  Fertig. Wir haben dir einen Code an <strong className="text-[#202124]">{submittedEmail}</strong> geschickt. Bestätige ihn, dann siehst du alle Kampagnen.
                </p>
              </div>

              <form onSubmit={handleVerifyForm} className="mx-auto max-w-sm space-y-4">
                <OtpInput
                  value={otpCode}
                  onChange={(val) => {
                    setOtpCode(val);
                    if (message) setMessage('');
                  }}
                  onComplete={(code) => {
                    if (!verifying) void verifyOtpCode(code);
                  }}
                  disabled={verifying}
                  hasError={Boolean(message)}
                  shakeKey={shakeKey}
                  idPrefix="creator-signup-otp"
                />
                <button
                  type="submit"
                  disabled={verifying}
                  className="btn-press min-h-[48px] w-full rounded-full bg-[#06458F] px-6 text-sm font-semibold text-white hover:bg-[#053673] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {verifying ? 'Code wird geprüft...' : 'Code bestätigen und Kampagnen ansehen'}
                </button>
                <InlineError message={message} />
              </form>

              <p className="text-xs text-[#5C6470]">
                Nichts da? Schau im Spam oder im Gmail-Tab „Benachrichtigungen“.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-4 border-t border-[#DCE2EA] pt-4 text-xs text-[#5C6470]">
                <ResendTimer
                  initialSeconds={60}
                  resetTrigger={resendKey}
                  disabled={submitting || verifying}
                  onResend={async () => {
                    await sendRegistration();
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    setSubmittedEmail('');
                    setOtpCode('');
                    setMessage('');
                  }}
                  className="font-medium text-[#202124] underline underline-offset-2"
                >
                  E-Mail korrigieren
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate>
              {/* Onboarding Progress Bar (Spec 8.10: scaleX, aria-valuenow) */}
              <div className="mb-7">
                <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#06458F]/20 bg-white px-3 py-1 text-xs font-semibold text-[#06458F]">
                  <span className="h-2 w-2 rounded-full bg-[#F2072A]" aria-hidden="true" />
                  <span>Kostenlose Creator-Anmeldung · 0 % Gebühr</span>
                </p>
                <div className="flex items-center justify-between text-xs font-semibold text-[#5C6470]">
                  <span>Schritt {step + 1} von {STEPS.length}</span>
                  <span className="font-mono tabular-nums">{progressPct} %</span>
                </div>
                <div
                  role="progressbar"
                  aria-label="Fortschritt der Anmeldung"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progressPct}
                  className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#DCE2EA]"
                >
                  <div
                    className="h-full w-full origin-left rounded-full bg-[#062A59] transition-transform duration-200 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none"
                    style={{ transform: `scaleX(${progressPct / 100})` }}
                  />
                </div>
                <h2 className="mt-5 font-display text-2xl font-bold text-[#202124] sm:text-3xl">
                  {STEPS[step].title}
                </h2>
                <p className="mt-1.5 text-sm leading-6 text-[#5C6470]">{STEPS[step].description}</p>
              </div>

              {/* Schritt 1: maximal 2 Pflichtfelder (E-Mail + TikTok/Instagram-Name) */}
              {step === 0 && (
                <div className="space-y-5">
                  <div>
                    <label htmlFor="creator-email" className={labelClass}>
                      E-Mail *
                    </label>
                    <input
                      id="creator-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={form.email}
                      onChange={(e) => update('email', e.target.value)}
                      placeholder="du@beispiel.de"
                      className={fieldClass}
                    />
                  </div>

                  <div>
                    <span className={labelClass}>TikTok-, Instagram-, YouTube- oder LinkedIn-Kanal *</span>
                    <div className="mb-2.5 inline-grid grid-cols-2 gap-1 rounded-2xl border border-[#DCE2EA] bg-white p-1 sm:grid-cols-4 sm:rounded-full">
                      {(['tiktok', 'instagram', 'youtube', 'linkedin'] as const).map((platform) => (
                        <button
                          key={platform}
                          type="button"
                          onClick={() => update('socialPlatform', platform)}
                          aria-pressed={form.socialPlatform === platform}
                          className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors sm:px-4 ${
                            form.socialPlatform === platform
                              ? 'bg-[#06458F] text-white'
                              : 'text-[#5C6470] hover:text-[#202124]'
                          }`}
                        >
                          <NetworkLogo
                            platform={platform}
                            size={14}
                            monochrome={form.socialPlatform === platform}
                          />
                          <span>
                            {platform === 'tiktok'
                              ? 'TikTok'
                              : platform === 'instagram'
                                ? 'Instagram'
                                : platform === 'youtube'
                                  ? 'YouTube'
                                  : 'LinkedIn'}
                          </span>
                        </button>
                      ))}
                    </div>
                    <input
                      id="creator-handle"
                      type="text"
                      required
                      value={form.socialHandle}
                      onChange={(e) => update('socialHandle', e.target.value)}
                      placeholder={getPlatformPlaceholder(form.socialPlatform)}
                      className={fieldClass}
                    />

                    {form.extraSocials.length > 0 && (
                      <div className="mt-3 space-y-2.5">
                        {form.extraSocials.map((entry, idx) => (
                          <div key={idx} className="flex flex-col gap-2 sm:flex-row sm:items-center">
                            <select
                              aria-label={`Plattform für Zusatzkanal ${idx + 1}`}
                              value={entry.platform}
                              onChange={(e) =>
                                updateExtraSocial(idx, { platform: e.target.value as SocialPlatformChoice })
                              }
                              className="min-h-[46px] rounded-[12px] border border-[#DCE2EA] bg-white px-3 text-xs font-semibold text-[#202124] outline-none focus:border-[#06458F] focus:ring-4 focus:ring-[#06458F]/15 sm:w-36 sm:shrink-0"
                            >
                              <option value="tiktok">TikTok</option>
                              <option value="instagram">Instagram</option>
                              <option value="youtube">YouTube</option>
                              <option value="linkedin">LinkedIn</option>
                            </select>
                            <div className="flex flex-1 items-center gap-2">
                              <input
                                type="text"
                                aria-label={`Handle oder Link für Zusatzkanal ${idx + 1}`}
                                value={entry.handle}
                                onChange={(e) => updateExtraSocial(idx, { handle: e.target.value })}
                                placeholder={getPlatformPlaceholder(entry.platform)}
                                className={fieldClass}
                              />
                              <button
                                type="button"
                                onClick={() => removeExtraSocial(idx)}
                                aria-label={`Zusatzkanal ${idx + 1} entfernen`}
                                className="inline-flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-[12px] border border-[#DCE2EA] bg-white text-[#5C6470] transition-colors hover:border-[#D10523] hover:text-[#D10523]"
                              >
                                <X size={16} aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                      {form.extraSocials.length < 7 ? (
                        <button
                          type="button"
                          onClick={addExtraSocial}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#06458F]/30 bg-white px-3.5 text-xs font-semibold text-[#06458F] transition-colors hover:border-[#06458F] hover:bg-[#EBF2FA]"
                        >
                          <Plus size={14} aria-hidden="true" />
                          <span>Weiteren Kanal hinzufügen</span>
                        </button>
                      ) : (
                        <span className="text-xs font-medium text-[#5C6470]">Maximal 8 Kanäle erreicht.</span>
                      )}
                      <span className="text-xs text-[#5C6470]">
                        {1 + form.extraSocials.length} von 8 Kanälen
                      </span>
                    </div>

                    <p className="mt-1.5 text-xs text-[#5C6470]">
                      Du kannst Benutzernamen oder vollständige Links einfügen (z. B. TikTok + Instagram + YouTube) und später im Konto weitere Kanäle verifizieren.
                    </p>
                  </div>

                  {/* Optionaler KI-Steckbrief Auto-Fill aus Social-Link oder PDF-Media-Kit */}
                  <div className="rounded-[16px] border border-[#06458F]/20 bg-white p-4 sm:p-5">
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EBF2FA] text-[#06458F]">
                        <Sparkles size={16} aria-hidden="true" />
                      </span>
                      <div>
                        <p className="text-sm font-bold text-[#202124]">
                          Optional: Steckbrief automatisch per KI ausfüllen
                        </p>
                        <p className="mt-0.5 text-xs leading-5 text-[#5C6470]">
                          Lies deinen Kanal-Link oder dein PDF-Portfolio einmalig aus. Themen, Formate, Gruppen und Preisvorstellung werden direkt für deinen UGC VZ Steckbrief vorbefüllt.
                        </p>
                      </div>
                    </div>

                    <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
                      <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl border border-dashed border-[#06458F]/40 bg-[#F5F7FA] px-3.5 text-xs font-semibold text-[#06458F] transition-colors hover:bg-[#EBF2FA]">
                        <Upload size={14} aria-hidden="true" />
                        <span>{autofillPdf ? 'Anderes PDF wählen' : 'PDF-Portfolio hochladen (optional, max. 6 MB)'}</span>
                        <input
                          type="file"
                          accept="application/pdf,.pdf"
                          className="sr-only"
                          onChange={(e) => {
                            const file = e.target.files?.[0] || null;
                            setAutofillPdf(file);
                            setAutofillNotice('');
                          }}
                        />
                      </label>
                      {autofillPdf && (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EBF2FA] px-3 py-1 text-xs font-semibold text-[#06458F]">
                          <FileText size={13} aria-hidden="true" />
                          <span className="max-w-[200px] truncate">{autofillPdf.name}</span>
                          <button
                            type="button"
                            onClick={() => setAutofillPdf(null)}
                            className="ml-1 text-[#D10523] hover:underline"
                            aria-label="PDF entfernen"
                          >
                            ×
                          </button>
                        </span>
                      )}
                    </div>

                    <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-xs leading-5 text-[#5C6470]">
                      <input
                        type="checkbox"
                        checked={autofillConsent}
                        onChange={(e) => setAutofillConsent(e.target.checked)}
                        className="mt-1 h-4 w-4 accent-[#06458F]"
                      />
                      <span>
                        Einverstanden: Meine verlinkte öffentliche Profilseite bzw. das hochgeladene PDF darf einmalig per KI für den Steckbrief-Entwurf ausgelesen werden. Das PDF wird danach nicht gespeichert.
                      </span>
                    </label>

                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={autofillBusy}
                        onClick={runAiAutofill}
                        className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#06458F] px-4 text-xs font-bold text-white hover:bg-[#053673] disabled:opacity-60"
                      >
                        <Sparkles size={14} aria-hidden="true" />
                        <span>{autofillBusy ? 'Steckbrief wird ausgelesen...' : 'Steckbrief automatisch ausfüllen'}</span>
                      </button>
                    </div>

                    {autofillNotice && (
                      <p role="status" className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900">
                        {autofillNotice}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Schritt 2: Themen (Chips), Formate (Chips), Stadt */}
              {step === 1 && (
                <div className="space-y-6">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className={labelClass}>Themen (bis zu 3 wählen) *</span>
                      <span className="font-mono text-xs tabular-nums text-[#5C6470]">
                        {form.selectedTopics.length} / 3
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Themen wählen">
                      {CREATOR_TAXONOMY.map((cat) => {
                        const active = form.selectedTopics.includes(cat.label);
                        return (
                          <button
                            key={cat.label}
                            type="button"
                            aria-pressed={active}
                            onClick={() => toggleTopic(cat.label)}
                            className={`min-h-[40px] rounded-full border px-3.5 text-xs font-semibold transition-colors ${
                              active
                                ? 'border-[#06458F] bg-[#06458F] text-white'
                                : 'border-[#DCE2EA] bg-white text-[#202124] hover:border-[#06458F]'
                            }`}
                          >
                            {cat.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <span className={labelClass}>Formate *</span>
                    <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Formate wählen">
                      {FORMAT_CHIPS.map((fmt) => {
                        const active = form.selectedFormats.includes(fmt);
                        return (
                          <button
                            key={fmt}
                            type="button"
                            aria-pressed={active}
                            onClick={() => toggleFormat(fmt)}
                            className={`min-h-[40px] rounded-full border px-3.5 text-xs font-semibold transition-colors ${
                              active
                                ? 'border-[#06458F] bg-[#06458F] text-white'
                                : 'border-[#DCE2EA] bg-white text-[#202124] hover:border-[#06458F]'
                            }`}
                          >
                            {fmt}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label htmlFor="creator-city" className={labelClass}>
                      Stadt (optional)
                    </label>
                    <input
                      id="creator-city"
                      type="text"
                      value={form.city}
                      onChange={(e) => update('city', e.target.value)}
                      placeholder="z. B. Berlin, Wien oder Zürich"
                      className={fieldClass}
                    />
                  </div>
                </div>
              )}

              {/* Schritt 3: Portfolio-Links, Preis (optional), Einwilligung */}
              {step === 2 && (
                <div className="space-y-5">
                  <div>
                    <label htmlFor="creator-portfolio" className={labelClass}>
                      Portfolio-Links (optional)
                    </label>
                    <textarea
                      id="creator-portfolio"
                      rows={3}
                      value={form.portfolioLinks}
                      onChange={(e) => update('portfolioLinks', e.target.value)}
                      placeholder="YouTube-, Canva-, Drive-, Website- oder Video-Links (ein Link pro Zeile)"
                      className={fieldClass}
                    />
                  </div>

                  <div>
                    <label htmlFor="creator-rate" className={labelClass}>
                      Preis für Videos (optional)
                    </label>
                    <input
                      id="creator-rate"
                      type="text"
                      value={form.rateText}
                      onChange={(e) => update('rateText', e.target.value)}
                      placeholder="z. B. ab 180 € pro Produktvideo"
                      className={fieldClass}
                    />
                  </div>

                  <div>
                    <label htmlFor="creator-motto" className={labelClass}>
                      Steckbrief-Motto (optional)
                    </label>
                    <input
                      id="creator-motto"
                      type="text"
                      maxLength={140}
                      value={form.steckbriefMotto}
                      onChange={(e) => update('steckbriefMotto', e.target.value)}
                      placeholder="z. B. Ehrliche Produktdemos ohne Werbesprech"
                      className={fieldClass}
                    />
                  </div>

                  {form.steckbriefGroups.length > 0 && (
                    <div className="rounded-[12px] border border-[#DCE2EA] bg-white p-3.5">
                      <p className="text-xs font-bold uppercase tracking-wider text-[#06458F]">
                        Vorgeschlagene Steckbrief-Gruppen
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {form.steckbriefGroups.map((group) => (
                          <span
                            key={group}
                            className="inline-flex items-center gap-1 rounded-full border border-[#DCE2EA] bg-[#F5F7FA] px-2.5 py-1 text-xs font-semibold text-[#202124]"
                          >
                            <span className="text-[#F2072A]">#</span>
                            {group}
                            <button
                              type="button"
                              onClick={() =>
                                setForm((current) => ({
                                  ...current,
                                  steckbriefGroups: current.steckbriefGroups.filter((item) => item !== group),
                                }))
                              }
                              className="ml-1 text-[#5C6470] hover:text-[#D10523]"
                              aria-label={`Gruppe ${group} entfernen`}
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-3 rounded-[16px] border border-[#DCE2EA] bg-white p-4">
                    <label className="flex cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        checked={form.platformConsent}
                        onChange={(e) => update('platformConsent', e.target.checked)}
                        className="mt-1 h-4 w-4 accent-[#06458F]"
                      />
                      <span className="text-xs leading-5 text-[#5C6470]">
                        <strong className="text-[#202124]">Pflicht:</strong> Ich stimme der Verarbeitung meiner Angaben für mein UGC VZ Profil gemäß{' '}
                        <Link href="/datenschutz" className="font-semibold text-[#202124] underline">
                          Datenschutzerklärung
                        </Link>{' '}
                        zu.
                      </span>
                    </label>
                    <label className="flex cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        checked={form.projectConsent}
                        onChange={(e) => update('projectConsent', e.target.checked)}
                        className="mt-1 h-4 w-4 accent-[#06458F]"
                      />
                      <span className="text-xs leading-5 text-[#5C6470]">
                        <strong className="text-[#202124]">Pflicht:</strong> UGC VZ darf mich per E-Mail über passende Kampagnen und Anfragen informieren. Widerruf jederzeit möglich.
                      </span>
                    </label>
                    <label className="flex cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        checked={form.newsletterConsent}
                        onChange={(e) => update('newsletterConsent', e.target.checked)}
                        className="mt-1 h-4 w-4 accent-[#06458F]"
                      />
                      <span className="text-xs leading-5 text-[#5C6470]">
                        <strong className="text-[#202124]">Optional:</strong> Gelegentliche Tipps zu neuen Kampagnen per E-Mail erhalten.
                      </span>
                    </label>
                  </div>

                  <label className="sr-only" aria-hidden="true">
                    Website
                    <input
                      tabIndex={-1}
                      autoComplete="off"
                      value={form.website}
                      onChange={(e) => update('website', e.target.value)}
                    />
                  </label>
                </div>
              )}

              {message && (
                <div className="mt-5">
                  <InlineError message={message} />
                </div>
              )}

              <div className="mt-7 flex items-center justify-between gap-3">
                {step > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMessage('');
                      setStep((current) => current - 1);
                    }}
                    className="btn-press inline-flex min-h-[48px] items-center gap-2 rounded-full border border-[#DCE2EA] bg-white px-5 text-sm font-semibold text-[#202124] hover:border-[#06458F]"
                  >
                    <ArrowLeft size={16} aria-hidden="true" />
                    <span>Zurück</span>
                  </button>
                ) : (
                  <span />
                )}

                {step < STEPS.length - 1 ? (
                  <button
                    type="button"
                    onClick={next}
                    className="btn-press inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[#06458F] px-6 text-sm font-semibold text-white hover:bg-[#053673] hover:opacity-90"
                  >
                    <span>Weiter</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={submitting}
                    className="btn-press inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[#06458F] px-7 text-sm font-semibold text-white hover:bg-[#053673] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span>{submitting ? 'Code wird gesendet...' : 'Kostenlos anmelden'}</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                )}
              </div>

              <p className="mt-5 text-center text-xs text-[#5C6470]">
                Deine E-Mail bleibt privat und erscheint nie öffentlich. Mehr im{' '}
                <Link href="/datenschutz" className="underline hover:text-[#202124]">
                  Datenschutz
                </Link>
                .
              </p>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
