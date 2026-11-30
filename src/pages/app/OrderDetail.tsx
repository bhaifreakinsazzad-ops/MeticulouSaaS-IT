import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Download, MessageSquareWarning } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBDTMinor, formatDhakaTime } from '../../domain/pricing';
import type { OrderRecord, PaymentSubmissionRecord, ReceiptRecord } from '../../domain/types';
import { AppLink } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ConsoleSkeleton } from '../../components/ui/Skeleton';
import { ErrorView } from '../../components/ui/StateViews';
import { WorkspaceLayout } from './WorkspaceLayout';

export const OrderDetailPage: React.FC<{ orderId: string }> = ({ orderId }) => {
  const { repo, session, locale, t } = useApp();
  const [loading, setLoading] = useState(true);
  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [payments, setPayments] = useState<PaymentSubmissionRecord[]>([]);
  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);
  const [feedbackText, setFeedbackText] = useState('');
  const [downloadNote, setDownloadNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadOrder = async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await repo.getOrder(orderId);
    if (res.error || !res.data) {
      setErrorMsg(res.error?.message ?? 'Order could not be loaded.');
      setLoading(false);
      return;
    }
    setOrder(res.data.order);
    setPayments(res.data.payments);
    setReceipts(res.data.receipts);
    setLoading(false);
  };

  useEffect(() => {
    if (session) loadOrder();
  }, [orderId, session]);

  const handleDownload = async (deliveryId: string) => {
    if (!order) return;
    setErrorMsg(null);
    const res = await repo.requestDownloadUrl(order.id, deliveryId);
    if (res.error || !res.data) {
      setErrorMsg(res.error?.message ?? 'Download unavailable.');
      return;
    }
    if (res.data.isSampleOnly) {
      setDownloadNote(
        locale === 'bn'
          ? `নমুনা ডাউনলোড প্রস্তুত: ${res.data.fileName} (${res.data.url})`
          : `Sample download ready: ${res.data.fileName} (${res.data.url})`,
      );
      return;
    }
    const anchor = document.createElement('a');
    anchor.href = res.data.url;
    anchor.download = res.data.fileName;
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setDownloadNote(
      locale === 'bn'
        ? `সাইনড ডাউনলোড শুরু হয়েছে: ${res.data.fileName}`
        : `Signed download started: ${res.data.fileName}`,
    );
  };

  const handleFeedback = async (deliveryId: string, decision: 'APPROVED' | 'REVISION_REQUESTED') => {
    if (!order) return;
    setErrorMsg(null);
    const res = await repo.submitDeliveryFeedback(
      order.id,
      deliveryId,
      decision,
      feedbackText.trim() || (decision === 'APPROVED' ? 'Approved by customer.' : 'Revision requested.'),
    );
    if (res.error) {
      setErrorMsg(res.error.message);
      return;
    }
    setFeedbackText('');
    await loadOrder();
  };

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
              <ArrowLeft className="w-4 h-4" />
              <span>{t.common.back}</span>
            </AppLink>

            {order.balance_due_minor > 0 && order.state === 'AWAITING_PAYMENT' && (
              <AppLink
                to={`/checkout/${order.id}`}
                className="rounded-lg bg-[#2459E0] px-4 py-2 text-xs font-medium text-white hover:bg-[#1D49BD]"
              >
                {t.checkout.submitPaymentBtn}
              </AppLink>
            )}
          </div>

          {errorMsg && <ErrorView message={errorMsg} />}

          {/* Order Header */}
          <div className="rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-tabular text-xs font-semibold text-[#C6A66D]">{order.order_code}</p>
                <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{order.business_name}</h1>
              </div>
              <span className="font-tabular text-sm font-semibold text-[#C6A66D]">{t.orderStates[order.state]}</span>
            </div>

            <p className="text-sm text-[var(--text-secondary)]">{order.brief_summary}</p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-[var(--border-hairline)] text-xs">
              <div>
                <p className="text-[var(--text-muted)]">{locale === 'bn' ? 'মোট মূল্য' : 'Total'}</p>
                <p className="font-tabular text-sm font-semibold text-[var(--text-primary)]">
                  {formatBDTMinor(order.total_payable_minor, locale)}
                </p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">{locale === 'bn' ? 'যাচাইকৃত পরিশোধ' : 'Verified Paid'}</p>
                <p className="font-tabular text-sm font-semibold text-emerald-400">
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
                  <span className="text-amber-400">
                    {locale === 'bn' ? 'অতিরিক্ত পরিশোধ:' : 'Overpayment Credit:'}{' '}
                    {formatBDTMinor(order.overpayment_minor ?? 0, locale)}
                  </span>
                )}
                {(order.refunded_total_minor ?? 0) > 0 && (
                  <span className="text-rose-400">
                    {locale === 'bn' ? 'মোট রিফান্ড:' : 'Total Refunded:'}{' '}
                    {formatBDTMinor(order.refunded_total_minor ?? 0, locale)}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Deliveries & Review Actions */}
          <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-4">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              {t.workspace.files} ({order.deliveries.filter((d) => d.published).length})
            </h2>
            {downloadNote && <p className="text-xs font-tabular text-emerald-400">{downloadNote}</p>}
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
                      className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="font-tabular text-xs font-semibold text-[#C6A66D]">
                            {del.version_label} · {del.file_size_label}
                          </p>
                          <p className="text-sm font-semibold text-[var(--text-primary)]">{del.file_name}</p>
                          <p className="text-xs text-[var(--text-secondary)]">{del.notes}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDownload(del.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[#C6A66D]"
                        >
                          <Download className="w-3.5 h-3.5" />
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
                              onClick={() => handleFeedback(del.id, 'APPROVED')}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2459E0] px-3.5 py-1.5 text-xs font-medium text-white"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{locale === 'bn' ? 'ডেলিভারি অনুমোদন করুন' : 'Approve Delivery'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleFeedback(del.id, 'REVISION_REQUESTED')}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[#C6A66D]"
                            >
                              <MessageSquareWarning className="w-3.5 h-3.5" />
                              <span>{locale === 'bn' ? 'রিভিশন অনুরোধ করুন' : 'Request Revision'}</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs font-medium text-[#C6A66D]">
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
            <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-3">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                {locale === 'bn' ? 'পেমেন্ট জমাসমূহ' : 'Payment Submissions'} ({payments.length})
              </h2>
              {payments.map((p) => (
                <div
                  key={p.id}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 text-xs space-y-1"
                >
                  <div className="flex justify-between font-tabular">
                    <span className="font-semibold text-[var(--text-primary)]">{p.reference_normalized}</span>
                    <span className="text-[#C6A66D]">{t.paymentStates[p.status]}</span>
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

            <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-3">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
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
                    className="rounded-lg border border-emerald-500/40 bg-[var(--surface-canvas)] p-3 text-xs space-y-1"
                  >
                    <p className="font-tabular font-semibold text-emerald-400">{r.receipt_number}</p>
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
          <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-3">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              {locale === 'bn' ? 'অর্ডার টাইমলাইন' : 'Order Timeline'}
            </h2>
            <div className="space-y-2.5 text-xs">
              {order.events.map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2 last:border-0"
                >
                  <div>
                    <span className="font-semibold text-[#C6A66D]">{t.orderStates[ev.to_state]}</span>
                    <span className="mx-1.5 text-[var(--text-muted)]">·</span>
                    <span className="text-[var(--text-primary)]">{ev.reason}</span>
                  </div>
                  <span className="font-tabular text-[var(--text-muted)]">{formatDhakaTime(ev.created_at_utc, locale)}</span>
                </div>
              ))}
            </div>
          </section>
        </PageTransition>
      )}
    </WorkspaceLayout>
  );
};
