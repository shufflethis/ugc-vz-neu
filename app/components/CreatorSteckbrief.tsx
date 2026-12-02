'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Hand,
  MapPin,
  ShieldCheck,
  Sparkles,
  Users,
  Video,
} from 'lucide-react';
import {
  humanizeCreatorText,
  humanizePriceText,
  safePortfolioUrl,
  type PublicCreatorProfile,
} from '@/app/lib/creator-public';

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

function describePortfolioSource(url: string): { host: string; badge: string } {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '');
    if (host.includes('tiktok')) return { host, badge: 'TikTok Video' };
    if (host.includes('instagram')) return { host, badge: 'Instagram Reel' };
    if (host.includes('youtube') || host.includes('youtu.be')) return { host, badge: 'YouTube' };
    if (host.includes('linkedin')) return { host, badge: 'LinkedIn' };
    if (host.includes('canva')) return { host, badge: 'Canva Portfolio' };
    if (host.includes('drive.google')) return { host, badge: 'Google Drive' };
    if (host.includes('notion')) return { host, badge: 'Notion Media-Kit' };
    if (host.includes('vimeo')) return { host, badge: 'Vimeo' };
    return { host, badge: 'Arbeitsprobe' };
  } catch {
    return { host: 'Externer Link', badge: 'Arbeitsprobe' };
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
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
  const verifiedSocialCount = socials.filter((s) => s.verified).length;
  const priceDisplay = humanizePriceText(profile.rate_text) || 'Auf Anfrage';
  const groups = (profile.steckbrief_groups || []).filter(Boolean);
  const categories = (profile.categories || []).filter(Boolean);
  const avatarSrc = profile.avatar_url || `/api/avatar/${encodeURIComponent(profile.public_id)}`;

  const castingContextParts = [
    profile.special_traits ? humanizeCreatorText(profile.special_traits) : '',
    profile.pet_context ? `Tiere: ${humanizeCreatorText(profile.pet_context)}` : '',
    profile.children_context ? `Familie: ${humanizeCreatorText(profile.children_context)}` : '',
  ].filter(Boolean);

  const styleExtras = [
    profile.content_style?.tone ? `Stil: ${profile.content_style.tone}` : '',
    profile.content_style?.setting ? `Setting: ${profile.content_style.setting}` : '',
  ].filter(Boolean);

  const steckbriefRows: Array<{ label: string; value: string; highlight?: boolean }> = [
    {
      label: 'Wohnort / Region',
      value: profile.city ? humanizeCreatorText(profile.city) : 'Remote im DACH-Raum',
    },
    ...(profile.topics
      ? [{ label: 'Themen & Nischen', value: humanizeCreatorText(profile.topics) }]
      : []),
    ...(profile.preferred_content || styleExtras.length > 0
      ? [
          {
            label: 'Content-Formate',
            value: [
              profile.preferred_content ? humanizeCreatorText(profile.preferred_content) : '',
              ...styleExtras,
            ]
              .filter(Boolean)
              .join('\n'),
          },
        ]
      : []),
    {
      label: 'Richtpreis',
      value: priceDisplay,
      highlight: true,
    },
    ...(profile.is_b2b_creator && profile.linkedin_post_rate_eur
      ? [
          {
            label: 'LinkedIn-Post (B2B)',
            value: `Ab ${profile.linkedin_post_rate_eur.toLocaleString('de-DE')} € Festpreis / Post`,
            highlight: true,
          },
        ]
      : []),
    ...(profile.b2b_role
      ? [{ label: 'B2B-Rolle / Expertise', value: humanizeCreatorText(profile.b2b_role) }]
      : []),
    ...(profile.b2b_icp_audience
      ? [{ label: 'Zielgruppe (ICP)', value: humanizeCreatorText(profile.b2b_icp_audience) }]
      : []),
    ...(profile.linkedin_followers
      ? [{ label: 'LinkedIn-Reichweite', value: `${profile.linkedin_followers.toLocaleString('de-DE')} Follower` }]
      : []),
    ...(profile.reach_text
      ? [{ label: 'Reichweite', value: humanizeCreatorText(profile.reach_text) }]
      : []),
    ...(profile.equipment
      ? [{ label: 'Equipment & Setup', value: humanizeCreatorText(profile.equipment) }]
      : []),
    ...(profile.industries
      ? [{ label: 'Branchen', value: humanizeCreatorText(profile.industries) }]
      : []),
    ...(castingContextParts.length > 0
      ? [{ label: 'Alltag & Besonderes', value: castingContextParts.join('\n') }]
      : []),
    ...(profile.experience_since
      ? [{ label: 'Aktiv seit', value: humanizeCreatorText(profile.experience_since) }]
      : []),
  ];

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

  return (
    <div className="overflow-hidden rounded-[18px] border border-[#DCE2EA] bg-white text-[#202124] shadow-[0_8px_32px_rgba(6,42,89,0.08)]">
      {/* Klassischer VZ-Profil-Header mit ugcVZ Rot-Blau CI Akzent */}
      <div className="border-t-[3px] border-t-[#F2072A] border-b border-b-[#DCE2EA] bg-[#F5F7FA] px-5 py-4 sm:px-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-[6px] bg-[#06458F] px-2 py-0.5 font-mono text-[11px] font-bold tracking-wide text-white">
                ugcVZ Steckbrief
              </span>
              <span className="font-mono text-xs text-[#5C6470]">{profile.public_id}</span>
              {verifiedSocialCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                  <ShieldCheck size={12} aria-hidden="true" /> Kanal verifiziert
                </span>
              )}
              {profile.is_b2b_creator && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#06458F]/30 bg-[#EBF2FA] px-2.5 py-0.5 text-[11px] font-bold text-[#06458F]">
                  B2B LinkedIn Creator
                </span>
              )}
              {mode === 'preview' && (
                <span className="rounded-full border border-[#06458F]/25 bg-[#EBF2FA] px-2.5 py-0.5 text-[11px] font-semibold text-[#06458F]">
                  Live-Vorschau
                </span>
              )}
            </div>
            <h2 className="mt-2 font-display text-2xl font-extrabold tracking-[-0.02em] text-[#202124] sm:text-3xl">
              {profile.display_name}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5C6470]">
              {profile.city && (
                <span className="inline-flex items-center gap-1 font-medium text-[#202124]">
                  <MapPin size={13} className="text-[#06458F]" aria-hidden="true" />
                  {profile.city}
                </span>
              )}
              {categories.length > 0 && (
                <span>{categories.slice(0, 3).join(' · ')}</span>
              )}
            </div>
            {profile.steckbrief_motto && (
              <p className="mt-2 max-w-2xl text-sm italic text-[#5C6470]">
                „{profile.steckbrief_motto}“
              </p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {profile.public_steckbrief_enabled && mode !== 'preview' && (
              <button
                type="button"
                onClick={handleCopyPublicLink}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#DCE2EA] bg-white px-3 text-xs font-semibold text-[#06458F] transition-colors hover:border-[#06458F]"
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
                className="min-h-[38px] rounded-lg border border-[#DCE2EA] bg-white px-3.5 text-xs font-semibold text-[#202124] hover:border-[#06458F] focus-visible:ring-2 focus-visible:ring-[#06458F]"
              >
                Schließen
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Klassisches 2-Spalten-Steckbrief-Layout */}
      <div className="grid gap-6 p-5 sm:p-7 lg:grid-cols-12 lg:gap-8">
        {/* LINKE SPALTE: Profilbild, Anstupsen-Aktion, Kanäle & Vertrauens-Check */}
        <aside className="space-y-4 lg:col-span-4">
          {/* Profilbild-Rahmen */}
          <div className="overflow-hidden rounded-[14px] border border-[#DCE2EA] bg-[#F5F7FA] p-2 shadow-sm">
            <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[10px] bg-[#062A59]">
              {!avatarFailed ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarSrc}
                  alt={`Profilfoto von ${profile.display_name}`}
                  className="h-full w-full object-cover object-top"
                  onError={() => setAvatarFailed(true)}
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#062A59] to-[#06458F] text-white">
                  <span className="font-display text-4xl font-extrabold tracking-tight">
                    {getInitials(profile.display_name)}
                  </span>
                  <span className="mt-1 text-xs text-white/75">UGC VZ Creator</span>
                </div>
              )}
            </div>
          </div>

          {/* Aktions-Box: Anstupsen (= für Projekt vormerken / einladen) */}
          {mode !== 'preview' && onNudge && (
            <div className="rounded-[12px] border border-[#06458F]/20 bg-[#EBF2FA]/65 p-3.5">
              {alreadyInvited ? (
                <button
                  type="button"
                  disabled
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[10px] border border-emerald-200 bg-emerald-50 px-4 text-sm font-bold text-emerald-800"
                >
                  <CheckCircle2 size={16} aria-hidden="true" />
                  Bereits in Kampagne
                </button>
              ) : (
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={onNudge}
                  className={`flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-bold transition-colors focus-visible:ring-2 focus-visible:ring-[#06458F] focus-visible:ring-offset-2 ${
                    selected
                      ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                      : 'bg-[#06458F] text-white shadow-[0_4px_14px_rgba(6,69,143,0.2)] hover:bg-[#053673]'
                  }`}
                >
                  {selected ? (
                    <>
                      <Check size={16} aria-hidden="true" />
                      <span>Angestupst · In Auswahl</span>
                    </>
                  ) : (
                    <>
                      <Hand size={16} aria-hidden="true" />
                      <span>{mode === 'page' ? 'Für Projekt anstupsen' : 'Anstupsen & vormerken'}</span>
                    </>
                  )}
                </button>
              )}
              <p className="mt-2 text-center text-[11px] leading-4 text-[#5C6470]">
                {mode === 'page'
                  ? 'Starte direkt eine unverbindliche Kampagnen-Einladung über UGC VZ.'
                  : 'Merkt das Profil für dein Projekt oder deine direkte Kampagnen-Einladung vor.'}
              </p>
            </div>
          )}

          {/* Verifizierte & hinterlegte Kanäle */}
          <div className="rounded-[12px] border border-[#DCE2EA] bg-[#F5F7FA] p-4">
            <h3 className="border-l-[3px] border-[#06458F] pl-2 text-xs font-bold uppercase tracking-[0.1em] text-[#06458F]">
              Kanäle ({socials.length})
            </h3>
            {socials.length > 0 ? (
              <ul className="mt-3 space-y-2">
                {socials.map((social, index) => {
                  const href = safePortfolioUrl(social.url);
                  if (!href) return null;
                  return (
                    <li key={`${href}-${index}`}>
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 rounded-[8px] border border-[#DCE2EA] bg-white px-3 py-2 text-xs font-semibold text-[#202124] transition-colors hover:border-[#06458F] hover:text-[#06458F]"
                      >
                        <span className="flex min-w-0 items-center gap-1.5 truncate">
                          {social.verified && (
                            <ShieldCheck size={13} className="shrink-0 text-emerald-600" aria-hidden="true" />
                          )}
                          <span className="truncate">
                            {formatPlatformLabel(social.platform)}
                            {social.handle ? ` · @${social.handle.replace(/^@/, '')}` : ''}
                          </span>
                        </span>
                        <ExternalLink size={12} className="shrink-0 text-[#5C6470]" aria-hidden="true" />
                      </a>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-2.5 text-xs text-[#5C6470]">Noch keine öffentlichen Kanäle verlinkt.</p>
            )}
          </div>

          {/* Steckbrief-Check / Vertrauens-Signale */}
          <div className="rounded-[12px] border border-[#DCE2EA] bg-white p-4">
            <h3 className="border-l-[3px] border-[#F2072A] pl-2 text-xs font-bold uppercase tracking-[0.1em] text-[#202124]">
              Steckbrief-Check
            </h3>
            <ul className="mt-3 space-y-2 text-xs text-[#5C6470]">
              <li className="flex items-center justify-between gap-2">
                <span>Arbeitsproben</span>
                <strong className="text-[#202124]">{portfolio.length} hinterlegt</strong>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span>Kanal-Nachweis</span>
                <strong className={verifiedSocialCount > 0 ? 'text-emerald-700' : 'text-[#202124]'}>
                  {verifiedSocialCount > 0 ? `${verifiedSocialCount} verifiziert` : 'Selbstangabe'}
                </strong>
              </li>
              {(profile.completed_jobs_count ?? 0) > 0 && (
                <li className="flex items-center justify-between gap-2">
                  <span>Freigegebene Clips</span>
                  <strong className="text-[#06458F]">{profile.completed_jobs_count} über UGC VZ</strong>
                </li>
              )}
            </ul>
          </div>
        </aside>

        {/* RECHTE HAUPTSPALTE: Steckbrief-Tabelle, Über mich, Arbeitsproben, Meine Gruppen */}
        <div className="min-w-0 space-y-6 lg:col-span-8">
          {/* 1. Klassischer Steckbrief als saubere 2-Spalten-Tabelle */}
          <section aria-labelledby={`steckbrief-data-${profile.public_id}`}>
            <h3
              id={`steckbrief-data-${profile.public_id}`}
              className="border-l-[3px] border-[#F2072A] pl-2.5 text-xs font-bold uppercase tracking-[0.12em] text-[#06458F]"
            >
              Steckbrief
            </h3>
            <dl className="mt-3 divide-y divide-[#DCE2EA] rounded-[12px] border border-[#DCE2EA] bg-white">
              {steckbriefRows.map((row) => (
                <div
                  key={row.label}
                  className="grid gap-1 px-4 py-3 sm:grid-cols-12 sm:items-baseline sm:gap-4"
                >
                  <dt className="text-xs font-semibold text-[#5C6470] sm:col-span-4">
                    {row.label}
                  </dt>
                  <dd className="min-w-0 whitespace-pre-line break-words text-sm text-[#202124] sm:col-span-8">
                    {row.highlight ? (
                      <span className="inline-block rounded-md bg-[#EBF2FA] px-2.5 py-0.5 font-semibold text-[#06458F]">
                        {row.value}
                      </span>
                    ) : (
                      row.value
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          {/* 2. Über mich (vom Creator freigegebenes KI-Kurzprofil) */}
          {profile.approved_summary && (
            <section aria-labelledby={`steckbrief-bio-${profile.public_id}`}>
              <h3
                id={`steckbrief-bio-${profile.public_id}`}
                className="flex items-center gap-1.5 border-l-[3px] border-[#06458F] pl-2.5 text-xs font-bold uppercase tracking-[0.12em] text-[#06458F]"
              >
                <Sparkles size={13} aria-hidden="true" />
                <span>Über mich</span>
              </h3>
              <p className="mt-3 rounded-[12px] border border-[#DCE2EA] bg-[#F5F7FA] p-4 text-sm leading-6 text-[#202124]">
                {profile.approved_summary}
              </p>
            </section>
          )}

          {/* 3. Arbeitsproben („Album“) */}
          <section aria-labelledby={`steckbrief-portfolio-${profile.public_id}`}>
            <h3
              id={`steckbrief-portfolio-${profile.public_id}`}
              className="flex items-center gap-1.5 border-l-[3px] border-[#F2072A] pl-2.5 text-xs font-bold uppercase tracking-[0.12em] text-[#06458F]"
            >
              <Video size={13} aria-hidden="true" />
              <span>Arbeitsproben &amp; Portfolio ({portfolio.length})</span>
            </h3>
            {portfolio.length > 0 ? (
              <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {portfolio.map((url, index) => {
                  const meta = describePortfolioSource(url);
                  return (
                    <li key={`${url}-${index}`}>
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group flex h-full items-center justify-between gap-3 rounded-[12px] border border-[#DCE2EA] bg-[#F5F7FA] p-3.5 transition-colors hover:border-[#06458F] hover:bg-white"
                      >
                        <div className="min-w-0">
                          <span className="inline-block rounded bg-white px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#06458F] ring-1 ring-[#DCE2EA]">
                            {meta.badge} #{index + 1}
                          </span>
                          <span className="mt-1.5 block truncate text-xs font-semibold text-[#202124] group-hover:text-[#06458F]">
                            {meta.host}
                          </span>
                        </div>
                        <ExternalLink size={15} className="shrink-0 text-[#5C6470] group-hover:text-[#06458F]" aria-hidden="true" />
                      </a>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-3 rounded-[12px] border border-dashed border-[#DCE2EA] bg-[#F5F7FA] px-4 py-3 text-xs text-[#5C6470]">
                Noch keine öffentlichen Arbeitsproben hinterlegt.
              </p>
            )}
          </section>

          {/* 4. Meine Gruppen (modernes StudiVZ-Erbe mit echtem Nutzen) */}
          {groups.length > 0 && (
            <section aria-labelledby={`steckbrief-groups-${profile.public_id}`}>
              <h3
                id={`steckbrief-groups-${profile.public_id}`}
                className="flex items-center gap-1.5 border-l-[3px] border-[#06458F] pl-2.5 text-xs font-bold uppercase tracking-[0.12em] text-[#06458F]"
              >
                <Users size={13} aria-hidden="true" />
                <span>Meine Gruppen ({groups.length})</span>
              </h3>
              <ul className="mt-3 flex flex-wrap gap-2">
                {groups.map((group) => (
                  <li key={group}>
                    {mode === 'page' ? (
                      <Link
                        href={`/brands/ugc-creator-finden?query=${encodeURIComponent(group)}`}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE2EA] bg-[#F5F7FA] px-3 py-1.5 text-xs font-semibold text-[#202124] transition-colors hover:border-[#06458F] hover:bg-[#EBF2FA] hover:text-[#06458F]"
                      >
                        <span className="text-[#F2072A]" aria-hidden="true">#</span>
                        <span>{group}</span>
                      </Link>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE2EA] bg-[#F5F7FA] px-3 py-1.5 text-xs font-semibold text-[#202124]">
                        <span className="text-[#F2072A]" aria-hidden="true">#</span>
                        <span>{group}</span>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <p className="rounded-[10px] border border-[#DCE2EA] bg-[#F5F7FA] px-4 py-3 text-[11px] leading-5 text-[#5C6470]">
            {profile.humanVerification?.level === 1
              ? 'Portfolio- und Social-Links sind hinterlegt.'
              : 'Die Angaben stammen vom Creator selbst.'}{' '}
            Private Kontaktdaten werden auf UGC VZ nie öffentlich angezeigt. Honorar, Briefing und Nutzungsrechte vereinbarst du direkt im Portal.
          </p>
        </div>
      </div>
    </div>
  );
}
