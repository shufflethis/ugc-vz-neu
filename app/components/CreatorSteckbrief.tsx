'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Hand,
  Play,
  Radio,
  ShieldCheck,
  Video,
  X,
} from 'lucide-react';
import {
  cleanCreatorCity,
  cleanIndustriesField,
  cleanSocialHandle,
  cleanSpecialTraitsField,
  dedupeSteckbriefGroups,
  fixCreatorTypos,
  formatTikTokShopSetupLabel,
  humanizeCreatorText,
  normalizeCreatorDisplayName,
  normalizeCreatorPrice,
  safePortfolioUrl,
  type PublicCreatorProfile,
} from '@/app/lib/creator-public';
import NetworkLogo from './NetworkLogo';

function formatPlatformLabel(raw: string): string {
  const key = raw.toLowerCase().trim();
  const labels: Record<string, string> = {
    tiktok: 'TikTok',
    instagram: 'Instagram',
    youtube: 'YouTube',
    linkedin: 'LinkedIn',
    facebook: 'Facebook',
    pinterest: 'Pinterest',
    twitch: 'Twitch',
    snapchat: 'Snapchat',
  };
  return labels[key] || (raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : 'Social-Profil');
}

function describePortfolioSource(url: string): {
  host: string;
  badge: string;
  network: string;
  previewImageUrl?: string;
  isVideo?: boolean;
} {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '');
    const pathLower = parsed.pathname.toLowerCase();

    // Direktes Bild als echte Vorschau
    if (/\.(?:jpe?g|png|webp|gif|avif)$/i.test(pathLower)) {
      return { host, badge: 'Bild-Arbeitsprobe', network: 'files_only', previewImageUrl: url, isVideo: false };
    }

    // YouTube Thumbnail automatisch aus Video-ID ableiten
    if (host.includes('youtube.com') || host === 'youtu.be') {
      let videoId = '';
      if (host === 'youtu.be') {
        videoId = parsed.pathname.split('/').filter(Boolean)[0] || '';
      } else if (parsed.searchParams.get('v')) {
        videoId = parsed.searchParams.get('v') || '';
      } else {
        const shortsMatch = parsed.pathname.match(/\/(?:shorts|embed)\/([A-Za-z0-9_-]{11})/);
        if (shortsMatch) videoId = shortsMatch[1];
      }
      if (/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
        return {
          host,
          badge: parsed.pathname.includes('/shorts/') ? 'YouTube Short' : 'YouTube Video',
          network: 'youtube',
          previewImageUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          isVideo: true,
        };
      }
      return { host, badge: 'YouTube', network: 'youtube', isVideo: true };
    }

    if (host.includes('tiktok')) return { host, badge: 'TikTok Video', network: 'tiktok', isVideo: true };
    if (host.includes('instagram')) return { host, badge: 'Instagram Reel', network: 'instagram', isVideo: true };
    if (host.includes('linkedin')) return { host, badge: 'LinkedIn', network: 'linkedin', isVideo: false };
    if (host.includes('canva')) return { host, badge: 'Canva Portfolio', network: 'files_only', isVideo: false };
    if (host.includes('drive.google')) return { host, badge: 'Google Drive', network: 'files_only', isVideo: true };
    if (host.includes('notion')) return { host, badge: 'Notion Media-Kit', network: 'files_only', isVideo: false };
    if (host.includes('vimeo')) return { host, badge: 'Vimeo Video', network: 'files_only', isVideo: true };
    return { host, badge: 'Arbeitsprobe', network: 'files_only', isVideo: false };
  } catch {
    return { host: 'Externer Link', badge: 'Arbeitsprobe', network: 'files_only', isVideo: false };
  }
}

