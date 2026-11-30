import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { AdminQueuesDTO } from '../../data/repository';
import { formatBDTMinor, formatDhakaTime } from '../../domain/pricing';
import { getAllowedNextOrderStates } from '../../domain/stateMachines';
import type { OrderState } from '../../domain/types';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ConsoleSkeleton } from '../../components/ui/Skeleton';
import { EmptyView, ErrorView } from '../../components/ui/StateViews';
import { AdminLayout } from './AdminLayout';

export const AdminPaymentsPage: React.FC = () => {
  const { repo, session, locale, t } = useApp();
  const [queues, setQueues] = useState<AdminQueuesDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    const res = await repo.adminListQueues();
    if (res.data) setQueues(res.data);
    if (res.error) setErrorMsg(res.error.message);
    setLoading(false);
  };

  useEffect(() => {
    if (session?.role === 'FOUNDER_ADMIN') load();
  }, [session]);

  const handleApprove = async (paymentId: string) => {
    setErrorMsg(null);
    setFeedback(null);
    const note = noteMap[paymentId]?.trim() || 'Manual ledger check verified in Founder Demo Console.';
    const res = await repo.adminApproveDemoPayment(paymentId, note);
    if (res.error || !res.data) {
      setErrorMsg(res.error?.message ?? 'Approval failed.');
      return;
    }
    setFeedback(`Verified payment ${paymentId} and issued receipt ${res.data.receipt.receipt_number}.`);
    await load();
  };

  const handleReject = async (paymentId: string) => {
    setErrorMsg(null);
    setFeedback(null);
    const reason = noteMap[paymentId]?.trim() || 'Reference or amount mismatch in ledger review.';
    const res = await repo.adminRejectDemoPayment(paymentId, reason);
    if (res.error) {
      setErrorMsg(res.error.message);
      return;
    }
    setFeedback(`Rejected payment ${paymentId}.`);
    await load();
  };

  return (
    <AdminLayout>
      <PageTransition className="space-y-6">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.admin.payments}</h1>
        {errorMsg && <ErrorView message={errorMsg} />}
        {feedback && <p className="text-xs font-medium text-emerald-400">{feedback}</p>}

        {loading || !queues ? (
          <ConsoleSkeleton variant="list" rows={3} />
        ) : queues.payments.length === 0 ? (
          <EmptyView title="No payment submissions" />
        ) : (
          <div className="space-y-4">
            {queues.payments.map((pay) => {
              const canReview = pay.status === 'SUBMITTED' || pay.status === 'UNDER_REVIEW';
              return (
                <div
                  key={pay.id}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-tabular text-xs font-semibold text-[#C6A66D]">
                        {pay.id} · {pay.method_id.toUpperCase()} · {pay.reference_normalized}
                      </p>
                      <p className="text-sm font-semibold text-[var(--text-primary)]">
                        Submitted: {formatBDTMinor(pay.submitted_amount_minor, locale)} / Expected:{' '}
                        {formatBDTMinor(pay.expected_amount_minor, locale)}
                      </p>
                    </div>
                    <span className="font-tabular text-xs font-semibold text-[var(--text-primary)]">
                      {t.paymentStates[pay.status]}
                    </span>
                  </div>

                  {(pay.duplicate_warning || pay.amount_mismatch_warning) && (
                    <div className="flex flex-wrap gap-3 text-xs text-amber-400">
                      {pay.duplicate_warning && (
                        <span className="inline-flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5" /> Duplicate reference detected
                        </span>
                      )}
                      {pay.amount_mismatch_warning && (
                        <span className="inline-flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5" /> Amount mismatch ({pay.mismatch_type})
                        </span>
                      )}
                    </div>
                  )}

                  {pay.proof_file_name && (
                    <p className="text-xs text-[var(--text-muted)]">Proof metadata: {pay.proof_file_name}</p>
                  )}

                  {canReview ? (
                    <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2.5">
                      <input
                        type="text"
                        value={noteMap[pay.id] ?? ''}
                        onChange={(e) => setNoteMap({ ...noteMap, [pay.id]: e.target.value })}
                        placeholder="Verification note or rejection reason..."
                        className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-xs"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleApprove(pay.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#2459E0] px-4 py-2 text-xs font-medium text-white hover:bg-[#1D49BD]"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{locale === 'bn' ? 'যাচাই ও রসিদ ইস্যু করুন' : 'Verify & Issue Demo Receipt'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReject(pay.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 px-4 py-2 text-xs font-medium text-rose-400 hover:bg-rose-500/10"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>{locale === 'bn' ? 'প্রত্যাখ্যান করুন' : 'Reject'}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--text-muted)]">
                      Reviewed: {pay.review_note} ({pay.reviewed_at_utc ? formatDhakaTime(pay.reviewed_at_utc, locale) : ''})
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </PageTransition>
    </AdminLayout>
  );
};

export const AdminOrdersPage: React.FC = () => {
  const { repo, session, locale, t } = useApp();
  const [queues, setQueues] = useState<AdminQueuesDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [offerMajor, setOfferMajor] = useState<Record<string, string>>({});

  const load = async () => {
    setLoading(true);
    const res = await repo.adminListQueues();
    if (res.data) setQueues(res.data);
    setLoading(false);
  };

  useEffect(() => {
    if (session?.role === 'FOUNDER_ADMIN') load();
  }, [session]);

  const handleTransition = async (orderId: string, nextState: OrderState) => {
    setErrorMsg(null);
    const res = await repo.adminUpdateOrderState(orderId, nextState, `Manual admin transition to ${nextState}`);
    if (res.error) {
      setErrorMsg(res.error.message);
      return;
    }
    await load();
  };

  return (
    <AdminLayout>
      <PageTransition className="space-y-8">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.admin.orders}</h1>
        {errorMsg && <ErrorView message={errorMsg} />}
        {loading || !queues ? (
          <ConsoleSkeleton variant="list" rows={4} />
        ) : (
          <>
            <div className="space-y-4">
              {queues.orders.map((ord) => {
                const nextStates = getAllowedNextOrderStates(ord.state);
                return (
                  <div
                    key={ord.id}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-tabular text-xs font-semibold text-[#C6A66D]">
                          {ord.order_code} · {ord.business_name}
                        </p>
                        <p className="text-sm font-semibold text-[var(--text-primary)]">{ord.brief_summary}</p>
                      </div>
                      <div className="text-right text-xs font-tabular">
                        <p className="font-semibold text-[#C6A66D]">{t.orderStates[ord.state]}</p>
                        <p className="text-[var(--text-muted)]">
                          Paid {formatBDTMinor(ord.verified_paid_minor, locale)} / {formatBDTMinor(ord.total_payable_minor, locale)}
                        </p>
                      </div>
                    </div>

                    {nextStates.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--border-hairline)]">
                        {nextStates.map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => handleTransition(ord.id, st)}
                            className="rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[#C6A66D]"
                          >
                            → {t.orderStates[st]}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Quote Requests Offer Queue */}
            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">Quote Requests ({queues.quotes.length})</h2>
              {queues.quotes.map((qt) => (
                <div
                  key={qt.id}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 space-y-3"
                >
                  <div className="flex justify-between text-xs">
                    <span className="font-tabular font-semibold text-[#C6A66D]">{qt.quote_code}</span>
                    <span>{t.quoteStates[qt.state]}</span>
                  </div>
                  <p className="text-sm text-[var(--text-primary)]">{qt.brief_notes}</p>
                  {qt.state === 'REQUESTED' && (
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min={1}
                        value={offerMajor[qt.id] ?? '5000'}
                        onChange={(e) => setOfferMajor({ ...offerMajor, [qt.id]: e.target.value })}
                        className="w-32 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-1.5 text-xs font-tabular"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const major = Math.max(100, Number(offerMajor[qt.id]) || 5000);
                          await repo.adminOfferQuote(qt.id, Math.round(major * 100), 'Founder scoped demo offer.');
                          await load();
                        }}
                        className="rounded-lg bg-[#2459E0] px-4 py-1.5 text-xs font-medium text-white"
                      >
                        Send Offer (BDT)
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </section>
          </>
        )}
      </PageTransition>
    </AdminLayout>
  );
};

export const AdminDeliveriesPage: React.FC = () => {
  const { repo, session, t } = useApp();
  const [queues, setQueues] = useState<AdminQueuesDTO | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [versionLabel, setVersionLabel] = useState('v1.1-demo');
  const [fileName, setFileName] = useState('deliverable-package-v1.1.zip');
  const [notes, setNotes] = useState('Reviewed and ready for client inspection.');
  const [msg, setMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = async () => {
    const res = await repo.adminListQueues();
    if (res.data) {
      setQueues(res.data);
      if (!selectedOrderId && res.data.orders.length > 0) {
        setSelectedOrderId(res.data.orders[0].id);
      }
    }
  };

  useEffect(() => {
    if (session?.role === 'FOUNDER_ADMIN') load();
  }, [session]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setMsg(null);
    const res = await repo.adminPublishDemoDelivery(selectedOrderId, versionLabel, fileName, notes);
    if (res.error) {
      setErrorMsg(res.error.message);
      return;
    }
    setMsg(`Published ${versionLabel} to order ${selectedOrderId}.`);
    await load();
  };

  return (
    <AdminLayout>
      <PageTransition className="space-y-6">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.admin.deliveries}</h1>
        {errorMsg && <ErrorView message={errorMsg} />}
        {msg && <p className="text-xs font-medium text-emerald-400">{msg}</p>}

        {!queues ? (
          <ConsoleSkeleton variant="form" />
        ) : (
          <form
            onSubmit={handlePublish}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-4 text-sm"
          >
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">Target Order</label>
              <select
                value={selectedOrderId}
                onChange={(e) => setSelectedOrderId(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2"
              >
                {queues.orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.order_code} ({t.orderStates[o.state]}) — {o.business_name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">Version Label</label>
                <input
                  type="text"
                  required
                  value={versionLabel}
                  onChange={(e) => setVersionLabel(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 font-tabular"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">Sample Package Filename</label>
                <input
                  type="text"
                  required
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 font-tabular"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">Release Notes</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3"
              />
            </div>
            <button type="submit" className="rounded-lg bg-[#2459E0] px-5 py-2.5 text-sm font-medium text-white">
              Publish Delivery Version
            </button>
          </form>
        )}
      </PageTransition>
    </AdminLayout>
  );
};

export const AdminSubscriptionsPage: React.FC = () => {
  const { repo, session, locale, t } = useApp();
  const [queues, setQueues] = useState<AdminQueuesDTO | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = async () => {
    const res = await repo.adminListQueues();
    if (res.data) setQueues(res.data);
  };

  useEffect(() => {
    if (session?.role === 'FOUNDER_ADMIN') load();
  }, [session]);

  return (
    <AdminLayout>
      <PageTransition className="space-y-6">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.admin.subscriptions}</h1>
        {errorMsg && <ErrorView message={errorMsg} />}
        {!queues ? (
          <ConsoleSkeleton variant="list" rows={3} />
        ) : (
          <div className="space-y-3">
            {queues.subscriptions.map((sub) => (
              <div
                key={sub.id}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 flex flex-wrap items-center justify-between gap-4"
              >
                <div>
                  <p className="font-tabular text-xs text-[#C6A66D]">
                    {sub.plan_id} · {t.subscriptionStates[sub.status]}
                  </p>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">{sub.plan_name_en}</p>
                  <p className="font-tabular text-xs text-[var(--text-muted)]">
                    {formatBDTMinor(sub.monthly_amount_minor, locale)} / month
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    setErrorMsg(null);
                    const res = await repo.adminActivateDemoPlan(sub.id);
                    if (res.error) setErrorMsg(res.error.message);
                    else await load();
                  }}
                  className="rounded-lg bg-[#2459E0] px-4 py-2 text-xs font-medium text-white"
                >
                  {sub.status === 'PENDING' ? 'Activate 30-Day Period' : 'Manual Renew +30 Days'}
                </button>
              </div>
            ))}
          </div>
        )}
      </PageTransition>
    </AdminLayout>
  );
};
