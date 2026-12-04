import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, CheckCircle2, Download, MessageSquareWarning } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { trackConversionEvent } from '../../domain/analytics';
import { formatBDTMinor, formatDhakaTime } from '../../domain/pricing';
import type { OrderRecord, OrderState, PaymentSubmissionRecord, ReceiptRecord } from '../../domain/types';
import { AppLink } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ConsoleSkeleton } from '../../components/ui/Skeleton';
import { ErrorView, StatusLabel } from '../../components/ui/StateViews';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { WorkspaceLayout } from './WorkspaceLayout';
import { OrderRequirements } from './OrderRequirements';

const MILESTONE_ORDER: Array<{ key: OrderState; num: string; en: string; bn: string }> = [
  { key: 'AWAITING_PAYMENT', num: '01', en: 'Submitted', bn: 'অর্ডার জমা' },
  { key: 'CONFIRMED', num: '02', en: 'Payment Verified', bn: 'পেমেন্ট যাচাই' },
  { key: 'IN_PROGRESS', num: '03', en: 'In Progress', bn: 'কাজ চলমান' },
  { key: 'CLIENT_REVIEW', num: '04', en: 'Client Review', bn: 'ক্লায়েন্ট রিভিউ' },
  { key: 'COMPLETED', num: '05', en: 'Completed', bn: 'সম্পন্ন' },
];

function resolveMilestoneIndex(state: OrderState): number {
  if (state === 'DRAFT' || state === 'AWAITING_PAYMENT' || state === 'PAYMENT_REVIEW') return 0;
  if (state === 'CONFIRMED') return 1;
  if (state === 'IN_PROGRESS' || state === 'REVISION_REQUESTED') return 2;
  if (state === 'CLIENT_REVIEW') return 3;
  if (state === 'COMPLETED') return 4;
  return -1;
}

