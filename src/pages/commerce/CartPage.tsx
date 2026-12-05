import React from 'react';
import { AlertTriangle, ArrowRight, Minus, Plus, RefreshCw, ShieldCheck, ShoppingBag, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { trackConversionEvent } from '../../domain/analytics';
import { buildQuoteContextUrl } from '../../domain/commercialContext';
import { formatBDTMinor } from '../../domain/pricing';
import { AppLink, useRouter } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { EmptyView, StatusLabel } from '../../components/ui/StateViews';
import { CommerceStepper } from '../../components/ui/CommerceStepper';

export const CartPage: React.FC = () => {
  const {
    cart,
    cartCalc,
    demoRates,
    locale,
    t,
    isOnline,
    addToCart,
    removeFromCart,
    updateCartQty,
    refreshCartSnapshots,
    toast,
  } = useApp();
  const { navigate } = useRouter();

  const launchSiteFixture = demoRates.find((r) => r.id === 'DEMO-APPROVED-LAUNCHSITE');

  if (cart.length === 0) {
    return (
      <PageTransition className="mx-auto max-w-4xl px-4 sm:px-6 py-10 space-y-6">
        <CommerceStepper currentStep={1} />
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-semibold text-[var(--text-primary)]">{t.cart.title}</h1>
        </div>
        <EmptyView
          title={t.cart.emptyTitle}
          description={t.cart.emptyDesc}
          action={
            <div className="flex flex-wrap items-center justify-center gap-3">
              <AppLink
                to="/services"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-2.5 text-sm font-medium text-white whitespace-nowrap shrink-0"
              >
                <ShoppingBag className="w-4 h-4" aria-hidden="true" />
                <span>{t.cart.browseServices}</span>
              </AppLink>
              {launchSiteFixture && (
                <button
                  type="button"
                  onClick={() =>
                    addToCart({
                      item_id: `ci-ls-${Date.now().toString(36)}`,
                      rate_id: launchSiteFixture.id,
                      parent_id: launchSiteFixture.parent_id,
                      requested_qty: 1,
                      addons: [],
                      snapshot_price_version: launchSiteFixture.price_version,
                      snapshot_unit_price_minor: launchSiteFixture.price_minor,
                      is_demo_rate: true,
                      demo_label: 'DEMO_APPROVED_FIXTURE',
                    })
                  }
                  className="rounded-lg border border-[var(--border-gold)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-gold-strong)] whitespace-nowrap shrink-0"
                >
                  {locale === 'bn' ? 'LaunchSite ডেমো ফিক্সচার যোগ করুন' : 'Load Demo LaunchSite Fixture'}
                </button>
              )}
            </div>
          }
        />
      </PageTransition>
    );
  }

  return (
    <PageTransition className="mx-auto max-w-7xl px-4 sm:px-6 py-10 space-y-6">
      <CommerceStepper currentStep={1} />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-semibold text-[var(--text-primary)]">{t.cart.title}</h1>
          <p className="text-xs font-tabular text-[var(--text-muted)]">
            {locale === 'bn' ? `নির্বাচিত আইটেম: ${cart.length}` : `${cart.length} item(s) configured`}
          </p>
        </div>
        {cartCalc?.has_stale_prices && (
          <button
            type="button"
            onClick={() => {
              refreshCartSnapshots();
              toast.success(
                locale === 'bn' ? 'কার্টের মূল্য হালনাগাদ করা হয়েছে।' : 'Cart pricing snapshots refreshed.',
              );
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-gold-strong)] bg-[var(--surface-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--accent-gold)] whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.cart.refreshPrices}</span>
          </button>
        )}
      </div>

      {cartCalc?.has_stale_prices && (
        <div
          style={{
            borderColor: 'var(--semantic-amber-border)',
            backgroundColor: 'var(--semantic-amber-bg)',
          }}
          className="rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 text-sm text-[var(--text-primary)]"
        >
          <span>{t.cart.staleWarning}</span>
          <button
            type="button"
            onClick={() => {
              refreshCartSnapshots();
              toast.success(
                locale === 'bn' ? 'কার্টের মূল্য হালনাগাদ করা হয়েছে।' : 'Cart pricing snapshots refreshed.',
              );
            }}
            className="rounded-lg bg-[var(--accent-gold)] px-3 py-1.5 text-xs font-semibold text-[#101114] whitespace-nowrap shrink-0"
          >
            {t.cart.refreshPrices}
          </button>
        </div>
      )}

      {!isOnline && (
        <div
          role="alert"
          style={{
            borderColor: 'var(--semantic-rose-border)',
            backgroundColor: 'var(--semantic-rose-bg)',
            color: 'var(--semantic-rose)',
          }}
          className="rounded-xl border p-4 text-sm font-medium"
        >
          {t.checkout.offlineBlocked}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 space-y-4">
          {cart.map((item) => (
            <div
              key={item.item_id}
              className="atelier-card rounded-xl p-5 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-tabular text-xs font-semibold text-[var(--accent-gold)]">
                      {item.rate_id} · {item.parent_id}
                    </span>
                    {item.is_demo_rate && (
                      <StatusLabel bordered tone="gold" label={t.common.demoBadge} />
                    )}
                  </div>
                  <p className="text-lg font-semibold font-tabular text-[var(--text-primary)]">
                    {formatBDTMinor(item.snapshot_unit_price_minor, locale)}
                  </p>
                  {item.addons.length > 0 && (
                    <p className="text-xs text-[var(--text-secondary)]">
                      Add-ons: {item.addons.map((a) => `${a.addon_id} ×${a.requested_qty}`).join(', ')}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <div className="inline-flex items-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)]">
                    <button
                      type="button"
                      aria-label="Decrease cart quantity"
                      onClick={() => updateCartQty(item.item_id, Math.max(1, item.requested_qty - 1))}
                      className="p-2 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] rounded-l-lg"
                    >
                      <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <span className="px-3 font-tabular text-sm text-[var(--text-primary)]">{item.requested_qty}</span>
                    <button
                      type="button"
                      aria-label="Increase cart quantity"
                      onClick={() => updateCartQty(item.item_id, item.requested_qty + 1)}
                      className="p-2 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] rounded-r-lg"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      removeFromCart(item.item_id);
                      trackConversionEvent('cart_updated', {
                        locale,
                        props: { action: 'remove', rate_id: item.rate_id },
                      });
                      toast.success(
                        locale === 'bn'
                          ? `${item.rate_id} কার্ট থেকে সরানো হয়েছে।`
                          : `Removed ${item.rate_id} from cart.`,
                      );
                    }}
                    aria-label={t.cart.remove}
                    style={{ color: 'var(--semantic-rose)' }}
                    className="rounded-lg border border-[var(--border-hairline)] p-2 hover:border-[var(--semantic-rose-border)]"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          ))}

          {cartCalc && cartCalc.errors.length > 0 && (
            <div
              style={{
                borderColor: 'var(--semantic-rose-border)',
                backgroundColor: 'var(--semantic-rose-bg)',
              }}
              className="rounded-xl border p-4 space-y-2"
            >
              {cartCalc.errors.map((errItem, idx) => (
                <div
                  key={`${errItem.code}-${idx}`}
                  style={{ color: 'var(--semantic-rose)' }}
                  className="flex items-start gap-2 text-xs font-medium"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{locale === 'bn' && errItem.messageBn ? errItem.messageBn : errItem.message}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Summary Card */}
        <aside className="lg:col-span-4 rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-6 space-y-4 lg:sticky lg:top-20">
          <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
            {locale === 'bn' ? 'অর্ডার হিসাব' : 'Pricing Breakdown'}
          </h2>
          {cartCalc && (
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-secondary)]">{t.cart.oneTimeTotal}</span>
                <span className="font-tabular text-[var(--text-primary)]">
                  {formatBDTMinor(cartCalc.one_time_total_minor, locale)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-secondary)]">{t.cart.monthlyTotal}</span>
                <span className="font-tabular text-[var(--text-primary)]">
                  {formatBDTMinor(cartCalc.recurring_monthly_total_minor, locale)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-secondary)]">{t.cart.externalCosts}</span>
                <span className="font-tabular text-[var(--text-primary)]">
                  {formatBDTMinor(cartCalc.external_costs_total_minor, locale)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-secondary)]">{t.cart.taxLabel}</span>
                <span className="font-tabular text-[var(--text-primary)]">
                  {formatBDTMinor(cartCalc.tax_total_minor, locale)}
                </span>
              </div>
              <div className="pt-3 border-t border-[var(--border-hairline)] flex justify-between gap-2 font-semibold">
                <span className="text-[var(--text-primary)]">
                  {locale === 'bn' ? 'প্রাথমিক প্রদেয়' : 'Initial Payable'}
                </span>
                <span className="font-tabular text-[var(--accent-gold)]">
                  {formatBDTMinor(cartCalc.grand_initial_payable_minor, locale)}
                </span>
              </div>
            </div>
          )}

          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 text-[11px] text-[var(--text-secondary)] flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-[var(--accent-gold)] shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              {locale === 'bn'
                ? 'Zero Double-Billing: বান্ডেল ও অ্যাড-অন সামঞ্জস্যতা সার্ভার প্রাইসিং ইঞ্জিনে যাচাইকৃত। কোনো গোপন বা দ্বিগুণ চার্জ নেই।'
                : 'Zero Double-Billing Guard: Compatible add-ons and bundle exclusions are enforced before order confirmation.'}
            </span>
          </div>

          <div className="space-y-2.5 pt-2">
            {cartCalc?.can_instant_checkout && (
              <button
                type="button"
                disabled={!isOnline}
                onClick={() => {
                  trackConversionEvent('checkout_started', {
                    locale,
                    flowKey: `cart:${cart.length}`,
                    props: { items_count: cart.length },
                  });
                  navigate('/checkout');
                }}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-3 text-sm font-medium text-white disabled:opacity-50"
              >
                <span>{t.cart.proceedCheckout}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              disabled={!isOnline}
              onClick={() => {
                trackConversionEvent('quote_started', {
                  locale,
                  flowKey: `cart-quote:${cart.length}`,
                  props: { items_count: cart.length },
                });
                const firstNonDemo = cart.find((item) => !item.is_demo_rate);
                navigate(
                  firstNonDemo
                    ? buildQuoteContextUrl({
                        service: firstNonDemo.parent_id,
                        rate: firstNonDemo.rate_id,
                        addons: firstNonDemo.addons.map((a) => a.addon_id),
                      })
                    : '/quotes/new',
                );
              }}
              className="w-full rounded-lg border border-[var(--border-hairline)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-gold)] disabled:opacity-50"
            >
              {t.cart.submitQuote}
            </button>
          </div>
        </aside>
      </div>
    </PageTransition>
  );
};
