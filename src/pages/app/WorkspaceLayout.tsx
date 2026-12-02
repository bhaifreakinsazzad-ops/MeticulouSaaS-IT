import React, { useEffect, useState } from 'react';
import {
  Bell,
  ShieldCheck,
  Briefcase,
  CreditCard,
  FileText,
  FolderArchive,
  Layers,
  LifeBuoy,
  LogOut,
  Menu,
  Package,
  ShoppingBag,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AppLink, useRouter } from '../../router';
import { LoadingView, ErrorView } from '../../components/ui/StateViews';

export const WorkspaceLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { sessionLoading, session, signOut, t, locale, unreadNotifications } = useApp();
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

  if (!session) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 space-y-4">
        <ErrorView
          code="UNAUTHENTICATED"
          title={locale === 'bn' ? 'ওয়ার্কস্পেসে প্রবেশ করতে সাইন ইন করুন' : 'Sign in to access Workspace'}
          message={
            locale === 'bn'
              ? 'গ্রাহক ওয়ার্কস্পেস দেখতে অনুগ্রহ করে সাইন ইন করুন।'
              : 'Sign in to see your projects, orders and files.'
          }
        />
        <AppLink
          to={`/login?redirect=${encodeURIComponent(pathname)}`}
          className="inline-flex rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-5 py-2.5 text-sm font-medium text-white"
        >
          {t.checkout.goToLogin}
        </AppLink>
      </div>
    );
  }

  const navItems = [
    { to: '/app', label: t.workspace.overview, icon: Layers, exact: true },
    { to: '/app/orders', label: t.workspace.orders, icon: ShoppingBag },
    { to: '/app/subscriptions', label: t.workspace.subscriptions, icon: CreditCard },
    { to: '/app/billing', label: t.workspace.billing, icon: FileText },
    { to: '/app/files', label: t.workspace.files, icon: FolderArchive },
    { to: '/app/business', label: t.workspace.business, icon: Briefcase },
    { to: '/app/products', label: t.workspace.products, icon: Package },
    { to: '/app/assets', label: t.workspace.assets, icon: FolderArchive },
    { to: '/app/security', label: locale === 'bn' ? 'অ্যাকাউন্ট সুরক্ষা' : 'Account security', icon: ShieldCheck },
    { to: '/app/support', label: t.workspace.support, icon: LifeBuoy },
    {
      to: '/app/notifications',
      label: `${t.workspace.notifications}${unreadNotifications > 0 ? ` (${unreadNotifications})` : ''}`,
      icon: Bell,
    },
  ];

  const isActive = (to: string, exact?: boolean) =>
    exact ? pathname === to : pathname === to || pathname.startsWith(`${to}/`);

  const activeItem = navItems.find((item) => isActive(item.to, item.exact)) ?? navItems[0];

  const renderSidebarBody = () => (
    <>
      <div className="px-2 pb-3 border-b border-[var(--border-hairline)] space-y-1">
        <p className="text-xs font-semibold text-[var(--accent-gold)]">{t.workspace.title}</p>
        <p className="text-sm font-semibold text-[var(--text-primary)] truncate">{session.display_name}</p>
        <p className="text-xs font-tabular text-[var(--text-muted)] truncate">{session.email}</p>
      </div>

      <nav aria-label="Workspace navigation" className="space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.to, item.exact);
          return (
            <AppLink
              key={item.to}
              to={item.to}
              className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs sm:text-sm font-medium transition-colors ${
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
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6 sm:py-8 space-y-4 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-8 lg:items-start">
      {/* Mobile Collapsible Drawer Trigger */}
      <div className="lg:hidden flex items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-3.5 py-2.5">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-[var(--accent-gold)] truncate">{t.workspace.title}</p>
          <p className="text-sm font-medium text-[var(--text-primary)] truncate">{activeItem.label}</p>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen((prev) => !prev)}
          aria-expanded={mobileNavOpen}
          aria-label={locale === 'bn' ? 'ওয়ার্কস্পেস মেনু' : 'Toggle workspace menu'}
          className="inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 text-xs font-medium text-[var(--text-primary)] whitespace-nowrap shrink-0"
        >
          {mobileNavOpen ? <X className="w-4 h-4" aria-hidden="true" /> : <Menu className="w-4 h-4" aria-hidden="true" />}
          <span>{locale === 'bn' ? 'মেনু' : 'Menu'}</span>
        </button>
      </div>

      {/* Mobile Drawer Overlay */}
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

      {/* Desktop Rail */}
      <aside className="hidden lg:block lg:col-span-3 atelier-card rounded-xl p-4 space-y-4 sticky top-20">
        {renderSidebarBody()}
      </aside>

      <div className="lg:col-span-9 min-w-0">{children}</div>
    </div>
  );
};