export const OrderDetailPage: React.FC<{ orderId: string }> = ({ orderId }) => {
  const { repo, session, locale, t, toast } = useApp();
  const [loading, setLoading] = useState(true);
  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [payments, setPayments] = useState<PaymentSubmissionRecord[]>([]);
  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);
  const [feedbackText, setFeedbackText] = useState('');
  const [downloadNote, setDownloadNote] = useState<string | null>(null);
  const [downloadReady, setDownloadReady] = useState<{
    deliveryId: string;
    url: string;
    fileName: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmApproveDeliveryId, setConfirmApproveDeliveryId] = useState<string | null>(null);
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  const seqRef = useRef(0);

  const loadOrder = useCallback(async () => {
    if (!session) return;
    const seq = ++seqRef.current;
    setLoading(true);
    setErrorMsg(null);
    const res = await repo.getOrder(orderId);
    if (seqRef.current !== seq) return;
    if (res.error || !res.data) {
      setOrder(null);
      setPayments([]);
      setReceipts([]);
      setErrorMsg(res.error?.message ?? 'Order could not be loaded.');
      setLoading(false);
      return;
    }
    setOrder(res.data.order);
    setPayments(res.data.payments);
    setReceipts(res.data.receipts);
    setLoading(false);
  }, [repo, orderId, session]);

  useEffect(() => {
    ++seqRef.current;
    setFeedbackText('');
    setDownloadReady(null);
    setDownloadNote(null);
    setConfirmApproveDeliveryId(null);
    setOrder(null);
    setPayments([]);
    setReceipts([]);
    setErrorMsg(null);
    if (session) loadOrder();
    else setLoading(false);
  }, [orderId, session?.user_id, loadOrder]);

  const handleDownload = async (deliveryId: string) => {
    if (!order) return;
    setErrorMsg(null);
    setDownloadReady(null);
    const res = await repo.requestDownloadUrl(order.id, deliveryId);
    if (res.error || !res.data) {
      setErrorMsg(res.error?.message ?? 'Download unavailable.');
      return;
    }
    if (res.data.isSampleOnly) {
      setDownloadReady({ deliveryId, url: res.data.url, fileName: res.data.fileName });
      setDownloadNote(
        locale === 'bn'
          ? `নমুনা ডাউনলোড প্রস্তুত: ${res.data.fileName} (${res.data.url})`
          : `Sample download ready: ${res.data.fileName} (${res.data.url})`,
      );
      return;
    }
    setDownloadReady({ deliveryId, url: res.data.url, fileName: res.data.fileName });
    setDownloadNote(
      locale === 'bn'
        ? `সাইনড ডাউনলোড প্রস্তুত: ${res.data.fileName}`
        : `Signed download ready: ${res.data.fileName}`,
    );
  };

  const handleFeedback = async (deliveryId: string, decision: 'APPROVED' | 'REVISION_REQUESTED', noteOverride?: string) => {
    if (!order) return;
    setErrorMsg(null);
    setSubmittingFeedback(true);
    const note = (noteOverride ?? feedbackText).trim();
    const res = await repo.submitDeliveryFeedback(
      order.id,
      deliveryId,
      decision,
      note || (decision === 'APPROVED' ? 'Approved by customer.' : 'Revision requested.'),
    );
    setSubmittingFeedback(false);
    if (res.error) {
      setErrorMsg(res.error.message);
      toast.error(res.error.message);
      return;
    }
    if (decision === 'APPROVED') {
      trackConversionEvent('delivery_accepted', {
        locale,
        flowKey: 'delivery-accept',
        props: { action: 'approved' },
      });
    }
    setConfirmApproveDeliveryId(null);
    setFeedbackText('');
    toast.success(
      decision === 'APPROVED'
        ? locale === 'bn'
          ? 'ডেলিভারি অনুমোদিত হয়েছে।'
          : 'Delivery approved.'
        : locale === 'bn'
          ? 'রিভিশন অনুরোধ পাঠানো হয়েছে।'
          : 'Revision requested.',
    );
    await loadOrder();
  };

  const milestoneIdx = order ? resolveMilestoneIndex(order.state) : -1;

  return (
    <WorkspaceLayout>
      {loading ? (
        <ConsoleSkeleton variant="detail" />
      ) : !order ? (
        <ErrorView code="NOT_FOUND" message={errorMsg ?? 'Order not found.'} />
      ) : (
        <PageTransition className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <AppLink
              to="/app/orders"
              className="inline-flex items-center gap-1.5 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>{t.common.back}</span>
            </AppLink>

            {order.balance_due_minor > 0 && order.state === 'AWAITING_PAYMENT' && (
              <AppLink
                to={`/checkout/${order.id}`}
                className="rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-2 text-xs font-medium text-white"
              >
                {t.checkout.submitPaymentBtn}
              </AppLink>
            )}
          </div>

          {errorMsg && <ErrorView message={errorMsg} />}

          {/* Order Header & Milestone Stepper */}
          <div className="rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-tabular text-xs font-semibold text-[var(--accent-gold)]">{order.order_code}</p>
                <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{order.business_name}</h1>
              </div>
              <StatusLabel
                bordered
                tone={
                  order.state === 'COMPLETED'
                    ? 'emerald'
                    : order.state === 'CANCELLED'
                      ? 'rose'
                      : order.state === 'REVISION_REQUESTED'
                        ? 'blue'
                        : 'gold'
                }
                label={t.orderStates[order.state]}
              />
            </div>

            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-4 space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-gold)]">
                {locale === 'bn' ? 'প্রজেক্ট ব্রিফ ও স্কোপ' : 'Project Brief & Purchased Scope'}
              </p>
              <p className="text-sm text-[var(--text-secondary)]">{order.brief_summary}</p>
              <p className="text-xs font-tabular text-[var(--text-muted)]">
                {locale === 'bn'
                  ? `আইটেম: ${order.lines.length} · ডেলিভারি ভার্সন: ${order.deliveries.length}`
                  : `Scoped Items: ${order.lines.length} · Deliverable Versions: ${order.deliveries.length}`}
              </p>
            </div>

            {/* Visual Milestone Stepper */}
            {order.state !== 'CANCELLED' && (
              <div className="pt-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2.5">
                  {locale === 'bn' ? 'অর্ডার অগ্রগতি ধাপসমূহ' : 'Order Milestone Progress'}
                </p>
                <ol className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {MILESTONE_ORDER.map((step, idx) => {
                    const completed = milestoneIdx > idx || order.state === 'COMPLETED';
                    const current = milestoneIdx === idx && order.state !== 'COMPLETED';
                    return (
                      <li
                        key={step.key}
                        className={`rounded-lg border px-2.5 py-2 flex items-center gap-2 ${
                          current
                            ? 'border-[var(--border-gold-strong)] bg-[var(--surface-subtle)]'
                            : completed
                              ? 'border-[var(--semantic-emerald-border)] bg-[var(--semantic-emerald-bg)]'
                              : 'border-[var(--border-hairline)] bg-[var(--surface-canvas)] opacity-70'
                        }`}
                      >
                        <span
                          style={
                            completed
                              ? { backgroundColor: 'var(--semantic-emerald)', color: '#FFFFFF' }
                              : current
                                ? { backgroundColor: 'var(--accent-primary)', color: '#FFFFFF' }
                                : undefined
                          }
                          className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] font-tabular text-[10px] font-semibold ${
                            !completed && !current ? 'bg-[var(--surface-subtle)] text-[var(--text-muted)]' : ''
                          }`}
                        >
                          {completed ? <Check className="w-3 h-3" aria-hidden="true" /> : step.num}
                        </span>
                        <span className="text-[11px] font-medium text-[var(--text-primary)] leading-tight">
                          {locale === 'bn' ? step.bn : step.en}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-[var(--border-hairline)] text-xs">
              <div>
                <p className="text-[var(--text-muted)]">{locale === 'bn' ? 'মোট মূল্য' : 'Total'}</p>
                <p className="font-tabular text-sm font-semibold text-[var(--text-primary)]">
                  {formatBDTMinor(order.total_payable_minor, locale)}
                </p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">{locale === 'bn' ? 'যাচাইকৃত পরিশোধ' : 'Verified Paid'}</p>
                <p className="font-tabular text-sm font-semibold" style={{ color: 'var(--semantic-emerald)' }}>
                  {formatBDTMinor(order.verified_paid_minor, locale)}
                </p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">{locale === 'bn' ? 'বকেয়া' : 'Balance Due'}</p>
                <p className="font-tabular text-sm font-semibold text-[var(--text-primary)]">
                  {formatBDTMinor(order.balance_due_minor, locale)}
                </p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">{locale === 'bn' ? 'রিভিশন সীমা' : 'Revisions Used'}</p>
                <p className="font-tabular text-sm font-semibold text-[var(--text-primary)]">
                  {order.revisions_used} / {order.revision_allowance}
                </p>
              </div>
            </div>
            {((order.overpayment_minor ?? 0) > 0 || (order.refunded_total_minor ?? 0) > 0) && (
              <div className="flex flex-wrap gap-4 pt-2 border-t border-[var(--border-hairline)] text-xs font-tabular">
                {(order.overpayment_minor ?? 0) > 0 && (
                  <span className="font-medium" style={{ color: 'var(--semantic-amber)' }}>
                    {locale === 'bn' ? 'অতিরিক্ত পরিশোধ:' : 'Overpayment Credit:'}{' '}
                    {formatBDTMinor(order.overpayment_minor ?? 0, locale)}
                  </span>
                )}
                {(order.refunded_total_minor ?? 0) > 0 && (
                  <span className="font-medium" style={{ color: 'var(--semantic-rose)' }}>
                    {locale === 'bn' ? 'মোট রিফান্ড:' : 'Total Refunded:'}{' '}
                    {formatBDTMinor(order.refunded_total_minor ?? 0, locale)}
                  </span>
                )}
              </div>
            )}
          </div>

          <OrderRequirements key={`${session?.user_id}:${order.id}`} order={order} onSaved={loadOrder} />

          {/* Deliveries & Review Actions */}
          <section className="atelier-card rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
              {t.workspace.files} ({order.deliveries.filter((d) => d.published).length})
            </h2>
            {downloadNote && (
              <div className="flex flex-wrap items-center gap-3 text-xs font-tabular font-medium" style={{ color: 'var(--semantic-emerald)' }}>
                <span>{downloadNote}</span>
                {downloadReady && (
                  <a
                    data-testid={`delivery-signed-download-${downloadReady.deliveryId}`}
                    href={downloadReady.url}
                    download={downloadReady.fileName}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-2"
                  >
                    {locale === 'bn' ? 'নিরাপদ লিংক খুলুন' : 'Open secure link'}
                  </a>
                )}
              </div>
            )}
            {order.deliveries.filter((d) => d.published).length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">
                {locale === 'bn' ? 'এখনো কোনো ডেলিভারি প্রকাশিত হয়নি।' : 'No deliveries published yet.'}
              </p>
            ) : (
              <div className="space-y-4">
                {order.deliveries
                  .filter((d) => d.published)
                  .map((del) => (
                    <div
                      key={del.id}
                      data-testid={`customer-delivery-${del.id}`}
                      className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="font-tabular text-xs font-semibold text-[var(--accent-gold)]">
                            {del.version_label} · {del.file_size_label}
                          </p>
                          <p className="text-sm font-semibold text-[var(--text-primary)]">{del.file_name}</p>
                          <p className="text-xs text-[var(--text-secondary)]">{del.notes}</p>
                        </div>
                        <button
                          type="button"
                          data-testid={`download-delivery-${del.id}`}
                          onClick={() => handleDownload(del.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-gold)] whitespace-nowrap shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {order.is_demo
                              ? locale === 'bn'
                                ? 'নমুনা ডাউনলোড'
                                : 'Sample Export'
                              : locale === 'bn'
                                ? 'ডাউনলোড করুন'
                                : 'Download Deliverable'}
                          </span>
                        </button>
                      </div>

                      {del.superseded ? (
                        <p className="text-xs font-tabular text-[var(--text-muted)]">
                          {locale === 'bn'
                            ? 'নতুন সংস্করণ দ্বারা প্রতিস্থাপিত (Superseded)'
                            : 'Superseded by newer published version'}
                        </p>
                      ) : del.customer_status === 'PENDING_REVIEW' && order.state === 'CLIENT_REVIEW' ? (
                        <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2.5">
                          <input
                            type="text"
                            data-testid={`delivery-feedback-${del.id}`}
                            value={feedbackText}
                            onChange={(e) => setFeedbackText(e.target.value)}
                            placeholder={
                              locale === 'bn'
                                ? 'মতামত বা রিভিশন নোট লিখুন...'
                                : 'Add acceptance note or revision feedback...'
                            }
                            className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                          />
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              data-testid={`approve-delivery-${del.id}`}
                              onClick={() => setConfirmApproveDeliveryId(del.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-3.5 py-1.5 text-xs font-medium text-white"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{locale === 'bn' ? 'ডেলিভারি অনুমোদন করুন' : 'Approve Delivery'}</span>
                            </button>
                            <button
                              type="button"
                              data-testid={`revise-delivery-${del.id}`}
                              onClick={() => handleFeedback(del.id, 'REVISION_REQUESTED')}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-gold)]"
                            >
                              <MessageSquareWarning className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{locale === 'bn' ? 'রিভিশন অনুরোধ করুন' : 'Request Revision'}</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs font-medium text-[var(--accent-gold)]">
                          Status: {del.customer_status} {del.customer_feedback ? `— ${del.customer_feedback}` : ''}
                        </p>
                      )}
                    </div>
                  ))}
              </div>
            )}
          </section>

          {/* Receipts & Payments */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <section className="atelier-card rounded-xl p-6 space-y-3">
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                {locale === 'bn' ? 'পেমেন্ট জমাসমূহ' : 'Payment Submissions'} ({payments.length})
              </h2>
              {payments.map((p) => (
                <div
                  key={p.id}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 text-xs space-y-1"
                >
                  <div className="flex justify-between items-center gap-2 font-tabular">
                    <span className="font-semibold text-[var(--text-primary)]">{p.reference_normalized}</span>
                    <StatusLabel
                      bordered
                      tone={p.status === 'VERIFIED' ? 'emerald' : p.status === 'REJECTED' ? 'rose' : 'gold'}
                      label={t.paymentStates[p.status]}
                    />
                  </div>
                  <p className="font-tabular text-[var(--text-secondary)]">
                    {p.method_id.toUpperCase()} · {formatBDTMinor(p.submitted_amount_minor, locale)}
                    {(p.refunded_amount_minor ?? 0) > 0
                      ? ` · Refunded: ${formatBDTMinor(p.refunded_amount_minor ?? 0, locale)}`
                      : ''}
                  </p>
                </div>
              ))}
            </section>

            <section className="atelier-card rounded-xl p-6 space-y-3">
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                {order.is_demo
                  ? locale === 'bn'
                    ? 'ইস্যুকৃত রসিদ (ডেমো)'
                    : 'Demo Receipts'
                  : locale === 'bn'
                    ? 'যাচাইকৃত রসিদসমূহ'
                    : 'Verified Payment Receipts'}{' '}
                ({receipts.length})
              </h2>
              {receipts.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  {locale === 'bn'
                    ? 'পেমেন্ট যাচাই সম্পন্ন হওয়ার আগে কোনো রসিদ তৈরি হয় না।'
                    : 'No receipt issued until founder verification succeeds.'}
                </p>
              ) : (
                receipts.map((r) => (
                  <div
                    key={r.id}
                    style={{ borderColor: 'var(--semantic-emerald-border)' }}
                    className="rounded-lg border bg-[var(--surface-canvas)] p-3 text-xs space-y-1"
                  >
                    <p className="font-tabular font-semibold" style={{ color: 'var(--semantic-emerald)' }}>
                      {r.receipt_number}
                    </p>
                    <p className="font-tabular text-[var(--text-primary)]">
                      {formatBDTMinor(r.verified_amount_minor, locale)} · {formatDhakaTime(r.issued_at_utc, locale)}
                    </p>
                    <p className="font-tabular text-[11px] text-[var(--text-muted)]">WATERMARK: {r.watermark}</p>
                  </div>
                ))
              )}
            </section>
          </div>

          {/* Audit Timeline */}
          <section className="atelier-card rounded-xl p-6 space-y-3">
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
              {locale === 'bn' ? 'অর্ডার টাইমলাইন' : 'Order Timeline'}
            </h2>
            <div className="space-y-2.5 text-xs">
              {order.events.map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2 last:border-0"
                >
                  <div>
                    <span className="font-semibold text-[var(--accent-gold)]">{t.orderStates[ev.to_state]}</span>
                    <span className="mx-1.5 text-[var(--text-muted)]">·</span>
                    <span className="text-[var(--text-primary)]">{ev.reason}</span>
                  </div>
                  <span className="font-tabular text-[var(--text-muted)]">{formatDhakaTime(ev.created_at_utc, locale)}</span>
                </div>
              ))}
            </div>
          </section>

          <ConfirmDialog
            open={Boolean(confirmApproveDeliveryId)}
            title={locale === 'bn' ? 'ডেলিভারি অনুমোদন নিশ্চিত করুন' : 'Confirm Delivery Approval'}
            description={
              locale === 'bn'
                ? 'অনুমোদন দিলে এই ডেলিভারি চূড়ান্ত হিসেবে চিহ্নিত হবে এবং অর্ডার COMPLETED অবস্থায় চলে যাবে।'
                : 'Approving marks this delivery as accepted and completes the order lifecycle.'
            }
            confirmLabel={locale === 'bn' ? 'চূড়ান্ত অনুমোদন দিন' : 'Approve & Complete'}
            cancelLabel={t.common.cancel}
            tone="primary"
            busy={submittingFeedback}
            initialReason={feedbackText}
            onConfirm={async (note) => {
              if (!confirmApproveDeliveryId) return;
              await handleFeedback(confirmApproveDeliveryId, 'APPROVED', note || feedbackText);
            }}
            onCancel={() => setConfirmApproveDeliveryId(null)}
          />
        </PageTransition>
      )}
    </WorkspaceLayout>
  );
};
