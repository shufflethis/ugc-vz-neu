'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import '../styles/search.css';
import styles from '../styles/search.module.css';
import { toast } from 'react-toastify';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import NoResults from '../../components/NoResults';
import CreatorSelectionPopup from './CreatorSelectionPopup';
import CreatorProfileDialog from './CreatorProfileDialog';
import { Radio } from 'lucide-react';
import {
  cleanCreatorCity,
  extractCardTags,
  extractPlatformReaches,
  formatTikTokShopSetupLabel,
  isConcreteMatchReason,
  normalizeCreatorDisplayName,
  normalizeCreatorPrice,
  type PlatformKey,
  type SearchCreator,
} from '../lib/creator-public';
import { CREATOR_STYLE_OPTIONS, CREATOR_TAXONOMY } from '../lib/creator-taxonomy';
import { NICHE_INDEX } from '../lib/niche-index';
import { castingLabel } from '../lib/casting';
import CastingChips from './CastingChips';
import CastingEvidenceList from './CastingEvidenceList';
import CreatorAvatar from './CreatorAvatar';
import NetworkLogo from './NetworkLogo';
import { trackUGCEvents } from '../lib/analytics';
import { CREATOR_COUNT_LABEL } from '../lib/creator-count';
import { MAX_CREATORS_PER_REQUEST } from '../lib/lead-limits';
import {
  faInstagram,
  faTiktok,
  faYoutube,
  faFacebook,
  faLinkedin,
  faTwitter,
  faTwitch,
  faSnapchat
} from '@fortawesome/free-brands-svg-icons';

// Import custom hooks
import { useDeviceDetection } from '../hooks/useDeviceDetection';
import { useSearch, type SearchAnalysis, type StructuredSearchFilters } from '../hooks/useSearch';
import { useVoiceRecognition } from '../hooks/useVoiceRecognition';

// WebMCP-Anbindung: Events, ueber die der Agent-Layer diese UI steuert
import { AGENT_UI_EVENTS } from './WebMcpProvider';

export interface SearchBoxInviteMode {
  campaignPublicId: string;
  campaignTitle: string;
  brandName?: string;
  compensationSummary?: string;
  deliverables?: string;
  maxPayoutPerCreatorEur?: number | null;
  deadline?: string;
  alreadyInvitedCreatorIds?: string[];
  onInvited?: (result: { invitedCount: number; emailedCount?: number; alreadyInCampaignCount: number }) => void;
}

interface SearchBoxProps {
  initialQuery?: string;
  /** Optionale vorab ausgewaehlte Netzwerk-Filterung (z. B. 'linkedin' auf /b2b). */
  initialPlatform?: 'tiktok' | 'instagram' | 'youtube' | 'linkedin';
  /** Optionale Vorauswahl fuer buchbare TikTok Shop Live-Moderatoren (z. B. auf /tiktok-shop-moderatoren). */
  initialTikTokShopModeratorOnly?: boolean;
  showFeatured?: boolean;
  /** Blendet die 11 Nischen-Chips aus (z. B. Startseite, wo Branchen bereits einmalig stehen). */
  hideNicheChips?: boolean;
  /** Geschuetzte Vorschau (/demo): Anfragen werden nur simuliert, nichts wird versendet. */
  demoMode?: boolean;
  /** Eingeloggter Brand-Workspace: laedt ausgewaehlte Creator direkt in eine bestehende Kampagne ein. */
  inviteMode?: SearchBoxInviteMode;
}

const SEARCH_NETWORK_OPTIONS: Array<{ id: '' | 'tiktok' | 'instagram' | 'youtube' | 'linkedin'; label: string }> = [
  { id: '', label: 'Alle Netzwerke' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'linkedin', label: 'LinkedIn (B2B)' },
];

const PLATFORM_FA_ICON: Record<PlatformKey, typeof faInstagram> = {
  instagram: faInstagram,
  tiktok: faTiktok,
  youtube: faYoutube,
  linkedin: faLinkedin,
  facebook: faFacebook,
  twitch: faTwitch,
  snapchat: faSnapchat,
  x: faTwitter,
};

const understoodSummary = (analysis: SearchAnalysis | null): string => {
  if (!analysis) return '';
  const { min, max } = analysis.ageRange || { min: null, max: null };
  const budgetMax = analysis.priceRange?.max;
  return [
    analysis.gender === 'male' ? 'Männlich' : analysis.gender === 'female' ? 'Weiblich' : '',
    min !== null || max !== null ? `${min ?? '?'} bis ${max ?? '?'} Jahre` : '',
    analysis.location ? analysis.location : '',
    budgetMax ? `bis ${budgetMax} €` : '',
    Array.isArray(analysis.topics) ? analysis.topics.slice(0, 3).join(', ') : '',
    !analysis.topics?.length && Array.isArray(analysis.keywords) ? analysis.keywords.slice(0, 3).join(', ') : '',
    Array.isArray(analysis.platforms) ? analysis.platforms.join(', ') : '',
  ].filter(Boolean).join(' · ');
};

