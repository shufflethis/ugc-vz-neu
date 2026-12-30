'use client';

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Coins,
  Film,
  Globe,
  Hand,
  Mic,
  Package,
  Repeat,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  TrendingUp,
} from 'lucide-react';
import type {
  BrandAccount,
  CampaignVisibility,
  CompensationModel,
} from '@/app/lib/brand-workspace';
import { detectHighRiskKeywords } from '@/app/lib/high-risk-compliance';
import NetworkLogo from '@/app/components/NetworkLogo';
import {
  calculateBriefingQualityScore,
  type CampaignVoiceDraft,
} from '@/app/lib/campaign-brief-score';
import {
  clearQuickBriefDraft,
  loadQuickBriefDraft,
} from '@/app/lib/quick-brief';
import {
  CAMPAIGN_FLAT_FEE_EUR,
  calculateCampaignFeeAndPoolCents,
  calculateMinimumBudgetForCreatorPayoutCents,
  isFreeDirectFixedCampaign,
} from '@/app/lib/platform-pricing';
import { trackUGCEvents } from '@/app/lib/analytics';
import { humanizePriceText, type SearchCreator } from '@/app/lib/creator-public';
import CreatorAvatar from '@/app/components/CreatorAvatar';
import { StepSlide } from '@/app/components/motion/Reveal';
import { CREATOR_COUNT_LABEL } from '@/app/lib/creator-count';

const fieldClass =
  'min-h-[48px] w-full rounded-input border border-[#DCE2EA] bg-white px-4 py-2.5 text-base sm:text-sm text-[#202124] outline-none transition-colors focus:border-[#06458F] focus:ring-4 focus:ring-[#06458F]/15';
const labelClass = 'mb-1.5 block text-sm font-semibold text-[#202124]';

const WIZARD_STEPS = [
  { id: 0, short: 'Ziel & Kanal', title: 'Welches Kampagnenmodell passt zu deinem Ziel?' },
  { id: 1, short: 'Produkt & Story', title: 'Worum geht es in deiner Kampagne?' },
  { id: 2, short: 'Budget', title: 'Vergütung, Budget-Obergrenze & Sichtbarkeit' },
  { id: 3, short: 'Regeln & Extras', title: 'Checkliste, Nutzungsrechte & optionale Extras' },
  { id: 4, short: 'Vorschau & Start', title: 'Vorschau prüfen & passende Creator einladen' },
] as const;

type PresetId =
  | 'one_off_video'
  | 'tkp_cap'
  | 'fixed_ugc'
  | 'b2b_linkedin'
  | 'retainer_core'
  | 'fixed_affiliate'
  | 'affiliate_only';

const MODEL_CARDS: Array<{
  id: PresetId;
  title: string;
  badge: string;
  description: string;
  Icon: typeof Film;
}> = [
  {
    id: 'one_off_video',
    title: 'Einzelvideo zum Festpreis',
    badge: '0 € Gebühr · z. B. 150 €',
    description: 'Kostenlose Direktvermittlung: Ein fertiges Produktvideo mit Rohdatei, auch ohne Posting nur für deine Anzeigen.',
    Icon: Film,
  },
  {
    id: 'tkp_cap',
    title: 'Preis pro 1.000 Views',
    badge: 'ab 149 € Fee · z. B. 2 € / 1k',
    description: 'Du zahlst nur für geprüfte Views auf TikTok, Reels & Shorts bis zu deiner festen Budget-Obergrenze.',
    Icon: TrendingUp,
  },
  {
    id: 'b2b_linkedin',
    title: 'LinkedIn-Post (B2B)',
    badge: '0 € Gebühr · z. B. 750 €',
    description: 'Fachleute posten auf LinkedIn für deine B2B-Zielgruppe. Du gibst den Entwurf vorher frei.',
    Icon: Globe,
  },
  {
    id: 'fixed_ugc',
    title: 'UGC-Videopaket',
    badge: '0 € Gebühr · z. B. 5× 100 €',
    description: 'Mehrere Creator-Clips zum Festpreis — 0 % Plattformgebühr, direkt mit den Creatorn abgestimmt.',
    Icon: Package,
  },
  {
    id: 'retainer_core',
    title: 'Monats-Retainer',
    badge: 'ab 149 € Fee · Stamm-Creator',
    description: 'Feste Creator liefern jeden Monat neue Clips, auf Wunsch plus Provision.',
    Icon: Repeat,
  },
  {
    id: 'fixed_affiliate',
    title: 'Festpreis plus Provision',
    badge: 'ab 149 € Fee · Video + %',
    description: 'Kleineres Honorar pro Video, dazu Provision über einen persönlichen Creator-Code.',
    Icon: Coins,
  },
  {
    id: 'affiliate_only',
    title: 'Nur Provision',
    badge: 'ab 149 € Fee · z. B. 15 %',
    description: 'Jeder Creator bekommt einen eigenen Link. Du zahlst je bestätigtem Verkauf.',
    Icon: Sparkles,
  },
];

const PLATFORM_OPTIONS: Array<[string, string]> = [
  ['tiktok', 'TikTok'],
  ['instagram', 'Instagram Reels'],
  ['youtube', 'YouTube Shorts'],
  ['linkedin', 'LinkedIn (B2B)'],
  ['tiktok_shop', 'TikTok Shop'],
  ['files_only', 'Nur Videodateien (kein Posting)'],
  ['meta_ads', 'Meta Paid Ads'],
];

const NICHE_CHIPS = [
  'Beauty & Pflege',
  'Food & Getränke',
  'Fitness & Supplements',
  'Mode & Schmuck',
  'Apps & Software (B2B)',
  'Home & Living',
  'Haustiere',
  'Familie & Kinder',
];

const RIGHTS_CHIPS = [
  'Organische Nutzung + 6 Monate Repost-Rechte',
  '12 Monate Paid Ads (Meta & TikTok) + Organisch',
  'Unbegrenzte Paid Ads & Organisch (Buyout)',
];

const DEADLINE_CHIPS = [
  'Lieferung innerhalb von 7 Tagen',
  'Lieferung innerhalb von 14 Tagen',
  'Laufzeit 30 Tage oder bis Budget-Limit erreicht',
];

const CHECKLIST_SUGGESTIONS = [
  'Produkt oder Shop-Aktion klar in den ersten 3 Sekunden im Bild',
  'Konkreter Nutzen im Alltag und klarer Call-to-Action genannt',
  'Werbekennzeichnung (Werbung / Anzeige) gut sichtbar markiert',
  'Hochformat 9:16, gute Ausleuchtung und klarer Ton ohne Wasserzeichen',
];

