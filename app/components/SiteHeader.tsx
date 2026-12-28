'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, Globe2, LogOut, Menu, ShieldCheck, UserCheck, X } from 'lucide-react';
import ThemeToggle from './ThemeToggle';
import {
  INTL_COPY,
  detectLocaleFromPath,
  getLocalizedPath,
  type SiteLocale,
} from '@/app/lib/i18n/international';

// Globaler Header in der ugcVZ Brand Kit CI (Directory Blue #06458F + Creator Red #F2072A):
// Logo links, Nav-Links mittig (inkl. B2B & Creator finden), rechts Sprachwahl (DE/EN/中文),
// optionaler Dark-Mode-Schalter, Anmelden-Dropdown + kontextabhaengiger Primary-Button.
const NAV_ITEMS = [
  { href: '/brands', label: 'Für Marken' },
  { href: '/b2b', label: 'B2B' },
  { href: '/tiktok-shop-moderatoren', label: 'Live-Hosts' },
  { href: '/brands/ugc-creator-finden', label: 'Creator finden' },
  { href: '/creator', label: 'Für Creator' },
  { href: '/preise', label: 'Preise' },
  { href: '/wissen', label: 'Wissen' },
] as const;

const LOCALE_OPTIONS: Array<{ code: SiteLocale; short: string; label: string }> = [
  { code: 'de', short: 'DE', label: 'Deutsch (DACH)' },
  { code: 'en', short: 'EN', label: 'English (International)' },
  { code: 'zh', short: '中文', label: '简体中文 (德国出海)' },
];

