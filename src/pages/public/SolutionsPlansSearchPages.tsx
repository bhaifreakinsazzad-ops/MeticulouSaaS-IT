import { useResultMotion } from '../../components/motion/useResultMotion';
import React, { useEffect, useRef, useState } from 'react';
import { Monitor, Plus, RotateCcw, Search, Smartphone, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { buildQuoteContextUrl } from '../../domain/commercialContext';
import { formatBDTMinor } from '../../domain/pricing';
import { validatePrivateUploadFile } from '../../domain/validation';
import type { SearchResultsDTO } from '../../data/repository';
import { AppLink, useRouter } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { EmptyView, LoadingView, StatusLabel } from '../../components/ui/StateViews';
import { SolutionFinder } from '../../components/discovery/SolutionFinder';

export const SolutionsPage: React.FC = () => {
  const { catalog, demoRates, isDemoMode, locale, t, addToCart } = useApp();
  const { search, navigate } = useRouter();
  const [addedId, setAddedId] = useState<string | null>(null);

  const focusedSolutionId = new URLSearchParams(search).get('solution')?.trim().toUpperCase() ?? '';

  useEffect(() => {
    if (!focusedSolutionId || !catalog) return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(`solution-${focusedSolutionId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 80);
    return () => window.clearTimeout(timer);
  }, [focusedSolutionId, catalog]);

  if (!catalog) return <LoadingView />;

  const addSolutionQuote = (solId: string, priceVersion: string, priceMinor: number | null, scopeKey?: string) => {
    addToCart({
      item_id: `ci-sol-${Date.now().toString(36)}`,
      rate_id: solId,
      parent_id: solId,
      requested_qty: 1,
      addons: [],
      snapshot_price_version: priceVersion,
      snapshot_unit_price_minor: priceMinor,
      scope_key: scopeKey,
    });
    setAddedId(solId);
  };

  const launchSiteFixture = isDemoMode ? demoRates.find((r) => r.id === 'DEMO-APPROVED-LAUNCHSITE') : undefined;
  const formatSolutionStatus = (status: string) => {
    if (status === 'APPROVED') return locale === 'bn' ? 'অনুমোদিত' : 'Approved';
    if (status === 'PILOT_GATE') return t.marketplace.pilotNotice;
    return t.marketplace.draftNotice;
  };
  const focusedSolution = focusedSolutionId
    ? catalog.solutions.find((s) => s.id.toUpperCase() === focusedSolutionId) ?? null
    : null;

  return (
    <PageTransition className="mx-auto max-w-7xl px-4 sm:px-6 py-10 space-y-8">
      <div className="space-y-2 max-w-3xl border-b border-[var(--border-hairline)] pb-6">
        <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--accent-gold)]">
          {catalog.solutions.length} {locale === 'bn' ? 'সমন্বিত সমাধান প্যাকেজ' : 'Curated Solution Bundles'}
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[var(--text-primary)]">
          {t.nav.solutions} ({catalog.solutions.length})
        </h1>
        <p className="text-sm sm:text-base text-[var(--text-secondary)]">
          {isDemoMode
            ? locale === 'bn'
              ? 'সকল ১৪টি সমাধান প্যাকেজ ফাউন্ডার অনুমোদন ও কোটেশন প্রক্রিয়ার অধীনে রয়েছে। আপনার প্রয়োজন অনুযায়ী কোটেশন অনুরোধ করুন অথবা LaunchSite ডেমো ফিক্সচার পরীক্ষা করুন।'
              : 'All 14 bundled solution packages operate under scoped founder approval. Request a tailored quote or test LaunchSite checkout using the synthetic fixture.'
            : locale === 'bn'
              ? 'সকল ১৪টি সমাধান প্যাকেজ ফাউন্ডার অনুমোদন সাপেক্ষে কোটেশনযোগ্য। আপনার প্রজেক্টের পরিধি অনুযায়ী কোটেশন অনুরোধ করুন।'
              : 'All 14 bundled solution packages are scoped for founder quote approval. Request a quote tailored to your business requirements.'}
        </p>
      </div>

      {focusedSolution && (
        <div
          style={{
            borderColor: 'var(--border-gold-strong)',
            backgroundColor: 'var(--semantic-amber-bg)',
          }}
          className="rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <span className="text-[var(--text-primary)]">
            <span className="font-tabular font-semibold text-[var(--accent-gold)] mr-1.5">{focusedSolution.id}</span>
            {locale === 'bn'
              ? `নির্বাচিত সমাধান প্যাকেজ প্রদর্শিত হচ্ছে: ${focusedSolution.name_bn}`
              : `Highlighted selection: ${focusedSolution.name_en}`}
          </span>
          <button
            type="button"
            onClick={() => navigate('/solutions')}
            className="font-semibold text-[var(--accent-gold)] hover:underline"
          >
            {locale === 'bn' ? 'হাইলাইট সরান' : 'Clear highlight'}
          </button>
        </div>
      )}

      {launchSiteFixture && (
        <div className="rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[var(--accent-gold)]">
              K01 / W03 · {locale === 'bn' ? 'পরীক্ষামূলক অনুমোদিত ফিক্সচার' : 'Test-Only Approved Checkout Fixture'}
            </p>
            <p className="text-base font-semibold text-[var(--text-primary)]">
              {locale === 'bn' ? launchSiteFixture.name_bn : launchSiteFixture.name_en} —{' '}
              <span className="font-tabular">{formatBDTMinor(launchSiteFixture.price_minor, locale)}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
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
              });
              navigate('/cart');
            }}
            className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--accent-primary-hover)] whitespace-nowrap shrink-0"
          >
            {locale === 'bn' ? 'ডেমো কার্টে যোগ ও চেকআউট' : 'Add Demo Fixture to Cart'}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {catalog.solutions.map((sol) => {
          const isFocused = focusedSolutionId === sol.id.toUpperCase();
          return (
            <div
              key={sol.id}
              id={`solution-${sol.id}`}
              className={`scroll-mt-24 rounded-xl p-6 atelier-card atelier-card-interactive flex flex-col justify-between gap-4 ${
                isFocused ? 'border-[var(--border-gold-strong)] ring-1 ring-[var(--accent-gold)]' : ''
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-tabular font-semibold text-[var(--accent-gold)]">{sol.id}</span>
                  <StatusLabel
                    tone={sol.source_release_status === 'PILOT_GATE' ? 'gold' : 'neutral'}
                    icon="lock"
                    bordered
                    label={formatSolutionStatus(sol.source_release_status)}
                  />
                </div>
                <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                  {locale === 'bn' ? sol.name_bn : sol.name_en}
                </h2>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                  {locale === 'bn' ? sol.scope_bn : sol.scope_en}
                </p>
                {sol.id === 'K02' && (
                  <p className="text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-[var(--text-secondary)]">
                    {locale === 'bn'
                      ? 'পরিধি স্পষ্টীকরণ: K02 হলো ব্র্যান্ড পরিচয়, কোম্পানি প্রোফাইল ও SOP ডকুমেন্টেশন প্যাকেজ — এতে ই-কমার্স স্টোর বা পণ্য SKU সেটআপ অন্তর্ভুক্ত নয়।'
                      : 'Scope clarity: K02 covers visual identity, company profile, and SOP knowledge docs — storefront/SKU onboarding is not required unless K01/W03 is ordered.'}
                  </p>
                )}
                <p className="text-xs font-tabular text-[var(--text-muted)]">
                  {locale === 'bn' ? 'উপাদান' : 'Components'}: {sol.source_component_expression}
                </p>
                <p className="text-[11px] text-[var(--accent-gold)]">
                  {locale === 'bn'
                    ? 'Zero Double-Billing: বান্ডেলের অন্তর্ভুক্ত সেবাগুলো একসাথে হিসাব করা হয় — দ্বিগুণ চার্জ নেই।'
                    : 'Zero Double-Billing: Constituent scopes are consolidated into one bundle without duplicate billing.'}
                </p>
              </div>

              <div className="pt-4 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
                <span className="font-tabular text-sm font-semibold text-[var(--text-primary)]">
                  {formatBDTMinor(sol.price_minor, locale)}
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  {addedId === sol.id && (
                    <AppLink
                      to="/cart"
                      className="text-xs font-semibold underline whitespace-nowrap text-[var(--semantic-emerald)]"
                    >
                      {t.nav.cart} →
                    </AppLink>
                  )}
                  {(() => {
                    const firstRateId = sol.component_rate_ids[0] ?? '';
                    const parentSvcId =
                      catalog.core_rate_options.find((r) => r.id === firstRateId)?.parent_id ??
                      catalog.services.find((s) => firstRateId === s.id || firstRateId.startsWith(`${s.id}-`))?.id ??
                      '';
                    const quoteHref = buildQuoteContextUrl({
                      service: parentSvcId || undefined,
                      solution: sol.id,
                    });
                    return (
                      <AppLink
                        to={quoteHref}
                        className="text-xs font-medium text-[var(--accent-gold)] hover:underline whitespace-nowrap"
                      >
                        {locale === 'bn' ? 'স্কোপড কোট' : 'Scoped Quote'}
                      </AppLink>
                    );
                  })()}
                  <button
                    type="button"
                    onClick={() => addSolutionQuote(sol.id, sol.price_version, sol.price_minor, sol.scope_keys[0])}
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-gold-strong)] whitespace-nowrap shrink-0"
                  >
                    {t.serviceDetail.requestQuote}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </PageTransition>
  );
};

export const PlansPage: React.FC = () => {
  const { catalog, approvedPlans, demoPlans, isDemoMode, locale, t, addToCart } = useApp();
  const { search, navigate } = useRouter();
  const focusedPlanId = new URLSearchParams(search).get('plan')?.trim().toUpperCase() ?? '';

  useEffect(() => {
    if (!focusedPlanId || !catalog) return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(`plan-${focusedPlanId}`) ?? document.getElementById(`plan-row-${focusedPlanId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 80);
    return () => window.clearTimeout(timer);
  }, [focusedPlanId, catalog]);

  if (!catalog) return <LoadingView />;

  const activePlans = isDemoMode ? demoPlans : approvedPlans;
  const formatPlanStatus = (status: string) => {
    if (status === 'APPROVED') return locale === 'bn' ? 'অনুমোদিত' : 'Approved';
    if (status === 'PILOT_GATE') return t.marketplace.pilotNotice;
    return t.marketplace.draftNotice;
  };
  const focusedPlan = focusedPlanId
    ? catalog.managed_plan_tiers.find((p) => p.id.toUpperCase() === focusedPlanId) ?? null
    : null;

  return (
    <PageTransition className="mx-auto max-w-7xl px-4 sm:px-6 py-10 space-y-8">
      <div className="space-y-2 max-w-3xl border-b border-[var(--border-hairline)] pb-6">
        <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--accent-gold)]">
          {catalog.counts.managed_plan_families} {locale === 'bn' ? 'পরিবার' : 'Families'} ·{' '}
          {catalog.counts.managed_plan_tiers} {locale === 'bn' ? 'স্তর' : 'Tiers'}
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[var(--text-primary)]">
          {t.nav.plans} ({catalog.counts.managed_plan_families} / {catalog.counts.managed_plan_tiers})
        </h1>
        <p className="text-sm sm:text-base text-[var(--text-secondary)]">
          {locale === 'bn'
            ? '৯টি ম্যানেজড প্ল্যান পরিবার ও ১০টি স্তর। অনুমোদনের আগে দরগুলো কোটেশনযোগ্য থাকে; কোনো স্বয়ংক্রিয় কার্ড চার্জ বা অটো-বিলিং নেই — প্রতিটি নবায়ন ম্যানুয়ালি যাচাই করা হয়।'
            : '9 managed plan families across 10 tiers. Catalog pricing remains quote-gated until founder approval; renewals are manual with zero silent recurring auto-charges.'}
        </p>
      </div>

      {focusedPlan && (
        <div
          style={{
            borderColor: 'var(--border-gold-strong)',
            backgroundColor: 'var(--semantic-amber-bg)',
          }}
          className="rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <span className="text-[var(--text-primary)]">
            <span className="font-tabular font-semibold text-[var(--accent-gold)] mr-1.5">{focusedPlan.id}</span>
            {locale === 'bn'
              ? `নির্বাচিত ম্যানেজড প্ল্যান প্রদর্শিত হচ্ছে: ${focusedPlan.name_bn}`
              : `Highlighted plan tier: ${focusedPlan.name_en}`}
          </span>
          <button
            type="button"
            onClick={() => navigate('/plans')}
            className="font-semibold text-[var(--accent-gold)] hover:underline"
          >
            {locale === 'bn' ? 'হাইলাইট সরান' : 'Clear highlight'}
          </button>
        </div>
      )}

      {activePlans.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {activePlans.map((plan) => (
            <div
              key={plan.id}
              className="rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-6 space-y-3"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-tabular font-semibold text-[var(--accent-gold)]">{plan.id}</span>
                <StatusLabel tone="gold" bordered label={isDemoMode ? t.common.demoBadge : locale === 'bn' ? 'অনুমোদিত' : 'Approved'} />
              </div>
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                {locale === 'bn' ? plan.name_bn : plan.name_en}
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                {locale === 'bn' ? plan.allowance_summary_bn : plan.allowance_summary_en}
              </p>
              <div className="pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between gap-3">
                <span className="font-tabular text-sm font-semibold text-[var(--text-primary)]">
                  {formatBDTMinor(plan.price_minor, locale)} / {locale === 'bn' ? plan.unit_bn : plan.unit}
                </span>
                <button
                  type="button"
                  data-testid={`add-plan-${plan.id}`}
                  onClick={() => {
                    addToCart({
                      item_id: `ci-plan-${Date.now().toString(36)}`,
                      rate_id: plan.id,
                      parent_id: plan.parent_id,
                      requested_qty: 1,
                      addons: [],
                      snapshot_price_version: plan.price_version,
                      snapshot_unit_price_minor: plan.price_minor,
                      is_demo_rate: Boolean(plan.is_demo_synthetic),
                      demo_label: plan.is_demo_synthetic ? 'DEMO_APPROVED_FIXTURE' : undefined,
                    });
                    navigate('/cart');
                  }}
                  className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-primary-hover)] whitespace-nowrap shrink-0"
                >
                  {isDemoMode
                    ? locale === 'bn'
                      ? 'মাসিক ফিক্সচার কার্টে নিন'
                      : 'Test Monthly Checkout'
                    : locale === 'bn'
                      ? 'মাসিক প্ল্যান কার্টে যোগ করুন'
                      : 'Add Monthly Plan'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Managed Plan Comparison Table across 9 Families / 10 Tiers */}
      <section className="atelier-card rounded-xl p-5 space-y-3" aria-label="Managed Plans Comparison">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
            {locale === 'bn' ? 'ম্যানেজড প্ল্যান তুলনামূলক তালিকা' : 'Managed Care Plan Comparison Matrix'}
          </h2>
          <span className="text-xs font-tabular text-[var(--text-muted)]">
            {locale === 'bn' ? '৩০-দিনের ম্যানুয়াল চক্র · অনুমোদন সাপেক্ষ' : '30-Day Manual Cycle · Approval-Gated'}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] text-[var(--text-muted)]">
                <th className="py-2 pr-3 font-semibold">{locale === 'bn' ? 'কোড' : 'Code'}</th>
                <th className="py-2 px-3 font-semibold">{locale === 'bn' ? 'প্ল্যান স্তর' : 'Plan Tier'}</th>
                <th className="py-2 px-3 font-semibold">{locale === 'bn' ? 'অন্তর্ভুক্ত সীমা ও স্কোপ' : 'Included Allowance & Scope'}</th>
                <th className="py-2 px-3 font-semibold">{locale === 'bn' ? 'মূল্য' : 'Price'}</th>
                <th className="py-2 pl-3 font-semibold text-right">{locale === 'bn' ? 'কোটেশন' : 'Action'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {catalog.managed_plan_tiers.map((tier) => {
                const isRowFocused = focusedPlanId === tier.id.toUpperCase();
                return (
                  <tr
                    key={`row-${tier.id}`}
                    id={`plan-row-${tier.id}`}
                    style={isRowFocused ? { backgroundColor: 'var(--semantic-amber-bg)' } : undefined}
                  >
                    <td className="py-2.5 pr-3 font-tabular font-semibold text-[var(--accent-gold)] whitespace-nowrap">{tier.id}</td>
                    <td className="py-2.5 px-3 font-medium text-[var(--text-primary)]">
                      {locale === 'bn' ? tier.name_bn : tier.name_en}
                    </td>
                    <td className="py-2.5 px-3 text-[var(--text-secondary)]">
                      {locale === 'bn' ? tier.allowance_summary_bn : tier.allowance_summary_en}
                    </td>
                    <td className="py-2.5 px-3 font-tabular text-[var(--text-primary)] whitespace-nowrap">
                      {formatBDTMinor(tier.price_minor, locale)}
                    </td>
                    <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                      <AppLink
                        to={buildQuoteContextUrl({ plan: tier.id })}
                        className="text-[var(--accent-primary)] font-semibold hover:underline"
                      >
                        {t.serviceDetail.requestQuote} →
                      </AppLink>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {catalog.managed_plan_tiers.map((tier) => {
          const isFocused = focusedPlanId === tier.id.toUpperCase();
          return (
            <div
              key={tier.id}
              id={`plan-${tier.id}`}
              className={`scroll-mt-24 rounded-xl p-6 atelier-card atelier-card-interactive flex flex-col justify-between gap-4 ${
                isFocused ? 'border-[var(--border-gold-strong)] ring-1 ring-[var(--accent-gold)]' : ''
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-tabular font-semibold text-[var(--accent-gold)]">{tier.id}</span>
                  <StatusLabel
                    tone={tier.source_release_status === 'PILOT_GATE' ? 'gold' : 'neutral'}
                    icon="lock"
                    bordered
                    label={formatPlanStatus(tier.source_release_status)}
                  />
                </div>
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  {locale === 'bn' ? tier.name_bn : tier.name_en}
                </h3>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {locale === 'bn' ? tier.allowance_summary_bn : tier.allowance_summary_en}
                </p>
              </div>
              <div className="pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between text-xs">
                <span className="font-tabular text-[var(--text-primary)]">{formatBDTMinor(tier.price_minor, locale)}</span>
                <AppLink
                  to={buildQuoteContextUrl({ plan: tier.id })}
                  className="font-semibold text-[var(--accent-primary)] hover:underline whitespace-nowrap shrink-0"
                >
                  {t.serviceDetail.requestQuote} →
                </AppLink>
              </div>
            </div>
          );
        })}
      </div>
    </PageTransition>
  );
};

export const SearchPage: React.FC = () => {
  const { catalog, locale, t, repo } = useApp();
  const { search, navigate } = useRouter();
  const params = new URLSearchParams(search);
  const queryParam = params.get('q') ?? '';
  const deptParam = params.get('dept') ?? '';

  const [inputVal, setInputVal] = useState(queryParam);
  const [results, setResults] = useState<SearchResultsDTO | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setInputVal(queryParam);
    let active = true;
    setLoading(true);
    repo.searchCatalog(queryParam, deptParam || undefined).then((res) => {
      if (!active) return;
      setResults(res.data);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [queryParam, deptParam, repo]);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const next = new URLSearchParams();
    if (inputVal.trim()) next.set('q', inputVal.trim());
    if (deptParam) next.set('dept', deptParam);
    const qs = next.toString();
    navigate(qs ? `/search?${qs}` : '/search');
  };

  const totalCount = results
    ? results.services.length + results.solutions.length + results.plans.length + results.core_rates.length
    : 0;

  return (
    <PageTransition className="mx-auto max-w-7xl px-4 sm:px-6 py-10 space-y-8">
      <div className="space-y-4 border-b border-[var(--border-hairline)] pb-6">
        <h1 className="font-display text-3xl font-semibold text-[var(--text-primary)]">{t.nav.search}</h1>
        <form onSubmit={submitSearch} className="flex flex-wrap gap-3 max-w-2xl">
          <div className="flex-1 min-w-[220px] relative">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label={t.nav.search}
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              placeholder={t.marketplace.searchPlaceholder}
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-elevated)] pl-10 pr-4 py-2.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-[var(--accent-primary)] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[var(--accent-primary-hover)] whitespace-nowrap shrink-0"
          >
            {t.marketplace.searchButton}
          </button>
          {(queryParam || deptParam) && (
            <button
              type="button"
              onClick={() => navigate('/search')}
              className="rounded-lg border border-[var(--border-hairline)] px-4 py-2.5 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
            >
              {t.common.reset}
            </button>
          )}
        </form>
      </div>

      <SolutionFinder />

      {loading ? (
        <LoadingView />
      ) : !results || totalCount === 0 ? (
        <EmptyView title={t.marketplace.emptyResult} />
      ) : (
        <div className="space-y-8">
          {results.services.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                {t.nav.services} ({results.services.length})
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {results.services.map((svc) => (
                  <AppLink
                    key={svc.id}
                    to={`/services/${svc.slug}`}
                    className="rounded-xl p-5 atelier-card atelier-card-interactive space-y-1.5"
                  >
                    <p className="font-tabular text-xs font-semibold text-[var(--accent-gold)]">{svc.id}</p>
                    <p className="font-semibold text-[var(--text-primary)]">
                      {locale === 'bn' ? svc.name_bn : svc.name_en}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {locale === 'bn' ? svc.summary_bn : svc.summary_en}
                    </p>
                  </AppLink>
                ))}
              </div>
            </section>
          )}

          {results.solutions.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                {t.nav.solutions} ({results.solutions.length})
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {results.solutions.map((sol) => (
                  <AppLink
                    key={sol.id}
                    to={`/solutions?solution=${encodeURIComponent(sol.id)}`}
                    className="rounded-xl p-5 atelier-card atelier-card-interactive space-y-1.5"
                  >
                    <p className="font-tabular text-xs font-semibold text-[var(--accent-gold)]">{sol.id}</p>
                    <p className="font-semibold text-[var(--text-primary)]">
                      {locale === 'bn' ? sol.name_bn : sol.name_en}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {locale === 'bn' ? sol.scope_bn : sol.scope_en}
                    </p>
                  </AppLink>
                ))}
              </div>
            </section>
          )}

          {results.plans.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                {t.nav.plans} ({results.plans.length})
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {results.plans.map((plan) => (
                  <AppLink
                    key={plan.id}
                    to={`/plans?plan=${encodeURIComponent(plan.id)}`}
                    className="rounded-xl p-5 atelier-card atelier-card-interactive space-y-1.5"
                  >
                    <p className="font-tabular text-xs font-semibold text-[var(--accent-gold)]">{plan.id}</p>
                    <p className="font-semibold text-[var(--text-primary)]">
                      {locale === 'bn' ? plan.name_bn : plan.name_en}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {locale === 'bn' ? plan.allowance_summary_bn : plan.allowance_summary_en}
                    </p>
                  </AppLink>
                ))}
              </div>
            </section>
          )}

          {results.core_rates.length > 0 && catalog && (
            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                {t.serviceDetail.ratesTitle} ({results.core_rates.length})
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {results.core_rates.slice(0, 12).map((rate) => {
                  const parentSvc = catalog.services.find((s) => s.id === rate.parent_id);
                  return (
                    <AppLink
                      key={rate.id}
                      to={parentSvc ? `/services/${parentSvc.slug}` : '/services'}
                      className="rounded-xl p-4 atelier-card atelier-card-interactive flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-tabular text-xs font-semibold text-[var(--accent-gold)]">{rate.id}</p>
                        <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                          {locale === 'bn' ? rate.name_bn : rate.name_en}
                        </p>
                      </div>
                      <span className="font-tabular text-xs text-[var(--text-muted)] shrink-0">
                        {formatBDTMinor(rate.price_minor, locale)}
                      </span>
                    </AppLink>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </PageTransition>
  );
};

interface PreviewSku {
  id: string;
  name: string;
  priceMinor: number;
}

const DEFAULT_PREVIEW_SKUS: PreviewSku[] = [
  { id: 'sku-1', name: 'Organic Mustard Oil 1L (Sample)', priceMinor: 42000 },
  { id: 'sku-2', name: 'Sundarban Honey 500g (Sample)', priceMinor: 65000 },
  { id: 'sku-3', name: 'Handloom Jamdani Scarf (Sample)', priceMinor: 185000 },
];

const BRAND_PRESETS = [
  {
    name: 'Bengal Heritage Store (Preview)',
    tagline: 'Curated local essentials — delivered across Dhaka',
    accent: '#2459E0',
  },
  {
    name: 'Dhaka Atelier Crafts',
    tagline: 'Handwoven textiles & artisanal ceramics',
    accent: '#B45309',
  },
  {
    name: 'Emerald Studio Mart',
    tagline: 'Organic pantry & farm-to-door produce',
    accent: '#15803D',
  },
];

export const LaunchSitePreviewPage: React.FC = () => {
  const { locale, t } = useApp();
  const [businessName, setBusinessName] = useState(BRAND_PRESETS[0].name);
  const [tagline, setTagline] = useState(BRAND_PRESETS[0].tagline);
  const [accentHex, setAccentHex] = useState(BRAND_PRESETS[0].accent);
  const [logoObjectUrl, setLogoObjectUrl] = useState<string>('');
  const [viewportMode, setViewportMode] = useState<'desktop' | 'mobile'>('desktop');
  const previewRef = useResultMotion<HTMLDivElement>(viewportMode);
  const [skus, setSkus] = useState<PreviewSku[]>(DEFAULT_PREVIEW_SKUS);
  const [newSkuName, setNewSkuName] = useState('');
  const [newSkuPriceMajor, setNewSkuPriceMajor] = useState('500');
  const [logoError, setLogoError] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeUrlRef = useRef<string>('');

  // Revoke previous object URL cleanly to prevent browser memory leaks
  useEffect(() => {
    return () => {
      if (activeUrlRef.current) {
        URL.revokeObjectURL(activeUrlRef.current);
      }
    };
  }, []);

  const replaceLogoUrl = (nextUrl: string) => {
    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current);
    }
    activeUrlRef.current = nextUrl;
    setLogoObjectUrl(nextUrl);
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validatePrivateUploadFile(file, 'ASSET');
    if (check.ok === false || !file.type.startsWith('image/')) {
      setLogoError(
        check.ok === false
          ? locale === 'bn'
            ? check.errorBn
            : check.error
          : 'Only PNG, JPG, or WEBP images are supported.',
      );
      return;
    }
    setLogoError('');
    replaceLogoUrl(URL.createObjectURL(file));
  };

  const addSku = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSkuName.trim() || skus.length >= 6) return;
    const major = Math.max(1, Number(newSkuPriceMajor) || 500);
    setSkus((prev) => [
      ...prev,
      { id: `sku-${Date.now()}`, name: newSkuName.trim(), priceMinor: Math.round(major * 100) },
    ]);
    setNewSkuName('');
  };

  const resetAll = () => {
    setBusinessName(BRAND_PRESETS[0].name);
    setTagline(BRAND_PRESETS[0].tagline);
    setAccentHex(BRAND_PRESETS[0].accent);
    replaceLogoUrl('');
    setSkus(DEFAULT_PREVIEW_SKUS);
    setLogoError('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <PageTransition className="mx-auto max-w-7xl px-4 sm:px-6 py-10 space-y-6">
      <div className="rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs sm:text-sm">
          <span className="font-semibold text-[var(--accent-gold)]">
            {locale === 'bn'
              ? 'কেবল প্রিভিউ — কোনো লাইভ ওয়েবসাইট প্রকাশিত হয় না।'
              : 'Preview Only — Does not publish a live website.'}
          </span>
          <span className="ml-2 text-[var(--text-secondary)]">
            {locale === 'bn'
              ? 'সকল পরিবর্তন শুধুমাত্র আপনার ব্রাউজারে স্থানীয়ভাবে প্রদর্শিত হচ্ছে।'
              : 'All edits remain strictly local template state inside your browser.'}
          </span>
        </div>
        <AppLink
          to="/services/w03-e-commerce-digital-storefront"
          className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-primary-hover)] whitespace-nowrap shrink-0"
        >
          {locale === 'bn' ? 'LaunchSite অর্ডার কনফিগার করুন' : 'Configure LaunchSite Order'}
        </AppLink>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h1 className="font-display text-xl font-semibold text-[var(--text-primary)]">
              {locale === 'bn' ? 'LaunchSite কাস্টমাইজার' : 'LaunchSite Brand Customizer'}
            </h1>
            <button
              type="button"
              onClick={resetAll}
              className="inline-flex items-center gap-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t.common.reset}</span>
            </button>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {locale === 'bn' ? 'দ্রুত প্রিসেট' : 'Quick Presets'}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {BRAND_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => {
                    setBusinessName(preset.name);
                    setTagline(preset.tagline);
                    setAccentHex(preset.accent);
                  }}
                  className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)] hover:border-[var(--border-gold)] hover:text-[var(--text-primary)]"
                >
                  {preset.name.replace(' (Preview)', '')}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 text-sm">
            <div>
              <label htmlFor="ls-biz-name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                {locale === 'bn' ? 'ব্যবসার নাম' : 'Business Name'}
              </label>
              <input
                id="ls-biz-name"
                type="text"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label htmlFor="ls-tagline" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                {locale === 'bn' ? 'ট্যাগলাইন' : 'Store Tagline'}
              </label>
              <input
                id="ls-tagline"
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ls-accent" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {locale === 'bn' ? 'অ্যাকসেন্ট রঙ' : 'Accent Color'}
                </label>
                <input
                  id="ls-accent"
                  type="color"
                  value={accentHex}
                  onChange={(e) => setAccentHex(e.target.value)}
                  className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-1 cursor-pointer"
                />
              </div>

              <div>
                <label htmlFor="ls-logo-file" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {locale === 'bn' ? 'লোকাল লোগো ফাইল' : 'Local Logo File'}
                </label>
                <input
                  ref={fileInputRef}
                  id="ls-logo-file"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoUpload}
                  className="w-full text-xs text-[var(--text-secondary)]"
                />
                {logoError && (
                  <p className="text-[11px] mt-1" style={{ color: 'var(--semantic-rose)' }}>
                    {logoError}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-[var(--border-hairline)] space-y-3">
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              {locale === 'bn' ? `নমুনা পণ্য তালিকা (${skus.length}/৬)` : `Starter SKUs (${skus.length}/6 max)`}
            </p>
            <div className="space-y-2">
              {skus.map((sku) => (
                <div
                  key={sku.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-xs"
                >
                  <span className="truncate text-[var(--text-primary)]">{sku.name}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-tabular text-[var(--text-secondary)]">
                      {formatBDTMinor(sku.priceMinor, locale)}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove ${sku.name}`}
                      onClick={() => setSkus((prev) => prev.filter((s) => s.id !== sku.id))}
                      style={{ color: 'var(--semantic-rose)' }}
                      className="hover:opacity-80"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {skus.length < 6 && (
              <form onSubmit={addSku} className="flex gap-2">
                <input
                  type="text"
                  value={newSkuName}
                  onChange={(e) => setNewSkuName(e.target.value)}
                  placeholder={locale === 'bn' ? 'পণ্যের নাম' : 'Sample item name'}
                  className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
                <input
                  type="number"
                  min={1}
                  value={newSkuPriceMajor}
                  onChange={(e) => setNewSkuPriceMajor(e.target.value)}
                  aria-label="BDT price"
                  className="w-20 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-2 py-1.5 text-xs font-tabular text-[var(--text-primary)]"
                />
                <button
                  type="submit"
                  aria-label="Add sample SKU"
                  className="rounded-lg bg-[var(--surface-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-gold)] border border-transparent"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--text-muted)]">
              {locale === 'bn' ? 'রেসপন্সিভ টেমপ্লেট প্রিভিউ' : 'Responsive Template Frame'}
            </span>
            <div className="inline-flex rounded-lg border border-[var(--border-hairline)] p-0.5 bg-[var(--surface-elevated)]">
              <button
                type="button"
                aria-pressed={viewportMode === 'desktop'}
                onClick={() => setViewportMode('desktop')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs ${
                  viewportMode === 'desktop'
                    ? 'bg-[var(--accent-primary)] text-white'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>{locale === 'bn' ? 'ডেস্কটপ' : 'Desktop'}</span>
              </button>
              <button
                type="button"
                aria-pressed={viewportMode === 'mobile'}
                onClick={() => setViewportMode('mobile')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs ${
                  viewportMode === 'mobile'
                    ? 'bg-[var(--accent-primary)] text-white'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>{locale === 'bn' ? 'মোবাইল' : 'Mobile'}</span>
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-4 flex justify-center">
            <div
              ref={previewRef}
              className={`@container min-w-0 rounded-lg border border-white/10 bg-[#14161B] text-[#F6F2E8] p-6 space-y-6 ${
                viewportMode === 'mobile' ? 'w-[340px] max-w-full' : 'w-full'
              }`}
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-4 gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {logoObjectUrl ? (
                    <img
                      src={logoObjectUrl}
                      alt="Local brand preview"
                      className="w-10 h-10 rounded-lg object-contain bg-black"
                    />
                  ) : (
                    <div
                      className="w-10 h-10 rounded-lg flex items-center justify-center font-display font-bold text-white shrink-0"
                      style={{ backgroundColor: accentHex }}
                    >
                      {businessName.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold text-base truncate">{businessName}</p>
                    <p className="text-xs text-[#9FA4B2] truncate">{tagline}</p>
                  </div>
                </div>
                <span
                  className="rounded-[4px] px-2.5 py-1 text-[11px] font-medium text-white shrink-0"
                  style={{ backgroundColor: accentHex }}
                >
                  LaunchSite Demo
                </span>
              </div>

              <div className={`grid gap-4 ${viewportMode === 'mobile' ? 'grid-cols-1' : 'grid-cols-1 @sm:grid-cols-2 @lg:grid-cols-3'}`}>
                {skus.map((sku) => (
                  <div key={sku.id} className="rounded-lg border border-white/10 bg-[#1B1E25] p-4 space-y-2">
                    <div className="h-20 rounded bg-white/5 flex items-center justify-center text-xs text-white/40">
                      {locale === 'bn' ? 'নমুনা পণ্য' : 'Sample product'}
                    </div>
                    <p className="text-sm font-medium">{sku.name}</p>
                    <div className="flex flex-wrap items-center justify-between gap-1 text-xs pt-1">
                      <span className="font-tabular text-[var(--msit-gold)]">{formatBDTMinor(sku.priceMinor, locale)}</span>
                      <span className="underline" style={{ color: accentHex }}>
                        {locale === 'bn' ? 'পণ্যের খোঁজ নিন' : 'Order inquiry'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </PageTransition>
  );
};

export const NotFoundPage: React.FC = () => {
  const { t } = useApp();
  return (
    <PageTransition className="mx-auto max-w-3xl px-4 py-16 text-center space-y-4">
      <p className="font-tabular text-sm font-semibold text-[var(--accent-gold)]">404</p>
      <h1 className="font-display text-3xl font-semibold text-[var(--text-primary)]">{t.common.notFoundTitle}</h1>
      <p className="text-sm text-[var(--text-secondary)]">{t.common.notFoundDesc}</p>
      <div className="pt-2">
        <AppLink
          to="/"
          className="inline-flex items-center rounded-lg bg-[var(--accent-primary)] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[var(--accent-primary-hover)]"
        >
          {t.common.goHome}
        </AppLink>
      </div>
    </PageTransition>
  );
};
