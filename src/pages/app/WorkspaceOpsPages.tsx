import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, RefreshCw, Send } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBDTMinor, formatDhakaTime } from '../../domain/pricing';
import type {
  NotificationRecord,
  OrderRecord,
  ReceiptRecord,
  SubscriptionRecord,
  SupportThreadRecord,
} from '../../domain/types';
import { AppLink, useRouter } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ConsoleSkeleton } from '../../components/ui/Skeleton';
import { EmptyView, ErrorView, StatusLabel } from '../../components/ui/StateViews';
import { WorkspaceLayout } from './WorkspaceLayout';

export const SubscriptionsPage: React.FC = () => {
  const { repo, session, locale, t, toast } = useApp();
  const [subs, setSubs] = useState<SubscriptionRecord[]>([]);
  const [policyVersion, setPolicyVersion] = useState('MSIT-POLICY-v1');
  const [renewalConsent, setRenewalConsent] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const seqRef = useRef(0);

  const load = useCallback(async () => {
    if (!session) return;
    const seq = ++seqRef.current;
    setLoading(true);
    setErrorMsg(null);
    const [res, settingsRes] = await Promise.all([repo.listSubscriptions(), repo.getContentSettings()]);
    if (seqRef.current !== seq) return;
    if (res.error) {
      setErrorMsg(locale === 'bn' && res.error.messageBn ? res.error.messageBn : res.error.message);
    } else if (res.data) {
      setSubs(res.data);
    }
    if (settingsRes.data?.universal_policy_version) {
      setPolicyVersion(settingsRes.data.universal_policy_version);
    }
    setLoading(false);
  }, [repo, session, locale]);

  useEffect(() => {
    setSubs([]);
    setErrorMsg(null);
    if (session) load();
    else setLoading(false);
  }, [session?.user_id, load]);

  return (
    <WorkspaceLayout>
      <PageTransition className="space-y-6">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.workspace.subscriptions}</h1>
          <p className="text-xs text-[var(--text-muted)]">
            {locale === 'bn'
              ? 'সাবস্ক্রিপশন মেয়াদ: প্রতি সক্রিয় চক্রের জন্য নির্ধারিত ৩০ দিন — ম্যানুয়াল পেমেন্ট যাচাইয়ের পর ফাউন্ডার দ্বারা সক্রিয় হয়।'
              : 'Billing basis: Fixed 30-day cycles activated manually after payment verification.'}
          </p>
        </div>
        {errorMsg && <ErrorView message={errorMsg} />}
        {loading ? (
          <ConsoleSkeleton variant="list" rows={2} />
        ) : subs.length === 0 ? (
          <EmptyView title={locale === 'bn' ? 'কোনো সাবস্ক্রিপশন নেই' : 'No subscriptions yet'} />
        ) : (
          <div className="space-y-4">
            {subs.map((sub) => (
              <div
                key={sub.id}
                data-testid={`customer-subscription-${sub.id}`}
                className="atelier-card rounded-xl p-6 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-tabular text-xs font-semibold text-[var(--accent-gold)]">
                        {sub.plan_id}
                      </span>
                      <StatusLabel
                        bordered
                        tone={sub.status === 'ACTIVE' ? 'emerald' : sub.status === 'CANCELLED' ? 'rose' : 'gold'}
                        label={t.subscriptionStates[sub.status]}
                      />
                      {sub.entitlement_status && sub.entitlement_status !== sub.status && (
                        <StatusLabel
                          bordered
                          tone={sub.entitlement_status === 'UNDERFUNDED_REVIEW' || sub.entitlement_status === 'SUSPENDED' ? 'rose' : 'neutral'}
                          label={
                            sub.entitlement_status === 'UNDERFUNDED_REVIEW'
                              ? locale === 'bn'
                                ? 'অর্থায়ন পর্যালোচনা'
                                : 'Funding Review'
                              : sub.entitlement_status === 'SUSPENDED'
                                ? locale === 'bn'
                                  ? 'স্থগিত'
                                  : 'Suspended'
                                : sub.entitlement_status === 'EXCEPTION_APPROVED'
                                  ? locale === 'bn'
                                    ? 'বিশেষ অনুমোদিত'
                                    : 'Exception Approved'
                                  : sub.entitlement_status === 'ACTIVE'
                                    ? locale === 'bn'
                                      ? 'সক্রিয় অধিকার'
                                      : 'Entitled'
                                    : sub.entitlement_status
                          }
                        />
                      )}
                    </div>
                    <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                      {locale === 'bn' ? sub.plan_name_bn : sub.plan_name_en}
                    </h2>
                  </div>
                  <span className="font-tabular text-sm font-semibold text-[var(--text-primary)]">
                    {formatBDTMinor(sub.monthly_amount_minor, locale)} / {locale === 'bn' ? '৩০ দিন' : '30d'}
                  </span>
                </div>
                {sub.entitlement_status === 'UNDERFUNDED_REVIEW' && (
                  <div
                    style={{
                      borderColor: 'var(--semantic-amber-border)',
                      backgroundColor: 'var(--semantic-amber-bg)',
                      color: 'var(--semantic-amber)',
                    }}
                    className="rounded-lg border p-3 text-xs font-medium"
                  >
                    {locale === 'bn'
                      ? 'এই সাবস্ক্রিপশনের সংশ্লিষ্ট অর্ডারে রিফান্ড রেকর্ড হওয়ায় ফাউন্ডার রিভিউ চলমান রয়েছে।'
                      : sub.entitlement_note || 'Funding status is under founder review following a payment refund.'}
                  </div>
                )}
                <p className="text-xs text-[var(--text-secondary)]">
                  {locale === 'bn' ? sub.allowance_summary_bn : sub.allowance_summary_en}
                </p>
                {sub.period_end_utc && (
                  <p className="text-xs font-tabular text-[var(--text-muted)]">
                    {locale === 'bn' ? 'মেয়াদ শেষ (৩০-দিনের চক্র):' : 'Period end (30-day cycle):'}{' '}
                    {formatDhakaTime(sub.period_end_utc, locale)}
                  </p>
                )}
                {sub.cycles && sub.cycles.length > 0 && (
                  <div className="pt-2 border-t border-[var(--border-hairline)] space-y-1 text-xs font-tabular">
                    {sub.cycles.map((c) => {
                      const cycleStatusLabel =
                        c.status === 'PAID_READY'
                          ? locale === 'bn'
                            ? 'পরিশোধিত · সক্রিয়ণের অপেক্ষায়'
                            : 'Paid · Ready to Activate'
                          : c.status === 'ACTIVE'
                            ? locale === 'bn'
                              ? 'সক্রিয়'
                              : 'Active'
                            : c.status === 'PENDING_PAYMENT'
                              ? locale === 'bn'
                                ? 'পেমেন্ট অপেক্ষমাণ'
                                : 'Awaiting Payment'
                              : c.status === 'COMPLETED'
                                ? locale === 'bn'
                                  ? 'সম্পন্ন'
                                  : 'Completed'
                                : c.status === 'CANCELLED'
                                  ? locale === 'bn'
                                    ? 'বাতিল'
                                    : 'Cancelled'
                                  : c.status;
                      return (
                        <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 text-[var(--text-muted)]">
                          <span>
                            {locale === 'bn' ? `চক্র #${c.cycle_number} (৩০-দিনের চক্র)` : `Cycle #${c.cycle_number} (30-day cycle)`} ·{' '}
                            {cycleStatusLabel}
                          </span>
                          {c.period_end_utc && <span>→ {c.period_end_utc.slice(0, 10)}</span>}
                        </div>
                      );
                    })}
                  </div>
                )}
                {sub.status !== 'PENDING' && sub.status !== 'CANCELLED' && !sub.renewal_requested && (
                  <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2.5">
                    <label className="flex items-start gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                      <input
                        type="checkbox"
                        data-testid={`renewal-consent-${sub.id}`}
                        checked={Boolean(renewalConsent[sub.id])}
                        onChange={(e) => setRenewalConsent((prev) => ({ ...prev, [sub.id]: e.target.checked }))}
                        className="mt-0.5 accent-[var(--accent-primary)]"
                      />
                      <span>
                        {locale === 'bn'
                          ? `আমি পরবর্তী নির্ধারিত ৩০-দিনের নবায়ন চক্রের জন্য সক্রিয় নীতিমালা (${policyVersion}) স্বীকার করছি।`
                          : `I explicitly accept active policy (${policyVersion}) for a manual fixed 30-day renewal order.`}
                      </span>
                    </label>
                    <button
                      type="button"
                      data-testid={`request-renewal-${sub.id}`}
                      disabled={!renewalConsent[sub.id]}
                      onClick={async () => {
                        setErrorMsg(null);
                        const res = await repo.requestSubscriptionRenewal(sub.id, {
                          policy_accepted: Boolean(renewalConsent[sub.id]),
                          policy_version: policyVersion,
                          idempotency_key: `ren-${sub.id}-${Date.now()}`,
                        });
                        if (res.error) setErrorMsg(locale === 'bn' && res.error.messageBn ? res.error.messageBn : res.error.message);
                        else {
                          setRenewalConsent((prev) => ({ ...prev, [sub.id]: false }));
                          toast.success(locale === 'bn' ? 'নবায়ন অর্ডার তৈরি হয়েছে।' : 'Renewal order created.');
                          await load();
                        }
                      }}
                      className="rounded-lg border border-[var(--border-hairline)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-gold)] disabled:opacity-50"
                    >
                      {locale === 'bn' ? 'ম্যানুয়াল নবায়ন অর্ডার তৈরি করুন' : 'Create Manual Renewal Order'}
                    </button>
                  </div>
                )}
                {sub.renewal_requested && (
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="text-xs font-medium text-[var(--accent-gold)]">
                      {locale === 'bn'
                        ? 'নবায়ন অর্ডার তৈরি হয়েছে — পেমেন্ট যাচাইয়ের পর সক্রিয় হবে'
                        : 'Renewal order created — submit payment for founder activation'}
                    </p>
                    {sub.pending_renewal_order_id && (
                      <AppLink
                        to={`/checkout/${sub.pending_renewal_order_id}`}
                        className="rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-3.5 py-1.5 text-xs font-medium text-white"
                      >
                        {locale === 'bn' ? 'নবায়ন পেমেন্ট জমা দিন' : 'Submit Renewal Payment'}
                      </AppLink>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </PageTransition>
    </WorkspaceLayout>
  );
};

export const BillingPage: React.FC = () => {
  const { repo, session, locale, t, isDemoMode } = useApp();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const seqRef = useRef(0);

  const loadBilling = useCallback(async () => {
    if (!session) return;
    const seq = ++seqRef.current;
    setLoading(true);
    setErrorMsg(null);
    const ordRes = await repo.listOrders();
    if (seqRef.current !== seq) return;
    if (ordRes.error) {
      setErrorMsg(locale === 'bn' && ordRes.error.messageBn ? ordRes.error.messageBn : ordRes.error.message);
      setLoading(false);
      return;
    }
    const allOrders = ordRes.data ?? [];
    setOrders(allOrders);
    const details = await Promise.all(allOrders.map((o) => repo.getOrder(o.id)));
    if (seqRef.current !== seq) return;
    const allReceipts: ReceiptRecord[] = [];
    for (const d of details) {
      if (d.data) allReceipts.push(...d.data.receipts);
    }
    setReceipts(allReceipts);
    setLoading(false);
  }, [repo, session, locale]);

  useEffect(() => {
    setOrders([]);
    setReceipts([]);
    setErrorMsg(null);
    if (session) loadBilling();
    else setLoading(false);
  }, [session?.user_id, loadBilling]);

  return (
    <WorkspaceLayout>
      <PageTransition className="space-y-6">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.workspace.billing}</h1>
        {errorMsg && (
          <ErrorView
            message={errorMsg}
            action={
              <button
                type="button"
                onClick={loadBilling}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-2 text-xs font-medium text-white"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{locale === 'bn' ? 'পুনরায় লোড' : 'Retry'}</span>
              </button>
            }
          />
        )}
        {loading ? (
          <ConsoleSkeleton variant="detail" />
        ) : (
          <div className="space-y-6">
            <section className="atelier-card rounded-xl p-6 space-y-3">
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                {isDemoMode
                  ? locale === 'bn'
                    ? 'রসিদসমূহ (ডেমো)'
                    : 'Demo Receipts'
                  : locale === 'bn'
                    ? 'যাচাইকৃত রসিদসমূহ'
                    : 'Verified Payment Receipts'}{' '}
                ({receipts.length})
              </h2>
              {receipts.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  {locale === 'bn' ? 'এখনো কোনো রসিদ ইস্যু হয়নি।' : 'No receipts issued yet.'}
                </p>
              ) : (
                receipts.map((r) => (
                  <div
                    key={r.id}
                    style={{ borderColor: 'var(--semantic-emerald-border)' }}
                    className="rounded-lg border bg-[var(--surface-canvas)] p-4 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-tabular font-semibold" style={{ color: 'var(--semantic-emerald)' }}>
                        {r.receipt_number}
                      </p>
                      <p className="text-[var(--text-muted)] font-tabular">{r.watermark}</p>
                    </div>
                    <span className="font-tabular text-sm font-semibold text-[var(--text-primary)]">
                      {formatBDTMinor(r.verified_amount_minor, locale)}
                    </span>
                  </div>
                ))
              )}
            </section>

            <section className="atelier-card rounded-xl p-6 space-y-3">
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                {locale === 'bn' ? 'অর্ডার ব্যালেন্স' : 'Order Balances'}
              </h2>
              {orders.map((o) => (
                <AppLink
                  key={o.id}
                  to={`/app/orders/${o.id}`}
                  className="flex items-center justify-between rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 text-xs hover:border-[var(--border-gold-strong)]"
                >
                  <span className="font-tabular font-semibold text-[var(--accent-gold)]">{o.order_code}</span>
                  <span className="font-tabular text-[var(--text-primary)]">
                    {locale === 'bn' ? 'বকেয়া:' : 'Balance:'} {formatBDTMinor(o.balance_due_minor, locale)}
                  </span>
                </AppLink>
              ))}
            </section>
          </div>
        )}
      </PageTransition>
    </WorkspaceLayout>
  );
};

export const FilesPage: React.FC = () => {
  const { repo, session, locale, t } = useApp();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const seqRef = useRef(0);

  const loadFiles = useCallback(async () => {
    if (!session) return;
    const seq = ++seqRef.current;
    setLoading(true);
    setErrorMsg(null);
    const res = await repo.listOrders();
    if (seqRef.current !== seq) return;
    if (res.error) setErrorMsg(locale === 'bn' && res.error.messageBn ? res.error.messageBn : res.error.message);
    else if (res.data) setOrders(res.data);
    setLoading(false);
  }, [repo, session, locale]);

  useEffect(() => {
    setOrders([]);
    setErrorMsg(null);
    if (session) loadFiles();
    else setLoading(false);
  }, [session?.user_id, loadFiles]);

  const publishedDeliveries = orders.flatMap((o) =>
    o.deliveries.filter((d) => d.published).map((d) => ({ order: o, delivery: d })),
  );

  return (
    <WorkspaceLayout>
      <PageTransition className="space-y-6">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.workspace.files}</h1>
        {loading ? (
          <ConsoleSkeleton variant="list" rows={3} />
        ) : errorMsg ? (
          <ErrorView
            message={errorMsg}
            action={
              <button
                type="button"
                onClick={loadFiles}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-2 text-xs font-medium text-white"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{locale === 'bn' ? 'পুনরায় লোড' : 'Retry'}</span>
              </button>
            }
          />
        ) : publishedDeliveries.length === 0 ? (
          <EmptyView title={locale === 'bn' ? 'কোনো প্রকাশিত ফাইল নেই' : 'No published deliverables available'} />
        ) : (
          <div className="space-y-3">
            {publishedDeliveries.map(({ order, delivery }) => (
              <AppLink
                key={delivery.id}
                to={`/app/orders/${order.id}`}
                className="atelier-card atelier-card-interactive flex items-center justify-between rounded-xl p-5"
              >
                <div>
                  <p className="font-tabular text-xs font-semibold text-[var(--accent-gold)]">
                    {order.order_code} · {delivery.version_label}
                  </p>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">{delivery.file_name}</p>
                  <p className="text-xs text-[var(--text-secondary)]">{delivery.notes}</p>
                </div>
                <span className="text-xs font-medium text-[var(--semantic-blue)] whitespace-nowrap shrink-0">
                  {locale === 'bn' ? 'রিভিউ ও ডাউনলোড →' : 'Review & Export →'}
                </span>
              </AppLink>
            ))}
          </div>
        )}
      </PageTransition>
    </WorkspaceLayout>
  );
};

export const SupportPage: React.FC = () => {
  const { repo, session, locale, t, toast } = useApp();
  const [threads, setThreads] = useState<SupportThreadRecord[]>([]);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [replyMap, setReplyMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const seqRef = useRef(0);

  const load = useCallback(async () => {
    if (!session) return;
    const seq = ++seqRef.current;
    setLoading(true);
    setErrorMsg(null);
    const res = await repo.listSupportThreads();
    if (seqRef.current !== seq) return;
    if (res.error) setErrorMsg(locale === 'bn' && res.error.messageBn ? res.error.messageBn : res.error.message);
    else if (res.data) setThreads(res.data);
    setLoading(false);
  }, [repo, session, locale]);

  useEffect(() => {
    setThreads([]);
    setErrorMsg(null);
    if (session) load();
    else setLoading(false);
  }, [session?.user_id, load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !body.trim()) return;
    setErrorMsg(null);
    const res = await repo.createSupportThread(subject.trim(), body.trim());
    if (res.error) {
      const msg = locale === 'bn' && res.error.messageBn ? res.error.messageBn : res.error.message;
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }
    setSubject('');
    setBody('');
    toast.success(locale === 'bn' ? 'সাপোর্ট টিকিট পাঠানো হয়েছে।' : 'Support ticket created.');
    await load();
  };

  return (
    <WorkspaceLayout>
      <PageTransition className="space-y-6">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.workspace.support}</h1>
        {errorMsg && <ErrorView message={errorMsg} />}
        <form
          onSubmit={handleCreate}
          data-testid="support-create-form"
          className="atelier-card rounded-xl p-6 space-y-3 text-sm"
        >
          <input
            type="text"
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder={locale === 'bn' ? 'টিকিটের বিষয়' : 'Ticket subject'}
            className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-[var(--text-primary)]"
          />
          <textarea
            rows={2}
            required
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={locale === 'bn' ? 'বিস্তারিত লিখুন (অ্যাসিঙ্ক সাপোর্ট)' : 'Describe your question (async inbox)...'}
            className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 text-[var(--text-primary)]"
          />
          <button
            type="submit"
            className="rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-2 text-xs font-medium text-white"
          >
            {locale === 'bn' ? 'টিকিট পাঠান' : 'Send Support Ticket'}
          </button>
        </form>

        {loading ? (
          <ConsoleSkeleton variant="list" rows={2} />
        ) : (
          <div className="space-y-4">
            {threads.map((th) => (
              <div
                key={th.id}
                data-testid={`support-thread-${th.id}`}
                className="atelier-card rounded-xl p-5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-sm text-[var(--text-primary)]">{th.subject}</span>
                  <StatusLabel
                    bordered
                    tone={th.status === 'OPEN' ? 'gold' : 'emerald'}
                    label={
                      th.status === 'OPEN'
                        ? locale === 'bn'
                          ? 'খোলা'
                          : 'Open'
                        : th.status === 'CLOSED'
                          ? locale === 'bn'
                            ? 'বন্ধ'
                            : 'Closed'
                          : th.status
                    }
                  />
                </div>
                <div className="space-y-2">
                  {th.messages.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 text-xs space-y-1"
                    >
                      <p className="font-semibold text-[var(--text-primary)]">{m.sender_name}</p>
                      <p className="text-[var(--text-secondary)]">{m.body}</p>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={replyMap[th.id] ?? ''}
                    onChange={(e) => setReplyMap({ ...replyMap, [th.id]: e.target.value })}
                    placeholder={locale === 'bn' ? 'উত্তর লিখুন...' : 'Reply...'}
                    className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
                  />
                  <button
                    type="button"
                    aria-label="Send reply"
                    onClick={async () => {
                      const txt = replyMap[th.id]?.trim();
                      if (!txt) return;
                      await repo.replySupportThread(th.id, txt);
                      setReplyMap({ ...replyMap, [th.id]: '' });
                      await load();
                    }}
                    className="rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-hairline)] px-3 py-1.5 text-xs text-[var(--text-primary)] hover:border-[var(--border-gold)]"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </PageTransition>
    </WorkspaceLayout>
  );
};

export const NotificationsPage: React.FC = () => {
  const { repo, session, locale, t, refreshNotificationsCount } = useApp();
  const { navigate } = useRouter();
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const seqRef = useRef(0);

  const load = useCallback(async () => {
    if (!session) return;
    const seq = ++seqRef.current;
    setLoading(true);
    setErrorMsg(null);
    const res = await repo.listNotifications();
    if (seqRef.current !== seq) return;
    if (res.error) setErrorMsg(locale === 'bn' && res.error.messageBn ? res.error.messageBn : res.error.message);
    else if (res.data) setItems(res.data);
    setLoading(false);
  }, [repo, session, locale]);

  useEffect(() => {
    setItems([]);
    setErrorMsg(null);
    if (session) load();
    else setLoading(false);
  }, [session?.user_id, load]);

  return (
    <WorkspaceLayout>
      <PageTransition className="space-y-6">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.workspace.notifications}</h1>
        {loading ? (
          <ConsoleSkeleton variant="list" rows={4} />
        ) : errorMsg ? (
          <ErrorView
            message={errorMsg}
            action={
              <button
                type="button"
                onClick={load}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-2 text-xs font-medium text-white"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{locale === 'bn' ? 'পুনরায় লোড' : 'Retry'}</span>
              </button>
            }
          />
        ) : items.length === 0 ? (
          <EmptyView title={locale === 'bn' ? 'কোনো বিজ্ঞপ্তি নেই' : 'No notifications'} />
        ) : (
          <div className="space-y-3">
            {items.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={async () => {
                  await repo.markNotificationRead(n.id);
                  await refreshNotificationsCount();
                  navigate(n.target_route);
                }}
                className={`w-full text-left rounded-xl border p-4 transition-colors flex items-start gap-3 ${
                  n.read_at_utc
                    ? 'border-[var(--border-hairline)] bg-[var(--surface-elevated)] opacity-80'
                    : 'border-[var(--border-gold-strong)] bg-[var(--surface-elevated)]'
                }`}
              >
                <Bell
                  className={`w-4 h-4 mt-1 shrink-0 ${n.read_at_utc ? 'text-[var(--text-muted)]' : 'text-[var(--accent-gold)]'}`}
                  aria-hidden="true"
                />
                <div className="space-y-1 flex-1 min-w-0">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    {locale === 'bn' ? n.title_bn : n.title_en}
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">{locale === 'bn' ? n.body_bn : n.body_en}</p>
                  <p className="text-[11px] font-tabular text-[var(--text-muted)]">
                    {formatDhakaTime(n.created_at_utc, locale)}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </PageTransition>
    </WorkspaceLayout>
  );
};
