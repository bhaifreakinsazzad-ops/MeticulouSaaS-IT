import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { trackConversionEvent } from '../../domain/analytics';
import { deriveWorkspaceOnboarding, type OnboardingStepStatus } from '../../domain/onboarding';
import { formatBDTMinor } from '../../domain/pricing';
import type {
  BusinessProfileRecord,
  NotificationRecord,
  OrderRecord,
  QuoteRecord,
  SubscriptionRecord,
  SupportThreadRecord,
} from '../../domain/types';
import { AppLink } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ConsoleSkeleton } from '../../components/ui/Skeleton';
import { ErrorView, StatusLabel } from '../../components/ui/StateViews';
import { WorkspaceLayout } from './WorkspaceLayout';

const STATUS_BADGE_MAP: Record<
  OnboardingStepStatus,
  { tone: 'emerald' | 'gold' | 'blue' | 'neutral' | 'rose'; icon: 'check' | 'alert' | 'clock' | 'lock'; en: string; bn: string }
> = {
  COMPLETED: { tone: 'emerald', icon: 'check', en: 'Completed', bn: 'সম্পন্ন' },
  ACTION_REQUIRED: { tone: 'gold', icon: 'alert', en: 'Action Required', bn: 'করণীয়' },
  WAITING_FOR_REVIEW: { tone: 'blue', icon: 'clock', en: 'Waiting for Review', bn: 'পর্যালোচনায়' },
  SUBMITTED: { tone: 'blue', icon: 'clock', en: 'Submitted', bn: 'জমা হয়েছে' },
  REJECTED: { tone: 'rose', icon: 'alert', en: 'Rejected', bn: 'প্রত্যাখ্যাত' },
  BLOCKED: { tone: 'neutral', icon: 'lock', en: 'Locked Step', bn: 'অপেক্ষমাণ' },
  OPTIONAL: { tone: 'neutral', icon: 'clock', en: 'Optional', bn: 'ঐচ্ছিক' },
};

type WorkspaceLoadState = 'loading' | 'loaded' | 'partial_error' | 'error';

