import React, { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { AdminQueuesDTO } from '../../data/repository';
import { formatBDTMinor } from '../../domain/pricing';
import { AppLink } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ConsoleSkeleton } from '../../components/ui/Skeleton';
import { ErrorView, StatusLabel } from '../../components/ui/StateViews';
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

  const pendingPaymentsCount =
    queues?.payments.filter((p) => p.status === 'SUBMITTED' || p.status === 'UNDER_REVIEW').length ?? 0;
  const openQuotesCount = queues?.quotes.filter((q) => q.state === 'REQUESTED').length ?? 0;
  const underfundedSubsCount =
    queues?.subscriptions.filter((s) => s.entitlement_status === 'UNDERFUNDED_REVIEW').length ?? 0;
  const openSupportCount = queues?.support_threads.filter((th) => th.status !== 'CLOSED').length ?? 0;
  const ordersWithPendingReqs =
    queues?.orders.filter((o) =>
      (o.requirements ?? []).some((r) => r.status === 'REVIEW_PENDING' || r.status === 'SUBMITTED'),
    ) ?? [];
  const pendingReqsCount = ordersWithPendingReqs.reduce(
    (sum, o) =>
      sum + (o.requirements ?? []).filter((r) => r.status === 'REVIEW_PENDING' || r.status === 'SUBMITTED').length,
    0,
  );

  const nowMs = Date.now();
  const expiringQuotes =
    queues?.quotes.filter((q) => {
      if (q.state !== 'OFFERED') return false;
      const diff = new Date(q.expires_at_utc).getTime() - nowMs;
      return diff > 0 && diff <= 48 * 3600 * 1000;
    }) ?? [];
  const rejectedOrderIds = new Set(
    queues?.payments.filter((p) => p.status === 'REJECTED').map((p) => p.order_id) ?? [],
  );
  const resubmissionOrders =
    queues?.orders.filter((o) => o.state === 'AWAITING_PAYMENT' && rejectedOrderIds.has(o.id)) ?? [];
  const prioritySubscriptions =
    queues?.subscriptions.filter(
      (s) => s.entitlement_status === 'UNDERFUNDED_REVIEW' || s.renewal_requested,
    ) ?? [];
  const urgentSupportThreads = queues?.support_threads.filter((th) => th.status === 'OPEN') ?? [];

  return (
    <AdminLayout>
      {loading ? (
        <ConsoleSkeleton variant="admin-overview" />
      ) : errorMsg || !queues ? (
        <ErrorView message={errorMsg ?? 'Could not load admin queues.'} />
      ) : (
        <PageTransition className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
              {t.admin.overview}
            </h1>
            <StatusLabel
              bordered
              tone={
                pendingPaymentsCount > 0 || openQuotesCount > 0 || underfundedSubsCount > 0 || pendingReqsCount > 0
                  ? 'gold'
                  : 'emerald'
              }
              label={
                locale === 'bn'
                  ? `অপেক্ষমাণ কাজ: ${pendingPaymentsCount + openQuotesCount + underfundedSubsCount + urgentSupportThreads.length + pendingReqsCount}`
                  : `Action Queue: ${pendingPaymentsCount + openQuotesCount + underfundedSubsCount + urgentSupportThreads.length + pendingReqsCount} pending`
              }
            />
          </div>

          {/* Action-Queue-First Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <AppLink
              to="/admin/payments"
              className="atelier-card atelier-card-interactive rounded-xl p-4 space-y-1"
            >
              <p className="text-[11px] font-medium text-[var(--text-muted)]">
                {locale === 'bn' ? 'পেমেন্ট পর্যালোচনা' : 'Pending Payments'}
              </p>
              <div className="flex items-center justify-between">
                <span className="font-tabular text-2xl font-semibold text-[var(--accent-gold)]">
                  {pendingPaymentsCount}
                </span>
                <ArrowRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
              </div>
            </AppLink>

            <AppLink
              to="/admin/orders"
              className="atelier-card atelier-card-interactive rounded-xl p-4 space-y-1"
            >
              <p className="text-[11px] font-medium text-[var(--text-muted)]">
                {locale === 'bn' ? 'খোলা কোটেশন' : 'Open Quotes'}
              </p>
              <div className="flex items-center justify-between">
                <span className="font-tabular text-2xl font-semibold text-[var(--text-primary)]">
                  {openQuotesCount}
                </span>
                <ArrowRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
              </div>
            </AppLink>

            <AppLink
              to="/admin/subscriptions"
              className="atelier-card atelier-card-interactive rounded-xl p-4 space-y-1"
            >
              <p className="text-[11px] font-medium text-[var(--text-muted)]">
                {locale === 'bn' ? 'সাবস্ক্রিপশন রিভিউ' : 'Underfunded Subs'}
              </p>
              <div className="flex items-center justify-between">
                <span
                  className="font-tabular text-2xl font-semibold"
                  style={{ color: underfundedSubsCount > 0 ? 'var(--semantic-amber)' : 'var(--text-primary)' }}
                >
                  {underfundedSubsCount}
                </span>
                <ArrowRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
              </div>
            </AppLink>

            <AppLink
              to="/admin/orders"
              className="atelier-card atelier-card-interactive rounded-xl p-4 space-y-1"
            >
              <p className="text-[11px] font-medium text-[var(--text-muted)]">
                {locale === 'bn' ? 'সক্রিয় সাপোর্ট' : 'Active Support'}
              </p>
              <div className="flex items-center justify-between">
                <span className="font-tabular text-2xl font-semibold text-[var(--text-primary)]">
                  {openSupportCount}
                </span>
                <ArrowRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
              </div>
            </AppLink>
          </div>

          {/* Truthful Ledger Metrics (Never labeled as profit) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="atelier-card rounded-xl p-5 space-y-1">
              <p className="text-xs text-[var(--text-muted)]">
                {isDemoMode
                  ? locale === 'bn'
                    ? 'মোট যাচাইকৃত প্রাপ্তি (ডেমো)'
                    : 'Gross Verified Receipts (Demo)'
                  : locale === 'bn'
                    ? 'মোট যাচাইকৃত প্রাপ্তি'
                    : 'Gross Verified Receipts'}
              </p>
              <p className="font-tabular text-xl font-semibold" style={{ color: 'var(--semantic-emerald)' }}>
                {formatBDTMinor(queues.metrics.verified_revenue_minor, locale)}
              </p>
            </div>
            <div className="atelier-card rounded-xl p-5 space-y-1">
              <p className="text-xs text-[var(--text-muted)]">
                {locale === 'bn' ? 'রেকর্ডকৃত রিফান্ড' : 'Recorded Refunds'}
              </p>
              <p className="font-tabular text-xl font-semibold" style={{ color: 'var(--semantic-rose)' }}>
                {formatBDTMinor(queues.metrics.refunded_total_minor, locale)}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-5 space-y-1">
              <p className="text-xs text-[var(--text-muted)]">
                {isDemoMode
                  ? locale === 'bn'
                    ? 'নিট যাচাইকৃত প্রাপ্তি (ডেমো)'
                    : 'Net Verified Receipts (Demo)'
                  : locale === 'bn'
                    ? 'নিট যাচাইকৃত প্রাপ্তি'
                    : 'Net Verified Receipts'}
              </p>
              <p className="font-tabular text-xl font-semibold text-[var(--accent-gold)]">
                {formatBDTMinor(queues.metrics.net_verified_revenue_minor, locale)}
              </p>
            </div>
            <div className="atelier-card rounded-xl p-5 space-y-1">
              <p className="text-xs text-[var(--text-muted)]">
                {locale === 'bn' ? 'পর্যালোচনায় পেমেন্ট' : 'Pending Verification'}
              </p>
              <p className="font-tabular text-xl font-semibold text-[var(--accent-gold)]">
                {formatBDTMinor(queues.metrics.pending_review_minor, locale)}
              </p>
            </div>
            <div className="atelier-card rounded-xl p-5 space-y-1">
              <p className="text-xs text-[var(--text-muted)]">
                {locale === 'bn' ? 'বকেয়া ব্যালেন্স' : 'Unpaid Balance'}
              </p>
              <p className="font-tabular text-xl font-semibold text-[var(--text-primary)]">
                {formatBDTMinor(queues.metrics.unpaid_balance_minor, locale)}
              </p>
            </div>
            <div className="atelier-card rounded-xl p-5 space-y-1">
              <p className="text-xs text-[var(--text-muted)]">{t.admin.orders}</p>
              <p className="font-tabular text-xl font-semibold text-[var(--text-primary)]">
                {queues.metrics.total_orders}
              </p>
              <p className="text-xs font-tabular text-[var(--text-secondary)]">
                {locale === 'bn' ? 'সক্রিয় সাবস্ক্রিপশন:' : 'Active subscriptions:'} {queues.metrics.active_subscriptions}
              </p>
            </div>
          </div>

          {/* Pending Queues Shortcuts */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="atelier-card rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">{t.admin.payments}</h2>
                <AppLink to="/admin/payments" className="text-xs font-medium text-[var(--semantic-blue)] hover:underline">
                  {locale === 'bn' ? 'কিউ খুলুন →' : 'Open queue →'}
                </AppLink>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                {pendingPaymentsCount}{' '}
                {locale === 'bn' ? 'টি পেমেন্ট যাচাইয়ের অপেক্ষায়।' : 'payment submission(s) awaiting manual review.'}
              </p>
            </div>

            <div className="atelier-card rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">{t.admin.orders}</h2>
                <AppLink to="/admin/orders" className="text-xs font-medium text-[var(--semantic-blue)] hover:underline">
                  {locale === 'bn' ? 'অর্ডার পরিচালনা →' : 'Manage orders →'}
                </AppLink>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                {openQuotesCount}{' '}
                {locale === 'bn' ? 'টি কোটেশন অনুরোধ এবং' : 'quote request(s) and'} {queues.orders.length}{' '}
                {locale === 'bn'
                  ? 'টি অর্ডার।'
                  : isDemoMode
                    ? 'total demo orders.'
                    : 'total orders.'}
              </p>
            </div>
          </div>

          {/* Priority Action Queue & Commercial Readiness Blockers */}
          <section
            aria-label={locale === 'bn' ? 'অগ্রাধিকার কর্মতালিকা' : 'Founder Priority Action Queue'}
            data-testid="founder-priority-queue"
            className="atelier-card rounded-xl p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                {locale === 'bn' ? 'ফাউন্ডার অগ্রাধিকার কর্মতালিকা' : 'Priority Action Queue & Launch Gates'}
              </h2>
              <span className="text-xs font-tabular text-[var(--text-muted)]">
                {locale === 'bn' ? 'রিয়েল-টাইম কিউ পর্যালোচনা' : 'Live Operational Queue'}
              </span>
            </div>

            <div className="space-y-2.5 text-xs">
              {queues.payments
                .filter((p) => p.status === 'SUBMITTED' || p.status === 'UNDER_REVIEW')
                .slice(0, 3)
                .map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-gold)] bg-[var(--surface-canvas)] p-3"
                  >
                    <div>
                      <span className="font-tabular font-semibold text-[var(--accent-gold)] mr-2">{p.reference_normalized}</span>
                      <span className="text-[var(--text-primary)]">
                        {p.method_id.toUpperCase()} · {formatBDTMinor(p.submitted_amount_minor, locale)}
                        {p.amount_mismatch_warning ? ` (${p.mismatch_type ?? 'MISMATCH'})` : ''}
                      </span>
                    </div>
                    <AppLink to="/admin/payments" className="font-semibold text-[var(--accent-primary)] hover:underline">
                      {locale === 'bn' ? 'পেমেন্ট যাচাই →' : 'Verify Payment →'}
                    </AppLink>
                  </div>
                ))}

              {resubmissionOrders.slice(0, 3).map((ord) => (
                <div
                  key={`resub-${ord.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--semantic-rose-border)] bg-[var(--surface-canvas)] p-3"
                >
                  <div>
                    <span className="font-tabular font-semibold text-[var(--semantic-rose)] mr-2">
                      {locale === 'bn' ? 'পুনঃপেমেন্ট সতর্কতা' : 'RESUBMISSION WATCH'} · {ord.order_code}
                    </span>
                    <span className="text-[var(--text-primary)]">
                      {ord.business_name} · {formatBDTMinor(ord.balance_due_minor, locale)}
                    </span>
                  </div>
                  <AppLink to="/admin/payments" className="font-semibold text-[var(--accent-primary)] hover:underline">
                    {locale === 'bn' ? 'পেমেন্ট ইতিহাস দেখুন →' : 'Review Payments →'}
                  </AppLink>
                </div>
              ))}

              {queues.quotes
                .filter((q) => q.state === 'REQUESTED')
                .slice(0, 3)
                .map((qt) => (
                  <div
                    key={qt.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-tabular font-semibold text-[var(--accent-gold)] mr-2">{qt.quote_code}</span>
                      <span className="text-[var(--text-primary)] truncate">{qt.brief_notes}</span>
                    </div>
                    <AppLink to="/admin/orders" className="font-semibold text-[var(--accent-primary)] hover:underline whitespace-nowrap">
                      {locale === 'bn' ? 'দর প্রস্তাব দিন →' : 'Issue Offer →'}
                    </AppLink>
                  </div>
                ))}

              {expiringQuotes.slice(0, 3).map((qt) => (
                <div
                  key={`exp-${qt.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-gold)] bg-[var(--surface-canvas)] p-3"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-tabular font-semibold text-[var(--semantic-amber)] mr-2">
                      {locale === 'bn' ? 'মেয়াদ শেষ হচ্ছে' : 'EXPIRING OFFER'} · {qt.quote_code}
                    </span>
                    <span className="text-[var(--text-primary)]">
                      {formatBDTMinor(qt.offered_amount_minor, locale)} · {new Date(qt.expires_at_utc).toLocaleDateString()}
                    </span>
                  </div>
                  <AppLink to="/admin/orders" className="font-semibold text-[var(--accent-primary)] hover:underline whitespace-nowrap">
                    {locale === 'bn' ? 'কোটেশন দেখুন →' : 'Review Quote →'}
                  </AppLink>
                </div>
              ))}

              {queues.orders
                .filter((o) => o.state === 'CONFIRMED' || o.state === 'IN_PROGRESS' || o.state === 'REVISION_REQUESTED')
                .slice(0, 3)
                .map((ord) => (
                  <div
                    key={ord.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3"
                  >
                    <div>
                      <span className="font-tabular font-semibold text-[var(--accent-gold)] mr-2">{ord.order_code}</span>
                      <span className="text-[var(--text-primary)]">
                        {ord.business_name} · {t.orderStates[ord.state]}
                      </span>
                    </div>
                    <AppLink to="/admin/deliveries" className="font-semibold text-[var(--accent-primary)] hover:underline">
                      {locale === 'bn' ? 'ডেলিভারি প্রকাশ →' : 'Publish Delivery →'}
                    </AppLink>
                  </div>
                ))}

              {prioritySubscriptions.slice(0, 3).map((sub) => (
                <div
                  key={`sub-${sub.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-gold)] bg-[var(--surface-canvas)] p-3"
                >
                  <div>
                    <span className="font-tabular font-semibold text-[var(--semantic-amber)] mr-2">
                      {sub.entitlement_status === 'UNDERFUNDED_REVIEW'
                        ? 'UNDERFUNDED REVIEW'
                        : 'RENEWAL REQUESTED'}
                    </span>
                    <span className="text-[var(--text-primary)]">
                      {locale === 'bn' ? sub.plan_name_bn : sub.plan_name_en}
                    </span>
                  </div>
                  <AppLink to="/admin/subscriptions" className="font-semibold text-[var(--accent-primary)] hover:underline">
                    {locale === 'bn' ? 'প্ল্যান পরিচালনা →' : 'Manage Plan →'}
                  </AppLink>
                </div>
              ))}

              {urgentSupportThreads.slice(0, 3).map((th) => (
                <div
                  key={`sup-${th.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--semantic-blue-border)] bg-[var(--surface-canvas)] p-3"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-tabular font-semibold text-[var(--semantic-blue)] mr-2">
                      {locale === 'bn' ? 'খোলা সাপোর্ট' : 'OPEN SUPPORT'}
                    </span>
                    <span className="text-[var(--text-primary)] truncate">{th.subject}</span>
                  </div>
                  <AppLink to="/admin/orders" className="font-semibold text-[var(--accent-primary)] hover:underline whitespace-nowrap">
                    {locale === 'bn' ? 'উত্তর দিন →' : 'Reply Thread →'}
                  </AppLink>
                </div>
              ))}

              {ordersWithPendingReqs.slice(0, 3).map((ord) => (
                <div
                  key={`reqrev-${ord.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-gold)] bg-[var(--surface-canvas)] p-3"
                >
                  <div>
                    <span className="font-tabular font-semibold text-[var(--accent-gold)] mr-2">
                      {locale === 'bn' ? 'অনবোর্ডিং ইনপুট যাচাই' : 'ONBOARDING REVIEW'} · {ord.order_code}
                    </span>
                    <span className="text-[var(--text-primary)]">{ord.business_name}</span>
                  </div>
                  <AppLink to="/admin/orders" className="font-semibold text-[var(--accent-primary)] hover:underline">
                    {locale === 'bn' ? 'ইনপুট পর্যালোচনা →' : 'Review Inputs →'}
                  </AppLink>
                </div>
              ))}

              <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 flex flex-wrap items-center justify-between gap-2 text-[var(--text-secondary)]">
                <span>
                  {locale === 'bn'
                    ? 'বাণিজ্যিক হোল্ড গেট: ১৪৫টি উৎস রেট অনুমোদনাধীন (Price = null) এবং প্রোডাকশন পেমেন্ট রিসিভার কনফিগারেশন অপেক্ষমাণ।'
                    : 'Commercial Hold Gate: 145 canonical source rates remain inactive (price_minor = null) and manual receiver activation requires founder sign-off.'}
                </span>
                <div className="flex flex-wrap gap-3">
                  <AppLink to="/admin/prices" className="font-semibold text-[var(--accent-gold)] hover:underline">
                    {t.admin.prices} →
                  </AppLink>
                  <AppLink to="/admin/settings" className="font-semibold text-[var(--accent-primary)] hover:underline">
                    {t.admin.settings} →
                  </AppLink>
                </div>
              </div>
            </div>
          </section>
        </PageTransition>
      )}
    </AdminLayout>
  );
};
