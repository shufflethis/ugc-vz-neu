import type { Metadata } from 'next';
import { InternationalPricingView } from '@/app/components/InternationalLandingViews';
import { buildIntlMetadata } from '@/app/lib/i18n/international';

export const revalidate = 600;
export const metadata: Metadata = buildIntlMetadata('en', 'pricing');

export default function EnglishPricingPage() {
  return <InternationalPricingView locale="en" />;
}
