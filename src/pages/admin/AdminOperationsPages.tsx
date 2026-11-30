import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { AdminQueuesDTO } from '../../data/repository';
import { formatBDTMinor, formatDhakaTime } from '../../domain/pricing';
import { formatMinorToDecimalInput, parseDecimalBDTToMinor, validatePrivateUploadFile } from '../../domain/validation';
import { getAllowedNextOrderStates } from '../../domain/stateMachines';
import type { OrderState } from '../../domain/types';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ConsoleSkeleton } from '../../components/ui/Skeleton';
import { EmptyView, ErrorView } from '../../components/ui/StateViews';
import { AdminLayout } from './AdminLayout';

export const AdminPaymentsPage: React.FC = () => {
  const { repo, session, locale, t, isDemoMode, toast } = useApp();
  const [queues, setQueues] = useState<AdminQueuesDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});
  const [verifiedAmountMap, setVerifiedAmountMap] = useState<Record<string, string>>({});
  const [refundAmountMap, setRefundAmountMap] = useState<Record<string, string>>({});
  const [refundReasonMap, setRefundReasonMap] = useState<Record<string, string>>({});
  const [refundRefMap, setRefundRefMap] = useState<Record<string, string>>({});
  const [confirmVerifyMap, setConfirmVerifyMap] = useState<Record<string, boolean>>({});
  const [confirmRefundMap, setConfirmRefundMap] = useState<Record<string, boolean>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    const res = await repo.adminListQueues();
    if (res.data) {
      setQueues(res.data);
      const nextAmounts: Record<string, string> = {};
      const nextRefunds: Record<string, string> = {};
      for (const pay of res.data.payments) {
        nextAmounts[pay.id] = formatMinorToDecimalInput(pay.submitted_amount_minor);
        const remaining = Math.max(
          0,
          (pay.verified_amount_minor ?? pay.submitted_amount_minor) - (pay.refunded_amount_minor ?? 0),
        );
        nextRefunds[pay.id] = formatMinorToDecimalInput(remaining);
      }
      setVerifiedAmountMap((prev) => ({ ...nextAmounts, ...prev }));
      setRefundAmountMap(nextRefunds);
    }
    if (res.error) setErrorMsg(res.error.message);
    setLoading(false);
  };

  useEffect(() => {
    if (session?.role === 'FOUNDER_ADMIN') load();
  }, [session]);

  const handleApprove = async (paymentId: string) => {
    setErrorMsg(null);
    setFeedback(null);
    if (!confirmVerifyMap[paymentId]) {
      const msg =
        locale === 'bn'
          ? 'পেমেন্ট অনুমোদনের আগে নিশ্চিতকরণ বক্সে টিক দিন।'
          : 'Check the explicit verification confirmation box before approving.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }
    const note = (noteMap[paymentId] ?? '').trim();
    if (note.length < 5) {
      const msg =
        locale === 'bn'
          ? 'অনুমোদনের জন্য কমপক্ষে ৫ অক্ষরের লেজার যাচাই নোট লিখুন।'
          : 'Enter an explicit ledger verification note (at least 5 characters).';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }
    const parsed = parseDecimalBDTToMinor(verifiedAmountMap[paymentId] ?? '');
    if (!parsed.ok) {
      const msg = locale === 'bn' ? parsed.errorBn : parsed.error;
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }
    const res = await repo.adminApprovePayment(
      paymentId,
      parsed.minor,
      note,
      `verify-${paymentId}-${parsed.minor}`,
    );
    if (res.error || !res.data) {
      const msg = res.error?.message ?? 'Approval failed.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }
    const okMsg = `Verified payment ${paymentId} (${formatBDTMinor(parsed.minor, locale)}) and issued receipt ${res.data.receipt.receipt_number}.`;
    setFeedback(okMsg);
    toast.success(okMsg);
    await load();
  };

  const handleReject = async (paymentId: string) => {
    setErrorMsg(null);
    setFeedback(null);
    const reason = (noteMap[paymentId] ?? '').trim();
    if (reason.length < 5) {
      const msg =
        locale === 'bn'
          ? 'প্রত্যাখ্যানের জন্য কমপক্ষে ৫ অক্ষরের কারণ লিখুন।'
          : 'Enter an explicit rejection reason (at least 5 characters).';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }
    const res = await repo.adminRejectPayment(paymentId, reason);
    if (res.error) {
      setErrorMsg(res.error.message);
      toast.error(res.error.message);
      return;
    }
    const okMsg = `Rejected payment ${paymentId}.`;
    setFeedback(okMsg);
    toast.success(okMsg);
    await load();
  };

  const handleRefund = async (paymentId: string) => {
    setErrorMsg(null);
    setFeedback(null);
    if (!confirmRefundMap[paymentId]) {
      const msg =
        locale === 'bn'
          ? 'রিফান্ড রেকর্ড করার আগে নিশ্চিতকরণ বক্সে টিক দিন।'
          : 'Check the explicit refund confirmation box before recording a refund.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }
    const reason = (refundReasonMap[paymentId] ?? '').trim();
    if (reason.length < 5) {
      const msg =
        locale === 'bn'
          ? 'রিফান্ডের জন্য কমপক্ষে ৫ অক্ষরের কারণ লিখুন।'
          : 'Enter an explicit refund reason (at least 5 characters).';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }
    const parsed = parseDecimalBDTToMinor(refundAmountMap[paymentId] ?? '');
    if (!parsed.ok) {
      const msg = locale === 'bn' ? parsed.errorBn : parsed.error;
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }
    const refundRef = (refundRefMap[paymentId] ?? '').trim() || undefined;
    const res = await repo.adminRefundPayment(
      paymentId,
      parsed.minor,
      reason,
      refundRef,
      `refund-${paymentId}-${parsed.minor}-${Date.now().toString(36)}`,
    );
    if (res.error) {
      setErrorMsg(res.error.message);
      toast.error(res.error.message);
      return;
    }
    setConfirmRefundMap((prev) => ({ ...prev, [paymentId]: false }));
    const okMsg = `Recorded refund of ${formatBDTMinor(parsed.minor, locale)} for payment ${paymentId}.`;
    setFeedback(okMsg);
    toast.success(okMsg);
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
              const verifiedMinor = pay.verified_amount_minor ?? pay.submitted_amount_minor;
              const refundedMinor = pay.refunded_amount_minor ?? 0;
              const remainingRefundable = Math.max(0, verifiedMinor - refundedMinor);
              const canRefund =
                (pay.status === 'VERIFIED' || pay.status === 'PARTIALLY_REFUNDED') && remainingRefundable > 0;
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
                      {refundedMinor > 0 && (
                        <p className="text-xs font-tabular text-rose-400">
                          Refunded so far: {formatBDTMinor(refundedMinor, locale)} · Remaining refundable:{' '}
                          {formatBDTMinor(remainingRefundable, locale)}
                        </p>
                      )}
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
                    <p className="text-xs text-[var(--text-muted)]">
                      Proof: {pay.proof_file_name} {pay.proof_object_key ? `(${pay.proof_object_key})` : ''}
                    </p>
                  )}

                  {canReview ? (
                    <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={verifiedAmountMap[pay.id] ?? ''}
                          onChange={(e) => setVerifiedAmountMap({ ...verifiedAmountMap, [pay.id]: e.target.value })}
                          aria-label={`Verified BDT amount for ${pay.id}`}
                          placeholder="Verified BDT (e.g. 5000.00)"
                          className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-xs font-tabular"
                        />
                        <input
                          type="text"
                          value={noteMap[pay.id] ?? ''}
                          onChange={(e) => setNoteMap({ ...noteMap, [pay.id]: e.target.value })}
                          placeholder="Mandatory ledger verification note or rejection reason..."
                          className="sm:col-span-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-xs"
                        />
                      </div>
                      <label className="flex items-start gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(confirmVerifyMap[pay.id])}
                          onChange={(e) => setConfirmVerifyMap({ ...confirmVerifyMap, [pay.id]: e.target.checked })}
                          className="mt-0.5 accent-[#2459E0]"
                        />
                        <span>
                          {locale === 'bn'
                            ? 'আমি সরাসরি ওয়ালেট/ব্যাংক স্টেটমেন্টে এই রেফারেন্স ও পরিমাণ মিলিয়ে নিশ্চিত হয়েছি।'
                            : 'I have manually verified this transaction reference and received amount in the wallet/bank ledger.'}
                        </span>
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleApprove(pay.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#2459E0] px-4 py-2 text-xs font-medium text-white hover:bg-[#1D49BD]"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {isDemoMode
                              ? locale === 'bn'
                                ? 'যাচাই ও ডেমো রসিদ ইস্যু করুন'
                                : 'Verify & Issue Demo Receipt'
                              : locale === 'bn'
                                ? 'যাচাই ও রসিদ ইস্যু করুন'
                                : 'Verify & Issue Receipt'}
                          </span>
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
                    <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2.5">
                      <p className="text-xs text-[var(--text-muted)]">
                        Reviewed: {pay.review_note} ({pay.reviewed_at_utc ? formatDhakaTime(pay.reviewed_at_utc, locale) : ''})
                      </p>
                      {canRefund && (
                        <div className="space-y-2">
                          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={refundAmountMap[pay.id] ?? ''}
                              onChange={(e) => setRefundAmountMap({ ...refundAmountMap, [pay.id]: e.target.value })}
                              aria-label={`Refund amount BDT for ${pay.id}`}
                              placeholder="Refund BDT"
                              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-1.5 text-xs font-tabular"
                            />
                            <input
                              type="text"
                              value={refundRefMap[pay.id] ?? ''}
                              onChange={(e) => setRefundRefMap({ ...refundRefMap, [pay.id]: e.target.value })}
                              placeholder="Optional refund TrxID..."
                              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-1.5 text-xs font-tabular"
                            />
                            <input
                              type="text"
                              value={refundReasonMap[pay.id] ?? ''}
                              onChange={(e) => setRefundReasonMap({ ...refundReasonMap, [pay.id]: e.target.value })}
                              placeholder="Refund reason (min 5 chars)..."
                              className="sm:col-span-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-1.5 text-xs"
                            />
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="flex items-start gap-2 text-xs text-amber-200 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(confirmRefundMap[pay.id])}
                                onChange={(e) =>
                                  setConfirmRefundMap({ ...confirmRefundMap, [pay.id]: e.target.checked })
                                }
                                className="mt-0.5 accent-amber-500"
                              />
                              <span>
                                Confirm compensating debit ledger entry (reference stays permanently locked).
                              </span>
                            </label>
                            <button
                              type="button"
                              onClick={() => handleRefund(pay.id)}
                              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-500/40 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/10"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>{locale === 'bn' ? 'রিফান্ড রেকর্ড' : 'Record Refund'}</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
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
  const [offerExpiryDays, setOfferExpiryDays] = useState<Record<string, string>>({});
  const [supportReplyMap, setSupportReplyMap] = useState<Record<string, string>>({});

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
                    <div className="flex flex-wrap gap-2 items-center">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={offerMajor[qt.id] ?? '5000.00'}
                        onChange={(e) => setOfferMajor({ ...offerMajor, [qt.id]: e.target.value })}
                        aria-label={`Offer amount BDT for ${qt.quote_code}`}
                        className="w-32 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-1.5 text-xs font-tabular"
                      />
                      <input
                        type="number"
                        min={1}
                        max={90}
                        value={offerExpiryDays[qt.id] ?? '14'}
                        onChange={(e) => setOfferExpiryDays({ ...offerExpiryDays, [qt.id]: e.target.value })}
                        aria-label={`Expiry days for ${qt.quote_code}`}
                        className="w-20 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-2.5 py-1.5 text-xs font-tabular"
                      />
                      <span className="text-[11px] text-[var(--text-muted)]">days</span>
                      <button
                        type="button"
                        onClick={async () => {
                          setErrorMsg(null);
                          const parsed = parseDecimalBDTToMinor(offerMajor[qt.id] ?? '5000.00');
                          if (!parsed.ok) {
                            setErrorMsg(locale === 'bn' ? parsed.errorBn : parsed.error);
                            return;
                          }
                          const days = Math.max(1, Math.min(90, Math.floor(Number(offerExpiryDays[qt.id] ?? '14') || 14)));
                          const res = await repo.adminOfferQuote(
                            qt.id,
                            parsed.minor,
                            'Founder scoped quote offer.',
                            days,
                          );
                          if (res.error) setErrorMsg(res.error.message);
                          else await load();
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

            {/* Founder Support Inbox Queue */}
            {queues.support_threads.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                  Support Inbox ({queues.support_threads.length})
                </h2>
                {queues.support_threads.map((th) => (
                  <div
                    key={th.id}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 space-y-3"
                  >
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-[var(--text-primary)]">{th.subject}</span>
                      <span className="font-tabular text-[#C6A66D]">{th.status}</span>
                    </div>
                    <div className="space-y-1.5">
                      {th.messages.slice(-2).map((m) => (
                        <p key={m.id} className="text-xs text-[var(--text-secondary)]">
                          <span className="font-semibold text-[var(--text-primary)]">{m.sender_name}:</span> {m.body}
                        </p>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={supportReplyMap[th.id] ?? ''}
                        onChange={(e) => setSupportReplyMap({ ...supportReplyMap, [th.id]: e.target.value })}
                        placeholder="Founder reply..."
                        className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const txt = (supportReplyMap[th.id] ?? '').trim();
                          if (!txt) return;
                          setErrorMsg(null);
                          const res = await repo.adminReplySupportThread(th.id, txt);
                          if (res.error) setErrorMsg(res.error.message);
                          else {
                            setSupportReplyMap({ ...supportReplyMap, [th.id]: '' });
                            await load();
                          }
                        }}
                        className="rounded-lg bg-[#2459E0] px-3.5 py-1.5 text-xs font-medium text-white"
                      >
                        Reply
                      </button>
                    </div>
                  </div>
                ))}
              </section>
            )}
          </>
        )}
      </PageTransition>
    </AdminLayout>
  );
};

export const AdminDeliveriesPage: React.FC = () => {
  const { repo, session, locale, t, isDemoMode } = useApp();
  const [queues, setQueues] = useState<AdminQueuesDTO | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [versionLabel, setVersionLabel] = useState('v1.1');
  const [deliveryFile, setDeliveryFile] = useState<File | null>(null);
  const [fileName, setFileName] = useState('deliverable-package-v1.1.zip');
  const [notes, setNotes] = useState('Reviewed and ready for client inspection.');
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [uploading, setUploading] = useState(false);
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
    if (res.error) setErrorMsg(res.error.message);
  };

  useEffect(() => {
    if (session?.role === 'FOUNDER_ADMIN') load();
  }, [session]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const f = e.target.files?.[0] ?? null;
    if (!f) {
      setDeliveryFile(null);
      return;
    }
    const validation = validatePrivateUploadFile(f, 'DELIVERY');
    if (!validation.ok) {
      setDeliveryFile(null);
      setErrorMsg(locale === 'bn' ? validation.errorBn : validation.error);
      e.target.value = '';
      return;
    }
    setDeliveryFile(f);
    setFileName(validation.safeFileName);
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setMsg(null);
    if (!confirmPublish) {
      setErrorMsg('Confirm delivery publication checkbox before notifying the customer.');
      return;
    }
    if (!isDemoMode && !deliveryFile) {
      setErrorMsg('Please attach a valid deliverable file (.zip, .pdf, .png, .jpg, .webp, .txt).');
      return;
    }
    setUploading(true);
    const res = await repo.adminPublishDelivery(
      selectedOrderId,
      versionLabel,
      deliveryFile,
      fileName,
      notes,
      `del-${selectedOrderId}-${versionLabel.trim()}-${fileName.trim()}`,
    );
    setUploading(false);
    if (res.error) {
      setErrorMsg(locale === 'bn' && res.error.messageBn ? res.error.messageBn : res.error.message);
      return;
    }
    setDeliveryFile(null);
    setConfirmPublish(false);
    setMsg(`Published ${versionLabel} (${res.data?.file_name ?? fileName}) to order ${selectedOrderId}.`);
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
                <label className="block text-xs text-[var(--text-secondary)] mb-1">
                  Deliverable File (.zip, .pdf, .png, .jpg, .webp, .txt)
                </label>
                <input
                  type="file"
                  accept=".zip,.pdf,.png,.jpg,.jpeg,.webp,.txt"
                  onChange={handleFileChange}
                  className="w-full text-xs text-[var(--text-secondary)]"
                />
                {isDemoMode && (
                  <input
                    type="text"
                    required
                    value={fileName}
                    onChange={(e) => setFileName(e.target.value)}
                    className="mt-2 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-1.5 text-xs font-tabular"
                  />
                )}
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
            <label className="flex items-start gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={confirmPublish}
                onChange={(e) => setConfirmPublish(e.target.checked)}
                className="mt-0.5 accent-[#2459E0]"
              />
              <span>
                Confirm publication: moves order to CLIENT_REVIEW, notifies customer, and supersedes any prior unreviewed delivery version.
              </span>
            </label>
            <button
              type="submit"
              disabled={uploading || !confirmPublish}
              className="rounded-lg bg-[#2459E0] px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50"
            >
              {uploading ? 'Uploading & Publishing...' : 'Publish Delivery Version'}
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
  const [confirmSubMap, setConfirmSubMap] = useState<Record<string, boolean>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = async () => {
    const res = await repo.adminListQueues();
    if (res.data) setQueues(res.data);
    if (res.error) setErrorMsg(res.error.message);
  };

  useEffect(() => {
    if (session?.role === 'FOUNDER_ADMIN') load();
  }, [session]);

  const [reconcileReasonMap, setReconcileReasonMap] = useState<Record<string, string>>({});

  return (
    <AdminLayout>
      <PageTransition className="space-y-6">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.admin.subscriptions}</h1>
          <p className="text-xs text-[var(--text-muted)]">
            Provisional billing basis: FIXED_30_DAYS (30 fixed days per paid cycle, manually activated). Financial refunds are reconciled explicitly via entitlement controls.
          </p>
        </div>
        {errorMsg && <ErrorView message={errorMsg} />}
        {!queues ? (
          <ConsoleSkeleton variant="list" rows={3} />
        ) : (
          <div className="space-y-3">
            {queues.subscriptions.map((sub) => {
              const readyCycle = sub.cycles?.find((c) => c.status === 'PAID_READY');
              const reconcileReason = reconcileReasonMap[sub.id] ?? '';
              return (
                <div
                  key={sub.id}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="font-tabular text-xs text-[#C6A66D]">
                        {sub.plan_id} · {t.subscriptionStates[sub.status]}
                        {sub.entitlement_status ? ` · Entitlement: ${sub.entitlement_status}` : ''}
                      </p>
                      <p className="text-sm font-semibold text-[var(--text-primary)]">{sub.plan_name_en}</p>
                      <p className="font-tabular text-xs text-[var(--text-muted)]">
                        {formatBDTMinor(sub.monthly_amount_minor, locale)} / 30d ({sub.billing_policy ?? 'FIXED_30_DAYS'})
                        {sub.period_end_utc ? ` · Ends ${sub.period_end_utc.slice(0, 10)}` : ''}
                      </p>
                      {sub.entitlement_note && (
                        <p className="mt-1 text-xs text-amber-300">{sub.entitlement_note}</p>
                      )}
                    </div>
                    <div className="text-xs font-tabular">
                      {readyCycle ? (
                        <span className="text-emerald-400">Cycle #{readyCycle.cycle_number} PAID_READY</span>
                      ) : (
                        <span className="text-[var(--text-muted)]">Awaiting paid billing cycle</span>
                      )}
                    </div>
                  </div>
                  {readyCycle && sub.status !== 'CANCELLED' && (
                    <div className="pt-2 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
                      <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(confirmSubMap[sub.id])}
                          onChange={(e) => setConfirmSubMap({ ...confirmSubMap, [sub.id]: e.target.checked })}
                          className="accent-[#2459E0]"
                        />
                        <span>Confirm manual +30 day (FIXED_30_DAYS) activation for paid cycle #{readyCycle.cycle_number}</span>
                      </label>
                      <button
                        type="button"
                        disabled={!confirmSubMap[sub.id]}
                        onClick={async () => {
                          setErrorMsg(null);
                          const res = await repo.adminActivatePlan(sub.id, `act-${sub.id}-c${readyCycle.cycle_number}`);
                          if (res.error) setErrorMsg(res.error.message);
                          else {
                            setConfirmSubMap((prev) => ({ ...prev, [sub.id]: false }));
                            await load();
                          }
                        }}
                        className="rounded-lg bg-[#2459E0] px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
                      >
                        {sub.status === 'PENDING' ? 'Activate 30-Day Period' : 'Manual Renew +30 Days'}
                      </button>
                    </div>
                  )}
                  {sub.status !== 'CANCELLED' && (sub.entitlement_status === 'UNDERFUNDED_REVIEW' || sub.status === 'ACTIVE') && (
                    <div className="pt-2 border-t border-[var(--border-hairline)] flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        aria-label={`Entitlement reconciliation reason for ${sub.plan_id}`}
                        value={reconcileReason}
                        onChange={(e) => setReconcileReasonMap({ ...reconcileReasonMap, [sub.id]: e.target.value })}
                        placeholder="Founder audit reason (min 5 chars)..."
                        className="min-w-[220px] flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
                      />
                      {sub.entitlement_status === 'UNDERFUNDED_REVIEW' && (
                        <button
                          type="button"
                          disabled={reconcileReason.trim().length < 5}
                          onClick={async () => {
                            setErrorMsg(null);
                            const res = await repo.adminReconcileSubscriptionEntitlement(sub.id, 'APPROVE_EXCEPTION', reconcileReason);
                            if (res.error) setErrorMsg(res.error.message);
                            else await load();
                          }}
                          className="rounded-lg border border-emerald-500/40 px-3 py-1.5 text-xs font-medium text-emerald-300 disabled:opacity-40"
                        >
                          Approve Exception
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={reconcileReason.trim().length < 5}
                        onClick={async () => {
                          setErrorMsg(null);
                          const res = await repo.adminReconcileSubscriptionEntitlement(sub.id, 'SUSPEND_ACCESS', reconcileReason);
                          if (res.error) setErrorMsg(res.error.message);
                          else await load();
                        }}
                        className="rounded-lg border border-amber-500/40 px-3 py-1.5 text-xs font-medium text-amber-300 disabled:opacity-40"
                      >
                        Suspend Access
                      </button>
                      <button
                        type="button"
                        disabled={reconcileReason.trim().length < 5}
                        onClick={async () => {
                          setErrorMsg(null);
                          const res = await repo.adminReconcileSubscriptionEntitlement(sub.id, 'CANCEL_SUBSCRIPTION', reconcileReason);
                          if (res.error) setErrorMsg(res.error.message);
                          else await load();
                        }}
                        className="rounded-lg border border-rose-500/40 px-3 py-1.5 text-xs font-medium text-rose-300 disabled:opacity-40"
                      >
                        Cancel Subscription
                      </button>
                    </div>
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
