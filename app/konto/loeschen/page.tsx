import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { CREATOR_SESSION_COOKIE, verifySession } from '@/app/lib/creator-session';
import {
  inspectCreatorDeletion,
  type CreatorDeletionPreview,
} from '@/app/lib/creator-account-deletion';
import DeleteAccountClient from './DeleteAccountClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Creator-Konto löschen',
  description:
    'Lösche dein UGC VZ Creator-Konto und deine Profildaten selbstständig gemäß DSGVO Art. 17 und Google Play Richtlinien.',
  robots: { index: true, follow: true },
  alternates: { canonical: 'https://ugc-vz.de/konto/loeschen' },
};

export default async function DeleteCreatorAccountPage({
  searchParams,
}: {
  searchParams?: { from?: string };
}) {
  const token = cookies().get(CREATOR_SESSION_COOKIE)?.value;
  const creatorId = verifySession(token);
  let preview: CreatorDeletionPreview | null = null;

  if (creatorId && isDatabaseConfigured()) {
    try {
      preview = await inspectCreatorDeletion(getDatabase(), creatorId);
    } catch {
      preview = null;
    }
  }

  return (
    <DeleteAccountClient
      initialPreview={preview}
      fromApp={searchParams?.from === 'app'}
    />
  );
}