function pickAudioMime(): string {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return '';
  for (const mime of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg']) {
    if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

export interface CampaignWizardConciergeTarget {
  id: string;
  email: string;
  companyName: string;
  contactName: string;
  website: string;
  availableCents: number;
}

export default function CampaignWizard({
  brand,
  conciergeTarget = null,
  onClearConciergeTarget,
  onCreated,
}: {
  brand: BrandAccount;
  conciergeTarget?: CampaignWizardConciergeTarget | null;
  onClearConciergeTarget?: () => void;
  onCreated: (campaignPublicId: string) => void;
}) {
  const [step, setStep] = useState(0);
  const previousStep = useRef(0);
  const stepDirection: 1 | -1 = step < previousStep.current ? -1 : 1;
  useEffect(() => {
    previousStep.current = step;
  }, [step]);
  const [activePreset, setActivePreset] = useState<PresetId | null>('tkp_cap');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  // Form fields
  const [title, setTitle] = useState('');
  const [brandDisplayName, setBrandDisplayName] = useState(
    conciergeTarget?.companyName || conciergeTarget?.contactName || brand.companyName || brand.contactName || '',
  );
  const [niche, setNiche] = useState('');
  const [deliverables, setDeliverables] = useState('1 bis 3 authentische Short-Videos (TikTok / Reels / Shorts)');
  const [compensationModel, setCompensationModel] = useState<CompensationModel>('tkp');
  const [budgetPerVideoEur, setBudgetPerVideoEur] = useState('');
  const [tkpEur, setTkpEur] = useState('2.00');
  const [totalBudgetEur, setTotalBudgetEur] = useState('500');
  const [maxPayoutPerCreatorEur, setMaxPayoutPerCreatorEur] = useState('');
  const [countingEndsAt, setCountingEndsAt] = useState('');
  const [requiresProductChoice, setRequiresProductChoice] = useState(false);
  const [productChoicePrompt, setProductChoicePrompt] = useState('');
  const [discountCode, setDiscountCode] = useState('');
  const [affiliateEnabled, setAffiliateEnabled] = useState(false);
  const [useFixedWalletEscrow, setUseFixedWalletEscrow] = useState(false);
  const [affiliateType, setAffiliateType] = useState<'percent' | 'fixed_per_sale'>('percent');
  const [affiliateRatePercent, setAffiliateRatePercent] = useState('10');
  const [affiliateFixedEur, setAffiliateFixedEur] = useState('15');
  const [affiliateTargetUrl, setAffiliateTargetUrl] = useState('');
  const [retainerMonthlyEur, setRetainerMonthlyEur] = useState('1000');
  const [retainerVideosPerMonth, setRetainerVideosPerMonth] = useState('4');
  const [retainerMinMonths, setRetainerMinMonths] = useState('3');
  const [retainerPerks, setRetainerPerks] = useState('Monatlicher Store-Credit + 20 % Community-Rabattcode');
  const [requiredMention, setRequiredMention] = useState('');
  const [requiredHashtags, setRequiredHashtags] = useState('');
  const [checklistText, setChecklistText] = useState(
    'Produkt oder Shop-Aktion klar in den ersten 3 Sekunden im Bild\nKonkreter Nutzen im Alltag und klarer Call-to-Action genannt\nWerbekennzeichnung (Werbung / Anzeige) gut sichtbar markiert',
  );
  const [usageRights, setUsageRights] = useState('Organische Nutzung + 6 Monate Repost-Rechte');
  const [deadline, setDeadline] = useState('Laufzeit 14 Tage oder bis Budget-Limit erreicht');
  const [visibility, setVisibility] = useState<CampaignVisibility>('open');
  const [platforms, setPlatforms] = useState<string[]>(['tiktok', 'instagram', 'youtube']);
  const [description, setDescription] = useState('');
  const [loadedFromQuickBrief, setLoadedFromQuickBrief] = useState(false);

  // Voice / AI Draft state
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiWebsiteUrl, setAiWebsiteUrl] = useState(conciergeTarget?.website || brand.website || '');
  const [aiDraftBusy, setAiDraftBusy] = useState(false);
  const [aiDraftNotice, setAiDraftNotice] = useState('');
  const [aiDraftError, setAiDraftError] = useState('');
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [canRecord, setCanRecord] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Live Creator Pool Preview (Gamification + Step 5 Invite)
  const [poolMatches, setPoolMatches] = useState<SearchCreator[]>([]);
  const [poolTotalCount, setPoolTotalCount] = useState<number | null>(null);
  const [poolLoading, setPoolLoading] = useState(false);
  const [selectedInviteIds, setSelectedInviteIds] = useState<string[]>([]);
  const lastPoolQueryRef = useRef('');

  useEffect(() => {
    setCanRecord(
      typeof window !== 'undefined' &&
        typeof navigator !== 'undefined' &&
        Boolean(navigator.mediaDevices?.getUserMedia) &&
        typeof MediaRecorder !== 'undefined',
    );
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Uebernimmt gespeicherten 60-Sekunden-Brief aus localStorage automatisch
  useEffect(() => {
    const draft = loadQuickBriefDraft();
    if (!draft) return;
    const nextModel = draft.compensationModel === 'fixed' ? 'fixed' : 'tkp';
    setCompensationModel(nextModel);
    setActivePreset(nextModel === 'fixed' ? 'one_off_video' : 'tkp_cap');
    setTitle((prev) => prev || draft.goal.slice(0, 90));
    setDescription((prev) => prev || draft.goal);
    setPlatforms(draft.platforms);
    if (nextModel === 'fixed') {
      setBudgetPerVideoEur(String(draft.budgetPerVideoEur || 200));
      setTkpEur('');
    } else {
      setTkpEur(draft.pricePerThousandEur.toFixed(2));
    }
    setTotalBudgetEur(String(draft.budgetCapEur));
    if (draft.affiliateEnabled) {
      setAffiliateEnabled(true);
      setAffiliateRatePercent(String(draft.affiliatePercent || 10));
    }
    setLoadedFromQuickBrief(true);
    setStep(1);
  }, []);

  const applyPreset = (preset: PresetId) => {
    setActivePreset(preset);
    if (preset === 'one_off_video') {
      setCompensationModel('fixed');
      setTkpEur('');
      setBudgetPerVideoEur('150');
      setTotalBudgetEur('150');
      setAffiliateEnabled(false);
      setDeliverables('1x 30s UGC-Einzelvideo (9:16) inkl. Rohdatei & 2 Hooks');
      setUsageRights('12 Monate Paid Ads (Meta & TikTok) + Organisch');
      setDeadline('Lieferung innerhalb von 7 Tagen');
      setPlatforms(['files_only', 'meta_ads']);
      setRequiresProductChoice(false);
      setProductChoicePrompt('');
    } else if (preset === 'tkp_cap') {
      setCompensationModel('tkp');
      setTkpEur('2.00');
      setBudgetPerVideoEur('');
      setTotalBudgetEur('500');
      setAffiliateEnabled(false);
      setDeliverables('1 bis 3 authentische Short-Videos (TikTok / Reels / Shorts) inkl. Aktions-Hinweis');
      setUsageRights('Organische Nutzung + 6 Monate Repost-Rechte');
      setDeadline('Laufzeit 14 Tage oder bis Budget-Limit erreicht');
      setPlatforms(['tiktok', 'instagram', 'youtube']);
      setRequiresProductChoice(false);
      setProductChoicePrompt('');
    } else if (preset === 'b2b_linkedin') {
      setCompensationModel('fixed');
      setTkpEur('');
      setBudgetPerVideoEur('750');
      setTotalBudgetEur('3000');
      setAffiliateEnabled(false);
      setDeliverables('1x authentischer LinkedIn-Fachbeitrag (Text/Carousel/Video) inkl. Entwurfs-Freigabe vor Posting');
      setUsageRights('Organisches LinkedIn-Posting + Repost auf Unternehmensseite');
      setDeadline('Veröffentlichung innerhalb von 14 Tagen');
      setPlatforms(['linkedin']);
      setRequiresProductChoice(false);
      setProductChoicePrompt('');
      setChecklistText(
        'Entwurf vor Veröffentlichung im Portal freigegeben\nRelevanter Fach-Einblick für B2B-Entscheider statt Werbetext\nWerbekennzeichnung (Anzeige / Werbung) korrekt gesetzt',
      );
    } else if (preset === 'fixed_ugc') {
      setCompensationModel('fixed');
      setTkpEur('');
      setBudgetPerVideoEur('200');
      setTotalBudgetEur('800');
      setAffiliateEnabled(false);
      setDeliverables('4x 30s UGC-Produktvideos (9:16) inkl. 2 Hooks');
      setUsageRights('12 Monate Paid Ads (Meta & TikTok) + Organisch');
      setDeadline('Lieferung innerhalb von 14 Tagen');
      setPlatforms(['tiktok', 'instagram', 'meta_ads']);
      setRequiresProductChoice(false);
      setProductChoicePrompt('');
    } else if (preset === 'fixed_affiliate') {
      setCompensationModel('fixed');
      setTkpEur('');
      setBudgetPerVideoEur('150');
      setTotalBudgetEur('900');
      setAffiliateEnabled(true);
      setAffiliateType('percent');
      setAffiliateRatePercent('10');
      setDeliverables('1 UGC-Video + persönlicher Rabattcode & Tracking-Link');
      setUsageRights('Organische Nutzung + 6 Monate Repost-Rechte');
      setDeadline('Lieferung innerhalb von 14 Tagen');
      setPlatforms(['tiktok', 'instagram', 'tiktok_shop']);
      setRequiresProductChoice(true);
      setProductChoicePrompt('Welches Produkt / welche Variante möchtest du testen?');
    } else if (preset === 'retainer_core') {
      setCompensationModel('retainer');
      setTkpEur('');
      setBudgetPerVideoEur('250');
      setRetainerMonthlyEur('1000');
      setRetainerVideosPerMonth('4');
      setRetainerMinMonths('3');
      setRetainerPerks('Monatlicher Store-Credit + 20 % Community-Code + direktes Portal-Onboarding');
      setTotalBudgetEur('3000');
      setAffiliateEnabled(true);
      setAffiliateType('percent');
      setAffiliateRatePercent('20');
      setDeliverables('Core-Creator Partnerschaft: 4 Videos / Monat + 20 % laufende Provision');
      setUsageRights('12 Monate Paid Ads (Meta & TikTok) + Organisch');
      setDeadline('Start flexibel · monatliche Freigabe im Portal');
      setPlatforms(['tiktok', 'instagram', 'meta_ads']);
      setRequiresProductChoice(true);
      setProductChoicePrompt('Welche Produkte / Varianten passen am besten zu deinem Profil?');
    } else {
      setCompensationModel('affiliate');
      setTkpEur('');
      setBudgetPerVideoEur('');
      setTotalBudgetEur('1000');
      setAffiliateEnabled(true);
      setAffiliateType('percent');
      setAffiliateRatePercent('15');
      setDeliverables('Authentische Empfehlung mit individuellem Creator-Code & Tracking-Link');
      setUsageRights('Organische Nutzung + 6 Monate Repost-Rechte');
      setDeadline('Laufend · Abrechnung pro bestätigtem Sale');
      setPlatforms(['tiktok', 'instagram', 'youtube']);
      setRequiresProductChoice(false);
      setProductChoicePrompt('');
    }
  };

  const applyAiDraft = (draft: CampaignVoiceDraft) => {
    if (draft.title) setTitle(draft.title);
    if (draft.niche) setNiche(draft.niche);
    if (draft.compensationModel) setCompensationModel(draft.compensationModel);
    if (draft.platforms.length > 0) setPlatforms(draft.platforms);
    if (draft.deliverables) setDeliverables(draft.deliverables);
    if (draft.budgetPerVideoEur !== null) setBudgetPerVideoEur(String(draft.budgetPerVideoEur));
    if (draft.tkpEur !== null) setTkpEur(draft.tkpEur.toFixed(2));
    if (draft.totalBudgetEur !== null) setTotalBudgetEur(String(draft.totalBudgetEur));
    if (draft.retainerMonthlyEur !== null) setRetainerMonthlyEur(String(draft.retainerMonthlyEur));
    if (draft.retainerVideosPerMonth !== null) setRetainerVideosPerMonth(String(draft.retainerVideosPerMonth));
    if (draft.retainerMinMonths !== null) setRetainerMinMonths(String(draft.retainerMinMonths));
    setAffiliateEnabled(Boolean(draft.affiliateEnabled || draft.compensationModel === 'affiliate'));
    if (draft.affiliateRatePercent !== null) setAffiliateRatePercent(String(draft.affiliateRatePercent));
    if (draft.discountCode) setDiscountCode(draft.discountCode);
    if (draft.usageRights) setUsageRights(draft.usageRights);
    if (draft.deadline) setDeadline(draft.deadline);
    setRequiresProductChoice(Boolean(draft.requiresProductChoice));
    if (draft.productChoicePrompt) setProductChoicePrompt(draft.productChoicePrompt);
    if (draft.requiredMention) setRequiredMention(draft.requiredMention);
    if (draft.requiredHashtags) setRequiredHashtags(draft.requiredHashtags);
    if (draft.briefingChecklist.length > 0) setChecklistText(draft.briefingChecklist.join('\n'));
    if (draft.description) setDescription(draft.description);
    setVisibility(draft.visibility || 'open');
    setActivePreset(null);

    if (draft.transcript && !aiPrompt.trim()) {
      setAiPrompt(draft.transcript);
    }
    setAiDraftNotice(draft.summaryNote || 'Kampagnen-Schritte wurden automatisch vorausgefüllt.');
    // Direkt zu Schritt 2 springen, damit die Marke die vorbefüllten Details prüft
    setStep(1);
  };

  const requestAiDraft = useCallback(async (audioBlob?: Blob, mimeType?: string) => {
    setAiDraftError('');
    setAiDraftNotice('');
    if (!audioBlob && !aiPrompt.trim() && !aiWebsiteUrl.trim()) {
      setAiDraftError('Sprich kurz dein Ziel ein, tippe 1 Satz oder gib deine Website-URL an.');
      return;
    }
    setAiDraftBusy(true);
    try {
      let res: Response;
      if (audioBlob) {
        const fd = new FormData();
        const ext = (mimeType || '').includes('mp4') ? 'm4a' : (mimeType || '').includes('ogg') ? 'ogg' : 'webm';
        fd.append('audio', audioBlob, `campaign-voice.${ext}`);
        if (aiPrompt.trim()) fd.append('prompt', aiPrompt.trim());
        if (aiWebsiteUrl.trim()) fd.append('websiteUrl', aiWebsiteUrl.trim());
        res = await fetch('/api/brand/campaigns/draft-from-voice', { method: 'POST', body: fd });
      } else {
        res = await fetch('/api/brand/campaigns/draft-from-voice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: aiPrompt.trim(),
            websiteUrl: aiWebsiteUrl.trim(),
          }),
        });
      }
      const data = await res.json();
      if (!res.ok || !data?.success || !data.draft) {
        throw new Error(data?.error || 'Entwurf konnte gerade nicht erstellt werden.');
      }
      applyAiDraft(data.draft as CampaignVoiceDraft);
    } catch (err) {
      setAiDraftError(err instanceof Error ? err.message : 'Fehler beim KI-Entwurf.');
    } finally {
      setAiDraftBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiPrompt, aiWebsiteUrl]);

  const stopRecording = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setRecording(false);
    setRecSeconds(0);
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        streamRef.current?.getTracks().forEach((t) => t.stop());
      }
    }
  }, []);

  const toggleVoiceRecording = async () => {
    if (aiDraftBusy) return;
    if (recording) {
      stopRecording();
      return;
    }
    setAiDraftError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const mime = pickAudioMime();
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const effMime = recorder.mimeType || mime || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: effMime });
        chunksRef.current = [];
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        recorderRef.current = null;
        if (blob.size < 256) {
          setAiDraftError('Aufnahme war zu kurz. Sprich kurz 1 bis 2 Sätze ein und stoppe danach.');
          return;
        }
        void requestAiDraft(blob, effMime);
      };
      recorder.start();
      setRecording(true);
      setRecSeconds(0);
      timerRef.current = setInterval(() => {
        setRecSeconds((prev) => {
          if (prev + 1 >= 60) {
            stopRecording();
            return 60;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      setAiDraftError('Mikrofon-Zugriff wurde abgelehnt oder ist nicht verfügbar. Tippe dein Briefing einfach kurz ein.');
    }
  };

  // Live Pool-Match-Preview (debounced, leichtgewichtig)
  const poolQuery = useMemo(() => {
    const parts = [
      niche.trim(),
      title.trim(),
      platforms.filter((p) => ['tiktok', 'instagram', 'youtube', 'linkedin'].includes(p)).join(' '),
    ].filter(Boolean);
    return parts.join(' ').trim();
  }, [niche, title, platforms]);

  useEffect(() => {
    if (poolQuery.length < 3 || poolQuery === lastPoolQueryRef.current) return;
    const handle = setTimeout(async () => {
      lastPoolQueryRef.current = poolQuery;
      setPoolLoading(true);
      try {
        const res = await fetch('/api/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: poolQuery }),
        });
        if (!res.ok) return;
        const data = await res.json();
        const found: SearchCreator[] = Array.isArray(data?.creators) ? data.creators : [];
        setPoolMatches(found.slice(0, 4));
        setPoolTotalCount(typeof data?.totalCount === 'number' ? data.totalCount : found.length);
      } catch {
        // Non-critical live preview
      } finally {
        setPoolLoading(false);
      }
    }, 650);
    return () => clearTimeout(handle);
  }, [poolQuery]);

  const tkpNumeric = Number(String(tkpEur).replace(',', '.'));
  const totalBudgetNumeric = Number(totalBudgetEur);
  const perVideoNumeric = Number(budgetPerVideoEur);
  const checklistLines = useMemo(
    () => checklistText.split('\n').map((l) => l.trim()).filter(Boolean),
    [checklistText],
  );
  const highRiskCheck = useMemo(
    () => detectHighRiskKeywords(title, brandDisplayName, niche, description, retainerPerks),
    [title, brandDisplayName, niche, description, retainerPerks],
  );
  const isFreeFixed = isFreeDirectFixedCampaign({
    compensationModel,
    affiliateEnabled,
    requiresHighRiskBilling: brand.billingTier === 'high_risk_custom' || highRiskCheck.flagged,
  });
  const isPaidBudgetRequired = !isFreeFixed && ['tkp', 'fixed', 'hybrid', 'retainer'].includes(compensationModel);
  const effectiveTotalBudgetEur =
    Number.isFinite(totalBudgetNumeric) && totalBudgetNumeric > 0
      ? totalBudgetNumeric
      : isFreeFixed
        ? 0
        : !isPaidBudgetRequired
          ? CAMPAIGN_FLAT_FEE_EUR
          : 0;
  const feeSplit =
    effectiveTotalBudgetEur > 0
      ? isFreeFixed
        ? calculateCampaignFeeAndPoolCents(Math.round(effectiveTotalBudgetEur * 100), 0, 0)
        : calculateCampaignFeeAndPoolCents(Math.round(effectiveTotalBudgetEur * 100))
      : null;
  const feeEur = feeSplit ? feeSplit.feeCents / 100 : 0;
  const creatorPoolEur = feeSplit ? feeSplit.creatorPoolCents / 100 : 0;
  const estimatedCapViews =
    (compensationModel === 'tkp' || compensationModel === 'hybrid') && tkpNumeric > 0 && creatorPoolEur > 0
      ? Math.floor((creatorPoolEur / tkpNumeric) * 1000)
      : null;
  const estimatedVideos =
    (compensationModel === 'fixed' || compensationModel === 'hybrid') && perVideoNumeric > 0 && totalBudgetNumeric > 0
      ? Math.floor((creatorPoolEur + 1e-6) / perVideoNumeric)
      : null;
  const minBudgetForOneVideoEur =
    (compensationModel === 'fixed' || compensationModel === 'hybrid') && perVideoNumeric > 0
      ? isFreeFixed
        ? Math.ceil(perVideoNumeric)
        : Math.ceil(calculateMinimumBudgetForCreatorPayoutCents(Math.round(perVideoNumeric * 100)) / 100)
      : null;

  const briefingScore = useMemo(
    () =>
      calculateBriefingQualityScore({
        title,
        niche,
        platforms,
        deliverables,
        totalBudgetEur: Number.isFinite(totalBudgetNumeric) && totalBudgetNumeric > 0 ? totalBudgetNumeric : null,
        checklistCount: checklistLines.length,
        description,
      }),
    [title, niche, platforms, deliverables, totalBudgetNumeric, checklistLines.length, description],
  );

  const togglePlatform = (p: string) => {
    setPlatforms((prev) => (prev.includes(p) ? prev.filter((item) => item !== p) : [...prev, p]));
  };

  const toggleChecklistSuggestion = (line: string) => {
    const exists = checklistLines.includes(line);
    if (exists) {
      setChecklistText(checklistLines.filter((l) => l !== line).join('\n'));
    } else {
      setChecklistText([...checklistLines, line].join('\n'));
    }
  };

  const toggleInviteCreator = (publicId: string) => {
    setSelectedInviteIds((prev) =>
      prev.includes(publicId) ? prev.filter((id) => id !== publicId) : [...prev, publicId].slice(0, 10),
    );
  };

  const validateAndAdvance = () => {
    setCreateError('');
    if (step === 0 && platforms.length === 0) {
      setCreateError('Bitte wähle mindestens eine Plattform aus.');
      return;
    }
    if (step === 1 && !title.trim()) {
      setCreateError('Bitte gib einen kurzen Kampagnentitel an.');
      return;
    }
    if (step === 2 && isPaidBudgetRequired && (!Number.isFinite(totalBudgetNumeric) || totalBudgetNumeric < CAMPAIGN_FLAT_FEE_EUR)) {
      setCreateError(
        `Für bezahlte Kampagnen ist eine Budget-Obergrenze ab ${CAMPAIGN_FLAT_FEE_EUR} € netto Pflicht (inkl. ${CAMPAIGN_FLAT_FEE_EUR} € Netzwerk-Fee bis 1.000 €, darüber 15 %).`,
      );
      return;
    }
    if (
      step === 2
      && !isFreeFixed
      && !isPaidBudgetRequired
      && totalBudgetEur.trim() !== ''
      && (!Number.isFinite(totalBudgetNumeric) || totalBudgetNumeric < CAMPAIGN_FLAT_FEE_EUR)
    ) {
      setCreateError(
        `Für Affiliate- und Produkt-Kampagnen gilt mindestens die ${CAMPAIGN_FLAT_FEE_EUR} € Netzwerk-Fee (Feld leer lassen = ${CAMPAIGN_FLAT_FEE_EUR} € Aktivierung).`,
      );
      return;
    }
    if (
      step === 2
      && (compensationModel === 'fixed' || compensationModel === 'hybrid')
      && totalBudgetNumeric > 0
      && perVideoNumeric > 0
      && minBudgetForOneVideoEur !== null
      && totalBudgetNumeric < minBudgetForOneVideoEur
    ) {
      setCreateError(
        isFreeFixed
          ? `Dein geplantes Budget (${totalBudgetNumeric} €) reicht noch nicht für 1 Video à ${perVideoNumeric} €.`
          : `Dein Budget (${totalBudgetNumeric} €) deckt noch kein 1 Video à ${perVideoNumeric} € (zzgl. ${CAMPAIGN_FLAT_FEE_EUR} € Netzwerk-Fee bis 1.000 €, darüber 15 %). Mindestbudget: ${minBudgetForOneVideoEur} €.`,
      );
      return;
    }
    setStep((s) => Math.min(WIZARD_STEPS.length - 1, s + 1));
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setCreateError('');
    if (!title.trim()) {
      setCreateError('Bitte gib einen Kampagnentitel an.');
      setStep(1);
      return;
    }
    if (!platforms.length) {
      setCreateError('Bitte wähle mindestens eine Plattform aus.');
      setStep(0);
      return;
    }
    if (isPaidBudgetRequired && (!Number.isFinite(totalBudgetNumeric) || totalBudgetNumeric < CAMPAIGN_FLAT_FEE_EUR)) {
      setCreateError(
        `Für bezahlte Kampagnen ist eine Budget-Obergrenze ab ${CAMPAIGN_FLAT_FEE_EUR} € netto Pflicht (inkl. ${CAMPAIGN_FLAT_FEE_EUR} € Netzwerk-Fee bis 1.000 €, darüber 15 %).`,
      );
      setStep(2);
      return;
    }
    if (
      !isFreeFixed
      && !isPaidBudgetRequired
      && totalBudgetEur.trim() !== ''
      && (!Number.isFinite(totalBudgetNumeric) || totalBudgetNumeric < CAMPAIGN_FLAT_FEE_EUR)
    ) {
      setCreateError(
        `Für Affiliate- und Produkt-Kampagnen gilt mindestens die ${CAMPAIGN_FLAT_FEE_EUR} € Netzwerk-Fee (Feld leer lassen = ${CAMPAIGN_FLAT_FEE_EUR} € Aktivierung).`,
      );
      setStep(2);
      return;
    }
    if (
      (compensationModel === 'fixed' || compensationModel === 'hybrid')
      && totalBudgetNumeric > 0
      && perVideoNumeric > 0
      && minBudgetForOneVideoEur !== null
      && totalBudgetNumeric < minBudgetForOneVideoEur
    ) {
      setCreateError(
        isFreeFixed
          ? `Dein geplantes Budget (${totalBudgetNumeric} €) reicht noch nicht für 1 Video à ${perVideoNumeric} €.`
          : `Dein Budget (${totalBudgetNumeric} €) deckt noch kein 1 Video à ${perVideoNumeric} € (zzgl. ${CAMPAIGN_FLAT_FEE_EUR} € Netzwerk-Fee bis 1.000 €, darüber 15 %). Mindestbudget: ${minBudgetForOneVideoEur} €.`,
      );
      setStep(2);
      return;
    }

    setCreating(true);
    try {
      const tkpCents =
        (compensationModel === 'tkp' || compensationModel === 'hybrid') && tkpNumeric > 0
          ? Math.round(tkpNumeric * 100)
          : null;
      const res = await fetch('/api/brand/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(conciergeTarget ? { targetBrandId: conciergeTarget.id } : {}),
          ...(isFreeFixed && useFixedWalletEscrow ? { useWalletEscrow: true } : {}),
          title,
          brandDisplayName,
          niche,
          deliverables,
          compensationModel,
          budgetPerVideoEur:
            (compensationModel === 'fixed' || compensationModel === 'hybrid') && budgetPerVideoEur
              ? Number(budgetPerVideoEur)
              : null,
          totalBudgetEur: totalBudgetEur ? Number(totalBudgetEur) : null,
          tkpEurCents: tkpCents,
          maxPayoutPerCreatorEur: maxPayoutPerCreatorEur ? Number(maxPayoutPerCreatorEur.replace(',', '.')) : null,
          countingEndsAt: countingEndsAt.trim() || null,
          affiliateEnabled: compensationModel === 'affiliate' || affiliateEnabled,
          affiliateType,
          affiliateRateBps:
            (compensationModel === 'affiliate' || affiliateEnabled) && affiliateType === 'percent'
              ? Math.round((Number(affiliateRatePercent.replace(',', '.')) || 10) * 100)
              : null,
          affiliateFixedCents:
            (compensationModel === 'affiliate' || affiliateEnabled) && affiliateType === 'fixed_per_sale'
              ? Math.round((Number(affiliateFixedEur.replace(',', '.')) || 15) * 100)
              : null,
          affiliateTargetUrl: affiliateTargetUrl.trim(),
          retainerMonthlyEur: compensationModel === 'retainer' && retainerMonthlyEur ? Number(retainerMonthlyEur) : null,
          retainerVideosPerMonth:
            compensationModel === 'retainer' && retainerVideosPerMonth ? Number(retainerVideosPerMonth) : null,
          retainerMinMonths: compensationModel === 'retainer' && retainerMinMonths ? Number(retainerMinMonths) : null,
          retainerPerks: compensationModel === 'retainer' ? retainerPerks.trim() : '',
          requiresProductChoice,
          productChoicePrompt,
          discountCode,
          briefingChecklist: checklistLines,
          requiredMention,
          requiredHashtags,
          usageRights,
          deadline,
          visibility,
          platforms,
          description,
          creatorPublicIds: selectedInviteIds,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Kampagne konnte nicht angelegt werden.');

      trackUGCEvents.campaignCreated({
        model: compensationModel,
        affiliate: compensationModel === 'affiliate' || affiliateEnabled,
        highRisk: brand.billingTier === 'high_risk_custom' || highRiskCheck.flagged,
        source: 'brand_workspace',
      });
      if (highRiskCheck.flagged) {
        trackUGCEvents.highRiskDetected({ category: highRiskCheck.suggestedCategory, surface: 'campaign_builder' });
      }
      clearQuickBriefDraft();
      onCreated(String(data.campaign.publicId));
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Fehler beim Anlegen.');
      setCreating(false);
    }
  };

  const progressPct = Math.round(((step + 1) / WIZARD_STEPS.length) * 100);

  return (
    <div className="space-y-6">
      {conciergeTarget && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-[#06458F]/35 bg-[#EBF2FA] px-4 py-3.5 text-sm text-[#202124]"
        >
          <div className="flex items-start gap-2.5">
            <ShieldCheck size={18} className="mt-0.5 shrink-0 text-[#06458F]" aria-hidden="true" />
            <div>
              <p>
                <strong className="text-[#06458F]">Concierge-Modus (Kundenkonto):</strong>{' '}
                Diese Kampagne wird direkt im Konto von{' '}
                <strong>{conciergeTarget.companyName || conciergeTarget.contactName || conciergeTarget.email}</strong>{' '}
                ({conciergeTarget.email}) angelegt.
              </p>
              <p className="mt-0.5 text-xs text-[#5C6470]">
                Verfügbares Kunden-Wallet:{' '}
                <strong className="font-mono text-[#06458F]">
                  {(conciergeTarget.availableCents / 100).toLocaleString('de-DE', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}{' '}
                  €
                </strong>{' '}
                · Budget-Reservierung und Rechnungen laufen direkt über dieses Kundenkonto.
              </p>
            </div>
          </div>
          {onClearConciergeTarget && (
            <button
              type="button"
              onClick={onClearConciergeTarget}
              className="shrink-0 text-xs font-semibold text-[#06458F] underline underline-offset-2 hover:text-[#053673]"
            >
              Stattdessen für eigenes Konto anlegen
            </button>
          )}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-12 lg:items-end">
        <div className="lg:col-span-7">
          <h2 className="font-display text-2xl font-bold text-[#202124] sm:text-3xl">Neue Kampagne</h2>
          <p className="mt-1 text-sm leading-6 text-[#5C6470]">
            Sprich dein Vorhaben kurz ein oder geh die fünf Schritte selbst durch.
          </p>
        </div>
        <div className="text-sm lg:col-span-5">
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-[#5C6470]">Briefing zu {briefingScore.score} % vollständig</span>
            <span className="font-semibold tabular-nums text-[#202124]">
              {poolLoading ? 'Creator werden gezählt ...' : `${poolTotalCount !== null ? poolTotalCount : CREATOR_COUNT_LABEL} Creator im Verzeichnis`}
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#DCE2EA]">
            <div
              className="h-full w-full origin-left rounded-full bg-[#1F9D55] transition-transform duration-300 motion-reduce:transition-none"
              style={{ transform: `scaleX(${briefingScore.score / 100})` }}
            />
          </div>
          <p className="mt-1.5 text-[#5C6470]">{briefingScore.nextTip}</p>
        </div>
      </div>

      {/* VOICE-FIRST & URL SHORTCUT */}
      <div className="rounded-card border border-[#06458F]/25 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-input bg-[#062A59] text-white">
              <Sparkles size={17} aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-bold text-[#202124]">
                Kampagne vorausfüllen lassen
              </p>
              <p className="text-xs text-[#5C6470]">
                Nenne Produkt, Anzahl der Videos und Budget. Die KI trägt alles in die fünf Schritte ein.
              </p>
            </div>
          </div>

          {canRecord && (
            <button
              type="button"
              disabled={aiDraftBusy}
              onClick={toggleVoiceRecording}
              className={`inline-flex min-h-[48px] shrink-0 items-center gap-2 rounded-input px-4 text-xs font-bold transition-colors disabled:opacity-60 ${
                recording
                  ? 'bg-[#F2072A] text-white hover:bg-[#D10523]'
                  : 'bg-[#06458F] text-white hover:bg-[#053673]'
              }`}
            >
              {recording ? <Square size={14} aria-hidden="true" /> : <Mic size={14} aria-hidden="true" />}
              <span>
                {recording
                  ? `Stoppen & ausfüllen (00:${String(recSeconds).padStart(2, '0')})`
                  : 'Einsprechen'}
              </span>
            </button>
          )}
        </div>

        <div className="mt-3.5 grid gap-2.5 lg:grid-cols-12">
          <input
            type="text"
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            placeholder="z. B. Veganes Proteinpulver, 5 TikTok-Videos von Fitness-Creatorn in DE, 1.500 € Budget, 10 % Affiliate"
            className="min-h-[48px] rounded-input border border-[#DCE2EA] bg-[#F5F7FA] px-3.5 text-base text-[#202124] outline-none sm:text-sm focus:border-[#06458F] focus:bg-white lg:col-span-6"
          />
          <div className="relative lg:col-span-4">
            <Globe size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#5C6470]" aria-hidden="true" />
            <input
              type="url"
              value={aiWebsiteUrl}
              onChange={(e) => setAiWebsiteUrl(e.target.value)}
              placeholder="Shop-URL (optional)"
              className="min-h-[48px] w-full rounded-input border border-[#DCE2EA] bg-[#F5F7FA] pl-8 pr-3 text-base text-[#202124] outline-none sm:text-sm focus:border-[#06458F] focus:bg-white"
            />
          </div>
          <button
            type="button"
            disabled={aiDraftBusy || recording}
            onClick={() => void requestAiDraft()}
            className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-input border border-[#06458F] bg-[#EBF2FA] px-4 text-xs font-bold text-[#06458F] transition-colors hover:bg-[#06458F] hover:text-white disabled:opacity-60 lg:col-span-2"
          >
            <Sparkles size={13} aria-hidden="true" />
            <span>{aiDraftBusy ? 'Analysiert …' : 'Ausfüllen'}</span>
          </button>
        </div>

        {aiDraftNotice && (
          <p role="status" className="mt-3 rounded-input border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-900">
            {aiDraftNotice}
          </p>
        )}
        {aiDraftError && (
          <p role="alert" className="mt-3 rounded-input border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-800">
            {aiDraftError}
          </p>
        )}
      </div>

      {loadedFromQuickBrief && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-input border border-[#06458F]/20 bg-white px-4 py-3 text-xs text-[#202124]">
          <p>
            <span className="mr-2 inline-block rounded bg-[#EBF2FA] px-2 py-0.5 font-bold text-[#06458F]">Übernommen</span>
            Deine Angaben aus dem 60-Sekunden-Schnellstart wurden vorausgefüllt. Prüfe kurz die Schritte und schalte die Kampagne live.
          </p>
          <button
            type="button"
            onClick={() => {
              clearQuickBriefDraft();
              setLoadedFromQuickBrief(false);
            }}
            className="font-semibold text-[#5C6470] underline hover:text-[#202124]"
          >
            Hinweis schließen
          </button>
        </div>
      )}

      {/* Schritte: mobil als Balken mit Text, ab sm anklickbar */}
      <div>
        <p className="mb-2 text-sm font-medium text-[#5C6470] sm:hidden">
          Schritt {step + 1} von {WIZARD_STEPS.length}: <span className="text-[#202124]">{WIZARD_STEPS[step].short}</span>
        </p>
        <div
          role="progressbar"
          aria-label="Fortschritt der Kampagne"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progressPct}
          className="h-1.5 w-full overflow-hidden rounded-full bg-[#DCE2EA]"
        >
          <div
            className="h-full w-full origin-left rounded-full bg-[#06458F] transition-transform duration-300 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none"
            style={{ transform: `scaleX(${progressPct / 100})` }}
          />
        </div>
        <ol className="hidden grid-cols-5 sm:grid">
          {WIZARD_STEPS.map((s) => {
            const isCurrent = step === s.id;
            const isDone = step > s.id;
            return (
              <li key={s.id}>
                <button
                  type="button"
                  aria-current={isCurrent ? 'step' : undefined}
                  onClick={() => {
                    setCreateError('');
                    setStep(s.id);
                  }}
                  className={`flex min-h-[44px] w-full items-center gap-1.5 text-left text-sm transition-colors ${
                    isCurrent ? 'font-bold text-[#06458F]' : 'font-medium text-[#5C6470] hover:text-[#202124]'
                  }`}
                >
                  {isDone ? <Check size={15} className="shrink-0 text-[#1F9D55]" aria-label="Erledigt" /> : <span className="tabular-nums">{s.id + 1}.</span>}
                  <span className="truncate">{s.short}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {/* WIZARD FORM BODY */}
      <form onSubmit={handleCreate} className="rounded-card border border-[#DCE2EA] bg-white p-5 sm:p-7">
        <StepSlide stepKey={step} direction={stepDirection}>
        <h3 className="font-display text-xl font-bold text-[#202124]">
          {WIZARD_STEPS[step].title}
        </h3>

        {/* SCHRITT 1: ZIEL & PLATTFORMEN */}
        {step === 0 && (
          <div className="mt-5 space-y-6">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12">
              {MODEL_CARDS.map((card, index) => {
                const Icon = card.Icon;
                const selected = activePreset === card.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => applyPreset(card.id)}
                    aria-pressed={selected}
                    className={`btn-press flex items-start gap-3 rounded-input border p-4 text-left sm:flex-col ${
                      index < 3 ? 'lg:col-span-4' : 'lg:col-span-3'
                    } ${index === MODEL_CARDS.length - 1 ? 'sm:col-span-2 lg:col-span-3' : ''} ${
                      selected
                        ? 'border-[#06458F] bg-[#EBF2FA] ring-1 ring-[#06458F]'
                        : 'border-[#DCE2EA] bg-white hover:border-[#06458F]'
                    }`}
                  >
                    <Icon size={20} className="mt-0.5 shrink-0 text-[#06458F]" aria-hidden="true" />
                    <span>
                      <span className="block text-base font-bold text-[#202124]">{card.title}</span>
                      <span className="mt-0.5 block text-sm font-medium text-[#06458F]">{card.badge}</span>
                      <span className="mt-2 block text-sm leading-6 text-[#5C6470]">{card.description}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div>
              <span className={labelClass}>Auf welchen Kanälen soll Content entstehen? *</span>
              <div className="flex flex-wrap gap-2">
                {PLATFORM_OPTIONS.map(([id, label]) => {
                  const active = platforms.includes(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => togglePlatform(id)}
                      className={`btn-press inline-flex min-h-[40px] items-center gap-2 rounded-button border px-4 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-[#06458F] bg-[#06458F] text-white'
                          : 'border-[#DCE2EA] bg-white text-[#202124] hover:border-[#06458F]'
                      }`}
                    >
                      <NetworkLogo platform={id} size={15} monochrome={active} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-[#5C6470]">
                Hinweis: Öffentliche Creator-Postings müssen klar als „Werbung“ oder „Anzeige“ gekennzeichnet sein.
              </p>
            </div>
          </div>
        )}

        {/* SCHRITT 2: PRODUKT & STORY */}
        {step === 1 && (
          <div className="mt-5 space-y-5">
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="wiz-title" className={labelClass}>Kampagnentitel *</label>
                <input
                  id="wiz-title"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="z. B. Sommer-Launch Protein-Shake Short-Videos (DE)"
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="wiz-brand" className={labelClass}>Anzeigename der Brand</label>
                <input
                  id="wiz-brand"
                  value={brandDisplayName}
                  onChange={(e) => setBrandDisplayName(e.target.value)}
                  placeholder="z. B. GlowSkin"
                  className={fieldClass}
                />
              </div>
            </div>

            <div>
              <label htmlFor="wiz-niche" className={labelClass}>Branche / Nische (für präzises Creator-Matching)</label>
              <input
                id="wiz-niche"
                value={niche}
                onChange={(e) => setNiche(e.target.value)}
                placeholder="z. B. Skincare, Fitness & Supplements, B2B SaaS"
                className={fieldClass}
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {NICHE_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setNiche(chip)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                      niche === chip
                        ? 'border-[#06458F] bg-[#EBF2FA] text-[#06458F]'
                        : 'border-[#DCE2EA] bg-[#F5F7FA] text-[#5C6470] hover:border-[#06458F] hover:text-[#202124]'
                    }`}
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="wiz-deliverables" className={labelClass}>Deliverables (was genau liefern Creator?)</label>
              <input
                id="wiz-deliverables"
                value={deliverables}
                onChange={(e) => setDeliverables(e.target.value)}
                className={fieldClass}
              />
            </div>

            <div>
              <label htmlFor="wiz-desc" className={labelClass}>Briefing &amp; Produktdetails</label>
              <textarea
                id="wiz-desc"
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Was macht euer Produkt besonders? Wer ist die Zielgruppe? Welche Hooks oder Do's & Don'ts sind euch wichtig?"
                className={fieldClass}
              />
            </div>

            {highRiskCheck.flagged && (
              <div className="flex items-start gap-2.5 rounded-input border border-[#F2072A]/35 bg-[#F2072A]/5 p-4 text-xs leading-5 text-[#202124]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#D10523]" aria-hidden="true" />
                <div>
                  <p className="font-bold text-[#D10523]">Diese Branche braucht einen eigenen Zahlungsweg</p>
                  <p className="mt-0.5 text-[#5C6470]">{highRiskCheck.summary}</p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* SCHRITT 3: BUDGET, VERGÜTUNG & SICHTBARKEIT */}
        {step === 2 && (
          <div className="mt-5 space-y-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="wiz-model" className={labelClass}>Vergütungsmodell</label>
                <select
                  id="wiz-model"
                  value={compensationModel}
                  onChange={(e) => {
                    const next = e.target.value as CompensationModel;
                    setCompensationModel(next);
                    if (next === 'affiliate' || next === 'retainer') setAffiliateEnabled(true);
                  }}
                  className={fieldClass}
                >
                  <option value="tkp">Preis pro 1.000 Views</option>
                  <option value="fixed">Einzelvideo zum Festpreis</option>
                  <option value="retainer">Monats-Retainer (Stamm-Creator)</option>
                  <option value="hybrid">Hybrid (Fixpreis + View-Bonus)</option>
                  <option value="affiliate">Affiliate / Kickback</option>
                  <option value="barter">Produkt / Seeding</option>
                </select>
              </div>

              {compensationModel === 'tkp' ? (
                <div>
                  <label htmlFor="wiz-tkp" className={labelClass}>Preis pro 1.000 Views (€)</label>
                  <input
                    id="wiz-tkp"
                    type="number"
                    min={0.5}
                    step="0.10"
                    value={tkpEur}
                    onChange={(e) => setTkpEur(e.target.value)}
                    className={fieldClass}
                  />
                  <div className="mt-1.5 flex gap-1.5">
                    {['1.50', '2.00', '3.00', '5.00'].map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setTkpEur(val)}
                        className="rounded-full border border-[#DCE2EA] bg-[#F5F7FA] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#202124] hover:border-[#06458F]"
                      >
                        {val.replace('.', ',')} €
                      </button>
                    ))}
                  </div>
                </div>
              ) : compensationModel === 'retainer' ? (
                <div>
                  <label htmlFor="wiz-retainer-eur" className={labelClass}>Monats-Fixum (€ / Monat)</label>
                  <input
                    id="wiz-retainer-eur"
                    type="number"
                    min={0}
                    value={retainerMonthlyEur}
                    onChange={(e) => setRetainerMonthlyEur(e.target.value)}
                    className={fieldClass}
                  />
                </div>
              ) : compensationModel === 'affiliate' ? (
                <div>
                  <label htmlFor="wiz-aff-val" className={labelClass}>
                    {affiliateType === 'fixed_per_sale' ? 'Kickback / Sale (€)' : 'Provision (%)'}
                  </label>
                  <input
                    id="wiz-aff-val"
                    type="number"
                    min={1}
                    max={affiliateType === 'fixed_per_sale' ? 5000 : 80}
                    value={affiliateType === 'fixed_per_sale' ? affiliateFixedEur : affiliateRatePercent}
                    onChange={(e) =>
                      affiliateType === 'fixed_per_sale'
                        ? setAffiliateFixedEur(e.target.value)
                        : setAffiliateRatePercent(e.target.value)
                    }
                    className={fieldClass}
                  />
                </div>
              ) : (
                <div>
                  <label htmlFor="wiz-per-video" className={labelClass}>
                    {compensationModel === 'hybrid' ? 'Basis-Honorar pro Video (€)' : 'Fixpreis pro Video (€)'}
                  </label>
                  <input
                    id="wiz-per-video"
                    type="number"
                    min={0}
                    value={budgetPerVideoEur}
                    onChange={(e) => setBudgetPerVideoEur(e.target.value)}
                    placeholder={compensationModel === 'hybrid' ? '50' : '250'}
                    className={fieldClass}
                  />
                  {compensationModel === 'hybrid' && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {['50', '100', '150', '250'].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setBudgetPerVideoEur(val)}
                          className="rounded-full border border-[#DCE2EA] bg-[#F5F7FA] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#202124] hover:border-[#06458F]"
                        >
                          {val} €
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label htmlFor="wiz-total" className={labelClass}>
                  {isFreeFixed
                    ? 'Geplantes Video-Budget (€ netto, 0 % Gebühr)'
                    : isPaidBudgetRequired
                      ? 'Budget-Obergrenze (€ netto) *'
                      : `Budget-Obergrenze (€ netto, leer = ${CAMPAIGN_FLAT_FEE_EUR} €)`}
                </label>
                <input
                  id="wiz-total"
                  type="number"
                  min={isFreeFixed ? 1 : isPaidBudgetRequired ? CAMPAIGN_FLAT_FEE_EUR : 0}
                  required={isPaidBudgetRequired}
                  placeholder={isFreeFixed ? '300' : isPaidBudgetRequired ? '500' : String(CAMPAIGN_FLAT_FEE_EUR)}
                  value={totalBudgetEur}
                  onChange={(e) => setTotalBudgetEur(e.target.value)}
                  className={fieldClass}
                />
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {(isFreeFixed
                    ? ['150', '300', '500', '1000']
                    : isPaidBudgetRequired
                      ? ['500', '1000', '2500', '5000']
                      : [String(CAMPAIGN_FLAT_FEE_EUR), '500', '1000', '2500']
                  ).map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setTotalBudgetEur(val)}
                      className="rounded-full border border-[#DCE2EA] bg-[#F5F7FA] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#202124] hover:border-[#06458F]"
                    >
                      {Number(val).toLocaleString('de-DE')} €
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {(compensationModel === 'tkp' || compensationModel === 'hybrid') && (
              <div
                className={`grid gap-3 rounded-input border border-[#06458F]/20 bg-[#F5F7FA] p-4 ${
                  compensationModel === 'hybrid' ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
                }`}
              >
                {compensationModel === 'hybrid' && (
                  <div>
                    <label htmlFor="wiz-tkp-hybrid" className={labelClass}>
                      View-Bonus pro 1.000 Views on top (€)
                    </label>
                    <input
                      id="wiz-tkp-hybrid"
                      type="number"
                      min={0.5}
                      step="0.10"
                      value={tkpEur}
                      onChange={(e) => setTkpEur(e.target.value)}
                      className={fieldClass}
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {['1.50', '2.00', '3.00', '5.00'].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setTkpEur(val)}
                          className="rounded-full border border-[#DCE2EA] bg-white px-2.5 py-0.5 font-mono text-xs font-semibold text-[#202124] hover:border-[#06458F]"
                        >
                          {val.replace('.', ',')} €
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div>
                  <label htmlFor="wiz-creator-cap" className={labelClass}>
                    Max. Auszahlung pro Creator (€, optional)
                  </label>
                  <input
                    id="wiz-creator-cap"
                    type="number"
                    min={1}
                    max={100000}
                    step="1"
                    value={maxPayoutPerCreatorEur}
                    onChange={(e) => setMaxPayoutPerCreatorEur(e.target.value)}
                    placeholder="z. B. 500"
                    className={fieldClass}
                  />
                  <p className="mt-1 text-xs text-[#5C6470]">
                    {compensationModel === 'hybrid'
                      ? 'Harter Gesamtdeckel je Creator inkl. Basis-Honorar + View-Bonus (z. B. 50 € Basis + max. 450 € Views = 500 €).'
                      : 'Harter Deckel pro Creator über alle Clips dieser Kampagne hinweg (z. B. 500 € = max. 250.000 Views bei 2 € TKP).'}
                  </p>
                </div>
                <div>
                  <label htmlFor="wiz-counting-end" className={labelClass}>
                    Zählende / Stichtag (optional)
                  </label>
                  <input
                    id="wiz-counting-end"
                    type="date"
                    value={countingEndsAt}
                    onChange={(e) => setCountingEndsAt(e.target.value)}
                    className={fieldClass}
                  />
                  <p className="mt-1 text-xs text-[#5C6470]">
                    Views zählen inkl. diesem Tag bis 23:59 Uhr (MEZ/MESZ). Danach friert der View-Sync automatisch ein.
                  </p>
                </div>
              </div>
            )}

            {compensationModel === 'retainer' && (
              <div className="grid gap-3 rounded-input border border-[#06458F]/20 bg-[#F5F7FA] p-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="wiz-ret-videos" className={labelClass}>Videos / Monat</label>
                  <input
                    id="wiz-ret-videos"
                    type="number"
                    min={1}
                    max={200}
                    value={retainerVideosPerMonth}
                    onChange={(e) => setRetainerVideosPerMonth(e.target.value)}
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label htmlFor="wiz-ret-months" className={labelClass}>Mindestlaufzeit (Monate)</label>
                  <input
                    id="wiz-ret-months"
                    type="number"
                    min={1}
                    max={36}
                    value={retainerMinMonths}
                    onChange={(e) => setRetainerMinMonths(e.target.value)}
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label htmlFor="wiz-ret-perks" className={labelClass}>Zusatz-Perks</label>
                  <input
                    id="wiz-ret-perks"
                    value={retainerPerks}
                    onChange={(e) => setRetainerPerks(e.target.value)}
                    className={fieldClass}
                  />
                </div>
              </div>
            )}

            {/* Optionales 0-%-Wallet-Escrow fuer reine Fixpreis-Kampagnen (z. B. Sammelrechnung / Agentur-Guthaben) */}
            {isFreeFixed && (
              <div className="rounded-card border border-[#06458F]/20 bg-[#F5F7FA] p-4">
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={useFixedWalletEscrow}
                    onChange={(e) => setUseFixedWalletEscrow(e.target.checked)}
                    className="mt-1 h-4 w-4 shrink-0 rounded border-[#DCE2EA] accent-[#06458F]"
                  />
                  <span className="text-xs leading-5 text-[#202124]">
                    <strong className="block text-sm font-bold text-[#06458F]">
                      Aus Marken-Wallet auszahlen (0 % Gebühr · inkl. Creator-Gutschrift)
                    </strong>
                    Ideal, wenn das Video-Budget per Sammelrechnung im Marken-Wallet liegt (z. B. 750 € für 5 Videos à 150 €):
                    100 % des reservierten Budgets gehen direkt an die Creator, UGC VZ erstellt die Gutschriften und bucht
                    ungenutztes Restbudget 1:1 zurück. Ohne Haken läuft die Kampagne als direkte Abrechnung zwischen Marke &amp; Creator.
                  </span>
                </label>
              </div>
            )}

            {/* Live Budget-Rechnung */}
            {effectiveTotalBudgetEur > 0 && feeSplit && (
              <div
                className={`space-y-3 rounded-card border p-4 text-xs ${
                  (!isFreeFixed && totalBudgetNumeric > 0 && totalBudgetNumeric < CAMPAIGN_FLAT_FEE_EUR)
                  || (minBudgetForOneVideoEur !== null && totalBudgetNumeric < minBudgetForOneVideoEur)
                    ? 'border-[#F2072A]/40 bg-[#FFF5F6]'
                    : 'border-emerald-200 bg-emerald-50/70'
                }`}
              >
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <span className="text-[#5C6470]">
                      {isFreeFixed
                        ? useFixedWalletEscrow
                          ? 'Wallet-Reservierung (Video-Budget)'
                          : 'Geplantes Video-Budget'
                        : isPaidBudgetRequired || totalBudgetNumeric > 0
                          ? 'Deine Budget-Obergrenze'
                          : 'Aktivierungs-Budget (Netzwerk-Fee)'}
                    </span>
                    <p className="mt-0.5 font-mono text-base font-extrabold text-[#202124]">
                      {effectiveTotalBudgetEur.toLocaleString('de-DE')} € netto
                    </p>
                    <span className="text-xs text-[#5C6470]">
                      {isFreeFixed
                        ? useFixedWalletEscrow
                          ? '100 % Creator-Pool · Auszahlung & Gutschrift über UGC VZ'
                          : 'Keine Vorkasse · Abrechnung direkt mit Creator'
                        : 'Mehr zahlst du garantiert nie'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#5C6470]">
                      {isFreeFixed
                        ? useFixedWalletEscrow
                          ? '0 € Plattformgebühr (Wallet-Escrow inkl. Gutschrift)'
                          : '0 € Plattformgebühr (kostenlose Direktvermittlung)'
                        : feeSplit.flatFeeApplied
                          ? `Netzwerk-Fee (${CAMPAIGN_FLAT_FEE_EUR} € Flat bis 1.000 €)`
                          : 'Servicegebühr (15 % ab 1.000 €)'}
                    </span>
                    <p className={`mt-0.5 font-mono text-base font-bold ${isFreeFixed ? 'text-emerald-800' : 'text-[#06458F]'}`}>
                      {feeEur.toLocaleString('de-DE', {
                        minimumFractionDigits: feeEur % 1 ? 2 : 0,
                        maximumFractionDigits: 2,
                      })}{' '}
                      €
                    </p>
                    <span className="text-xs text-[#5C6470]">
                      {isFreeFixed
                        ? useFixedWalletEscrow
                          ? '0 € Gebühr · ungenutztes Budget 100 % erstattbar'
                          : 'Keine Vorkasse · sofort aktiv · Creator 0 %'
                        : `${CAMPAIGN_FLAT_FEE_EUR} € nach Aktivierung nicht erstattbar · Creator 0 %`}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#5C6470]">
                      {estimatedCapViews !== null
                        ? 'Rechnerisches View-Limit'
                        : estimatedVideos !== null
                          ? 'Gedeckte Videos im Budget'
                          : 'Creator-Auszahlungspool'}
                    </span>
                    <p
                      className={`mt-0.5 font-mono text-base font-extrabold ${
                        estimatedVideos === 0 ? 'text-[#C90522]' : 'text-emerald-800'
                      }`}
                    >
                      {estimatedCapViews !== null
                        ? `bis ${estimatedCapViews.toLocaleString('de-DE')} Views`
                        : estimatedVideos !== null
                          ? `${estimatedVideos} ${estimatedVideos === 1 ? 'Video' : 'Videos'} (${creatorPoolEur.toLocaleString('de-DE')} € Pool)`
                          : `${creatorPoolEur.toLocaleString('de-DE')} €`}
                    </p>
                    <span className="text-xs text-[#5C6470]">
                      {estimatedVideos === 0 && minBudgetForOneVideoEur
                        ? `Mindestbudget für 1 Video: ${minBudgetForOneVideoEur} €`
                        : isFreeFixed
                          ? '100 % gehen direkt an den Creator (0 % UGC VZ Fee)'
                          : creatorPoolEur === 0 && !isPaidBudgetRequired
                            ? '0 € Vorab-Pool · Provisionen/Seeding direkt'
                            : 'Ungenutztes Creator-Budget gibt es zu 100 % zurück'}
                    </span>
                  </div>
                </div>
                {!isFreeFixed && totalBudgetNumeric > 0 && totalBudgetNumeric < CAMPAIGN_FLAT_FEE_EUR && (
                  <p className="font-semibold text-[#C90522]">
                    Das Mindestbudget je Kampagne beträgt {CAMPAIGN_FLAT_FEE_EUR} € netto ({CAMPAIGN_FLAT_FEE_EUR} € Netzwerk-Fee bis 1.000 €, darüber 15 %).
                  </p>
                )}
                {(isFreeFixed || !(totalBudgetNumeric > 0 && totalBudgetNumeric < CAMPAIGN_FLAT_FEE_EUR))
                  && minBudgetForOneVideoEur !== null
                  && totalBudgetNumeric < minBudgetForOneVideoEur && (
                    <p className="font-semibold text-[#C90522]">
                      {isFreeFixed
                        ? `Dein geplantes Budget (${creatorPoolEur.toLocaleString('de-DE')} €) reicht noch nicht für 1 Video à ${perVideoNumeric} €. Bitte erhöhe das Budget auf mindestens ${minBudgetForOneVideoEur} € (oder passe den Videopreis an).`
                        : `Dein Creator-Pool (${creatorPoolEur.toLocaleString('de-DE')} €) reicht noch nicht für 1 Video à ${perVideoNumeric} €. Bitte erhöhe die Budget-Obergrenze auf mindestens ${minBudgetForOneVideoEur} € (oder passe den Videopreis an).`}
                    </p>
                  )}
              </div>
            )}

            {/* Sichtbarkeit als 2 klare Karten */}
            <div>
              <span className={labelClass}>Wie sollen Creator deine Kampagne finden?</span>
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  {
                    id: 'open' as const,
                    title: 'Offen im Creator-Verzeichnis ausschreiben',
                    desc: 'Passende verifizierte Creator sehen die Ausschreibung im Verzeichnis und bewerben sich aktiv.',
                  },
                  {
                    id: 'invite_only' as const,
                    title: 'Nur per Direkteinladung',
                    desc: 'Privat: Nur Creator, die du selbst anstupst und einlädst, sehen das Briefing.',
                  },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setVisibility(opt.id)}
                    aria-pressed={visibility === opt.id}
                    className={`rounded-input border p-4 text-left transition-colors ${
                      visibility === opt.id
                        ? 'border-[#06458F] bg-[#EBF2FA]/60'
                        : 'border-[#DCE2EA] bg-[#F5F7FA]/50 hover:border-[#06458F]'
                    }`}
                  >
                    <p className="text-sm font-bold text-[#202124]">{opt.title}</p>
                    <p className="mt-1 text-xs leading-5 text-[#5C6470]">{opt.desc}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* SCHRITT 4: CHECKLISTE, RECHTE & EXTRAS */}
        {step === 3 && (
          <div className="mt-5 space-y-5">
            <div>
              <label htmlFor="wiz-checklist" className={labelClass}>
                Pflicht-Checkliste für die Beitragsprüfung (1 Punkt pro Zeile)
              </label>
              <div className="mb-2.5 flex flex-wrap gap-1.5">
                {CHECKLIST_SUGGESTIONS.map((sugg) => {
                  const active = checklistLines.includes(sugg);
                  return (
                    <button
                      key={sugg}
                      type="button"
                      onClick={() => toggleChecklistSuggestion(sugg)}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                          : 'border-[#DCE2EA] bg-[#F5F7FA] text-[#5C6470] hover:border-[#06458F]'
                      }`}
                    >
                      {active ? '✓ ' : '+ '}
                      {sugg.length > 42 ? `${sugg.slice(0, 42)}…` : sugg}
                    </button>
                  );
                })}
              </div>
              <textarea
                id="wiz-checklist"
                rows={4}
                value={checklistText}
                onChange={(e) => setChecklistText(e.target.value)}
                className={fieldClass}
              />
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="wiz-rights" className={labelClass}>Nutzungsrechte</label>
                <input
                  id="wiz-rights"
                  value={usageRights}
                  onChange={(e) => setUsageRights(e.target.value)}
                  className={fieldClass}
                />
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {RIGHTS_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setUsageRights(chip)}
                      className="rounded-full border border-[#DCE2EA] bg-[#F5F7FA] px-2.5 py-0.5 text-xs font-medium text-[#5C6470] hover:border-[#06458F] hover:text-[#202124]"
                    >
                      {chip.slice(0, 32)}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label htmlFor="wiz-deadline" className={labelClass}>Zeitplan / Frist</label>
                <input
                  id="wiz-deadline"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className={fieldClass}
                />
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {DEADLINE_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setDeadline(chip)}
                      className="rounded-full border border-[#DCE2EA] bg-[#F5F7FA] px-2.5 py-0.5 text-xs font-medium text-[#5C6470] hover:border-[#06458F] hover:text-[#202124]"
                    >
                      {chip.slice(0, 30)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Optionale Extras hinter klaren Toggles */}
            <div className="space-y-3 rounded-card border border-[#DCE2EA] bg-[#F5F7FA] p-4">
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={compensationModel === 'affiliate' || affiliateEnabled}
                  disabled={compensationModel === 'affiliate'}
                  onChange={(e) => setAffiliateEnabled(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#06458F]"
                />
                <span className="text-sm text-[#202124]">
                  <strong>Affiliate / Kickback aktivieren (eigener Creator-Code &amp; /r/CODE Link)</strong>
                  <span className="block text-xs text-[#5C6470]">
                    Automatisches Tracking pro ausgewähltem Creator, 0 % Gebühr für Creator.
                  </span>
                  {compensationModel === 'fixed' && (
                    <span className="mt-1 block text-xs font-medium text-[#06458F]">
                      Hinweis: Mit aktiviertem Affiliate-Tracking gilt die einmalige 149 € Netzwerk-Fee (bis 1.000 €, darüber 15 %).
                    </span>
                  )}
                </span>
              </label>
              {(compensationModel === 'affiliate' || affiliateEnabled) && (
                <div className="grid gap-3 pt-1 sm:grid-cols-3">
                  <div>
                    <label htmlFor="wiz-aff-type" className={labelClass}>Kickback-Art</label>
                    <select
                      id="wiz-aff-type"
                      value={affiliateType}
                      onChange={(e) => setAffiliateType(e.target.value as 'percent' | 'fixed_per_sale')}
                      className={fieldClass}
                    >
                      <option value="percent">Prozent vom Bestellwert (%)</option>
                      <option value="fixed_per_sale">Fixbetrag pro Sale (€)</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="wiz-aff-num" className={labelClass}>
                      {affiliateType === 'percent' ? 'Provision (%)' : 'Kickback / Sale (€)'}
                    </label>
                    <input
                      id="wiz-aff-num"
                      type="number"
                      min={1}
                      max={affiliateType === 'percent' ? 80 : 5000}
                      value={affiliateType === 'percent' ? affiliateRatePercent : affiliateFixedEur}
                      onChange={(e) =>
                        affiliateType === 'percent'
                          ? setAffiliateRatePercent(e.target.value)
                          : setAffiliateFixedEur(e.target.value)
                      }
                      className={fieldClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="wiz-aff-url" className={labelClass}>Shop-Ziel-URL</label>
                    <input
                      id="wiz-aff-url"
                      type="url"
                      value={affiliateTargetUrl}
                      onChange={(e) => setAffiliateTargetUrl(e.target.value)}
                      placeholder="https://deinshop.de/produkt"
                      className={fieldClass}
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-3 rounded-card border border-[#DCE2EA] bg-[#F5F7FA] p-4">
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={requiresProductChoice}
                  onChange={(e) => setRequiresProductChoice(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#06458F]"
                />
                <span className="text-sm text-[#202124]">
                  <strong>Produkt-/Varianten-Auswahl bei Bewerbung abfragen (Musterversand)</strong>
                  <span className="block text-xs text-[#5C6470]">
                    Creator nennen direkt ihr Wunschprodukt oder ihre Größe bei der Bewerbung.
                  </span>
                </span>
              </label>
              {requiresProductChoice && (
                <input
                  value={productChoicePrompt}
                  onChange={(e) => setProductChoicePrompt(e.target.value)}
                  placeholder="z. B. Welches Produkt / welche Variante aus dem Shop möchtest du erhalten?"
                  className={fieldClass}
                />
              )}
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <label htmlFor="wiz-discount" className={labelClass}>Aktions-/Rabatt-Hinweis</label>
                <input
                  id="wiz-discount"
                  value={discountCode}
                  onChange={(e) => setDiscountCode(e.target.value)}
                  placeholder="z. B. 20 % Shop-Rabatt"
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="wiz-mention" className={labelClass}>Pflicht-Erwähnung</label>
                <input
                  id="wiz-mention"
                  value={requiredMention}
                  onChange={(e) => setRequiredMention(e.target.value)}
                  placeholder="z. B. @deinemarke"
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="wiz-hashtags" className={labelClass}>Pflicht-Hashtags</label>
                <input
                  id="wiz-hashtags"
                  value={requiredHashtags}
                  onChange={(e) => setRequiredHashtags(e.target.value)}
                  placeholder="z. B. #werbung #deinemarke"
                  className={fieldClass}
                />
              </div>
            </div>
          </div>
        )}

        {/* SCHRITT 5: CREATOR-ANSICHT VORSCHAU & DIREKT-EINLADUNG */}
        {step === 4 && (
          <div className="mt-5 space-y-6">
            {/* Live-Vorschau der Ausschreibung aus Creator-Sicht */}
            <div className="rounded-card border-2 border-[#06458F]/20 bg-[#F5F7FA] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-full bg-[#06458F] px-3 py-0.5 text-xs font-bold text-white">
                  Creator-Ansicht Vorschau
                </span>
                <span className="text-xs font-semibold text-[#5C6470]">
                  {visibility === 'open' ? 'Offen im Creator-Verzeichnis' : 'Privat · Nur Einladung'}
                </span>
              </div>
              <h4 className="mt-3 font-display text-xl font-bold text-[#202124]">
                {title || 'Noch kein Kampagnentitel'}
              </h4>
              <p className="mt-1 text-xs font-semibold text-[#06458F]">
                {brandDisplayName || brand.companyName} {niche ? `· ${niche}` : ''}
              </p>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                {platforms.map((p) => (
                  <span key={p} className="rounded-full border border-[#DCE2EA] bg-white px-2.5 py-0.5 font-semibold text-[#202124]">
                    {PLATFORM_OPTIONS.find(([id]) => id === p)?.[1] || p}
                  </span>
                ))}
                {effectiveTotalBudgetEur > 0 && (
                  <span className="rounded-full bg-[#EBF2FA] px-2.5 py-0.5 font-mono font-bold text-[#06458F]">
                    Budget-Limit {effectiveTotalBudgetEur.toLocaleString('de-DE')} € netto
                  </span>
                )}
              </div>
              <p className="mt-3 text-sm text-[#5C6470]">
                <strong className="text-[#202124]">Deliverables:</strong> {deliverables || 'Nicht angegeben'}
              </p>
              {description && (
                <p className="mt-2 whitespace-pre-line text-xs leading-5 text-[#5C6470]">
                  {description.slice(0, 320)}
                  {description.length > 320 ? '…' : ''}
                </p>
              )}
            </div>

            {/* Passende Creator aus dem Pool (optional direkt beim Start einladen!) */}
            {poolMatches.length > 0 && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-[#202124]">
                      Creator direkt einladen (optional)
                    </p>
                    <p className="text-xs text-[#5C6470]">
                      Ausgewählte Profile bekommen eine Einladung, sobald die Kampagne online ist.
                    </p>
                  </div>
                  {selectedInviteIds.length > 0 && (
                    <span className="rounded-full bg-[#06458F] px-3 py-1 text-xs font-bold text-white">
                      {selectedInviteIds.length} zum Einladen markiert
                    </span>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {poolMatches.map((creator) => {
                    const checked = selectedInviteIds.includes(creator.id);
                    return (
                      <button
                        key={creator.id}
                        type="button"
                        onClick={() => toggleInviteCreator(creator.id)}
                        aria-pressed={checked}
                        className={`flex items-start gap-3 rounded-input border p-3.5 text-left transition-colors ${
                          checked
                            ? 'border-[#06458F] bg-[#EBF2FA]/70'
                            : 'border-[#DCE2EA] bg-white hover:border-[#06458F]'
                        }`}
                      >
                        <CreatorAvatar name={creator.name} image={creator.image} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate text-sm font-bold text-[#202124]">{creator.name}</p>
                            <span
                              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${
                                checked ? 'bg-[#06458F] text-white' : 'bg-[#F5F7FA] text-[#5C6470]'
                              }`}
                            >
                              {checked ? <Check size={10} /> : <Hand size={10} />}
                              {checked ? 'Wird eingeladen' : 'Einladen'}
                            </span>
                          </div>
                          {creator.city && <p className="text-xs text-[#5C6470]">{creator.city}</p>}
                          {creator.topics && (
                            <p className="mt-1 line-clamp-1 text-xs text-[#5C6470]">{creator.topics}</p>
                          )}
                          <p className="mt-1 text-xs font-semibold text-[#06458F]">
                            {humanizePriceText(creator.priceRange) || 'Auf Anfrage'}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        </StepSlide>

        {createError && (
          <p role="alert" className="mt-5 rounded-input border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
            {createError}
          </p>
        )}

        {/* Wizard Navigation Footer */}
        <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-[#DCE2EA] pt-5">
          {step > 0 ? (
            <button
              type="button"
              onClick={() => {
                setCreateError('');
                setStep((s) => s - 1);
              }}
              className="btn-press inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 whitespace-nowrap sm:flex-none rounded-button border border-[#DCE2EA] bg-white px-5 text-sm font-semibold text-[#202124] hover:border-[#06458F]"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Zurück</span>
            </button>
          ) : (
            <span className="text-xs text-[#5C6470]">Schritt 1 von {WIZARD_STEPS.length}</span>
          )}

          {step < WIZARD_STEPS.length - 1 ? (
            <button
              type="button"
              onClick={validateAndAdvance}
              className="btn-press inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 whitespace-nowrap sm:flex-none rounded-button bg-[#06458F] px-6 text-sm font-bold text-white hover:bg-[#053673]"
            >
              <span>Weiter zu „{WIZARD_STEPS[step + 1].short}“</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={creating}
              className="btn-press inline-flex min-h-[48px] items-center gap-2 rounded-button bg-[#06458F] px-7 text-sm font-bold text-white hover:bg-[#053673] disabled:opacity-60"
            >
              <CheckCircle2 size={17} aria-hidden="true" />
              <span>
                {creating
                  ? 'Kampagne wird angelegt …'
                  : selectedInviteIds.length > 0
                    ? `Kampagne anlegen & ${selectedInviteIds.length} Creator einladen`
                    : 'Kampagne anlegen'}
              </span>
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
