'use client';

import { Dialog } from '@headlessui/react';
import { useEffect, useRef, useState } from 'react';
import type { PublicCreatorProfile, SearchCreator } from '../lib/creator-public';
import CreatorSteckbrief from './CreatorSteckbrief';

export default function CreatorProfileDialog({
  creator,
  selected,
  alreadyInvited = false,
  onClose,
  onSelect,
}: {
  creator: SearchCreator;
  selected: boolean;
  alreadyInvited?: boolean;
  onClose: () => void;
  onSelect: () => void;
}) {
  const [profile, setProfile] = useState<PublicCreatorProfile | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    setProfile(null);
    async function load() {
      try {
        const response = await fetch(`/api/v1/creators/${encodeURIComponent(creator.id)}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('profile_unavailable');
        const data: PublicCreatorProfile = await response.json();
        if (data.public_id !== creator.id) throw new Error('profile_mismatch');
        if (!controller.signal.aborted) setProfile(data);
      } catch {
        if (!controller.signal.aborted) {
          setError('Der Steckbrief konnte gerade nicht geladen werden. Bitte versuche es erneut.');
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [creator.id, attempt]);

  return (
    <Dialog open onClose={onClose} initialFocus={closeRef} className="relative z-[70]">
      <div className="fixed inset-0 bg-[#062A59]/60 backdrop-blur-sm" aria-hidden="true" />
      <div className="fixed inset-0 overflow-y-auto p-3 sm:p-6">
        <div className="flex min-h-full items-center justify-center">
          <Dialog.Panel className="w-full max-w-4xl">
            <Dialog.Title className="sr-only">
              Steckbrief von {profile?.display_name || creator.name}
            </Dialog.Title>
            <Dialog.Description className="sr-only">
              Creator-Steckbrief mit Themen, Arbeitsproben, Kanälen und Gruppen auf UGC VZ.
            </Dialog.Description>

            {!profile && !error && (
              <div className="rounded-[18px] border border-[#DCE2EA] bg-white p-8 shadow-2xl">
                <div className="flex items-center justify-between">
                  <p role="status" className="text-sm font-medium text-[#5C6470]">
                    Steckbrief von {creator.name} wird geladen …
                  </p>
                  <button
                    ref={closeRef}
                    type="button"
                    onClick={onClose}
                    className="rounded-lg border border-[#DCE2EA] px-3 py-1.5 text-xs font-semibold text-[#202124]"
                  >
                    Schließen
                  </button>
                </div>
                <div className="mt-6 grid gap-5 lg:grid-cols-12">
                  <div className="aspect-[4/5] rounded-[12px] bg-[#F5F7FA] animate-pulse lg:col-span-4" />
                  <div className="space-y-3 lg:col-span-8">
                    <div className="h-8 w-2/3 rounded-lg bg-[#F5F7FA] animate-pulse" />
                    <div className="h-32 rounded-[12px] bg-[#F5F7FA] animate-pulse" />
                    <div className="h-24 rounded-[12px] bg-[#F5F7FA] animate-pulse" />
                  </div>
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-[18px] border border-[#DCE2EA] bg-white p-6 shadow-2xl">
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-[#202124]">
                  <p role="alert">{error}</p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setAttempt((value) => value + 1)}
                      className="rounded-lg bg-[#06458F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#053673]"
                    >
                      Erneut versuchen
                    </button>
                    <button
                      ref={closeRef}
                      type="button"
                      onClick={onClose}
                      className="rounded-lg border border-[#DCE2EA] bg-white px-4 py-2 text-xs font-semibold text-[#202124]"
                    >
                      Schließen
                    </button>
                  </div>
                </div>
              </div>
            )}

            {profile && (
              <CreatorSteckbrief
                profile={profile}
                mode="modal"
                selected={selected}
                alreadyInvited={alreadyInvited}
                onNudge={onSelect}
                onClose={onClose}
                closeButtonRef={closeRef}
              />
            )}
          </Dialog.Panel>
        </div>
      </div>
    </Dialog>
  );
}
