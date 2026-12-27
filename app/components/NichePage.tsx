// Template der Nischen-Landingpages. Zahlen und Creator kommen live aus den
// oeffentlichen Profilen (app/lib/niche-data.ts), der Text aus app/lib/niches.ts.
import Link from 'next/link';
import SearchBox from './SearchBox';
import FAQSchema from './FAQSchema';
import BreadcrumbSchema from './BreadcrumbSchema';
import JsonLdScript from '../wissen/[slug]/JsonLdScript';
import {
  cleanCreatorCity,
  extractCardTags,
  extractPlatformReaches,
  normalizeCreatorDisplayName,
  normalizeCreatorPrice,
} from '@/app/lib/creator-public';
import { classifyCreatorProfileCategories } from '@/app/lib/creator-taxonomy';
import { NICHES, nichePath, nicheBySlug, type Niche } from '@/app/lib/niches';
import { NICHE_EXTRAS } from '@/app/lib/niche-extras';
import { loadNicheRows, matchesNiche, nicheStats, topCreators, type NicheRow } from '@/app/lib/niche-data';

const euro = (value: number) => `${value.toLocaleString('de-DE')} €`;
const monthYear = () => new Date().toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });

/** Aufgerufen von der Route (Metadata) und vom Template: eine DB-Abfrage pro Stunde. */
export async function loadNicheData(niche: Niche) {
  const rows = (await loadNicheRows()).filter((row) => matchesNiche(row, niche.match));
  return { rows, stats: nicheStats(rows), creators: topCreators(rows, 8) };
}

