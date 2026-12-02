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
              <div className="overflow-hidden rounded-[12px] border border-[#06458F]/30 bg-white shadow-2xl">
                <div className="flex items-center justify-between bg-[#D10523] px-4 py-2 text-white">
                  <span className="font-display text-xs font-extrabold uppercase tracking-[0.16em]">
                    UGC VERZEICHNIS
                  </span>
                  <button
                    ref={closeRef}
                    type="button"
                    onClick={onClose}
                    className="rounded bg-white/15 px-2.5 py-1 text-xs font-bold text-white hover:bg-white/25"
                  >
                    Schließen
                  </button>
                </div>
                <div className="bg-[#06458F] px-4 py-2 text-sm font-bold text-white">
                  <p role="status">Steckbrief von {creator.name} wird geladen …</p>
                </div>
                <div className="grid gap-5 p-5 lg:grid-cols-12">
                  <div className="aspect-[4/5] bg-[#F5F7FA] animate-pulse lg:col-span-4" />
                  <div className="space-y-3 lg:col-span-8">
                    <div className="h-7 w-full bg-[#EBF2FA] animate-pulse" />
                    <div className="h-36 bg-[#F5F7FA] animate-pulse" />
                    <div className="h-24 bg-[#F5F7FA] animate-pulse" />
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
