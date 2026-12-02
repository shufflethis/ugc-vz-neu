import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { loadPublicSteckbrief } from '@/app/lib/creator-steckbrief';
import SteckbriefPageClient from './SteckbriefPageClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: { publicId: string };
}): Promise<Metadata> {
  const profile = await loadPublicSteckbrief(params.publicId, { requirePublicOptIn: true });
  if (!profile) {
    return {
      title: 'Steckbrief nicht öffentlich',
      robots: { index: false, follow: false },
    };
  }

  const cityPart = profile.city ? ` aus ${profile.city}` : '';
  const summaryPart = profile.approved_summary
    ? profile.approved_summary.slice(0, 150)
    : `UGC Creator Steckbrief von ${profile.display_name}${cityPart} mit Arbeitsproben, Kanälen und Gruppen auf UGC VZ.`;

  return {
    title: `${profile.display_name} · Creator-Steckbrief`,
    description: summaryPart,
    alternates: {
      canonical: `https://ugc-vz.de/c/${profile.public_id}`,
    },
    openGraph: {
      title: `${profile.display_name} · UGC VZ Steckbrief`,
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
  const profile = await loadPublicSteckbrief(params.publicId, { requirePublicOptIn: true });
  if (!profile) {
    notFound();
  }

  return <SteckbriefPageClient profile={profile} />;
}
