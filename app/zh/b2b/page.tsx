import type { Metadata } from 'next';
import { InternationalB2bView } from '@/app/components/InternationalLandingViews';
import { buildIntlMetadata } from '@/app/lib/i18n/international';

export const revalidate = 600;
export const metadata: Metadata = buildIntlMetadata('zh', 'b2b');

export default function ChineseB2bPage() {
  return <InternationalB2bView locale="zh" />;
}
