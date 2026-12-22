import { cookies } from 'next/headers';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { CREATOR_SESSION_COOKIE, verifySession } from '@/app/lib/creator-session';
import { loadCreatorProfile, type CreatorProfileView } from '@/app/lib/creator-profile';
import {
  listCreatorCampaigns,
  listCreatorSocialConnections,
  type CreatorCampaignItem,
  type CreatorSocialConnection,
} from '@/app/lib/brand-workspace';
import { extractSharedClipUrl } from '@/app/lib/creator-app-share';
import CreatorAppShell, { type CreatorAppTab } from './CreatorAppShell';

export const dynamic = 'force-dynamic';

const VALID_TABS: CreatorAppTab[] = ['kampagnen', 'auszahlung', 'kanaele', 'profil'];

export default async function CreatorAppPage({
  searchParams,
}: {
  searchParams?: {
    tab?: string;
    shared_url?: string;
    shared_text?: string;
    shared_title?: string;
  };
}) {
  const token = cookies().get(CREATOR_SESSION_COOKIE)?.value;
  const creatorId = verifySession(token);
  const sharedClip = extractSharedClipUrl({
    url: searchParams?.shared_url,
    text: searchParams?.shared_text,
    title: searchParams?.shared_title,
  });

  const requestedTab = searchParams?.tab as CreatorAppTab | undefined;
  const initialTab: CreatorAppTab = sharedClip
    ? 'kampagnen'
    : requestedTab && VALID_TABS.includes(requestedTab)
      ? requestedTab
      : 'kampagnen';

  let profile: CreatorProfileView | null = null;
  let myCampaigns: CreatorCampaignItem[] = [];
  let openCampaigns: CreatorCampaignItem[] = [];
  let socialConnections: CreatorSocialConnection[] = [];
  let unavailable = false;

  if (creatorId && isDatabaseConfigured()) {
    try {
      const sql = getDatabase();
      profile = await loadCreatorProfile(sql, creatorId);
      if (profile) {
        const [campaigns, socials] = await Promise.all([
          listCreatorCampaigns(sql, creatorId),
          listCreatorSocialConnections(sql, creatorId),
        ]);
        myCampaigns = campaigns.myCampaigns;
        openCampaigns = campaigns.openCampaigns;
        socialConnections = socials;
      }
    } catch {
      unavailable = true;
    }
  } else if (creatorId && !isDatabaseConfigured()) {
    unavailable = true;
  }

  return (
    <CreatorAppShell
      profile={profile}
      initialMyCampaigns={myCampaigns}
      initialOpenCampaigns={openCampaigns}
      socialConnections={socialConnections}
      initialTab={initialTab}
      sharedClip={sharedClip}
      unavailable={unavailable}
    />
  );
}
