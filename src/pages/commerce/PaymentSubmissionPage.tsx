import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Clock, Copy, FileText, QrCode, ShieldAlert } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { trackConversionEvent } from '../../domain/analytics';
import { formatBDTMinor } from '../../domain/pricing';
import { formatMinorToDecimalInput, parseDecimalBDTToMinor, validatePrivateUploadFile } from '../../domain/validation';
import type {
  OrderPaymentInstructionDTO,
  OrderRecord,
  PaymentMethodId,
  PaymentSubmissionRecord,
} from '../../domain/types';
import { AppLink } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ErrorView, LoadingView, StatusLabel } from '../../components/ui/StateViews';
import { CommerceStepper } from '../../components/ui/CommerceStepper';

export const PaymentSubmissionPage: React.FC<{ orderId: string }> = ({ orderId }) => {
  const { repo, session, locale, t, isOnline, isDemoMode, toast } = useApp();
  const [loading, setLoading] = useState(true);
  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [existingPayments, setExistingPayments] = useState<PaymentSubmissionRecord[]>([]);
  const [instructions, setInstructions] = useState<OrderPaymentInstructionDTO[]>([]);
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethodId>('bkash');
  const [referenceRaw, setReferenceRaw] = useState('');
  const [amountMajor, setAmountMajor] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofFileName, setProofFileName] = useState('');
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [submittedRecord, setSubmittedRecord] = useState<PaymentSubmissionRecord | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const proofPreviewUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (proofPreviewUrlRef.current) {
        URL.revokeObjectURL(proofPreviewUrlRef.current);
      }
    };
  }, []);

  const paymentFingerprint = useMemo(
    () => `${orderId}::${selectedMethod}::${referenceRaw.trim().toUpperCase()}::${amountMajor.trim()}::${proofFileName}`,
    [orderId, selectedMethod, referenceRaw, amountMajor, proofFileName],
  );
  const idemKeyRef = useRef<{ fp: string; key: string }>({ fp: '', key: '' });
  const getStablePaymentKey = () => {
    if (idemKeyRef.current.fp !== paymentFingerprint || !idemKeyRef.current.key) {
      idemKeyRef.current = {
        fp: paymentFingerprint,
        key: `pay-${orderId.slice(0, 8)}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      };
    }
    return idemKeyRef.current.key;
  };

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      const [ordRes, instRes] = await Promise.all([
        repo.getOrder(orderId),
        repo.getOrderPaymentInstructions(orderId),
      ]);
      if (!active) return;
      if (ordRes.error || !ordRes.data) {
        setErrorMsg(ordRes.error?.message ?? 'Order not found.');
        setLoading(false);
        return;
      }
      setOrder(ordRes.data.order);
      setExistingPayments(ordRes.data.payments);
      setAmountMajor(formatMinorToDecimalInput(ordRes.data.order.balance_due_minor));
      if (instRes.data) {
        setInstructions(instRes.data);
        if (instRes.data.length > 0) setSelectedMethod(instRes.data[0].id);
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
        <CommerceStepper currentStep={3} orderId={orderId} />
        <ErrorView code="UNAUTHENTICATED" message={t.checkout.signInRequiredDesc} />
        <AppLink
          to={`/login?redirect=${encodeURIComponent(`/checkout/${orderId}`)}`}
          className="inline-flex rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-2 text-sm font-medium text-white"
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

  const revokePreview = () => {
    if (proofPreviewUrlRef.current) {
      URL.revokeObjectURL(proofPreviewUrlRef.current);
      proofPreviewUrlRef.current = null;
    }
    setProofPreviewUrl(null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    revokePreview();
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setProofFile(null);
      setProofFileName('');
      return;
    }
    const validation = validatePrivateUploadFile(file, 'PROOF');
    if (!validation.ok) {
      setProofFile(null);
      setProofFileName('');
      const msg = locale === 'bn' ? validation.errorBn : validation.error;
      setErrorMsg(msg);
      toast.error(msg);
      e.target.value = '';
      return;
    }
    setProofFile(file);
    setProofFileName(validation.safeFileName);
    if (file.type.startsWith('image/')) {
      const nextUrl = URL.createObjectURL(file);
      proofPreviewUrlRef.current = nextUrl;
      setProofPreviewUrl(nextUrl);
    }
  };

  const handleCopyDestination = async (accountValue: string) => {
    try {
      await navigator.clipboard.writeText(accountValue);
      setCopiedAccount(true);
      toast.success(
        locale === 'bn'
          ? 'প্রাপক অ্যাকাউন্ট নম্বর কপি করা হয়েছে।'
          : 'Receiver account copied to clipboard.',
      );
      window.setTimeout(() => setCopiedAccount(false), 2000);
    } catch {
      toast.success(accountValue);
    }
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const parsedAmount = parseDecimalBDTToMinor(amountMajor);
    if (!parsedAmount.ok) {
      const msg = locale === 'bn' ? parsedAmount.errorBn : parsedAmount.error;
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    setSubmitting(true);
    let proofObjectKey: string | undefined;
    let finalProofFileName = proofFileName || undefined;

    if (proofFile) {
      const uploadRes = await repo.uploadPaymentProof(order.id, proofFile);
      if (uploadRes.error || !uploadRes.data) {
        setSubmitting(false);
        const msg =
          locale === 'bn' && uploadRes.error?.messageBn
            ? uploadRes.error.messageBn
            : uploadRes.error?.message ?? 'Proof file upload failed.';
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }
      proofObjectKey = uploadRes.data.object_key;
      finalProofFileName = uploadRes.data.file_name;
    }

    const res = await repo.submitPayment({
      order_id: order.id,
      method_id: selectedMethod,
      reference_raw: referenceRaw,
      submitted_amount_minor: parsedAmount.minor,
      proof_file_name: finalProofFileName,
      proof_object_key: proofObjectKey,
      idempotency_key: getStablePaymentKey(),
    });
    setSubmitting(false);
    if (res.error || !res.data) {
      const msg =
        locale === 'bn' && res.error?.messageBn
          ? res.error.messageBn
          : res.error?.message ?? 'Submission failed.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }
    trackConversionEvent('proof_submitted', {
      locale,
      flowKey: res.data.id,
      props: { method_id: selectedMethod, has_proof_file: Boolean(finalProofFileName) },
    });
    setSubmittedRecord(res.data);
    toast.success(
      locale === 'bn'
        ? 'পেমেন্ট তথ্য পর্যালোচনার জন্য জমা দেওয়া হয়েছে।'
        : 'Payment proof submitted for review.',
    );
  };

  if (submittedRecord) {
    return (
      <PageTransition className="mx-auto max-w-3xl px-4 sm:px-6 py-12 space-y-6">
        <CommerceStepper currentStep={3} orderId={order.id} />
        <div className="rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-8 space-y-5">
          <div className="flex items-center gap-3 text-[var(--accent-gold)]">
            <Clock className="w-6 h-6 shrink-0" aria-hidden="true" />
            <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.checkout.pendingTitle}</h1>
          </div>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{t.checkout.pendingDesc}</p>
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-4 text-xs font-tabular space-y-1.5">
            <p className="text-[var(--text-primary)]">
              {locale === 'bn' ? 'অর্ডার:' : 'Order:'} {order.order_code} · {locale === 'bn' ? 'অবস্থা:' : 'Status:'}{' '}
              {t.orderStates.PAYMENT_REVIEW}
            </p>
            <p className="text-[var(--text-secondary)]">
              {locale === 'bn' ? 'রেফারেন্স:' : 'Reference:'} {submittedRecord.reference_normalized} ·{' '}
              {locale === 'bn' ? 'পরিমাণ:' : 'Amount:'}{' '}
              {formatBDTMinor(submittedRecord.submitted_amount_minor, locale)}
            </p>
            {submittedRecord.duplicate_warning && (
              <p className="font-medium" style={{ color: 'var(--semantic-amber)' }}>
                {locale === 'bn'
                  ? 'নোট: সম্ভাব্য ডুপ্লিকেট রেফারেন্স ফাউন্ডার পর্যালোচনার জন্য চিহ্নিত হয়েছে।'
                  : 'Notice: Duplicate reference flagged for founder review.'}
              </p>
            )}
            {submittedRecord.amount_mismatch_warning && (
              <p className="font-medium" style={{ color: 'var(--semantic-amber)' }}>
                {locale === 'bn'
                  ? `নোট: পরিমাণের অসামঞ্জস্য (${submittedRecord.mismatch_type}) ফাউন্ডার পর্যালোচনার জন্য চিহ্নিত হয়েছে।`
                  : `Notice: Amount mismatch (${submittedRecord.mismatch_type}) flagged for founder review.`}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-3">
            <AppLink
              to={`/app/orders/${order.id}`}
              className="rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-5 py-2.5 text-sm font-medium text-white whitespace-nowrap shrink-0"
            >
              {t.checkout.goToWorkspaceOrder}
            </AppLink>
            {(session.role === 'FOUNDER_ADMIN' || isDemoMode) && (
              <AppLink
                to="/admin/payments"
                className="rounded-lg border border-[var(--border-hairline)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-gold)] whitespace-nowrap shrink-0"
              >
                {locale === 'bn' ? 'ফাউন্ডার অ্যাডমিন কিউ দেখুন' : 'Open Founder Verification Queue'}
              </AppLink>
            )}
          </div>
        </div>
      </PageTransition>
    );
  }

  const activeInstruction = instructions.find((m) => m.id === selectedMethod);

  return (
    <PageTransition className="mx-auto max-w-5xl px-4 sm:px-6 py-10 space-y-6">
      <CommerceStepper currentStep={3} orderId={order.id} />

      <div className="space-y-1.5">
        <h1 className="font-display text-3xl font-semibold text-[var(--text-primary)]">{t.checkout.paymentTitle}</h1>
        <p className="text-sm text-[var(--accent-gold)]">
          {isDemoMode
            ? t.checkout.paymentSubtitle
            : locale === 'bn'
              ? 'অনুমোদিত ম্যানুয়াল পেমেন্ট নির্দেশনা অনুসরণ করে রেফারেন্স ও প্রমাণপত্র জমা দিন।'
              : 'Follow the authorized manual payment instructions below and submit your transaction reference for founder verification.'}
        </p>
      </div>

      {!isOnline && <ErrorView code="OFFLINE" message={t.checkout.offlineBlocked} />}
      {errorMsg && <ErrorView message={errorMsg} />}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <form
          onSubmit={handleSubmitPayment}
          data-testid="payment-submission-form"
          className="lg:col-span-7 atelier-card rounded-xl p-6 space-y-5"
        >
          <div>
            <p className="text-sm font-medium text-[var(--text-primary)] mb-2">{t.checkout.methodLabel}</p>
            {instructions.length === 0 ? (
              <p className="text-xs font-medium" style={{ color: 'var(--semantic-amber)' }}>
                {locale === 'bn'
                  ? 'বর্তমানে কোনো কনফিগারকৃত ম্যানুয়াল পেমেন্ট মাধ্যম সক্রিয় নেই। ফাউন্ডার কনসোলে রিসিভার কনফিগারেশন ও অনুমোদন প্রয়োজন।'
                  : 'No configured manual payment methods are currently enabled. Founder receiver setup and approval are required.'}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {instructions.map((m) => {
                  const selected = selectedMethod === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMethod(m.id)}
                      className={`text-left rounded-lg border p-3 text-xs transition-colors ${
                        selected
                          ? 'border-[var(--accent-primary)] bg-[var(--semantic-blue-bg)] text-[var(--text-primary)]'
                          : 'border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-gold)]'
                      }`}
                    >
                      <p className="font-semibold text-[var(--text-primary)]">{locale === 'bn' ? m.label_bn : m.label_en}</p>
                      {m.account_type && (
                        <p className="text-[11px] font-tabular text-[var(--text-muted)] mt-0.5">{m.account_type}</p>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {activeInstruction && (
            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3.5 text-xs text-[var(--text-secondary)] space-y-2.5">
              <div className="flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-[var(--accent-gold)] shrink-0 mt-0.5" aria-hidden="true" />
                <span className="leading-relaxed">
                  {locale === 'bn' ? activeInstruction.instructions_bn : activeInstruction.instructions_en}
                </span>
              </div>
              {activeInstruction.destination_account && (
                <div className="flex flex-wrap items-center justify-between gap-2 pl-6 pt-1.5 border-t border-[var(--border-hairline)]">
                  <p className="font-tabular font-semibold text-[var(--text-primary)]">
                    {locale === 'bn' ? 'অ্যাকাউন্ট / মার্চেন্ট:' : 'Receiver Account:'}{' '}
                    {activeInstruction.destination_account}
                    {activeInstruction.account_type ? ` (${activeInstruction.account_type})` : ''}
                  </p>
                  <button
                    type="button"
                    onClick={() => handleCopyDestination(activeInstruction.destination_account!)}
                    className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--border-gold)] whitespace-nowrap shrink-0"
                  >
                    {copiedAccount ? (
                      <Check className="w-3 h-3" style={{ color: 'var(--semantic-emerald)' }} aria-hidden="true" />
                    ) : (
                      <Copy className="w-3 h-3 text-[var(--accent-gold)]" aria-hidden="true" />
                    )}
                    <span>{copiedAccount ? (locale === 'bn' ? 'কপি সম্পন্ন' : 'Copied') : locale === 'bn' ? 'কপি' : 'Copy'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {selectedMethod === 'pathao_pay_qr' && (
            <div className="rounded-xl border border-dashed border-[var(--border-gold)] bg-[var(--surface-canvas)] p-5 text-center space-y-2">
              <div className="mx-auto w-28 h-28 rounded-lg border border-[var(--border-hairline)] bg-[var(--msit-logo-black)] flex flex-col items-center justify-center text-[var(--msit-gold)]">
                <QrCode className="w-12 h-12 opacity-75" aria-hidden="true" />
                <span className="text-[10px] font-tabular mt-1">
                  {isDemoMode
                    ? 'DEMO PLACEHOLDER'
                    : activeInstruction?.qr_object_key
                      ? 'PRIVATE QR READY'
                      : 'QR PENDING'}
                </span>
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
              type="text"
              inputMode="decimal"
              required
              value={amountMajor}
              onChange={(e) => setAmountMajor(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3.5 py-2.5 text-sm font-tabular text-[var(--text-primary)]"
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="pay-proof" className="block text-sm font-medium text-[var(--text-primary)]">
              {t.checkout.proofLabel}
            </label>
            <input
              id="pay-proof"
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.pdf"
              onChange={handleFileChange}
              className="w-full text-xs text-[var(--text-secondary)] file:mr-3 file:rounded-lg file:border file:border-[var(--border-hairline)] file:bg-[var(--surface-canvas)] file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-[var(--text-primary)]"
            />
            {proofFileName && (
              <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-2.5 flex items-center gap-3">
                {proofPreviewUrl ? (
                  <img
                    src={proofPreviewUrl}
                    alt={proofFileName}
                    className="h-12 w-12 rounded object-cover border border-[var(--border-hairline)] shrink-0"
                  />
                ) : (
                  <FileText className="w-5 h-5 text-[var(--accent-gold)] shrink-0" aria-hidden="true" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-[var(--text-primary)] truncate">{proofFileName}</p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {locale === 'bn' ? 'প্রমাণ ফাইল সংযুক্তির জন্য প্রস্তুত' : 'Validated for private upload'}
                  </p>
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            data-testid="payment-submit"
            disabled={submitting || !isOnline || instructions.length === 0 || order.balance_due_minor <= 0}
            className="w-full rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-5 py-3 text-sm font-medium text-white disabled:opacity-50"
          >
            {t.checkout.submitPaymentBtn}
          </button>
        </form>

        <aside className="lg:col-span-5 rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-6 space-y-4 text-sm lg:sticky lg:top-20">
          <div className="space-y-1.5">
            <p className="font-tabular text-xs font-semibold text-[var(--accent-gold)]">{order.order_code}</p>
            <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">{order.business_name}</h2>
            <p className="text-xs text-[var(--text-secondary)]">{order.brief_summary}</p>
          </div>
          <div className="pt-3 border-t border-[var(--border-hairline)] space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">{locale === 'bn' ? 'মোট প্রদেয়' : 'Total Payable'}</span>
              <span className="font-tabular text-[var(--text-primary)]">{formatBDTMinor(order.total_payable_minor, locale)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">{locale === 'bn' ? 'যাচাইকৃত পরিশোধ' : 'Verified Paid'}</span>
              <span className="font-tabular font-medium" style={{ color: 'var(--semantic-emerald)' }}>
                {formatBDTMinor(order.verified_paid_minor, locale)}
              </span>
            </div>
            <div className="flex justify-between font-semibold text-sm pt-1.5 border-t border-[var(--border-hairline)]">
              <span className="text-[var(--text-primary)]">{locale === 'bn' ? 'বকেয়া পরিমাণ' : 'Balance Due'}</span>
              <span className="font-tabular text-[var(--accent-gold)]">{formatBDTMinor(order.balance_due_minor, locale)}</span>
            </div>
          </div>

          {existingPayments.length > 0 && (
            <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2">
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                {locale === 'bn' ? 'পূর্ববর্তী পেমেন্ট জমা' : 'Previous Submissions'} ({existingPayments.length})
              </p>
              {existingPayments.map((p) => (
                <div
                  key={p.id}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-2.5 text-xs space-y-1"
                >
                  <div className="flex justify-between items-center gap-2 font-tabular">
                    <span className="font-semibold text-[var(--text-primary)]">{p.reference_normalized}</span>
                    <StatusLabel
                      bordered
                      tone={p.status === 'VERIFIED' ? 'emerald' : p.status === 'REJECTED' ? 'rose' : 'gold'}
                      label={t.paymentStates[p.status]}
                    />
                  </div>
                  <p className="font-tabular text-[var(--text-muted)]">
                    {p.method_id.toUpperCase()} · {formatBDTMinor(p.submitted_amount_minor, locale)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
    </PageTransition>
  );
};
