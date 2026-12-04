import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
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
import { StatusLabel } from '../../components/ui/StateViews';
import { WorkspaceLayout } from './WorkspaceLayout';

const STATUS_BADGE_MAP: Record<
  OnboardingStepStatus,
  { tone: 'emerald' | 'gold' | 'blue' | 'neutral'; icon: 'check' | 'alert' | 'clock' | 'lock'; en: string; bn: string }
> = {
  COMPLETED: { tone: 'emerald', icon: 'check', en: 'Completed', bn: 'সম্পন্ন' },
  ACTION_REQUIRED: { tone: 'gold', icon: 'alert', en: 'Action Required', bn: 'করণীয়' },
  WAITING_FOR_REVIEW: { tone: 'blue', icon: 'clock', en: 'Waiting for Review', bn: 'পর্যালোচনায়' },
  BLOCKED: { tone: 'neutral', icon: 'lock', en: 'Locked Step', bn: 'অপেক্ষমাণ' },
  OPTIONAL: { tone: 'neutral', icon: 'clock', en: 'Optional', bn: 'ঐচ্ছিক' },
};

export const WorkspaceOverview: React.FC = () => {
  const { repo, session, locale, t } = useApp();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<BusinessProfileRecord | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [quotes, setQuotes] = useState<QuoteRecord[]>([]);
  const [subs, setSubs] = useState<SubscriptionRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [supportThreads, setSupportThreads] = useState<SupportThreadRecord[]>([]);
  const [productsCount, setProductsCount] = useState(0);
  const [assetsCount, setAssetsCount] = useState(0);

  useEffect(() => {
    if (!session) return;
    let active = true;
    setLoading(true);
    Promise.all([
      repo.getBusinessProfile(),
      repo.listOrders(),
      repo.listSubscriptions(),
      repo.listNotifications(),
      repo.listQuotes(),
      repo.listProducts(),
      repo.listAssets(),
      repo.listSupportThreads(),
    ]).then(([profRes, ordRes, subRes, notifRes, quoteRes, prodRes, assetRes, supRes]) => {
      if (!active) return;
      if (profRes.data) setProfile(profRes.data);
      if (ordRes.data) setOrders(ordRes.data);
      if (subRes.data) setSubs(subRes.data);
      if (notifRes.data) setNotifications(notifRes.data);
      if (quoteRes.data) setQuotes(quoteRes.data);
      if (prodRes.data) setProductsCount(prodRes.data.length);
      if (assetRes.data) setAssetsCount(assetRes.data.length);
      if (supRes.data) setSupportThreads(supRes.data);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [repo, session]);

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
      }),
    [session, profile, productsCount, assetsCount, orders, quotes, subs, supportThreads],
  );

  useEffect(() => {
    if (!loading && onboarding.readyForExecution && session) {
      trackConversionEvent('onboarding_ready', {
        locale,
        flowKey: session.user_id,
        props: { orders_count: orders.length },
      });
    }
  }, [loading, onboarding.readyForExecution, session, locale, orders.length]);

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

          {/* Single Next Required Action Banner */}
          <section
            aria-label={locale === 'bn' ? 'পরবর্তী করণীয়' : 'Next Required Action'}
            data-testid="workspace-next-action"
            className="rounded-xl border border-[var(--border-gold-strong)] bg-[var(--surface-elevated)] p-5 flex flex-wrap items-center justify-between gap-4"
          >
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
          </section>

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
