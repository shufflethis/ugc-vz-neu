'use client';

import { useEffect, useRef, useState } from 'react';
import { animate, useReducedMotion } from 'framer-motion';

function fmt(cents: number): string {
  return `${(cents / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\u00a0€`;
}

/** Zaehlt bei einer Betragsaenderung kurz zum neuen Wert. Screenreader bekommen immer den Endwert. */
export default function AnimatedEur({ cents, className = '' }: { cents: number; className?: string }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(cents);
  const shownRef = useRef(cents);

  useEffect(() => {
    if (reduced || shownRef.current === cents) {
      shownRef.current = cents;
      setShown(cents);
      return;
    }
    const controls = animate(shownRef.current, cents, {
      duration: 0.4,
      ease: [0.2, 0.8, 0.2, 1],
      onUpdate: (value) => {
        shownRef.current = Math.round(value);
        setShown(shownRef.current);
      },
    });
    return () => controls.stop();
  }, [cents, reduced]);

  return (
    <span className={`tabular-nums ${className}`}>
      <span className="sr-only">{fmt(cents)}</span>
      <span aria-hidden="true">{fmt(shown)}</span>
    </span>
  );
}
