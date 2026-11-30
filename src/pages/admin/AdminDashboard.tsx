import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { AdminQueuesDTO } from '../../data/repository';
import { formatBDTMinor } from '../../domain/pricing';
import { AppLink } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ConsoleSkeleton } from '../../components/ui/Skeleton';
import { ErrorView } from '../../components/ui/StateViews';
import { AdminLayout } from './AdminLayout';

export const AdminDashboardPage: React.FC = () => {
  const { repo, session, locale, t, isDemoMode } = useApp();
  const [queues, setQueues] = useState<AdminQueuesDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (session?.role !== 'FOUNDER_ADMIN') {
      setLoading(false);
      return;
    }
    repo.adminListQueues().then((res) => {
      if (res.data) setQueues(res.data);
      if (res.error) setErrorMsg(res.error.message);
      setLoading(false);
    });
  }, [repo, session]);

  return (
    <AdminLayout>
      {loading ? (
        <ConsoleSkeleton variant="admin-overview" />
      ) : errorMsg || !queues ? (
        <ErrorView message={errorMsg ?? 'Could not load admin queues.'} />
      ) : (
        <PageTransition className="space-y-6">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
            {t.admin.overview}
          </h1>

          {/* Verified vs Pending vs Unpaid Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 space-y-1">
              <p className="text-xs text-[var(--text-muted)]">
                {isDemoMode
                  ? locale === 'bn'
                    ? 'যাচাইকৃত নগদ (ডেমো)'
                    : 'Verified Cash (Demo)'
                  : locale === 'bn'
                    ? 'যাচাইকৃত নগদ'
                    : 'Verified Cash'}
              </p>
              <p className="font-tabular text-xl font-semibold text-emerald-400">
                {formatBDTMinor(queues.metrics.verified_revenue_minor, locale)}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 space-y-1">
              <p className="text-xs text-[var(--text-muted)]">
                {locale === 'bn' ? 'পর্যালোচনায় পেমেন্ট' : 'Pending Verification'}
              </p>
              <p className="font-tabular text-xl font-semibold text-[#C6A66D]">
                {formatBDTMinor(queues.metrics.pending_review_minor, locale)}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 space-y-1">
              <p className="text-xs text-[var(--text-muted)]">
                {locale === 'bn' ? 'বকেয়া ব্যালেন্স' : 'Unpaid Balance'}
              </p>
              <p className="font-tabular text-xl font-semibold text-[var(--text-primary)]">
                {formatBDTMinor(queues.metrics.unpaid_balance_minor, locale)}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 space-y-1">
              <p className="text-xs text-[var(--text-muted)]">{t.admin.orders}</p>
              <p className="font-tabular text-xl font-semibold text-[var(--text-primary)]">
                {queues.metrics.total_orders} · Active subs: {queues.metrics.active_subscriptions}
              </p>
            </div>
          </div>

          {/* Pending Queues Shortcuts */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">{t.admin.payments}</h2>
                <AppLink to="/admin/payments" className="text-xs text-[#2459E0] dark:text-sky-400 hover:underline">
                  Open queue →
                </AppLink>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                {queues.payments.filter((p) => p.status === 'SUBMITTED' || p.status === 'UNDER_REVIEW').length}{' '}
                {locale === 'bn' ? 'টি পেমেন্ট যাচাইয়ের অপেক্ষায়।' : 'payment submission(s) awaiting manual review.'}
              </p>
            </div>

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">{t.admin.orders}</h2>
                <AppLink to="/admin/orders" className="text-xs text-[#2459E0] dark:text-sky-400 hover:underline">
                  Manage orders →
                </AppLink>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                {queues.quotes.filter((q) => q.state === 'REQUESTED').length}{' '}
                {locale === 'bn' ? 'টি কোটেশন অনুরোধ এবং' : 'quote request(s) and'} {queues.orders.length}{' '}
                {locale === 'bn' ? 'টি অর্ডার।' : 'total demo orders.'}
              </p>
            </div>
          </div>
        </PageTransition>
      )}
    </AdminLayout>
  );
};
