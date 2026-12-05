import React, { useEffect, useMemo, useState } from 'react';
import { useResultMotion } from '../../components/motion/useResultMotion';
import { ArrowRight, Columns3, Filter, Search, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  parseMarketplaceFilters,
  type MarketplaceModeFilter,
  type MarketplaceSortOrder,
  type MarketplaceStatusFilter,
} from '../../domain/commercialContext';
import { AppLink, useRouter } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { EmptyView, LoadingView, StatusLabel } from '../../components/ui/StateViews';

const BILINGUAL_SEARCH_SYNONYMS: Array<{ tokens: string[]; deptIds?: string[]; extraTerms: string[] }> = [
  { tokens: ['website', 'web', 'landing', 'store', 'shop', 'ecommerce', 'e-commerce', 'ওয়েবসাইট', 'ই-কমার্স', 'স্টোর'], deptIds: ['W'], extraTerms: ['w01', 'w02', 'w03', 'w04', 'storefront', 'launchsite'] },
  { tokens: ['saas', 'app', 'portal', 'software', 'dashboard', 'api', 'সফটওয়্যার', 'অ্যাপ', 'পোর্টাল'], deptIds: ['T'], extraTerms: ['t01', 't02', 't03', 'mvp', 'saas'] },
  { tokens: ['ai', 'chatbot', 'bot', 'automation', 'whatsapp', 'voice', 'এআই', 'চ্যাটবট', 'অটোমেশন'], deptIds: ['A'], extraTerms: ['a01', 'a02', 'a03', 'a04', 'workflow'] },
  { tokens: ['brand', 'logo', 'packaging', 'creative', 'video', 'reel', 'design', 'লোগো', 'ব্র্যান্ড', 'ভিডিও'], deptIds: ['B'], extraTerms: ['b01', 'b02', 'b04', 'b06', 'identity'] },
  { tokens: ['pitch', 'deck', 'slide', 'profile', 'doc', 'sop', 'copy', 'পিচ', 'স্লাইড', 'ডেক'], deptIds: ['D'], extraTerms: ['d01', 'd02', 'd03', 'd04', 'presentation'] },
  { tokens: ['marketing', 'ads', 'meta', 'pixel', 'ga4', 'seo', 'growth', 'cro', 'মার্কেটিং', 'এসইও', 'বিজ্ঞাপন'], deptIds: ['G'], extraTerms: ['g01', 'g02', 'g05', 'g06', 'campaign'] },
  { tokens: ['strategy', 'audit', 'research', 'roadmap', 'consult', 'কৌশল', 'অডিট', 'গবেষণা'], deptIds: ['S'], extraTerms: ['s01', 's02', 's03', 's04', 'audit'] },
];

