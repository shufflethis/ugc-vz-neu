/**
 * Sichere Brand-Logo-Aufbereitung fuer Kampagnen-Karten, Admin-Uebersicht und Creator-Board.
 * Prioritaet:
 * 1. Explizit hinterlegte Logo-URL (https:// oder lokaler /brand/-Pfad)
 * 2. Domain-Favicon aus Website / Ziel-URL (oder passender Marken-E-Mail-Domain)
 * 3. Initialen-Monogramm im UGC VZ CI (#06458F + #F2072A)
 */

const FREEMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'gmx.de',
  'gmx.net',
  'gmx.at',
  'gmx.ch',
  'web.de',
  't-online.de',
  'outlook.com',
  'outlook.de',
  'hotmail.com',
  'hotmail.de',
  'live.com',
  'live.de',
  'icloud.com',
  'me.com',
  'yahoo.com',
  'yahoo.de',
  'proton.me',
  'protonmail.com',
  'posteo.de',
  'mailbox.org',
  'freenet.de',
  'aol.com',
]);

export function sanitizeBrandLogoUrl(raw: unknown): string {
  const value = String(raw || '').trim();
  if (!value || value.length > 500) return '';
  if (value.startsWith('/brand/') || value.startsWith('/images/')) {
    return value;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function extractDomainFromUrl(raw: string | null | undefined): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const host = new URL(candidate).hostname.toLowerCase().replace(/^www\./, '');
    if (!host || !host.includes('.') || host === 'localhost' || host.endsWith('.invalid')) {
      return null;
    }
    return host;
  } catch {
    return null;
  }
}

export function extractBrandDomain(input: {
  brandName?: string | null;
  website?: string | null;
  targetUrl?: string | null;
  email?: string | null;
}): string | null {
  const fromWebsite = extractDomainFromUrl(input.website);
  if (fromWebsite) return fromWebsite;

  const fromTarget = extractDomainFromUrl(input.targetUrl);
  if (fromTarget) return fromTarget;

  // E-Mail-Domain nur nutzen, wenn sie kein Freemail ist und zum Markennamen passt
  // (verhindert z. B., dass eine Agentur-Mail wie famefact.com fuer eine Kundenkampagne wie Nebelkind gezogen wird).
  const email = String(input.email || '').trim().toLowerCase();
  const atIdx = email.indexOf('@');
  if (atIdx > 0) {
    const domain = email.slice(atIdx + 1).replace(/^www\./, '');
    if (domain && domain.includes('.') && !FREEMAIL_DOMAINS.has(domain) && !domain.endsWith('.test') && !domain.endsWith('.invalid')) {
      const brandSlug = String(input.brandName || '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
      const domainRoot = domain.split('.')[0].replace(/[^a-z0-9]/g, '');
      if (!brandSlug || (domainRoot.length >= 3 && (brandSlug.includes(domainRoot) || domainRoot.includes(brandSlug)))) {
        return domain;
      }
    }
  }

  return null;
}

export function getBrandInitials(name: string | null | undefined): string {
  const cleaned = String(name || '')
    .replace(/\b(gmbh|ug|ag|kg|ohg|gbr|ltd|inc|llc|co\.?)\b/gi, '')
    .trim();
  if (!cleaned) return 'VZ';
  const words = cleaned.split(/[\s\-_/]+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function resolveBrandLogoDisplay(input: {
  brandName?: string | null;
  logoUrl?: string | null;
  website?: string | null;
  targetUrl?: string | null;
  email?: string | null;
}): { imageUrl: string | null; initials: string; isExplicitLogo: boolean } {
  const explicit = sanitizeBrandLogoUrl(input.logoUrl);
  const initials = getBrandInitials(input.brandName);
  if (explicit) {
    return { imageUrl: explicit, initials, isExplicitLogo: true };
  }
  const domain = extractBrandDomain(input);
  if (domain) {
    return {
      imageUrl: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`,
      initials,
      isExplicitLogo: false,
    };
  }
  return { imageUrl: null, initials, isExplicitLogo: false };
}
