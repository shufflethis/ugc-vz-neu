import type { Metadata } from 'next';
import { InternationalPricingView } from '@/app/components/InternationalLandingViews';
import { buildIntlMetadata } from '@/app/lib/i18n/international';

export const revalidate = 600;
export const metadata: Metadata = buildIntlMetadata('zh', 'pricing');

export default function ChinesePricingPage() {
  return <InternationalPricingView locale="zh" />;
}
