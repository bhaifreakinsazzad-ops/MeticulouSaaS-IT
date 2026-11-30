import React from 'react';
import {
  Activity,
  BadgeDollarSign,
  CheckSquare,
  FileCheck2,
  FolderKanban,
  Layers,
  LogOut,
  Repeat,
  Settings,
  ShieldAlert,
  Sliders,
  Users,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AppLink, useRouter } from '../../router';
import { ErrorView } from '../../components/ui/StateViews';

export const AdminLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { session, signInDemo, signOut, isDemoMode, locale, t } = useApp();
  const { pathname, navigate } = useRouter();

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
          {isDemoMode && (
            <button
              type="button"
              onClick={async () => {
                await signInDemo('FOUNDER_ADMIN');
              }}
              className="rounded-lg bg-[#C6A66D] px-5 py-2.5 text-sm font-semibold text-[#101114]"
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

  const navItems = [
    { to: '/admin', label: t.admin.overview, icon: Layers, exact: true },
    { to: '/admin/payments', label: t.admin.payments, icon: CheckSquare },
    { to: '/admin/orders', label: t.admin.orders, icon: FolderKanban },
    { to: '/admin/deliveries', label: t.admin.deliveries, icon: FileCheck2 },
    { to: '/admin/subscriptions', label: t.admin.subscriptions, icon: Repeat },
    { to: '/admin/customers', label: t.admin.customers, icon: Users },
    { to: '/admin/catalog', label: t.admin.catalog, icon: Layers },
    { to: '/admin/prices', label: t.admin.prices, icon: BadgeDollarSign },
    { to: '/admin/plans', label: t.admin.plans, icon: Repeat },
    { to: '/admin/content', label: t.admin.content, icon: Sliders },
    { to: '/admin/settings', label: t.admin.settings, icon: Settings },
    { to: '/admin/audit', label: t.admin.audit, icon: Activity },
  ];

  const isActive = (to: string, exact?: boolean) =>
    exact ? pathname === to : pathname === to || pathname.startsWith(`${to}/`);

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-8 space-y-6">
      <div className="rounded-xl border border-[#C6A66D]/50 bg-[var(--surface-elevated)] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-[#C6A66D]">
          <ShieldAlert className="w-4 h-4 shrink-0" />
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
        <span className="font-tabular text-[var(--text-muted)]">
          {session.email} {session.aal ? `· ${session.aal.toUpperCase()}` : ''}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <aside className="lg:col-span-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-4 space-y-3">
          <p className="px-2 text-xs font-semibold text-[#C6A66D]">{t.admin.title}</p>
          <nav aria-label="Founder admin navigation" className="grid grid-cols-2 lg:grid-cols-1 gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.to, item.exact);
              return (
                <AppLink
                  key={item.to}
                  to={item.to}
                  className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs sm:text-sm font-medium transition-colors ${
                    active
                      ? 'bg-[#2459E0] text-white'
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
              className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-rose-400 hover:bg-rose-500/10"
            >
              <LogOut className="w-4 h-4" />
              <span>{t.workspace.signOut}</span>
            </button>
          </div>
        </aside>

        <div className="lg:col-span-9 min-w-0">{children}</div>
      </div>
    </div>
  );
};
