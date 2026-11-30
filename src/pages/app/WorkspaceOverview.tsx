import React, { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBDTMinor } from '../../domain/pricing';
import type { BusinessProfileRecord, NotificationRecord, OrderRecord, SubscriptionRecord } from '../../domain/types';
import { AppLink } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ConsoleSkeleton } from '../../components/ui/Skeleton';
import { StatusLabel } from '../../components/ui/StateViews';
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
          <div className="atelier-card rounded-xl p-6 space-y-2">
            <StatusLabel
              bordered
              tone="gold"
              label={locale === 'bn' ? 'একক-ব্যবসা ওয়ার্কস্পেস' : 'Single-Business Workspace'}
            />
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
              {profile?.business_name ?? session?.display_name}
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">{profile?.short_description}</p>
          </div>

          {/* Factual Derived Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="atelier-card rounded-xl p-5 space-y-1">
              <p className="text-xs text-[var(--text-muted)]">{t.workspace.orders}</p>
              <p className="font-tabular text-2xl font-semibold text-[var(--text-primary)]">{orders.length}</p>
            </div>
            <div className="atelier-card rounded-xl p-5 space-y-1">
              <p className="text-xs text-[var(--text-muted)]">{t.workspace.subscriptions}</p>
              <p className="font-tabular text-2xl font-semibold text-[var(--text-primary)]">
                {subs.filter((s) => s.status === 'ACTIVE').length} / {subs.length}
              </p>
            </div>
            <div className="atelier-card rounded-xl p-5 space-y-1">
              <p className="text-xs text-[var(--text-muted)]">{t.workspace.notifications}</p>
              <p className="font-tabular text-2xl font-semibold text-[var(--accent-gold)]">
                {notifications.filter((n) => !n.read_at_utc).length} {locale === 'bn' ? 'অপঠিত' : 'unread'}
              </p>
            </div>
          </div>

          {/* Recent Orders */}
          <section className="atelier-card rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">{t.workspace.orders}</h2>
              <AppLink to="/app/orders" className="text-xs font-medium text-[var(--semantic-blue)] hover:underline whitespace-nowrap">
                {locale === 'bn' ? 'সবগুলো দেখুন →' : 'View all →'}
              </AppLink>
            </div>
            <div className="space-y-3">
              {orders.slice(0, 4).map((ord) => (
                <AppLink
                  key={ord.id}
                  to={`/app/orders/${ord.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-4 hover:border-[var(--border-gold-strong)] transition-colors"
                >
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-tabular text-xs font-semibold text-[var(--accent-gold)]">{ord.order_code}</p>
                    <p className="text-sm font-medium text-[var(--text-primary)] truncate">{ord.brief_summary}</p>
                  </div>
                  <div className="flex items-center gap-3 text-xs shrink-0">
                    <span className="font-tabular text-[var(--text-secondary)]">
                      {formatBDTMinor(ord.total_payable_minor, locale)}
                    </span>
                    <StatusLabel
                      bordered
                      tone={ord.state === 'COMPLETED' ? 'emerald' : ord.state === 'CANCELLED' ? 'rose' : 'gold'}
                      label={t.orderStates[ord.state]}
                    />
                    <ArrowRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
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
