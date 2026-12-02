import type { Metadata } from 'next';
import { InternationalBrandsView } from '@/app/components/InternationalLandingViews';
import { buildIntlMetadata } from '@/app/lib/i18n/international';

export const revalidate = 600;
export const metadata: Metadata = buildIntlMetadata('en', 'brands');

export default function EnglishBrandsPage() {
  return <InternationalBrandsView locale="en" />;
}
