'use client';

import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

export const THEME_STORAGE_KEY = 'ugcvz-theme';

type ThemeMode = 'light' | 'dark';

function applyTheme(mode: ThemeMode) {
  const root = document.documentElement;
  const isDark = mode === 'dark';
  root.classList.toggle('dark', isDark);
  root.style.colorScheme = isDark ? 'dark' : 'light';
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute('content', isDark ? '#0B1220' : '#06458F');
  }
}

export default function ThemeToggle({
  labelLight = 'Hellen Modus aktivieren',
  labelDark = 'Dunklen Modus aktivieren',
  className = '',
}: {
  labelLight?: string;
  labelDark?: string;
  className?: string;
}) {
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark') {
        setTheme('dark');
        applyTheme('dark');
      } else {
        setTheme('light');
        applyTheme('light');
      }
    } catch {
      setTheme('light');
    }
  }, []);

  const toggle = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  const isDark = mounted && theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={isDark}
      aria-label={isDark ? labelLight : labelDark}
      title={isDark ? labelLight : labelDark}
      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-[#DCE2EA] bg-white text-[#5C6470] transition-colors hover:border-[#06458F] hover:text-[#06458F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06458F] dark:border-[#2B3B58] dark:bg-[#162238] dark:text-[#CBD5E1] dark:hover:border-[#60A5FA] dark:hover:text-white ${className}`}
    >
      {isDark ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
    </button>
  );
}
