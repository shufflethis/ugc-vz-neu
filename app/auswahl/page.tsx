// Teilbare Creator-Auswahl: /auswahl?ids=UGC-…,UGC-… zeigt die oeffentlichen
// Profile (nie Kontaktdaten). Fuer Agenturen/Teams, die eine Auswahl an den
// Kunden weitergeben, und als Profil-Link in der Brand-Mail.
import { Metadata } from 'next';
import Link from 'next/link';
import { getCreator } from '@/app/lib/agent-gateway';
import { MAX_CREATORS_PER_REQUEST } from '@/app/lib/lead-limits';
import {
  cleanCreatorCity,
  extractCardTags,
  extractPlatformReaches,
  normalizeCreatorDisplayName,
  normalizeCreatorPrice,
} from '@/app/lib/creator-public';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Creator-Auswahl | UGC VZ',
  robots: { index: false, follow: false },
};

const ID_RE = /^UGC-[A-F0-9]{10}$/;
const link = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`);

export default async function SelectionPage({ searchParams }: { searchParams?: { ids?: string } }) {
  const ids = [...new Set((searchParams?.ids || '').split(',').map((id) => id.trim().toUpperCase()).filter((id) => ID_RE.test(id)))]
    .slice(0, MAX_CREATORS_PER_REQUEST);
  const creators = (await Promise.all(ids.map((id) => getCreator(id).catch(() => null)))).filter(Boolean) as Awaited<ReturnType<typeof getCreator>>[];

  return (
    <div className="px-4 sm:px-8 md:px-16 lg:px-24 pb-24 bg-white text-ink">
      <div className="max-w-3xl mx-auto py-14">
        <p className="text-sm font-bold uppercase tracking-[0.15em] text-geo-violet">Creator-Auswahl</p>
        <h1 className="mt-3 text-4xl font-bold">{creators.length ? `${creators.length} ausgewählte UGC Creator` : 'Keine Creator gefunden'}</h1>
        <p className="mt-4 leading-7 text-ink-soft">
          Öffentliche Profile mit Preisvorstellung, Social-Links und Portfolio. Anfragen und Kampagnen startest du direkt über{' '}
          <a className="font-semibold text-geo-violet underline" href="https://ugc-vz.de/brands">UGC VZ</a>.
        </p>
        <div className="mt-8 space-y-5">
          {creators.map((c) => {
            const displayName = normalizeCreatorDisplayName({
              displayName: c.display_name,
              stageName: (c as { stage_name?: string | null }).stage_name,
              socials: c.socials,
            });
            const displayCity = cleanCreatorCity(c.city);
            const tags = extractCardTags({ categories: c.categories, topics: c.topics, max: 3 });
            const reachSummary = extractPlatformReaches({
              reachText: c.reach_text,
              socials: c.socials,
            });
            const price = normalizeCreatorPrice(c.rate_text);
            return (
              <article key={c.public_id} className="rounded-3xl border border-hairline bg-white p-6 shadow-[0_24px_80px_rgba(35,22,47,0.06)]">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-2xl font-bold">{displayName}</h2>
                    <p className="text-sm text-ink-soft">{[displayCity, c.humanVerification?.level >= 1 ? 'Portfolio vorhanden' : ''].filter(Boolean).join(' · ')}</p>
                  </div>
                  <Link
                    href={`/c/${c.public_id}`}
                    className="rounded-xl border border-hairline bg-white px-4 py-2 text-sm font-semibold text-ink hover:border-geo-violet hover:text-geo-violet"
                  >
                    Steckbrief ansehen
                  </Link>
                </div>
                {tags.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {tags.map((tag) => (
                      <span key={tag} className="rounded-full bg-[#F5F7FA] px-2.5 py-0.5 text-xs font-semibold text-[#202124]">
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
                {reachSummary.items.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5 text-xs font-semibold text-[#202124]">
                    {reachSummary.items.map((item) => (
                      <span key={item.platform} className="rounded-full border border-[#DCE2EA] bg-white px-2.5 py-0.5">
                        {item.label}{item.reachLabel ? ` ${item.reachLabel}` : ''}
                      </span>
                    ))}
                  </div>
                )}
                <p className="mt-3 text-sm"><strong>Preisvorstellung:</strong> {price}</p>
                <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  {[...(c.socials || []).map((s: { platform?: string; url: string }) => [s.platform || 'Social', s.url]), ...(c.portfolio || []).slice(0, 3).map((u: string) => ['Portfolio', u])]
                    .filter(([, url]) => url)
                    .map(([label, url], i) => (
                      <a key={i} className="font-semibold text-geo-violet underline" href={link(String(url))} target="_blank" rel="noopener noreferrer nofollow">{label}</a>
                    ))}
                </p>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
