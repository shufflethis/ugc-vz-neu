import type { Metadata } from 'next';
import { InternationalCreatorView } from '@/app/components/InternationalLandingViews';
import { buildIntlMetadata } from '@/app/lib/i18n/international';

export const revalidate = 600;
export const metadata: Metadata = buildIntlMetadata('zh', 'creator');

export default function ChineseCreatorPage() {
  return <InternationalCreatorView locale="zh" />;
}
