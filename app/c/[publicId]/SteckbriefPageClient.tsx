'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import CreatorSteckbrief from '@/app/components/CreatorSteckbrief';
import CreatorSelectionPopup from '@/app/components/CreatorSelectionPopup';
import type { PublicCreatorProfile } from '@/app/lib/creator-public';

export default function SteckbriefPageClient({ profile }: { profile: PublicCreatorProfile }) {
  const [nudgeOpen, setNudgeOpen] = useState(false);

  const popupCreator = {
    id: profile.public_id,
    name: profile.display_name,
    image: profile.avatar_url || `/api/avatar/${encodeURIComponent(profile.public_id)}`,
    reach: profile.reach_text || '',
    networks: (profile.socials || []).map((s) => s.platform).filter(Boolean),
    priceRange: profile.rate_text || '',
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] px-4 pb-24 pt-8 sm:px-8 sm:pt-12">
      <div className="mx-auto max-w-[1040px]">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/brands/ugc-creator-finden"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#5C6470] hover:text-[#06458F]"
          >
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Alle Creator im UGC VZ Pool</span>
          </Link>
          <span className="text-xs text-[#5C6470]">
            Öffentlicher Creator-Steckbrief · freigegeben auf UGC VZ
          </span>
        </div>

        <CreatorSteckbrief
          profile={profile}
          mode="page"
          selected={nudgeOpen}
          onNudge={() => setNudgeOpen(true)}
        />

        <CreatorSelectionPopup
          selectedCreators={nudgeOpen ? [profile.public_id] : []}
          creators={[popupCreator]}
          isVisible={nudgeOpen}
          searchQuery={`Direkt-Anfrage an ${profile.display_name}`}
          onClose={() => setNudgeOpen(false)}
        />
      </div>
    </div>
  );
}
