'use client';

import { useEffect, useState } from 'react';
import { resolveBrandLogoDisplay } from '@/app/lib/brand-logo';

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', { box: string; text: string; pad: string }> = {
  sm: { box: 'h-9 w-9 rounded-[9px]', text: 'text-xs', pad: 'p-1' },
  md: { box: 'h-11 w-11 rounded-[10px]', text: 'text-sm', pad: 'p-1.5' },
  lg: { box: 'h-14 w-14 rounded-[12px]', text: 'text-base', pad: 'p-1.5' },
};

export default function BrandLogoMark({
  brandName,
  logoUrl,
  website,
  targetUrl,
  email,
  size = 'md',
}: {
  brandName?: string | null;
  logoUrl?: string | null;
  website?: string | null;
  targetUrl?: string | null;
  email?: string | null;
  size?: 'sm' | 'md' | 'lg';
}) {
  const { imageUrl, initials } = resolveBrandLogoDisplay({
    brandName,
    logoUrl,
    website,
    targetUrl,
    email,
  });
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl]);

  const sizing = SIZE_CLASSES[size];

  if (imageUrl && !imgFailed) {
    return (
      <div
        className={`relative flex shrink-0 items-center justify-center overflow-hidden border border-[#DCE2EA] bg-white shadow-[0_1px_2px_rgba(6,69,143,0.06)] ${sizing.box} ${sizing.pad}`}
        title={brandName || undefined}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imageUrl}
          alt={brandName ? `${brandName} Logo` : 'Marken-Logo'}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-contain"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden bg-[#06458F] font-bold tracking-tight text-white shadow-[0_1px_3px_rgba(6,69,143,0.18)] ${sizing.box} ${sizing.text}`}
      aria-hidden="true"
      title={brandName || undefined}
    >
      <span>{initials}</span>
      <span className="absolute inset-x-0 bottom-0 h-[3px] bg-[#F2072A]" />
    </div>
  );
}
