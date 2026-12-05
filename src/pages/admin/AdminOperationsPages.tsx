import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { trackConversionEvent } from '../../domain/analytics';
import type { AdminQueuesDTO } from '../../data/repository';
import { formatBDTMinor, formatDhakaTime } from '../../domain/pricing';
import { formatMinorToDecimalInput, parseDecimalBDTToMinor, validatePrivateUploadFile } from '../../domain/validation';
import { getAllowedNextOrderStates } from '../../domain/stateMachines';
import type {
  EngagementRequirementStatus,
  OrderState,
  ReviewEngagementRequirementInput,
  SubscriptionReconcileAction,
} from '../../domain/types';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ConsoleSkeleton } from '../../components/ui/Skeleton';
import { EmptyView, ErrorView, StatusLabel } from '../../components/ui/StateViews';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { AdminLayout } from './AdminLayout';
import {
  allQaItemsConfirmed,
  createInitialQaState,
  FOUNDER_DELIVERY_QA_ITEMS,
  type FounderQaCheckState,
} from '../../domain/qaChecklist';

const ADMIN_REQ_STATUS_LABELS: Record<EngagementRequirementStatus, { en: string; bn: string }> = {
  COMPLETED: { en: 'COMPLETED', bn: 'সম্পন্ন' },
  APPROVED: { en: 'APPROVED', bn: 'অনুমোদিত' },
  REVIEW_PENDING: { en: 'REVIEW PENDING', bn: 'পর্যালোচনাধীন' },
  SUBMITTED: { en: 'SUBMITTED', bn: 'জমাকৃত' },
  REQUIRED: { en: 'REQUIRED', bn: 'আবশ্যক' },
  REJECTED: { en: 'REVISION NEEDED', bn: 'সংশোধন প্রয়োজন' },
  BLOCKED: { en: 'BLOCKED', bn: 'ব্লকড' },
  NOT_REQUIRED: { en: 'OPTIONAL', bn: 'ঐচ্ছিক' },
};

