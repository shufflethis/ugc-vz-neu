// Englische Datenschutz-Zusammenfassung (Trust-Anchor fuer internationale
// Crawler/Agenten). Bewusst KEINE Kopie der Rechtstexte - die massgebliche,
// vollstaendige Fassung bleibt /datenschutz; hier nur Prinzipien + Verweis,
// damit nichts auseinanderdriften kann.
import Link from 'next/link';
import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Privacy at UGC VZ (English Summary)',
  description:
    'How UGC VZ handles personal data: public creator profiles without private contact data, email-based outreach after explicit requests, GDPR compliance. Authoritative German policy at /datenschutz.',
  alternates: { canonical: 'https://ugc-vz.de/privacy' },
};

export default function PrivacyPage() {
  return (
    <div className="px-4 sm:px-8 md:px-16 lg:px-24 pb-24 bg-white text-ink">
      <div className="max-w-2xl mx-auto py-14">
        <div className="mb-6">
          <Link
            href="/"
            aria-label="UGC VZ Home"
            className="inline-flex items-center gap-3 rounded-2xl border border-[#DCE2EA] bg-white px-4 py-2.5 shadow-sm"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/ugcvz-app-icon-1024.png"
              alt="UGC VZ App Icon"
              width={44}
              height={44}
              className="h-11 w-11 rounded-xl border border-[#DCE2EA]/70 bg-white object-contain p-0.5"
            />
            <span className="text-left">
              <span className="block text-base font-extrabold leading-tight text-[#06458F]">UGC VZ</span>
              <span className="block text-xs font-medium text-[#5C6470]">Privacy Policy</span>
            </span>
          </Link>
        </div>
        <p className="text-sm font-bold uppercase tracking-[0.15em] text-geo-violet">Privacy</p>
        <h1 className="mt-3 text-4xl font-bold">Privacy at UGC VZ</h1>
        <p className="mt-4 leading-7 text-ink-soft">
          This page summarizes how UGC VZ handles personal data, in English. The authoritative and
          legally binding privacy policy is the German version at{' '}
          <Link className="font-semibold text-geo-violet underline" href="/datenschutz">/datenschutz</Link>{' '}
          (GDPR / DSGVO).
        </p>

        <div className="mt-8 space-y-5 leading-7 text-ink-soft">
          <p>
            <strong className="text-ink">Public profiles, private contacts.</strong> Creator profiles in
            the public directory contain professional information only: name or stage name, region,
            topics, portfolio links, reach and pricing. Private contact details (email, phone) are
            stored separately and are <strong className="text-ink">never</strong> exposed through search
            results, the public API, the MCP server, or any other public endpoint.
          </p>
          <p>
            <strong className="text-ink">Contact only after explicit requests.</strong> A brand receives
            creator contact details by email only after deliberately selecting creators and submitting a
            request. Creators are notified according to their consent settings and can withdraw consent
            at any time.
          </p>
          <p>
            <strong className="text-ink">AI processing is scoped to public and user-submitted inputs.</strong>{' '}
            Language and embedding models (via OpenRouter and/or OpenAI) assist with search query
            structuring, semantic ranking of public profile fields, and optional voice transcription or
            portfolio autofill. Private contact, payout, and tax details are <strong className="text-ink">never</strong>{' '}
            sent to AI providers. Profile changes made by creators are logged for accountability.
          </p>
          <p>
            <strong className="text-ink">Payments, KYC, self-billing and DAC7 tax reporting.</strong>{' '}
            Brand wallet top-ups and creator payouts are processed via{' '}
            <strong className="text-ink">Stripe Payments Europe, Ltd.</strong> (Stripe Connect Express).
            Creator tax profiles (legal name, address, country, date of birth and tax ID/VAT ID where
            applicable) are stored strictly separately from the public directory for compliant
            self-billed credit notes (§ 14 German VAT Act / UStG) and mandatory EU DAC7 (PStTG)
            reporting. Statutory tax and invoicing records are retained for 8–10 years under German
            commercial and tax law (AO / HGB) and are never shared with AI providers.
          </p>
          <p>
            <strong className="text-ink">Operator and contact.</strong> UGC VZ is operated by track by
            track GmbH, Schliemannstr. 23, 10437 Berlin, Germany. Data protection inquiries:{' '}
            <a className="font-semibold text-geo-violet underline" href="mailto:hi@ugc-vz.de">hi@ugc-vz.de</a>.
            See also <Link className="underline" href="/impressum">Impressum</Link> (legal notice) and{' '}
            <Link className="underline" href="/contact">Contact</Link>.
          </p>
        </div>
      </div>
    </div>
  );
}
