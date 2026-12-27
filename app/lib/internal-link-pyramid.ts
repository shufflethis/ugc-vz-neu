/**
 * 3-Tier Internal Linking Pyramid fuer UGC VZ (Tier 3 -> Tier 2 -> Tier 1).
 *
 * Prinzip:
 * - Tier 1 (Money Pages): /brands, /brands/ugc-creator-finden, /b2b, /tiktok-shop-moderatoren, /preise, /creator
 * - Tier 2 (Commercial Hubs, Tools, Nischen, Staedte, Vergleiche, Creator-Supply):
 *   verlinken horizontal im Cluster und gezielt nach oben zu Tier 1.
 * - Tier 3 (/wissen/* Ratgeber): verlinken kontextuell im Fliesstext und ueber
 *   Cluster-Hub-Karten gezielt nach oben zu ihren thematisch passenden Tier-2- &
 *   Tier-1-Seiten sowie horizontal zu semantisch nahen Tier-3-Artikeln.
 * - Keine Abwaerts-Verwaesserung: Tier-1-Money-Pages verlinken im Haupttext
 *   nicht nach unten auf Tier-3-Ratgeber.
 */

import { getArticleAudience, type Audience } from './article-audience';
import type { ContentPostSummary } from './content-repository';

export type LinkTier = 1 | 2 | 3;

export interface PyramidTarget {
  href: string;
  tier: 1 | 2;
  audience: Audience;
  label: string;
  title: string;
  description: string;
  /** Signale zur semantischen Cluster-Zuordnung (Slug, Titel, Excerpt, Text). */
  topicPatterns: RegExp[];
  /** Natuerliche deutsche Ankerphrasen (spezifisch -> allgemein) fuer Fliesstext-Links. */
  anchorPatterns: RegExp[];
  /** Optionaler Mindest-Score, damit Nischen-/Spezialseiten nur bei echtem Themenfit ziehen. */
  minScore?: number;
}

export interface ArticlePyramidPlan {
  slug: string;
  audience: Audience;
  primaryTier1: PyramidTarget;
  secondaryTier1: PyramidTarget | null;
  tier2Hubs: PyramidTarget[];
}

export interface InjectedLinkRecord {
  href: string;
  tier: LinkTier;
  anchorText: string;
  offset: number;
}

export interface LinkInjectionResult {
  html: string;
  injected: InjectedLinkRecord[];
  existingInternalTargets: string[];
}

const MAX_INJECTED_INLINE_LINKS = 4;
const MAX_TOTAL_INLINE_LINKS = 6;
const MIN_START_PLAIN_CHARS = 160;
const MIN_SPACING_PLAIN_CHARS = 340;

const FORBIDDEN_ANCESTORS = new Set([
  'a',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'code',
  'pre',
  'script',
  'style',
  'button',
  'figcaption',
  'th',
  'summary',
  'svg',
  'noscript',
]);

const ALLOWED_TEXT_CONTAINERS = new Set(['p', 'li']);

