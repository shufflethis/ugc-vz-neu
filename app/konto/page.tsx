import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { getDatabase, isDatabaseConfigured } from '../lib/database';
import { verifySession, CREATOR_SESSION_COOKIE } from '../lib/creator-session';
import { loadCreatorProfile } from '../lib/creator-profile';
import { listCreatorSocialConnections, type CreatorSocialConnection } from '../lib/brand-workspace';
import {
  getSocialOAuthAvailability,
  isOAuthPreviewEmail,
  loadCreatorInstagramShowcase,
  loadCreatorTikTokShowcase,
  type InstagramShowcaseData,
  type TikTokShowcaseData,
} from '../lib/social-oauth';
import { findInternalTikTokReviewCampaignForCreator } from '../lib/tiktok-review-campaign';
import { loadCreatorAiProfile, type CreatorAiProfileRecord } from '../lib/creator-social-analyzer';
import KontoClient from './KontoClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Creator-Konto',
  description: 'Sieh dir dein UGC-VZ-Creator-Profil an und bearbeite deine Angaben.',
  robots: { index: false, follow: false },
  alternates: { canonical: 'https://ugc-vz.de/konto' },
};

export default async function KontoPage({
  searchParams,
}: {
  searchParams?: { invalid?: string; error?: string; login?: string; oauth?: string; oauth_preview?: string };
}) {
  const token = cookies().get(CREATOR_SESSION_COOKIE)?.value;
  const creatorId = verifySession(token);

  if (!creatorId || !isDatabaseConfigured()) {
    return <KontoClient profile={null} loginInvalid={searchParams?.invalid === '1'} loginError={searchParams?.error === '1'} loginNoSession={searchParams?.login === '1'} />;
  }

  const sql = getDatabase();
  const profile = await loadCreatorProfile(sql, creatorId);
  let socialConnections: CreatorSocialConnection[] = [];
  let aiProfile: CreatorAiProfileRecord | null = null;
  let tiktokShowcase: TikTokShowcaseData | null = null;
  let instagramShowcase: InstagramShowcaseData | null = null;
  let internalReviewCampaignPublicId: string | null = null;

  const oauthPreviewMode = searchParams?.oauth_preview === '1';
  const canManageTikTokReviewCampaign = Boolean(profile && isOAuthPreviewEmail(profile.email));

  if (profile) {
    try {
      socialConnections = await listCreatorSocialConnections(sql, creatorId);
    } catch {
      socialConnections = [];
    }
    const hasVerifiedTikTokOAuth = socialConnections.some(
      (conn) =>
        conn.platform.toLowerCase() === 'tiktok'
        && conn.verificationMethod === 'oauth'
        && Boolean(conn.verifiedAt),
    );
    const hasVerifiedInstagramOAuth = socialConnections.some(
      (conn) =>
        conn.platform.toLowerCase() === 'instagram'
        && conn.verificationMethod === 'oauth'
        && Boolean(conn.verifiedAt),
    );
    const [loadedAi, loadedTikTok, loadedInstagram, existingReviewCampaign] = await Promise.all([
      loadCreatorAiProfile(sql, creatorId),
      hasVerifiedTikTokOAuth
        ? loadCreatorTikTokShowcase(sql, creatorId).catch(() => null)
        : Promise.resolve(null),
      hasVerifiedInstagramOAuth
        ? loadCreatorInstagramShowcase(sql, creatorId).catch(() => null)
        : Promise.resolve(null),
      canManageTikTokReviewCampaign
        ? findInternalTikTokReviewCampaignForCreator(sql, creatorId).catch(() => null)
        : Promise.resolve(null),
    ]);
    aiProfile = loadedAi;
    tiktokShowcase = loadedTikTok;
    instagramShowcase = loadedInstagram;
    internalReviewCampaignPublicId = existingReviewCampaign?.publicId ?? null;
  }

  return (
    <KontoClient
      profile={profile}
      aiProfile={aiProfile}
      socialConnections={socialConnections}
      tiktokShowcase={tiktokShowcase}
      instagramShowcase={instagramShowcase}
      oauthEnabled={getSocialOAuthAvailability({
        preview: oauthPreviewMode,
        creatorEmail: profile?.email,
      })}
      oauthPreviewMode={oauthPreviewMode}
      oauthStatus={searchParams?.oauth}
      canManageTikTokReviewCampaign={canManageTikTokReviewCampaign}
      internalReviewCampaignPublicId={internalReviewCampaignPublicId}
      loginNoSession={!profile && searchParams?.login === '1'}
    />
  );
}
