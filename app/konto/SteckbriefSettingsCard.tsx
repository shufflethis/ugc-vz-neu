'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  FileText,
  Globe,
  Lock,
  Plus,
  Sparkles,
  Upload,
} from 'lucide-react';
import CreatorSteckbrief from '@/app/components/CreatorSteckbrief';
import type { CreatorProfileView } from '@/app/lib/creator-profile';
import type { CreatorAiProfileRecord } from '@/app/lib/creator-social-analyzer';
import type { CreatorSocialConnection } from '@/app/lib/brand-workspace';
import type { PublicCreatorProfile } from '@/app/lib/creator-public';

export interface KontoAutofillPatch {
  city?: string;
  topics?: string;
  preferredContent?: string;
  rateText?: string;
  equipment?: string;
  industries?: string;
  reachText?: string;
  specialTraits?: string;
  socialLinks?: string[];
  portfolioLinks?: string[];
}

export default function SteckbriefSettingsCard({
  profile,
  aiProfile,
  socialConnections,
  currentSocialLinks,
  currentPortfolioLinks,
  onApplyAutofill,
}: {
  profile: CreatorProfileView;
  aiProfile: CreatorAiProfileRecord | null;
  socialConnections: CreatorSocialConnection[];
  currentSocialLinks: string[];
  currentPortfolioLinks: string[];
  onApplyAutofill: (patch: KontoAutofillPatch) => void;
}) {
  const [publicEnabled, setPublicEnabled] = useState(Boolean(profile.publicSteckbriefEnabled));
  const [motto, setMotto] = useState(profile.steckbriefMotto || '');
  const [groups, setGroups] = useState<string[]>(profile.steckbriefGroups || []);
  const [groupInput, setGroupInput] = useState('');
  const [isB2bCreator, setIsB2bCreator] = useState(Boolean(profile.isB2bCreator));
  const [b2bRole, setB2bRole] = useState(profile.b2bRole || '');
  const [b2bIcpAudience, setB2bIcpAudience] = useState(profile.b2bIcpAudience || '');
  const [linkedinPostRateEur, setLinkedinPostRateEur] = useState(
    profile.linkedinPostRateEur != null ? String(profile.linkedinPostRateEur) : '',
  );
  const [linkedinFollowers, setLinkedinFollowers] = useState(
    profile.linkedinFollowers != null ? String(profile.linkedinFollowers) : '',
  );
  const [isTiktokShopModerator, setIsTiktokShopModerator] = useState(Boolean(profile.isTiktokShopModerator));
  const [tiktokShopHourlyRateEur, setTiktokShopHourlyRateEur] = useState(
    profile.tiktokShopHourlyRateEur != null ? String(profile.tiktokShopHourlyRateEur) : '',
  );
  const [tiktokShopCommissionOpen, setTiktokShopCommissionOpen] = useState(
    Boolean(profile.tiktokShopCommissionOpen),
  );
  const [tiktokShopSetup, setTiktokShopSetup] = useState<'' | 'remote' | 'studio' | 'both'>(
    profile.tiktokShopSetup || '',
  );
  const [tiktokShopLanguages, setTiktokShopLanguages] = useState(profile.tiktokShopLanguages || '');
  const [tiktokShopNiches, setTiktokShopNiches] = useState(profile.tiktokShopNiches || '');
  const [tiktokShopShowreelUrl, setTiktokShopShowreelUrl] = useState(profile.tiktokShopShowreelUrl || '');
  const [showPreview, setShowPreview] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // PDF/Social Auto-Fill State
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfConsent, setPdfConsent] = useState(false);
  const [autofilling, setAutofilling] = useState(false);
  const [autofillMsg, setAutofillMsg] = useState('');

  const publicPath = `/c/${encodeURIComponent(profile.publicId)}`;

  const saveSettings = async (override?: {
    publicSteckbriefEnabled?: boolean;
    steckbriefMotto?: string;
    steckbriefGroups?: string[];
  }) => {
    setSaving(true);
    setErrorMsg('');
    setStatusMsg('');
    const nextEnabled = override?.publicSteckbriefEnabled ?? publicEnabled;
    const nextMotto = override?.steckbriefMotto ?? motto;
    const nextGroups = override?.steckbriefGroups ?? groups;

    try {
      const res = await fetch('/api/creator/steckbrief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          publicSteckbriefEnabled: nextEnabled,
          steckbriefMotto: nextMotto,
          steckbriefGroups: nextGroups,
          isB2bCreator,
          b2bRole,
          b2bIcpAudience,
          linkedinPostRateEur: linkedinPostRateEur.trim() ? Number(linkedinPostRateEur) : null,
          linkedinFollowers: linkedinFollowers.trim() ? Number(linkedinFollowers) : null,
          isTiktokShopModerator,
          tiktokShopHourlyRateEur: tiktokShopHourlyRateEur.trim() ? Number(tiktokShopHourlyRateEur) : null,
          tiktokShopCommissionOpen,
          tiktokShopSetup: tiktokShopSetup || null,
          tiktokShopLanguages,
          tiktokShopNiches,
          tiktokShopShowreelUrl: tiktokShopShowreelUrl.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Steckbrief-Einstellungen konnten nicht gespeichert werden.');
      }
      setPublicEnabled(Boolean(data.publicSteckbriefEnabled));
      setMotto(String(data.steckbriefMotto || ''));
      setGroups(Array.isArray(data.steckbriefGroups) ? data.steckbriefGroups : []);
      if (typeof data.isTiktokShopModerator === 'boolean') {
        setIsTiktokShopModerator(data.isTiktokShopModerator);
      }
      if (typeof data.tiktokShopShowreelUrl === 'string') {
        setTiktokShopShowreelUrl(data.tiktokShopShowreelUrl);
      }
      setStatusMsg(data.message || 'Gespeichert.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublic = async () => {
    const next = !publicEnabled;
    await saveSettings({ publicSteckbriefEnabled: next });
  };

  const handleAddGroup = () => {
    const clean = groupInput.trim().slice(0, 48);
    if (clean.length < 2) return;
    if (groups.length >= 10) {
      setErrorMsg('Du kannst maximal 10 Gruppen anlegen.');
      return;
    }
    if (groups.some((g) => g.toLowerCase() === clean.toLowerCase())) {
      setGroupInput('');
      return;
    }
    setErrorMsg('');
    setGroups((prev) => [...prev, clean]);
    setGroupInput('');
  };

  const handleCopyUrl = async () => {
    if (typeof window === 'undefined') return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${publicPath}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore
    }
  };

  const handleRunPdfAutofill = async () => {
    setErrorMsg('');
    setAutofillMsg('');
    if (!pdfFile && currentSocialLinks.length === 0) {
      setErrorMsg('Bitte wähle ein PDF-Portfolio aus oder hinterlege mindestens einen Social-Link.');
      return;
    }
    if (!pdfConsent) {
      setErrorMsg('Bitte setze zuerst das Häkchen für die einmalige KI-Analyse.');
      return;
    }
    setAutofilling(true);
    try {
      const fd = new FormData();
      fd.append('consent', 'true');
      if (currentSocialLinks.length > 0) fd.append('socialUrls', currentSocialLinks.join('\n'));
      if (currentPortfolioLinks.length > 0) fd.append('portfolioUrls', currentPortfolioLinks.join('\n'));
      if (pdfFile) fd.append('pdf', pdfFile);

      const res = await fetch('/api/creators/autofill', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok || !data?.success || !data.autofill) {
        throw new Error(data?.error || 'Automatisches Ausfüllen fehlgeschlagen.');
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

      const nextMotto = ai.steckbriefMotto || motto;
      const nextGroups = Array.isArray(ai.steckbriefGroups) && ai.steckbriefGroups.length > 0
        ? Array.from(new Set([...groups, ...ai.steckbriefGroups])).slice(0, 10)
        : groups;

      setMotto(nextMotto);
      setGroups(nextGroups);

      onApplyAutofill({
        city: ai.city || undefined,
        topics: ai.topicLabels?.length ? ai.topicLabels.join(', ') : undefined,
        preferredContent: ai.formats?.length ? ai.formats.join(', ') : undefined,
        rateText: ai.rateText || undefined,
        equipment: ai.equipment || undefined,
        industries: ai.industries || undefined,
        reachText: ai.reachText || undefined,
        specialTraits: ai.specialTraits || undefined,
        socialLinks: ai.detectedSocialUrls,
        portfolioLinks: ai.detectedPortfolioUrls,
      });

      setAutofillMsg(
        'Vorschläge wurden in deinen Steckbrief und dein Profil-Formular unten übernommen. Prüfe die Felder und klicke auf Speichern.',
      );
      setPdfFile(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'KI-Analyse fehlgeschlagen.');
    } finally {
      setAutofilling(false);
    }
  };

  const previewProfile: PublicCreatorProfile = {
    public_id: profile.publicId,
    display_name: profile.stageName || profile.name || 'Creator',
    stage_name: profile.stageName || null,
    city: profile.city || null,
    topics: profile.topics || null,
    industries: profile.industries || null,
    preferred_content: profile.preferredContent || null,
    equipment: profile.equipment || null,
    special_traits: profile.specialTraits || null,
    rate_text: profile.rateText || null,
    reach_text: profile.reachText || null,
    pet_context: profile.petContext || null,
    children_context: profile.childrenContext || null,
    steckbrief_motto: motto || null,
    steckbrief_groups: groups,
    public_steckbrief_enabled: publicEnabled,
    is_b2b_creator: isB2bCreator,
    b2b_role: b2bRole || null,
    b2b_icp_audience: b2bIcpAudience || null,
    linkedin_post_rate_eur: linkedinPostRateEur.trim() ? Number(linkedinPostRateEur) : null,
    linkedin_followers: linkedinFollowers.trim() ? Number(linkedinFollowers) : null,
    is_tiktok_shop_moderator: isTiktokShopModerator,
    tiktok_shop_hourly_rate_eur: tiktokShopHourlyRateEur.trim() ? Number(tiktokShopHourlyRateEur) : null,
    tiktok_shop_commission_open: tiktokShopCommissionOpen,
    tiktok_shop_setup: tiktokShopSetup || null,
    tiktok_shop_languages: tiktokShopLanguages || null,
    tiktok_shop_niches: tiktokShopNiches || null,
    tiktok_shop_showreel_url: tiktokShopShowreelUrl.trim() || null,
    approved_summary: aiProfile?.status === 'approved' ? aiProfile.approvedSummary : null,
    avatar_url: `/api/avatar/${encodeURIComponent(profile.publicId)}`,
    portfolio: currentPortfolioLinks,
    socials: socialConnections.length > 0
      ? socialConnections.map((s) => ({
          platform: s.platform,
          url: s.url,
          handle: s.handle || undefined,
          verified: Boolean(s.verifiedAt),
        }))
      : currentSocialLinks.map((url) => ({ platform: 'Social', url })),
    humanVerification: {
      level: currentPortfolioLinks.length > 0 && currentSocialLinks.length > 0 ? 1 : 0,
      name: currentPortfolioLinks.length > 0 ? 'Links hinterlegt' : 'Selbstangabe',
    },
  };

  return (
    <section
      aria-labelledby="konto-steckbrief-title"
      className="mb-8 rounded-3xl border border-[#DCE2EA] bg-white p-6 shadow-[0_8px_32px_rgba(6,42,89,0.06)] sm:p-8"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#DCE2EA] pb-5">
        <div>
          <p className="inline-flex items-center gap-1.5 rounded-[6px] bg-[#06458F] px-2.5 py-0.5 font-mono text-[11px] font-bold text-white">
            ugcVZ Steckbrief
          </p>
          <h2 id="konto-steckbrief-title" className="mt-2 font-display text-2xl font-bold text-[#202124]">
            Dein Steckbrief &amp; teilbares Media-Kit
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-[#5C6470]">
            So sehen Marken dein Profil im Verzeichnis. Optional kannst du deinen Steckbrief als eigene teilbare URL (für deine Social-Bio) freischalten.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowPreview((v) => !v)}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#DCE2EA] bg-[#F5F7FA] px-4 text-xs font-bold text-[#06458F] transition-colors hover:border-[#06458F] hover:bg-[#EBF2FA]"
        >
          {showPreview ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
          <span>{showPreview ? 'Vorschau schließen' : 'Steckbrief-Vorschau'}</span>
        </button>
      </div>

      {/* Opt-in Schalter fuer oeffentliche URL /c/[publicId] */}
      <div
        className={`mt-5 flex flex-col justify-between gap-4 rounded-2xl border p-4 sm:flex-row sm:items-center ${
          publicEnabled
            ? 'border-emerald-200 bg-emerald-50/70'
            : 'border-[#DCE2EA] bg-[#F5F7FA]'
        }`}
      >
        <div className="flex items-start gap-3">
          <span
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
              publicEnabled ? 'bg-emerald-600 text-white' : 'bg-white text-[#5C6470] border border-[#DCE2EA]'
            }`}
          >
            {publicEnabled ? <Globe size={18} aria-hidden="true" /> : <Lock size={18} aria-hidden="true" />}
          </span>
          <div>
            <p className="text-sm font-bold text-[#202124]">
              Google-Indexierung für Steckbrief: {publicEnabled ? 'Aktiv (Opt-in)' : 'Aus (nur per Direktlink & im Verzeichnis)'}
            </p>
            <p className="mt-0.5 text-xs leading-5 text-[#5C6470]">
              {publicEnabled
                ? `Dein Steckbrief ist unter ugc-vz.de${publicPath} direkt teilbar und für Suchmaschinen freigegeben. Marken können dich dort direkt anstupsen (ohne deine private E-Mail).`
                : `Dein Steckbrief ist per Direktlink unter ugc-vz.de${publicPath} teilbar, aber für Suchmaschinen ausgeblendet. Aktiviere die Option, wenn Google dein Media-Kit indexieren darf.`}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyUrl}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#DCE2EA] bg-white px-3 text-xs font-semibold text-[#06458F] hover:border-[#06458F]"
              >
                {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                <span>{copied ? 'Link kopiert' : 'Link kopieren'}</span>
              </button>
              <Link
                href={publicPath}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#06458F] px-3 text-xs font-semibold text-white hover:bg-[#053673]"
              >
                <span>Steckbrief öffnen</span>
                <ExternalLink size={12} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={publicEnabled}
          disabled={saving}
          onClick={handleTogglePublic}
          className={`inline-flex min-h-[42px] shrink-0 items-center justify-center rounded-xl px-4 text-xs font-bold transition-colors disabled:opacity-60 ${
            publicEnabled
              ? 'border border-[#DCE2EA] bg-white text-[#202124] hover:border-[#D10523] hover:text-[#D10523]'
              : 'bg-[#06458F] text-white hover:bg-[#053673]'
          }`}
        >
          {saving ? 'Speichert …' : publicEnabled ? 'Deaktivieren' : 'Steckbrief-Link aktivieren'}
        </button>
      </div>

      {/* Motto & "Meine Gruppen" Editor */}
      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <div>
          <label htmlFor="konto-steckbrief-motto" className="mb-1.5 block text-sm font-semibold text-[#202124]">
            Steckbrief-Motto (optional)
          </label>
          <input
            id="konto-steckbrief-motto"
            type="text"
            maxLength={140}
            value={motto}
            onChange={(e) => setMotto(e.target.value)}
            placeholder="z. B. Ehrliche Produktdemos und starke 3-Sekunden-Hooks"
            className="min-h-[44px] w-full rounded-xl border border-[#DCE2EA] bg-white px-3.5 text-sm text-[#202124] outline-none focus:border-[#06458F] focus:ring-4 focus:ring-[#06458F]/10"
          />
          <p className="mt-1 text-xs text-[#5C6470]">Ein knackiger Satz unter deinem Namen im Steckbrief.</p>
        </div>

        <div>
          <label htmlFor="konto-steckbrief-group" className="mb-1.5 block text-sm font-semibold text-[#202124]">
            Meine Gruppen ({groups.length}/10)
          </label>
          <div className="flex gap-2">
            <input
              id="konto-steckbrief-group"
              type="text"
              maxLength={48}
              value={groupInput}
              onChange={(e) => setGroupInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddGroup();
                }
              }}
              placeholder="z. B. Skincare ohne Filter, Tech-Erklärvideos"
              className="min-h-[44px] flex-1 rounded-xl border border-[#DCE2EA] bg-white px-3.5 text-sm text-[#202124] outline-none focus:border-[#06458F]"
            />
            <button
              type="button"
              onClick={handleAddGroup}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[#06458F]/30 bg-[#EBF2FA] px-3.5 text-xs font-bold text-[#06458F] hover:bg-[#06458F] hover:text-white"
            >
              <Plus size={14} aria-hidden="true" /> Hinzufügen
            </button>
          </div>
          {groups.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {groups.map((group) => (
                <span
                  key={group}
                  className="inline-flex items-center gap-1 rounded-full border border-[#DCE2EA] bg-[#F5F7FA] px-2.5 py-1 text-xs font-semibold text-[#202124]"
                >
                  <span className="text-[#F2072A]">#</span>
                  <span>{group}</span>
                  <button
                    type="button"
                    onClick={() => setGroups((prev) => prev.filter((item) => item !== group))}
                    className="ml-1 text-[#5C6470] hover:text-[#D10523]"
                    aria-label={`Gruppe ${group} entfernen`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* B2B LinkedIn Creator Option (höhere Honorare für B2B-Entscheider-Posts) */}
      <div className="mt-5 rounded-2xl border border-[#DCE2EA] bg-[#F5F7FA] p-4 sm:p-5">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={isB2bCreator}
            onChange={(e) => setIsB2bCreator(e.target.checked)}
            className="mt-1 h-4 w-4 accent-[#06458F]"
          />
          <span className="text-sm text-[#202124]">
            <strong>Auch als B2B LinkedIn Creator buchbar sein</strong>
            <span className="block text-xs text-[#5C6470]">
              Für Founder, Berater, Sales-/Tech-/HR-Experten mit aktiver LinkedIn-Reichweite. B2B-Marken buchen gesponserte Fachposts zu transparenten Festpreisen.
            </span>
          </span>
        </label>

        {isB2bCreator && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="konto-b2b-role" className="mb-1 block text-xs font-semibold text-[#202124]">
                B2B-Rolle / Fachgebiet
              </label>
              <input
                id="konto-b2b-role"
                type="text"
                maxLength={100}
                value={b2bRole}
                onChange={(e) => setB2bRole(e.target.value)}
                placeholder="z. B. SaaS-Gründer, Head of Sales, KI-Beraterin"
                className="min-h-[42px] w-full rounded-xl border border-[#DCE2EA] bg-white px-3.5 text-sm text-[#202124] outline-none focus:border-[#06458F]"
              />
            </div>
            <div>
              <label htmlFor="konto-b2b-icp" className="mb-1 block text-xs font-semibold text-[#202124]">
                Zielgruppe auf LinkedIn (ICP)
              </label>
              <input
                id="konto-b2b-icp"
                type="text"
                maxLength={140}
                value={b2bIcpAudience}
                onChange={(e) => setB2bIcpAudience(e.target.value)}
                placeholder="z. B. Geschäftsführer, Marketing-Leiter, DACH-Tech"
                className="min-h-[42px] w-full rounded-xl border border-[#DCE2EA] bg-white px-3.5 text-sm text-[#202124] outline-none focus:border-[#06458F]"
              />
            </div>
            <div>
              <label htmlFor="konto-b2b-rate" className="mb-1 block text-xs font-semibold text-[#202124]">
                Festpreis pro LinkedIn-Post (€)
              </label>
              <input
                id="konto-b2b-rate"
                type="number"
                min={0}
                max={50000}
                value={linkedinPostRateEur}
                onChange={(e) => setLinkedinPostRateEur(e.target.value)}
                placeholder="z. B. 750"
                className="min-h-[42px] w-full rounded-xl border border-[#DCE2EA] bg-white px-3.5 text-sm text-[#202124] outline-none focus:border-[#06458F]"
              />
            </div>
            <div>
              <label htmlFor="konto-b2b-followers" className="mb-1 block text-xs font-semibold text-[#202124]">
                LinkedIn-Follower (ca.)
              </label>
              <input
                id="konto-b2b-followers"
                type="number"
                min={0}
                max={50000000}
                value={linkedinFollowers}
                onChange={(e) => setLinkedinFollowers(e.target.value)}
                placeholder="z. B. 12000"
                className="min-h-[42px] w-full rounded-xl border border-[#DCE2EA] bg-white px-3.5 text-sm text-[#202124] outline-none focus:border-[#06458F]"
              />
            </div>
          </div>
        )}
      </div>

      {/* TikTok Shop Live-Moderator / Live-Host Option */}
      <div className="mt-4 rounded-2xl border border-[#F2072A]/25 bg-[#FFF5F6]/55 p-4 sm:p-5">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={isTiktokShopModerator}
            onChange={(e) => setIsTiktokShopModerator(e.target.checked)}
            className="mt-1 h-4 w-4 accent-[#D10523]"
          />
          <span className="text-sm text-[#202124]">
            <strong className="inline-flex flex-wrap items-center gap-2">
              <span>Auch als TikTok Shop Live-Moderator / Live-Host buchbar sein</span>
              <span className="rounded-full bg-[#D10523] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                Neu · Live-Shopping
              </span>
            </strong>
            <span className="mt-0.5 block text-xs text-[#5C6470]">
              Für bezahlte TikTok Shop Livestreams (Remote aus deinem Home-Studio oder vor Ort bei Marken &amp; Agenturen). 0 % Plattformgebühr – du legst Stundensatz und Provisions-Option selbst fest.
            </span>
          </span>
        </label>

        {isTiktokShopModerator && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="konto-tsm-rate" className="mb-1 block text-xs font-semibold text-[#202124]">
                Stundensatz für Live-Moderation (€ / Std.)
              </label>
              <input
                id="konto-tsm-rate"
                type="number"
                min={0}
                max={5000}
                value={tiktokShopHourlyRateEur}
                onChange={(e) => setTiktokShopHourlyRateEur(e.target.value)}
                placeholder="z. B. 45"
                className="min-h-[42px] w-full rounded-xl border border-[#DCE2EA] bg-white px-3.5 text-sm text-[#202124] outline-none focus:border-[#06458F]"
              />
            </div>
            <div>
              <label htmlFor="konto-tsm-setup" className="mb-1 block text-xs font-semibold text-[#202124]">
                Einsatzort &amp; Setup
              </label>
              <select
                id="konto-tsm-setup"
                value={tiktokShopSetup}
                onChange={(e) => setTiktokShopSetup(e.target.value as '' | 'remote' | 'studio' | 'both')}
                className="min-h-[42px] w-full rounded-xl border border-[#DCE2EA] bg-white px-3.5 text-sm text-[#202124] outline-none focus:border-[#06458F]"
              >
                <option value="">Bitte wählen (optional)</option>
                <option value="remote">Remote (eigenes Setup / Home-Studio)</option>
                <option value="studio">Vor Ort im Brand-/Agentur-Studio</option>
                <option value="both">Remote &amp; vor Ort im Studio</option>
              </select>
            </div>
            <div>
              <label htmlFor="konto-tsm-languages" className="mb-1 block text-xs font-semibold text-[#202124]">
                Moderations-Sprachen
              </label>
              <input
                id="konto-tsm-languages"
                type="text"
                maxLength={120}
                value={tiktokShopLanguages}
                onChange={(e) => setTiktokShopLanguages(e.target.value)}
                placeholder="z. B. Deutsch (Muttersprache), Englisch"
                className="min-h-[42px] w-full rounded-xl border border-[#DCE2EA] bg-white px-3.5 text-sm text-[#202124] outline-none focus:border-[#06458F]"
              />
            </div>
            <div>
              <label htmlFor="konto-tsm-niches" className="mb-1 block text-xs font-semibold text-[#202124]">
                Live-Shopping-Branchen &amp; Stärken
              </label>
              <input
                id="konto-tsm-niches"
                type="text"
                maxLength={160}
                value={tiktokShopNiches}
                onChange={(e) => setTiktokShopNiches(e.target.value)}
                placeholder="z. B. Beauty, Gadgets, Mode, Supplements"
                className="min-h-[42px] w-full rounded-xl border border-[#DCE2EA] bg-white px-3.5 text-sm text-[#202124] outline-none focus:border-[#06458F]"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="konto-tsm-showreel" className="mb-1 block text-xs font-semibold text-[#202124]">
                Showreel / Live-Demo-Link (optional, 30–60 Sek. Produkt-Pitch)
              </label>
              <input
                id="konto-tsm-showreel"
                type="url"
                maxLength={500}
                value={tiktokShopShowreelUrl}
                onChange={(e) => setTiktokShopShowreelUrl(e.target.value)}
                placeholder="https://www.tiktok.com/@deinprofil/video/... oder Google Drive / YouTube"
                className="min-h-[42px] w-full rounded-xl border border-[#DCE2EA] bg-white px-3.5 text-sm text-[#202124] outline-none focus:border-[#06458F]"
              />
            </div>
            <label className="sm:col-span-2 flex cursor-pointer items-center gap-2.5 text-xs font-medium text-[#202124]">
              <input
                type="checkbox"
                checked={tiktokShopCommissionOpen}
                onChange={(e) => setTiktokShopCommissionOpen(e.target.checked)}
                className="h-4 w-4 accent-[#D10523]"
              />
              <span>Auch offen für Hybrid-Vergütung (Stundensatz + Umsatzbeteiligung / GMV-Bonus)</span>
            </label>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={saving}
          onClick={() => void saveSettings()}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#06458F] px-5 text-xs font-bold text-white hover:bg-[#053673] disabled:opacity-60"
        >
          <Check size={14} aria-hidden="true" />
          <span>{saving ? 'Wird gespeichert …' : 'Steckbrief & Buchungs-Optionen speichern'}</span>
        </button>
        {statusMsg && <span role="status" className="text-xs font-semibold text-emerald-700">{statusMsg}</span>}
      </div>

      {/* PDF-Portfolio Auto-Fill fuer bestehende Creator */}
      <div className="mt-6 rounded-2xl border border-[#06458F]/20 bg-[#F5F7FA] p-4 sm:p-5">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-[#06458F] border border-[#DCE2EA]">
            <Sparkles size={15} aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-bold text-[#202124]">
              Steckbrief per PDF-Portfolio oder Social-Links vorbefüllen
            </p>
            <p className="mt-0.5 text-xs leading-5 text-[#5C6470]">
              Lade dein bestehendes Media-Kit (.pdf, max. 6 MB) hoch. Unsere KI liest Themen, Formate, Links, Motto und Gruppen aus und füllt fehlende Felder unten vor. Das PDF wird nicht gespeichert.
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-xl border border-dashed border-[#06458F]/40 bg-white px-3.5 text-xs font-semibold text-[#06458F] hover:bg-[#EBF2FA]">
            <Upload size={14} aria-hidden="true" />
            <span>{pdfFile ? 'Anderes PDF wählen' : 'PDF-Media-Kit auswählen'}</span>
            <input
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              onChange={(e) => {
                setPdfFile(e.target.files?.[0] || null);
                setAutofillMsg('');
              }}
            />
          </label>
          {pdfFile && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#06458F] border border-[#DCE2EA]">
              <FileText size={13} aria-hidden="true" />
              <span className="max-w-[200px] truncate">{pdfFile.name}</span>
              <button
                type="button"
                onClick={() => setPdfFile(null)}
                className="ml-1 text-[#D10523]"
                aria-label="PDF entfernen"
              >
                ×
              </button>
            </span>
          )}
        </div>

        <label className="mt-3 flex cursor-pointer items-start gap-2 text-xs leading-5 text-[#5C6470]">
          <input
            type="checkbox"
            checked={pdfConsent}
            onChange={(e) => setPdfConsent(e.target.checked)}
            className="mt-1 h-4 w-4 accent-[#06458F]"
          />
          <span>
            Einverstanden: Mein PDF bzw. meine verlinkten öffentlichen Kanäle dürfen einmalig per KI ausgewertet werden, um mein Profil vorzubefüllen.
          </span>
        </label>

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={autofilling}
            onClick={handleRunPdfAutofill}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#06458F] px-4 text-xs font-bold text-white hover:bg-[#053673] disabled:opacity-60"
          >
            <Sparkles size={13} aria-hidden="true" />
            <span>{autofilling ? 'Wird ausgelesen …' : 'Fehlende Felder ausfüllen'}</span>
          </button>
        </div>

        {autofillMsg && (
          <p role="status" className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900">
            {autofillMsg}
          </p>
        )}
      </div>

      {errorMsg && (
        <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">
          {errorMsg}
        </p>
      )}

      {showPreview && (
        <div className="mt-6">
          <CreatorSteckbrief profile={previewProfile} mode="preview" />
        </div>
      )}
    </section>
  );
}