const VOID_HTML_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function phraseRegex(phrase: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}_-])${escapeRegExp(phrase)}(?![\\p{L}\\p{N}_-])`, 'iu');
}

function phrases(list: string[]): RegExp[] {
  return list.map(phraseRegex);
}

export const TIER_1_TARGETS: readonly PyramidTarget[] = [
  {
    href: '/brands',
    tier: 1,
    audience: 'brand',
    label: 'Für Marken · Kampagnen',
    title: 'Creator-Kampagne nach Views starten',
    description:
      'Lege Preis pro 1.000 Views und deine feste Budget-Obergrenze selbst fest – ohne Abo, 15 % Servicegebühr im Budget.',
    topicPatterns: [
      /\b(kampagne|brands?|marken?|paid ads|social ads|conversion|always-on|strategie|marketing-entscheider)\b/i,
    ],
    anchorPatterns: phrases([
      'View-Kampagnen',
      'UGC-Kampagnen',
      'UGC-Kampagne',
      'UGC-Marketing',
      'Paid Ads',
      'Social Ads',
      'User-Generated Content',
      'User Generated Content',
    ]),
  },
  {
    href: '/brands/ugc-creator-finden',
    tier: 1,
    audience: 'brand',
    label: 'Für Marken · Verzeichnis',
    title: 'UGC Creator im DACH-Verzeichnis finden',
    description:
      'Durchsuche über 830 echte DACH-Creator nach Nische, Plattform, Stadt und Format – mit Portfolio und Preisvorstellung.',
    topicPatterns: [
      /\b(creator finden|creator gesucht|casting|creator-pool|creator-verzeichnis|auswahl|kuratiert|filter|beauftragen|outreach|partner|management|portfolio-beispiele)\b/i,
    ],
    anchorPatterns: phrases([
      'UGC Creator finden',
      'UGC-Creator finden',
      'Creator finden',
      'Creator-Verzeichnis',
      'Creator-Pool',
      'Creator-Suche',
      'Creator-Auswahl',
      'passende Creator',
      'Content Creator beauftragen',
    ]),
  },
  {
    href: '/b2b',
    tier: 1,
    audience: 'brand',
    label: 'Für Marken · B2B LinkedIn',
    title: 'B2B LinkedIn Creator zum Festpreis buchen',
    description:
      'Erreiche Entscheider über Founder, Berater und Branchen-Experten auf LinkedIn – mit Entwurfs-Freigabe und Klick-Tracking.',
    topicPatterns: [
      /\b(b2b|linkedin|saas|corporate|revops|fintech|software-vergleich|tech-ugc)\b/i,
    ],
    anchorPatterns: phrases([
      'B2B LinkedIn Creator',
      'LinkedIn Creator',
      'B2B-Creator',
      'B2B-Marketing',
      'B2B-Bereich',
      'B2B-Käufer',
      'B2B-Entscheider',
      'B2B-Unternehmen',
      'B2B-Zielgruppe',
      'B2B',
    ]),
    minScore: 5,
  },
  {
    href: '/tiktok-shop-moderatoren',
    tier: 1,
    audience: 'brand',
    label: 'Für Marken · Live-Shopping',
    title: 'TikTok Shop Live-Moderatoren & Hosts buchen',
    description:
      'Finde kamerasichere Live-Hosts für Produkt-Livestreams, Flash-Deals und Wochen-Schichten – Remote oder im Studio.',
    topicPatterns: [
      /\b(tiktok\s*shop|live[-\s]?shopping|livestream|live[-\s]?host|tiktok-live|hybrid[-\s]?creator|tiktok|watchtime|hook-vorlagen)\b/i,
    ],
    anchorPatterns: phrases([
      'TikTok Shop Live-Moderator',
      'TikTok Shop',
      'Live-Shopping',
      'Livestreams',
      'Livestream',
      'TikTok-Live',
      'TikTok-Kampagnen',
      'TikTok-Videos',
      'TikTok-Content',
      'TikTok',
    ]),
    minScore: 4,
  },
  {
    href: '/preise',
    tier: 1,
    audience: 'both',
    label: 'Konditionen · 0 € Abo',
    title: 'Preise & Konditionen auf UGC VZ',
    description:
      'Kein Monatsabo: 15 % Servicegebühr transparent im Marken-Budget enthalten, 0 % Plattformgebühr für Creator.',
    topicPatterns: [
      /\b(video[- ]?preise|creator[- ]?preise|kosten-uebersicht|budget|roi|retainer|honorar|vergütung|upsell|konditionen|gebühr|was kostet)\b/i,
    ],
    anchorPatterns: phrases([
      'Servicegebühr',
      'Plattformgebühr',
      'Budget-Obergrenze',
      'Retainer-Modelle',
      'Retainer-Modell',
      'Retainer',
      'Preisstruktur',
      'Konditionen',
      'Vergütungsmodell',
      'Vergütung',
    ]),
    minScore: 4,
  },
  {
    href: '/creator',
    tier: 1,
    audience: 'creator',
    label: 'Für Creator · 0 % Gebühr',
    title: 'Kostenloses Creator-Profil anlegen',
    description:
      'Bewirb dich auf View-Kampagnen oder werde direkt von Marken gefunden – du behältst 100 % deiner Vergütung.',
    topicPatterns: [
      /\b(als creator|creator werden|creator-profil|verdienst|gehalt|portfolio|pitch|jobs|aufträge|anfragen|creator-erfahrungen)\b/i,
    ],
    anchorPatterns: phrases([
      'Creator-Profil',
      'UGC-Profil',
      'UGC Creator',
      'UGC-Creator',
      'Content Creator',
      'Creator-Konto',
    ]),
  },
] as const;

export const TIER_2_TARGETS: readonly PyramidTarget[] = [
  // Brand Commercial Hubs & Tools
  {
    href: '/brands/ugc-creator-preise',
    tier: 2,
    audience: 'both',
    label: 'Marktdaten · Preise',
    title: 'UGC Creator Preise in DACH im Überblick',
    description:
      'Aktuelle Preisspannen nach Format, Erfahrung, Zusatz-Hooks und Nutzungsrechten aus echten DACH-Profilen.',
    topicPatterns: [
      /\b(video[- ]?preise|creator[- ]?preise|preisvorstellung|honorar|marktpreis|verdienst|gehalt|kosten-uebersicht|was kostet|preise)\b/i,
    ],
    anchorPatterns: phrases([
      'UGC Video Preise',
      'UGC Creator Preise',
      'UGC-Preise',
      'Creator-Preise',
      'Preisvorstellungen',
      'Preisvorstellung',
      'Marktpreise',
      'Honorar',
      'Honorare',
      'Paketpreise',
    ]),
    minScore: 3,
  },
  {
    href: '/brands/ugc-kosten-rechner',
    tier: 2,
    audience: 'brand',
    label: 'Tool · Budget-Rechner',
    title: 'UGC Kosten Rechner: Budget & ROI planen',
    description:
      'Kalkuliere dein Kampagnenbudget für Einzelvideos, Hook-Varianten, Nutzungsrechte oder View-Kampagnen in Sekunden.',
    topicPatterns: [
      /\b(kosten|budget|roi|kennzahlen|kalkul|upsell|retainer|geld verbrennt)\b/i,
    ],
    anchorPatterns: phrases([
      'UGC Kosten Rechner',
      'Kostenkalkulation',
      'Budgetplanung',
      'Kampagnenbudget',
      'UGC-Budget',
      'Marketing-Budget',
      'Gesamtbudget',
      'Produktionskosten',
      'Video-Kosten',
      'ROI',
    ]),
    minScore: 5,
  },
  {
    href: '/brands/ugc-vertrag-vorlage',
    tier: 2,
    audience: 'both',
    label: 'Tool · Vertrag & Briefing',
    title: 'UGC Vertragsvorlage & Briefing-Generator',
    description:
      'Erstelle rechtssichere Vereinbarungen zu Deliverables, Nutzungsrechten (§ 31 UrhG), Korrekturen und Laufzeit.',
    topicPatterns: [
      /\b(vertrag|klausel|nutzungsrecht|buyout|briefing|dsgvo|recht|moderation|marke schützen|abnahme|inhaltsprufung|checkliste|workflow)\b/i,
    ],
    anchorPatterns: phrases([
      'UGC-Vertrag',
      'UGC Vertrag',
      'Vertragsvorlage',
      'Briefing-Vorlage',
      'Nutzungsrechte',
      'Nutzungsrechten',
      'Rechteklärung',
      'Buyout',
      '1-Seiten-Briefing',
      'UGC-Briefing',
    ]),
    minScore: 3,
  },
  {
    href: '/vergleich',
    tier: 2,
    audience: 'brand',
    label: 'Vergleich · Plattformen',
    title: 'UGC-Plattformen im Vergleich (DACH)',
    description:
      'Direkter Vergleich von UGC VZ mit Speekly, Influee, Stylink, Boksi & Co. – nach Kostenmodell, Abo und DACH-Fokus.',
    topicPatterns: [
      /\b(vergleich|plattformen|software|agentur oder plattform|alternative|speekly|influee|stylink|marktplatz|marktplätz|auswahl)\b/i,
    ],
    anchorPatterns: phrases([
      'UGC-Plattformen im Vergleich',
      'Plattform-Vergleich',
      'UGC-Plattformen',
      'UGC Plattformen',
      'Creator-Plattformen',
      'UGC-Software',
      'Marktplätze',
      'Marktplätzen',
    ]),
    minScore: 3,
  },
  {
    href: '/vergleich/speekly-alternative',
    tier: 2,
    audience: 'brand',
    label: 'Vergleich · Speekly',
    title: 'Speekly Alternative im Detailvergleich',
    description:
      'Wann sich ein Marktplatz mit Stückpreisen lohnt und wann View-Kampagnen oder Direktkontakt ohne Abo besser passen.',
    topicPatterns: [/\b(speekly|plattformen-vergleich|software-vergleich|agentur-oder-plattform)\b/i],
    anchorPatterns: phrases(['Speekly']),
    minScore: 4,
  },
  {
    href: '/vergleich/influee-alternative',
    tier: 2,
    audience: 'brand',
    label: 'Vergleich · Influee',
    title: 'Influee Alternative für den DACH-Raum',
    description:
      'Abo-Modell vs. 0 € Monatsgebühr: Vergleich von DACH-Creator-Dichte, Preisen und Nutzungsrechten.',
    topicPatterns: [/\b(influee|plattformen-vergleich|software-vergleich)\b/i],
    anchorPatterns: phrases(['Influee']),
    minScore: 4,
  },
  {
    href: '/vergleich/stylink-ugc-alternative',
    tier: 2,
    audience: 'brand',
    label: 'Vergleich · Stylink',
    title: 'Stylink UGC Alternative im Vergleich',
    description:
      'Unterschiede bei Creator-Auswahl, Abrechnung und DACH-Skalierung transparent gegenübergestellt.',
    topicPatterns: [/\b(stylink|plattformen-vergleich)\b/i],
    anchorPatterns: phrases(['Stylink']),
    minScore: 4,
  },
  {
    href: '/brands/ugc-plattform-deutschland',
    tier: 2,
    audience: 'brand',
    label: 'Marktplatz · DACH',
    title: 'UGC-Plattform für Deutschland, Österreich & Schweiz',
    description:
      'Worauf es bei einer DACH-Plattform ankommt: echte Muttersprachler, transparente Gebühren und schnelle Umsetzung.',
    topicPatterns: [
      /\b(plattform-deutschland|ugc-plattform|creator-plattform|deutschland|dach|system|automation|workflow|launch|setup)\b/i,
    ],
    anchorPatterns: phrases([
      'UGC-Plattform Deutschland',
      'UGC Plattform Deutschland',
      'UGC-Plattform',
      'Creator-Plattform',
      'DACH-Raum',
    ]),
    minScore: 3,
  },
  {
    href: '/brands/ugc-creator-deutschland',
    tier: 2,
    audience: 'both',
    label: 'Verzeichnis · Deutschland',
    title: 'UGC Creator in Deutschland nach Branche',
    description:
      'Überblick über deutschsprachige Creator, gefragte Branchen, regionale Schwerpunkte und direkte Buchungswege.',
    topicPatterns: [
      /\b(creator-deutschland|deutschland|branchen|lokale|dach|region|muttersprach)\b/i,
    ],
    anchorPatterns: phrases([
      'UGC Creator Deutschland',
      'UGC-Creator in Deutschland',
      'deutschsprachige Creator',
      'deutsche Creator',
      'DACH-Markt',
    ]),
    minScore: 4,
  },
  {
    href: '/brands/ugc-agentur-berlin',
    tier: 2,
    audience: 'brand',
    label: 'Regional · Berlin',
    title: 'UGC Agentur Berlin oder Creator direkt buchen?',
    description:
      'Vergleiche Self-Serve über das Berliner UGC VZ Verzeichnis mit betreutem Kampagnen-Support durch famefact.',
    topicPatterns: [/\b(ugc-agentur-berlin|ugc-berlin|ugc-agentur|ads-agentur|agentur-oder-plattform|lokale)\b/i],
    anchorPatterns: phrases([
      'UGC Agentur Berlin',
      'UGC-Agentur Berlin',
      'Agentur in Berlin',
      'UGC-Ads-Agentur',
      'UGC-Agentur',
      'UGC Agentur',
    ]),
    minScore: 5,
  },
  {
    href: '/brands/ugc-agentur-hamburg',
    tier: 2,
    audience: 'brand',
    label: 'Regional · Hamburg',
    title: 'UGC Agentur Hamburg & Creator-Matching',
    description:
      'Schnell passende Creator für Hamburger Marken und Norddeutschland finden – ohne Agentur-Retainer.',
    topicPatterns: [/\b(ugc-agentur-hamburg|agentur.*hamburg|norddeutschland)\b/i],
    anchorPatterns: phrases(['UGC Agentur Hamburg', 'UGC-Agentur Hamburg']),
    minScore: 6,
  },
  {
    href: '/brands/ugc-agentur-muenchen',
    tier: 2,
    audience: 'brand',
    label: 'Regional · München',
    title: 'UGC Agentur München & Creator-Plattform',
    description:
      'Für Münchner Marken und DTC-Teams: Creator direkt anfragen oder View-Kampagne mit Budget-Deckel starten.',
    topicPatterns: [/\b(ugc-agentur-muenchen|agentur.*münchen|bayern)\b/i],
    anchorPatterns: phrases(['UGC Agentur München', 'UGC-Agentur München']),
    minScore: 6,
  },

  // Brand Niche Hubs (exact canonical paths from app/lib/niche-index.ts)
  {
    href: '/brands/ugc-creator-beauty',
    tier: 2,
    audience: 'brand',
    label: 'Branche · Beauty',
    title: 'Beauty & Hautpflege UGC Creator finden',
    description:
      'Authentische Routinen, Vorher-Nachher-Tests und Skincare-Demos von DACH-Beauty-Creatorn mit Portfolio.',
    topicPatterns: [/\b(beauty|skincare|hautpflege|kosmetik|make-?up|pflegeprodukt)\b/i],
    anchorPatterns: phrases([
      'Beauty-UGC',
      'UGC Beauty',
      'Beauty-Marketing',
      'Beauty-Kampagne',
      'Beauty-Marken',
      'Hautpflege',
      'Skincare',
      'Kosmetik',
    ]),
    minScore: 5,
  },
  {
    href: '/brands/ugc-creator/food',
    tier: 2,
    audience: 'brand',
    label: 'Branche · Food',
    title: 'Food & Rezepte UGC Creator finden',
    description:
      'Appetitliche Rezeptvideos, Taste-Tests und Alltags-Clips für Lebensmittel-, Getränke- und Supplement-Marken.',
    topicPatterns: [/\b(food|rezept|lebensmittel|getränk|kochen|ernährung|taste-?test|snack)\b/i],
    anchorPatterns: phrases([
      'Food-UGC',
      'UGC Food',
      'Food-Marketing',
      'Rezeptvideos',
      'Lebensmittel',
      'Getränke',
    ]),
    minScore: 5,
  },
  {
    href: '/brands/ugc-creator/mode-fashion',
    tier: 2,
    audience: 'brand',
    label: 'Branche · Fashion',
    title: 'Mode & Fashion UGC Creator finden',
    description:
      'Try-On-Hauls, Passform-Checks und Styling-Videos, die Retouren senken und Kaufzweifel abbauen.',
    topicPatterns: [/\b(fashion|try-on|outfit|kleidung|bekleidung|streetwear|schmuck|accessoires)\b/i],
    anchorPatterns: phrases([
      'Mode-UGC',
      'UGC Fashion',
      'Fashion-Marken',
      'Try-On',
      'Outfit-Videos',
      'Kleidung',
      'Fashion',
    ]),
    minScore: 5,
  },
  {
    href: '/brands/ugc-creator/app-demo',
    tier: 2,
    audience: 'brand',
    label: 'Branche · Tech & Apps',
    title: 'App-Demo & Tech UGC Creator finden',
    description:
      'Screen-Recordings, 20-Sekunden-Produktdemos und verständliche Erklärclips für Apps, SaaS und Gadgets.',
    topicPatterns: [/\b(tech-ugc|tech ugc|app-demo|software|saas|digitalprodukt|gadgets?|erklärvideo)\b/i],
    anchorPatterns: phrases([
      'Tech UGC',
      'Tech-UGC',
      'App-Demos',
      'App-Demo',
      'Screen-Recording',
      'SaaS-Lösung',
      'Erklärvideos',
      'SaaS',
    ]),
    minScore: 5,
  },
  {
    href: '/brands/ugc-creator/finanzen-talking-head',
    tier: 2,
    audience: 'brand',
    label: 'Branche · Finanzen & Talking-Head',
    title: 'Finanzen & Talking-Head Creator finden',
    description:
      'Glaubwürdige Talking-Head-Videos für erklärungsbedürftige FinTech-, Versicherungs- und Beratungsprodukte.',
    topicPatterns: [/\b(finanzen|fintech|talking-head|versicherung|b2b|seriös)\b/i],
    anchorPatterns: phrases(['Talking-Head', 'FinTech', 'Finanzen']),
    minScore: 6,
  },
  {
    href: '/brands/ugc-creator/fitness-wellness',
    tier: 2,
    audience: 'brand',
    label: 'Branche · Fitness',
    title: 'Fitness & Wellness UGC Creator finden',
    description:
      'Trainingsroutinen, Supplements und Wellness-Alltag von glaubwürdigen Sport- und Gesundheits-Creatorn.',
    topicPatterns: [/\b(fitness|wellness|supplements?|sport|gesundheit)\b/i],
    anchorPatterns: phrases(['Fitness', 'Wellness', 'Supplements']),
    minScore: 6,
  },
  {
    href: '/brands/ugc-creator/home-interior',
    tier: 2,
    audience: 'brand',
    label: 'Branche · Home & Interior',
    title: 'Home & Interior UGC Creator finden',
    description:
      'Wohn-Demos, Einrichtungsideen und Vorher-Nachher-Clips aus echten Wohnungen statt sterilen Studios.',
    topicPatterns: [/\b(home|interior|möbel|einrichtung|haushalt|wohnen)\b/i],
    anchorPatterns: phrases(['Home & Interior', 'Haushalt', 'Einrichtung']),
    minScore: 6,
  },
  {
    href: '/brands/ugc-creator/mama-familie',
    tier: 2,
    audience: 'brand',
    label: 'Branche · Familie',
    title: 'Mama & Familie UGC Creator finden',
    description:
      'Echte Alltags-Tests für Baby-, Kinder- und Familienprodukte von Eltern aus Deutschland, Österreich und der Schweiz.',
    topicPatterns: [/\b(mama|familie|kinder|eltern|baby)\b/i],
    anchorPatterns: phrases(['Familie', 'Eltern']),
    minScore: 6,
  },
  {
    href: '/brands/ugc-creator/hunde-haustiere',
    tier: 2,
    audience: 'brand',
    label: 'Branche · Haustiere',
    title: 'Hunde & Haustiere UGC Creator finden',
    description:
      'Alltagsnahe Futter-, Spielzeug- und Pflegevideos mit echten Hunden und Katzen.',
    topicPatterns: [/\b(hund|hunde|katze|haustier|pet)\b/i],
    anchorPatterns: phrases(['Haustiere', 'Hunde']),
    minScore: 6,
  },
  {
    href: '/brands/ugc-creator/maenner-grooming',
    tier: 2,
    audience: 'brand',
    label: 'Branche · Männer & Grooming',
    title: 'Männer & Grooming UGC Creator finden',
    description:
      'Authentische Rasur-, Bartpflege- und Männer-Lifestyle-Clips für Paid Ads und Produktseiten.',
    topicPatterns: [/\b(grooming|bartpflege|rasur|männerpflege)\b/i],
    anchorPatterns: phrases(['Grooming', 'Bartpflege']),
    minScore: 6,
  },
  {
    href: '/brands/ugc-creator/reisen-outdoor',
    tier: 2,
    audience: 'brand',
    label: 'Branche · Reisen & Outdoor',
    title: 'Reisen & Outdoor UGC Creator finden',
    description:
      'Praxistests unterwegs für Outdoor-Equipment, Camping, Reise-Zubehör und Hotels.',
    topicPatterns: [/\b(outdoor|camping|reisen|travel|wandern)\b/i],
    anchorPatterns: phrases(['Outdoor', 'Camping', 'Reisen']),
    minScore: 6,
  },

  // Creator Supply Hubs
  {
    href: '/creator/ugc-creator-werden',
    tier: 2,
    audience: 'creator',
    label: 'Für Creator · Einstieg',
    title: 'UGC Creator werden: Schritt-für-Schritt-Guide',
    description:
      'Alles zu Portfolio, Equipment, ersten Arbeitsproben, Preisen und Anmeldung – bei 0 % Plattformgebühr.',
    topicPatterns: [
      /\b(creator werden|einstieg|anfänger|portfolio|skills|fahrplan|30-tage|arbeitsproben|verzeichnis|profil)\b/i,
    ],
    anchorPatterns: phrases([
      'UGC Creator werden',
      'UGC-Creator werden',
      'Content Creator werden',
      'UGC-Portfolio',
      'Portfolio erstellen',
      'Arbeitsproben',
    ]),
    minScore: 3,
  },
  {
    href: '/creator/ugc-creator-jobs',
    tier: 2,
    audience: 'creator',
    label: 'Für Creator · Aufträge',
    title: 'UGC Creator Jobs & bezahlte Aufträge',
    description:
      'Wie Creator im DACH-Raum an laufende Marken-Aufträge, View-Kampagnen und Retainer ohne Gebührenabzug kommen.',
    topicPatterns: [
      /\b(jobs|aufträge|auftraege|verdienst|gehalt|pitch|outreach|upsell|anfragen|erfahrungen|retainer|bestzahlend)\b/i,
    ],
    anchorPatterns: phrases([
      'UGC Creator Jobs',
      'UGC-Jobs',
      'bezahlte Aufträge',
      'Aufträge',
      'UGC-Pitch',
      'Pitches',
      'Outreach',
      'Verdienst',
      'Anfragen',
    ]),
    minScore: 3,
  },
  {
    href: '/creator/tiktok-shop-moderator',
    tier: 2,
    audience: 'creator',
    label: 'Für Creator · Live-Host',
    title: 'TikTok Shop Live-Moderator werden (Remote & Studio)',
    description:
      'Verdiene 25–75 €/Std. oder Fixum + GMV-Bonus als TikTok Shop Live-Host – auch ohne große eigene Followerzahl.',
    topicPatterns: [
      /\b(tiktok\s*shop|live-?host|live-?moderator|livestream|tiktok|verdienst|gehalt|jobs|hybrid|retainer|upsell|bestzahlend)\b/i,
    ],
    anchorPatterns: phrases([
      'TikTok Shop Moderator',
      'Live-Moderator',
      'Live-Host',
      'Livestreams',
      'TikTok-Videos',
      'TikTok-Content',
      'TikTok',
    ]),
    minScore: 3,
  },
] as const;

export const ALL_PYRAMID_TARGETS: readonly PyramidTarget[] = [...TIER_1_TARGETS, ...TIER_2_TARGETS];

export function stripHtmlToPlainText(html: string): string {
  return html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/?(?:a|strong|em|b|i|span|mark|small|u|s|sub|sup)\b[^>]*>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeInternalHref(rawHref: string): string | null {
  const trimmed = rawHref.trim();
  if (!trimmed || trimmed.startsWith('mailto:') || trimmed.startsWith('tel:') || trimmed.startsWith('#')) {
    return null;
  }
  let path = trimmed;
  if (/^https?:\/\//i.test(path)) {
    try {
      const parsed = new URL(path);
      if (!/^(www\.)?ugc-vz\.de$/i.test(parsed.hostname)) return null;
      path = parsed.pathname;
    } catch {
      return null;
    }
  } else if (!path.startsWith('/')) {
    return null;
  }
  path = path.split('#')[0].split('?')[0];
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
  return path || '/';
}

export function extractExistingInternalHrefs(html: string): string[] {
  const found = new Set<string>();
  const rx = /<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  let match: RegExpExecArray | null;
  while ((match = rx.exec(html)) !== null) {
    const normalized = normalizeInternalHref(match[1] ?? match[2] ?? '');
    if (normalized) found.add(normalized);
  }
  return [...found];
}

function countPatternHits(text: string, patterns: RegExp[], cap = 6): number {
  let total = 0;
  for (const pattern of patterns) {
    const globalFlags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
    const g = new RegExp(pattern.source, globalFlags);
    let m: RegExpExecArray | null;
    while ((m = g.exec(text)) !== null) {
      total += 1;
      if (total >= cap) return cap;
      if (m[0].length === 0) g.lastIndex += 1;
    }
  }
  return total;
}

function scoreTargetForArticle(
  target: PyramidTarget,
  input: { slug: string; title: string; excerpt: string; plainText: string; audience: Audience },
): number {
  const slugHits = countPatternHits(input.slug.replace(/-/g, ' '), target.topicPatterns, 3);
  const titleHits = countPatternHits(input.title, target.topicPatterns, 3);
  const excerptHits = countPatternHits(input.excerpt, target.topicPatterns, 3);
  const bodyHits = countPatternHits(input.plainText, target.topicPatterns, 8);

  let score = slugHits * 6 + titleHits * 5 + excerptHits * 3 + Math.min(bodyHits, 6);

  // Strikte Audience-Trennung: Reine Marken-Guides verlinken keine reinen Creator-Hubs und umgekehrt.
  if (input.audience === 'creator' && target.audience === 'brand') return -999;
  if (input.audience === 'brand' && target.audience === 'creator') return -999;

  // Audience-Feingewichtung
  if (input.audience === 'creator' && target.audience === 'creator') score += 5;
  else if (input.audience === 'brand' && target.audience === 'brand') score += 3;
  else if (input.audience === 'both' && target.audience === 'both') score += 2;

  // Inhaltliche Schutzregel: "UGC-Moderation" (Kommentar-/Inhaltspruefung) ist kein TikTok Shop Live-Hosting!
  if (
    (target.href === '/tiktok-shop-moderatoren' || target.href === '/creator/tiktok-shop-moderator') &&
    /ugc-moderation|inhaltsprufung/.test(input.slug)
  ) {
    score -= 20;
  }

  return score;
}

/**
 * Berechnet fuer jeden Tier-3-Wissen-Artikel seinen deterministischen Upward-Link-Plan:
 * - 1 primaere Tier-1 Money Page
 * - optional 1 sekundaere Tier-1 Money Page (fuer Fliesstext-Diversitaet)
 * - 2 thematisch passende Tier-2 Commercial Hubs / Tools / Nischen
 */
export function selectArticlePyramidPlan(input: {
  slug: string;
  title: string;
  excerpt: string;
  contentHtml: string;
}): ArticlePyramidPlan {
  const audience = getArticleAudience(input.slug);
  const plainText = stripHtmlToPlainText(input.contentHtml);
  const ctx = { slug: input.slug, title: input.title, excerpt: input.excerpt, plainText, audience };

  const scoredTier1 = TIER_1_TARGETS.map((target) => ({
    target,
    score: scoreTargetForArticle(target, ctx),
  }))
    .filter(({ target, score }) => score >= (target.minScore ?? -99))
    .sort((a, b) => b.score - a.score);

  const defaultTier1Href = audience === 'creator' ? '/creator' : '/brands';
  const defaultTier1 = TIER_1_TARGETS.find((t) => t.href === defaultTier1Href)!;

  const primaryTier1 =
    scoredTier1[0] && scoredTier1[0].score >= 3 ? scoredTier1[0].target : defaultTier1;

  const secondaryTier1 =
    scoredTier1.find((entry) => entry.target.href !== primaryTier1.href && entry.score >= 5)?.target ||
    (primaryTier1.href !== defaultTier1.href ? defaultTier1 : null);

  const scoredTier2 = TIER_2_TARGETS.map((target) => ({
    target,
    score: scoreTargetForArticle(target, ctx),
  }))
    .filter(({ target, score }) => score >= (target.minScore ?? 2))
    .sort((a, b) => b.score - a.score);

  const tier2Hubs: PyramidTarget[] = [];
  for (const entry of scoredTier2) {
    if (tier2Hubs.length >= 2) break;
    if (!tier2Hubs.some((existing) => existing.href === entry.target.href)) {
      tier2Hubs.push(entry.target);
    }
  }

  // Fallback-Garantie: Jeder Artikel bekommt genau 2 passende Tier-2-Hubs
  const fallbackHrefs =
    audience === 'creator'
      ? ['/creator/ugc-creator-jobs', '/creator/ugc-creator-werden', '/creator/tiktok-shop-moderator']
      : ['/brands/ugc-kosten-rechner', '/brands/ugc-vertrag-vorlage', '/vergleich'];

  for (const href of fallbackHrefs) {
    if (tier2Hubs.length >= 2) break;
    const found = TIER_2_TARGETS.find((t) => t.href === href);
    if (found && !tier2Hubs.some((existing) => existing.href === found.href)) {
      tier2Hubs.push(found);
    }
  }

  return {
    slug: input.slug,
    audience,
    primaryTier1,
    secondaryTier1,
    tier2Hubs,
  };
}

/**
 * Extrahiert 1-2 spezifische Mehrwort-Ankerphrasen aus einem verwandten Tier-3-Artikel
 * fuer optionale horizontale Cluster-Links im Fliesstext.
 */
function buildHorizontalAnchors(related: ContentPostSummary): RegExp[] {
  const titleHead = related.title.split(':')[0].trim();
  const candidates: string[] = [];

  if (titleHead.length >= 10 && titleHead.length <= 42 && titleHead.includes(' ')) {
    candidates.push(titleHead);
  }

  const knownClusterPhrases: Array<[RegExp, string[]]> = [
    [/always-on/i, ['Always-On Content', 'Always On Content']],
    [/kaufhemmnis/i, ['Kaufhemmnisse', 'Kaufhemmnissen']],
    [/hook-vorlagen/i, ['Hook-Vorlagen', 'starke Hooks']],
    [/1-seiten-briefing|ugc-briefing/i, ['1-Seiten-Briefing', 'UGC-Briefing']],
    [/dsgvo/i, ['DSGVO-Konformität', 'DSGVO']],
    [/casting-fehler/i, ['Casting-Fehler', 'Creator-Casting']],
    [/outreach/i, ['Creator-Outreach', 'Outreach']],
    [/retainer/i, ['Retainer-Modelle', 'Retainer-Kooperationen']],
    [/portfolio/i, ['UGC-Portfolio', 'Creator-Portfolio']],
    [/pitch/i, ['UGC-Pitch', 'Creator-Pitches']],
    [/roi-messen/i, ['UGC-ROI', 'UGC ROI']],
    [/vertrag/i, ['UGC-Vertrag', 'Schutz-Klauseln']],
    [/moderation/i, ['UGC-Moderation']],
    [/hybrid-creators/i, ['Hybrid Creators', 'Hybrid-Creator']],
    [/upsell/i, ['UGC-Upsells', 'Upsells']],
  ];

  for (const [slugRx, anchorList] of knownClusterPhrases) {
    if (slugRx.test(related.slug)) {
      candidates.push(...anchorList);
    }
  }

  return [...new Set(candidates)].map(phraseRegex);
}

interface InlineCandidate {
  href: string;
  tier: LinkTier;
  anchorPatterns: RegExp[];
}

function findEntitySpans(text: string): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  const rx = /&(?:#\d+|#x[0-9a-f]+|[a-z][a-z0-9]+);/gi;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(text)) !== null) {
    spans.push([m.index, m.index + m[0].length]);
  }
  return spans;
}

function overlapsEntity(start: number, end: number, spans: Array<[number, number]>): boolean {
  for (const [s, e] of spans) {
    if (start < e && end > s) return true;
  }
  return false;
}

/**
 * Injiziert deterministische, kontextuelle Tier-2-, Tier-1- und optionale Tier-3-Links
 * direkt in sichere Fliesstext-Knoten (<p>, <li>) eines Wissen-Artikels.
 *
 * Garantien:
 * - Veraendert niemals den sichtbaren Klartext (nur Hinzufuegen von <a>-Tags um bestehende Phrasen).
 * - Injiziert niemals innerhalb von <a>, <h1>-<h6>, <code>, <pre>, <script>, <style>, <button>, <th>.
 * - Verhindert Duplikate gegen bereits bestehende Links im Artikel sowie Self-Links.
 * - Haelt Mindestabstand (340 Zeichen) und Link-Budget (max. 4 injizierte Links) strikt ein.
 */
export function injectTieredInternalLinks(input: {
  slug: string;
  title: string;
  excerpt: string;
  contentHtml: string;
  relatedPosts?: ContentPostSummary[];
}): { plan: ArticlePyramidPlan; result: LinkInjectionResult } {
  const plan = selectArticlePyramidPlan(input);
  const existingInternalTargets = extractExistingInternalHrefs(input.contentHtml);
  const usedTargets = new Set<string>(existingInternalTargets);
  usedTargets.add(`/wissen/${input.slug}`);

  const remainingBudget = Math.max(
    0,
    Math.min(MAX_INJECTED_INLINE_LINKS, MAX_TOTAL_INLINE_LINKS - existingInternalTargets.length),
  );

  if (remainingBudget === 0) {
    return {
      plan,
      result: {
        html: input.contentHtml,
        injected: [],
        existingInternalTargets,
      },
    };
  }

  // Priorisierte Kandidatenliste: Tier 2 (bis 2) -> Tier 1 (bis 2) -> Tier 3 horizontal (max 1)
  const orderedCandidates: InlineCandidate[] = [];
  for (const t2 of plan.tier2Hubs) {
    if (!usedTargets.has(t2.href)) {
      orderedCandidates.push({ href: t2.href, tier: 2, anchorPatterns: t2.anchorPatterns });
    }
  }
  if (!usedTargets.has(plan.primaryTier1.href)) {
    orderedCandidates.push({
      href: plan.primaryTier1.href,
      tier: 1,
      anchorPatterns: plan.primaryTier1.anchorPatterns,
    });
  }
  if (plan.secondaryTier1 && !usedTargets.has(plan.secondaryTier1.href)) {
    orderedCandidates.push({
      href: plan.secondaryTier1.href,
      tier: 1,
      anchorPatterns: plan.secondaryTier1.anchorPatterns,
    });
  }
  // Falls eine der Top-Tier-2-Seiten kein direktes Ankerwort im Artikel hat, 1 weitere passende Tier-2-Option als Backup
  const audience = plan.audience;
  const plainText = stripHtmlToPlainText(input.contentHtml);
  const backupTier2 = TIER_2_TARGETS.map((target) => ({
    target,
    score: scoreTargetForArticle(target, {
      slug: input.slug,
      title: input.title,
      excerpt: input.excerpt,
      plainText,
      audience,
    }),
  }))
    .filter(
      ({ target, score }) =>
        score >= (target.minScore ?? 3) &&
        !usedTargets.has(target.href) &&
        !orderedCandidates.some((c) => c.href === target.href),
    )
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);

  for (const { target } of backupTier2) {
    orderedCandidates.push({ href: target.href, tier: 2, anchorPatterns: target.anchorPatterns });
  }

  // Maximal 1 horizontaler Tier-3-Cluster-Link als letzte Prioritaet
  const related = input.relatedPosts || [];
  for (const rel of related.slice(0, 2)) {
    const relHref = `/wissen/${rel.slug}`;
    if (usedTargets.has(relHref)) continue;
    const anchors = buildHorizontalAnchors(rel);
    if (anchors.length > 0) {
      orderedCandidates.push({ href: relHref, tier: 3, anchorPatterns: anchors });
    }
  }

  // HTML-Tokenizer: trennt Tags (<...>) von Textknoten und fuehrt sicheren Tag-Stack
  const tokens = input.contentHtml.split(/(<[^>]+>)/g);
  const stack: string[] = [];
  const injected: InjectedLinkRecord[] = [];
  const usedAnchorsLower = new Set<string>();
  const tierCounts: Record<LinkTier, number> = { 1: 0, 2: 0, 3: 0 };
  const tierCaps: Record<LinkTier, number> = { 1: 2, 2: 2, 3: 1 };

  let plainOffset = 0;
  let lastInjectedPlainOffset = -MIN_SPACING_PLAIN_CHARS;

  const outputTokens = tokens.map((token) => {
    if (!token) return token;

    if (token.startsWith('<') && token.endsWith('>')) {
      const tagMatch = /^<\s*(\/)?\s*([a-zA-Z0-9-]+)/.exec(token);
      if (tagMatch) {
        const isClosing = Boolean(tagMatch[1]);
        const tagName = tagMatch[2].toLowerCase();
        const isSelfClosing = /\/\s*>$/.test(token) || VOID_HTML_TAGS.has(tagName);

        if (isClosing) {
          for (let i = stack.length - 1; i >= 0; i -= 1) {
            if (stack[i] === tagName) {
              stack.splice(i);
              break;
            }
          }
        } else if (!isSelfClosing) {
          stack.push(tagName);
        }
      }
      return token;
    }

    const tokenPlainStart = plainOffset;
    plainOffset += token.length;

    if (injected.length >= remainingBudget) return token;
    if (token.trim().length < 4) return token;

    const inForbidden = stack.some((tag) => FORBIDDEN_ANCESTORS.has(tag));
    const inAllowedContainer = stack.some((tag) => ALLOWED_TEXT_CONTAINERS.has(tag));
    if (inForbidden || !inAllowedContainer) return token;

    if (tokenPlainStart + token.length < MIN_START_PLAIN_CHARS) return token;
    if (tokenPlainStart - lastInjectedPlainOffset < MIN_SPACING_PLAIN_CHARS) return token;

    const entitySpans = findEntitySpans(token);

    for (const candidate of orderedCandidates) {
      if (usedTargets.has(candidate.href)) continue;
      if (tierCounts[candidate.tier] >= tierCaps[candidate.tier]) continue;

      for (const pattern of candidate.anchorPatterns) {
        const match = pattern.exec(token);
        if (!match || match.index === undefined) continue;
        const matchStart = match.index;
        const matchText = match[0];
        const matchEnd = matchStart + matchText.length;

        if (tokenPlainStart + matchStart < MIN_START_PLAIN_CHARS) continue;
        if (overlapsEntity(matchStart, matchEnd, entitySpans)) continue;
        if (usedAnchorsLower.has(matchText.toLowerCase())) continue;

        usedTargets.add(candidate.href);
        usedAnchorsLower.add(matchText.toLowerCase());
        tierCounts[candidate.tier] += 1;
        lastInjectedPlainOffset = tokenPlainStart + matchStart;

        injected.push({
          href: candidate.href,
          tier: candidate.tier,
          anchorText: matchText,
          offset: tokenPlainStart + matchStart,
        });

        const anchorHtml = `<a href="${candidate.href}" class="font-medium text-[#06458F] underline decoration-[#06458F]/40 underline-offset-4 transition-colors hover:text-[#053673] hover:decoration-[#06458F]" data-link-tier="${candidate.tier}">${matchText}</a>`;
        return `${token.slice(0, matchStart)}${anchorHtml}${token.slice(matchEnd)}`;
      }
    }

    return token;
  });

  return {
    plan,
    result: {
      html: outputTokens.join(''),
      injected,
      existingInternalTargets,
    },
  };
}
