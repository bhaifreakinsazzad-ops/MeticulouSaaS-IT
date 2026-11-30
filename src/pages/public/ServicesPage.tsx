import React, { useMemo, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AppLink, useRouter } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { EmptyView, LoadingView, StatusLabel } from '../../components/ui/StateViews';

export const ServicesPage: React.FC = () => {
  const { catalog, locale, t } = useApp();
  const { search, navigate } = useRouter();
  const params = new URLSearchParams(search);
  const activeDept = params.get('dept') ?? 'ALL';
  const [filterText, setFilterText] = useState(params.get('q') ?? '');

  const filteredServices = useMemo(() => {
    if (!catalog) return [];
    const q = filterText.trim().toLowerCase();
    return catalog.services.filter((svc) => {
      if (activeDept !== 'ALL' && svc.department_id !== activeDept) return false;
      if (!q) return true;
      return (
        svc.id.toLowerCase().includes(q) ||
        svc.name_en.toLowerCase().includes(q) ||
        svc.name_bn.toLowerCase().includes(q) ||
        svc.summary_en.toLowerCase().includes(q) ||
        svc.summary_bn.toLowerCase().includes(q)
      );
    });
  }, [catalog, activeDept, filterText]);

  if (!catalog) return <LoadingView />;

  const selectDept = (deptId: string) => {
    const nextParams = new URLSearchParams();
    if (deptId !== 'ALL') nextParams.set('dept', deptId);
    if (filterText.trim()) nextParams.set('q', filterText.trim());
    const qs = nextParams.toString();
    navigate(qs ? `/services?${qs}` : '/services');
  };

  return (
    <PageTransition className="mx-auto max-w-7xl px-4 sm:px-6 py-10 space-y-8">
      <div className="space-y-2 max-w-3xl">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[var(--text-primary)]">
          {t.marketplace.title}
        </h1>
        <p className="text-sm sm:text-base text-[var(--text-secondary)]">{t.marketplace.subtitle}</p>
      </div>

      {/* Department Filter Tabs + Local Filter */}
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Departments">
          <button
            type="button"
            role="tab"
            aria-selected={activeDept === 'ALL'}
            onClick={() => selectDept('ALL')}
            className={`rounded-lg px-3.5 py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeDept === 'ALL'
                ? 'bg-[#2459E0] text-white'
                : 'border border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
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
              onClick={() => selectDept(dept.id)}
              className={`rounded-lg px-3.5 py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeDept === dept.id
                  ? 'bg-[#2459E0] text-white'
                  : 'border border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {dept.id} · {locale === 'bn' ? dept.name_bn : dept.name_en} ({dept.service_ids.length})
            </button>
          ))}
        </div>

        <div className="max-w-md relative">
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
            className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] pl-10 pr-4 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
        </div>
      </div>

      {/* 39 Service Cards */}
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
              className="rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:border-[#C6A66D]"
            >
              {t.common.reset}
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredServices.map((svc) => {
            const rateCount = catalog.core_rate_options.filter((r) => r.parent_id === svc.id).length;
            const addonCount = catalog.addons.filter((a) => a.compatible_parent_ids.includes(svc.id)).length;
            const dept = catalog.departments.find((d) => d.id === svc.department_id);

            return (
              <div
                key={svc.id}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 flex flex-col justify-between gap-5 hover:border-[#C6A66D] transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                    <span className="font-tabular font-medium text-[#C6A66D]">
                      {svc.id} · {dept ? (locale === 'bn' ? dept.name_bn : dept.name_en) : svc.department_id}
                    </span>
                    <StatusLabel
                      tone={svc.availability === 'PILOT_GATE' ? 'gold' : 'neutral'}
                      icon="lock"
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

                <div className="pt-4 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2">
                  <span className="text-xs font-tabular text-[var(--text-muted)]">
                    {rateCount} {locale === 'bn' ? 'রেট' : 'rates'} · {addonCount} {t.marketplace.addonsAvailable}
                  </span>
                  <AppLink
                    to={`/services/${svc.slug}`}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-[#2459E0] dark:text-sky-400 hover:underline"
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
