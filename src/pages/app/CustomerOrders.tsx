import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBDTMinor, formatDhakaTime } from '../../domain/pricing';
import type { OrderRecord, OrderState } from '../../domain/types';
import { AppLink } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ConsoleSkeleton } from '../../components/ui/Skeleton';
import { EmptyView, ErrorView, StatusLabel } from '../../components/ui/StateViews';
import { WorkspaceLayout } from './WorkspaceLayout';

export const CustomerOrdersPage: React.FC = () => {
  const { repo, session, locale, t } = useApp();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [filterState, setFilterState] = useState<'ALL' | OrderState>('ALL');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const reqSeqRef = useRef(0);

  const loadOrders = useCallback(async () => {
    if (!session) return;
    const seq = ++reqSeqRef.current;
    setLoading(true);
    setErrorMsg(null);
    const res = await repo.listOrders();
    if (reqSeqRef.current !== seq) return;
    if (res.error) {
      setErrorMsg(locale === 'bn' && res.error.messageBn ? res.error.messageBn : res.error.message);
      setLoading(false);
      return;
    }
    setOrders(res.data ?? []);
    setLoading(false);
  }, [repo, session, locale]);

  useEffect(() => {
    setOrders([]);
    setErrorMsg(null);
    if (session) {
      loadOrders();
    } else {
      setLoading(false);
    }
  }, [session?.user_id, loadOrders]);

  const filtered = filterState === 'ALL' ? orders : orders.filter((o) => o.state === filterState);

  return (
    <WorkspaceLayout>
      <PageTransition className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.workspace.orders}</h1>
          <select
            value={filterState}
            onChange={(e) => setFilterState(e.target.value as 'ALL' | OrderState)}
            aria-label="Filter orders by status"
            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
          >
            <option value="ALL">{locale === 'bn' ? 'সকল অবস্থা' : 'All Statuses'}</option>
            {(Object.keys(t.orderStates) as OrderState[]).map((st) => (
              <option key={st} value={st}>
                {t.orderStates[st]}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <ConsoleSkeleton variant="list" rows={4} />
        ) : errorMsg ? (
          <ErrorView
            message={errorMsg}
            action={
              <button
                type="button"
                onClick={loadOrders}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-2 text-xs font-medium text-white"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{locale === 'bn' ? 'পুনরায় লোড' : 'Retry'}</span>
              </button>
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyView title={locale === 'bn' ? 'কোনো অর্ডার পাওয়া যায়নি' : 'No matching orders found'} />
        ) : (
          <div className="space-y-3">
            {filtered.map((ord) => (
              <AppLink
                key={ord.id}
                to={`/app/orders/${ord.id}`}
                className="atelier-card atelier-card-interactive block rounded-xl p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-tabular text-xs font-semibold text-[var(--accent-gold)]">
                        {ord.order_code}
                      </span>
                      <StatusLabel
                        bordered
                        tone={ord.state === 'COMPLETED' ? 'emerald' : ord.state === 'CANCELLED' ? 'rose' : 'gold'}
                        label={t.orderStates[ord.state]}
                      />
                    </div>
                    <p className="text-base font-semibold text-[var(--text-primary)]">{ord.brief_summary}</p>
                    <p className="text-xs font-tabular text-[var(--text-muted)]">
                      {formatDhakaTime(ord.created_at_utc, locale)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right font-tabular text-sm">
                      <p className="font-semibold text-[var(--text-primary)]">
                        {formatBDTMinor(ord.total_payable_minor, locale)}
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">
                        {locale === 'bn' ? 'বকেয়া:' : 'Due:'} {formatBDTMinor(ord.balance_due_minor, locale)}
                      </p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
                  </div>
                </div>
              </AppLink>
            ))}
          </div>
        )}
      </PageTransition>
    </WorkspaceLayout>
  );
};
