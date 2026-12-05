import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, Check, FlaskConical, Layers, Lock, Minus, Plus, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { trackConversionEvent } from '../../domain/analytics';
import { buildQuoteContextUrl } from '../../domain/commercialContext';
import { calculateCartPricing, formatBDTMinor } from '../../domain/pricing';
import { getServiceGuidance } from '../../domain/serviceGuidance';
import type { AddonDTO, CartItemInput, RateOptionDTO, ServiceFamilyDTO } from '../../domain/types';
import { AppLink, useRouter } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ErrorView, LoadingView, StatusLabel } from '../../components/ui/StateViews';

export const ServiceDetailPage: React.FC<{ slug: string }> = ({ slug }) => {
  const { catalog, demoRates, demoAddons, demoPlans, locale, t, repo, addToCart, isDemoMode, toast } = useApp();
  const { navigate } = useRouter();

  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [service, setService] = useState<ServiceFamilyDTO | null>(null);
  const [sourceRates, setSourceRates] = useState<RateOptionDTO[]>([]);
  const [compatibleSourceAddons, setCompatibleSourceAddons] = useState<AddonDTO[]>([]);

  const [useDemoSynthetic, setUseDemoSynthetic] = useState(true);
  const [selectedRateId, setSelectedRateId] = useState<string>('');
  const [requestedQty, setRequestedQty] = useState<number>(1);
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const [incompatibleTestId, setIncompatibleTestId] = useState<string>('');
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [submittingQuote, setSubmittingQuote] = useState(false);
  const [configTracked, setConfigTracked] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setNotFound(false);
    setConfigTracked(false);
    repo.getServiceBySlug(slug).then((res) => {
      if (!active) return;
      if (res.error || !res.data) {
        setNotFound(true);
        setLoading(false);
        return;
      }
      setService(res.data.service);
      setSourceRates(res.data.rates);
      setCompatibleSourceAddons(res.data.compatibleAddons);

      trackConversionEvent('service_viewed', {
        locale,
        flowKey: res.data.service.id,
        props: {
          service_id: res.data.service.id,
          department_id: res.data.service.department_id,
          availability: res.data.service.availability,
        },
      });

      const serviceDemoRates = demoRates.filter((r) => r.parent_id === res.data!.service.id);
      if (serviceDemoRates.length > 0 && isDemoMode) {
        setSelectedRateId(serviceDemoRates[0].id);
        setRequestedQty(serviceDemoRates[0].quote_basis_qty || 1);
      } else if (res.data.rates.length > 0) {
        setSelectedRateId(res.data.rates[0].id);
        setRequestedQty(res.data.rates[0].quote_basis_qty || 1);
      }
      setSelectedAddonIds([]);
      setActionMessage(null);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [slug, repo, demoRates, isDemoMode, locale]);

  const serviceApprovedRates = useMemo(
    () => (service ? demoRates.filter((r) => r.parent_id === service.id) : []),
    [service, demoRates],
  );

  const serviceApprovedAddons = useMemo(
    () => (service ? demoAddons.filter((a) => a.compatible_parent_ids.includes(service.id)) : []),
    [service, demoAddons],
  );

  const displayedRates = useMemo(() => {
    const useExtra = isDemoMode ? useDemoSynthetic : true;
    if (!useExtra || serviceApprovedRates.length === 0) return sourceRates;
    const byId = new Map<string, RateOptionDTO>();
    for (const r of serviceApprovedRates) byId.set(r.id, r);
    for (const r of sourceRates) {
      if (!byId.has(r.id)) byId.set(r.id, r);
    }
    return Array.from(byId.values());
  }, [isDemoMode, useDemoSynthetic, serviceApprovedRates, sourceRates]);

  const displayedAddons = useMemo(() => {
    const useExtra = isDemoMode ? useDemoSynthetic : true;
    if (!useExtra || serviceApprovedAddons.length === 0) return compatibleSourceAddons;
    const byId = new Map<string, AddonDTO>();
    for (const a of serviceApprovedAddons) byId.set(a.id, a);
    for (const a of compatibleSourceAddons) {
      if (!byId.has(a.id)) byId.set(a.id, a);
    }
    return Array.from(byId.values());
  }, [isDemoMode, useDemoSynthetic, serviceApprovedAddons, compatibleSourceAddons]);

  const selectedRate = useMemo(
    () => displayedRates.find((r) => r.id === selectedRateId) ?? displayedRates[0] ?? null,
    [displayedRates, selectedRateId],
  );

  const containingSolutions = useMemo(() => {
    if (!catalog || !service) return [];
    return catalog.solutions.filter((sol) =>
      sol.component_rate_ids.some((rid) => rid === service.id || rid.startsWith(`${service.id}-`)),
    );
  }, [catalog, service]);

  const relatedServices = useMemo(() => {
    if (!catalog || !service) return [];
    return catalog.services
      .filter((s) => s.department_id === service.department_id && s.id !== service.id && s.publication !== 'ARCHIVED')
      .slice(0, 3);
  }, [catalog, service]);

  const previewCalc = useMemo(() => {
    if (!catalog || !service || !selectedRate) return null;
    const allRates = [
      ...catalog.core_rate_options,
      ...catalog.solutions,
      ...catalog.managed_plan_tiers,
      ...demoRates,
      ...demoPlans,
    ];
    const allAddons = [...catalog.addons, ...demoAddons];
    const lookup = {
      ratesById: new Map(allRates.map((r) => [r.id, r])),
      addonsById: new Map(allAddons.map((a) => [a.id, a])),
    };

    const addonsList = selectedAddonIds.map((id) => ({ addon_id: id, requested_qty: 1 }));
    if (incompatibleTestId) {
      addonsList.push({ addon_id: incompatibleTestId, requested_qty: 1 });
    }

    const item: CartItemInput = {
      item_id: 'preview-item',
      rate_id: selectedRate.id,
      parent_id: service.id,
      requested_qty: requestedQty,
      addons: addonsList,
      snapshot_price_version: selectedRate.price_version,
      snapshot_unit_price_minor: selectedRate.price_minor,
      is_demo_rate: Boolean(selectedRate.is_demo_synthetic),
    };
    return calculateCartPricing([item], lookup);
  }, [catalog, service, selectedRate, requestedQty, selectedAddonIds, incompatibleTestId, demoRates, demoAddons, demoPlans]);

  if (loading) return <LoadingView />;
  if (notFound || !service) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 space-y-4">
        <ErrorView
          code="NOT_FOUND"
          title={t.common.notFoundTitle}
          message={`${t.common.notFoundDesc} (${slug})`}
        />
        <AppLink
          to="/services"
          className="inline-flex items-center gap-2 text-sm font-medium text-[var(--accent-primary)] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t.serviceDetail.backToCatalog}</span>
        </AppLink>
      </div>
    );
  }

  const ensureConfigTracked = (rateId: string) => {
    if (!configTracked) {
      trackConversionEvent('configuration_started', {
        locale,
        flowKey: `${service.id}:${rateId}`,
        props: { service_id: service.id, rate_id: rateId },
      });
      setConfigTracked(true);
    }
  };

  const toggleAddon = (id: string) => {
    ensureConfigTracked(selectedRate?.id ?? service.id);
    const willSelect = !selectedAddonIds.includes(id);
    if (willSelect) {
      trackConversionEvent('addon_selected', {
        locale,
        flowKey: `${service.id}:${id}`,
        props: { service_id: service.id, addon_id: id },
      });
    }
    setSelectedAddonIds((prev) => (prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]));
  };

  const handleAddToCart = () => {
    if (!selectedRate) return;
    trackConversionEvent('configuration_completed', {
      locale,
      flowKey: `${service.id}:${selectedRate.id}:cart`,
      props: { service_id: service.id, rate_id: selectedRate.id, addons_count: selectedAddonIds.length },
    });
    addToCart({
      item_id: `ci-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      rate_id: selectedRate.id,
      parent_id: service.id,
      requested_qty: requestedQty,
      addons: selectedAddonIds.map((id) => ({ addon_id: id, requested_qty: 1 })),
      snapshot_price_version: selectedRate.price_version,
      snapshot_unit_price_minor: selectedRate.price_minor,
      is_demo_rate: Boolean(selectedRate.is_demo_synthetic),
      demo_label: selectedRate.is_demo_synthetic ? 'DEMO_SYNTHETIC' : undefined,
    });
    trackConversionEvent('cart_updated', {
      locale,
      props: { action: 'add', rate_id: selectedRate.id, qty: requestedQty },
    });
    const msg =
      locale === 'bn'
        ? `${selectedRate.id} কার্টে যোগ করা হয়েছে।`
        : `Added ${selectedRate.id} to cart.`;
    setActionMessage(msg);
    toast.success(msg);
  };

  const handleDirectQuoteRequest = async () => {
    if (!selectedRate) return;
    trackConversionEvent('quote_started', {
      locale,
      flowKey: `${service.id}:${selectedRate.id}`,
      props: { service_id: service.id, rate_id: selectedRate.id },
    });
    setSubmittingQuote(true);
    const res = await repo.requestQuote(
      [
        {
          item_id: `qi-${Date.now().toString(36)}`,
          rate_id: selectedRate.id,
          parent_id: service.id,
          requested_qty: requestedQty,
          addons: selectedAddonIds.map((id) => ({ addon_id: id, requested_qty: 1 })),
          snapshot_price_version: selectedRate.price_version,
          snapshot_unit_price_minor: selectedRate.price_minor,
          is_demo_rate: Boolean(selectedRate.is_demo_synthetic),
        },
      ],
      `Quote requested from ${service.id} (${selectedRate.id}) configurator.`,
      {
        dept: service.department_id,
        service_id: service.id,
        rate_id: selectedRate.id,
        ...(selectedAddonIds.length > 0 ? { addon_ids: selectedAddonIds } : {}),
        canonical_scope_focus: service.name_en,
        source_route: `/services/${service.slug}`,
      },
    );
    setSubmittingQuote(false);
    if (res.error) {
      if (res.error.code === 'UNAUTHENTICATED') {
        navigate(
          buildQuoteContextUrl({
            service: service.id,
            rate: selectedRate.id,
            addons: selectedAddonIds,
          }),
        );
      } else {
        setActionMessage(res.error.message);
        toast.error(res.error.message);
      }
      return;
    }
    trackConversionEvent('quote_submitted', {
      locale,
      flowKey: service.id,
      props: { service_id: service.id, department_id: service.department_id },
    });
    const msg =
      locale === 'bn'
        ? `কোটেশন ${res.data?.quote_code} তৈরি হয়েছে।`
        : `Quote request ${res.data?.quote_code} submitted.`;
    setActionMessage(msg);
    toast.success(msg);
  };

  const incompatibleBlocked = Boolean(previewCalc?.errors.some((e) => e.code === 'INCOMPATIBLE_ADDON'));

  return (
    <PageTransition className="mx-auto max-w-7xl px-4 sm:px-6 py-8 pb-24 lg:pb-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <AppLink
          to="/services"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t.serviceDetail.backToCatalog}</span>
        </AppLink>

        {service.id === 'W03' && (
          <AppLink
            to="/preview/launchsite"
            className="text-sm font-semibold text-[var(--accent-gold)] hover:underline"
          >
            {t.tryPreviewCta} →
          </AppLink>
        )}
      </div>

      {/* Header Scope Card */}
      <div className="rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-5 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="font-tabular text-xs font-semibold text-[var(--accent-gold)]">
            {service.id} · DEPT {service.department_id}
          </span>
          <StatusLabel
            tone={service.availability === 'PILOT_GATE' ? 'gold' : 'neutral'}
            icon="lock"
            bordered
            label={service.availability === 'PILOT_GATE' ? t.marketplace.pilotNotice : t.marketplace.draftNotice}
          />
        </div>
        <h1 className="font-display text-2xl sm:text-4xl font-semibold text-[var(--text-primary)]">
          {locale === 'bn' ? service.name_bn : service.name_en}
        </h1>
        <p className="text-sm sm:text-base text-[var(--text-secondary)] max-w-3xl leading-relaxed">
          {locale === 'bn' ? service.summary_bn : service.summary_en}
        </p>
      </div>

      {/* Demo Synthetic Toggle Bar */}
      {isDemoMode && (
        <div className="rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <FlaskConical className="w-5 h-5 text-[var(--accent-gold)] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-[var(--text-primary)]">{t.serviceDetail.demoModeToggle}</p>
              <p className="text-xs text-[var(--text-secondary)]">{t.serviceDetail.demoModeDesc}</p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={useDemoSynthetic}
            onClick={() => setUseDemoSynthetic((v) => !v)}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              useDemoSynthetic
                ? 'bg-[var(--msit-gold)] text-[var(--msit-obsidian)]'
                : 'border border-[var(--border-hairline)] text-[var(--text-secondary)]'
            }`}
          >
            {useDemoSynthetic
              ? locale === 'bn'
                ? 'ডেমো প্রিভিউ সক্রিয়'
                : 'Synthetic DEMO On'
              : locale === 'bn'
                ? 'ডেমো প্রিভিউ বন্ধ'
                : 'Synthetic DEMO Off'}
          </button>
        </div>
      )}

      {/* Main Split: Rate Options & Add-ons (Left) + Live Configurator (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 space-y-8">
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="font-tabular text-xs font-semibold text-[var(--accent-gold)]">01</span>
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                {t.serviceDetail.ratesTitle} ({displayedRates.length})
              </h2>
            </div>
            <div className="space-y-3">
              {displayedRates.map((rate) => {
                const isSelected = selectedRate?.id === rate.id;
                return (
                  <button
                    key={rate.id}
                    type="button"
                    data-testid={`service-rate-${rate.id}`}
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedRateId(rate.id);
                      setRequestedQty(rate.quote_basis_qty || 1);
                      setIncompatibleTestId('');
                    }}
                    className={`w-full text-left rounded-xl border p-5 transition-colors space-y-2 ${
                      isSelected
                        ? 'border-[var(--accent-primary)] bg-[var(--surface-elevated)] ring-1 ring-[var(--accent-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--surface-elevated)] hover:border-[var(--border-gold)]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-tabular text-xs font-semibold text-[var(--accent-gold)]">
                        {rate.id} · {t.modes[rate.mode]}
                      </span>
                      <span className="text-xs font-medium text-[var(--text-muted)]">
                        {rate.is_demo_synthetic
                          ? t.common.demoBadge
                          : rate.source_release_status === 'APPROVED'
                            ? locale === 'bn'
                              ? 'অনুমোদিত'
                              : 'Approved'
                            : rate.source_release_status === 'PILOT_GATE'
                              ? t.marketplace.pilotNotice
                              : t.marketplace.draftNotice}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="text-base font-semibold text-[var(--text-primary)]">
                        {locale === 'bn' ? rate.name_bn : rate.name_en}
                      </h3>
                      <span className="font-tabular text-sm font-semibold text-[var(--text-primary)]">
                        {formatBDTMinor(rate.price_minor, locale)}
                        {rate.price_minor !== null ? ` / ${locale === 'bn' ? rate.unit_bn : rate.unit}` : ''}
                      </span>
                    </div>

                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      {locale === 'bn' ? rate.scope_bn : rate.scope_en}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="font-tabular text-xs font-semibold text-[var(--accent-gold)]">02</span>
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                {t.serviceDetail.addonsTitle} ({displayedAddons.length})
              </h2>
            </div>
            {displayedAddons.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">{t.serviceDetail.noAddons}</p>
            ) : (
              <div className="space-y-2.5">
                {displayedAddons.map((addon) => {
                  const checked = selectedAddonIds.includes(addon.id);
                  return (
                    <label
                      key={addon.id}
                      className={`flex items-start gap-3 rounded-xl border p-4 min-h-[44px] cursor-pointer transition-colors ${
                        checked
                          ? 'border-[var(--border-gold-strong)] bg-[var(--surface-elevated)]'
                          : 'border-[var(--border-hairline)] bg-[var(--surface-elevated)] hover:border-[var(--border-gold)]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAddon(addon.id)}
                        className="mt-1 h-4 w-4 rounded border-[var(--border-hairline)] accent-[var(--accent-primary)]"
                      />
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-medium text-[var(--text-primary)]">
                            {addon.id} · {locale === 'bn' ? addon.name_bn : addon.name_en}
                          </span>
                          <span className="font-tabular text-xs font-semibold text-[var(--text-primary)]">
                            {formatBDTMinor(addon.price_minor, locale)}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {locale === 'bn' ? addon.scope_bn : addon.scope_en}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}

            {isDemoMode && service.id !== 'T05' && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setIncompatibleTestId((v) => (v ? '' : 'DEMO-AD012'))}
                  className="text-xs text-[var(--text-muted)] underline hover:text-[var(--text-primary)]"
                >
                  {incompatibleTestId
                    ? locale === 'bn'
                      ? 'অসামঞ্জস্যপূর্ণ অ্যাড-অন পরীক্ষা সরান'
                      : 'Clear incompatible add-on check (DEMO-AD012)'
                    : locale === 'bn'
                      ? 'সামঞ্জস্যতা যাচাই পরীক্ষা: T05-নির্দিষ্ট DEMO-AD012 যোগ করে দেখুন'
                      : 'Test compatibility guard: try adding T05-only DEMO-AD012'}
                </button>
              </div>
            )}
          </section>
        </div>

        {/* Sticky Configurator Breakdown Panel */}
        <aside className="lg:col-span-5 lg:sticky lg:top-16 rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-5 space-y-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="font-tabular text-xs font-semibold text-[var(--accent-gold)]">03</span>
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">{t.serviceDetail.configuratorTitle}</h2>
            </div>
            {selectedRate?.is_demo_synthetic && (
              <p className="text-xs font-medium text-[var(--accent-gold)]">{t.serviceDetail.illustrativeWarning}</p>
            )}
          </div>

          {!selectedRate ? (
            <p className="text-sm text-[var(--text-secondary)]">{t.serviceDetail.selectRatePrompt}</p>
          ) : (
            <>
              <div className="space-y-1 border-b border-[var(--border-hairline)] pb-4">
                <p className="font-tabular text-xs text-[var(--text-muted)]">{selectedRate.id}</p>
                <p className="text-base font-semibold text-[var(--text-primary)]">
                  {locale === 'bn' ? selectedRate.name_bn : selectedRate.name_en}
                </p>
              </div>

              <div className="flex items-center justify-between gap-4">
                <span className="text-sm text-[var(--text-secondary)]">
                  {t.serviceDetail.quantityLabel} ({locale === 'bn' ? selectedRate.unit_bn : selectedRate.unit})
                </span>
                <div className="inline-flex items-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)]">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => setRequestedQty((q) => Math.max(1, q - 1))}
                    className="p-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] rounded-l-lg"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    data-testid="service-quantity"
                    aria-label={t.serviceDetail.quantityLabel}
                    value={requestedQty}
                    onChange={(e) => setRequestedQty(Math.max(1, Math.min(10000, Number(e.target.value) || 1)))}
                    className="w-16 bg-transparent text-center font-tabular text-sm text-[var(--text-primary)] focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() => setRequestedQty((q) => Math.min(10000, q + 1))}
                    className="p-2.5 text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] rounded-r-lg"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {previewCalc && (
                <div className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-4 text-sm">
                  {previewCalc.lines.map((line) => (
                    <div key={line.rate_id} className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[var(--text-primary)] font-medium truncate">{line.name_en}</span>
                        <span className="font-tabular text-[var(--text-primary)] shrink-0">
                          {formatBDTMinor(line.line_total_minor, locale)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs text-[var(--text-muted)] font-tabular">
                        <span>
                          {t.serviceDetail.includedAllowance}: {line.included_qty} · {t.serviceDetail.billableQty}:{' '}
                          {line.billable_qty}
                        </span>
                        <span>{t.modes[line.mode]}</span>
                      </div>
                    </div>
                  ))}

                  <div className="pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between font-semibold">
                    <span className="text-[var(--text-primary)]">{t.cart.oneTimeTotal}</span>
                    <span className="font-tabular text-[var(--accent-gold)]">
                      {previewCalc.can_instant_checkout || previewCalc.one_time_total_minor > 0
                        ? formatBDTMinor(previewCalc.one_time_total_minor, locale)
                        : formatBDTMinor(null, locale)}
                    </span>
                  </div>
                </div>
              )}

              {previewCalc && previewCalc.errors.length > 0 && (
                <div
                  style={{
                    borderColor: 'var(--semantic-rose-border)',
                    backgroundColor: 'var(--semantic-rose-bg)',
                  }}
                  className="rounded-lg border p-3 space-y-1.5"
                >
                  {previewCalc.errors.map((errItem, idx) => (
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

              {!selectedRate.active || selectedRate.price_minor === null ? (
                <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 flex items-start gap-2 text-xs text-[var(--text-secondary)]">
                  <Lock className="w-4 h-4 text-[var(--accent-gold)] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{t.serviceDetail.rateLockedMsg}</span>
                </div>
              ) : null}

              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  data-testid="service-add-to-cart"
                  disabled={incompatibleBlocked || !selectedRate.active || selectedRate.price_minor === null}
                  onClick={handleAddToCart}
                  className="w-full rounded-lg bg-[var(--accent-primary)] px-4 py-3 text-sm font-semibold text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-50 transition-colors"
                >
                  {t.serviceDetail.addToCart}
                </button>

                <button
                  type="button"
                  disabled={submittingQuote}
                  onClick={handleDirectQuoteRequest}
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-gold-strong)] transition-colors"
                >
                  {t.serviceDetail.requestQuote}
                </button>
              </div>

              {actionMessage && (
                <div
                  style={{
                    borderColor: 'var(--semantic-emerald-border)',
                    backgroundColor: 'var(--semantic-emerald-bg)',
                    color: 'var(--semantic-emerald)',
                  }}
                  className="rounded-lg border p-3 flex items-center justify-between gap-2 text-xs font-medium"
                >
                  <span className="flex items-center gap-1.5">
                    <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{actionMessage}</span>
                  </span>
                  <AppLink to="/cart" className="font-semibold underline whitespace-nowrap">
                    {t.nav.cart} →
                  </AppLink>
                </div>
              )}
            </>
          )}
        </aside>
      </div>

      {/* Rich Structured Service Architecture Sections (Strictly Grounded in Catalog, 0021 & Onboarding Rules) */}
      {(() => {
        const guidance = getServiceGuidance(service, selectedRate);
        const deliverables = locale === 'bn' ? guidance.deliverables_bn : guidance.deliverables_en;
        const exclusions = locale === 'bn' ? guidance.exclusions_bn : guidance.exclusions_en;
        const clientInputs = locale === 'bn' ? guidance.required_inputs_bn : guidance.required_inputs_en;
        return (
          <section className="space-y-6 pt-6 border-t border-[var(--border-hairline)]">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="atelier-card rounded-xl p-5 space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--accent-gold)]">
                  {locale === 'bn' ? 'উপযুক্ততা ও অন্তর্ভুক্ত ডেলিভারেবল' : 'Business Fit & Included Deliverables'}
                </p>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {locale === 'bn' ? guidance.fit_bn : guidance.fit_en}
                </p>
                {selectedRate && (
                  <p className="text-xs text-[var(--text-primary)] leading-relaxed rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3">
                    <span className="font-semibold text-[var(--accent-gold)]">{selectedRate.id}:</span>{' '}
                    {locale === 'bn' ? selectedRate.scope_bn : selectedRate.scope_en}
                  </p>
                )}
                <ul className="space-y-1.5 text-xs text-[var(--text-secondary)]">
                  {deliverables.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-[var(--semantic-emerald)] shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="atelier-card rounded-xl p-5 space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--accent-gold)]">
                  {locale === 'bn' ? 'সেবা-নির্দিষ্ট ক্লায়েন্ট ইনপুট' : 'Service-Specific Client Inputs Required'}
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  {locale === 'bn'
                    ? 'অর্ডার বা কোটেশনের পর এই সেবার জন্য নিচের নির্দিষ্ট তথ্য ওয়ার্কস্পেসে জমা দিতে হবে:'
                    : 'Specific items collected in your Workspace for this capability (no unrelated forms):'}
                </p>
                <ul className="space-y-1.5 text-xs text-[var(--text-primary)]">
                  {clientInputs.map((inputItem) => (
                    <li key={inputItem} className="flex items-start gap-2">
                      <span aria-hidden="true" className="font-tabular text-[var(--accent-gold)] font-semibold">•</span>
                      <span>{inputItem}</span>
                    </li>
                  ))}
                </ul>
                <AppLink
                  to={buildQuoteContextUrl({
                    service: service.id,
                    rate: selectedRate?.id,
                    addons: selectedAddonIds,
                  })}
                  className="inline-flex text-xs font-semibold text-[var(--accent-primary)] hover:underline pt-1"
                >
                  {locale === 'bn' ? 'স্কোপড কোটেশন ব্রিফ খুলুন →' : 'Open Scoped Quote Brief →'}
                </AppLink>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              <div className="atelier-card rounded-xl p-5 space-y-2.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest text-[var(--accent-gold)]">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{locale === 'bn' ? 'Zero Double-Billing ও রিভিশন' : 'Zero Double-Billing & Revisions'}</span>
                </div>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {locale === 'bn' ? guidance.revision_policy_bn : guidance.revision_policy_en}
                </p>
              </div>

              <div className="atelier-card rounded-xl p-5 space-y-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--accent-gold)]">
                  {locale === 'bn' ? 'বহির্ভূত বিষয় ও বাহ্যিক নির্ভরতা' : 'Exclusions & External Dependencies'}
                </p>
                <ul className="space-y-1.5 text-xs text-[var(--text-secondary)] leading-relaxed">
                  {exclusions.map((ex) => (
                    <li key={ex}>• {ex}</li>
                  ))}
                </ul>
              </div>

              <div className="atelier-card rounded-xl p-5 space-y-2.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest text-[var(--accent-gold)]">
                  <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {containingSolutions.length > 0
                      ? locale === 'bn'
                        ? 'সংশ্লিষ্ট সমাধান প্যাকেজ'
                        : 'Included in Signature Solutions'
                      : locale === 'bn'
                        ? 'একই বিভাগের অন্যান্য সেবা'
                        : 'Related Services'}
                  </span>
                </div>
                {containingSolutions.length > 0 && (
                  <div className="space-y-1.5 text-xs">
                    {containingSolutions.slice(0, 3).map((sol) => (
                      <AppLink
                        key={sol.id}
                        to={`/solutions?solution=${encodeURIComponent(sol.id)}`}
                        className="block text-[var(--text-primary)] hover:text-[var(--accent-gold)]"
                      >
                        <span className="font-tabular text-[var(--accent-gold)] mr-1">{sol.id}</span>
                        {locale === 'bn' ? sol.name_bn : sol.name_en} →
                      </AppLink>
                    ))}
                  </div>
                )}
                {relatedServices.length > 0 && (
                  <div className="space-y-1.5 text-xs pt-2 border-t border-[var(--border-hairline)]">
                    {relatedServices.map((relSvc) => (
                      <AppLink
                        key={relSvc.id}
                        to={`/services/${relSvc.slug}`}
                        className="block text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        <span className="font-tabular text-[var(--accent-gold)] mr-1">{relSvc.id}</span>
                        {locale === 'bn' ? relSvc.name_bn : relSvc.name_en} →
                      </AppLink>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {guidance.faqs.length > 0 && (
              <div className="atelier-card rounded-xl p-5 space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--accent-gold)]">
                  {locale === 'bn' ? 'সেবা সম্পর্কিত প্রশ্নোত্তর' : 'Service-Specific FAQs'}
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {guidance.faqs.map((item) => (
                    <div key={item.q_en} className="space-y-1">
                      <p className="text-xs font-semibold text-[var(--text-primary)]">
                        {locale === 'bn' ? item.q_bn : item.q_en}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        {locale === 'bn' ? item.a_bn : item.a_en}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        );
      })()}

      {/* Mobile Compact Sticky Bottom Summary Bar (<= 68px = ~8% of 844px viewport) */}
      {selectedRate && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[var(--border-gold)] bg-[var(--surface-glass)] backdrop-blur-md px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-tabular text-[var(--accent-gold)] truncate">{selectedRate.id}</p>
            <p className="text-xs font-tabular font-semibold text-[var(--text-primary)] truncate">
              {previewCalc && (previewCalc.can_instant_checkout || previewCalc.one_time_total_minor > 0)
                ? formatBDTMinor(previewCalc.one_time_total_minor, locale)
                : formatBDTMinor(null, locale)}
            </p>
          </div>
          <button
            type="button"
            data-testid="service-add-to-cart-mobile"
            disabled={incompatibleBlocked || !selectedRate.active || selectedRate.price_minor === null}
            onClick={handleAddToCart}
            className="rounded-lg bg-[var(--accent-primary)] px-4 py-2.5 text-xs font-semibold text-white whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            {t.serviceDetail.addToCart}
          </button>
        </div>
      )}
    </PageTransition>
  );
};