function CreatorCard({ row }: { row: NicheRow }) {
  const displayName = normalizeCreatorDisplayName({
    displayName: row.display_name,
    stageName: row.stage_name,
    networks: row.networks || [],
  });
  const displayCity = cleanCreatorCity(row.city);
  const classified = classifyCreatorProfileCategories({
    topics: row.topics,
    industries: row.industries,
    specialTraits: row.special_traits,
    preferredContent: row.preferred_content,
  });
  const tags = extractCardTags({
    categories: classified.categories.map((c) => c.label),
    topics: row.topics,
    max: 3,
  });
  const reachSummary = extractPlatformReaches({
    reachText: row.reach_text,
    totalReach: row.total_reach,
    networks: row.networks,
  });
  const price = normalizeCreatorPrice(row.rate_text);

  return (
    <li className="surface-card rounded-2xl p-5 flex flex-col">
      <div className="flex items-center gap-3">
        {row.has_social_avatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/avatar/${row.public_id}`} alt={`Profilbild von ${displayName}`} width={56} height={56} loading="lazy" className="h-14 w-14 shrink-0 rounded-full object-cover" />
        ) : (
          <div aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-geo-violet/10 text-lg font-bold text-geo-violet">{displayName.charAt(0).toUpperCase()}</div>
        )}
        <div className="min-w-0">
          <h3 className="font-bold text-ink break-words">{displayName}</h3>
          <p className="text-xs text-ink-soft truncate">{displayCity}</p>
        </div>
      </div>

      {tags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <span key={tag} className="rounded-full bg-[#F5F7FA] px-2.5 py-0.5 text-[11px] font-semibold text-[#202124]">
              {tag}
            </span>
          ))}
        </div>
      )}

      {reachSummary.items.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px] font-semibold text-[#202124]">
          {reachSummary.items.map((item) => (
            <span key={item.platform} className="rounded-full border border-[#DCE2EA] bg-white px-2.5 py-0.5">
              {item.label}{item.reachLabel ? ` ${item.reachLabel}` : ''}
            </span>
          ))}
          {reachSummary.totalReachLabel && (
            <span className="rounded-full border border-[#DCE2EA] bg-white px-2.5 py-0.5">
              {reachSummary.totalReachLabel} gesamt
            </span>
          )}
        </div>
      )}

      <p className="mt-3 text-sm text-[#202124]">
        <span className="font-semibold text-[#5C6470]">Preisvorstellung: </span>
        <span className="font-semibold">{price}</span>
      </p>

      <div className="mt-auto pt-4">
        <Link
          href={`/c/${row.public_id}`}
          className="block w-full rounded-xl border border-hairline bg-white px-3 py-2.5 text-center text-sm font-semibold text-ink transition hover:border-geo-violet hover:text-geo-violet"
        >
          Steckbrief ansehen
        </Link>
      </div>
    </li>
  );
}

/** Hebt den Branchennamen in der H1 mit dem Logo-Verlauf hervor (Text bleibt identisch). */
function highlight(h1: string, chip: string) {
  const at = h1.indexOf(chip);
  if (at < 0) return h1;
  return <>{h1.slice(0, at)}<span className="gradient-text">{chip}</span>{h1.slice(at + chip.length)}</>;
}

export default async function NichePage({ niche }: { niche: Niche }) {
  const { stats, creators } = await loadNicheData(niche);
  const path = nichePath(niche);
  const stand = monthYear();
  const price = stats.price;
  const priceAnswer = price
    ? `Laut Selbstangabe von ${price.n} Creatorn in diesem Bereich liegt der Einstiegspreis pro Video meist zwischen ${euro(price.p25)} und ${euro(price.p75)}, der Median bei ${euro(price.median)} (Stand ${stand}). Der Endpreis hängt von Aufwand, Länge, Skript und Nutzungsrechten ab.`
    : 'Die Preise sind Selbstangaben der Creator und hängen von Aufwand, Länge, Skript und Nutzungsrechten ab. Die Vergütung steht in jedem Profil.';
  const extras = NICHE_EXTRAS[niche.slug];
  const faq = [
    { question: `Was kostet UGC für ${niche.chip}?`, answer: priceAnswer },
    { question: 'Wie funktioniert die Abrechnung über UGC VZ?', answer: 'Kein Monatsabo: Für Kampagnen in deinem Marken-Konto setzt du ein festes Budget-Limit (15 % Servicegebühr im Marken-Budget enthalten, 0 % für Creator). Unternehmen zahlen zentral an UGC VZ, und UGC VZ zahlt die Creator nach bestandener Prüfung aus.' },
    ...niche.faq,
    ...(extras?.faq || []),
  ];
  const share = (count: number) => (stats.count ? Math.round((count / stats.count) * 100) : 0);
  const related = niche.related.map(nicheBySlug).filter((n): n is Niche => Boolean(n));

  const serviceSchema = {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: `${niche.h1} (UGC VZ)`,
    serviceType: `UGC Creator Verzeichnis ${niche.chip}`,
    url: `https://ugc-vz.de${path}`,
    description: niche.description,
    provider: { '@type': 'Organization', '@id': 'https://ugc-vz.de/#organization', name: 'UGC VZ' },
    areaServed: ['DE', 'AT', 'CH'],
  };

  return (
    <div className="min-h-screen text-ink px-4 sm:px-8 md:px-16 lg:px-24 pt-10 pb-16 sm:pt-14">
      <BreadcrumbSchema items={[
        { name: 'UGC VZ', url: 'https://ugc-vz.de' },
        { name: 'Für Marken', url: 'https://ugc-vz.de/brands' },
        { name: niche.chip, url: `https://ugc-vz.de${path}` },
      ]} />
      <JsonLdScript data={serviceSchema} />
      <FAQSchema faqItems={faq} />
      <div className="max-w-5xl mx-auto">
        <div className="text-center"><Link href="/brands" className="inline-flex items-center gap-2 rounded-full border border-hairline bg-white/80 px-3 py-1.5 text-xs font-semibold text-ink-soft backdrop-blur hover:text-ink sm:text-sm"><span className="h-1.5 w-1.5 rounded-full bg-geo-violet" aria-hidden="true" />UGC VZ für Marken</Link></div>

        <section className="pb-12 pt-6 text-center">
          <h1 className="mx-auto mb-6 max-w-4xl text-4xl font-bold leading-[1.05] text-ink sm:text-6xl">{highlight(niche.h1, niche.chip)}</h1>
          <p className="text-xl text-ink-soft max-w-3xl mx-auto mb-10">
            {niche.intro}
            {stats.count > 0 && (
              <>
                {' '}Auf UGC VZ findest du <strong className="text-ink">{stats.count} Creator</strong> mit diesem Schwerpunkt
                {price ? <>, der Einstieg liegt meist bei <strong className="text-ink">{euro(price.p25)} bis {euro(price.p75)}</strong> pro Video (Median {euro(price.median)})</> : null}
                . Starte ohne Monatsabo als View-Kampagne mit Budget-Deckel oder per direkter Anfrage.
              </>
            )}
          </p>
          {stats.count > 0 && (
            <ul className="mb-8 flex flex-wrap justify-center gap-2 text-xs font-semibold sm:text-sm">
              <li className="rounded-full border border-[#dce9d1] bg-[#edf5e5] px-3 py-1.5 text-[#385523]">{stats.count} Creator</li>
              {price && <li className="rounded-full border border-hairline bg-white px-3 py-1.5">Median {euro(price.median)} pro Video</li>}
              <li className="rounded-full border border-hairline bg-white px-3 py-1.5">Kein Abo · Budget-Deckel oder Direktkontakt</li>
            </ul>
          )}
          <div className="rounded-3xl border border-hairline bg-white p-4 text-left shadow-[0_30px_90px_rgba(35,22,47,0.10)] sm:p-8">
            <SearchBox initialQuery={niche.query} />
          </div>
        </section>

        {creators.length > 0 && (
          <section className="py-10" aria-labelledby="creator-heading">
            <h2 id="creator-heading" className="text-2xl sm:text-3xl font-bold mb-2">Ausgewählte Creator: {niche.chip}</h2>
            <p className="text-ink-soft mb-6">Profile mit Portfolio stehen zuerst. Die Suche oben findet weitere passende Creator zu deinem Briefing.</p>
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{creators.map((row) => <CreatorCard key={row.public_id} row={row} />)}</ul>
            <p className="mt-6 text-center">
              <Link href={`/auswahl?ids=${creators.map((row) => row.public_id).join(',')}`} rel="nofollow" className="font-semibold text-geo-violet underline">
                Diese {creators.length} Creator als Auswahl ansehen und weiterleiten
              </Link>
            </p>
          </section>
        )}

        {extras && stats.count > 0 && (
          <section className="py-10" aria-labelledby="audience-heading">
            <h2 id="audience-heading" className="text-2xl sm:text-3xl font-bold mb-4">Zielgruppe & Plattformen: {niche.chip}</h2>
            <p className="text-ink-soft leading-7">{extras.audience}</p>
            <h3 className="mt-6 text-lg font-bold">Das zeigen die Profile im Verzeichnis</h3>
            <table className="mt-3 w-full max-w-2xl border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-hairline"><th className="py-2 pr-4 font-semibold">Kennzahl</th><th className="py-2 font-semibold">Wert</th></tr>
              </thead>
              <tbody className="text-ink-soft">
                <tr className="border-b border-hairline"><td className="py-2 pr-4">Creator mit diesem Schwerpunkt</td><td className="py-2">{stats.count}</td></tr>
                <tr className="border-b border-hairline"><td className="py-2 pr-4">Mit Portfolio-Links</td><td className="py-2">{share(stats.withPortfolio)} %</td></tr>
                <tr className="border-b border-hairline"><td className="py-2 pr-4">Per E-Mail erreichbar</td><td className="py-2">{share(stats.reachable)} %</td></tr>
                {stats.platforms.length > 0 && <tr className="border-b border-hairline"><td className="py-2 pr-4">Plattformen</td><td className="py-2">{stats.platforms.map((p) => `${p.name.charAt(0).toUpperCase()}${p.name.slice(1)} (${share(p.count)} %)`).join(', ')}</td></tr>}
                {price && <tr className="border-b border-hairline"><td className="py-2 pr-4">Einstiegspreis pro Video (mittlere Hälfte)</td><td className="py-2">{euro(price.p25)} bis {euro(price.p75)}</td></tr>}
                {price && <tr><td className="py-2 pr-4">Median Einstiegspreis (n = {price.n})</td><td className="py-2">{euro(price.median)}</td></tr>}
              </tbody>
            </table>
          </section>
        )}

        <section className="py-10" aria-labelledby="ideas-heading">
          <h2 id="ideas-heading" className="text-2xl sm:text-3xl font-bold mb-6">Kampagnen-Ideen: {niche.chip}</h2>
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {niche.ideas.map((idea) => (
              <div key={idea.title} className="surface-card rounded-lg p-6">
                <h3 className="font-bold text-geo-violet mb-2">{idea.title}</h3>
                <p className="text-ink-soft">{idea.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="py-10" aria-labelledby="tips-heading">
          <h2 id="tips-heading" className="text-2xl sm:text-3xl font-bold mb-4">So gelingt das Briefing</h2>
          <ul className="list-disc space-y-2 pl-6 text-ink-soft">{niche.tips.map((tip) => <li key={tip}>{tip}</li>)}</ul>
          <p className="mt-4 text-sm">
            <Link href="/brands/ugc-vertrag-vorlage" className="font-semibold text-geo-violet underline">Kostenlose Briefing- und Vertragsvorlage</Link>
            {' · '}
            <Link href="/brands/ugc-creator-preise" className="font-semibold text-geo-violet underline">UGC Preise im Überblick</Link>
            {' · '}
            <Link href="/brands/ugc-creator-finden" className="font-semibold text-geo-violet underline">UGC Creator finden</Link>
            {(['beauty', 'mode-fashion', 'food', 'fitness-wellness', 'home-interior', 'hunde-haustiere', 'maenner-grooming'].includes(niche.slug)) && (
              <>
                {' · '}
                <Link href="/tiktok-shop-moderatoren" className="font-semibold text-[#C90522] underline">TikTok Shop Live-Moderatoren buchen</Link>
              </>
            )}
            {(['app-demo', 'finanzen-talking-head'].includes(niche.slug)) && (
              <>
                {' · '}
                <Link href="/b2b" className="font-semibold text-geo-violet underline">B2B LinkedIn Creator buchen</Link>
              </>
            )}
          </p>
        </section>

        {extras && (
          <section className="py-10" aria-labelledby="mistakes-heading">
            <h2 id="mistakes-heading" className="text-2xl sm:text-3xl font-bold mb-6">Typische Fehler vermeiden</h2>
            <div className="grid gap-5 md:grid-cols-3">
              {extras.mistakes.map((m) => (
                <div key={m.title} className="surface-card rounded-lg p-6">
                  <h3 className="font-bold mb-2">{m.title}</h3>
                  <p className="text-ink-soft">{m.text}</p>
                </div>
              ))}
            </div>
            <h3 className="mt-8 text-lg font-bold">Rechte und Recht</h3>
            <p className="mt-2 text-ink-soft leading-7">{extras.legal} Das ist eine allgemeine Orientierung, keine Rechtsberatung.</p>
          </section>
        )}

        <section className="py-10" aria-labelledby="flow-heading">
          <h2 id="flow-heading" className="text-2xl sm:text-3xl font-bold mb-4">So läuft die Anfrage über UGC VZ</h2>
          <ol className="list-decimal space-y-2 pl-6 text-ink-soft leading-7">
            <li><strong className="text-ink">Creator auswählen:</strong> Oben das Briefing beschreiben oder einen Beispiel-Chip anklicken, Profile vergleichen und passende Creator markieren.</li>
            <li><strong className="text-ink">Anfrage senden:</strong> Name, E-Mail und Projektbeschreibung eintragen, optional Vergütung, Budget, Frist und Nutzungsrechte. Du erhältst die verfügbaren Kontaktdaten direkt per E-Mail; bei regulären bezahlten Anfragen können erreichbare Creator zusätzlich über dein Interesse informiert werden.</li>
            <li><strong className="text-ink">Umsetzen &amp; abrechnen:</strong> Starte in deinem Marken-Konto eine View-Kampagne mit fester Budget-Obergrenze oder buche Einzelvideos zum Festpreis (<Link href="/preise" className="underline text-geo-violet">Konditionen</Link>).</li>
          </ol>
        </section>

        <section className="py-10" aria-labelledby="faq-heading">
          <h2 id="faq-heading" className="text-2xl sm:text-3xl font-bold mb-4">Häufige Fragen</h2>
          <div className="space-y-3">
            {faq.map((item) => (
              <details key={item.question} className="surface-card rounded-lg p-5">
                <summary className="cursor-pointer font-semibold">{item.question}</summary>
                <p className="mt-3 text-ink-soft">{item.answer}</p>
              </details>
            ))}
          </div>
          <p className="mt-4 text-xs text-ink-soft">
            Kennzahlen aus den Selbstangaben der Creator-Profile im Verzeichnis (Stand {stand}). Preise sind Einstiegspreise pro Video, keine Festpreise.
          </p>
        </section>

        <section className="py-10" aria-labelledby="more-heading">
          <h2 id="more-heading" className="text-xl font-bold mb-3">Weitere Branchen</h2>
          <ul className="flex flex-wrap gap-2">
            {[...related, ...NICHES.filter((n) => n.slug !== niche.slug && !related.includes(n))].slice(0, 10).map((n) => (
              <li key={n.slug}><Link href={nichePath(n)} className="inline-block rounded-full border border-hairline bg-surface px-3 py-2 text-sm hover:border-geo-violet">{n.chip}</Link></li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
