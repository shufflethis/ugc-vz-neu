'use client';

import type { ReactNode } from 'react';
import { AnimatePresence, m } from 'framer-motion';

/** Klappt Inhalt als Reaktion auf eine Nutzeraktion auf und zu. Reduced Motion regelt der MotionProvider. */
export function Reveal({ open, children, className = '' }: { open: boolean; children: ReactNode; className?: string }) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <m.div
          key="reveal"
          initial={{ height: 0, opacity: 0, overflow: 'hidden' }}
          // Danach wieder sichtbar, sonst funktionieren sticky-Elemente im Inhalt nicht
          animate={{ height: 'auto', opacity: 1, transitionEnd: { overflow: 'visible' } }}
          exit={{ height: 0, opacity: 0, overflow: 'hidden' }}
          transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}
        >
          <div className={className}>{children}</div>
        </m.div>
      )}
    </AnimatePresence>
  );
}

/** Kurzer Richtungswechsel zwischen Ansichten oder Schritten: vor = von rechts, zurueck = von links. */
export function StepSlide({ stepKey, direction = 1, children }: { stepKey: string | number; direction?: 1 | -1; children: ReactNode }) {
  return (
    <m.div
      key={stepKey}
      initial={{ opacity: 0, x: 20 * direction }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.26, ease: [0.2, 0.8, 0.2, 1] }}
    >
      {children}
    </m.div>
  );
}
