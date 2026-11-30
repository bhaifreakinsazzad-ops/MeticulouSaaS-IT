import React from 'react';
import { Bell, Briefcase, CreditCard, FileText, FolderArchive, Layers, LifeBuoy, LogOut, Package, ShoppingBag } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AppLink, useRouter } from '../../router';
import { ErrorView } from '../../components/ui/StateViews';

export const WorkspaceLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { session, signOut, t, locale, unreadNotifications } = useApp();
  const { pathname, navigate } = useRouter();

  if (!session) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 space-y-4">
        <ErrorView
          code="UNAUTHENTICATED"
          title={locale === 'bn' ? 'ওয়ার্কস্পেসে প্রবেশ করতে সাইন ইন করুন' : 'Sign in to access Workspace'}
          message={
            locale === 'bn'
              ? 'গ্রাহক ওয়ার্কস্পেস দেখতে অনুগ্রহ করে সাইন ইন করুন।'
              : 'Sign in with a demo customer account to access the Customer Workspace.'
          }
        />
        <AppLink
          to={`/login?redirect=${encodeURIComponent(pathname)}`}
          className="inline-flex rounded-lg bg-[#2459E0] px-5 py-2.5 text-sm font-medium text-white"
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
    { to: '/app/support', label: t.workspace.support, icon: LifeBuoy },
    {
      to: '/app/notifications',
      label: `${t.workspace.notifications}${unreadNotifications > 0 ? ` (${unreadNotifications})` : ''}`,
      icon: Bell,
    },
  ];

  const isActive = (to: string, exact?: boolean) =>
    exact ? pathname === to : pathname === to || pathname.startsWith(`${to}/`);

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      <aside className="lg:col-span-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-4 space-y-4">
        <div className="px-2 pb-3 border-b border-[var(--border-hairline)] space-y-1">
          <p className="text-xs font-semibold text-[#C6A66D]">{t.workspace.title}</p>
          <p className="text-sm font-semibold text-[var(--text-primary)] truncate">{session.display_name}</p>
          <p className="text-xs font-tabular text-[var(--text-muted)] truncate">{session.email}</p>
        </div>

        <nav aria-label="Workspace navigation" className="grid grid-cols-2 lg:grid-cols-1 gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.to, item.exact);
            return (
              <AppLink
                key={item.to}
                to={item.to}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs sm:text-sm font-medium transition-colors ${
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
  );
};
