import React from 'react';
import { AlertTriangle, Minus, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBDTMinor } from '../../domain/pricing';
import { AppLink, useRouter } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { EmptyView } from '../../components/ui/StateViews';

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
      <PageTransition className="mx-auto max-w-4xl px-4 sm:px-6 py-12 space-y-6">
        <h1 className="font-display text-3xl font-semibold text-[var(--text-primary)]">{t.cart.title}</h1>
        <EmptyView
          title={t.cart.emptyTitle}
          description={t.cart.emptyDesc}
          action={
            <div className="flex flex-wrap items-center justify-center gap-3">
              <AppLink
                to="/services"
                className="rounded-lg bg-[#2459E0] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1D49BD]"
              >
                {t.cart.browseServices}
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
                  className="rounded-lg border border-[var(--border-gold)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:border-[#C6A66D]"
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
    <PageTransition className="mx-auto max-w-7xl px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-3xl font-semibold text-[var(--text-primary)]">{t.cart.title}</h1>
        {cartCalc?.has_stale_prices && (
          <button
            type="button"
            onClick={() => {
              refreshCartSnapshots();
              toast.success(
                locale === 'bn' ? 'কার্টের মূল্য হালনাগাদ করা হয়েছে।' : 'Cart pricing snapshots refreshed.',
              );
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#C6A66D] px-3.5 py-2 text-xs font-medium text-[#C6A66D]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t.cart.refreshPrices}</span>
          </button>
        )}
      </div>

      {cartCalc?.has_stale_prices && (
        <div className="rounded-xl border border-[#C6A66D]/50 bg-[#C6A66D]/10 p-4 flex items-center justify-between gap-3 text-sm text-[var(--text-primary)]">
          <span>{t.cart.staleWarning}</span>
          <button
            type="button"
            onClick={() => {
              refreshCartSnapshots();
              toast.success(
                locale === 'bn' ? 'কার্টের মূল্য হালনাগাদ করা হয়েছে।' : 'Cart pricing snapshots refreshed.',
              );
            }}
            className="rounded-lg bg-[#C6A66D] px-3 py-1.5 text-xs font-semibold text-[#101114]"
          >
            {t.cart.refreshPrices}
          </button>
        </div>
      )}

      {!isOnline && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-300">
          {t.checkout.offlineBlocked}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 space-y-4">
          {cart.map((item) => (
            <div
              key={item.item_id}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="font-tabular text-xs font-semibold text-[#C6A66D]">
                    {item.rate_id} · {item.parent_id}
                    {item.is_demo_rate ? ` · ${t.common.demoBadge}` : ''}
                  </p>
                  <p className="text-base font-semibold text-[var(--text-primary)]">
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
                      className="p-2 text-[var(--text-primary)]"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-3 font-tabular text-sm">{item.requested_qty}</span>
                    <button
                      type="button"
                      aria-label="Increase cart quantity"
                      onClick={() => updateCartQty(item.item_id, item.requested_qty + 1)}
                      className="p-2 text-[var(--text-primary)]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      removeFromCart(item.item_id);
                      toast.success(
                        locale === 'bn'
                          ? `${item.rate_id} কার্ট থেকে সরানো হয়েছে।`
                          : `Removed ${item.rate_id} from cart.`,
                      );
                    }}
                    aria-label={t.cart.remove}
                    className="rounded-lg border border-[var(--border-hairline)] p-2 text-rose-400 hover:border-rose-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}

          {cartCalc && cartCalc.errors.length > 0 && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 space-y-2">
              {cartCalc.errors.map((errItem, idx) => (
                <div key={`${errItem.code}-${idx}`} className="flex items-start gap-2 text-xs text-rose-300">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{locale === 'bn' && errItem.messageBn ? errItem.messageBn : errItem.message}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Summary Card */}
        <aside className="lg:col-span-4 rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-6 space-y-4">
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            {locale === 'bn' ? 'অর্ডার হিসাব' : 'Pricing Breakdown'}
          </h2>
          {cartCalc && (
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">{t.cart.oneTimeTotal}</span>
                <span className="font-tabular text-[var(--text-primary)]">
                  {formatBDTMinor(cartCalc.one_time_total_minor, locale)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">{t.cart.monthlyTotal}</span>
                <span className="font-tabular text-[var(--text-primary)]">
                  {formatBDTMinor(cartCalc.recurring_monthly_total_minor, locale)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">{t.cart.externalCosts}</span>
                <span className="font-tabular text-[var(--text-primary)]">
                  {formatBDTMinor(cartCalc.external_costs_total_minor, locale)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">{t.cart.taxLabel}</span>
                <span className="font-tabular text-[var(--text-primary)]">
                  {formatBDTMinor(cartCalc.tax_total_minor, locale)}
                </span>
              </div>
              <div className="pt-3 border-t border-[var(--border-hairline)] flex justify-between font-semibold">
                <span className="text-[var(--text-primary)]">
                  {locale === 'bn' ? 'প্রাথমিক প্রদেয়' : 'Initial Payable'}
                </span>
                <span className="font-tabular text-[#C6A66D]">
                  {formatBDTMinor(cartCalc.grand_initial_payable_minor, locale)}
                </span>
              </div>
            </div>
          )}

          <div className="space-y-2.5 pt-2">
            {cartCalc?.can_instant_checkout && (
              <button
                type="button"
                disabled={!isOnline}
                onClick={() => navigate('/checkout')}
                className="w-full rounded-lg bg-[#2459E0] px-4 py-3 text-sm font-medium text-white hover:bg-[#1D49BD] disabled:opacity-50"
              >
                {t.cart.proceedCheckout}
              </button>
            )}

            <button
              type="button"
              disabled={!isOnline}
              onClick={() => navigate('/quotes/new')}
              className="w-full rounded-lg border border-[var(--border-hairline)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:border-[#C6A66D] disabled:opacity-50"
            >
              {t.cart.submitQuote}
            </button>
          </div>
        </aside>
      </div>
    </PageTransition>
  );
};
