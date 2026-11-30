import React, { useState } from 'react';
import { Menu, Moon, ShoppingBag, Sun, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AppLink, useRouter } from '../../router';
import { PWAInstallButton } from './PWAInstallButton';

/**
 * Top Navigation Bar adhering strictly to the 3-zone contract:
 * Zone 1: Single-line canonical wordmark ("MeticulouSaaS IT")
 * Zone 2: 5 concise single-line text links (Services, Solutions, Plans, Search, Sign In / Workspace)
 * Zone 3: 1 primary CTA ("Start a Project" / "আপনার প্রয়োজন বলুন")
 * Plus an accessible mobile drawer and non-sticky utility ribbon for BN/EN toggle, theme, cart, and PWA install.
 */
export const TopNav: React.FC = () => {
  const { t, locale, setLocale, theme, toggleTheme, cart, session, isDemoMode, unreadNotifications, repo } = useApp();
  const { pathname } = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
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

  return (
    <div className="w-full">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-[#2459E0] focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        {t.common.skipToContent}
      </a>

      {/* Non-sticky top utility strip (BN/EN, Theme, Cart, Admin, Install, Demo label) */}
      <div className="border-b border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-xs text-[var(--text-secondary)]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-medium text-[#C6A66D] whitespace-nowrap">
              {isDemoMode
                ? t.common.demoBadge
                : backendConfigured
                  ? 'Live'
                  : locale === 'bn'
                    ? 'ক্যাটালগ মোড'
                    : 'Catalog Mode'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate text-[var(--text-muted)]">{t.marketStrategy}</span>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <div className="inline-flex items-center rounded-lg border border-[var(--border-hairline)] p-0.5 bg-[var(--surface-canvas)]">
              <button
                type="button"
                onClick={() => setLocale('bn')}
                aria-pressed={locale === 'bn'}
                className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  locale === 'bn'
                    ? 'bg-[#2459E0] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                বাংলা
              </button>
              <button
                type="button"
                onClick={() => setLocale('en')}
                aria-pressed={locale === 'en'}
                className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  locale === 'en'
                    ? 'bg-[#2459E0] text-white'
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" aria-hidden="true" /> : <Moon className="w-3.5 h-3.5" aria-hidden="true" />}
              <span className="hidden sm:inline">{theme === 'dark' ? t.common.lightTheme : t.common.darkTheme}</span>
            </button>

            <AppLink
              to="/cart"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[#C6A66D] transition-colors whitespace-nowrap shrink-0 tabular-nums"
            >
              <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {t.nav.cart} ({cart.length})
              </span>
            </AppLink>

            <AppLink
              to="/admin"
              className="hidden sm:inline-flex items-center text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline-offset-4 hover:underline whitespace-nowrap shrink-0"
            >
              {t.nav.admin}
            </AppLink>

            <PWAInstallButton />
          </div>
        </div>
      </div>

      {/* Sticky 3-Zone Header (Height <= 60px so mobile sticky height < 15% cap) */}
      <header className="sticky top-0 z-40 h-14 sm:h-16 border-b border-[var(--border-hairline)] bg-[var(--surface-canvas)]/95 backdrop-blur-sm">
        <div className="mx-auto max-w-7xl h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Brand wordmark only */}
          <AppLink
            to="/"
            className="font-display text-lg sm:text-xl font-semibold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0"
          >
            {t.brandName}
          </AppLink>

          {/* Zone 2: 5 concise single-line links */}
          <nav aria-label="Primary" className="hidden md:flex items-center gap-6 text-sm font-medium">
            <AppLink
              to="/services"
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[var(--text-primary)] ${
                isActive('/services')
                  ? 'text-[var(--text-primary)] underline underline-offset-8 decoration-[#C6A66D]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {t.nav.services}
            </AppLink>
            <AppLink
              to="/solutions"
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[var(--text-primary)] ${
                isActive('/solutions')
                  ? 'text-[var(--text-primary)] underline underline-offset-8 decoration-[#C6A66D]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {t.nav.solutions}
            </AppLink>
            <AppLink
              to="/plans"
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[var(--text-primary)] ${
                isActive('/plans')
                  ? 'text-[var(--text-primary)] underline underline-offset-8 decoration-[#C6A66D]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {t.nav.plans}
            </AppLink>
            <AppLink
              to="/search"
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[var(--text-primary)] ${
                isActive('/search')
                  ? 'text-[var(--text-primary)] underline underline-offset-8 decoration-[#C6A66D]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {t.nav.search}
            </AppLink>
            <AppLink
              to={accountRoute}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[var(--text-primary)] ${
                isActive('/app') || isActive('/admin') || isActive('/login')
                  ? 'text-[var(--text-primary)] underline underline-offset-8 decoration-[#C6A66D]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {accountLabel}
            </AppLink>
          </nav>

          {/* Zone 3: 1 primary CTA + mobile drawer button */}
          <div className="flex items-center gap-2 shrink-0">
            <AppLink
              to="/services"
              className="hidden sm:inline-flex items-center justify-center rounded-lg bg-[#2459E0] px-4 py-2 text-xs sm:text-sm font-medium text-white hover:bg-[#1D49BD] transition-colors whitespace-nowrap shrink-0"
            >
              {t.primaryCta}
            </AppLink>

            <button
              type="button"
              aria-label={mobileMenuOpen ? t.pwa.close : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-[var(--border-hairline)] text-[var(--text-primary)]"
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
          className="md:hidden border-b border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-4 py-4 space-y-2"
        >
          <div className="grid grid-cols-2 gap-2 text-sm font-medium">
            <AppLink
              to="/services"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-lg border border-[var(--border-hairline)] px-3 py-2.5 text-[var(--text-primary)]"
            >
              {t.nav.services}
            </AppLink>
            <AppLink
              to="/solutions"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-lg border border-[var(--border-hairline)] px-3 py-2.5 text-[var(--text-primary)]"
            >
              {t.nav.solutions}
            </AppLink>
            <AppLink
              to="/plans"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-lg border border-[var(--border-hairline)] px-3 py-2.5 text-[var(--text-primary)]"
            >
              {t.nav.plans}
            </AppLink>
            <AppLink
              to="/search"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-lg border border-[var(--border-hairline)] px-3 py-2.5 text-[var(--text-primary)]"
            >
              {t.nav.search}
            </AppLink>
            <AppLink
              to="/preview/launchsite"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-lg border border-[var(--border-hairline)] px-3 py-2.5 text-[var(--text-primary)]"
            >
              {t.nav.preview}
            </AppLink>
            <AppLink
              to={accountRoute}
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-lg border border-[var(--border-hairline)] px-3 py-2.5 text-[var(--text-primary)]"
            >
              {accountLabel}
            </AppLink>
            <AppLink
              to="/admin"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-lg border border-[var(--border-hairline)] px-3 py-2.5 text-[var(--text-primary)] col-span-2"
            >
              {t.nav.admin}
            </AppLink>
          </div>
          <AppLink
            to="/services"
            onClick={() => setMobileMenuOpen(false)}
            className="block w-full text-center rounded-lg bg-[#2459E0] px-4 py-2.5 text-sm font-medium text-white"
          >
            {t.primaryCta}
          </AppLink>
        </nav>
      )}
    </div>
  );
};
