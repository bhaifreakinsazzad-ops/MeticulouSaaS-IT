import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, RefreshCw, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { trackConversionEvent } from '../../domain/analytics';
import { buildOrderCommercialContext } from '../../domain/commercialContext';
import { formatBDTMinor } from '../../domain/pricing';
import type { ContentSettingsRecord, ErrorCode } from '../../domain/types';
import { AppLink, useRouter } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ErrorView, LoadingView } from '../../components/ui/StateViews';
import { CommerceStepper } from '../../components/ui/CommerceStepper';

export const CheckoutPage: React.FC = () => {
  const { cart, cartCalc, catalog, approvedRates, session, repo, locale, t, clearCart, refreshCartSnapshots, isOnline, isDemoMode, toast } = useApp();
  const { navigate } = useRouter();
  const [briefSummary, setBriefSummary] = useState('');
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const [content, setContent] = useState<ContentSettingsRecord | null>(null);
  const [contentLoading, setContentLoading] = useState(true);
  const [contentError, setContentError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<ErrorCode | undefined>(undefined);

  const cartFingerprint = useMemo(
    () =>
      JSON.stringify({
        items: cart.map((i) => ({
          r: i.rate_id,
          q: i.requested_qty,
          v: i.snapshot_price_version,
          a: i.addons.map((ad) => `${ad.addon_id}:${ad.requested_qty}:${ad.snapshot_price_version}`),
        })),
        brief: briefSummary.trim(),
        policy: content?.universal_policy_version ?? '',
      }),
    [cart, briefSummary, content?.universal_policy_version],
  );
  const idemKeyRef = useRef<{ fp: string; key: string }>({ fp: '', key: '' });
  const getStableIdempotencyKey = () => {
    if (idemKeyRef.current.fp !== cartFingerprint || !idemKeyRef.current.key) {
      idemKeyRef.current = {
        fp: cartFingerprint,
        key: `ord-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      };
    }
    return idemKeyRef.current.key;
  };

  useEffect(() => {
    let active = true;
    setContentLoading(true);
    setContentError(null);
    repo.getContentSettings().then((res) => {
      if (!active) return;
      if (res.error || !res.data) {
        setContentError(res.error?.message ?? 'Could not load active policy version.');
      } else {
        setContent(res.data);
      }
      setContentLoading(false);
    });
    return () => {
      active = false;
    };
  }, [repo]);

  if (!session) {
    return (
      <PageTransition className="mx-auto max-w-3xl px-4 sm:px-6 py-12 space-y-6">
        <CommerceStepper currentStep={2} />
        <div className="rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-8 space-y-4">
          <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
            {t.checkout.signInRequiredTitle}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">{t.checkout.signInRequiredDesc}</p>
          <AppLink
            to="/login?redirect=/checkout"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-5 py-2.5 text-sm font-medium text-white"
          >
            <span>{t.checkout.goToLogin}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </AppLink>
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <AppLink to="/register?redirect=%2Fcheckout" className="font-medium text-[var(--semantic-blue)] hover:underline">
              {locale === 'bn' ? 'নতুন অ্যাকাউন্ট তৈরি করুন' : 'Create a customer account'}
            </AppLink>
            <AppLink to="/cart" className="text-[var(--text-secondary)] hover:underline">
              {locale === 'bn' ? 'কার্টে ফিরে যান' : 'Return to cart'}
            </AppLink>
          </div>
        </div>
      </PageTransition>
    );
  }

  if (cart.length === 0) {
    return (
      <PageTransition className="mx-auto max-w-3xl px-4 sm:px-6 py-12 space-y-4">
        <CommerceStepper currentStep={2} />
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.cart.emptyTitle}</h1>
        <AppLink to="/cart" className="text-sm text-[var(--semantic-blue)] hover:underline">
          {t.common.back} → {t.nav.cart}
        </AppLink>
      </PageTransition>
    );
  }

  if (contentLoading) {
    return <LoadingView />;
  }

  if (!content && !isDemoMode) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <ErrorView
          code="NOT_CONFIGURED"
          message={contentError ?? 'Active universal policy version is required before checkout.'}
        />
      </div>
    );
  }

  const activePolicyVersion = content?.universal_policy_version ?? (isDemoMode ? 'MSIT-POLICY-DEMO-v1' : '');

  const handleRefreshPrices = () => {
    refreshCartSnapshots();
    setErrorMsg(null);
    setErrorCode(undefined);
    idemKeyRef.current = { fp: '', key: '' };
    toast.success(
      locale === 'bn'
        ? 'কার্টের মূল্য সংস্করণ হালনাগাদ হয়েছে। পুনরায় যাচাই করে অর্ডার নিশ্চিত করুন।'
        : 'Cart price snapshots refreshed. Review updated totals before confirming.',
    );
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setErrorCode(undefined);
    if (!activePolicyVersion) {
      const msg = 'Active policy version could not be verified.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }
    const cleanBrief = briefSummary.trim() || (isDemoMode ? 'Demo checkout order snapshot.' : '');
    if (cleanBrief.length < 5) {
      const msg =
        locale === 'bn'
          ? 'অনুগ্রহ করে অন্তত ৫ অক্ষরের প্রজেক্ট সংক্ষিপ্ত বিবরণ লিখুন।'
          : 'Please provide a project brief of at least 5 characters.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }
    if (!policyAccepted) {
      const msg =
        locale === 'bn'
          ? 'অর্ডার তৈরি করতে অনুগ্রহ করে নীতিমালা সম্মতিতে টিক দিন।'
          : 'Policy acknowledgement is required before creating an order.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }
    setSubmitting(true);
    const res = await repo.createOrder({
      items: cart,
      brief_summary: cleanBrief,
      policy_accepted: policyAccepted,
      policy_version: activePolicyVersion,
      idempotency_key: getStableIdempotencyKey(),
      commercial_context: buildOrderCommercialContext(cart, catalog, '/checkout'),
    });
    setSubmitting(false);
    if (res.error || !res.data) {
      const msg =
        locale === 'bn' && res.error?.messageBn
          ? res.error.messageBn
          : res.error?.message ?? 'Order creation failed.';
      setErrorMsg(msg);
      setErrorCode(res.error?.code);
      toast.error(msg);
      return;
    }
    trackConversionEvent('order_created', {
      locale,
      flowKey: 'checkout-order',
      props: { item_count: res.data.lines.length },
    });
    toast.success(
      locale === 'bn'
        ? `অর্ডার ${res.data.order_code} তৈরি হয়েছে।`
        : `Order ${res.data.order_code} created.`,
    );
    clearCart();
    navigate(`/checkout/${res.data.id}`);
  };

  const showStaleRecovery = errorCode === 'PRICE_CHANGED' || Boolean(cartCalc?.has_stale_prices);

  return (
    <PageTransition className="mx-auto max-w-4xl px-4 sm:px-6 py-10 space-y-6">
      <CommerceStepper currentStep={2} />

      <div className="space-y-1.5">
        <h1 className="font-display text-3xl font-semibold text-[var(--text-primary)]">{t.checkout.title}</h1>
        <p className="text-xs font-tabular text-[var(--accent-gold)]">
          {session.display_name} · {activePolicyVersion}
        </p>
      </div>

      {!isOnline && <ErrorView code="OFFLINE" message={t.checkout.offlineBlocked} />}
      {errorMsg && <ErrorView code={errorCode} message={errorMsg} />}

      {showStaleRecovery && (
        <div
          style={{
            borderColor: 'var(--semantic-amber-border)',
            backgroundColor: 'var(--semantic-amber-bg)',
          }}
          className="rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3"
        >
          <p className="text-xs font-medium" style={{ color: 'var(--semantic-amber)' }}>
            {t.cart.staleWarning}
          </p>
          <button
            type="button"
            onClick={handleRefreshPrices}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.cart.refreshPrices}</span>
          </button>
        </div>
      )}

      <form onSubmit={handleCreateOrder} data-testid="checkout-form" className="space-y-6">
        <div className="atelier-card rounded-xl p-6 space-y-3">
          <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
            {locale === 'bn' ? 'অর্ডার স্ন্যাপশট' : 'Order Snapshot'}
          </h2>
          {cartCalc?.lines.map((line) => {
            const matchedRate =
              approvedRates.find((r) => r.id === line.rate_id) ??
              catalog?.core_rate_options.find((r) => r.id === line.rate_id) ??
              catalog?.addons.find((a) => a.id === line.rate_id) ??
              catalog?.solutions.find((s) => s.id === line.rate_id) ??
              catalog?.managed_plan_tiers.find((p) => p.id === line.rate_id);
            const lineName =
              locale === 'bn' && matchedRate && 'name_bn' in matchedRate
                ? matchedRate.name_bn
                : line.name_en;
            return (
              <div key={`${line.rate_id}-${line.price_version}`} className="flex items-center justify-between gap-3 text-sm">
                <span className="text-[var(--text-secondary)]">
                  {line.rate_id} · {lineName} (×{line.billable_qty})
                  {line.is_recurring ? (locale === 'bn' ? ' · মাসিক' : ' · Monthly') : ''}
                </span>
                <span className="font-tabular text-[var(--text-primary)] shrink-0">
                  {formatBDTMinor(line.line_total_minor, locale)}
                </span>
              </div>
            );
          })}
          <div className="pt-3 border-t border-[var(--border-hairline)] space-y-1.5 text-xs">
            <div className="flex items-center justify-between text-[var(--text-secondary)]">
              <span>{t.cart.oneTimeTotal}</span>
              <span className="font-tabular">{formatBDTMinor(cartCalc?.one_time_total_minor ?? 0, locale)}</span>
            </div>
            {(cartCalc?.recurring_monthly_total_minor ?? 0) > 0 && (
              <div className="flex items-center justify-between text-[var(--text-secondary)]">
                <span>{t.cart.monthlyTotal}</span>
                <span className="font-tabular">{formatBDTMinor(cartCalc?.recurring_monthly_total_minor ?? 0, locale)}</span>
              </div>
            )}
            <div className="pt-2 border-t border-[var(--border-hairline)] flex items-center justify-between text-sm font-semibold">
              <span className="text-[var(--text-primary)]">{locale === 'bn' ? 'প্রাথমিক মোট প্রদেয়' : 'Initial Total Payable'}</span>
              <span className="font-tabular text-[var(--accent-gold)]">
                {formatBDTMinor(cartCalc?.grand_initial_payable_minor ?? 0, locale)}
              </span>
            </div>
          </div>
        </div>

        <div className="atelier-card rounded-xl p-6 space-y-4">
          <div>
            <label htmlFor="checkout-brief" className="block text-sm font-medium text-[var(--text-primary)] mb-1.5">
              {t.checkout.briefLabel}
            </label>
            <textarea
              id="checkout-brief"
              rows={3}
              required={!isDemoMode}
              value={briefSummary}
              onChange={(e) => setBriefSummary(e.target.value)}
              placeholder={t.checkout.briefPlaceholder}
              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 text-sm text-[var(--text-primary)]"
            />
          </div>

          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-4 text-xs text-[var(--text-secondary)] space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
              <ShieldCheck className="w-4 h-4 text-[var(--accent-gold)]" aria-hidden="true" />
              <span>{activePolicyVersion}</span>
            </div>
            <p className="leading-relaxed">
              {locale === 'bn' ? content?.universal_policy_summary_bn : content?.universal_policy_summary_en}
            </p>
          </div>

          <label className="flex items-start gap-3 cursor-pointer text-sm text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={policyAccepted}
              onChange={(e) => setPolicyAccepted(e.target.checked)}
              className="mt-1 h-4 w-4 accent-[var(--accent-primary)]"
            />
            <span>{t.checkout.policyConsentLabel}</span>
          </label>
        </div>

        <button
          type="submit"
          data-testid="checkout-submit"
          disabled={submitting || !isOnline || !cartCalc?.can_instant_checkout || showStaleRecovery}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-6 py-3.5 text-sm font-medium text-white disabled:opacity-50"
        >
          <span>{t.checkout.createOrderBtn}</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </form>
    </PageTransition>
  );
};
