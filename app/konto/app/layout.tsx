import type { Metadata, Viewport } from 'next';
import ServiceWorkerRegistrar from './ServiceWorkerRegistrar';

export const metadata: Metadata = {
  title: {
    default: 'UGC VZ Creator',
    template: '%s | UGC VZ Creator',
  },
  description: 'UGC VZ Creator App: Kampagnen annehmen, Clips teilen, Views verfolgen und Auszahlungen verwalten.',
  applicationName: 'UGC VZ Creator',
  manifest: '/konto/manifest.webmanifest',
  robots: { index: false, follow: false },
  appleWebApp: {
    capable: true,
    title: 'UGC VZ Creator',
    statusBarStyle: 'default',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#06458F',
};

export default function CreatorAppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#202124]">
      <ServiceWorkerRegistrar />
      {children}
    </div>
  );
}
