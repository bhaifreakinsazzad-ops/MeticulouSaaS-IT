import React, { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBDTMinor } from '../../domain/pricing';
import type { BusinessProfileRecord, NotificationRecord, OrderRecord, SubscriptionRecord } from '../../domain/types';
import { AppLink } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ConsoleSkeleton } from '../../components/ui/Skeleton';
import { WorkspaceLayout } from './WorkspaceLayout';

export const WorkspaceOverview: React.FC = () => {
  const { repo, session, locale, t } = useApp();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<BusinessProfileRecord | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [subs, setSubs] = useState<SubscriptionRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);

  useEffect(() => {
    if (!session) return;
    let active = true;
    setLoading(true);
    Promise.all([
      repo.getBusinessProfile(),
      repo.listOrders(),
      repo.listSubscriptions(),
      repo.listNotifications(),
    ]).then(([profRes, ordRes, subRes, notifRes]) => {
      if (!active) return;
      if (profRes.data) setProfile(profRes.data);
      if (ordRes.data) setOrders(ordRes.data);
      if (subRes.data) setSubs(subRes.data);
      if (notifRes.data) setNotifications(notifRes.data);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [repo, session]);

  return (
    <WorkspaceLayout>
      {loading ? (
        <ConsoleSkeleton variant="workspace-overview" />
      ) : (
        <PageTransition className="space-y-6">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-2">
            <p className="text-xs font-semibold text-[#C6A66D]">
              {locale === 'bn' ? 'একক-ব্যবসা ওয়ার্কস্পেস' : 'Single-Business Workspace'}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
              {profile?.business_name ?? session?.display_name}
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">{profile?.short_description}</p>
          </div>

          {/* Factual Derived Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 space-y-1">
              <p className="text-xs text-[var(--text-muted)]">{t.workspace.orders}</p>
              <p className="font-tabular text-2xl font-semibold text-[var(--text-primary)]">{orders.length}</p>
            </div>
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 space-y-1">
              <p className="text-xs text-[var(--text-muted)]">{t.workspace.subscriptions}</p>
              <p className="font-tabular text-2xl font-semibold text-[var(--text-primary)]">
                {subs.filter((s) => s.status === 'ACTIVE').length} / {subs.length}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 space-y-1">
              <p className="text-xs text-[var(--text-muted)]">{t.workspace.notifications}</p>
              <p className="font-tabular text-2xl font-semibold text-[#C6A66D]">
                {notifications.filter((n) => !n.read_at_utc).length} {locale === 'bn' ? 'অপঠিত' : 'unread'}
              </p>
            </div>
          </div>

          {/* Recent Orders */}
          <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">{t.workspace.orders}</h2>
              <AppLink to="/app/orders" className="text-xs font-medium text-[#2459E0] dark:text-sky-400 hover:underline">
                {locale === 'bn' ? 'সবগুলো দেখুন →' : 'View all →'}
              </AppLink>
            </div>
            <div className="space-y-3">
              {orders.slice(0, 4).map((ord) => (
                <AppLink
                  key={ord.id}
                  to={`/app/orders/${ord.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-4 hover:border-[#C6A66D]"
                >
                  <div>
                    <p className="font-tabular text-xs font-semibold text-[#C6A66D]">{ord.order_code}</p>
                    <p className="text-sm font-medium text-[var(--text-primary)]">{ord.brief_summary}</p>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <span className="font-tabular text-[var(--text-secondary)]">
                      {formatBDTMinor(ord.total_payable_minor, locale)}
                    </span>
                    <span className="font-medium text-[var(--text-primary)]">{t.orderStates[ord.state]}</span>
                    <ArrowRight className="w-4 h-4 text-[var(--text-muted)]" />
                  </div>
                </AppLink>
              ))}
            </div>
          </section>
        </PageTransition>
      )}
    </WorkspaceLayout>
  );
};