export default function SiteHeader() {
  const pathname = usePathname() || '/';
  const locale = detectLocaleFromPath(pathname);
  const intl = locale === 'de' ? null : INTL_COPY[locale].header;

  const [loginOpen, setLoginOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sessionState, setSessionState] = useState<{
    creator: boolean;
    brand: boolean;
    brandAdmin: boolean;
  }>({
    creator: false,
    brand: false,
    brandAdmin: false,
  });
  const [loggingOut, setLoggingOut] = useState(false);
  const loginRef = useRef<HTMLDivElement>(null);
  const langRef = useRef<HTMLDivElement>(null);
  const mobileRef = useRef<HTMLDivElement>(null);

  const isCreatorPath =
    pathname === '/creator' ||
    pathname.startsWith('/creator/') ||
    pathname === '/en/creator' ||
    pathname === '/zh/creator';
  const isBrandWorkspacePath = pathname === '/brand' || pathname.startsWith('/brand/');
  const isCreatorLoggedIn = sessionState.creator && !(isBrandWorkspacePath && sessionState.brand);
  const isBrandLoggedIn = sessionState.brand && !isCreatorLoggedIn;

  const navItems = intl ? intl.nav : NAV_ITEMS;
  const homeHref = locale === 'de' ? '/' : `/${locale}`;
  const primaryCta = intl
    ? isCreatorPath
      ? { href: '/creator#creator-form', label: intl.primaryCreatorCta }
      : { href: INTL_COPY[locale as 'en' | 'zh'].brandSignupHref, label: intl.primaryBrandCta }
    : isCreatorPath
      ? { href: '/creator#creator-form', label: 'Kostenlos mitmachen' }
      : { href: '/brand?tab=signup', label: 'Kampagne starten' };

  useEffect(() => {
    setLoginOpen(false);
    setLangOpen(false);
    setMobileOpen(false);
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale === 'en' ? 'en' : locale === 'zh' ? 'zh-Hans' : 'de';
    }
  }, [pathname, locale]);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/session', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data || typeof data !== 'object') return;
        setSessionState({
          creator: Boolean(data.creator),
          brand: Boolean(data.brand),
          brandAdmin: Boolean(data.brandAdmin),
        });
      })
      .catch(() => {
        // Ignore network errors; keep logged-out fallback UI
      });
    return () => {
      active = false;
    };
  }, [pathname]);

  const handleAdminLinkClick = () => {
    setMobileOpen(false);
    if (pathname === '/brand' && typeof window !== 'undefined') {
      window.location.hash = 'admin';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    }
  };

  const handleLogout = async (role: 'creator' | 'brand') => {
    setLoggingOut(true);
    try {
      await fetch(role === 'creator' ? '/api/creator/logout' : '/api/brand/logout', { method: 'POST' });
    } finally {
      window.location.href = role === 'creator' ? '/konto' : '/brand/login';
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setLoginOpen(false);
        setLangOpen(false);
        setMobileOpen(false);
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (loginRef.current && !loginRef.current.contains(target)) {
        setLoginOpen(false);
      }
      if (langRef.current && !langRef.current.contains(target)) {
        setLangOpen(false);
      }
      if (mobileRef.current && !mobileRef.current.contains(target)) {
        setMobileOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, []);

  const currentLocaleShort = LOCALE_OPTIONS.find((item) => item.code === locale)?.short || 'DE';

  return (
    <header className="sticky top-0 z-40 border-b border-[#DCE2EA]/90 bg-white/95 px-3 shadow-[0_1px_2px_rgba(6,69,143,0.04)] backdrop-blur-md supports-[backdrop-filter]:bg-white/90 sm:px-6 lg:px-8">
      <div className="mx-auto flex h-[64px] max-w-[1200px] items-center justify-between gap-2 sm:h-[74px] sm:gap-3">
        <Link
          href={homeHref}
          aria-label="UGC VZ Startseite"
          className="inline-flex shrink-0 items-center rounded-[8px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06458F] focus-visible:ring-offset-2"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/ugcvz-logo-header.webp"
            alt="UGC VZ"
            width={142}
            height={46}
            className="block h-8 w-auto dark:hidden sm:h-10"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/ugcvz-logo-white.webp"
            alt="UGC VZ"
            width={142}
            height={46}
            className="hidden h-8 w-auto dark:block sm:h-10"
          />
        </Link>

        {/* Desktop Navigation */}
        <nav aria-label="Hauptnavigation" className="hidden items-center gap-4 md:flex lg:gap-5">
          {navItems.map((item) => {
            const active =
              item.href === '/brands'
                ? pathname === '/brands' || (pathname.startsWith('/brands/') && !pathname.startsWith('/brands/ugc-creator-finden'))
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`whitespace-nowrap text-sm font-semibold transition-colors duration-150 ${
                  active
                    ? 'text-[#06458F] underline decoration-[#F2072A] decoration-2 underline-offset-8'
                    : 'text-[#5C6470] hover:text-[#06458F]'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Rechts: Sprache + Dark Mode (ab md; mobil im Menue) + Creator + Anmelden + Primary CTA + Mobile Menu */}
        <div className="flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-2">
          {/* Sprachumschalter DE / EN / 中文 (Desktop-Leiste; mobil im Burger-Menue) */}
          <div ref={langRef} className="relative hidden md:block">
            <button
              type="button"
              onClick={() => setLangOpen((open) => !open)}
              aria-expanded={langOpen}
              aria-haspopup="menu"
              aria-label="Sprache wählen / Language / 语言"
              className="inline-flex h-9 items-center gap-1 rounded-[8px] border border-[#DCE2EA] bg-white px-2 text-xs font-bold text-[#202124] transition-colors hover:border-[#06458F] hover:text-[#06458F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06458F] sm:px-2.5"
            >
              <Globe2 size={14} className="text-[#06458F]" aria-hidden="true" />
              <span>{currentLocaleShort}</span>
            </button>

            {langOpen && (
              <div
                role="menu"
                aria-label="Language"
                className="absolute right-0 top-11 w-48 rounded-[12px] border border-[#DCE2EA] bg-white p-1.5 shadow-[0_1px_2px_rgba(6,69,143,.06),0_10px_28px_rgba(32,33,36,.12)]"
              >
                {LOCALE_OPTIONS.map((opt) => {
                  const targetHref = getLocalizedPath(pathname, opt.code);
                  const active = opt.code === locale;
                  return (
                    <Link
                      key={opt.code}
                      role="menuitem"
                      href={targetHref}
                      onClick={() => setLangOpen(false)}
                      className={`flex items-center justify-between rounded-[8px] px-3 py-2 text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-[#EBF2FA] text-[#06458F]'
                          : 'text-[#202124] hover:bg-[#F5F7FA]'
                      }`}
                    >
                      <span>{opt.label}</span>
                      <span className="font-mono text-[11px] opacity-75">{opt.short}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>

          {/* Optionaler Dark-Mode-Toggle (Desktop-Leiste; mobil im Burger-Menue) */}
          <ThemeToggle
            labelLight={intl ? intl.themeLight : 'Hellen Modus aktivieren'}
            labelDark={intl ? intl.themeDark : 'Dunklen Modus aktivieren'}
            className="hidden md:inline-flex"
          />

          {sessionState.brandAdmin && (
            <Link
              href="/brand#admin"
              onClick={handleAdminLinkClick}
              className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-[8px] border border-[#06458F]/35 bg-[#EBF2FA] px-3 text-xs font-semibold text-[#06458F] transition-colors hover:border-[#06458F] hover:bg-[#DCE9F8] sm:text-sm"
            >
              <ShieldCheck size={15} aria-hidden="true" />
              <span>Admin</span>
            </Link>
          )}

          {isCreatorLoggedIn ? (
            <>
              <Link
                href="/konto"
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-[8px] border border-[#1F9D55]/35 bg-[#EAF7EF] px-3 text-xs font-semibold text-[#157347] transition-colors hover:border-[#1F9D55] hover:bg-[#DCF3E5] sm:text-sm"
              >
                <UserCheck size={15} aria-hidden="true" />
                <span>Mein Konto</span>
              </Link>
              <Link
                href="/konto/kampagnen"
                className="hidden min-h-[40px] items-center whitespace-nowrap rounded-[8px] bg-[#06458F] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#053673] sm:inline-flex sm:text-sm"
              >
                Kampagnen
              </Link>
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => handleLogout('creator')}
                className="hidden min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-[8px] border border-[#DCE2EA] bg-white px-3 text-sm font-semibold text-[#5C6470] transition-colors hover:border-[#06458F] hover:text-[#06458F] disabled:opacity-50 md:inline-flex"
              >
                <LogOut size={14} aria-hidden="true" />
                <span>{loggingOut ? 'Melde ab …' : 'Abmelden'}</span>
              </button>
            </>
          ) : isBrandLoggedIn ? (
            <>
              <Link
                href="/brand"
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-[8px] bg-[#06458F] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#053673] sm:text-sm"
              >
                <UserCheck size={15} aria-hidden="true" />
                <span>Marken-Konto</span>
              </Link>
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => handleLogout('brand')}
                className="hidden min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-[8px] border border-[#DCE2EA] bg-white px-3 text-sm font-semibold text-[#5C6470] transition-colors hover:border-[#06458F] hover:text-[#06458F] disabled:opacity-50 md:inline-flex"
              >
                <LogOut size={14} aria-hidden="true" />
                <span>{loggingOut ? 'Melde ab …' : 'Abmelden'}</span>
              </button>
            </>
          ) : (
            <>
              {!isCreatorPath && (
                <Link
                  href="/creator#creator-form"
                  className="hidden min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-[8px] border border-[#F2072A]/35 bg-[#FFF5F6] px-3 text-sm font-semibold text-[#C90522] transition-colors hover:border-[#F2072A] hover:bg-[#FDECEF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06458F] focus-visible:ring-offset-2 xl:inline-flex"
                >
                  {intl ? intl.creatorSignupLabel : 'Creator anmelden'}
                </Link>
              )}

              {/* Desktop Anmelden Dropdown */}
              <div ref={loginRef} className="relative hidden md:block">
                <button
                  type="button"
                  onClick={() => setLoginOpen((open) => !open)}
                  aria-expanded={loginOpen}
                  aria-haspopup="menu"
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-[8px] border border-[#DCE2EA] bg-white px-3 text-sm font-semibold text-[#06458F] transition-colors hover:border-[#06458F] hover:bg-[#F5F7FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06458F] focus-visible:ring-offset-2"
                >
                  <span>{intl ? intl.loginLabel : 'Anmelden'}</span>
                  <ChevronDown
                    size={15}
                    aria-hidden="true"
                    className={`transition-transform duration-150 ${loginOpen ? 'rotate-180' : ''}`}
                  />
                </button>

                {loginOpen && (
                  <div
                    role="menu"
                    aria-label="Anmeldebereich wählen"
                    className="absolute right-0 top-12 w-64 rounded-[12px] border border-[#DCE2EA] bg-white p-1.5 shadow-[0_1px_2px_rgba(6,69,143,.06),0_10px_28px_rgba(32,33,36,.12)]"
                  >
                    <Link
                      role="menuitem"
                      href={locale === 'de' ? '/brand/login' : `/brand/login?lang=${locale}`}
                      onClick={() => setLoginOpen(false)}
                      className="flex flex-col rounded-[8px] px-3.5 py-2.5 text-left transition-colors hover:bg-[#F5F7FA]"
                    >
                      <span className="text-sm font-semibold text-[#06458F]">
                        {intl ? intl.loginBrandTitle : 'Als Marke'}
                      </span>
                      <span className="text-xs text-[#5C6470]">
                        {intl ? intl.loginBrandSub : 'Kampagnen und Reports'}
                      </span>
                    </Link>
                    <Link
                      role="menuitem"
                      href="/konto"
                      onClick={() => setLoginOpen(false)}
                      className="flex flex-col rounded-[8px] px-3.5 py-2.5 text-left transition-colors hover:bg-[#F5F7FA]"
                    >
                      <span className="text-sm font-semibold text-[#06458F]">
                        {intl ? intl.loginCreatorTitle : 'Als Creator'}
                      </span>
                      <span className="text-xs text-[#5C6470]">
                        {intl ? intl.loginCreatorSub : 'Bestehendes Profil öffnen'}
                      </span>
                    </Link>
                    <div className="my-1.5 border-t border-[#DCE2EA]" />
                    <Link
                      role="menuitem"
                      href="/creator#creator-form"
                      onClick={() => setLoginOpen(false)}
                      className="flex flex-col rounded-[8px] bg-[#FFF5F6] px-3.5 py-2.5 text-left transition-colors hover:bg-[#FDECEF]"
                    >
                      <span className="text-sm font-semibold text-[#C90522]">
                        {intl ? intl.loginNewCreatorTitle : 'Neu als Creator? Profil anlegen'}
                      </span>
                      <span className="text-xs text-[#5C6470]">
                        {intl ? intl.loginNewCreatorSub : 'Kostenlos registrieren · 0 % Gebühr'}
                      </span>
                    </Link>
                  </div>
                )}
              </div>

              {/* Primary Button: Directory Blue (#06458F) mit weisser Schrift */}
              <Link
                href={primaryCta.href}
                className="btn-press inline-flex min-h-[38px] items-center whitespace-nowrap rounded-[8px] bg-[#06458F] px-2.5 text-xs font-semibold text-white shadow-[0_2px_10px_rgba(6,69,143,0.22)] hover:-translate-y-[0.5px] hover:bg-[#053673] hover:shadow-[0_6px_18px_rgba(6,69,143,0.28)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06458F] focus-visible:ring-offset-2 sm:min-h-[42px] sm:px-4 sm:text-sm"
              >
                {primaryCta.label}
              </Link>
            </>
          )}

          {/* Mobile Burger Menu */}
          <div ref={mobileRef} className="relative md:hidden">
            <button
              type="button"
              onClick={() => setMobileOpen((open) => !open)}
              aria-expanded={mobileOpen}
              aria-label={mobileOpen ? 'Menü schließen' : 'Menü öffnen'}
              className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-[#DCE2EA] bg-white text-[#06458F] transition-colors hover:bg-[#F5F7FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06458F]"
            >
              {mobileOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
            </button>

            {mobileOpen && (
              <nav
                aria-label="Mobile Navigation"
                className="absolute right-0 top-12 w-64 rounded-[12px] border border-[#DCE2EA] bg-white p-2 shadow-[0_1px_2px_rgba(6,69,143,.06),0_12px_32px_rgba(32,33,36,.14)]"
              >
                <div className="space-y-0.5">
                  {navItems.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className="flex min-h-[44px] items-center rounded-[8px] px-3.5 text-sm font-semibold text-[#202124] hover:bg-[#F5F7FA] hover:text-[#06458F]"
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
                <div className="my-2 border-t border-[#DCE2EA]" />
                <div className="px-2 py-1">
                  <div className="flex items-center justify-between gap-2 px-1.5 pb-1.5">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5C6470]">
                      <Globe2 size={13} className="text-[#06458F]" aria-hidden="true" />
                      <span>Sprache &amp; Ansicht</span>
                    </span>
                    <ThemeToggle
                      labelLight={intl ? intl.themeLight : 'Hellen Modus aktivieren'}
                      labelDark={intl ? intl.themeDark : 'Dunklen Modus aktivieren'}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {LOCALE_OPTIONS.map((opt) => {
                      const targetHref = getLocalizedPath(pathname, opt.code);
                      const active = opt.code === locale;
                      return (
                        <Link
                          key={opt.code}
                          href={targetHref}
                          onClick={() => setMobileOpen(false)}
                          className={`flex min-h-[36px] items-center justify-center rounded-[8px] border text-xs font-bold transition-colors ${
                            active
                              ? 'border-[#06458F] bg-[#EBF2FA] text-[#06458F]'
                              : 'border-[#DCE2EA] bg-white text-[#202124] hover:border-[#06458F]'
                          }`}
                        >
                          {opt.short}
                        </Link>
                      );
                    })}
                  </div>
                </div>
                <div className="my-2 border-t border-[#DCE2EA]" />
                {sessionState.brandAdmin && (
                  <>
                    <Link
                      href="/brand#admin"
                      onClick={handleAdminLinkClick}
                      className="mb-1.5 flex min-h-[44px] items-center gap-2 rounded-[8px] border border-[#06458F]/30 bg-[#EBF2FA] px-3.5 text-sm font-semibold text-[#06458F] hover:bg-[#DCE9F8]"
                    >
                      <ShieldCheck size={15} aria-hidden="true" />
                      <span>Alle Marken (Admin)</span>
                    </Link>
                  </>
                )}
                {isCreatorLoggedIn ? (
                  <>
                    <p className="px-3.5 pb-1 pt-1 text-xs font-semibold text-[#157347]">Angemeldet als Creator</p>
                    <div className="space-y-0.5">
                      <Link
                        href="/konto"
                        onClick={() => setMobileOpen(false)}
                        className="flex min-h-[44px] items-center rounded-[8px] px-3.5 text-sm font-semibold text-[#06458F] hover:bg-[#F5F7FA]"
                      >
                        Mein Konto
                      </Link>
                      <Link
                        href="/konto/kampagnen"
                        onClick={() => setMobileOpen(false)}
                        className="flex min-h-[44px] items-center rounded-[8px] px-3.5 text-sm font-semibold text-[#06458F] hover:bg-[#F5F7FA]"
                      >
                        Meine Kampagnen
                      </Link>
                      <button
                        type="button"
                        disabled={loggingOut}
                        onClick={() => {
                          setMobileOpen(false);
                          void handleLogout('creator');
                        }}
                        className="flex min-h-[44px] w-full items-center gap-2 rounded-[8px] px-3.5 text-left text-sm font-semibold text-[#5C6470] hover:bg-[#F5F7FA] hover:text-[#D10523]"
                      >
                        <LogOut size={15} aria-hidden="true" />
                        <span>Abmelden</span>
                      </button>
                    </div>
                  </>
                ) : isBrandLoggedIn ? (
                  <>
                    <p className="px-3.5 pb-1 pt-1 text-xs font-semibold text-[#06458F]">Angemeldet als Marke</p>
                    <div className="space-y-0.5">
                      <Link
                        href="/brand"
                        onClick={() => setMobileOpen(false)}
                        className="flex min-h-[44px] items-center rounded-[8px] px-3.5 text-sm font-semibold text-[#06458F] hover:bg-[#F5F7FA]"
                      >
                        Marken-Konto
                      </Link>
                      <button
                        type="button"
                        disabled={loggingOut}
                        onClick={() => {
                          setMobileOpen(false);
                          void handleLogout('brand');
                        }}
                        className="flex min-h-[44px] w-full items-center gap-2 rounded-[8px] px-3.5 text-left text-sm font-semibold text-[#5C6470] hover:bg-[#F5F7FA] hover:text-[#D10523]"
                      >
                        <LogOut size={15} aria-hidden="true" />
                        <span>Abmelden</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="px-3.5 pb-1 pt-1 text-xs font-semibold text-[#5C6470]">Creator &amp; Login</p>
                    <div className="space-y-0.5">
                      <Link
                        href="/creator#creator-form"
                        onClick={() => setMobileOpen(false)}
                        className="flex min-h-[44px] items-center rounded-[8px] bg-[#FFF5F6] px-3.5 text-sm font-semibold text-[#C90522] hover:bg-[#FDECEF]"
                      >
                        {intl ? intl.loginNewCreatorTitle : 'Als Creator anmelden (kostenlos)'}
                      </Link>
                      <Link
                        href={locale === 'de' ? '/brand/login' : `/brand/login?lang=${locale}`}
                        onClick={() => setMobileOpen(false)}
                        className="flex min-h-[44px] items-center rounded-[8px] px-3.5 text-sm font-semibold text-[#06458F] hover:bg-[#F5F7FA]"
                      >
                        {intl ? intl.loginBrandTitle : 'Als Marke anmelden'}
                      </Link>
                      <Link
                        href="/konto"
                        onClick={() => setMobileOpen(false)}
                        className="flex min-h-[44px] items-center rounded-[8px] px-3.5 text-sm font-semibold text-[#06458F] hover:bg-[#F5F7FA]"
                      >
                        {intl ? intl.loginCreatorTitle : 'Creator-Konto Login'}
                      </Link>
                    </div>
                  </>
                )}
              </nav>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
