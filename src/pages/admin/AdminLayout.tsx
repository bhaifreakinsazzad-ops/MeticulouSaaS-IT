import React, { useEffect, useState } from 'react';
import {
  Activity,
  BadgeDollarSign,
  CheckSquare,
  FileCheck2,
  FolderKanban,
  Layers,
  LogOut,
  Menu,
  Repeat,
  Settings,
  ShieldAlert,
  Sliders,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AppLink, useRouter } from '../../router';
import { LoadingView, ErrorView, StatusLabel } from '../../components/ui/StateViews';

export const AdminLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { sessionLoading, session, signInDemo, signOut, isDemoMode, locale, t } = useApp();
  const { pathname, navigate } = useRouter();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileNavOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileNavOpen]);

  if (sessionLoading) return <LoadingView />;

  if (!session || session.role !== 'FOUNDER_ADMIN') {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 space-y-5">
        <ErrorView
          code={session ? 'FORBIDDEN' : 'UNAUTHENTICATED'}
          title={locale === 'bn' ? 'ফাউন্ডার অ্যাডমিন অ্যাক্সেস প্রয়োজন' : 'Founder Admin Access Required'}
          message={
            locale === 'bn'
              ? 'এই কনসোলটি শুধুমাত্র FOUNDER_ADMIN ভূমিকার জন্য সংরক্ষিত। প্রোডাকশনে সার্ভার-সাইড MFA ও RLS প্রযোজ্য।'
              : 'This console is restricted to FOUNDER_ADMIN. Production enforces MFA and server-side RLS.'
          }
        />
        <div className="flex flex-wrap gap-3">
          {session && !isDemoMode && !session.mfa_verified && <AppLink to="/app/security" className="underline">{locale === 'bn' ? 'দুই ধাপে যাচাই করুন' : 'Verify with authenticator'}</AppLink>}
          {isDemoMode && (
            <button
              type="button"
              onClick={async () => {
                await signInDemo('FOUNDER_ADMIN');
              }}
              className="rounded-lg bg-[var(--accent-gold)] px-5 py-2.5 text-sm font-semibold text-[#101114]"
            >
              {locale === 'bn' ? 'ডেমো ফাউন্ডার অ্যাডমিন হিসেবে প্রবেশ করুন' : 'Sign In as Demo Founder Admin'}
            </button>
          )}
          <AppLink
            to="/login"
            className="rounded-lg border border-[var(--border-hairline)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)]"
          >
            {t.nav.signIn}
          </AppLink>
        </div>
      </div>
    );
  }

  if (!isDemoMode && !session.mfa_verified) {
    return (
      <div className="mx-auto max-w-xl py-12 px-4 space-y-4">
        <h1 className="font-display text-2xl">{locale === 'bn' ? 'ফাউন্ডার পরিচয় যাচাই' : 'Founder verification'}</h1>
        <AppLink to="/app/security" className="underline">{locale === 'bn' ? 'অথেন্টিকেটর দিয়ে যাচাই করুন' : 'Verify with authenticator'}</AppLink>
      </div>
    );
  }

  const navItems = [
    { to: '/admin', label: t.admin.overview, icon: Layers, exact: true },
    { to: '/admin/payments', label: t.admin.payments, icon: CheckSquare },
    { to: '/admin/orders', label: locale === 'bn' ? 'অর্ডার, কোট ও সহায়তা' : 'Orders, Quotes & Support', icon: FolderKanban },
    { to: '/admin/deliveries', label: t.admin.deliveries, icon: FileCheck2 },
    { to: '/admin/subscriptions', label: t.admin.subscriptions, icon: Repeat },
    { to: '/admin/customers', label: t.admin.customers, icon: Users },
    { to: '/admin/catalog', label: t.admin.catalog, icon: Layers },
    { to: '/admin/prices', label: t.admin.prices, icon: BadgeDollarSign },
    { to: '/admin/plans', label: t.admin.plans, icon: Repeat },
    { to: '/admin/content', label: locale === 'bn' ? 'কনটেন্ট ও নীতিমালা' : 'Content & Policy', icon: Sliders },
    { to: '/admin/settings', label: t.admin.settings, icon: Settings },
    { to: '/admin/audit', label: t.admin.audit, icon: Activity },
  ];

  const isActive = (to: string, exact?: boolean) =>
    exact ? pathname === to : pathname === to || pathname.startsWith(`${to}/`);

  const activeItem = navItems.find((item) => isActive(item.to, item.exact)) ?? navItems[0];

  const renderSidebarBody = () => (
    <>
      <div className="px-2 pb-2 border-b border-[var(--border-hairline)] space-y-1">
        <p className="text-xs font-semibold text-[var(--accent-gold)]">{t.admin.title}</p>
        <p className="text-xs font-tabular text-[var(--text-muted)] truncate">{session.email}</p>
      </div>
      <nav aria-label="Founder admin navigation" className="space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.to, item.exact);
          return (
            <AppLink
              key={item.to}
              to={item.to}
              className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs sm:text-sm font-medium transition-colors ${
                active
                  ? 'bg-[var(--accent-primary)] text-white'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </AppLink>
          );
        })}
      </nav>

      <div className="pt-2 border-t border-[var(--border-hairline)]">
        <button
          type="button"
          onClick={async () => {
            await signOut();
            navigate('/');
          }}
          style={{ color: 'var(--semantic-rose)' }}
          className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium hover:bg-[var(--semantic-rose-bg)]"
        >
          <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{t.workspace.signOut}</span>
        </button>
      </div>
    </>
  );

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6 sm:py-8 space-y-5">
      <div className="rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-[var(--accent-gold)]">
          <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="font-medium">
            {isDemoMode
              ? t.admin.demoRoleBanner
              : session.mfa_verified
                ? locale === 'bn'
                  ? 'ফাউন্ডার অ্যাডমিন (MFA AAL2 যাচাইকৃত)'
                  : 'Founder Admin — MFA AAL2 Verified'
                : locale === 'bn'
                  ? 'সতর্কতা: প্রোডাকশন অ্যাডমিন পরিবর্তনের জন্য MFA (AAL2) যাচাই প্রয়োজন।'
                  : 'MFA AAL2 Required — Enroll & verify TOTP MFA before server-side founder mutations.'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <StatusLabel
            bordered
            tone={isDemoMode ? 'gold' : session.mfa_verified ? 'emerald' : 'rose'}
            label={session.aal ? session.aal.toUpperCase() : isDemoMode ? 'DEMO' : 'AAL1'}
          />
          <span className="font-tabular text-[var(--text-muted)] hidden sm:inline">{session.email}</span>
        </div>
      </div>

      {/* Mobile Collapsible Drawer Trigger */}
      <div className="lg:hidden flex items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-3.5 py-2.5">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-[var(--accent-gold)] truncate">{t.admin.title}</p>
          <p className="text-sm font-medium text-[var(--text-primary)] truncate">{activeItem.label}</p>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen((prev) => !prev)}
          aria-expanded={mobileNavOpen}
          aria-label={locale === 'bn' ? 'অ্যাডমিন মেনু' : 'Toggle admin menu'}
          className="inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 text-xs font-medium text-[var(--text-primary)] whitespace-nowrap shrink-0"
        >
          {mobileNavOpen ? <X className="w-4 h-4" aria-hidden="true" /> : <Menu className="w-4 h-4" aria-hidden="true" />}
          <span>{locale === 'bn' ? 'মেনু' : 'Menu'}</span>
        </button>
      </div>

      {mobileNavOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/55 backdrop-blur-xs flex"
          onClick={() => setMobileNavOpen(false)}
        >
          <aside
            className="w-72 max-w-[85vw] h-full overflow-y-auto bg-[var(--surface-elevated)] border-r border-[var(--border-gold)] p-4 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label={t.pwa.close}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            {renderSidebarBody()}
          </aside>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <aside className="hidden lg:block lg:col-span-3 atelier-card rounded-xl p-4 space-y-3 sticky top-20">
          {renderSidebarBody()}
        </aside>

        <div className="lg:col-span-9 min-w-0">{children}</div>
      </div>
    </div>
  );
};
