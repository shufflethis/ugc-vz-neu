import type { Metadata } from 'next';
import { InternationalCreatorView } from '@/app/components/InternationalLandingViews';
import { buildIntlMetadata } from '@/app/lib/i18n/international';

export const revalidate = 600;
export const metadata: Metadata = buildIntlMetadata('en', 'creator');

export default function EnglishCreatorPage() {
  return <InternationalCreatorView locale="en" />;
}
