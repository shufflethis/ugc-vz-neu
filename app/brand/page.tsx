import type { Metadata } from 'next';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { BRAND_SESSION_COOKIE, verifyBrandSession } from '@/app/lib/brand-session';
import { getBrandAccount, listBrandCampaigns } from '@/app/lib/brand-workspace';
import { isBrandSuperAdminAccount } from '@/app/lib/brand-superadmin';
import BrandWorkspaceClient from './BrandWorkspaceClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Marken-Login',
  description: 'Melde dich in deinem UGC VZ Marken-Konto an oder lege ein Konto für deine nächste Kampagne an.',
  robots: { index: false, follow: false },
  alternates: { canonical: 'https://ugc-vz.de/brands' },
};

function InternationalBrandHint({ lang }: { lang?: string }) {
  if (lang !== 'en' && lang !== 'zh') return null;
  const isZh = lang === 'zh';
  return (
    <div
      lang={isZh ? 'zh-Hans' : 'en'}
      className="border-b border-[#DCE2EA] bg-[#EBF2FA] px-5 py-3 text-xs text-[#202124] sm:px-8"
    >
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-2">
        <p className="leading-5">
          {isZh ? (
            <>
              <strong className="text-[#06458F]">出海德国提示：</strong>
              品牌工作台使用 6 位邮箱验证码免密登录，您可以直接用英文填写德国投放需求（德语达人均可顺畅阅读英文 Brief），或联系柏林团队协助全托管落地。
            </>
          ) : (
            <>
              <strong className="text-[#06458F]">International Brands:</strong> Sign in with a 6-digit email code (no password needed). You can write campaign briefs in English. German creators understand English briefs cleanly, or our Berlin team can help localize.
            </>
          )}
        </p>
        <div className="flex items-center gap-3 font-semibold text-[#06458F]">
          <Link href={isZh ? '/zh' : '/en'} className="underline underline-offset-2 hover:text-[#053673]">
            {isZh ? '返回中文出海页' : 'Back to English overview'}
          </Link>
          <Link
            href={isZh ? '/contact?topic=intl-zh' : '/contact?topic=intl-en'}
            className="underline underline-offset-2 hover:text-[#053673]"
          >
            {isZh ? '联系柏林团队' : 'Contact Berlin team'}
          </Link>
        </div>
      </div>
    </div>
  );
}

export default async function BrandWorkspacePage({
  searchParams,
}: {
  searchParams?: { tab?: string; lang?: string };
}) {
  const initialTab = searchParams?.tab === 'signup' ? 'signup' : 'login';
  const lang = searchParams?.lang;
  const token = cookies().get(BRAND_SESSION_COOKIE)?.value;
  const brandId = verifyBrandSession(token);

  if (!brandId || !isDatabaseConfigured()) {
    return (
      <>
        <InternationalBrandHint lang={lang} />
        <BrandWorkspaceClient brand={null} initialCampaigns={[]} initialTab={initialTab} />
      </>
    );
  }

  try {
    const sql = getDatabase();
    const brand = await getBrandAccount(sql, brandId);
    if (!brand) {
      return (
        <>
          <InternationalBrandHint lang={lang} />
          <BrandWorkspaceClient brand={null} initialCampaigns={[]} initialTab={initialTab} />
        </>
      );
    }
    const campaigns = await listBrandCampaigns(sql, brand.id);
    const isSuperAdmin = isBrandSuperAdminAccount(brand);
    return (
      <>
        <InternationalBrandHint lang={lang} />
        <BrandWorkspaceClient
          brand={brand}
          initialCampaigns={campaigns}
          initialTab={initialTab}
          isSuperAdmin={isSuperAdmin}
        />
      </>
    );
  } catch {
    return (
      <>
        <InternationalBrandHint lang={lang} />
        <BrandWorkspaceClient brand={null} initialCampaigns={[]} initialTab={initialTab} />
      </>
    );
  }
}
