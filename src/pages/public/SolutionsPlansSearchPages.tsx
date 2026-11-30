import React, { useEffect, useState } from 'react';
import { Monitor, Plus, RotateCcw, Search, Smartphone, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBDTMinor } from '../../domain/pricing';
import type { SearchResultsDTO } from '../../data/repository';
import { AppLink, useRouter } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { EmptyView, LoadingView, StatusLabel } from '../../components/ui/StateViews';

import { validatePrivateUploadFile } from '../../domain/validation';

export const SolutionsPage: React.FC = () => {
  const { catalog, demoRates, isDemoMode, locale, t, addToCart } = useApp();
  const { navigate } = useRouter();
  const [addedId, setAddedId] = useState<string | null>(null);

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

  return (
    <PageTransition className="mx-auto max-w-7xl px-4 sm:px-6 py-10 space-y-8">
      <div className="space-y-2 max-w-3xl">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[var(--text-primary)]">
          {t.nav.solutions} ({catalog.solutions.length})
        </h1>
        <p className="text-sm sm:text-base text-[var(--text-secondary)]">
          {isDemoMode
            ? locale === 'bn'
              ? 'সকল ১৪টি সমাধান প্যাকেজ বর্তমানে খসড়া অবস্থায় রয়েছে। কোটেশন অনুরোধ করতে বা LaunchSite ডেমো ফিক্সচার পরীক্ষা করতে নিচের কার্ডগুলো দেখুন।'
              : 'All 14 bundled solution packages remain PRE_RELEASE until founder price approval. Request a scoped quote or test LaunchSite checkout using the synthetic fixture.'
            : locale === 'bn'
              ? 'সকল ১৪টি সমাধান প্যাকেজ বর্তমানে অনুমোদনাধীন (PRE_RELEASE) রয়েছে। আপনার প্রজেক্টের পরিধি অনুযায়ী কোটেশন অনুরোধ করুন।'
              : 'All 14 bundled solution packages remain PRE_RELEASE until founder price approval. Request a scoped quote tailored to your business requirements.'}
        </p>
      </div>

      {launchSiteFixture && (
        <div className="rounded-xl border border-[#C6A66D]/50 bg-[var(--surface-elevated)] p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#C6A66D]">
              K01 / W03 · {locale === 'bn' ? 'পরীক্ষামূলক অনুমোদিত ফিক্সচার' : 'Test-Only Approved Checkout Fixture'}
            </p>
            <p className="text-base font-semibold text-[var(--text-primary)]">
              {locale === 'bn' ? launchSiteFixture.name_bn : launchSiteFixture.name_en} —{' '}
              <span className="font-tabular">{formatBDTMinor(launchSiteFixture.price_minor, locale)}</span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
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
              className="rounded-lg bg-[#2459E0] px-4 py-2 text-sm font-medium text-white hover:bg-[#1D49BD]"
            >
              {locale === 'bn' ? 'ডেমো কার্টে যোগ ও চেকআউট' : 'Add Demo Fixture to Cart'}
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {catalog.solutions.map((sol) => (
          <div
            key={sol.id}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 flex flex-col justify-between gap-4"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-tabular font-semibold text-[#C6A66D]">{sol.id}</span>
                <StatusLabel tone="neutral" icon="lock" label={sol.source_release_status} />
              </div>
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                {locale === 'bn' ? sol.name_bn : sol.name_en}
              </h2>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                {locale === 'bn' ? sol.scope_bn : sol.scope_en}
              </p>
              <p className="text-xs font-tabular text-[var(--text-muted)]">
                {locale === 'bn' ? 'উপাদান' : 'Components'}: {sol.source_component_expression}
              </p>
            </div>

            <div className="pt-4 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
              <span className="font-tabular text-sm font-semibold text-[var(--text-primary)]">
                {formatBDTMinor(sol.price_minor, locale)}
              </span>
              <div className="flex items-center gap-3">
                {addedId === sol.id && (
                  <AppLink to="/cart" className="text-xs font-medium text-emerald-400 underline">
                    {t.nav.cart} →
                  </AppLink>
                )}
                <button
                  type="button"
                  onClick={() => addSolutionQuote(sol.id, sol.price_version, sol.price_minor, sol.scope_keys[0])}
                  className="rounded-lg border border-[var(--border-hairline)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[#C6A66D]"
                >
                  {t.serviceDetail.requestQuote}
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </PageTransition>
  );
};

export const PlansPage: React.FC = () => {
  const { catalog, approvedPlans, demoPlans, isDemoMode, locale, t, addToCart } = useApp();
  const { navigate } = useRouter();

  if (!catalog) return <LoadingView />;

  const activePlans = isDemoMode ? demoPlans : approvedPlans;

  return (
    <PageTransition className="mx-auto max-w-7xl px-4 sm:px-6 py-10 space-y-8">
      <div className="space-y-2 max-w-3xl">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[var(--text-primary)]">
          {t.nav.plans} ({catalog.counts.managed_plan_families} / {catalog.counts.managed_plan_tiers})
        </h1>
        <p className="text-sm sm:text-base text-[var(--text-secondary)]">
          {locale === 'bn'
            ? '৯টি ম্যানেজড প্ল্যান পরিবার ও ১০টি স্তর। সকল উৎস দর খসড়া অবস্থায় রয়েছে; কোনো স্বয়ংক্রিয় কার্ড চার্জ বা অটো-বিলিং নেই — মাসিক নবায়ন ম্যানুয়ালি যাচাই করা হয়।'
            : '9 managed plan families across 10 tiers. Source rates remain PRE_RELEASE; renewals are handled manually with zero silent recurring auto-charges.'}
        </p>
      </div>

      {/* Approved or Demo Monthly Hosting Plans */}
      {activePlans.length > 0 && (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {activePlans.map((plan) => (
          <div
            key={plan.id}
            className="rounded-xl border border-[#C6A66D]/50 bg-[var(--surface-elevated)] p-6 space-y-3"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-tabular font-semibold text-[#C6A66D]">{plan.id}</span>
              <span className="text-[var(--text-muted)]">{t.common.demoBadge}</span>
            </div>
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">
              {locale === 'bn' ? plan.name_bn : plan.name_en}
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              {locale === 'bn' ? plan.allowance_summary_bn : plan.allowance_summary_en}
            </p>
            <div className="pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between">
              <span className="font-tabular text-sm font-semibold text-[var(--text-primary)]">
                {formatBDTMinor(plan.price_minor, locale)} / {locale === 'bn' ? plan.unit_bn : plan.unit}
              </span>
              <button
                type="button"
                onClick={() => {
                  addToCart({
                    item_id: `ci-plan-${Date.now().toString(36)}`,
                    rate_id: plan.id,
                    parent_id: plan.parent_id,
                    requested_qty: 1,
                    addons: [],
                    snapshot_price_version: plan.price_version,
                    snapshot_unit_price_minor: plan.price_minor,
                    is_demo_rate: true,
                    demo_label: 'DEMO_APPROVED_FIXTURE',
                  });
                  navigate('/cart');
                }}
                className="rounded-lg bg-[#2459E0] px-4 py-2 text-xs font-medium text-white hover:bg-[#1D49BD]"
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

      {/* Canonical 10 Managed Plan Tiers */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {catalog.managed_plan_tiers.map((tier) => (
          <div
            key={tier.id}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 flex flex-col justify-between gap-4"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-tabular text-[#C6A66D]">{tier.id}</span>
                <StatusLabel tone="neutral" icon="lock" label={tier.source_release_status} />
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
              <button
                type="button"
                onClick={() => {
                  addToCart({
                    item_id: `ci-tier-${Date.now().toString(36)}`,
                    rate_id: tier.id,
                    parent_id: tier.parent_id,
                    requested_qty: 1,
                    addons: [],
                    snapshot_price_version: tier.price_version,
                    snapshot_unit_price_minor: tier.price_minor,
                  });
                  navigate('/cart');
                }}
                className="font-medium text-[#2459E0] dark:text-sky-400 hover:underline"
              >
                {t.serviceDetail.requestQuote} →
              </button>
            </div>
          </div>
        ))}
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
      <div className="space-y-4">
        <h1 className="font-display text-3xl font-semibold text-[var(--text-primary)]">{t.nav.search}</h1>
        <form onSubmit={submitSearch} className="flex flex-wrap gap-3 max-w-2xl">
          <div className="flex-1 min-w-[220px] relative">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              placeholder={t.marketplace.searchPlaceholder}
              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] pl-10 pr-4 py-2.5 text-sm text-[var(--text-primary)]"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-[#2459E0] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1D49BD]"
          >
            {t.marketplace.searchButton}
          </button>
          {(queryParam || deptParam) && (
            <button
              type="button"
              onClick={() => navigate('/search')}
              className="rounded-xl border border-[var(--border-hairline)] px-4 py-2.5 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {t.common.reset}
            </button>
          )}
        </form>
      </div>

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
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 hover:border-[#C6A66D] space-y-1.5"
                  >
                    <p className="font-tabular text-xs text-[#C6A66D]">{svc.id}</p>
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
                    to="/solutions"
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 hover:border-[#C6A66D] space-y-1.5"
                  >
                    <p className="font-tabular text-xs text-[#C6A66D]">{sol.id}</p>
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
                      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-4 hover:border-[#C6A66D] flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-tabular text-xs text-[#C6A66D]">{rate.id}</p>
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

export const LaunchSitePreviewPage: React.FC = () => {
  const { locale, t } = useApp();
  const [businessName, setBusinessName] = useState('Bengal Heritage Store (Preview)');
  const [tagline, setTagline] = useState('Curated local essentials — delivered across Dhaka');
  const [accentHex, setAccentHex] = useState('#2459E0');
  const [logoDataUrl, setLogoDataUrl] = useState<string>('');
  const [viewportMode, setViewportMode] = useState<'desktop' | 'mobile'>('desktop');
  const [skus, setSkus] = useState<PreviewSku[]>(DEFAULT_PREVIEW_SKUS);
  const [newSkuName, setNewSkuName] = useState('');
  const [newSkuPriceMajor, setNewSkuPriceMajor] = useState('500');

  const [logoError, setLogoError] = useState<string>('');

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validatePrivateUploadFile(file, 'ASSET');
    if (check.ok === false || !file.type.startsWith('image/')) {
      setLogoError(check.ok === false ? (locale === 'bn' ? check.errorBn : check.error) : 'Only PNG, JPG, or WEBP images are supported.');
      return;
    }
    setLogoError('');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setLogoDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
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
    setBusinessName('Bengal Heritage Store (Preview)');
    setTagline('Curated local essentials — delivered across Dhaka');
    setAccentHex('#2459E0');
    setLogoDataUrl('');
    setSkus(DEFAULT_PREVIEW_SKUS);
  };

  return (
    <PageTransition className="mx-auto max-w-7xl px-4 sm:px-6 py-10 space-y-6">
      {/* Explicit non-publishing disclosure */}
      <div className="rounded-xl border border-[#C6A66D]/50 bg-[var(--surface-elevated)] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs sm:text-sm">
          <span className="font-semibold text-[#C6A66D]">
            {locale === 'bn' ? 'কেবল প্রিভিউ — কোনো লাইভ ওয়েবসাইট প্রকাশিত হয় না।' : 'Preview Only — Does not publish a live website.'}
          </span>
          <span className="ml-2 text-[var(--text-secondary)]">
            {locale === 'bn'
              ? 'সকল পরিবর্তন শুধুমাত্র আপনার ব্রাউজারে স্থানীয়ভাবে প্রদর্শিত হচ্ছে।'
              : 'All edits remain strictly local template state inside your browser.'}
          </span>
        </div>
        <AppLink
          to="/services/w03-e-commerce-digital-storefront"
          className="rounded-lg bg-[#2459E0] px-4 py-2 text-xs font-medium text-white hover:bg-[#1D49BD]"
        >
          {locale === 'bn' ? 'LaunchSite অর্ডার কনফিগার করুন' : 'Configure LaunchSite Order'}
        </AppLink>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Controls */}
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
                  id="ls-logo-file"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoUpload}
                  className="w-full text-xs text-[var(--text-secondary)]"
                />
                {logoError && <p className="text-[11px] text-rose-400 mt-1">{logoError}</p>}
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
                      className="text-rose-400 hover:text-rose-300"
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
                  className="rounded-lg bg-[var(--surface-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[#C6A66D]/20"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Live Template Frame */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--text-muted)]">
              {locale === 'bn' ? 'রেসপন্সিভ টেমপ্লেট প্রিভিউ' : 'Responsive Template Frame'}
            </span>
            <div className="inline-flex rounded-lg border border-[var(--border-hairline)] p-0.5 bg-[var(--surface-elevated)]">
              <button
                type="button"
                onClick={() => setViewportMode('desktop')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs ${
                  viewportMode === 'desktop' ? 'bg-[#2459E0] text-white' : 'text-[var(--text-secondary)]'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>Desktop</span>
              </button>
              <button
                type="button"
                onClick={() => setViewportMode('mobile')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs ${
                  viewportMode === 'mobile' ? 'bg-[#2459E0] text-white' : 'text-[var(--text-secondary)]'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Mobile</span>
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[#0B0C0E] p-4 flex justify-center">
            <div
              className={`rounded-lg border border-white/10 bg-[#14161B] text-[#F6F2E8] p-6 space-y-6 transition-all ${
                viewportMode === 'mobile' ? 'w-[340px] max-w-full' : 'w-full'
              }`}
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-4 gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {logoDataUrl ? (
                    <img src={logoDataUrl} alt="Local brand preview" className="w-10 h-10 rounded-lg object-contain bg-black" />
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
                  className="rounded-md px-2.5 py-1 text-[11px] font-medium text-white shrink-0"
                  style={{ backgroundColor: accentHex }}
                >
                  LaunchSite Demo
                </span>
              </div>

              <div className={`grid gap-4 ${viewportMode === 'mobile' ? 'grid-cols-1' : 'grid-cols-3'}`}>
                {skus.map((sku) => (
                  <div key={sku.id} className="rounded-lg border border-white/10 bg-[#1B1E25] p-4 space-y-2">
                    <div className="h-20 rounded bg-white/5 flex items-center justify-center text-xs text-white/40">
                      Sample Product Card
                    </div>
                    <p className="text-sm font-medium">{sku.name}</p>
                    <div className="flex items-center justify-between text-xs pt-1">
                      <span className="font-tabular text-[#C6A66D]">{formatBDTMinor(sku.priceMinor, locale)}</span>
                      <span className="underline" style={{ color: accentHex }}>
                        Order Inquiry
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
      <p className="font-tabular text-sm font-semibold text-[#C6A66D]">404</p>
      <h1 className="font-display text-3xl font-semibold text-[var(--text-primary)]">{t.common.notFoundTitle}</h1>
      <p className="text-sm text-[var(--text-secondary)]">{t.common.notFoundDesc}</p>
      <div className="pt-2">
        <AppLink
          to="/"
          className="inline-flex items-center rounded-lg bg-[#2459E0] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1D49BD]"
        >
          {t.common.goHome}
        </AppLink>
      </div>
    </PageTransition>
  );
};
