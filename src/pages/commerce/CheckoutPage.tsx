import React, { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBDTMinor } from '../../domain/pricing';
import type { ContentSettingsRecord } from '../../domain/types';
import { AppLink, useRouter } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ErrorView } from '../../components/ui/StateViews';

export const CheckoutPage: React.FC = () => {
  const { cart, cartCalc, session, repo, locale, t, clearCart, isOnline } = useApp();
  const { navigate } = useRouter();
  const [briefSummary, setBriefSummary] = useState('');
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const [content, setContent] = useState<ContentSettingsRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    repo.getContentSettings().then((res) => {
      if (res.data) setContent(res.data);
    });
  }, [repo]);

  if (!session) {
    return (
      <PageTransition className="mx-auto max-w-3xl px-4 sm:px-6 py-12">
        <div className="rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-8 space-y-4">
          <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
            {t.checkout.signInRequiredTitle}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">{t.checkout.signInRequiredDesc}</p>
          <AppLink
            to="/login?redirect=/checkout"
            className="inline-flex rounded-lg bg-[#2459E0] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1D49BD]"
          >
            {t.checkout.goToLogin}
          </AppLink>
        </div>
      </PageTransition>
    );
  }

  if (cart.length === 0) {
    return (
      <PageTransition className="mx-auto max-w-3xl px-4 sm:px-6 py-12 space-y-4">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.cart.emptyTitle}</h1>
        <AppLink to="/cart" className="text-sm text-[#2459E0] hover:underline">
          {t.common.back} → {t.nav.cart}
        </AppLink>
      </PageTransition>
    );
  }

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!policyAccepted) {
      setErrorMsg(
        locale === 'bn'
          ? 'অর্ডার তৈরি করতে অনুগ্রহ করে নীতিমালা সম্মতিতে টিক দিন।'
          : 'Policy acknowledgement is required before creating an order.',
      );
      return;
    }
    setSubmitting(true);
    const res = await repo.createOrder({
      items: cart,
      brief_summary: briefSummary.trim() || 'Demo checkout order snapshot.',
      policy_accepted: policyAccepted,
      policy_version: content?.universal_policy_version ?? 'MSIT-POLICY-DEMO-v1',
    });
    setSubmitting(false);
    if (res.error || !res.data) {
      setErrorMsg(res.error?.message ?? 'Order creation failed.');
      return;
    }
    clearCart();
    navigate(`/checkout/${res.data.id}`);
  };

  return (
    <PageTransition className="mx-auto max-w-4xl px-4 sm:px-6 py-10 space-y-8">
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-semibold text-[var(--text-primary)]">{t.checkout.title}</h1>
        <p className="text-xs font-tabular text-[#C6A66D]">
          {session.display_name} · {content?.universal_policy_version ?? 'MSIT-POLICY-DEMO-v1'}
        </p>
      </div>

      {!isOnline && <ErrorView code="OFFLINE" message={t.checkout.offlineBlocked} />}
      {errorMsg && <ErrorView message={errorMsg} />}

      <form onSubmit={handleCreateOrder} className="space-y-6">
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-3">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            {locale === 'bn' ? 'অর্ডার স্ন্যাপশট' : 'Order Snapshot'}
          </h2>
          {cartCalc?.lines.map((line) => (
            <div key={line.rate_id} className="flex items-center justify-between text-sm">
              <span className="text-[var(--text-secondary)]">
                {line.rate_id} · {line.name_en} (×{line.billable_qty})
              </span>
              <span className="font-tabular text-[var(--text-primary)]">
                {formatBDTMinor(line.line_total_minor, locale)}
              </span>
            </div>
          ))}
          <div className="pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between font-semibold">
            <span>{locale === 'bn' ? 'মোট প্রদেয়' : 'Total Payable'}</span>
            <span className="font-tabular text-[#C6A66D]">
              {formatBDTMinor(cartCalc?.grand_initial_payable_minor ?? 0, locale)}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-4">
          <div>
            <label htmlFor="checkout-brief" className="block text-sm font-medium text-[var(--text-primary)] mb-1.5">
              {t.checkout.briefLabel}
            </label>
            <textarea
              id="checkout-brief"
              rows={3}
              value={briefSummary}
              onChange={(e) => setBriefSummary(e.target.value)}
              placeholder={t.checkout.briefPlaceholder}
              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 text-sm text-[var(--text-primary)]"
            />
          </div>

          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-4 text-xs text-[var(--text-secondary)] space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
              <ShieldCheck className="w-4 h-4 text-[#C6A66D]" />
              <span>{content?.universal_policy_version ?? 'MSIT-POLICY-DEMO-v1'}</span>
            </div>
            <p>{locale === 'bn' ? content?.universal_policy_summary_bn : content?.universal_policy_summary_en}</p>
          </div>

          <label className="flex items-start gap-3 cursor-pointer text-sm text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={policyAccepted}
              onChange={(e) => setPolicyAccepted(e.target.checked)}
              className="mt-1 h-4 w-4 accent-[#2459E0]"
            />
            <span>{t.checkout.policyConsentLabel}</span>
          </label>
        </div>

        <button
          type="submit"
          disabled={submitting || !isOnline || !cartCalc?.can_instant_checkout}
          className="w-full rounded-lg bg-[#2459E0] px-6 py-3.5 text-sm font-medium text-white hover:bg-[#1D49BD] disabled:opacity-50"
        >
          {t.checkout.createOrderBtn}
        </button>
      </form>
    </PageTransition>
  );
};
