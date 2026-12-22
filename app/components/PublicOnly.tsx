'use client';

import { usePathname } from 'next/navigation';
import { isProtectedDemoPath } from '@/app/lib/collab-demo-path';
import { isCollaborationPath } from '@/app/lib/collaborations/model';

/** Keep public navigation and live agent tools out of private simulator and mobile Creator App shell. */
export default function PublicOnly({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '';
  const isCreatorAppShell =
    pathname === '/konto/app'
    || pathname.startsWith('/konto/app/')
    || pathname === '/konto/offline';
  return isProtectedDemoPath(pathname) || isCollaborationPath(pathname) || isCreatorAppShell
    ? null
    : <>{children}</>;
}
