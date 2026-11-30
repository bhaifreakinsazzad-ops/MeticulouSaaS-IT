import React, { useEffect, useState } from 'react';
import { Clock, QrCode, ShieldAlert } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBDTMinor } from '../../domain/pricing';
import type { OrderRecord, PaymentMethodConfig, PaymentMethodId, PaymentSubmissionRecord } from '../../domain/types';
import { AppLink } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ErrorView, LoadingView } from '../../components/ui/StateViews';

export const PaymentSubmissionPage: React.FC<{ orderId: string }> = ({ orderId }) => {
  const { repo, session, locale, t, isOnline } = useApp();
  const [loading, setLoading] = useState(true);
  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [methods, setMethods] = useState<PaymentMethodConfig[]>([]);
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethodId>('bkash');
  const [referenceRaw, setReferenceRaw] = useState('');
  const [amountMajor, setAmountMajor] = useState('');
  const [proofFileName, setProofFileName] = useState('');
  const [submittedRecord, setSubmittedRecord] = useState<PaymentSubmissionRecord | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      const [ordRes, methRes] = await Promise.all([repo.getOrder(orderId), repo.listPaymentMethods()]);
      if (!active) return;
      if (ordRes.error || !ordRes.data) {
        setErrorMsg(ordRes.error?.message ?? 'Order not found.');
        setLoading(false);
        return;
      }
      setOrder(ordRes.data.order);
      setAmountMajor(String(Math.round(ordRes.data.order.balance_due_minor / 100)));
      if (methRes.data) {
        const enabled = methRes.data.filter((m) => m.enabled);
        setMethods(enabled);
        if (enabled.length > 0) setSelectedMethod(enabled[0].id);
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [orderId, repo, session]);

  if (!session) {
    return (
      <PageTransition className="mx-auto max-w-3xl px-4 py-12 space-y-4">
        <ErrorView code="UNAUTHENTICATED" message={t.checkout.signInRequiredDesc} />
        <AppLink
          to={`/login?redirect=${encodeURIComponent(`/checkout/${orderId}`)}`}
          className="inline-flex rounded-lg bg-[#2459E0] px-4 py-2 text-sm font-medium text-white"
        >
          {t.checkout.goToLogin}
        </AppLink>
      </PageTransition>
    );
  }

  if (loading) return <LoadingView />;
  if (!order) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <ErrorView message={errorMsg ?? 'Order not found.'} />
      </div>
    );
  }

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const parsedMajor = Number(amountMajor);
    if (!Number.isFinite(parsedMajor) || parsedMajor <= 0) {
      setErrorMsg(locale === 'bn' ? 'সঠিক টাকার পরিমাণ লিখুন।' : 'Enter a valid BDT amount greater than 0.');
      return;
    }
    setSubmitting(true);
    const res = await repo.submitPayment({
      order_id: order.id,
      method_id: selectedMethod,
      reference_raw: referenceRaw,
      submitted_amount_minor: Math.round(parsedMajor * 100),
      proof_file_name: proofFileName || undefined,
      idempotency_key: `idem-${order.id}-${Date.now().toString(36)}`,
    });
    setSubmitting(false);
    if (res.error || !res.data) {
      setErrorMsg(locale === 'bn' && res.error?.messageBn ? res.error.messageBn : res.error?.message ?? 'Submission failed.');
      return;
    }
    setSubmittedRecord(res.data);
  };

  if (submittedRecord) {
    return (
      <PageTransition className="mx-auto max-w-3xl px-4 sm:px-6 py-12">
        <div className="rounded-xl border border-[#C6A66D]/50 bg-[var(--surface-elevated)] p-8 space-y-5">
          <div className="flex items-center gap-3 text-[#C6A66D]">
            <Clock className="w-6 h-6 shrink-0" />
            <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.checkout.pendingTitle}</h1>
          </div>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{t.checkout.pendingDesc}</p>
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-4 text-xs font-tabular space-y-1.5">
            <p>
              Order: {order.order_code} · Status: {t.orderStates.PAYMENT_REVIEW}
            </p>
            <p>
              Reference: {submittedRecord.reference_normalized} · Amount:{' '}
              {formatBDTMinor(submittedRecord.submitted_amount_minor, locale)}
            </p>
            {submittedRecord.duplicate_warning && (
              <p className="text-amber-400">Notice: Duplicate reference flagged for founder review.</p>
            )}
            {submittedRecord.amount_mismatch_warning && (
              <p className="text-amber-400">
                Notice: Amount mismatch ({submittedRecord.mismatch_type}) flagged for founder review.
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-3">
            <AppLink
              to={`/app/orders/${order.id}`}
              className="rounded-lg bg-[#2459E0] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1D49BD]"
            >
              {t.checkout.goToWorkspaceOrder}
            </AppLink>
            <AppLink
              to="/admin/payments"
              className="rounded-lg border border-[var(--border-hairline)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:border-[#C6A66D]"
            >
              {locale === 'bn' ? 'ফাউন্ডার অ্যাডমিন কিউ দেখুন' : 'Open Founder Verification Queue'}
            </AppLink>
          </div>
        </div>
      </PageTransition>
    );
  }

  const activeMethodObj = methods.find((m) => m.id === selectedMethod);

  return (
    <PageTransition className="mx-auto max-w-4xl px-4 sm:px-6 py-10 space-y-6">
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-semibold text-[var(--text-primary)]">{t.checkout.paymentTitle}</h1>
        <p className="text-sm text-[#C6A66D]">{t.checkout.paymentSubtitle}</p>
      </div>

      {!isOnline && <ErrorView code="OFFLINE" message={t.checkout.offlineBlocked} />}
      {errorMsg && <ErrorView message={errorMsg} />}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <form
          onSubmit={handleSubmitPayment}
          className="lg:col-span-7 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-5"
        >
          <div>
            <p className="text-sm font-medium text-[var(--text-primary)] mb-2">{t.checkout.methodLabel}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {methods.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedMethod(m.id)}
                  className={`text-left rounded-lg border p-3 text-xs transition-colors ${
                    selectedMethod === m.id
                      ? 'border-[#2459E0] bg-[#2459E0]/10 text-[var(--text-primary)]'
                      : 'border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-[var(--text-secondary)]'
                  }`}
                >
                  <p className="font-semibold">{locale === 'bn' ? m.label_bn : m.label_en}</p>
                </button>
              ))}
            </div>
          </div>

          {activeMethodObj && (
            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3.5 text-xs text-[var(--text-secondary)] flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-[#C6A66D] shrink-0 mt-0.5" />
              <span>{locale === 'bn' ? activeMethodObj.account_hint_bn : activeMethodObj.account_hint_en}</span>
            </div>
          )}

          {/* Non-scannable Demo QR Placeholder for Bangla QR / Demo visual */}
          {selectedMethod === 'pathao_pay_qr' && (
            <div className="rounded-xl border border-dashed border-[#C6A66D]/50 bg-[var(--surface-canvas)] p-5 text-center space-y-2">
              <div className="mx-auto w-28 h-28 rounded-lg border border-[var(--border-hairline)] bg-[#101114] flex flex-col items-center justify-center text-[#C6A66D]">
                <QrCode className="w-12 h-12 opacity-60" />
                <span className="text-[10px] font-tabular mt-1">DEMO PLACEHOLDER</span>
              </div>
              <p className="text-xs text-[var(--text-muted)]">{t.checkout.nonScannableQrLabel}</p>
            </div>
          )}

          <div>
            <label htmlFor="pay-ref" className="block text-sm font-medium text-[var(--text-primary)] mb-1">
              {t.checkout.referenceLabel}
            </label>
            <input
              id="pay-ref"
              type="text"
              required
              value={referenceRaw}
              onChange={(e) => setReferenceRaw(e.target.value)}
              placeholder={t.checkout.referencePlaceholder}
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3.5 py-2.5 text-sm font-tabular text-[var(--text-primary)]"
            />
          </div>

          <div>
            <label htmlFor="pay-amount" className="block text-sm font-medium text-[var(--text-primary)] mb-1">
              {t.checkout.amountLabel}
            </label>
            <input
              id="pay-amount"
              type="number"
              min={1}
              required
              value={amountMajor}
              onChange={(e) => setAmountMajor(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3.5 py-2.5 text-sm font-tabular text-[var(--text-primary)]"
            />
          </div>

          <div>
            <label htmlFor="pay-proof" className="block text-sm font-medium text-[var(--text-primary)] mb-1">
              {t.checkout.proofLabel}
            </label>
            <input
              id="pay-proof"
              type="file"
              accept="image/*,.pdf"
              onChange={(e) => setProofFileName(e.target.files?.[0]?.name ?? '')}
              className="w-full text-xs text-[var(--text-secondary)]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || !isOnline}
            className="w-full rounded-lg bg-[#2459E0] px-5 py-3 text-sm font-medium text-white hover:bg-[#1D49BD] disabled:opacity-50"
          >
            {t.checkout.submitPaymentBtn}
          </button>
        </form>

        <aside className="lg:col-span-5 rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-6 space-y-3 text-sm">
          <p className="font-tabular text-xs font-semibold text-[#C6A66D]">{order.order_code}</p>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">{order.business_name}</h2>
          <p className="text-xs text-[var(--text-secondary)]">{order.brief_summary}</p>
          <div className="pt-3 border-t border-[var(--border-hairline)] flex justify-between font-semibold">
            <span>{locale === 'bn' ? 'বকেয়া পরিমাণ' : 'Balance Due'}</span>
            <span className="font-tabular text-[#C6A66D]">{formatBDTMinor(order.balance_due_minor, locale)}</span>
          </div>
        </aside>
      </div>
    </PageTransition>
  );
};