export default function SearchBox({ initialQuery = '', initialPlatform, initialTikTokShopModeratorOnly = false, showFeatured = false, hideNicheChips = false, demoMode = false, inviteMode }: SearchBoxProps) {
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [featuredCreators, setFeaturedCreators] = useState<SearchCreator[]>([]);
  const [featuredLoading, setFeaturedLoading] = useState(showFeatured);
  const [profileCreator, setProfileCreator] = useState<SearchCreator | null>(null);
  const [newlyInvitedIds, setNewlyInvitedIds] = useState<string[]>([]);
  const [invitingCreators, setInvitingCreators] = useState(false);
  const [showInviteMailPreview, setShowInviteMailPreview] = useState(false);
  const [lastInviteReceipt, setLastInviteReceipt] = useState<{
    invitedCount: number;
    emailedCount: number;
    skippedNotificationsCount: number;
    subject: string;
  } | null>(null);
  const searchInputRef = useRef<HTMLTextAreaElement>(null);
  const lastTrackedResultsRef = useRef('');
  const lastTrackedNoResultsRef = useRef('');

  const invitedSet = new Set<string>([
    ...(inviteMode?.alreadyInvitedCreatorIds || []),
    ...newlyInvitedIds,
  ]);

  useEffect(() => {
    setNewlyInvitedIds([]);
    setLastInviteReceipt(null);
  }, [inviteMode?.campaignPublicId]);

  // Use custom hooks
  const { isIOSDeviceState, isMobileDeviceState } = useDeviceDetection();
  const {
    creators: searchCreators,
    reasoning,
    analysis,
    isLoading,
    searchSubmitted,
    submittedQuery,
    selectedCreators,
    showNoResults,
    showingAlternatives,
    searchError,
    totalCount,
    lowMatchCount,
    detectedCategoryLabel,
    searchLogId,
    funnelId,
    activeFilters,
    setActiveFilters,
    performSearch,
    removedFilters,
    toggleCreatorSelection,
    trackSearchClick,
    trackSearchOutreach,
    resetSearch,
    clearSelection
  } = useSearch({
    ...(initialPlatform ? { platform: initialPlatform } : {}),
    ...(initialTikTokShopModeratorOnly ? { tiktokShopModeratorOnly: true } : {}),
  });

  const updateFilter = (patch: Partial<StructuredSearchFilters>) => {
    const nextFilters = { ...activeFilters, ...patch };
    setActiveFilters(nextFilters);
    const effectiveQuery = submittedQuery || (searchSubmitted ? searchQuery.trim() : '');
    if (effectiveQuery) {
      void performSearch(effectiveQuery, removedFilters, nextFilters);
    }
  };

  const searchBrief = removedFilters.length
    ? submittedQuery + ' (Aufgehobene Filter: ' + removedFilters.map(filter => castingLabel(filter)).join(', ') + ')'
    : submittedQuery;
  const castingBrief = showingAlternatives ? searchBrief + ' (Auswahl aus thematisch ähnlichen Profilen)' : searchBrief;
  const creators = searchSubmitted ? searchCreators : featuredCreators;

  useEffect(() => {
    if (!showFeatured) return;
    const controller = new AbortController();
    async function loadFeatured() {
      try {
        const response = await fetch('/api/creators/featured', { signal: controller.signal });
        if (!response.ok) return;
        const data = await response.json();
        if (!controller.signal.aborted && Array.isArray(data.creators)) setFeaturedCreators(data.creators);
      } catch {
        // The search stays usable when the optional preview is unavailable.
      } finally {
        if (!controller.signal.aborted) setFeaturedLoading(false);
      }
    }
    void loadFeatured();
    return () => controller.abort();
  }, [showFeatured]);

  useEffect(() => { setProfileCreator(null); }, [submittedQuery]);

  // Handle voice transcript
  const handleVoiceTranscript = useCallback((transcript: string) => {
    setSearchQuery(transcript);
    trackUGCEvents.voiceSearchStart();
    performSearch(transcript);
    trackUGCEvents.voiceSearchEnd(true);
  }, [performSearch]);

  const {
    isListening,
    isTranscribing,
    recordingSeconds,
    maxRecordingSeconds,
    browserSupportsSpeechRecognition,
    toggleVoiceInput,
    cancelVoiceInput,
  } = useVoiceRecognition(isIOSDeviceState, isMobileDeviceState, handleVoiceTranscript);

  // --- WebMCP-Agent-Anbindung (app/components/WebMcpProvider.tsx) ---
  // requestId der laufenden Agent-Suche; null = keine Agent-Suche offen.
  const agentSearchRef = useRef<string | null>(null);

  useEffect(() => {
    window.__ugcvzAgentUiReady = true;

    const onAgentSearch = (event: Event) => {
      const { query, requestId } = (event as CustomEvent).detail || {};
      if (typeof query !== 'string' || !query.trim()) return;
      agentSearchRef.current = typeof requestId === 'string' ? requestId : null;
      setSearchQuery(query);
      performSearch(query.trim());
    };

    // Card-Daten, die der Mensch auf der Seite sieht -- gleiche Felder wie im
    // searchResult-Event, damit der Agent beide Ergebnisse gleich lesen kann.
    const toCard = (id: string) => {
      const c = creators.find((creator) => creator.id === id);
      return c
        ? { id: c.id, name: c.name, reach: c.reach, price_range: c.priceRange, networks: c.networks }
        : { id };
    };

    const onAgentSelect = (event: Event) => {
      const { creator_ids, requestId } = (event as CustomEvent).detail || {};
      const ids: string[] = Array.isArray(creator_ids) ? creator_ids.map(String) : [];
      const known = new Set(creators.map((c) => c.id));
      const selected: string[] = [];
      const notFound: string[] = [];
      // Gleiche Obergrenze wie beim Klick: mehr nimmt der Server nicht an.
      let remaining = Math.max(0, MAX_CREATORS_PER_REQUEST - selectedCreators.length);
      for (const id of ids) {
        if (!known.has(id)) {
          notFound.push(id);
          continue;
        }
        // Idempotent auswaehlen: bereits markierte Creator nicht wieder abwaehlen.
        if (selectedCreators.includes(id)) {
          selected.push(id);
          continue;
        }
        if (remaining <= 0) continue;
        toggleCreatorSelection(id);
        selected.push(id);
        remaining -= 1;
      }
      // Gesamtauswahl nach dem Merge: was der Mensch markiert hatte plus die neuen.
      const allSelected = Array.from(new Set([...selectedCreators, ...selected]));
      window.dispatchEvent(
        new CustomEvent(AGENT_UI_EVENTS.selectResult, {
          detail: { requestId, selected, not_found: notFound, all_selected: allSelected },
        }),
      );
    };

    // Rueckkanal Mensch -> Agent: welche Cards hat der Mensch angeklickt?
    const onAgentGetSelection = (event: Event) => {
      const { requestId } = (event as CustomEvent).detail || {};
      window.dispatchEvent(
        new CustomEvent(AGENT_UI_EVENTS.getSelectionResult, {
          detail: {
            requestId,
            selected: selectedCreators.map(toCard),
            visible_total: creators.length,
          },
        }),
      );
    };

    window.addEventListener(AGENT_UI_EVENTS.search, onAgentSearch);
    window.addEventListener(AGENT_UI_EVENTS.select, onAgentSelect);
    window.addEventListener(AGENT_UI_EVENTS.getSelection, onAgentGetSelection);
    return () => {
      delete window.__ugcvzAgentUiReady;
      window.removeEventListener(AGENT_UI_EVENTS.search, onAgentSearch);
      window.removeEventListener(AGENT_UI_EVENTS.select, onAgentSelect);
      window.removeEventListener(AGENT_UI_EVENTS.getSelection, onAgentGetSelection);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [creators, selectedCreators]);

  // Ergebnis einer Agent-Suche zurueckmelden, sobald die Suche fertig ist.
  useEffect(() => {
    const requestId = agentSearchRef.current;
    if (!requestId || isLoading) return;
    if (creators.length === 0 && !showNoResults) return;
    agentSearchRef.current = null;
    window.dispatchEvent(
      new CustomEvent(AGENT_UI_EVENTS.searchResult, {
        detail: {
          requestId,
          no_results: showNoResults || showingAlternatives,
          alternatives_only: showingAlternatives,
          reasoning: reasoning || undefined,
          creators: creators.map(({ id, name, reach, priceRange, networks }) => ({
            id,
            name,
            reach,
            price_range: priceRange,
            networks,
          })),
        },
      }),
    );
  }, [creators, showNoResults, isLoading, reasoning, showingAlternatives]);

  useEffect(() => {
    if (initialQuery) setSearchQuery(initialQuery);
  }, [initialQuery]);

  // Vorbefuellung ueber ?query=... (z.B. Schema SearchAction) oder das Fragment (#q=...).
  // Ein Fragment erzeugt fuer Crawler keine eigene URL, waehrend /brands trotzdem statisch
  // aus dem CDN kommt. Serverseitiges initialQuery hat Vorrang.
  useEffect(() => {
    if (initialQuery) return;
    try {
      const queryParam = new URLSearchParams(window.location.search).get('query');
      if (queryParam && queryParam.trim()) {
        setSearchQuery(queryParam.trim());
        return;
      }
      const hash = window.location.hash;
      if (hash.startsWith('#q=')) {
        setSearchQuery(decodeURIComponent(hash.slice(3).replace(/\+/g, ' ')));
      }
    } catch {
      // Ungueltige Prozent-Sequenz: Vorbefuellung ueberspringen.
    }
  }, [initialQuery]);

  // Effect to adjust textarea height when content changes
  useEffect(() => {
    if (searchInputRef.current) {
      searchInputRef.current.style.height = 'auto';
      searchInputRef.current.style.height = Math.max(72, searchInputRef.current.scrollHeight) + 'px';
    }
  }, [searchQuery]);

  useEffect(() => {
    if (!submittedQuery || isLoading) return;

    if (creators.length > 0) {
      const key = `${submittedQuery}:${creators.length}`;
      if (lastTrackedResultsRef.current !== key) {
        trackUGCEvents.search(submittedQuery, creators.length);
        lastTrackedResultsRef.current = key;
      }
    } else if (showNoResults && lastTrackedNoResultsRef.current !== submittedQuery) {
      trackUGCEvents.searchNoResults(submittedQuery);
      lastTrackedNoResultsRef.current = submittedQuery;
    }
  }, [submittedQuery, creators.length, showNoResults, isLoading]);

  // Handle manual search button click
  const handleStartSearch = () => {
    if (searchQuery.trim()) {
      trackUGCEvents.searchStart(searchQuery.trim());
      performSearch(searchQuery.trim());
    } else {
      toast.warning("Bitte gib einen Suchbegriff ein");
    }
  };

  const detectPrimaryPlatform = (creator: SearchCreator): string => {
    const combined = `${creator.reach || ''} ${(creator.networks || []).join(' ')}`.toLowerCase();
    if (/instagram|\binsta\b/.test(combined)) return 'instagram';
    if (/tiktok|\btt\b/.test(combined)) return 'tiktok';
    if (/youtube|youtu\.be|\byt\b/.test(combined)) return 'youtube';
    if (/facebook|fb\.com|\bfb\b/.test(combined)) return 'facebook';
    return 'unknown';
  };

  // Function to handle creator selection - use the hook function
  const handleSelectCreator = (creatorId: string) => {
    if (inviteMode && invitedSet.has(creatorId)) {
      toast.info('Dieser Creator ist bereits in der Kampagne.');
      return;
    }
    toggleCreatorSelection(creatorId);
    // Track creator selection
    const creator = creators.find(c => c.id === creatorId);
    if (creator) {
      const platform = detectPrimaryPlatform(creator);

      if (selectedCreators.includes(creatorId)) trackUGCEvents.creatorDeselected(creatorId, platform);
      else if (selectedCreators.length < MAX_CREATORS_PER_REQUEST) trackUGCEvents.creatorSelected(creatorId, platform);
    }
  };

  const handleInviteSelected = async () => {
    if (!inviteMode || selectedCreators.length === 0 || invitingCreators) return;
    setInvitingCreators(true);
    try {
      const res = await fetch(
        `/api/brand/campaigns/${encodeURIComponent(inviteMode.campaignPublicId)}/invite`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ creatorIds: selectedCreators }),
        },
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Einladungen konnten nicht gesendet werden.');
      }
      const invitedCount = Number(data.invitedCount) || 0;
      const emailedCount = Number(data.emailedCount) || 0;
      const skippedNotificationsCount = Number(data.skippedNotificationsCount) || 0;
      const alreadyCount = Number(data.alreadyInCampaignCount) || 0;
      setNewlyInvitedIds((prev) => Array.from(new Set([...prev, ...selectedCreators])));
      clearSelection();
      if (invitedCount > 0) {
        setLastInviteReceipt({
          invitedCount,
          emailedCount,
          skippedNotificationsCount,
          subject: String(
            data.mailPreview?.subject ||
              `Einladung von ${inviteMode.brandName || 'eurer Marke'}: ${inviteMode.campaignTitle}`,
          ),
        });
        const mailNote =
          emailedCount > 0
            ? ` ${emailedCount} Einladungs-E-Mail${emailedCount === 1 ? '' : 's'} versendet.`
            : ' Im Creator-Konto unter /konto/kampagnen sofort sichtbar.';
        toast.success(
          invitedCount === 1
            ? `1 Creator in „${inviteMode.campaignTitle}“ eingeladen.${mailNote}`
            : `${invitedCount} Creator in „${inviteMode.campaignTitle}“ eingeladen.${mailNote}`,
        );
      } else if (alreadyCount > 0) {
        toast.info('Die ausgewählten Creator sind bereits in dieser Kampagne.');
      }
      inviteMode.onInvited?.({ invitedCount, emailedCount, alreadyInCampaignCount: alreadyCount });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Einladung fehlgeschlagen.');
    } finally {
      setInvitingCreators(false);
    }
  };

  // Handle form submission
  const handleSubmitSelection = async (clientInfo: {
    name: string;
    email: string;
    message: string;
    website: string;
    compensation: string;
    budget: string;
    deadline: string;
    usageRights: string;
    submissionId: string;
  }) => {
    if (selectedCreators.length === 0) return;

    // Demo-Vorschau: keine echte Anfrage, kein Tracking, keine Mail an Creator.
    if (demoMode) {
      clearSelection();
      return;
    }

    try {
      const res = await fetch('/api/submit-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          creatorIds: selectedCreators,
          clientInfo: {
            ...clientInfo,
            searchQuery: castingBrief,
            sourcePath: typeof window !== 'undefined' ? window.location.pathname : undefined,
            sourceUrl: typeof window !== 'undefined' ? window.location.href : undefined
          }
        })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        // `message` ist die deutsche Meldung vom Server (z.B. zu viele
        // Creator), `error` der englische Code -- das Popup zeigt userMessage.
        const submitError = new Error(data.error || 'Failed to submit') as Error & { userMessage?: string; code?: string };
        if (typeof data.message === 'string' && data.message) submitError.userMessage = data.message;
        if (typeof data.code === 'string' && data.code) submitError.code = data.code;
        throw submitError;
      }

      // Track successful contact form submission
      trackSearchOutreach();
      trackUGCEvents.contactForm('creator_selection');
      trackUGCEvents.requestSuccess('creator_selection', selectedCreators.length);
      // Track individual creator contacts
      selectedCreators.forEach(creatorId => {
        const creator = creators.find(c => c.id === creatorId);
        if (creator) {
          trackUGCEvents.creatorContact(creatorId, detectPrimaryPlatform(creator));
        }
      });

      // WebMCP: leadId der abgeschickten Anfrage fuer get_last_outreach melden
      if (data.leadId) {
        window.dispatchEvent(
          new CustomEvent(AGENT_UI_EVENTS.outreachSubmitted, { detail: { leadId: String(data.leadId) } }),
        );
      }

      // Reset nur die Auswahl nach erfolgreichem Senden
      clearSelection();
      return { heldForReview: Boolean(data.heldForReview) };
    } catch (error) {
      console.error('Submit error:', error);
      throw error; // Re-throw to be handled by the popup
    }
  };

  return (
    <div className={styles.searchContainer}>
      {!hideNicheChips && (
        <div className="mb-4 flex w-full flex-wrap items-center gap-2" aria-label="Beispiel-Briefings">
          <span className="mr-1 hidden text-xs text-ink-soft sm:inline">Zum Beispiel:</span>
          {NICHE_INDEX.map(({ chip: label, query }) => <button key={label} type="button" disabled={isLoading} onClick={() => { setSearchQuery(query); searchInputRef.current?.focus(); }} className="rounded-full border border-hairline bg-surface px-1 py-2 text-[11px] font-medium text-ink transition-colors hover:border-geo-violet hover:bg-white focus-visible:ring-2 focus-visible:ring-geo-violet disabled:opacity-50 min-[375px]:px-2 sm:px-3 sm:text-sm">{label}</button>)}
        </div>
      )}
      {/* Search input (Declarative WebMCP form + ARIA error linkage) */}
      <form
        className={styles.searchInputContainer}
        onSubmit={(e) => {
          e.preventDefault();
          handleStartSearch();
        }}
        aria-label="Creator-Suche"
        aria-describedby="creator-search-error"
        {...({
          toolname: 'search_creators_form',
          tooldescription:
            'Durchsucht verifizierte UGC-Creator im DACH-Raum in 20 Kategorien anhand eines freien Briefings zu Produkt, Zielgruppe und Format.',
          toolautosubmit: 'true',
        } as Record<string, string>)}
      >
        <label htmlFor="creator-search-query" className="sr-only">
          Beschreibe dein Produkt und den gewünschten Content
        </label>
        <textarea
          id="creator-search-query"
          name="query"
          autoComplete="off"
          required
          ref={searchInputRef}
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            // Auto-resize the textarea based on content
            e.target.style.height = 'auto';
            e.target.style.height = Math.max(60, e.target.scrollHeight) + 'px';
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleStartSearch();
            }
          }}
          aria-label="Beschreibe dein Produkt und den gewünschten Content"
          aria-describedby="creator-search-hint"
          aria-invalid={Boolean(searchError)}
          aria-errormessage={searchError ? 'creator-search-error' : undefined}
          placeholder="Produkt, Zielgruppe, Videoformat und ob bezahlt oder gegen Ware"
          className={`${styles.searchInput} text-slate-900 bg-white placeholder-slate-500`}
          disabled={isLoading}
          rows={1}
          {...({
            toolparamdescription:
              'Freitext-Briefing zu Produkt, Branche, Zielgruppe, Plattform (TikTok/Instagram/YouTube) und Format.',
          } as Record<string, string>)}
        />
        <p id="creator-search-hint" className="sr-only">
          Beschreibe Produkt, Branche, Plattform und Format für passende Creator-Vorschläge aus dem DACH-Raum.
        </p>

        <button
          type="submit"
          disabled={isLoading}
          aria-label="Suche starten"
          className="search-button-gradient shrink-0 px-5 py-3 rounded-xl flex items-center justify-center focus-visible:ring-2 focus-visible:ring-geo-violet focus-visible:ring-offset-2 transition-colors disabled:cursor-wait"
          style={{
            minWidth: '60px',
            minHeight: '52px'
          }}
        >
          {isLoading ? (
            <span className="text-white text-sm font-medium">Suche läuft …</span>
          ) : (
            <>
            <span className="mr-2 whitespace-nowrap text-sm font-semibold text-white">Creator suchen</span>
            <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M21 21l-4.35-4.35M17 10.5a6.5 6.5 0 11-13 0 6.5 6.5 0 0113 0z" />
            </svg>
            </>
          )}
        </button>

        <div className={`relative group ${!browserSupportsSpeechRecognition ? 'hidden' : ''}`}>
          <button
            type="button"
            onClick={toggleVoiceInput}
            disabled={isLoading || isTranscribing || !browserSupportsSpeechRecognition}
            aria-label={isTranscribing ? 'Sprache wird erkannt' : isListening ? 'Sprachaufnahme beenden und suchen' : 'Sprachsuche starten'}
            className={`p-3 rounded-xl flex items-center justify-center focus-visible:ring-2 focus-visible:ring-geo-violet focus-visible:ring-offset-2 transition-colors ${
              !browserSupportsSpeechRecognition
                ? 'bg-hairline cursor-not-allowed opacity-50'
                : isListening
                  ? 'bg-[#FDECEF] border border-[#F2072A]/45 text-[#D10523]'
                  : 'mic-button-gradient hover:bg-hairline'
            }`}
            style={{
              minWidth: '52px',
              height: '52px'
            }}
            title={!browserSupportsSpeechRecognition ? 'Spracherkennung wird von diesem Browser nicht unterstützt' : isTranscribing ? 'Sprache wird erkannt …' : isListening ? 'Aufnahme stoppen & suchen' : 'Per Sprache suchen'}
          >
            {isTranscribing ? (
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-[#06458F] border-t-transparent" aria-hidden="true" />
            ) : isListening ? (
              <svg className="w-5 h-5 text-[#D10523]" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </svg>
            ) : (
              <svg className="w-5 h-5 text-ink-soft" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
              </svg>
            )}
          </button>

          {isListening && <span className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-[#F2072A] rounded-full animate-pulse" aria-hidden="true"></span>}
          <span className="absolute bottom-full right-0 mb-2 w-56 max-w-[calc(100vw-2rem)] bg-ink text-white text-xs text-left rounded py-1 px-2 opacity-0 group-hover:opacity-100 transition-opacity duration-300 whitespace-normal pointer-events-none">
            {!browserSupportsSpeechRecognition
              ? 'Spracherkennung wird von diesem Browser nicht unterstützt'
              : isTranscribing
                ? 'Sprache wird gerade erkannt …'
                : isListening
                  ? 'Aufnahme stoppen & suchen'
                  : 'Sprachsuche starten (auch mobil & iOS)'
            }
          </span>
        </div>
      </form>

      {/* Netzwerk-Auswahl mit Vektor-Logos (auch vor dem Absenden sichtbar & vorauswaehlbar, z. B. LinkedIn auf /b2b) */}
      <div className="mt-3 flex w-full flex-wrap items-center gap-2" role="group" aria-label="Netzwerk auswählen">
        <span className="mr-0.5 text-xs font-semibold text-ink-soft">Netzwerk:</span>
        {SEARCH_NETWORK_OPTIONS.map((opt) => {
          const active = (activeFilters.platform || '') === opt.id;
          return (
            <button
              key={opt.id || 'all'}
              type="button"
              aria-pressed={active}
              disabled={isLoading}
              onClick={() => updateFilter({ platform: opt.id || undefined })}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06458F] disabled:opacity-50 ${
                active
                  ? 'border-[#06458F] bg-[#06458F] text-white shadow-[0_2px_8px_rgba(6,69,143,0.2)]'
                  : 'border-[#DCE2EA] bg-white text-[#202124] hover:border-[#06458F] hover:text-[#06458F]'
              }`}
            >
              <NetworkLogo platform={opt.id || 'all'} size={14} monochrome={active} />
              <span>{opt.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          aria-pressed={Boolean(activeFilters.tiktokShopModeratorOnly)}
          disabled={isLoading}
          onClick={() =>
            updateFilter({
              tiktokShopModeratorOnly: !activeFilters.tiktokShopModeratorOnly,
            })
          }
          className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D10523] disabled:opacity-50 ${
            activeFilters.tiktokShopModeratorOnly
              ? 'border-[#D10523] bg-[#D10523] text-white shadow-[0_2px_8px_rgba(209,5,35,0.22)]'
              : 'border-[#F2072A]/35 bg-[#FFF5F6] text-[#C90522] hover:border-[#D10523] hover:bg-[#FDECEF]'
          }`}
        >
          <Radio className="h-3.5 w-3.5" aria-hidden="true" />
          <span>TikTok Shop Live-Host</span>
        </button>
      </div>

      {/* Privacy / KI-Hinweis dezent unter der Eingabe */}
      <details className="mt-3 w-full text-xs leading-relaxed text-ink-soft">
        <summary className="w-fit cursor-pointer rounded focus-visible:ring-2 focus-visible:ring-geo-violet">Wie funktioniert die KI-Suche?</summary>
        <p className="mt-2 flex items-start gap-2">
        <svg className="w-3.5 h-3.5 mt-0.5 shrink-0 text-geo-violet" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
        </svg>
        <span>
          Die KI hilft nur, deine Suchanfrage zu verstehen und passende Creator zu sortieren. Die finale Auswahl triffst du selbst. An OpenRouter wird nur deine Suchanfrage gesendet, keine Creator-Datenbank.
        </span>
        </p>
      </details>

      {/* Aktive Sprachaufnahme (iOS, Safari, Firefox & Chrome) */}
      {isListening && (
        <div role="status" className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F2072A]/35 bg-[#FDECEF] px-4 py-3 text-xs text-[#202124]">
          <div className="flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#F2072A] animate-pulse" aria-hidden="true" />
            <span className="font-semibold text-[#C90522]">Sprachaufnahme läuft</span>
            <span className="font-mono text-[#5C6470]">
              00:{String(recordingSeconds).padStart(2, '0')} / 00:{String(maxRecordingSeconds).padStart(2, '0')}
            </span>
            <span className="hidden text-[#5C6470] sm:inline">· Beschreibe kurz Produkt, Zielgruppe und Format</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={cancelVoiceInput}
              className="rounded-lg border border-[#DCE2EA] bg-white px-3 py-1.5 font-semibold text-[#5C6470] hover:text-[#202124]"
            >
              Abbrechen
            </button>
            <button
              type="button"
              onClick={toggleVoiceInput}
              className="rounded-lg bg-[#06458F] px-3.5 py-1.5 font-semibold text-white hover:bg-[#053673]"
            >
              Stoppen &amp; suchen
            </button>
          </div>
        </div>
      )}

      {isTranscribing && (
        <div role="status" className="mt-3 flex items-center justify-center gap-2.5 rounded-xl border border-[#06458F]/25 bg-[#EBF2FA] px-4 py-3 text-xs font-semibold text-[#06458F]">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#06458F] border-t-transparent" aria-hidden="true" />
          <span>Deine Sprachsuche wird erkannt …</span>
        </div>
      )}

      {isLoading && (
        <div className="w-full text-ink mt-3 bg-surface p-4 rounded-lg border border-hairline">
          <div className="flex items-center justify-center gap-3">
            <div className="w-5 h-5 border-2 border-geo-violet border-t-transparent rounded-full animate-spin" />
            <p className="text-sm sm:text-base text-ink-soft">
              Suche in <span className="text-geo-violet font-semibold">{CREATOR_COUNT_LABEL} echten Creator-Profilen</span> nach passenden Treffern.
            </p>
          </div>
        </div>
      )}

      <div
        id="creator-search-error"
        role="alert"
        aria-live="assertive"
        aria-atomic="true"
        className={searchError ? 'mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-ink' : 'sr-only'}
      >
        {searchError && (
          <>
            <p>{searchError}</p>
            <button
              type="button"
              onClick={() => performSearch(submittedQuery, removedFilters)}
              className="mt-3 rounded-lg border border-hairline bg-white px-4 py-2 focus-visible:ring-2 focus-visible:ring-geo-violet"
            >
              Suche erneut versuchen
            </button>
          </>
        )}
      </div>

      {/* Chat container and Results display */}
      <div className="w-full">
        {/* Chat container - just show user message in bubble */}
        {searchSubmitted && (
          <div className={styles.chatContainer}>
            {/* User message bubble */}
            <div className={styles.userMessage}>
              <div className={styles.userBubble}>
                {submittedQuery}
              </div>
            </div>

            <CastingChips filters={analysis?.castingFilters || []}
              remove={filter => performSearch(submittedQuery, [...removedFilters, filter], activeFilters)} />

            {/* Strukturierte Filter-Chips nach Spec 8.6 */}
            <div className="mt-4 flex flex-wrap items-center gap-2" aria-label="Suchfilter">
              <select
                aria-label="Kategorie filtern"
                value={activeFilters.category || ''}
                onChange={(e) => updateFilter({ category: e.target.value || undefined })}
                className="min-h-[38px] rounded-full border border-[#DCE2EA] bg-white px-3.5 text-xs font-medium text-[#202124] outline-none focus:border-[#06458F]"
              >
                <option value="">Alle 20 Kategorien</option>
                {CREATOR_TAXONOMY.map((cat) => (
                  <option key={cat.id} value={cat.id}>{cat.label}</option>
                ))}
              </select>

              <select
                aria-label="Format filtern"
                value={activeFilters.format || ''}
                onChange={(e) => updateFilter({ format: e.target.value || undefined })}
                className="min-h-[38px] rounded-full border border-[#DCE2EA] bg-white px-3.5 text-xs font-medium text-[#202124] outline-none focus:border-[#06458F]"
              >
                <option value="">Alle Formate</option>
                {CREATOR_STYLE_OPTIONS.map((style) => (
                  <option key={style.id} value={style.id}>{style.label}</option>
                ))}
              </select>

              <input
                type="text"
                aria-label="Stadt oder Region filtern"
                placeholder="Stadt (z. B. Berlin)"
                defaultValue={activeFilters.city || ''}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    updateFilter({ city: e.currentTarget.value.trim() || undefined });
                  }
                }}
                onBlur={(e) => {
                  const val = e.currentTarget.value.trim() || undefined;
                  if (val !== activeFilters.city) updateFilter({ city: val });
                }}
                className="min-h-[38px] w-36 rounded-full border border-[#DCE2EA] bg-white px-3.5 text-xs text-[#202124] placeholder-[#5C6470] outline-none focus:border-[#06458F]"
              />

              <button
                type="button"
                aria-pressed={Boolean(activeFilters.verifiedOnly)}
                onClick={() => updateFilter({ verifiedOnly: !activeFilters.verifiedOnly })}
                className={`min-h-[38px] rounded-full border px-3.5 text-xs font-semibold transition-colors ${
                  activeFilters.verifiedOnly
                    ? 'border-[#06458F] bg-[#06458F] text-white'
                    : 'border-[#DCE2EA] bg-white text-[#202124] hover:border-[#06458F]'
                }`}
              >
                Nur mit Nachweis
              </button>

              {(activeFilters.category || activeFilters.platform || activeFilters.format || activeFilters.city || activeFilters.verifiedOnly || activeFilters.tiktokShopModeratorOnly) && (
                <button
                  type="button"
                  onClick={() => performSearch(submittedQuery, removedFilters, {})}
                  className="min-h-[38px] px-2 text-xs font-semibold text-[#06458F] underline underline-offset-2"
                >
                  Filter zurücksetzen
                </button>
              )}
            </div>

            {showNoResults && !!analysis?.castingFilters?.length &&
              <p role="status">Kein Profil erfüllt alle gewählten Kriterien. Du kannst oben einen Filter entfernen.</p>}

            {/* Verstaendnis der Anfrage: kompakte Zusammenfassung, Langfassung zuklappbar */}
            {reasoning && (
              <details className="mt-4 rounded-xl border border-hairline bg-surface p-4 text-sm">
                <summary className="cursor-pointer font-semibold text-ink">
                  So haben wir deine Anfrage verstanden
                  {understoodSummary(analysis) && <span className="font-normal text-ink-soft"> · {understoodSummary(analysis)}</span>}
                </summary>
                <pre className={`${styles.reasoningText} mt-3`}>{reasoning}</pre>
              </details>
            )}
          </div>
        )}

        {/* Results display */}
        {creators.length > 0 && (
          <> {/* Use fragment to group elements */}
            <div className="mt-7 flex flex-col justify-between gap-2 border-t border-hairline pt-6 sm:flex-row sm:items-center">
              <h2 className={styles.resultsHeader}>{showingAlternatives ? 'Ähnliche Profile fürs Casting' : searchSubmitted ? 'Deine Creator-Vorschläge' : 'Ein Einblick ins Verzeichnis'}</h2>
              <span className="text-xs text-ink-soft">{searchSubmitted ? `${creators.length} Profile · Stell deine Auswahl zusammen` : 'Öffentliche Profile mit Arbeitsproben'}</span>
            </div>
            <p className="mb-5 mt-2 text-left text-xs leading-5 text-ink-soft sm:text-sm">
              {showingAlternatives ? 'Für alle gewählten Kriterien gibt es noch keinen belegten Treffer. Diese Creator nennen verwandte Themen im Profil.' : searchSubmitted ? 'Prüfe Profile und Arbeitsproben. Die Sortierung basiert auf deiner Suche und den Profilangaben; die Auswahl triffst du.' : 'Lerne erste Creator kennen. Für Vorschläge zu deinem Produkt nutze die Suche oben.'}
            </p>
            <div className={`${styles.creatorsGrid} ${!searchSubmitted ? styles.featuredGrid : ''}`} tabIndex={!searchSubmitted ? 0 : undefined} role={!searchSubmitted ? 'region' : undefined} aria-label={!searchSubmitted ? 'Creator-Vorschau' : undefined}>
              {creators.map(creator => {
                const displayName = normalizeCreatorDisplayName({
                  displayName: creator.name,
                  networks: creator.networks,
                });
                const displayCity = cleanCreatorCity(creator.city);
                const cardTags = extractCardTags({
                  categories: creator.categories,
                  topics: creator.topics,
                  max: 3,
                });
                const reachSummary = extractPlatformReaches({
                  reachText: creator.reach,
                  totalReach: creator.totalReach,
                  networks: creator.networks,
                });
                const normalizedPrice = normalizeCreatorPrice(creator.priceRange);
                const showReason = isConcreteMatchReason(creator.matchReason);
                const isSelected = selectedCreators.includes(creator.id);
                const tiktokShopSetupLabel = formatTikTokShopSetupLabel(creator.tiktokShopSetup);

                return (
                  <div
                    key={creator.id}
                    className={`${styles.creatorCard} ${isSelected ? styles.selected : ''}`}
                  >
                    <div className={styles.creatorIdentity}>
                      <CreatorAvatar name={displayName} image={creator.image} />
                      <div className="min-w-0">
                        <h3 className="break-words">{displayName}</h3>
                        <p className="line-clamp-1 break-words">{displayCity}</p>
                      </div>
                    </div>

                    <div className="min-w-0 space-y-2.5 text-left">
                      <CastingEvidenceList evidence={creator.evidence} />

                      {creator.isTiktokShopModerator && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#F2072A]/25 bg-[#FDECEF] px-2.5 py-0.5 text-[11px] font-bold text-[#C90522]">
                            <Radio className="h-3 w-3" aria-hidden="true" />
                            <span>TikTok Shop Live-Host</span>
                          </span>
                          {creator.tiktokShopHourlyRateEur && (
                            <span className="rounded-full border border-[#DCE2EA] bg-[#F5F7FA] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#202124]">
                              ab {creator.tiktokShopHourlyRateEur} €/Std.
                            </span>
                          )}
                          {tiktokShopSetupLabel && (
                            <span className="rounded-full border border-[#DCE2EA] bg-white px-2 py-0.5 text-[11px] font-medium text-[#5C6470]">
                              {tiktokShopSetupLabel}
                            </span>
                          )}
                        </div>
                      )}

                      {cardTags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {cardTags.map((tag) => (
                            <span key={tag} className="rounded-full bg-[#F5F7FA] px-2.5 py-0.5 text-[11px] font-semibold text-[#202124]">
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}

                      {reachSummary.items.length > 0 && (
                        <div className={styles.networks} aria-label="Plattformen und Reichweite">
                          {reachSummary.items.map((item) => (
                            <span key={item.platform} className={styles.networkTag} title={`${item.label}${item.reachLabel ? `: ${item.reachLabel}` : ''}`}>
                              <FontAwesomeIcon icon={PLATFORM_FA_ICON[item.platform]} className="h-3.5 w-3.5 text-[#5C6470]" />
                              <span>{item.reachLabel || item.label}</span>
                            </span>
                          ))}
                          {reachSummary.totalReachLabel && (
                            <span className={styles.networkTag} title={`Gesamtreichweite: ${reachSummary.totalReachLabel}`}>
                              <span>{reachSummary.totalReachLabel} gesamt</span>
                            </span>
                          )}
                        </div>
                      )}

                      <p className="text-sm text-[#202124]">
                        <span className="font-semibold text-[#5C6470]">Preisvorstellung: </span>
                        <span className="font-semibold text-[#202124]">{normalizedPrice}</span>
                      </p>

                      {showReason && (
                        <div className="rounded-lg bg-[#EBF2FA] px-2.5 py-1.5 text-xs leading-4 text-[#202124]">
                          <span className="font-semibold text-[#06458F]">Warum passt das? </span>
                          {creator.matchReason}
                        </div>
                      )}
                    </div>

                    <div className="mt-auto grid gap-2 pt-4">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileCreator(creator);
                          trackSearchClick(creator.id);
                          trackUGCEvents.creatorView(creator.id, 'profile');
                        }}
                        aria-label={`Profil von ${displayName} ansehen`}
                        className="rounded-xl border border-hairline bg-white px-3 py-3 text-sm font-semibold text-ink hover:border-geo-violet focus-visible:ring-2 focus-visible:ring-geo-violet"
                      >
                        Steckbrief ansehen
                      </button>
                      {inviteMode && invitedSet.has(creator.id) ? (
                        <button
                          type="button"
                          disabled
                          className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3 text-sm font-semibold text-emerald-800 cursor-default"
                        >
                          Bereits in Kampagne
                        </button>
                      ) : (
                        <button
                          type="button"
                          aria-pressed={isSelected}
                          aria-label={`${displayName} ${isSelected ? 'aus Auswahl entfernen' : 'zur Auswahl hinzufügen'}`}
                          onClick={() => handleSelectCreator(creator.id)}
                          className={`rounded-xl px-3 py-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-geo-violet focus-visible:ring-offset-2 ${
                            isSelected
                              ? 'bg-[#edf5e5] text-[#385523]'
                              : 'bg-geo-violet text-white hover:bg-[#053673]'
                          }`}
                        >
                          {isSelected ? 'Angestupst' : 'Anstupsen'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {searchSubmitted && lowMatchCount && creators.length > 0 && !inviteMode && (
              <div className="mt-6 flex flex-col items-start justify-between gap-4 rounded-2xl border border-[#DCE2EA] bg-[#F5F7FA] p-5 text-left sm:flex-row sm:items-center">
                <div>
                  <p className="text-sm font-bold text-[#202124]">
                    Für {detectedCategoryLabel || submittedQuery} haben wir gerade {totalCount} passende Creator.
                  </p>
                  <p className="mt-1 text-xs leading-5 text-[#5C6470]">
                    Starte eine Kampagne, dann melden sich passende Creator bei dir.
                  </p>
                </div>
                <Link
                  href="/brand?tab=signup"
                  className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-[#06458F] px-5 text-sm font-semibold text-white hover:bg-[#053673] transition-opacity hover:opacity-90"
                >
                  Kampagne starten
                </Link>
              </div>
            )}

            {/* Direkt-Einladungsleiste im eingeloggten Brand-Workspace oder oeffentliches Auswahl-Popup */}
            {inviteMode ? (
              <div className="space-y-3">
                {lastInviteReceipt && (
                  <div
                    role="status"
                    className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-left text-xs text-emerald-950"
                  >
                    <p className="font-bold text-emerald-900">
                      {lastInviteReceipt.invitedCount === 1
                        ? '1 Creator eingeladen'
                        : `${lastInviteReceipt.invitedCount} Creator eingeladen`}
                      {lastInviteReceipt.emailedCount > 0
                        ? ` · ${lastInviteReceipt.emailedCount} Einladungs-E-Mail${lastInviteReceipt.emailedCount === 1 ? '' : 's'} über hi@ugc-vz.de versendet`
                        : ' · Einladung sofort im Creator-Konto unter ugc-vz.de/konto/kampagnen sichtbar'}
                    </p>
                    <p className="mt-1 text-emerald-900/90">
                      Betreff: <span className="font-semibold">„{lastInviteReceipt.subject}“</span>
                      {lastInviteReceipt.skippedNotificationsCount > 0
                        ? ` (${lastInviteReceipt.skippedNotificationsCount} Creator haben E-Mail-Benachrichtigungen pausiert und sehen die Einladung direkt im Portal.)`
                        : ' — inkl. Vergütung, Umfang & Direktlink zum Briefing im Creator-Konto.'}
                    </p>
                  </div>
                )}

                {selectedCreators.length > 0 && (
                  <div className="sticky bottom-4 z-30 mt-6 rounded-2xl border border-[#06458F]/30 bg-[#062A59] px-5 py-4 text-white shadow-[0_12px_32px_rgba(6,42,89,0.28)]">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="text-left">
                        <p className="text-sm font-bold">
                          {selectedCreators.length === 1
                            ? '1 Creator ausgewählt'
                            : `${selectedCreators.length} Creator ausgewählt`}
                        </p>
                        <p className="text-xs text-white/80">
                          Direkt einladen in: <strong className="text-white">{inviteMode.campaignTitle}</strong> · sendet automatisch eine Einladungs-E-Mail + Portal-Benachrichtigung
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowInviteMailPreview((open) => !open)}
                          className="rounded-xl border border-white/35 bg-white/10 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-white/20"
                        >
                          {showInviteMailPreview ? 'Vorschau schließen' : 'Was erhalten Creator? (Mail-Vorschau)'}
                        </button>
                        <button
                          type="button"
                          disabled={invitingCreators}
                          onClick={() => clearSelection()}
                          className="rounded-xl border border-white/30 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-50"
                        >
                          Auswahl leeren
                        </button>
                        <button
                          type="button"
                          disabled={invitingCreators}
                          onClick={handleInviteSelected}
                          className="rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-[#06458F] hover:bg-[#F5F7FA] disabled:opacity-60"
                        >
                          {invitingCreators ? 'Wird eingeladen …' : `Jetzt einladen (${selectedCreators.length})`}
                        </button>
                      </div>
                    </div>

                    {showInviteMailPreview && (
                      <div className="mt-4 rounded-xl border border-white/20 bg-white p-4 text-left text-xs text-[#202124]">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE2EA] pb-2.5 text-[11px] text-[#5C6470]">
                          <span>
                            <strong>Absender:</strong> UGC VZ &lt;hi@ugc-vz.de&gt;
                          </span>
                          <span>
                            <strong>Betreff:</strong> [Vorname], Einladung von {inviteMode.brandName || 'eurer Marke'}: {inviteMode.campaignTitle}
                          </span>
                        </div>
                        <div className="mt-3 space-y-2 leading-5">
                          <p>
                            <strong>{inviteMode.brandName || 'Eure Marke'}</strong> hat dich persönlich zu einer Kampagne im UGC VZ Portal eingeladen:
                          </p>
                          <div className="rounded-lg border border-[#DCE2EA] border-t-2 border-t-[#06458F] bg-[#F5F7FA] p-3 space-y-1">
                            <p className="font-bold text-[#202124]">{inviteMode.campaignTitle}</p>
                            {inviteMode.compensationSummary && (
                              <p>
                                <strong>Vergütung:</strong>{' '}
                                <span className="font-bold text-[#06458F]">{inviteMode.compensationSummary}</span>
                              </p>
                            )}
                            {inviteMode.maxPayoutPerCreatorEur ? (
                              <p>
                                <strong>Max. pro Creator:</strong>{' '}
                                <span className="font-bold text-[#D10523]">
                                  bis zu {inviteMode.maxPayoutPerCreatorEur.toLocaleString('de-DE')} €
                                </span>
                              </p>
                            ) : null}
                            {inviteMode.deliverables && (
                              <p>
                                <strong>Umfang:</strong> {inviteMode.deliverables}
                              </p>
                            )}
                            {inviteMode.deadline && (
                              <p>
                                <strong>Zeitraum / Frist:</strong> {inviteMode.deadline}
                              </p>
                            )}
                            <p className="pt-0.5 text-[11px] font-semibold text-emerald-800">
                              ✓ 0 % Plattformgebühr für Creator · Button: „Einladung im Konto ansehen →“ (ugc-vz.de/konto/kampagnen)
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <CreatorSelectionPopup
                selectedCreators={selectedCreators}
                creators={creators}
                isVisible={selectedCreators.length > 0}
                searchQuery={castingBrief || searchQuery}
                searchLogId={searchLogId}
                funnelId={funnelId}
                demoMode={demoMode}
                onCampaignCreated={(campaignPublicId) => {
                  trackSearchOutreach(campaignPublicId);
                }}
                onClose={() => {
                  // Nur die Auswahl zurücksetzen, Creator-Liste bleibt
                  clearSelection();
                }}
                onSubmit={handleSubmitSelection}
              />
            )}
          </>
        )}

        {/* No results message */}
        {showNoResults && (
          <NoResults
            query={castingBrief}
            categoryLabel={detectedCategoryLabel}
            matchCount={totalCount}
          />
        )}
        {showFeatured && !searchSubmitted && featuredLoading && <div className="mt-7 border-t border-hairline pt-6" role="status" aria-label="Creator-Vorschau wird geladen"><h2 className={styles.resultsHeader}>Ein Einblick ins Verzeichnis</h2><p className="mb-5 mt-2 text-xs leading-5 text-ink-soft sm:text-sm">Lerne erste Creator kennen. Für Vorschläge zu deinem Produkt nutze die Suche oben.</p><div className={`${styles.creatorsGrid} ${styles.featuredGrid}`}>{[1, 2, 3].map(index => <div key={index} className={`${styles.creatorCard} min-h-[380px] bg-surface motion-safe:animate-pulse`} />)}</div></div>}
      </div>
      {profileCreator && (
        <CreatorProfileDialog
          key={profileCreator.id}
          creator={profileCreator}
          selected={selectedCreators.includes(profileCreator.id)}
          alreadyInvited={Boolean(inviteMode && invitedSet.has(profileCreator.id))}
          onClose={() => setProfileCreator(null)}
          onSelect={() => handleSelectCreator(profileCreator.id)}
        />
      )}
    </div>
  );
}