export const ServicesPage: React.FC = () => {
  const { catalog, locale, t } = useApp();
  const { search, navigate } = useRouter();
  const parsedFilters = useMemo(() => parseMarketplaceFilters(search, catalog), [search, catalog]);
  const activeDept = parsedFilters.dept;
  const availabilityFilter = parsedFilters.status;
  const modeFilter = parsedFilters.mode;
  const sortOrder = parsedFilters.sort;

  const [filterText, setFilterText] = useState(parsedFilters.query);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  useEffect(() => {
    setFilterText(parsedFilters.query);
  }, [parsedFilters.query]);

  const visibleCatalogServices = useMemo(
    () => (catalog ? catalog.services.filter((s) => s.publication !== 'ARCHIVED') : []),
    [catalog],
  );

  const serviceRatesByParent = useMemo(() => {
    const map = new Map<string, typeof catalog extends null ? never : NonNullable<typeof catalog>['core_rate_options']>();
    if (!catalog) return map;
    for (const rate of catalog.core_rate_options) {
      const list = map.get(rate.parent_id) ?? [];
      list.push(rate);
      map.set(rate.parent_id, list);
    }
    return map;
  }, [catalog]);

  const filteredServices = useMemo(() => {
    if (!catalog) return [];
    const q = filterText.trim().toLowerCase();
    const synonymTargets = new Set<string>();
    const synonymDepts = new Set<string>();
    if (q) {
      for (const group of BILINGUAL_SEARCH_SYNONYMS) {
        if (group.tokens.some((tok) => q.includes(tok) || tok.includes(q))) {
          for (const d of group.deptIds ?? []) synonymDepts.add(d);
          for (const ex of group.extraTerms) synonymTargets.add(ex);
        }
      }
    }

    const scored = visibleCatalogServices
      .filter((svc) => {
        if (activeDept !== 'ALL' && svc.department_id !== activeDept) return false;
        if (availabilityFilter !== 'ALL') {
          if (availabilityFilter === 'ACTIVE' && svc.availability !== 'ACTIVE') return false;
          if (availabilityFilter === 'PILOT_GATE' && svc.availability !== 'PILOT_GATE') return false;
          if (availabilityFilter === 'PRE_RELEASE' && svc.availability !== 'UNAPPROVED') return false;
        }
        if (modeFilter !== 'ALL') {
          const rates = serviceRatesByParent.get(svc.id) ?? [];
          const hasMatch =
            modeFilter === 'FIXED_UNIT'
              ? rates.some((r) => r.mode === 'fixed' || r.mode === 'unit' || r.mode === 'hourly')
              : modeFilter === 'QUOTE_FROM'
                ? rates.some((r) => r.mode === 'from' || r.mode === 'quote')
                : rates.some((r) => r.mode === 'linked' || r.mode === 'pass_through');
          if (!hasMatch) return false;
        }
        return true;
      })
      .map((svc) => {
        if (!q) return { svc, score: 1 };
        const idLower = svc.id.toLowerCase();
        const nameEn = svc.name_en.toLowerCase();
        const nameBn = svc.name_bn.toLowerCase();
        const sumEn = svc.summary_en.toLowerCase();
        const sumBn = svc.summary_bn.toLowerCase();
        const childRates = serviceRatesByParent.get(svc.id) ?? [];

        let score = 0;
        if (idLower === q) score += 120;
        else if (idLower.includes(q)) score += 60;
        if (nameEn.includes(q) || nameBn.includes(q)) score += 45;
        if (sumEn.includes(q) || sumBn.includes(q)) score += 20;
        if (
          childRates.some(
            (r) =>
              r.id.toLowerCase().includes(q) ||
              r.name_en.toLowerCase().includes(q) ||
              r.name_bn.toLowerCase().includes(q),
          )
        ) {
          score += 25;
        }
        if (synonymDepts.has(svc.department_id)) score += 12;
        if (Array.from(synonymTargets).some((tId) => idLower === tId || nameEn.includes(tId))) score += 15;
        return { svc, score };
      })
      .filter((entry) => entry.score > 0);

    if (sortOrder === 'NAME') {
      return scored
        .map((e) => e.svc)
        .sort((a, b) =>
          (locale === 'bn' ? a.name_bn : a.name_en).localeCompare(locale === 'bn' ? b.name_bn : b.name_en),
        );
    }
    if (sortOrder === 'RATES_DESC') {
      return scored
        .map((e) => e.svc)
        .sort(
          (a, b) => (serviceRatesByParent.get(b.id)?.length ?? 0) - (serviceRatesByParent.get(a.id)?.length ?? 0),
        );
    }
    if (q) {
      return scored.sort((a, b) => b.score - a.score || a.svc.id.localeCompare(b.svc.id)).map((e) => e.svc);
    }
    return scored.map((e) => e.svc);
  }, [
    catalog,
    visibleCatalogServices,
    activeDept,
    availabilityFilter,
    modeFilter,
    sortOrder,
    filterText,
    locale,
    serviceRatesByParent,
  ]);

  const comparedServices = useMemo(() => {
    if (!catalog) return [];
    return compareIds
      .map((id) => visibleCatalogServices.find((s) => s.id === id))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));
  }, [catalog, visibleCatalogServices, compareIds]);

  const toggleCompare = (serviceId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(serviceId)) {
        const next = prev.filter((id) => id !== serviceId);
        if (next.length < 2) setCompareOpen(false);
        return next;
      }
      if (prev.length >= 3) return prev;
      const next = [...prev, serviceId];
      if (next.length >= 2) setCompareOpen(true);
      return next;
    });
  };

  const gridRef = useResultMotion<HTMLDivElement>(filteredServices.map((service) => service.id).join('/'));

  if (!catalog) return <LoadingView />;

  const updateFilters = (patch: {
    dept?: string;
    status?: MarketplaceStatusFilter;
    mode?: MarketplaceModeFilter;
    sort?: MarketplaceSortOrder;
    q?: string;
  }) => {
    const nextParams = new URLSearchParams();
    const nextDept = patch.dept ?? activeDept;
    const nextStatus = patch.status ?? availabilityFilter;
    const nextMode = patch.mode ?? modeFilter;
    const nextSort = patch.sort ?? sortOrder;
    const nextQ = patch.q !== undefined ? patch.q : filterText;

    if (nextDept !== 'ALL') nextParams.set('dept', nextDept);
    if (nextStatus !== 'ALL') nextParams.set('status', nextStatus);
    if (nextMode !== 'ALL') nextParams.set('mode', nextMode);
    if (nextSort !== 'CANONICAL') nextParams.set('sort', nextSort);
    if (nextQ.trim()) nextParams.set('q', nextQ.trim());
    const qs = nextParams.toString();
    navigate(qs ? `/services?${qs}` : '/services');
  };

  const selectDept = (deptId: string) => {
    updateFilters({ dept: deptId });
  };

  return (
    <PageTransition className="mx-auto max-w-7xl px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-6">
        <div className="space-y-2 max-w-3xl">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--accent-gold)]">
            {catalog.counts.departments} {locale === 'bn' ? 'বিভাগ' : 'Departments'} · {visibleCatalogServices.length}{' '}
            {locale === 'bn' ? 'সেবা পরিবার' : 'Service Families'}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[var(--text-primary)]">
            {t.marketplace.title}
          </h1>
          <p className="text-sm sm:text-base text-[var(--text-secondary)]">{t.marketplace.subtitle}</p>
        </div>

        <div className="flex items-center gap-3">
          {compareIds.length > 0 && (
            <button
              type="button"
              data-testid="toggle-compare-panel"
              onClick={() => setCompareOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-gold-strong)] bg-[var(--surface-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-gold)] whitespace-nowrap shrink-0"
            >
              <Columns3 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {locale === 'bn' ? `তুলনা (${compareIds.length}/৩)` : `Compare (${compareIds.length}/3)`}
              </span>
            </button>
          )}
          <div role="status" className="text-xs font-tabular text-[var(--text-muted)]">
            {filteredServices.length} / {visibleCatalogServices.length} {locale === 'bn' ? 'প্রদর্শিত' : 'shown'}
          </div>
        </div>
      </div>

      {/* Architectural Department Filter Bar + Search + Release Status Filter */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[220px] max-w-md relative">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <label htmlFor="marketplace-filter" className="sr-only">
              {t.marketplace.searchPlaceholder}
            </label>
            <input
              id="marketplace-filter"
              type="search"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder={t.marketplace.searchPlaceholder}
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-elevated)] pl-10 pr-4 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>

          <div className="hidden sm:inline-flex items-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-0.5 text-xs">
            {(['ALL', 'ACTIVE', 'PRE_RELEASE', 'PILOT_GATE'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => updateFilters({ status })}
                className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                  availabilityFilter === status
                    ? 'bg-[var(--surface-subtle)] text-[var(--text-primary)] border border-[var(--border-gold)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {status === 'ALL'
                  ? locale === 'bn'
                    ? 'সব অবস্থা'
                    : 'All Statuses'
                  : status === 'ACTIVE'
                    ? locale === 'bn'
                      ? 'সরাসরি অর্ডারযোগ্য'
                      : 'Ready to Order'
                    : status === 'PILOT_GATE'
                      ? t.marketplace.pilotNotice
                      : t.marketplace.draftNotice}
              </button>
            ))}
          </div>

          <select
            aria-label={locale === 'bn' ? 'মূল্য মডেল ফিল্টার' : 'Pricing model filter'}
            value={modeFilter}
            onChange={(e) => updateFilters({ mode: e.target.value as MarketplaceModeFilter })}
            className="hidden sm:block rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
          >
            <option value="ALL">{locale === 'bn' ? 'সব মূল্য ধরন' : 'All Pricing Models'}</option>
            <option value="FIXED_UNIT">{locale === 'bn' ? 'নির্ধারিত / ইউনিট' : 'Fixed / Per-Unit'}</option>
            <option value="QUOTE_FROM">{locale === 'bn' ? 'কোটেশন / প্রারম্ভিক' : 'Starting-From / Quote'}</option>
            <option value="MANAGED_LINKED">{locale === 'bn' ? 'পাস-থ্রু / লিংকড' : 'Linked / Pass-Through'}</option>
          </select>

          <select
            aria-label={locale === 'bn' ? 'সাজানোর ক্রম' : 'Sort services'}
            value={sortOrder}
            onChange={(e) => updateFilters({ sort: e.target.value as MarketplaceSortOrder })}
            className="hidden sm:block rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
          >
            <option value="CANONICAL">{locale === 'bn' ? 'ক্রম: ক্যানোনিকাল কোড' : 'Sort: Canonical Code'}</option>
            <option value="NAME">{locale === 'bn' ? 'ক্রম: নাম (A–Z)' : 'Sort: Name (A–Z)'}</option>
            <option value="RATES_DESC">{locale === 'bn' ? 'ক্রম: সর্বাধিক রেট' : 'Sort: Most Rate Tiers'}</option>
          </select>

          <button
            type="button"
            onClick={() => setMobileFilterOpen((v) => !v)}
            aria-expanded={mobileFilterOpen}
            className="sm:hidden inline-flex items-center gap-1.5 min-h-[44px] rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] whitespace-nowrap shrink-0"
          >
            {mobileFilterOpen ? <X className="w-4 h-4" /> : <Filter className="w-4 h-4 text-[var(--accent-gold)]" />}
            <span>{locale === 'bn' ? 'ফিল্টার ও বিভাগ' : 'Filters'}</span>
            {(activeDept !== 'ALL' || availabilityFilter !== 'ALL' || modeFilter !== 'ALL' || sortOrder !== 'CANONICAL') && (
              <span className="font-tabular rounded-[4px] bg-[var(--accent-primary)] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                {[activeDept !== 'ALL', availabilityFilter !== 'ALL', modeFilter !== 'ALL', sortOrder !== 'CANONICAL'].filter(Boolean).length}
              </span>
            )}
          </button>
        </div>

        {mobileFilterOpen && (
          <div className="sm:hidden grid grid-cols-1 gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3 text-xs">
            <select
              aria-label={locale === 'bn' ? 'অবস্থা ফিল্টার' : 'Status filter'}
              value={availabilityFilter}
              onChange={(e) => updateFilters({ status: e.target.value as MarketplaceStatusFilter })}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-[var(--text-primary)]"
            >
              <option value="ALL">{locale === 'bn' ? 'সব অবস্থা' : 'All Statuses'}</option>
              <option value="ACTIVE">{locale === 'bn' ? 'সরাসরি অর্ডারযোগ্য' : 'Ready to Order'}</option>
              <option value="PRE_RELEASE">{t.marketplace.draftNotice}</option>
              <option value="PILOT_GATE">{t.marketplace.pilotNotice}</option>
            </select>
            <select
              aria-label={locale === 'bn' ? 'মূল্য মডেল ফিল্টার' : 'Pricing model filter'}
              value={modeFilter}
              onChange={(e) => updateFilters({ mode: e.target.value as MarketplaceModeFilter })}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-[var(--text-primary)]"
            >
              <option value="ALL">{locale === 'bn' ? 'সব মূল্য ধরন' : 'All Pricing Models'}</option>
              <option value="FIXED_UNIT">{locale === 'bn' ? 'নির্ধারিত / ইউনিট' : 'Fixed / Per-Unit'}</option>
              <option value="QUOTE_FROM">{locale === 'bn' ? 'কোটেশন / প্রারম্ভিক' : 'Starting-From / Quote'}</option>
              <option value="MANAGED_LINKED">{locale === 'bn' ? 'পাস-থ্রু / লিংকড' : 'Linked / Pass-Through'}</option>
            </select>
            <select
              aria-label={locale === 'bn' ? 'সাজানোর ক্রম' : 'Sort services'}
              value={sortOrder}
              onChange={(e) => updateFilters({ sort: e.target.value as MarketplaceSortOrder })}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-[var(--text-primary)]"
            >
              <option value="CANONICAL">{locale === 'bn' ? 'ক্রম: ক্যানোনিকাল কোড' : 'Sort: Canonical Code'}</option>
              <option value="NAME">{locale === 'bn' ? 'ক্রম: নাম (A–Z)' : 'Sort: Name (A–Z)'}</option>
              <option value="RATES_DESC">{locale === 'bn' ? 'ক্রম: সর্বাধিক রেট' : 'Sort: Most Rate Tiers'}</option>
            </select>
            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setFilterText('');
                  navigate('/services');
                  setMobileFilterOpen(false);
                }}
                className="rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs text-[var(--text-secondary)]"
              >
                {t.common.reset}
              </button>
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                className="rounded-lg bg-[var(--accent-primary)] px-3.5 py-1.5 text-xs font-semibold text-white"
              >
                {locale === 'bn' ? 'প্রয়োগ করুন' : 'Done'}
              </button>
            </div>
          </div>
        )}

        {/* Desktop clean hairline tabs + Mobile collapsible filter sheet */}
        <div
          role="tablist"
          aria-label="Departments"
          className={`${
            mobileFilterOpen ? 'grid grid-cols-1 gap-1.5' : 'hidden sm:flex sm:flex-wrap sm:gap-1.5'
          } border-b border-[var(--border-hairline)] pb-3`}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeDept === 'ALL'}
            onClick={() => {
              selectDept('ALL');
              setMobileFilterOpen(false);
            }}
            className={`rounded-md px-3 py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 text-left ${
              activeDept === 'ALL'
                ? 'bg-[var(--accent-primary)] text-white'
                : 'border border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-gold)] hover:text-[var(--text-primary)]'
            }`}
          >
            {t.marketplace.allDepartments} ({catalog.services.length})
          </button>
          {catalog.departments.map((dept) => (
            <button
              key={dept.id}
              type="button"
              role="tab"
              aria-selected={activeDept === dept.id}
              onClick={() => {
                selectDept(dept.id);
                setMobileFilterOpen(false);
              }}
              className={`rounded-md px-3 py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 text-left ${
                activeDept === dept.id
                  ? 'bg-[var(--accent-primary)] text-white'
                  : 'border border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-gold)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span className="font-tabular mr-1 opacity-80">{dept.id}</span> ·{' '}
              {locale === 'bn' ? dept.name_bn : dept.name_en} ({dept.service_ids.length})
            </button>
          ))}
        </div>
      </div>

      {/* Side-by-Side Service Comparison Panel */}
      {compareOpen && comparedServices.length > 0 && (
        <section
          aria-label={locale === 'bn' ? 'সেবা তুলনা তালিকা' : 'Service Comparison Matrix'}
          data-testid="service-comparison-matrix"
          className="rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                {locale === 'bn' ? 'পাশাপাশি সেবা তুলনা' : 'Side-by-Side Service Comparison'}
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {locale === 'bn'
                  ? 'সর্বোচ্চ ৩টি সেবার স্কোপ, বিলিং ধরন ও অ্যাড-অন তুলনা করুন।'
                  : 'Compare canonical scope, billing modes, rate tiers, and compatible add-ons (up to 3 services).'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setCompareIds([]);
                  setCompareOpen(false);
                }}
                className="rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {t.common.reset}
              </button>
              <button
                type="button"
                onClick={() => setCompareOpen(false)}
                aria-label="Close comparison"
                className="rounded-lg border border-[var(--border-hairline)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] text-[var(--text-muted)]">
                  <th className="py-2.5 pr-4 font-semibold min-w-[140px]">{locale === 'bn' ? 'বৈশিষ্ট্য' : 'Attribute'}</th>
                  {comparedServices.map((svc) => (
                    <th key={svc.id} className="py-2.5 px-3 font-semibold text-[var(--text-primary)] min-w-[200px]">
                      <span className="font-tabular text-[var(--accent-gold)] mr-1">{svc.id}</span> ·{' '}
                      {locale === 'bn' ? svc.name_bn : svc.name_en}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                <tr>
                  <td className="py-2.5 pr-4 font-medium text-[var(--text-secondary)]">{locale === 'bn' ? 'বিভাগ' : 'Department'}</td>
                  {comparedServices.map((svc) => {
                    const dept = catalog.departments.find((d) => d.id === svc.department_id);
                    return (
                      <td key={svc.id} className="py-2.5 px-3 text-[var(--text-primary)]">
                        {dept ? `${dept.id} · ${locale === 'bn' ? dept.name_bn : dept.name_en}` : svc.department_id}
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-medium text-[var(--text-secondary)]">{locale === 'bn' ? 'বিলিং ও রেট সংখ্যা' : 'Rate Options & Modes'}</td>
                  {comparedServices.map((svc) => {
                    const rates = catalog.core_rate_options.filter((r) => r.parent_id === svc.id);
                    const modes = Array.from(new Set(rates.map((r) => t.modes[r.mode]))).join(', ');
                    return (
                      <td key={svc.id} className="py-2.5 px-3 text-[var(--text-primary)]">
                        <span className="font-tabular font-semibold">{rates.length}</span> ({modes || 'Quote'})
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-medium text-[var(--text-secondary)]">{locale === 'bn' ? 'সামঞ্জস্যপূর্ণ অ্যাড-অন' : 'Compatible Add-ons'}</td>
                  {comparedServices.map((svc) => {
                    const addons = catalog.addons.filter((a) => a.compatible_parent_ids.includes(svc.id));
                    return (
                      <td key={svc.id} className="py-2.5 px-3 font-tabular text-[var(--text-primary)]">
                        {addons.length} {t.marketplace.addonsAvailable}
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-medium text-[var(--text-secondary)]">{locale === 'bn' ? 'বাণিজ্যিক অবস্থা' : 'Commercial Status'}</td>
                  {comparedServices.map((svc) => (
                    <td key={svc.id} className="py-2.5 px-3">
                      <StatusLabel
                        tone={svc.availability === 'PILOT_GATE' ? 'gold' : 'neutral'}
                        icon="lock"
                        bordered
                        label={svc.availability === 'PILOT_GATE' ? t.marketplace.pilotNotice : t.marketplace.draftNotice}
                      />
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-medium text-[var(--text-secondary)]">{locale === 'bn' ? 'পরবর্তী ধাপ' : 'Actions'}</td>
                  {comparedServices.map((svc) => (
                    <td key={svc.id} className="py-2.5 px-3">
                      <div className="flex flex-wrap gap-2">
                        <AppLink
                          to={`/services/${svc.slug}`}
                          className="font-semibold text-[var(--accent-primary)] hover:underline"
                        >
                          {locale === 'bn' ? 'কনফিগার →' : 'Configure →'}
                        </AppLink>
                        <AppLink
                          to={`/quotes/new?service=${svc.id}`}
                          className="font-medium text-[var(--accent-gold)] hover:underline"
                        >
                          {locale === 'bn' ? 'কোট →' : 'Quote →'}
                        </AppLink>
                      </div>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Service Family Cards */}
      {filteredServices.length === 0 ? (
        <EmptyView
          title={t.marketplace.emptyResult}
          action={
            <button
              type="button"
              onClick={() => {
                setFilterText('');
                navigate('/services');
              }}
              className="rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-gold-strong)]"
            >
              {t.common.reset}
            </button>
          }
        />
      ) : (
        <div ref={gridRef} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredServices.map((svc) => {
            const rateCount = catalog.core_rate_options.filter((r) => r.parent_id === svc.id).length;
            const addonCount = catalog.addons.filter((a) => a.compatible_parent_ids.includes(svc.id)).length;
            const dept = catalog.departments.find((d) => d.id === svc.department_id);
            const isCompared = compareIds.includes(svc.id);

            return (
              <div
                key={svc.id}
                className={`rounded-xl p-6 atelier-card atelier-card-interactive flex flex-col justify-between gap-5 ${
                  isCompared ? 'border-[var(--border-gold-strong)]' : ''
                }`}
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-tabular font-semibold text-[var(--accent-gold)]">
                      {svc.id} · {dept ? (locale === 'bn' ? dept.name_bn : dept.name_en) : svc.department_id}
                    </span>
                    <StatusLabel
                      tone={svc.availability === 'PILOT_GATE' ? 'gold' : 'neutral'}
                      icon="lock"
                      bordered
                      label={svc.availability === 'PILOT_GATE' ? t.marketplace.pilotNotice : t.marketplace.draftNotice}
                    />
                  </div>

                  <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                    {locale === 'bn' ? svc.name_bn : svc.name_en}
                  </h2>

                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                    {locale === 'bn' ? svc.summary_bn : svc.summary_en}
                  </p>
                </div>

                <div className="pt-4 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-tabular text-[var(--text-muted)]">
                      {rateCount} {locale === 'bn' ? 'রেট' : 'rates'} · {addonCount} {t.marketplace.addonsAvailable}
                    </span>
                    <button
                      type="button"
                      data-testid={`compare-service-${svc.id}`}
                      aria-pressed={isCompared}
                      onClick={() => {
                        toggleCompare(svc.id);
                        if (!isCompared && compareIds.length >= 1) setCompareOpen(true);
                      }}
                      className={`rounded-[4px] border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                        isCompared
                          ? 'border-[var(--border-gold-strong)] bg-[var(--semantic-amber-bg)] text-[var(--accent-gold)]'
                          : 'border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {isCompared ? (locale === 'bn' ? 'নির্বাচিত' : 'Compared') : locale === 'bn' ? 'তুলনা' : 'Compare'}
                    </button>
                  </div>
                  <AppLink
                    to={`/services/${svc.slug}`}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent-primary)] hover:underline whitespace-nowrap shrink-0"
                  >
                    <span>{t.marketplace.viewService}</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </AppLink>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </PageTransition>
  );
};