function PortfolioPreviewCard({ url, index }: { url: string; index: number }) {
  const [thumbFailed, setThumbFailed] = useState(false);
  const meta = describePortfolioSource(url);
  const showThumb = Boolean(meta.previewImageUrl && !thumbFailed);

  return (
    <li>
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Arbeitsprobe ${index + 1} ansehen (${meta.badge}, ${meta.host})`}
        className="group flex h-full flex-col overflow-hidden rounded-lg border border-[#DCE2EA] bg-[#F5F7FA] transition-colors hover:border-[#06458F] hover:bg-white"
      >
        {showThumb ? (
          <div className="relative aspect-video w-full overflow-hidden bg-[#062A59]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={meta.previewImageUrl}
              alt={`Vorschau Arbeitsprobe ${index + 1} (${meta.badge})`}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
              onError={() => setThumbFailed(true)}
            />
            {meta.isVideo && (
              <span
                aria-hidden="true"
                className="absolute inset-0 flex items-center justify-center bg-[#062A59]/25 transition-colors group-hover:bg-[#062A59]/15"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/95 text-[#06458F] shadow-md">
                  <Play size={16} className="ml-0.5 fill-current" />
                </span>
              </span>
            )}
          </div>
        ) : null}
        <div className="flex flex-1 items-center justify-between gap-2.5 px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[#DCE2EA] bg-white">
              <NetworkLogo platform={meta.network} size={16} />
            </span>
            <div className="min-w-0">
              <span className="block text-[11px] font-bold text-[#06458F]">
                {meta.badge} #{index + 1}
              </span>
              <span className="block truncate text-xs text-[#5C6470] group-hover:text-[#202124]">
                {meta.host}
              </span>
            </div>
          </div>
          <ExternalLink
            size={13}
            className="shrink-0 text-[#5C6470] group-hover:text-[#06458F]"
            aria-hidden="true"
          />
        </div>
      </a>
    </li>
  );
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function formatVzPageTitle(name: string): string {
  const clean = name.trim();
  if (!clean) return 'Creator-Seite';
  return /[sßxz]$/i.test(clean) ? `${clean}’ Seite` : `${clean}s Seite`;
}

function VzSectionBar({
  id,
  title,
  meta,
  accent = 'blue',
}: {
  id?: string;
  title: string;
  meta?: string;
  accent?: 'blue' | 'red';
}) {
  return (
    <div
      className={`flex items-center justify-between gap-2 border-t-2 px-3 py-1.5 ${
        accent === 'red'
          ? 'border-t-[#D10523] bg-[#FDECEF] text-[#C90522]'
          : 'border-t-[#06458F] bg-[#EBF2FA] text-[#06458F]'
      }`}
    >
      <h3 id={id} className="text-xs font-bold tracking-wide">
        {title}
      </h3>
      {meta && <span className="font-mono text-[11px] font-medium opacity-80">{meta}</span>}
    </div>
  );
}

interface VzInfoRow {
  label: string;
  value: string;
  accent?: 'blue' | 'red' | 'pill';
  href?: string;
}

function VzSubGroup({ title, rows }: { title: string; rows: VzInfoRow[] }) {
  if (rows.length === 0) return null;
  return (
    <div className="pt-3.5 first:pt-2">
      <h4 className="mb-1.5 text-xs font-bold text-[#C90522]">{title}</h4>
      <dl className="space-y-1.5 text-[13px] leading-5">
        {rows.map((row) => (
          <div key={row.label} className="grid grid-cols-1 gap-0.5 sm:grid-cols-12 sm:gap-3">
            <dt className="text-xs text-[#5C6470] sm:col-span-4">{row.label}:</dt>
            <dd className="min-w-0 whitespace-pre-line break-words sm:col-span-8">
              {row.href ? (
                <a
                  href={row.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[#06458F] hover:underline"
                >
                  <span>{row.value}</span>
                  <ExternalLink size={12} aria-hidden="true" />
                </a>
              ) : row.accent === 'pill' ? (
                <span className="inline-block rounded bg-[#EBF2FA] px-2 py-0.5 font-semibold text-[#06458F]">
                  {row.value}
                </span>
              ) : row.accent === 'blue' ? (
                <span className="font-medium text-[#06458F]">{row.value}</span>
              ) : row.accent === 'red' ? (
                <span className="font-semibold text-[#C90522]">{row.value}</span>
              ) : (
                <span className="text-[#202124]">{row.value}</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export interface CreatorSteckbriefProps {
  profile: PublicCreatorProfile;
  mode?: 'modal' | 'page' | 'preview';
  selected?: boolean;
  alreadyInvited?: boolean;
  onNudge?: () => void;
  onClose?: () => void;
  closeButtonRef?: React.RefObject<HTMLButtonElement>;
}

export default function CreatorSteckbrief({
  profile,
  mode = 'modal',
  selected = false,
  alreadyInvited = false,
  onNudge,
  onClose,
  closeButtonRef,
}: CreatorSteckbriefProps) {
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const portfolio = (profile.portfolio || [])
    .map(safePortfolioUrl)
    .filter((url): url is string => Boolean(url));
  const socials = (profile.socials || []).filter((social) => safePortfolioUrl(social.url));
  const displayName = normalizeCreatorDisplayName({
    displayName: profile.display_name,
    stageName: profile.stage_name,
    socials,
  });
  const displayCity = cleanCreatorCity(profile.city);
  const verifiedSocialCount = socials.filter((s) => s.verified).length;
  const priceDisplay = normalizeCreatorPrice(profile.rate_text);
  const groups = dedupeSteckbriefGroups(profile.steckbrief_groups);
  const categories = (profile.categories || []).filter(Boolean);
  const avatarSrc = profile.avatar_url || `/api/avatar/${encodeURIComponent(profile.public_id)}`;

  const cleanedIndustries = cleanIndustriesField(profile.industries);
  const cleanedSpecialTraits = cleanSpecialTraitsField(profile.special_traits);
  const cleanedTopics = profile.topics ? fixCreatorTypos(humanizeCreatorText(profile.topics)) : '';
  const cleanedPreferredContent = profile.preferred_content
    ? fixCreatorTypos(humanizeCreatorText(profile.preferred_content))
    : '';
  const cleanedEquipment = profile.equipment ? fixCreatorTypos(humanizeCreatorText(profile.equipment)) : '';
  const cleanedPetContext = profile.pet_context ? fixCreatorTypos(humanizeCreatorText(profile.pet_context)) : '';
  const cleanedChildrenContext = profile.children_context
    ? fixCreatorTypos(humanizeCreatorText(profile.children_context))
    : '';

  const castingContextParts = [
    cleanedSpecialTraits,
    cleanedPetContext ? `Tiere: ${cleanedPetContext}` : '',
    cleanedChildrenContext ? `Familie: ${cleanedChildrenContext}` : '',
  ].filter(Boolean);

  const styleExtras = [
    profile.content_style?.tone ? `Stil: ${profile.content_style.tone}` : '',
    profile.content_style?.setting ? `Setting: ${profile.content_style.setting}` : '',
  ].filter(Boolean);

  // Klassische VZ-Untergruppen (ohne interne IDs oder Selbstangabe-Status)
  const profilRows: VzInfoRow[] = [
    { label: 'Name', value: displayName },
    ...(profile.experience_since
      ? [{ label: 'Aktiv seit', value: fixCreatorTypos(humanizeCreatorText(profile.experience_since)) }]
      : []),
    ...(verifiedSocialCount > 0 || profile.is_b2b_creator || profile.is_tiktok_shop_moderator
      ? [
          {
            label: 'Auszeichnung',
            value: [
              verifiedSocialCount > 0 ? `${verifiedSocialCount} Kanal verifiziert` : '',
              profile.is_tiktok_shop_moderator ? 'TikTok Shop Live-Moderator' : '',
              profile.is_b2b_creator ? 'B2B LinkedIn Creator' : '',
            ]
              .filter(Boolean)
              .join(' · '),
            accent: 'blue' as const,
          },
        ]
      : []),
  ];

  const allgemeinesRows: VzInfoRow[] = [
    {
      label: 'Wohnort / Region',
      value: displayCity,
      accent: 'blue',
    },
    ...(categories.length > 0
      ? [{ label: 'Kategorien', value: categories.join(', '), accent: 'blue' as const }]
      : []),
    ...(cleanedTopics
      ? [{ label: 'Themen & Nischen', value: cleanedTopics }]
      : []),
    {
      label: 'Preisvorstellung',
      value: priceDisplay,
      accent: 'pill',
    },
  ];

  const contentRows: VzInfoRow[] = [
    ...(cleanedPreferredContent || styleExtras.length > 0
      ? [
          {
            label: 'Content-Formate',
            value: [cleanedPreferredContent, ...styleExtras].filter(Boolean).join('\n'),
          },
        ]
      : []),
    ...(profile.reach_text
      ? [{ label: 'Reichweite', value: fixCreatorTypos(humanizeCreatorText(profile.reach_text)) }]
      : []),
    ...(cleanedEquipment
      ? [{ label: 'Equipment & Setup', value: cleanedEquipment }]
      : []),
    ...(cleanedIndustries
      ? [{ label: 'Branchen', value: cleanedIndustries }]
      : []),
    ...(castingContextParts.length > 0
      ? [{ label: 'Alltag & Besonderes', value: castingContextParts.join('\n') }]
      : []),
  ];

  const b2bRows: VzInfoRow[] = [
    ...(profile.b2b_role
      ? [{ label: 'Position / Expertise', value: humanizeCreatorText(profile.b2b_role), accent: 'blue' as const }]
      : []),
    ...(profile.b2b_icp_audience
      ? [{ label: 'Zielgruppe (ICP)', value: humanizeCreatorText(profile.b2b_icp_audience) }]
      : []),
    ...(profile.linkedin_post_rate_eur
      ? [
          {
            label: 'LinkedIn-Post (B2B)',
            value: `Ab ${profile.linkedin_post_rate_eur.toLocaleString('de-DE')} € Festpreis / Post`,
            accent: 'pill' as const,
          },
        ]
      : []),
    ...(profile.linkedin_followers
      ? [{ label: 'LinkedIn-Reichweite', value: `${profile.linkedin_followers.toLocaleString('de-DE')} Follower` }]
      : []),
  ];

  const safeShowreelUrl = profile.tiktok_shop_showreel_url
    ? safePortfolioUrl(profile.tiktok_shop_showreel_url)
    : null;
  const setupLabel = formatTikTokShopSetupLabel(profile.tiktok_shop_setup);
  const tiktokShopRows: VzInfoRow[] = profile.is_tiktok_shop_moderator
    ? [
        {
          label: 'Stundensatz / Modell',
          value: profile.tiktok_shop_hourly_rate_eur
            ? `Ab ${profile.tiktok_shop_hourly_rate_eur.toLocaleString('de-DE')} € / Std.${profile.tiktok_shop_commission_open ? ' (auch Hybrid / GMV-Bonus)' : ''}`
            : profile.tiktok_shop_commission_open
              ? 'Auf Anfrage (auch Hybrid / GMV-Bonus)'
              : 'Auf Anfrage',
          accent: 'pill' as const,
        },
        ...(setupLabel
          ? [{ label: 'Einsatzort & Setup', value: setupLabel, accent: 'blue' as const }]
          : []),
        ...(profile.tiktok_shop_niches
          ? [{ label: 'Live-Branchen', value: humanizeCreatorText(profile.tiktok_shop_niches) }]
          : []),
        ...(profile.tiktok_shop_languages
          ? [{ label: 'Sprachen', value: humanizeCreatorText(profile.tiktok_shop_languages) }]
          : []),
        ...(safeShowreelUrl
          ? [{ label: 'Live-Showreel', value: 'Live-Demo ansehen', href: safeShowreelUrl }]
          : []),
      ]
    : [];

  const handleCopyPublicLink = async () => {
    if (typeof window === 'undefined') return;
    const url = `${window.location.origin}/c/${encodeURIComponent(profile.public_id)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // Clipboard API unavailable
    }
  };

  const scrollToPortfolio = () => {
    const el = document.getElementById(`steckbrief-portfolio-${profile.public_id}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const regionTag = displayCity !== 'DACH / Remote'
    ? displayCity
    : profile.is_tiktok_shop_moderator
      ? 'TikTok Shop Live · DACH'
      : profile.is_b2b_creator
        ? 'B2B LinkedIn · DACH'
        : 'DACH / Remote';

  const hasVerifiedHighlights = verifiedSocialCount > 0 || (profile.completed_jobs_count ?? 0) > 0;

  return (
    <div className="overflow-hidden rounded-[12px] border border-[#06458F]/30 bg-white text-[#202124] shadow-[0_14px_44px_rgba(6,42,89,0.22)]">
      {/* 1. Klassische VZ-Doppel-Kopfleiste in ugcVZ Rot-Blau CI */}
      <div>
        {/* Obere Leiste: sattes ugcVZ Rot (wie die historische VZ-Titelzeile) */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#D10523] px-4 py-2 text-white sm:px-5">
          <div className="flex items-center gap-2.5">
            <span className="font-display text-xs font-extrabold uppercase tracking-[0.16em] text-white">
              UGC VERZEICHNIS
            </span>
            {mode === 'preview' && (
              <span className="rounded bg-white/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                Live-Vorschau
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 text-xs font-semibold">
            {mode !== 'preview' && (
              <button
                type="button"
                onClick={handleCopyPublicLink}
                className="inline-flex items-center gap-1 text-white/95 underline-offset-2 hover:underline"
              >
                {copiedLink ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                <span>{copiedLink ? 'Link kopiert' : 'Steckbrief teilen'}</span>
              </button>
            )}
            {onClose && (
              <button
                ref={closeButtonRef}
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1 rounded bg-white/15 px-2.5 py-1 text-xs font-bold text-white transition-colors hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <X size={13} aria-hidden="true" />
                <span>Schließen</span>
              </button>
            )}
          </div>
        </div>

        {/* Zweite Leiste: sattes ugcVZ Blau mit "{Name}s Seite" links & Region/B2B rechts */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#053673] bg-[#06458F] px-4 py-2 text-white sm:px-5">
          <h2 className="font-display text-base font-bold tracking-tight text-white sm:text-lg">
            {formatVzPageTitle(displayName)}
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-white/90">
            {profile.is_tiktok_shop_moderator && (
              <span className="inline-flex items-center gap-1 rounded bg-[#D10523] px-2 py-0.5 text-[11px] font-bold text-white">
                <Radio size={12} aria-hidden="true" />
                TikTok Shop Live-Host
              </span>
            )}
            {profile.is_b2b_creator && (
              <span className="inline-flex items-center gap-1 rounded bg-white/15 px-2 py-0.5 text-[11px] font-bold text-white">
                <NetworkLogo platform="linkedin" size={12} monochrome />
                B2B LinkedIn
              </span>
            )}
            {verifiedSocialCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded bg-emerald-500/25 px-2 py-0.5 text-[11px] font-semibold text-white">
                <ShieldCheck size={12} aria-hidden="true" />
                Verifiziert
              </span>
            )}
            <span>{regionTag}</span>
          </div>
        </div>
      </div>

      {/* 2. Klassisches 2-Spalten-VZ-Steckbrief-Raster */}
      <div className="grid gap-5 p-4 sm:p-5 lg:grid-cols-12 lg:gap-6">
        {/* LINKE SPALTE: Rechteckiges Profilfoto, klassische VZ-Aktionslinks, Kanäle, Steckbrief-Check */}
        <aside className="space-y-4 lg:col-span-4">
          {/* Klassisch gerahmtes Portrait */}
          <div className="border border-[#DCE2EA] bg-[#F5F7FA] p-1.5">
            <div className="relative aspect-[4/5] w-full overflow-hidden bg-[#062A59]">
              {!avatarFailed ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarSrc}
                  alt={`Profilfoto von ${displayName}`}
                  className="h-full w-full object-cover object-top"
                  onError={() => setAvatarFailed(true)}
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#062A59] to-[#06458F] text-white">
                  <span className="font-display text-4xl font-extrabold tracking-tight">
                    {getInitials(displayName)}
                  </span>
                  <span className="mt-1 text-xs text-white/75">UGC VZ Creator</span>
                </div>
              )}
            </div>
          </div>

          {/* Klassische VZ-Aktionsliste direkt unter dem Foto (Anstupsen = Projekt-Einladung) */}
          <div className="border-y border-[#DCE2EA] divide-y divide-[#DCE2EA] text-xs">
            {mode !== 'preview' && onNudge && (
              <div className="py-2">
                {alreadyInvited ? (
                  <button
                    type="button"
                    disabled
                    className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded bg-emerald-50 px-3 text-xs font-bold text-emerald-800 border border-emerald-200"
                  >
                    <CheckCircle2 size={14} aria-hidden="true" />
                    <span>Bereits in Kampagne</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={onNudge}
                    className={`flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06458F] ${
                      selected
                        ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                        : 'bg-[#06458F] text-white hover:bg-[#053673]'
                    }`}
                  >
                    {selected ? (
                      <>
                        <Check size={14} aria-hidden="true" />
                        <span>Angestupst</span>
                      </>
                    ) : (
                      <>
                        <Hand size={14} aria-hidden="true" />
                        <span>Anstupsen</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            )}

            {portfolio.length > 0 && (
              <button
                type="button"
                onClick={scrollToPortfolio}
                className="flex w-full items-center justify-between py-2 text-left font-semibold text-[#C90522] hover:underline"
              >
                <span>Arbeitsproben ansehen</span>
                <span className="font-mono text-[11px] text-[#5C6470]">({portfolio.length})</span>
              </button>
            )}

            {mode !== 'preview' && (
              <button
                type="button"
                onClick={handleCopyPublicLink}
                className="flex w-full items-center justify-between py-2 text-left font-semibold text-[#06458F] hover:underline"
              >
                <span>{copiedLink ? 'Steckbrief-Link kopiert!' : 'Steckbrief-Link teilen'}</span>
                <Copy size={12} aria-hidden="true" />
              </button>
            )}

            {mode !== 'preview' && (
              <div className="py-2 text-[11px] text-[#5C6470]">
                Preisvorstellung: <strong className="text-[#202124]">{priceDisplay}</strong>
              </div>
            )}
          </div>

          {/* Linke VZ-Box 1: Verknüpfte Kanäle mit echten Vektor-Logos */}
          <div>
            <VzSectionBar title={`Kanäle (${socials.length})`} />
            <div className="border-x border-b border-[#DCE2EA] bg-white p-2.5">
              {socials.length > 0 ? (
                <ul className="space-y-1.5">
                  {socials.map((social, index) => {
                    const href = safePortfolioUrl(social.url);
                    if (!href) return null;
                    const cleanHandle = cleanSocialHandle(social.platform, social.handle, social.url);
                    return (
                      <li key={`${href}-${index}`}>
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-between gap-2 rounded border border-[#DCE2EA] bg-[#F5F7FA] px-2.5 py-1.5 text-xs font-semibold text-[#202124] transition-colors hover:border-[#06458F] hover:bg-white hover:text-[#06458F]"
                        >
                          <span className="flex min-w-0 items-center gap-2 truncate">
                            <NetworkLogo platform={social.platform} size={14} />
                            <span className="truncate">
                              {formatPlatformLabel(social.platform)}
                              {cleanHandle ? ` · ${cleanHandle}` : ''}
                            </span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1">
                            {social.verified && (
                              <ShieldCheck size={12} className="text-emerald-600" aria-label="Verifiziert" />
                            )}
                            <ExternalLink size={11} className="text-[#5C6470]" aria-hidden="true" />
                          </span>
                        </a>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-xs text-[#5C6470]">Noch keine öffentlichen Kanäle verlinkt.</p>
              )}
            </div>
          </div>

          {/* Linke VZ-Box 2: Nur anzeigen, wenn echte Verifizierungen oder freigegebene Clips vorliegen */}
          {hasVerifiedHighlights && (
            <div>
              <VzSectionBar title="Nachweise" accent="red" />
              <ul className="space-y-1.5 border-x border-b border-[#DCE2EA] bg-white p-2.5 text-xs text-[#5C6470]">
                {verifiedSocialCount > 0 && (
                  <li className="flex items-center justify-between gap-2">
                    <span>Verifizierte Kanäle</span>
                    <strong className="text-emerald-700">{verifiedSocialCount} bestätigt</strong>
                  </li>
                )}
                {(profile.completed_jobs_count ?? 0) > 0 && (
                  <li className="flex items-center justify-between gap-2">
                    <span>Freigegebene Clips</span>
                    <strong className="text-[#06458F]">{profile.completed_jobs_count} über UGC VZ</strong>
                  </li>
                )}
              </ul>
            </div>
          )}
        </aside>

        {/* RECHTE HAUPTSPALTE: Klassische VZ-Balken-Sektionen */}
        <div className="min-w-0 space-y-5 lg:col-span-8">
          {/* Sektion 1: Information (mit Motto-Zeile + roten VZ-Unterkategorien) */}
          <section aria-labelledby={`steckbrief-data-${profile.public_id}`}>
            <VzSectionBar id={`steckbrief-data-${profile.public_id}`} title="Information" />
            <div className="border-x border-b border-[#DCE2EA] bg-white px-4 pb-4 pt-2 divide-y divide-[#DCE2EA]/70">
              {profile.steckbrief_motto && (
                <p className="py-2.5 text-center text-sm font-medium italic text-[#202124]">
                  „{fixCreatorTypos(profile.steckbrief_motto)}“
                </p>
              )}
              <VzSubGroup title="Profil" rows={profilRows} />
              <VzSubGroup title="Allgemeines" rows={allgemeinesRows} />
              <VzSubGroup title="Content & Setup" rows={contentRows} />
              {tiktokShopRows.length > 0 && (
                <VzSubGroup title="TikTok Shop Live-Moderation" rows={tiktokShopRows} />
              )}
              {b2bRows.length > 0 && <VzSubGroup title="B2B & LinkedIn" rows={b2bRows} />}
            </div>
          </section>

          {/* Sektion 2: Über mich */}
          {profile.approved_summary && (
            <section aria-labelledby={`steckbrief-bio-${profile.public_id}`}>
              <VzSectionBar id={`steckbrief-bio-${profile.public_id}`} title="Über mich" />
              <p className="border-x border-b border-[#DCE2EA] bg-white px-4 py-3 text-[13px] leading-6 text-[#202124]">
                {fixCreatorTypos(profile.approved_summary)}
              </p>
            </section>
          )}

          {/* Sektion 3: Arbeitsproben & Portfolio (nur anzeigen, wenn Proben vorhanden oder Live-Vorschau im Konto) */}
          {(portfolio.length > 0 || mode === 'preview') && (
            <section aria-labelledby={`steckbrief-portfolio-${profile.public_id}`}>
              <VzSectionBar
                id={`steckbrief-portfolio-${profile.public_id}`}
                title={`Arbeitsproben & Portfolio (${portfolio.length})`}
                accent="red"
              />
              <div className="border-x border-b border-[#DCE2EA] bg-white p-3.5">
                {portfolio.length > 0 ? (
                  <ul className="grid gap-2.5 sm:grid-cols-2">
                    {portfolio.map((url, index) => (
                      <PortfolioPreviewCard key={`${url}-${index}`} url={url} index={index} />
                    ))}
                  </ul>
                ) : (
                  <p className="flex items-center gap-2 text-xs text-[#5C6470]">
                    <Video size={14} aria-hidden="true" />
                    <span>Noch keine öffentlichen Arbeitsproben hinterlegt.</span>
                  </p>
                )}
              </div>
            </section>
          )}

          {/* Sektion 4: Gruppen als klassische VZ-Bullet-Liste mit rotem Punkt */}
          {groups.length > 0 && (
            <section aria-labelledby={`steckbrief-groups-${profile.public_id}`}>
              <VzSectionBar id={`steckbrief-groups-${profile.public_id}`} title={`Gruppen (${groups.length})`} />
              <div className="border-x border-b border-[#DCE2EA] bg-white px-4 py-3">
                <ul className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
                  {groups.map((group) => (
                    <li key={group} className="flex items-start gap-2 text-xs leading-5">
                      <span className="mt-0.5 font-bold text-[#D10523]" aria-hidden="true">
                        •
                      </span>
                      {mode === 'page' ? (
                        <Link
                          href={`/brands/ugc-creator-finden?query=${encodeURIComponent(group)}`}
                          className="font-medium text-[#06458F] hover:underline"
                        >
                          {group}
                        </Link>
                      ) : (
                        <span className="font-medium text-[#06458F]">{group}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          )}

          {/* Sektion 5: Projekt-Anfrage & Datenschutz */}
          <section aria-label="Projekt-Hinweis">
            <VzSectionBar title="Projekt-Anfrage & Datenschutz" />
            <p className="border-x border-b border-[#DCE2EA] bg-[#F5F7FA] px-4 py-2.5 text-[11px] leading-5 text-[#5C6470]">
              {profile.humanVerification?.level === 1
                ? 'Portfolio- und Social-Links sind hinterlegt.'
                : 'Die Angaben stammen vom Creator selbst.'}{' '}
              Private Kontaktdaten werden auf UGC VZ nie öffentlich angezeigt. Mit einem Klick auf{' '}
              <strong className="text-[#202124]">Anstupsen</strong> merkst du das Profil unverbindlich für deine Kampagne vor.
            </p>
          </section>
        </div>
      </div>

      {/* 3. Klassischer schmaler VZ-Abschlussbalken (interne ID unauffaellig unten) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-t-[#D10523] bg-[#F5F7FA] px-4 py-2 text-[11px] text-[#5C6470] sm:px-5">
        <span>UGC VZ Creator-Steckbrief</span>
        <span className="font-mono text-[10px] text-[#8B93A1]">Ref: {profile.public_id}</span>
      </div>
    </div>
  );
}
