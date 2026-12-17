import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'AGB',
  description: 'Allgemeine Geschäftsbedingungen von UGC VZ für Creator, Unternehmen und Kampagnen im Marken-Konto.',
  alternates: {
    canonical: 'https://ugc-vz.de/agb',
  },
};

export default function AGBLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
