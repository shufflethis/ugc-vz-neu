import type { Metadata } from 'next';
import OfflineRetryButton from './OfflineRetryButton';

export const metadata: Metadata = {
  title: 'Offline | UGC VZ Creator',
  robots: { index: false, follow: false },
};

export default function CreatorOfflinePage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F5F7FA] px-6 text-center text-[#202124]">
      <div className="w-full max-w-sm rounded-2xl border border-[#DCE2EA] bg-white p-6 shadow-sm">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/web-app-manifest-192x192.png"
          alt="UGC VZ"
          width={56}
          height={56}
          className="mx-auto h-14 w-14 rounded-2xl border border-[#DCE2EA]"
        />
        <h1 className="mt-4 font-display text-xl font-bold">Keine Internetverbindung</h1>
        <p className="mt-2 text-sm text-[#5C6470]">
          UGC VZ Creator benötigt eine aktive Verbindung, um deine aktuellen Kampagnen, Views und
          Auszahlungen zu laden.
        </p>
        <div className="mt-5">
          <OfflineRetryButton />
        </div>
      </div>
    </div>
  );
}