export const WorkspaceOverview: React.FC = () => {
  const { repo, session, locale, t } = useApp();
  const [loadState, setLoadState] = useState<WorkspaceLoadState>('loading');
  const [failedSections, setFailedSections] = useState<string[]>([]);
  const [primaryError, setPrimaryError] = useState<string | null>(null);
  const [profile, setProfile] = useState<BusinessProfileRecord | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [quotes, setQuotes] = useState<QuoteRecord[]>([]);
  const [subs, setSubs] = useState<SubscriptionRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [supportThreads, setSupportThreads] = useState<SupportThreadRecord[]>([]);
  const [productsCount, setProductsCount] = useState(0);
  const [assetsCount, setAssetsCount] = useState(0);

  const loadSeqRef = useRef(0);

  const loadWorkspace = useCallback(async () => {
    if (!session) return;
    const seq = ++loadSeqRef.current;
    setLoadState('loading');
    setFailedSections([]);
    setPrimaryError(null);

    const [profRes, ordRes, subRes, notifRes, quoteRes, prodRes, assetRes, supRes] = await Promise.all([
      repo.getBusinessProfile(),
      repo.listOrders(),
      repo.listSubscriptions(),
      repo.listNotifications(),
      repo.listQuotes(),
      repo.listProducts(),
      repo.listAssets(),
      repo.listSupportThreads(),
    ]);

    if (loadSeqRef.current !== seq) return;

    const failed: string[] = [];
    if (profRes.data) setProfile(profRes.data);
    else failed.push('profile');

    if (ordRes.data) setOrders(ordRes.data);
    else failed.push('orders');

    if (subRes.data) setSubs(subRes.data);
    else failed.push('subscriptions');

    if (notifRes.data) setNotifications(notifRes.data);
    else failed.push('notifications');

    if (quoteRes.data) setQuotes(quoteRes.data);
    else failed.push('quotes');

    if (prodRes.data) setProductsCount(prodRes.data.length);
    else failed.push('products');

    if (assetRes.data) setAssetsCount(assetRes.data.length);
    else failed.push('assets');

    if (supRes.data) setSupportThreads(supRes.data);
    else failed.push('support');

    setFailedSections(failed);

    if (failed.length === 8) {
      setPrimaryError(
        ordRes.error?.message ||
          profRes.error?.message ||
          'Failed to load workspace data. Please retry.',
      );
      setLoadState('error');
    } else if (failed.length > 0) {
      setPrimaryError(ordRes.error?.message || subRes.error?.message || quoteRes.error?.message || null);
      setLoadState('partial_error');
    } else {
      setLoadState('loaded');
    }
  }, [repo, session]);

  useEffect(() => {
    // Clear previous session state immediately on session identity change
    setProfile(null);
    setOrders([]);
    setQuotes([]);
    setSubs([]);
    setNotifications([]);
    setSupportThreads([]);
    setProductsCount(0);
    setAssetsCount(0);
    setFailedSections([]);
    setPrimaryError(null);
    if (session) {
      loadWorkspace();
    } else {
      setLoadState('loading');
    }
  }, [session?.user_id, loadWorkspace]);

  const onboarding = useMemo(
    () =>
      deriveWorkspaceOnboarding({
        session,
        profile,
        productsCount,
        assetsCount,
        orders,
        quotes,
        subscriptions: subs,
        supportThreads,
        failedSections,
      }),
    [session, profile, productsCount, assetsCount, orders, quotes, subs, supportThreads, failedSections],
  );

  useEffect(() => {
    if (loadState === 'loaded' && onboarding.readyForExecution && session) {
      trackConversionEvent('onboarding_ready', {
        locale,
        flowKey: 'workspace_overview',
        props: { orders_count: orders.length },
      });
    }
  }, [loadState, onboarding.readyForExecution, session, locale, orders.length]);

  const ordersUnavailable = failedSections.includes('orders');
  const subsUnavailable = failedSections.includes('subscriptions');
  const notifsUnavailable = failedSections.includes('notifications');

  return (
    <WorkspaceLayout>
      {loadState === 'loading' ? (
        <ConsoleSkeleton variant="workspace-overview" />
      ) : loadState === 'error' ? (
        <PageTransition className="space-y-4">
          <ErrorView
            message={
              primaryError ??
              (locale === 'bn'
                ? 'ওয়ার্কস্পেস তথ্য লোড করা সম্ভব হয়নি। অনুগ্রহ করে পুনরায় চেষ্টা করুন।'
                : 'Workspace data could not be loaded. Please retry.')
            }
            action={
              <button
                type="button"
                onClick={loadWorkspace}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-2 text-xs font-medium text-white"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{locale === 'bn' ? 'পুনরায় লোড করুন' : 'Retry Load'}</span>
              </button>
            }
          />
        </PageTransition>
      ) : (
        <PageTransition className="space-y-6">
          {loadState === 'partial_error' && (
            <div
              role="alert"
              style={{
                borderColor: 'var(--semantic-amber-border)',
                backgroundColor: 'var(--semantic-amber-bg)',
              }}
              className="rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="space-y-0.5 text-xs">
                <p className="font-semibold" style={{ color: 'var(--semantic-amber)' }}>
                  {locale === 'bn'
                    ? 'ওয়ার্কস্পেসের কিছু তথ্য আংশিকভাবে লোড হয়নি'
                    : 'Partial workspace load issue detected'}
                </p>
                <p className="text-[var(--text-secondary)]">
                  {locale === 'bn'
                    ? `অপ্রাপ্য অংশ: ${failedSections.join(', ')}। বিভ্রান্তিকর ০ দেখানো হয়নি।`
                    : `Unavailable sections: ${failedSections.join(', ')}. Retry to restore full readiness.`}
                </p>
              </div>
              <button
                type="button"
                onClick={loadWorkspace}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-gold)] bg-[var(--surface-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-gold-strong)] whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{locale === 'bn' ? 'পুনরায় চেষ্টা করুন' : 'Retry'}</span>
              </button>
            </div>
          )}

          <div className="atelier-card rounded-xl p-6 space-y-2">
            <StatusLabel
              bordered
              tone="gold"
              label={locale === 'bn' ? 'একক-ব্যবসা ওয়ার্কস্পেস' : 'Single-Business Workspace'}
            />
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
              {profile?.business_name ?? session?.display_name}
            </h1>
            {profile?.short_description && (
              <p className="text-sm text-[var(--text-secondary)]">{profile.short_description}</p>
            )}
          </div>

          {/* Single Next Required Action Banner */}
          <section
            aria-label={locale === 'bn' ? 'পরবর্তী করণীয়' : 'Next Required Action'}
            data-testid="workspace-next-action"
            className="rounded-xl border border-[var(--border-gold-strong)] bg-[var(--surface-elevated)] p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--accent-gold)]">
                  {locale === 'bn' ? 'পরবর্তী নির্ধারিত পদক্ষেপ' : 'Next Required Action'}
                </p>
                <h2 className="text-base sm:text-lg font-semibold text-[var(--text-primary)]">
                  {locale === 'bn' ? onboarding.nextAction.title_bn : onboarding.nextAction.title_en}
                </h2>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {locale === 'bn' ? onboarding.nextAction.description_bn : onboarding.nextAction.description_en}
                </p>
              </div>
              <AppLink
                to={onboarding.nextAction.target_route}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white whitespace-nowrap shrink-0"
              >
                <span>{locale === 'bn' ? onboarding.nextAction.cta_label_bn : onboarding.nextAction.cta_label_en}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </AppLink>
            </div>

            {onboarding.secondaryActions.length > 0 && (
              <div className="pt-3 border-t border-[var(--border-hairline)] flex flex-wrap items-center gap-2 text-xs">
                <span className="text-[var(--text-muted)] mr-1">
                  {locale === 'bn' ? 'আরও প্রস্তুতি ধাপ:' : 'Also ready:'}
                </span>
                {onboarding.secondaryActions.map((act) => (
                  <AppLink
                    key={act.id}
                    to={act.target_route}
                    className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-2.5 py-1 text-[var(--text-primary)] hover:border-[var(--border-gold)] transition-colors"
                  >
                    {locale === 'bn' ? act.label_bn : act.label_en} →
                  </AppLink>
                ))}
              </div>
            )}
          </section>

          {/* Clear Separation: Client Action vs Agency Review vs Payment vs Execution */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="atelier-card rounded-xl p-4 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-gold)]">
                {locale === 'bn' ? 'ক্লায়েন্ট করণীয়' : 'Client Action Required'}
              </p>
              <p className="font-tabular text-lg font-semibold text-[var(--text-primary)]">
                {onboarding.checklist.filter((c) => c.status === 'ACTION_REQUIRED' || c.status === 'REJECTED').length}
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                {locale === 'bn' ? 'ইনপুট বা অনুমোদন প্রয়োজন' : 'Inputs or sign-offs waiting on you'}
              </p>
            </div>
            <div className="atelier-card rounded-xl p-4 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--semantic-blue)' }}>
                {locale === 'bn' ? 'এজেন্সি পর্যালোচনা' : 'Pending Review'}
              </p>
              <p className="font-tabular text-lg font-semibold text-[var(--text-primary)]">
                {onboarding.checklist.filter((c) => c.status === 'WAITING_FOR_REVIEW' || c.status === 'SUBMITTED').length}
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                {locale === 'bn' ? 'ফাউন্ডার যাচাইয়ের অপেক্ষায়' : 'Submitted & awaiting founder review'}
              </p>
            </div>
            <div className="atelier-card rounded-xl p-4 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--semantic-amber)' }}>
                {locale === 'bn' ? 'পেমেন্ট অবস্থা' : 'Payment Status'}
              </p>
              <p className="font-tabular text-lg font-semibold text-[var(--text-primary)]">
                {ordersUnavailable
                  ? '—'
                  : orders.filter((o) => o.balance_due_minor > 0 && o.state !== 'CANCELLED').length}
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                {locale === 'bn' ? 'বকেয়া বা যাচাইকৃত অর্ডার' : 'Orders with pending balance'}
              </p>
            </div>
            <div className="atelier-card rounded-xl p-4 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--semantic-emerald)' }}>
                {locale === 'bn' ? 'কাজের প্রস্তুতি' : 'Execution Readiness'}
              </p>
              <p className="font-tabular text-lg font-semibold text-[var(--text-primary)]">
                {onboarding.readyForExecution
                  ? locale === 'bn'
                    ? 'প্রস্তুত'
                    : 'Ready'
                  : locale === 'bn'
                    ? 'চলমান'
                    : 'In Setup'}
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                {locale === 'bn'
                  ? 'প্রোফাইল, স্কোপ ও ইনপুট সমন্বয়'
                  : 'Profile, scope & onboarding alignment'}
              </p>
            </div>
          </div>

          {/* Factual Derived Metrics (Unavailable shows '—', never fake 0) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="atelier-card rounded-xl p-5 space-y-1">
              <p className="text-xs text-[var(--text-muted)]">{t.workspace.orders}</p>
              <p className="font-tabular text-2xl font-semibold text-[var(--text-primary)]">
                {ordersUnavailable ? '—' : orders.length}
              </p>
            </div>
            <div className="atelier-card rounded-xl p-5 space-y-1">
              <p className="text-xs text-[var(--text-muted)]">{t.workspace.subscriptions}</p>
              <p className="font-tabular text-2xl font-semibold text-[var(--text-primary)]">
                {subsUnavailable ? '—' : `${subs.filter((s) => s.status === 'ACTIVE').length} / ${subs.length}`}
              </p>
            </div>
            <div className="atelier-card rounded-xl p-5 space-y-1">
              <p className="text-xs text-[var(--text-muted)]">{t.workspace.notifications}</p>
              <p className="font-tabular text-2xl font-semibold text-[var(--accent-gold)]">
                {notifsUnavailable
                  ? '—'
                  : `${notifications.filter((n) => !n.read_at_utc).length} ${locale === 'bn' ? 'অপঠিত' : 'unread'}`}
              </p>
            </div>
          </div>

          {/* State-Derived Onboarding & Readiness Checklist (Zero fake % progress bars) */}
          <section
            aria-label={locale === 'bn' ? 'অনবোর্ডিং চেকলিস্ট' : 'Onboarding Readiness Checklist'}
            data-testid="workspace-onboarding-checklist"
            className="atelier-card rounded-xl p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                {locale === 'bn' ? 'অনবোর্ডিং ও প্রজেক্ট প্রস্তুতি চেকলিস্ট' : 'Onboarding & Engagement Checklist'}
              </h2>
              <span className="text-xs font-tabular text-[var(--text-muted)]">
                {onboarding.checklist.filter((c) => c.status === 'COMPLETED').length} / {onboarding.checklist.length}{' '}
                {locale === 'bn' ? 'ধাপ সম্পন্ন' : 'completed'}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {onboarding.checklist.map((item) => {
                const badge = STATUS_BADGE_MAP[item.status];
                return (
                  <div
                    key={item.id}
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-4 flex flex-col justify-between gap-2.5"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-tabular text-xs font-semibold text-[var(--accent-gold)]">
                          0{item.order}
                          {item.scope_label_en ? ` · ${locale === 'bn' ? item.scope_label_bn : item.scope_label_en}` : ''}
                        </span>
                        <StatusLabel
                          bordered
                          tone={badge.tone}
                          icon={badge.icon}
                          label={locale === 'bn' ? badge.bn : badge.en}
                        />
                      </div>
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        {locale === 'bn' ? item.title_bn : item.title_en}
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        {locale === 'bn' ? item.detail_bn : item.detail_en}
                      </p>
                    </div>
                    {item.target_route && item.cta_label_en && (
                      <AppLink
                        to={item.target_route}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-primary)] hover:underline self-start"
                      >
                        <span>{locale === 'bn' ? item.cta_label_bn : item.cta_label_en}</span>
                        <ArrowRight className="w-3 h-3" aria-hidden="true" />
                      </AppLink>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Per-Engagement Readiness Breakdown */}
          {onboarding.engagements.length > 0 && (
            <section
              aria-label={locale === 'bn' ? 'চলমান এনগেজমেন্টসমূহ' : 'Engagement Readiness Tracker'}
              className="atelier-card rounded-xl p-6 space-y-4"
            >
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                {locale === 'bn' ? 'এনগেজমেন্টভিত্তিক অবস্থা' : 'Per-Engagement Readiness'}
              </h2>
              <div className="space-y-2.5">
                {onboarding.engagements.map((eng) => {
                  const badge = STATUS_BADGE_MAP[eng.status];
                  return (
                    <AppLink
                      key={eng.id}
                      to={eng.target_route}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3.5 hover:border-[var(--border-gold-strong)] transition-colors"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="font-tabular text-[11px] font-semibold text-[var(--accent-gold)]">
                          {eng.kind} · {eng.code} · {locale === 'bn' ? eng.scope_summary_bn : eng.scope_summary_en}
                        </p>
                        <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                          {locale === 'bn' ? eng.title_bn : eng.title_en}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 shrink-0">
                        <span className="text-xs text-[var(--text-secondary)]">
                          {locale === 'bn' ? eng.next_step_bn : eng.next_step_en}
                        </span>
                        <StatusLabel
                          bordered
                          tone={badge.tone}
                          icon={badge.icon}
                          label={locale === 'bn' ? badge.bn : badge.en}
                        />
                      </div>
                    </AppLink>
                  );
                })}
              </div>
            </section>
          )}

          {/* Recent Orders */}
          <section className="atelier-card rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">{t.workspace.orders}</h2>
              <AppLink to="/app/orders" className="text-xs font-medium text-[var(--semantic-blue)] hover:underline whitespace-nowrap">
                {locale === 'bn' ? 'সবগুলো দেখুন →' : 'View all →'}
              </AppLink>
            </div>
            {ordersUnavailable ? (
              <p className="text-xs text-[var(--text-muted)]">
                {locale === 'bn' ? 'অর্ডার তালিকা লোড করা যায়নি।' : 'Orders list unavailable. Use Retry above.'}
              </p>
            ) : orders.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                {locale === 'bn' ? 'এখনো কোনো অর্ডার নেই।' : 'No orders recorded yet.'}
              </p>
            ) : (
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
            )}
          </section>
        </PageTransition>
      )}
    </WorkspaceLayout>
  );
};