type PendingPaymentDialog =
  | { kind: 'APPROVE'; paymentId: string; amountMinor: number; note: string }
  | { kind: 'REJECT'; paymentId: string; reason: string }
  | { kind: 'REFUND'; paymentId: string; amountMinor: number; reason: string; refundRef?: string };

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
  const [pendingDialog, setPendingDialog] = useState<PendingPaymentDialog | null>(null);
  const [mutating, setMutating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [proofFeedback, setProofFeedback] = useState<string | null>(null);
  const [proofLink, setProofLink] = useState<{ url: string; fileName: string } | null>(null);

  const inspectPaymentProof = async (paymentId: string) => {
    setErrorMsg(null);
    setProofFeedback(null);
    setProofLink(null);
    const res = await repo.requestPaymentProofUrl(paymentId);
    if (res.error || !res.data) {
      const msg = res.error?.message ?? 'Could not open the private payment proof.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }
    setProofLink({ url: res.data.url, fileName: res.data.fileName });
    setProofFeedback(
      locale === 'bn'
        ? `স্বল্পমেয়াদি ব্যক্তিগত প্রমাণ লিংক তৈরি হয়েছে: ${res.data.fileName}`
        : `Short-lived private proof link issued: ${res.data.fileName}`,
    );
  };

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

  const requestApprove = (paymentId: string) => {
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
    setPendingDialog({ kind: 'APPROVE', paymentId, amountMinor: parsed.minor, note });
  };

  const requestReject = (paymentId: string) => {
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
    setPendingDialog({ kind: 'REJECT', paymentId, reason });
  };

  const requestRefund = (paymentId: string) => {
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
    setPendingDialog({ kind: 'REFUND', paymentId, amountMinor: parsed.minor, reason, refundRef });
  };

  const executeConfirmedDialog = async () => {
    if (!pendingDialog) return;
    setMutating(true);

    if (pendingDialog.kind === 'APPROVE') {
      const res = await repo.adminApprovePayment(
        pendingDialog.paymentId,
        pendingDialog.amountMinor,
        pendingDialog.note,
        `verify-${pendingDialog.paymentId}-${pendingDialog.amountMinor}`,
      );
      setMutating(false);
      setPendingDialog(null);
      if (res.error || !res.data) {
        const msg = res.error?.message ?? 'Approval failed.';
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }
      trackConversionEvent('payment_verified', {
        locale,
        flowKey: 'founder-payment-verify',
        props: { action: 'verified' },
      });
      const okMsg = `Verified payment ${pendingDialog.paymentId} (${formatBDTMinor(pendingDialog.amountMinor, locale)}) and issued receipt ${res.data.receipt.receipt_number}.`;
      setFeedback(okMsg);
      toast.success(okMsg);
      await load();
      return;
    }

    if (pendingDialog.kind === 'REJECT') {
      const res = await repo.adminRejectPayment(pendingDialog.paymentId, pendingDialog.reason);
      setMutating(false);
      setPendingDialog(null);
      if (res.error) {
        setErrorMsg(res.error.message);
        toast.error(res.error.message);
        return;
      }
      const okMsg = `Rejected payment ${pendingDialog.paymentId}.`;
      setFeedback(okMsg);
      toast.success(okMsg);
      await load();
      return;
    }

    const res = await repo.adminRefundPayment(
      pendingDialog.paymentId,
      pendingDialog.amountMinor,
      pendingDialog.reason,
      pendingDialog.refundRef,
      `refund-${pendingDialog.paymentId}-${pendingDialog.amountMinor}-${Date.now().toString(36)}`,
    );
    setMutating(false);
    const targetId = pendingDialog.paymentId;
    const targetAmount = pendingDialog.amountMinor;
    setPendingDialog(null);
    if (res.error) {
      setErrorMsg(res.error.message);
      toast.error(res.error.message);
      return;
    }
    setConfirmRefundMap((prev) => ({ ...prev, [targetId]: false }));
    const okMsg = `Recorded refund of ${formatBDTMinor(targetAmount, locale)} for payment ${targetId}.`;
    setFeedback(okMsg);
    toast.success(okMsg);
    await load();
  };

  return (
    <AdminLayout>
      <PageTransition className="space-y-6">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.admin.payments}</h1>
        {errorMsg && <ErrorView message={errorMsg} />}
        {feedback && (
          <p className="text-xs font-medium" style={{ color: 'var(--semantic-emerald)' }}>
            {feedback}
          </p>
        )}
        {proofFeedback && (
          <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-[var(--accent-gold)]">
            <p data-testid="payment-proof-feedback">{proofFeedback}</p>
            {proofLink && (
              <a
                data-testid="payment-proof-open"
                href={proofLink.url}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border border-[var(--border-gold)] px-3 py-1.5 text-[var(--text-primary)]"
              >
                {locale === 'bn' ? 'ব্যক্তিগত প্রমাণ খুলুন' : 'Open Private Proof'}
              </a>
            )}
          </div>
        )}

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
                  data-testid={`admin-payment-${pay.id}`}
                  className="atelier-card rounded-xl p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <p className="font-tabular text-xs font-semibold text-[var(--accent-gold)]">
                        {pay.id} · {pay.method_id.toUpperCase()} · {pay.reference_normalized}
                      </p>
                      <p className="text-sm font-semibold text-[var(--text-primary)]">
                        Submitted: {formatBDTMinor(pay.submitted_amount_minor, locale)} / Expected:{' '}
                        {formatBDTMinor(pay.expected_amount_minor, locale)}
                      </p>
                      {refundedMinor > 0 && (
                        <p className="text-xs font-tabular font-medium" style={{ color: 'var(--semantic-rose)' }}>
                          Refunded so far: {formatBDTMinor(refundedMinor, locale)} · Remaining refundable:{' '}
                          {formatBDTMinor(remainingRefundable, locale)}
                        </p>
                      )}
                    </div>
                    <StatusLabel
                      bordered
                      tone={pay.status === 'VERIFIED' ? 'emerald' : pay.status === 'REJECTED' || pay.status === 'REFUNDED' ? 'rose' : 'gold'}
                      label={t.paymentStates[pay.status]}
                    />
                  </div>

                  {(pay.duplicate_warning || pay.amount_mismatch_warning) && (
                    <div className="flex flex-wrap gap-3 text-xs font-medium" style={{ color: 'var(--semantic-amber)' }}>
                      {pay.duplicate_warning && (
                        <span className="inline-flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" /> Duplicate reference detected
                        </span>
                      )}
                      {pay.amount_mismatch_warning && (
                        <span className="inline-flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" /> Amount mismatch ({pay.mismatch_type})
                        </span>
                      )}
                    </div>
                  )}

                  {pay.proof_file_name && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-[var(--text-muted)]">Proof: {pay.proof_file_name}</p>
                      <button
                        type="button"
                        data-testid={`inspect-payment-proof-${pay.id}`}
                        onClick={() => inspectPaymentProof(pay.id)}
                        className="rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-gold)]"
                      >
                        {locale === 'bn' ? 'ব্যক্তিগত প্রমাণ দেখুন' : 'Inspect Private Proof'}
                      </button>
                    </div>
                  )}

                  {canReview ? (
                    <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          inputMode="decimal"
                          data-testid={`verify-amount-${pay.id}`}
                          value={verifiedAmountMap[pay.id] ?? ''}
                          onChange={(e) => setVerifiedAmountMap({ ...verifiedAmountMap, [pay.id]: e.target.value })}
                          aria-label={`Verified BDT amount for ${pay.id}`}
                          placeholder="Verified BDT (e.g. 5000.00)"
                          className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-xs font-tabular text-[var(--text-primary)]"
                        />
                        <input
                          type="text"
                          data-testid={`verify-note-${pay.id}`}
                          value={noteMap[pay.id] ?? ''}
                          onChange={(e) => setNoteMap({ ...noteMap, [pay.id]: e.target.value })}
                          placeholder="Mandatory ledger verification note or rejection reason..."
                          className="sm:col-span-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-xs text-[var(--text-primary)]"
                        />
                      </div>
                      <label className="flex items-start gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                        <input
                          type="checkbox"
                          data-testid={`verify-confirm-${pay.id}`}
                          checked={Boolean(confirmVerifyMap[pay.id])}
                          onChange={(e) => setConfirmVerifyMap({ ...confirmVerifyMap, [pay.id]: e.target.checked })}
                          className="mt-0.5 accent-[var(--accent-primary)]"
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
                          data-testid={`verify-payment-${pay.id}`}
                          onClick={() => requestApprove(pay.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-2 text-xs font-medium text-white"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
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
                          onClick={() => requestReject(pay.id)}
                          style={{
                            borderColor: 'var(--semantic-rose-border)',
                            color: 'var(--semantic-rose)',
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-medium hover:bg-[var(--semantic-rose-bg)]"
                        >
                          <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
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
                              data-testid={`refund-amount-${pay.id}`}
                              value={refundAmountMap[pay.id] ?? ''}
                              onChange={(e) => setRefundAmountMap({ ...refundAmountMap, [pay.id]: e.target.value })}
                              aria-label={`Refund amount BDT for ${pay.id}`}
                              placeholder="Refund BDT"
                              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-1.5 text-xs font-tabular text-[var(--text-primary)]"
                            />
                            <input
                              type="text"
                              data-testid={`refund-reference-${pay.id}`}
                              value={refundRefMap[pay.id] ?? ''}
                              onChange={(e) => setRefundRefMap({ ...refundRefMap, [pay.id]: e.target.value })}
                              placeholder="Optional refund TrxID..."
                              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-1.5 text-xs font-tabular text-[var(--text-primary)]"
                            />
                            <input
                              type="text"
                              data-testid={`refund-reason-${pay.id}`}
                              value={refundReasonMap[pay.id] ?? ''}
                              onChange={(e) => setRefundReasonMap({ ...refundReasonMap, [pay.id]: e.target.value })}
                              placeholder="Refund reason (min 5 chars)..."
                              className="sm:col-span-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
                            />
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label
                              style={{ color: 'var(--semantic-amber)' }}
                              className="flex items-start gap-2 text-xs font-medium cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                data-testid={`refund-confirm-${pay.id}`}
                                checked={Boolean(confirmRefundMap[pay.id])}
                                onChange={(e) =>
                                  setConfirmRefundMap({ ...confirmRefundMap, [pay.id]: e.target.checked })
                                }
                                className="mt-0.5 accent-[var(--accent-gold)]"
                              />
                              <span>
                                Confirm compensating debit ledger entry (reference stays permanently locked).
                              </span>
                            </label>
                            <button
                              type="button"
                              data-testid={`refund-payment-${pay.id}`}
                              onClick={() => requestRefund(pay.id)}
                              style={{
                                borderColor: 'var(--semantic-amber-border)',
                                color: 'var(--semantic-amber)',
                              }}
                              className="inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-[var(--semantic-amber-bg)]"
                            >
                              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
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

        <ConfirmDialog
          open={Boolean(pendingDialog)}
          title={
            pendingDialog?.kind === 'APPROVE'
              ? locale === 'bn'
                ? 'পেমেন্ট যাচাই ও রসিদ ইস্যু নিশ্চিত করুন'
                : 'Confirm Payment Verification & Receipt'
              : pendingDialog?.kind === 'REJECT'
                ? locale === 'bn'
                  ? 'পেমেন্ট প্রত্যাখ্যান নিশ্চিত করুন'
                  : 'Confirm Payment Rejection'
                : locale === 'bn'
                  ? 'লেজার রিফান্ড এন্ট্রি নিশ্চিত করুন'
                  : 'Confirm Compensating Refund Entry'
          }
          description={
            pendingDialog?.kind === 'APPROVE'
              ? `Verify ${pendingDialog.paymentId} for ${formatBDTMinor(pendingDialog.amountMinor, locale)} and issue an immutable ledger receipt. Note: "${pendingDialog.note}"`
              : pendingDialog?.kind === 'REJECT'
                ? `Reject ${pendingDialog.paymentId} with reason: "${pendingDialog.reason}". The transaction reference will remain logged.`
                : pendingDialog?.kind === 'REFUND'
                  ? `Record debit refund of ${formatBDTMinor(pendingDialog.amountMinor, locale)} on ${pendingDialog.paymentId}. Original reference remains permanently locked. Reason: "${pendingDialog.reason}"`
                  : ''
          }
          confirmLabel={
            pendingDialog?.kind === 'APPROVE'
              ? locale === 'bn'
                ? 'যাচাই নিশ্চিত করুন'
                : 'Confirm Verification'
              : pendingDialog?.kind === 'REJECT'
                ? locale === 'bn'
                  ? 'প্রত্যাখ্যান নিশ্চিত করুন'
                  : 'Confirm Rejection'
                : locale === 'bn'
                  ? 'রিফান্ড রেকর্ড করুন'
                  : 'Confirm Refund'
          }
          cancelLabel={t.common.cancel}
          tone={pendingDialog?.kind === 'APPROVE' ? 'primary' : pendingDialog?.kind === 'REJECT' ? 'danger' : 'warning'}
          busy={mutating}
          onConfirm={executeConfirmedDialog}
          onCancel={() => setPendingDialog(null)}
        />
      </PageTransition>
    </AdminLayout>
  );
};

export const AdminOrdersPage: React.FC = () => {
  const { repo, session, locale, t, toast } = useApp();
  const [queues, setQueues] = useState<AdminQueuesDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [offerMajor, setOfferMajor] = useState<Record<string, string>>({});
  const [offerExpiryDays, setOfferExpiryDays] = useState<Record<string, string>>({});
  const [supportReplyMap, setSupportReplyMap] = useState<Record<string, string>>({});
  const [reqReviewNoteMap, setReqReviewNoteMap] = useState<Record<string, string>>({});
  const [reviewingReqId, setReviewingReqId] = useState<string | null>(null);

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
      toast.error(res.error.message);
      return;
    }
    toast.success(`Order transitioned to ${nextState}.`);
    await load();
  };

  const handleReviewRequirement = async (
    reqId: string,
    decision: ReviewEngagementRequirementInput['decision'],
  ) => {
    setErrorMsg(null);
    const note = (reqReviewNoteMap[reqId] ?? '').trim();
    if ((decision === 'REJECTED' || decision === 'BLOCKED') && note.length < 5) {
      const msg =
        locale === 'bn'
          ? 'প্রত্যাখ্যান বা ব্লকার নোট কমপক্ষে ৫ অক্ষরের হতে হবে।'
          : 'Provide a review note (at least 5 characters) when rejecting or blocking.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }
    setReviewingReqId(reqId);
    const res = await repo.adminReviewEngagementRequirement({
      requirement_id: reqId,
      decision,
      review_note: note,
    });
    setReviewingReqId(null);
    if (res.error) {
      setErrorMsg(res.error.message);
      toast.error(res.error.message);
      return;
    }
    toast.success(`Requirement updated to ${decision}.`);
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
                const reqs = ord.requirements ?? [];
                return (
                  <div
                    key={ord.id}
                    data-testid={`admin-order-${ord.id}`}
                    className="atelier-card rounded-xl p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-tabular text-xs font-semibold text-[var(--accent-gold)]">
                          {ord.order_code} · {ord.business_name}
                        </p>
                        <p className="text-sm font-semibold text-[var(--text-primary)]">{ord.brief_summary}</p>
                        {ord.commercial_context && Object.keys(ord.commercial_context).length > 0 && (
                          <p className="text-[11px] font-tabular text-[var(--text-muted)] mt-0.5">
                            Context:{' '}
                            {[
                              ord.commercial_context.dept && `Dept=${ord.commercial_context.dept}`,
                              ord.commercial_context.service_id && `Service=${ord.commercial_context.service_id}`,
                              ord.commercial_context.rate_id && `Rate=${ord.commercial_context.rate_id}`,
                              ord.commercial_context.objective && `Objective=${ord.commercial_context.objective}`,
                              ord.commercial_context.complexity && `Complexity=${ord.commercial_context.complexity}`,
                              ord.commercial_context.timeline && `Timeline=${ord.commercial_context.timeline}`,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                      </div>
                      <div className="text-right text-xs font-tabular space-y-1">
                        <StatusLabel
                          bordered
                          tone={ord.state === 'COMPLETED' ? 'emerald' : ord.state === 'CANCELLED' ? 'rose' : 'gold'}
                          label={t.orderStates[ord.state]}
                        />
                        <p className="text-[var(--text-muted)]">
                          Paid {formatBDTMinor(ord.verified_paid_minor, locale)} / {formatBDTMinor(ord.total_payable_minor, locale)}
                        </p>
                      </div>
                    </div>

                    {reqs.length > 0 && (
                      <div
                        data-testid={`admin-order-reqs-${ord.id}`}
                        className="pt-3 border-t border-[var(--border-hairline)] space-y-2.5"
                      >
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-gold)]">
                          {locale === 'bn' ? 'এনগেজমেন্ট অনবোর্ডিং ইনপুট' : 'Engagement Onboarding Requirements'} ({reqs.length})
                        </p>
                        <div className="space-y-2">
                          {reqs.map((req) => (
                            <div
                              key={req.id}
                              data-testid={`admin-req-${req.id}`}
                              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 space-y-2 text-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <span className="font-tabular font-semibold text-[var(--text-primary)] mr-2">
                                    {req.requirement_key}
                                  </span>
                                  <span className="text-[var(--text-secondary)]">
                                    {locale === 'bn' ? req.title_bn : req.title_en}
                                  </span>
                                </div>
                                <StatusLabel
                                  bordered
                                  tone={
                                    req.status === 'APPROVED' || req.status === 'COMPLETED'
                                      ? 'emerald'
                                      : req.status === 'REJECTED' || req.status === 'BLOCKED'
                                        ? 'rose'
                                        : req.status === 'REVIEW_PENDING' || req.status === 'SUBMITTED'
                                          ? 'blue'
                                          : 'gold'
                                  }
                                  label={ADMIN_REQ_STATUS_LABELS[req.status]?.[locale] ?? req.status}
                                />
                              </div>
                              {(req.submission_note || req.linked_asset_id || req.linked_product_ids.length > 0) && (
                                <p className="text-[11px] text-[var(--text-muted)]">
                                  {locale === 'bn' ? 'নোট:' : 'Note:'} {req.submission_note || '—'}
                                  {req.linked_asset_id ? ` · ${locale === 'bn' ? 'ফাইল:' : 'Asset:'} ${req.linked_asset_id}` : ''}
                                  {req.linked_product_ids.length > 0
                                    ? ` · ${locale === 'bn' ? 'সংযুক্ত পণ্য:' : 'SKUs linked:'} ${req.linked_product_ids.length}`
                                    : ''}
                                </p>
                              )}
                              {req.review_note && (
                                <p className="text-[11px] text-[var(--accent-gold)]">
                                  {locale === 'bn' ? 'রিভিউ:' : 'Review:'} {req.review_note}
                                </p>
                              )}
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  type="text"
                                  data-testid={`admin-req-note-${req.id}`}
                                  value={reqReviewNoteMap[req.id] ?? ''}
                                  onChange={(e) => setReqReviewNoteMap({ ...reqReviewNoteMap, [req.id]: e.target.value })}
                                  placeholder={
                                    locale === 'bn'
                                      ? 'রিভিউ নোট লিখুন (প্রত্যাখ্যান/ব্লক করতে কমপক্ষে ৫ অক্ষর)...'
                                      : 'Review note (required min 5 chars to reject/block)...'
                                  }
                                  className="min-w-[200px] flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                                />
                                <button
                                  type="button"
                                  data-testid={`admin-req-approve-${req.id}`}
                                  disabled={reviewingReqId === req.id}
                                  onClick={() => handleReviewRequirement(req.id, 'APPROVED')}
                                  style={{ borderColor: 'var(--semantic-emerald-border)', color: 'var(--semantic-emerald)' }}
                                  className="rounded-lg border px-2.5 py-1.5 text-[11px] font-medium hover:bg-[var(--semantic-emerald-bg)] disabled:opacity-40 whitespace-nowrap"
                                >
                                  {locale === 'bn' ? 'অনুমোদন' : 'Approve'}
                                </button>
                                <button
                                  type="button"
                                  data-testid={`admin-req-reject-${req.id}`}
                                  disabled={reviewingReqId === req.id}
                                  onClick={() => handleReviewRequirement(req.id, 'REJECTED')}
                                  style={{ borderColor: 'var(--semantic-rose-border)', color: 'var(--semantic-rose)' }}
                                  className="rounded-lg border px-2.5 py-1.5 text-[11px] font-medium hover:bg-[var(--semantic-rose-bg)] disabled:opacity-40 whitespace-nowrap"
                                >
                                  {locale === 'bn' ? 'সংশোধন' : 'Reject'}
                                </button>
                                <button
                                  type="button"
                                  data-testid={`admin-req-block-${req.id}`}
                                  disabled={reviewingReqId === req.id}
                                  onClick={() => handleReviewRequirement(req.id, 'BLOCKED')}
                                  style={{ borderColor: 'var(--semantic-amber-border)', color: 'var(--semantic-amber)' }}
                                  className="rounded-lg border px-2.5 py-1.5 text-[11px] font-medium hover:bg-[var(--semantic-amber-bg)] disabled:opacity-40 whitespace-nowrap"
                                >
                                  {locale === 'bn' ? 'ব্লক' : 'Block'}
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {nextStates.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--border-hairline)]">
                        {nextStates.map((st) => (
                          <button
                            key={st}
                            type="button"
                            data-testid={`transition-order-${ord.id}-${st}`}
                            onClick={() => handleTransition(ord.id, st)}
                            className="rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-gold)]"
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
              <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                Quote Requests ({queues.quotes.length})
              </h2>
              {queues.quotes.map((qt) => (
                <div
                  key={qt.id}
                  data-testid={`admin-quote-${qt.id}`}
                  className="atelier-card rounded-xl p-5 space-y-3"
                >
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-tabular font-semibold text-[var(--accent-gold)]">{qt.quote_code}</span>
                    <StatusLabel
                      bordered
                      tone={qt.state === 'ACCEPTED' ? 'emerald' : qt.state === 'OFFERED' ? 'gold' : 'neutral'}
                      label={t.quoteStates[qt.state]}
                    />
                  </div>
                  <p className="text-sm text-[var(--text-primary)]">{qt.brief_notes}</p>
                  {qt.commercial_context && Object.keys(qt.commercial_context).length > 0 && (
                    <p className="text-[11px] font-tabular text-[var(--text-muted)]">
                      Context:{' '}
                      {[
                        qt.commercial_context.dept && `Dept=${qt.commercial_context.dept}`,
                        qt.commercial_context.service_id && `Service=${qt.commercial_context.service_id}`,
                        qt.commercial_context.rate_id && `Rate=${qt.commercial_context.rate_id}`,
                        qt.commercial_context.objective && `Objective=${qt.commercial_context.objective}`,
                        qt.commercial_context.complexity && `Complexity=${qt.commercial_context.complexity}`,
                        qt.commercial_context.timeline && `Timeline=${qt.commercial_context.timeline}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                  {qt.state === 'REQUESTED' && (
                    <div className="flex flex-wrap gap-2 items-center">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={offerMajor[qt.id] ?? '5000.00'}
                        onChange={(e) => setOfferMajor({ ...offerMajor, [qt.id]: e.target.value })}
                        aria-label={`Offer amount BDT for ${qt.quote_code}`}
                        className="w-32 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-1.5 text-xs font-tabular text-[var(--text-primary)]"
                      />
                      <input
                        type="number"
                        min={1}
                        max={90}
                        value={offerExpiryDays[qt.id] ?? '14'}
                        onChange={(e) => setOfferExpiryDays({ ...offerExpiryDays, [qt.id]: e.target.value })}
                        aria-label={`Expiry days for ${qt.quote_code}`}
                        className="w-20 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-2.5 py-1.5 text-xs font-tabular text-[var(--text-primary)]"
                      />
                      <span className="text-[11px] text-[var(--text-muted)]">days</span>
                      <button
                        type="button"
                        data-testid={`send-quote-offer-${qt.id}`}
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
                          else {
                            toast.success(`Quote offer dispatched for ${qt.quote_code}.`);
                            await load();
                          }
                        }}
                        className="rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-1.5 text-xs font-medium text-white"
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
                <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                  Support Inbox ({queues.support_threads.length})
                </h2>
                {queues.support_threads.map((th) => (
                  <div
                    key={th.id}
                    data-testid={`admin-support-${th.id}`}
                    className="atelier-card rounded-xl p-5 space-y-3"
                  >
                    <div className="flex justify-between items-center text-xs">
                      <span className="font-semibold text-[var(--text-primary)]">{th.subject}</span>
                      <StatusLabel bordered tone={th.status === 'OPEN' ? 'gold' : 'emerald'} label={th.status} />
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
                        data-testid={`admin-support-reply-${th.id}`}
                        value={supportReplyMap[th.id] ?? ''}
                        onChange={(e) => setSupportReplyMap({ ...supportReplyMap, [th.id]: e.target.value })}
                        placeholder="Founder reply..."
                        className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
                      />
                      <button
                        type="button"
                        data-testid={`admin-support-send-${th.id}`}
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
                        className="rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-3.5 py-1.5 text-xs font-medium text-white"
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
  const { repo, session, locale, t, isDemoMode, toast } = useApp();
  const [queues, setQueues] = useState<AdminQueuesDTO | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [versionLabel, setVersionLabel] = useState('v1.1');
  const [deliveryFile, setDeliveryFile] = useState<File | null>(null);
  const [fileName, setFileName] = useState('deliverable-package-v1.1.zip');
  const [notes, setNotes] = useState('Reviewed and ready for client inspection.');
  const [qaChecks, setQaChecks] = useState<FounderQaCheckState>(() => createInitialQaState());
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [pendingPublish, setPendingPublish] = useState<{
    orderId: string;
    versionLabel: string;
    file: File | null;
    fileName: string;
    notes: string;
    contextKey: string;
  } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [fileSelectionSeq, setFileSelectionSeq] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const deliveryContextKey = `${session?.user_id ?? ''}|${selectedOrderId}|${versionLabel.trim()}|${fileSelectionSeq}|${deliveryFile ? `${deliveryFile.name}:${deliveryFile.size}:${deliveryFile.lastModified}` : fileName.trim()}|${notes.trim()}`;

  useEffect(() => {
    setQaChecks(createInitialQaState());
    setConfirmPublish(false);
    setConfirmDialogOpen(false);
    setPendingPublish(null);
  }, [deliveryContextKey]);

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
    setFileSelectionSeq((s) => s + 1);
  };

  const handleRequestPublish = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setMsg(null);
    if (!selectedOrderId) {
      setErrorMsg(locale === 'bn' ? 'একটি অর্ডার নির্বাচন করুন।' : 'Select a target order.');
      return;
    }
    if (!allQaItemsConfirmed(qaChecks)) {
      setErrorMsg(
        locale === 'bn'
          ? 'প্রকাশের আগে ফাউন্ডার ডেলিভারি QA চেকলিস্টের সব আইটেম নিশ্চিত করুন।'
          : 'Confirm every item in the Founder Delivery QA checklist before publishing.',
      );
      return;
    }
    if (!confirmPublish) {
      setErrorMsg(
        locale === 'bn'
          ? 'গ্রাহককে জানানোর আগে ডেলিভারি প্রকাশনা নিশ্চিত করুন।'
          : 'Confirm delivery publication checkbox before notifying the customer.',
      );
      return;
    }
    if (!isDemoMode && !deliveryFile) {
      setErrorMsg(
        locale === 'bn'
          ? 'একটি বৈধ ডেলিভারি ফাইল সংযুক্ত করুন (.zip, .pdf, .png, .jpg, .webp, .txt)।'
          : 'Please attach a valid deliverable file (.zip, .pdf, .png, .jpg, .webp, .txt).',
      );
      return;
    }
    setPendingPublish({
      orderId: selectedOrderId,
      versionLabel: versionLabel.trim(),
      file: deliveryFile,
      fileName: fileName.trim(),
      notes: notes.trim(),
      contextKey: deliveryContextKey,
    });
    setConfirmDialogOpen(true);
  };

  const executePublish = async () => {
    if (
      !pendingPublish ||
      pendingPublish.contextKey !== deliveryContextKey ||
      !allQaItemsConfirmed(qaChecks) ||
      !confirmPublish ||
      uploading
    ) {
      setConfirmDialogOpen(false);
      setPendingPublish(null);
      setErrorMsg(
        locale === 'bn'
          ? 'ডেলিভারি প্রসঙ্গ পরিবর্তিত হয়েছে বা QA অসম্পূর্ণ। অনুগ্রহ করে পুনরায় যাচাই করুন।'
          : 'Delivery context changed or QA checks are incomplete. Please re-verify before publishing.',
      );
      return;
    }
    setUploading(true);
    const res = await repo.adminPublishDelivery(
      pendingPublish.orderId,
      pendingPublish.versionLabel,
      pendingPublish.file,
      pendingPublish.fileName,
      pendingPublish.notes,
      `del-${pendingPublish.orderId}-${pendingPublish.versionLabel}-${pendingPublish.fileName}`,
    );
    setUploading(false);
    setConfirmDialogOpen(false);
    setPendingPublish(null);
    if (res.error) {
      setErrorMsg(locale === 'bn' && res.error.messageBn ? res.error.messageBn : res.error.message);
      toast.error(res.error.message);
      return;
    }
    setDeliveryFile(null);
    setConfirmPublish(false);
    setQaChecks(createInitialQaState());
    const okMsg = `Published ${pendingPublish.versionLabel} (${res.data?.file_name ?? pendingPublish.fileName}) to order ${pendingPublish.orderId}.`;
    setMsg(okMsg);
    toast.success(okMsg);
    await load();
  };

  return (
    <AdminLayout>
      <PageTransition className="space-y-6">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.admin.deliveries}</h1>
        {errorMsg && <ErrorView message={errorMsg} />}
        {msg && (
          <p className="text-xs font-medium" style={{ color: 'var(--semantic-emerald)' }}>
            {msg}
          </p>
        )}

        {!queues ? (
          <ConsoleSkeleton variant="form" />
        ) : (
          <form
            onSubmit={handleRequestPublish}
            data-testid="delivery-publish-form"
            className="atelier-card rounded-xl p-6 space-y-4 text-sm"
          >
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">Target Order</label>
              <select
                data-testid="delivery-order-select"
                value={selectedOrderId}
                onChange={(e) => setSelectedOrderId(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-[var(--text-primary)]"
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
                  data-testid="delivery-version-input"
                  required
                  value={versionLabel}
                  onChange={(e) => setVersionLabel(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 font-tabular text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">
                  Deliverable File (.zip, .pdf, .png, .jpg, .webp, .txt)
                </label>
                <input
                  type="file"
                  data-testid="delivery-file-input"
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
                    className="mt-2 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-1.5 text-xs font-tabular text-[var(--text-primary)]"
                  />
                )}
              </div>
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">Release Notes</label>
              <textarea
                data-testid="delivery-notes-input"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 text-[var(--text-primary)]"
              />
            </div>
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-4 space-y-2.5">
              <p className="text-xs font-semibold text-[var(--accent-gold)]">
                {locale === 'bn' ? 'ফাউন্ডার ডেলিভারি QA চেকলিস্ট' : 'Founder Delivery QA Review Checklist'}
              </p>
              <div className="space-y-2">
                {FOUNDER_DELIVERY_QA_ITEMS.map((item) => (
                  <label key={item.key} className="flex items-start gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                    <input
                      type="checkbox"
                      data-testid={`delivery-qa-${item.key}`}
                      checked={qaChecks[item.key] === true}
                      onChange={(e) => setQaChecks((prev) => ({ ...prev, [item.key]: e.target.checked }))}
                      className="mt-0.5 accent-[var(--accent-primary)]"
                    />
                    <span>{locale === 'bn' ? item.label_bn : item.label_en}</span>
                  </label>
                ))}
              </div>
            </div>
            <label className="flex items-start gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                data-testid="delivery-publish-confirm"
                checked={confirmPublish}
                onChange={(e) => setConfirmPublish(e.target.checked)}
                className="mt-0.5 accent-[var(--accent-primary)]"
              />
              <span>
                Confirm publication: moves order to CLIENT_REVIEW, notifies customer, and supersedes any prior unreviewed delivery version.
              </span>
            </label>
            <button
              type="submit"
              data-testid="delivery-publish-submit"
              disabled={uploading || !confirmPublish || !allQaItemsConfirmed(qaChecks)}
              className="rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50"
            >
              {uploading ? 'Uploading & Publishing...' : 'Publish Delivery Version'}
            </button>
          </form>
        )}

        <ConfirmDialog
          open={confirmDialogOpen}
          title={locale === 'bn' ? 'ডেলিভারি প্রকাশ নিশ্চিত করুন' : 'Confirm Delivery Publication'}
          description={`Publish ${versionLabel} (${fileName}) to order ${selectedOrderId}. Prior unreviewed versions will be superseded and the customer will be notified.`}
          confirmLabel={locale === 'bn' ? 'প্রকাশ করুন' : 'Publish Deliverable'}
          cancelLabel={t.common.cancel}
          tone="primary"
          busy={uploading}
          onConfirm={executePublish}
          onCancel={() => setConfirmDialogOpen(false)}
        />
      </PageTransition>
    </AdminLayout>
  );
};

export const AdminSubscriptionsPage: React.FC = () => {
  const { repo, session, locale, t, toast } = useApp();
  const [queues, setQueues] = useState<AdminQueuesDTO | null>(null);
  const [confirmSubMap, setConfirmSubMap] = useState<Record<string, boolean>>({});
  const [reconcileReasonMap, setReconcileReasonMap] = useState<Record<string, string>>({});
  const [pendingReconcile, setPendingReconcile] = useState<{
    subId: string;
    planId: string;
    action: SubscriptionReconcileAction;
    reason: string;
  } | null>(null);
  const [mutating, setMutating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = async () => {
    const res = await repo.adminListQueues();
    if (res.data) setQueues(res.data);
    if (res.error) setErrorMsg(res.error.message);
  };

  useEffect(() => {
    if (session?.role === 'FOUNDER_ADMIN') load();
  }, [session]);

  const executeReconcile = async () => {
    if (!pendingReconcile) return;
    setMutating(true);
    setErrorMsg(null);
    const res = await repo.adminReconcileSubscriptionEntitlement(
      pendingReconcile.subId,
      pendingReconcile.action,
      pendingReconcile.reason,
    );
    setMutating(false);
    setPendingReconcile(null);
    if (res.error) {
      setErrorMsg(res.error.message);
      toast.error(res.error.message);
      return;
    }
    toast.success(`Subscription ${pendingReconcile.planId} updated (${pendingReconcile.action}).`);
    await load();
  };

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
                  data-testid={`admin-subscription-${sub.id}`}
                  className="atelier-card rounded-xl p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-4">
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
                        {sub.entitlement_status && (
                          <StatusLabel
                            bordered
                            tone={sub.entitlement_status === 'UNDERFUNDED_REVIEW' ? 'rose' : 'neutral'}
                            label={`Entitlement: ${sub.entitlement_status}`}
                          />
                        )}
                      </div>
                      <p className="text-sm font-semibold text-[var(--text-primary)]">{sub.plan_name_en}</p>
                      <p className="font-tabular text-xs text-[var(--text-muted)]">
                        {formatBDTMinor(sub.monthly_amount_minor, locale)} / 30d ({sub.billing_policy ?? 'FIXED_30_DAYS'})
                        {sub.period_end_utc ? ` · Ends ${sub.period_end_utc.slice(0, 10)}` : ''}
                      </p>
                      {sub.entitlement_note && (
                        <p className="mt-1 text-xs font-medium" style={{ color: 'var(--semantic-amber)' }}>
                          {sub.entitlement_note}
                        </p>
                      )}
                    </div>
                    <div className="text-xs font-tabular">
                      {readyCycle ? (
                        <StatusLabel bordered tone="emerald" label={`Cycle #${readyCycle.cycle_number} PAID_READY`} />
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
                          data-testid={`activate-subscription-consent-${sub.id}`}
                          checked={Boolean(confirmSubMap[sub.id])}
                          onChange={(e) => setConfirmSubMap({ ...confirmSubMap, [sub.id]: e.target.checked })}
                          className="accent-[var(--accent-primary)]"
                        />
                        <span>Confirm manual +30 day (FIXED_30_DAYS) activation for paid cycle #{readyCycle.cycle_number}</span>
                      </label>
                      <button
                        type="button"
                        data-testid={`activate-subscription-${sub.id}`}
                        disabled={!confirmSubMap[sub.id]}
                        onClick={async () => {
                          setErrorMsg(null);
                          const res = await repo.adminActivatePlan(sub.id, `act-${sub.id}-c${readyCycle.cycle_number}`);
                          if (res.error) setErrorMsg(res.error.message);
                          else {
                            setConfirmSubMap((prev) => ({ ...prev, [sub.id]: false }));
                            toast.success(`Activated cycle #${readyCycle.cycle_number} for ${sub.plan_id}.`);
                            await load();
                          }
                        }}
                        className="rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
                      >
                        {sub.status === 'PENDING' ? 'Activate 30-Day Period' : 'Manual Renew +30 Days'}
                      </button>
                    </div>
                  )}
                  {sub.status !== 'CANCELLED' && (sub.entitlement_status === 'UNDERFUNDED_REVIEW' || sub.status === 'ACTIVE') && (
                    <div className="pt-2 border-t border-[var(--border-hairline)] flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        data-testid={`reconcile-reason-${sub.id}`}
                        aria-label={`Entitlement reconciliation reason for ${sub.plan_id}`}
                        value={reconcileReason}
                        onChange={(e) => setReconcileReasonMap({ ...reconcileReasonMap, [sub.id]: e.target.value })}
                        placeholder="Founder audit reason (min 5 chars)..."
                        className="min-w-[220px] flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
                      />
                      {sub.entitlement_status === 'UNDERFUNDED_REVIEW' && (
                        <button
                          type="button"
                          data-testid={`reconcile-approve-${sub.id}`}
                          disabled={reconcileReason.trim().length < 5}
                          onClick={() =>
                            setPendingReconcile({
                              subId: sub.id,
                              planId: sub.plan_id,
                              action: 'APPROVE_EXCEPTION',
                              reason: reconcileReason.trim(),
                            })
                          }
                          style={{
                            borderColor: 'var(--semantic-emerald-border)',
                            color: 'var(--semantic-emerald)',
                          }}
                          className="rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-[var(--semantic-emerald-bg)] disabled:opacity-40"
                        >
                          Approve Exception
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={reconcileReason.trim().length < 5}
                        onClick={() =>
                          setPendingReconcile({
                            subId: sub.id,
                            planId: sub.plan_id,
                            action: 'SUSPEND_ACCESS',
                            reason: reconcileReason.trim(),
                          })
                        }
                        style={{
                          borderColor: 'var(--semantic-amber-border)',
                          color: 'var(--semantic-amber)',
                        }}
                        className="rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-[var(--semantic-amber-bg)] disabled:opacity-40"
                      >
                        Suspend Access
                      </button>
                      <button
                        type="button"
                        disabled={reconcileReason.trim().length < 5}
                        onClick={() =>
                          setPendingReconcile({
                            subId: sub.id,
                            planId: sub.plan_id,
                            action: 'CANCEL_SUBSCRIPTION',
                            reason: reconcileReason.trim(),
                          })
                        }
                        style={{
                          borderColor: 'var(--semantic-rose-border)',
                          color: 'var(--semantic-rose)',
                        }}
                        className="rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-[var(--semantic-rose-bg)] disabled:opacity-40"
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

        <ConfirmDialog
          open={Boolean(pendingReconcile)}
          title={locale === 'bn' ? 'সাবস্ক্রিপশন এনটাইটেলমেন্ট পরিবর্তন নিশ্চিত করুন' : 'Confirm Entitlement Reconciliation'}
          description={
            pendingReconcile
              ? `Apply ${pendingReconcile.action} to subscription ${pendingReconcile.planId}. Reason: "${pendingReconcile.reason}"`
              : ''
          }
          confirmLabel={locale === 'bn' ? 'পরিবর্তন নিশ্চিত করুন' : 'Confirm Action'}
          cancelLabel={t.common.cancel}
          tone={
            pendingReconcile?.action === 'CANCEL_SUBSCRIPTION'
              ? 'danger'
              : pendingReconcile?.action === 'SUSPEND_ACCESS'
                ? 'warning'
                : 'primary'
          }
          busy={mutating}
          onConfirm={executeReconcile}
          onCancel={() => setPendingReconcile(null)}
        />
      </PageTransition>
    </AdminLayout>
  );
};
