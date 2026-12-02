import { redirect } from 'next/navigation';

export default function BrandLoginRedirectPage({
  searchParams,
}: {
  searchParams?: { lang?: string };
}) {
  const lang = searchParams?.lang === 'en' || searchParams?.lang === 'zh' ? `&lang=${searchParams.lang}` : '';
  redirect(`/brand?tab=login${lang}`);
}
