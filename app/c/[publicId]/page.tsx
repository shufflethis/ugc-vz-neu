import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { loadPublicSteckbrief } from '@/app/lib/creator-steckbrief';
import { cleanCreatorCity, normalizeCreatorDisplayName } from '@/app/lib/creator-display';
import SteckbriefPageClient from './SteckbriefPageClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: { publicId: string };
}): Promise<Metadata> {
  const profile = await loadPublicSteckbrief(params.publicId, { requirePublicOptIn: false });
  if (!profile) {
    return {
      title: 'Steckbrief nicht gefunden',
      robots: { index: false, follow: false },
    };
  }

  const displayName = normalizeCreatorDisplayName({
    displayName: profile.display_name,
    stageName: profile.stage_name,
    socials: profile.socials,
  });
  const city = cleanCreatorCity(profile.city);
  const cityPart = city !== 'DACH / Remote' ? ` aus ${city}` : '';
  const summaryPart = profile.approved_summary
    ? profile.approved_summary.slice(0, 150)
    : `UGC Creator Steckbrief von ${displayName}${cityPart} mit Arbeitsproben, Kanälen und Gruppen auf UGC VZ.`;

  return {
    title: `${displayName} · Creator-Steckbrief`,
    description: summaryPart,
    ...(profile.public_steckbrief_enabled ? {} : { robots: { index: false, follow: false } }),
    alternates: {
      canonical: `https://ugc-vz.de/c/${profile.public_id}`,
    },
    openGraph: {
      title: `${displayName} · UGC VZ Steckbrief`,
      description: summaryPart,
      url: `https://ugc-vz.de/c/${profile.public_id}`,
      siteName: 'UGC VZ',
      locale: 'de_DE',
      type: 'profile',
    },
  };
}

export default async function PublicCreatorSteckbriefPage({
  params,
}: {
  params: { publicId: string };
}) {
  const profile = await loadPublicSteckbrief(params.publicId, { requirePublicOptIn: false });
  if (!profile) {
    notFound();
  }

  return <SteckbriefPageClient profile={profile} />;
}
