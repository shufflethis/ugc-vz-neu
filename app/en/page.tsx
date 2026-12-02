import type { Metadata } from 'next';
import { InternationalHomeView } from '@/app/components/InternationalLandingViews';
import { buildIntlMetadata } from '@/app/lib/i18n/international';

export const revalidate = 600;
export const metadata: Metadata = buildIntlMetadata('en', 'home');

export default function EnglishHomePage() {
  return <InternationalHomeView locale="en" />;
}
