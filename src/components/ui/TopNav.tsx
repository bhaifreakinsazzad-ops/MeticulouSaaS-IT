import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Menu, Moon, ShoppingBag, Sparkles, Sun, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AppLink, useRouter } from '../../router';
import { PWAInstallButton } from './PWAInstallButton';

/**
 * Top Navigation Bar adhering strictly to the 3-zone architectural header contract:
 * Zone 1: Single-line canonical wordmark ("MeticulouSaaS IT")
 * Zone 2: Concise single-line navigation links + optional desktop Services Mega-Panel
 * Zone 3: 1 primary CTA ("Find My Solution" / "সঠিক সমাধান খুঁজুন" -> /#solution-finder) + mobile menu toggle
 * Sticky header height stays <= 64px (< 8% on mobile viewports) to preserve reading area.
 */
export const TopNav: React.FC = () => {
  const { t, locale, setLocale, theme, toggleTheme, cart, session, isDemoMode, unreadNotifications, repo, catalog } =
    useApp();
  const { pathname } = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [servicesMegaOpen, setServicesMegaOpen] = useState(false);
  const megaContainerRef = useRef<HTMLDivElement | null>(null);
  const backendConfigured = repo.getAuthCapabilities().backend_configured;

  const isActive = (prefix: string) =>
    prefix === '/' ? pathname === '/' : pathname === prefix || pathname.startsWith(`${prefix}/`);

  const accountRoute = session?.role === 'FOUNDER_ADMIN' ? '/admin' : session ? '/app' : '/login';
  const accountLabel =
    session?.role === 'FOUNDER_ADMIN'
      ? t.nav.admin
      : session
        ? `${t.nav.workspace}${unreadNotifications > 0 ? ` (${unreadNotifications})` : ''}`
        : t.nav.signIn;

  // Close menus on route navigation or Escape key
  useEffect(() => {
    setMobileMenuOpen(false);
    setServicesMegaOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setServicesMegaOpen(false);
        setMobileMenuOpen(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (megaContainerRef.current && !megaContainerRef.current.contains(e.target as Node)) {
        setServicesMegaOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, []);

  return (
    <div className="w-full">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-[var(--accent-primary)] focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        {t.common.skipToContent}
      </a>

      {/* Non-sticky top utility ribbon (Environment status, BN/EN switcher, Theme, Cart, Founder shortcut, PWA) */}
      <div className="border-b border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-xs text-[var(--text-secondary)]">
        <div className="mx-auto max-w-7xl px-3 sm:px-6 py-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold tracking-wide text-[var(--accent-gold)] whitespace-nowrap">
              {isDemoMode
                ? t.common.demoBadge
                : backendConfigured
                  ? locale === 'bn'
                    ? 'লাইভ'
                    : 'Live'
                  : locale === 'bn'
                    ? 'ক্যাটালগ মোড'
                    : 'Catalog Mode'}
            </span>
            <span aria-hidden="true" className="text-[var(--text-muted)]">
              ·
            </span>
            <span className="truncate text-[var(--text-muted)] hidden xs:inline sm:inline">{t.marketStrategy}</span>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
            <div className="inline-flex items-center rounded-md border border-[var(--border-hairline)] p-0.5 bg-[var(--surface-canvas)]">
              <button
                type="button"
                onClick={() => setLocale('bn')}
                aria-pressed={locale === 'bn'}
                className={`px-2 py-1 text-[11px] sm:text-xs font-medium rounded-[4px] transition-colors whitespace-nowrap shrink-0 ${
                  locale === 'bn'
                    ? 'bg-[var(--accent-primary)] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                বাংলা
              </button>
              <button
                type="button"
                onClick={() => setLocale('en')}
                aria-pressed={locale === 'en'}
                className={`px-2 py-1 text-[11px] sm:text-xs font-medium rounded-[4px] transition-colors whitespace-nowrap shrink-0 ${
                  locale === 'en'
                    ? 'bg-[var(--accent-primary)] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? t.common.lightTheme : t.common.darkTheme}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-2.5 py-1.5 text-[11px] sm:text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-gold)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0"
            >
              {theme === 'dark' ? (
                <Sun className="w-3.5 h-3.5 text-[var(--accent-gold)]" aria-hidden="true" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-[var(--accent-gold)]" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">{theme === 'dark' ? t.common.lightTheme : t.common.darkTheme}</span>
            </button>

            <AppLink
              to="/cart"
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-2.5 py-1.5 text-[11px] sm:text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-gold)] transition-colors whitespace-nowrap shrink-0 tabular-nums"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-[var(--accent-gold)]" aria-hidden="true" />
              <span>
                {t.nav.cart} ({cart.length})
              </span>
            </AppLink>

            {session?.role === 'FOUNDER_ADMIN' && (
              <AppLink
                to="/admin"
                className="hidden md:inline-flex items-center text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--accent-gold)] underline-offset-4 hover:underline whitespace-nowrap shrink-0"
              >
                {t.nav.admin}
              </AppLink>
            )}

            <PWAInstallButton />
          </div>
        </div>
      </div>

      {/* Sticky 3-Zone Header (Height <= 64px so mobile sticky height < 15% cap) */}
      <header className="sticky top-0 z-40 h-14 sm:h-16 border-b border-[var(--border-hairline)] bg-[var(--surface-glass)] backdrop-blur-md">
        <div className="mx-auto max-w-7xl h-full px-3 sm:px-6 flex items-center justify-between gap-3 lg:gap-6">
          {/* Zone 1: Brand wordmark */}
          <AppLink
            to="/"
            className="font-display text-lg lg:text-xl font-semibold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0 flex items-center gap-2"
          >
            <span>{t.brandName}</span>
            <span
              aria-hidden="true"
              className="hidden lg:inline-block h-1.5 w-1.5 rotate-45 bg-[var(--accent-gold)]"
            />
          </AppLink>

          {/* Zone 2: Concise single-line links + Services Quick Directory */}
          <nav aria-label="Primary" className="hidden md:flex items-center gap-3.5 lg:gap-6 text-xs lg:text-sm font-medium">
            <div ref={megaContainerRef} className="relative flex items-center gap-1">
              <AppLink
                to="/services"
                className={`whitespace-nowrap shrink-0 transition-colors hover:text-[var(--text-primary)] ${
                  isActive('/services')
                    ? 'text-[var(--text-primary)] underline underline-offset-8 decoration-[var(--accent-gold)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {t.nav.services}
              </AppLink>
              <button
                type="button"
                aria-expanded={servicesMegaOpen}
                aria-label={locale === 'bn' ? 'বিভাগসমূহের মেনু' : 'Toggle departments menu'}
                onClick={() => setServicesMegaOpen((v) => !v)}
                className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-150 ${servicesMegaOpen ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>

              {servicesMegaOpen && catalog && (
                <div className="absolute left-0 top-full mt-3 w-[560px] rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-5 shadow-2xl z-50">
                  <div className="flex items-center justify-between pb-3 mb-3 border-b border-[var(--border-hairline)]">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-gold)]">
                      {locale === 'bn' ? '৭টি ডিজিটাল বিভাগ' : '7 Digital Departments'}
                    </p>
                    <AppLink
                      to="/preview/launchsite"
                      onClick={() => setServicesMegaOpen(false)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-primary)] hover:underline whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.tryPreviewCta}</span>
                    </AppLink>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {catalog.departments.map((dept) => (
                      <AppLink
                        key={dept.id}
                        to={`/services?dept=${dept.id}`}
                        onClick={() => setServicesMegaOpen(false)}
                        className="rounded-lg border border-transparent p-2.5 hover:border-[var(--border-gold)] hover:bg-[var(--surface-canvas)] transition-colors flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                            <span className="font-tabular text-[var(--accent-gold)] mr-1.5">{dept.id}</span>
                            {locale === 'bn' ? dept.name_bn : dept.name_en}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)] line-clamp-1 mt-0.5">
                            {locale === 'bn' ? dept.description_bn : dept.description_en}
                          </p>
                        </div>
                        <span className="font-tabular text-[11px] text-[var(--text-muted)] shrink-0">
                          {dept.service_ids.length}
                        </span>
                      </AppLink>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <AppLink
              to="/solutions"
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[var(--text-primary)] ${
                isActive('/solutions')
                  ? 'text-[var(--text-primary)] underline underline-offset-8 decoration-[var(--accent-gold)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {t.nav.solutions}
            </AppLink>
            <AppLink
              to="/plans"
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[var(--text-primary)] ${
                isActive('/plans')
                  ? 'text-[var(--text-primary)] underline underline-offset-8 decoration-[var(--accent-gold)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {t.nav.plans}
            </AppLink>
            <AppLink
              to="/search"
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[var(--text-primary)] ${
                isActive('/search')
                  ? 'text-[var(--text-primary)] underline underline-offset-8 decoration-[var(--accent-gold)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {t.nav.search}
            </AppLink>
            <AppLink
              to={accountRoute}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[var(--text-primary)] ${
                isActive('/app') || isActive('/admin') || isActive('/login')
                  ? 'text-[var(--text-primary)] underline underline-offset-8 decoration-[var(--accent-gold)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {accountLabel}
            </AppLink>
          </nav>

          {/* Zone 3: 1 primary CTA + mobile drawer button */}
          <div className="flex items-center gap-2 shrink-0">
            <AppLink
              to="/#solution-finder"
              className="hidden sm:inline-flex items-center justify-center rounded-lg bg-[var(--accent-primary)] px-3 lg:px-4 py-2 text-xs lg:text-sm font-medium text-white hover:bg-[var(--accent-primary-hover)] transition-colors whitespace-nowrap shrink-0"
            >
              {t.primaryCta}
            </AppLink>

            <button
              type="button"
              aria-label={mobileMenuOpen ? t.pwa.close : locale === 'bn' ? 'মেনু খুলুন' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--text-primary)]"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-b border-[var(--border-gold)] bg-[var(--surface-elevated)] px-4 py-4 space-y-3 shadow-xl"
        >
          <div className="grid grid-cols-2 gap-2 text-sm font-medium">
            {[
              { to: '/services', label: t.nav.services },
              { to: '/solutions', label: t.nav.solutions },
              { to: '/plans', label: t.nav.plans },
              { to: '/search', label: t.nav.search },
              { to: '/preview/launchsite', label: t.nav.preview },
              { to: accountRoute, label: accountLabel },
            ].map((item) => (
              <AppLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileMenuOpen(false)}
                className={`min-h-[44px] flex items-center rounded-lg border px-3 py-2.5 transition-colors ${
                  isActive(item.to)
                    ? 'border-[var(--border-gold-strong)] bg-[var(--surface-canvas)] text-[var(--text-primary)]'
                    : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
                }`}
              >
                <span className="truncate">{item.label}</span>
              </AppLink>
            ))}
            {session?.role === 'FOUNDER_ADMIN' && (
              <AppLink
                to="/admin"
                onClick={() => setMobileMenuOpen(false)}
                className="col-span-2 min-h-[44px] flex items-center justify-between rounded-lg border border-[var(--border-hairline)] px-3 py-2.5 text-[var(--text-primary)]"
              >
                <span>{t.nav.admin}</span>
                <span className="font-tabular text-xs text-[var(--accent-gold)]">AAL2</span>
              </AppLink>
            )}
          </div>

          <AppLink
            to="/#solution-finder"
            onClick={() => setMobileMenuOpen(false)}
            className="flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-semibold text-white whitespace-nowrap"
          >
            {t.primaryCta}
          </AppLink>
        </nav>
      )}
    </div>
  );
};
