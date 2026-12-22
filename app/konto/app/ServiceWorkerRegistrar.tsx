'use client';

import { useEffect } from 'react';

export default function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker
      .register('/konto/sw.js', { scope: '/konto/' })
      .catch(() => {
        // Non-fatal: App funktioniert auch ohne Service Worker
      });
  }, []);

  return null;
}
