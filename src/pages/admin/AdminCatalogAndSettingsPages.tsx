import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Edit3, Check, Upload, RefreshCw, Lock } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { AdminQueuesDTO } from '../../data/repository';
import { formatBDTMinor, formatDhakaTime } from '../../domain/pricing';
import { formatMinorToDecimalInput, parseDecimalBDTToMinor } from '../../domain/validation';
import type {
  ContentSettingsRecord,
  PaymentMethodAdminConfig,
  PublicationState,
  RateOptionDTO,
  ReleaseStatus,
  ResultEnvelope,
  ServiceFamilyDTO,
} from '../../domain/types';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ConsoleSkeleton } from '../../components/ui/Skeleton';
import { ErrorView } from '../../components/ui/StateViews';
import { AdminLayout } from './AdminLayout';
import {
  canSwitchEditingMethod,
  groupFounderDraftsByCategory,
  hasFounderRateAccess,
  isMethodScopedAsyncResultCurrent,
  resolveFounderRateDraftState,
  type FounderDraftLoadStatus,
} from './adminGovernance';

export const AdminCustomersPage: React.FC = () => {
  const { repo, session, locale, t } = useApp();
  const [queues, setQueues] = useState<AdminQueuesDTO | null>(null);

  useEffect(() => {
    if (session?.role === 'FOUNDER_ADMIN') {
      repo.adminListQueues().then((r) => r.data && setQueues(r.data));
    }
  }, [repo, session]);

  return (
    <AdminLayout>
      <PageTransition className="space-y-6">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.admin.customers}</h1>
        {!queues ? (
          <ConsoleSkeleton variant="list" rows={3} />
        ) : (
          <div className="space-y-3">
            {queues.customers.map((c) => (
              <div
                key={c.user_id}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 flex items-center justify-between text-sm"
              >
                <div>
                  <p className="font-semibold text-[var(--text-primary)]">{c.business_name}</p>
                  <p className="font-tabular text-xs text-[var(--text-muted)]">{c.user_id}</p>
                </div>
                <div className="text-right font-tabular text-xs">
                  <p>{c.orders_count} orders</p>
                  <p style={{ color: 'var(--semantic-emerald)' }}>{formatBDTMinor(c.verified_paid_minor, locale)}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </PageTransition>
    </AdminLayout>
  );
};

export const AdminCatalogPage: React.FC = () => {
  const { catalog, repo, locale, t } = useApp();
  const [editingSvc, setEditingSvc] = useState<ServiceFamilyDTO | null>(null);
  const [availability, setAvailability] = useState<ServiceFamilyDTO['availability']>('UNAPPROVED');
  const [publication, setPublication] = useState<PublicationState>('DRAFT');
  const [summaryEn, setSummaryEn] = useState('');
  const [summaryBn, setSummaryBn] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const beginEdit = (svc: ServiceFamilyDTO) => {
    setEditingSvc(svc);
    setAvailability(svc.availability);
    setPublication(svc.publication);
    setSummaryEn(svc.summary_en);
    setSummaryBn(svc.summary_bn);
    setStatusMsg(null);
    setErrorMsg(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSvc) return;
    setSaving(true);
    setErrorMsg(null);
    const res = await repo.adminUpdateServiceDraft({
      service_id: editingSvc.id,
      availability,
      publication,
      summary_en: summaryEn,
      summary_bn: summaryBn,
    });
    setSaving(false);
    if (res.error || !res.data) {
      setErrorMsg(res.error?.message ?? 'Could not save service draft.');
      return;
    }
    setStatusMsg(`Updated ${editingSvc.id} (${res.data.availability} / ${res.data.publication}).`);
    setEditingSvc(null);
  };

  return (
    <AdminLayout>
      <PageTransition className="space-y-6">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.admin.catalog}</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Catalog governance: {catalog?.counts.departments} departments · {catalog?.counts.services}{' '}
            services · {catalog?.counts.addons} add-ons · {catalog?.counts.solutions} solutions.
          </p>
        </div>

        {errorMsg && <ErrorView message={errorMsg} />}
        {statusMsg && (
          <p className="text-xs font-medium" style={{ color: 'var(--semantic-emerald)' }}>
            {statusMsg}
          </p>
        )}

        {editingSvc && (
          <form
            onSubmit={handleSave}
            className="rounded-xl border border-[var(--border-gold-strong)] bg-[var(--surface-elevated)] p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <p className="font-semibold text-sm text-[var(--text-primary)]">
                Editing {editingSvc.id} · {editingSvc.name_en}
              </p>
              <button type="button" onClick={() => setEditingSvc(null)} className="text-[var(--text-muted)]">
                {t.common.cancel}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[var(--text-secondary)] mb-1">Availability</label>
                <select
                  value={availability}
                  onChange={(e) => setAvailability(e.target.value as ServiceFamilyDTO['availability'])}
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2"
                >
                  <option value="UNAPPROVED">UNAPPROVED</option>
                  <option value="PILOT_GATE">PILOT_GATE</option>
                  <option value="ACTIVE">ACTIVE</option>
                </select>
              </div>
              <div>
                <label className="block text-[var(--text-secondary)] mb-1">Publication</label>
                <select
                  value={publication}
                  onChange={(e) => setPublication(e.target.value as PublicationState)}
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2"
                >
                  <option value="DRAFT">DRAFT</option>
                  <option value="PUBLISHED">PUBLISHED</option>
                  <option value="ARCHIVED">ARCHIVED</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[var(--text-secondary)] mb-1">Summary (EN)</label>
                <textarea
                  rows={2}
                  value={summaryEn}
                  onChange={(e) => setSummaryEn(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-2.5"
                />
              </div>
              <div>
                <label className="block text-[var(--text-secondary)] mb-1">Summary (BN)</label>
                <textarea
                  rows={2}
                  value={summaryBn}
                  onChange={(e) => setSummaryBn(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-2.5"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-2 font-medium text-white"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Service Draft'}</span>
            </button>
          </form>
        )}

        {!catalog ? (
          <ConsoleSkeleton variant="table" rows={6} />
        ) : (
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] divide-y divide-[var(--border-hairline)]">
            {catalog.services.map((s) => (
              <div key={s.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                <div>
                  <span className="font-tabular font-semibold text-[var(--accent-gold)] mr-2">{s.id}</span>
                  <span className="font-medium text-[var(--text-primary)]">{locale === 'bn' ? s.name_bn : s.name_en}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-tabular text-[var(--text-muted)]">
                    {s.availability} · {s.publication}
                  </span>
                  <button
                    type="button"
                    onClick={() => beginEdit(s)}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] px-2.5 py-1 hover:border-[var(--border-gold-strong)]"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>Edit</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </PageTransition>
    </AdminLayout>
  );
};

export const AdminPricesPage: React.FC = () => {
  const { catalog, approvedRates, repo, session, locale, t, isDemoMode } = useApp();
  const [categoryTab, setCategoryTab] = useState<'core' | 'addons' | 'solutions' | 'plans' | 'unknown'>('core');
  const [loadStatus, setLoadStatus] = useState<FounderDraftLoadStatus>('idle');
  const [draftResult, setDraftResult] = useState<ResultEnvelope<RateOptionDTO[]> | null>(null);
  const [editingRate, setEditingRate] = useState<RateOptionDTO | null>(null);
  const [priceMajor, setPriceMajor] = useState('');
  const [isNullPrice, setIsNullPrice] = useState(true);
  const [activeFlag, setActiveFlag] = useState(false);
  const [releaseStatus, setReleaseStatus] = useState<ReleaseStatus>('PRE_RELEASE');
  const [confirmApprove, setConfirmApprove] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fetchSeqRef = useRef(0);

  const fetchDraftRates = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    if (!hasFounderRateAccess(session, isDemoMode)) {
      setDraftResult(null);
      setEditingRate(null);
      setLoadStatus('error');
      return;
    }
    setLoadStatus('loading');
    const res = await repo.adminListRateDrafts();
    if (fetchSeqRef.current !== seq) return;
    setDraftResult(res);
    setLoadStatus(res.error || !res.data ? 'error' : 'ready');
  }, [repo, session, isDemoMode]);

  useEffect(() => {
    setDraftResult(null);
    setEditingRate(null);
    setErrorMsg(null);
    setStatusMsg(null);
    void fetchDraftRates();
    return () => {
      fetchSeqRef.current += 1;
    };
  }, [fetchDraftRates, session?.user_id, session?.mfa_verified]);

  const draftState = useMemo(
    () => resolveFounderRateDraftState(session, isDemoMode, draftResult),
    [session, isDemoMode, draftResult],
  );

  const unexpectedEmptyIntegrityLock =
    loadStatus === 'ready' && !draftState.locked && draftState.drafts.length === 0;
  const editingLocked = draftState.locked || unexpectedEmptyIntegrityLock;

  const groupedDrafts = useMemo(
    () => groupFounderDraftsByCategory(draftState.drafts, catalog),
    [draftState.drafts, catalog],
  );

  const beginEditRate = (rate: RateOptionDTO) => {
    if (editingLocked) return;
    setEditingRate(rate);
    setIsNullPrice(rate.price_minor === null);
    setPriceMajor(rate.price_minor !== null ? formatMinorToDecimalInput(rate.price_minor) : '');
    setActiveFlag(rate.active);
    setReleaseStatus(rate.source_release_status);
    setConfirmApprove(false);
    setErrorMsg(null);
    setStatusMsg(null);
  };

  const handleSaveRate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRate || editingLocked || saving) return;
    setErrorMsg(null);

    let priceMinor: number | null = null;
    if (!isNullPrice) {
      const parsed = parseDecimalBDTToMinor(priceMajor);
      if (!parsed.ok) {
        setErrorMsg(locale === 'bn' ? parsed.errorBn : parsed.error);
        return;
      }
      priceMinor = parsed.minor;
    }

    if (activeFlag && !confirmApprove) {
      setErrorMsg('Check the founder commercial activation confirmation box before activating a public rate.');
      return;
    }

    setSaving(true);
    const res = await repo.adminUpdateRateDraft({
      rate_id: editingRate.id,
      price_minor: priceMinor,
      active: activeFlag,
      source_release_status: releaseStatus,
      expected_price_version: editingRate.price_version,
    });
    setSaving(false);
    if (res.error || !res.data) {
      setErrorMsg(res.error?.message ?? 'Failed to update rate draft.');
      return;
    }
    setStatusMsg(
      `Saved ${editingRate.id} (${res.data.source_release_status}, active=${String(res.data.active)}, version=${res.data.price_version}, price=${formatBDTMinor(res.data.price_minor, locale)}).`,
    );
    setEditingRate(null);
    await fetchDraftRates();
  };

  const visibleCanonicalRates: RateOptionDTO[] = useMemo(() => {
    if (editingLocked) return [];
    if (categoryTab === 'core') return groupedDrafts.core;
    if (categoryTab === 'addons') return groupedDrafts.addons;
    if (categoryTab === 'solutions') return groupedDrafts.solutions;
    if (categoryTab === 'plans') return groupedDrafts.plans;
    return groupedDrafts.unknown;
  }, [categoryTab, groupedDrafts, editingLocked]);

  return (
    <AdminLayout>
      <PageTransition className="space-y-6">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.admin.prices}</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Canonical source rates remain PRE_RELEASE / active: false until explicit founder approval & publication.
          </p>
        </div>

        {errorMsg && <ErrorView message={errorMsg} />}
        {statusMsg && (
          <p className="text-xs font-medium" style={{ color: 'var(--semantic-emerald)' }}>
            {statusMsg}
          </p>
        )}

        {editingRate && (
          <form
            onSubmit={handleSaveRate}
            className="rounded-xl border border-[var(--border-gold-strong)] bg-[var(--surface-elevated)] p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <p className="font-semibold text-sm text-[var(--text-primary)]">
                Rate Governance: {editingRate.id} · {editingRate.name_en}
              </p>
              <button type="button" onClick={() => setEditingRate(null)} className="text-[var(--text-muted)]">
                {t.common.cancel}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[var(--text-secondary)] mb-1">Release Status</label>
                <select
                  value={releaseStatus}
                  onChange={(e) => setReleaseStatus(e.target.value as ReleaseStatus)}
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2"
                >
                  <option value="PRE_RELEASE">PRE_RELEASE</option>
                  <option value="PILOT_GATE">PILOT_GATE</option>
                  <option value="APPROVED">APPROVED</option>
                </select>
              </div>
              <div>
                <label className="block text-[var(--text-secondary)] mb-1">BDT Price (2 decimals)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  disabled={isNullPrice}
                  value={priceMajor}
                  onChange={(e) => setPriceMajor(e.target.value)}
                  placeholder="e.g. 5000.00"
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 font-tabular disabled:opacity-50"
                />
              </div>
              <div className="flex flex-col justify-end gap-2">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isNullPrice}
                    onChange={(e) => {
                      setIsNullPrice(e.target.checked);
                      if (e.target.checked) setActiveFlag(false);
                    }}
                  />
                  <span>Keep price NULL (Quote/Draft)</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={isNullPrice}
                    checked={activeFlag}
                    onChange={(e) => setActiveFlag(e.target.checked)}
                  />
                  <span>Active for Checkout</span>
                </label>
              </div>
            </div>

            {activeFlag && (
              <label
                style={{
                  borderColor: 'var(--semantic-amber-border)',
                  backgroundColor: 'var(--semantic-amber-bg)',
                  color: 'var(--semantic-amber)',
                }}
                className="flex items-start gap-2 rounded-lg border p-3"
              >
                <input
                  type="checkbox"
                  checked={confirmApprove}
                  onChange={(e) => setConfirmApprove(e.target.checked)}
                  className="mt-0.5 accent-[var(--accent-primary)]"
                />
                <span>
                  Founder Confirmation: Activating {editingRate.id} at {priceMajor || '0.00'} BDT publishes a new immutable price version.
                </span>
              </label>
            )}

            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-2 font-medium text-white"
            >
              {saving ? 'Saving...' : 'Save Rate Draft / Version'}
            </button>
          </form>
        )}

        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-[var(--accent-gold)]">
            {isDemoMode ? `Synthetic DEMO Fixtures (${approvedRates.length})` : `Approved Live Rates (${approvedRates.length})`}
          </h2>
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] divide-y divide-[var(--border-hairline)]">
            {approvedRates.length === 0 ? (
              <p className="p-4 text-xs text-[var(--text-muted)]">No active public rates published yet.</p>
            ) : (
              approvedRates.map((r) => (
                <div key={r.id} className="p-3.5 flex items-center justify-between text-xs">
                  <span className="font-tabular font-semibold text-[var(--text-primary)]">
                    {r.id} ({r.mode})
                  </span>
                  <span className="font-tabular text-[var(--accent-gold)]">{formatBDTMinor(r.price_minor, locale)}</span>
                </div>
              ))
            )}
          </div>
        </section>

        {catalog && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {(
                  [
                    ['core', `Core Rates (${groupedDrafts.core.length})`],
                    ['addons', `Add-ons (${groupedDrafts.addons.length})`],
                    ['solutions', `Solutions (${groupedDrafts.solutions.length})`],
                    ['plans', `Managed Plans (${groupedDrafts.plans.length})`],
                    ...(groupedDrafts.unknown.length > 0
                      ? ([['unknown', `Unmapped (${groupedDrafts.unknown.length})`]] as const)
                      : []),
                  ] as const
                ).map(([tabKey, label]) => (
                  <button
                    key={tabKey}
                    type="button"
                    disabled={editingLocked}
                    onClick={() => setCategoryTab(tabKey)}
                    className={`rounded-lg border px-3 py-1.5 font-medium transition-colors disabled:opacity-50 ${
                      categoryTab === tabKey
                        ? 'border-[var(--border-gold-strong)] bg-[var(--surface-subtle)] text-[var(--text-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => void fetchDraftRates()}
                disabled={loadStatus === 'loading'}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:border-[var(--border-gold-strong)] disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadStatus === 'loading' ? 'animate-spin' : ''}`} />
                <span>Refresh Drafts</span>
              </button>
            </div>

            {loadStatus === 'loading' ? (
              <ConsoleSkeleton variant="table" rows={5} />
            ) : editingLocked ? (
              <div
                style={{
                  borderColor: 'var(--semantic-amber-border)',
                  backgroundColor: 'var(--semantic-amber-bg)',
                }}
                className="rounded-xl border p-5 space-y-3 text-xs"
              >
                <div className="flex items-start gap-2.5">
                  <Lock className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--semantic-amber)' }} />
                  <div className="space-y-1">
                    <p className="font-semibold" style={{ color: 'var(--semantic-amber)' }}>
                      Founder Draft Rate Governance Locked (Fail-Closed)
                    </p>
                    <p className="text-[var(--text-secondary)]">
                      {unexpectedEmptyIntegrityLock
                        ? 'Integrity check: authorized draft query returned 0 records. Editing is locked to prevent accidental null overwrites.'
                        : draftState.error?.message ?? 'Private founder rate drafts could not be verified.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void fetchDraftRates()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-gold)] bg-[var(--surface-canvas)] px-3 py-1.5 font-medium text-[var(--text-primary)] hover:border-[var(--border-gold-strong)]"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
              </div>
            ) : (
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] divide-y divide-[var(--border-hairline)] max-h-[420px] overflow-y-auto">
                {visibleCanonicalRates.map((r) => (
                  <div key={r.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                    <span>
                      <span className="font-tabular text-[var(--accent-gold)] mr-2">{r.id}</span>
                      {r.name_en}
                    </span>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-tabular text-[var(--text-muted)]">
                        {r.source_release_status} · {r.price_version} · {formatBDTMinor(r.price_minor, locale)}
                      </span>
                      <button
                        type="button"
                        onClick={() => beginEditRate(r)}
                        className="rounded border border-[var(--border-hairline)] px-2 py-1 hover:border-[var(--border-gold-strong)]"
                      >
                        Edit
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </PageTransition>
    </AdminLayout>
  );
};

export const AdminPlansPage: React.FC = () => {
  const { catalog, approvedPlans, locale, t } = useApp();
  return (
    <AdminLayout>
      <PageTransition className="space-y-6">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.admin.plans}</h1>
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] divide-y divide-[var(--border-hairline)]">
          {[...approvedPlans, ...(catalog?.managed_plan_tiers ?? [])].map((p) => (
            <div key={p.id} className="p-4 flex items-center justify-between text-xs">
              <div>
                <p className="font-tabular text-[var(--accent-gold)]">{p.id}</p>
                <p className="font-medium text-[var(--text-primary)]">{p.name_en}</p>
              </div>
              <span className="font-tabular text-[var(--text-muted)]">{formatBDTMinor(p.price_minor, locale)}</span>
            </div>
          ))}
        </div>
      </PageTransition>
    </AdminLayout>
  );
};

export const AdminContentPage: React.FC = () => {
  const { repo, session, t, refreshContentSettings } = useApp();
  const [settings, setSettings] = useState<ContentSettingsRecord | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (session?.role === 'FOUNDER_ADMIN') {
      repo.adminGetContentSettings().then((r) => {
        if (r.data) setSettings(r.data);
        if (r.error) setErrorMsg(r.error.message);
      });
    }
  }, [repo, session]);

  return (
    <AdminLayout>
      <PageTransition className="space-y-6">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.admin.content}</h1>
        {errorMsg && <ErrorView message={errorMsg} />}
        {!settings ? (
          <ConsoleSkeleton variant="form" />
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setErrorMsg(null);
              setSaved(false);
              setSaving(true);
              const res = await repo.adminSaveContent(settings);
              setSaving(false);
              if (res.error) {
                setErrorMsg(res.error.message);
              } else {
                if (res.data) setSettings(res.data);
                setSaved(true);
                await refreshContentSettings();
              }
            }}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-5 text-sm"
          >
            {saved && (
              <p className="text-xs font-medium" style={{ color: 'var(--semantic-emerald)' }}>
                Saved homepage content and public contact settings.
              </p>
            )}
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">Hero Headline (BN)</label>
              <input
                type="text"
                value={settings.hero_headline_bn}
                onChange={(e) => setSettings({ ...settings, hero_headline_bn: e.target.value })}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">Hero Headline (EN)</label>
              <input
                type="text"
                value={settings.hero_headline_en}
                onChange={(e) => setSettings({ ...settings, hero_headline_en: e.target.value })}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2"
              />
            </div>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={settings.launchsite_preview_enabled}
                onChange={(e) => setSettings({ ...settings, launchsite_preview_enabled: e.target.checked })}
              />
              <span>Enable LaunchSite Interactive Preview</span>
            </label>

            <div className="border-t border-[var(--border-hairline)] pt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-gold)]">
                  Governed Public Contact Channels (Fail-Closed Default)
                </p>
                <label className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    checked={Boolean(settings.public_contact_enabled)}
                    onChange={(e) => setSettings({ ...settings, public_contact_enabled: e.target.checked })}
                  />
                  <span>Publish Direct Contact Links in Footer</span>
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-[var(--text-secondary)] mb-1">Public Email (Optional)</label>
                  <input
                    type="email"
                    value={settings.public_contact_email ?? ''}
                    onChange={(e) => setSettings({ ...settings, public_contact_email: e.target.value || null })}
                    placeholder="meticulousaas@gmail.com"
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-[var(--text-secondary)] mb-1">
                    HTTPS WhatsApp Link (https://wa.me/880... — Optional)
                  </label>
                  <input
                    type="url"
                    value={settings.public_contact_whatsapp_url ?? ''}
                    onChange={(e) => setSettings({ ...settings, public_contact_whatsapp_url: e.target.value || null })}
                    placeholder="https://wa.me/8801XXXXXXXXX"
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 font-tabular"
                  />
                </div>
              </div>
              <div className="text-xs">
                <label className="block text-[var(--text-secondary)] mb-1">Operating Hours Note (Optional, max 120 chars)</label>
                <input
                  type="text"
                  maxLength={120}
                  value={settings.public_contact_hours ?? ''}
                  onChange={(e) => setSettings({ ...settings, public_contact_hours: e.target.value || null })}
                  placeholder="Sun–Thu, 10:00–19:00 Asia/Dhaka"
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-5 py-2 text-xs font-medium text-white disabled:opacity-50"
            >
              {saving ? 'Saving...' : t.common.save}
            </button>
          </form>
        )}
      </PageTransition>
    </AdminLayout>
  );
};

export const AdminSettingsPage: React.FC = () => {
  const { repo, session, t, isDemoMode } = useApp();
  const [methods, setMethods] = useState<PaymentMethodAdminConfig[]>([]);
  const [content, setContent] = useState<ContentSettingsRecord | null>(null);
  const [editingMethod, setEditingMethod] = useState<PaymentMethodAdminConfig | null>(null);
  const [accountType, setAccountType] = useState<'MERCHANT' | 'PERSONAL' | 'PAYMENT_GATEWAY_QR' | 'BANK'>('MERCHANT');
  const [destinationAccount, setDestinationAccount] = useState('');
  const [qrObjectKey, setQrObjectKey] = useState('');
  const [instructionsEn, setInstructionsEn] = useState('');
  const [instructionsBn, setInstructionsBn] = useState('');
  const [termsConfirmed, setTermsConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingQr, setUploadingQr] = useState(false);
  const [showAdvancedQrPath, setShowAdvancedQrPath] = useState(false);
  const [qrPreviewUrl, setQrPreviewUrl] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const activeMethodIdRef = useRef<string | null>(null);
  const methodSeqRef = useRef(0);
  const savingRef = useRef(false);

  const revokePreview = () => {
    setQrPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  };

  useEffect(() => {
    return () => {
      setQrPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    };
  }, []);

  const closeEditor = () => {
    methodSeqRef.current += 1;
    activeMethodIdRef.current = null;
    revokePreview();
    setEditingMethod(null);
    setDestinationAccount('');
    setQrObjectKey('');
  };

  const handleQrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editingMethod || uploadingQr || savingRef.current) return;
    const targetMethodId = editingMethod.id;
    const reqSeq = methodSeqRef.current;
    setUploadingQr(true);
    setErrorMsg(null);
    const res = await repo.adminUploadPaymentQr(targetMethodId, file);
    if (!isMethodScopedAsyncResultCurrent(activeMethodIdRef.current, methodSeqRef.current, targetMethodId, reqSeq)) {
      setUploadingQr(false);
      return;
    }
    setUploadingQr(false);
    if (res.error || !res.data) {
      setErrorMsg(res.error?.message ?? 'Failed to upload QR image.');
      return;
    }
    revokePreview();
    setQrPreviewUrl(URL.createObjectURL(file));
    setQrObjectKey(res.data.object_key);
    setStatusMsg(`Uploaded & validated receiver QR asset (${res.data.object_key}).`);
  };

  const load = async () => {
    setLoading(true);
    const [m, c] = await Promise.all([repo.adminListPaymentMethodConfigs(), repo.adminGetContentSettings()]);
    if (m.data) setMethods(m.data);
    if (c.data) setContent(c.data);
    if (m.error) setErrorMsg(m.error.message);
    setLoading(false);
  };

  useEffect(() => {
    methodSeqRef.current += 1;
    activeMethodIdRef.current = null;
    setEditingMethod(null);
    setDestinationAccount('');
    setQrObjectKey('');
    if (session?.role === 'FOUNDER_ADMIN') {
      void load();
    } else {
      setMethods([]);
      setLoading(false);
    }
  }, [repo, session?.user_id, session?.role, session?.mfa_verified]);

  const beginEditMethod = (m: PaymentMethodAdminConfig) => {
    if (!canSwitchEditingMethod(uploadingQr, saving)) return;
    methodSeqRef.current += 1;
    activeMethodIdRef.current = m.id;
    revokePreview();
    setEditingMethod(m);
    setAccountType(m.account_type ?? (m.id === 'pathao_pay_qr' ? 'PAYMENT_GATEWAY_QR' : 'MERCHANT'));
    setDestinationAccount(m.destination_account ?? '');
    setQrObjectKey(m.qr_object_key ?? '');
    setInstructionsEn(m.destination_instructions_en ?? m.account_hint_en);
    setInstructionsBn(m.destination_instructions_bn ?? m.account_hint_bn);
    setTermsConfirmed(m.founder_terms_confirmed);
    setErrorMsg(null);
    setStatusMsg(null);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMethod || savingRef.current || uploadingQr) return;
    const targetMethodId = editingMethod.id;
    const targetLabel = editingMethod.label_en;
    const reqSeq = methodSeqRef.current;
    savingRef.current = true;
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    const res = await repo.adminConfigurePaymentMethod({
      method_id: targetMethodId,
      account_type: accountType,
      destination_account: destinationAccount.trim(),
      account_hint_en: editingMethod.account_hint_en,
      account_hint_bn: editingMethod.account_hint_bn,
      qr_object_key: qrObjectKey.trim() || null,
      instructions_en: instructionsEn.trim(),
      instructions_bn: instructionsBn.trim(),
      founder_terms_confirmed: termsConfirmed,
      enabled: editingMethod.enabled,
    });
    savingRef.current = false;
    if (!isMethodScopedAsyncResultCurrent(activeMethodIdRef.current, methodSeqRef.current, targetMethodId, reqSeq)) {
      setSaving(false);
      return;
    }
    setSaving(false);
    if (res.error) {
      setErrorMsg(res.error.message);
      return;
    }
    setStatusMsg(`Saved protected receiver configuration for ${targetLabel}.`);
    closeEditor();
    await load();
  };

  return (
    <AdminLayout>
      <PageTransition className="space-y-6">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.admin.settings}</h1>
        {errorMsg && <ErrorView message={errorMsg} />}
        {statusMsg && (
          <p className="text-xs font-medium" style={{ color: 'var(--semantic-emerald)' }}>
            {statusMsg}
          </p>
        )}

        {loading ? (
          <ConsoleSkeleton variant="form" />
        ) : (
          <>
            {editingMethod && (
              <form
                onSubmit={handleSaveConfig}
                className="rounded-xl border border-[var(--border-gold-strong)] bg-[var(--surface-elevated)] p-5 space-y-4 text-xs"
              >
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-sm text-[var(--text-primary)]">
                    Configure Protected Receiver: {editingMethod.label_en}
                  </p>
                  <button
                    type="button"
                    disabled={!canSwitchEditingMethod(uploadingQr, saving)}
                    onClick={closeEditor}
                    className="text-[var(--text-muted)] disabled:opacity-50"
                  >
                    {t.common.cancel}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[var(--text-secondary)] mb-1">Account Type</label>
                    <select
                      value={accountType}
                      onChange={(e) => setAccountType(e.target.value as 'MERCHANT' | 'PERSONAL' | 'PAYMENT_GATEWAY_QR' | 'BANK')}
                      className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2"
                    >
                      <option value="MERCHANT">MERCHANT</option>
                      <option value="PERSONAL">PERSONAL</option>
                      <option value="PAYMENT_GATEWAY_QR">PAYMENT_GATEWAY_QR</option>
                      <option value="BANK">BANK</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[var(--text-secondary)] mb-1">
                      Destination Wallet / Account Number (Private — Order-Scoped Only)
                    </label>
                    <input
                      type="text"
                      value={destinationAccount}
                      onChange={(e) => setDestinationAccount(e.target.value)}
                      placeholder="Stored in protected payment_method_secrets"
                      className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 font-tabular"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-[var(--text-secondary)]">
                      Private Receiver QR Image (PNG only, max 5 MB)
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowAdvancedQrPath((prev) => !prev)}
                      className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] underline"
                    >
                      {showAdvancedQrPath ? 'Hide Advanced Recovery Path' : 'Advanced Recovery Path'}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2 items-center">
                    <label className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3.5 py-2 hover:border-[var(--border-gold-strong)] cursor-pointer text-xs shrink-0">
                      <Upload className="w-3.5 h-3.5 text-[var(--accent-gold)]" />
                      <span>{uploadingQr ? 'Uploading...' : qrObjectKey ? 'Replace QR Image' : 'Upload QR Image'}</span>
                      <input
                        type="file"
                        accept="image/png,.png"
                        className="hidden"
                        disabled={uploadingQr || saving}
                        onChange={handleQrUpload}
                      />
                    </label>
                    <span className="text-xs font-tabular text-[var(--text-muted)]">
                      {qrObjectKey ? `Linked: ${qrObjectKey}` : 'No QR image attached'}
                    </span>
                  </div>
                  {qrPreviewUrl && (
                    <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 flex items-center gap-3">
                      <img
                        src={qrPreviewUrl}
                        alt={`QR preview for ${editingMethod.label_en}`}
                        className="h-20 w-20 rounded border border-[var(--border-hairline)] object-contain bg-white p-1"
                      />
                      <div className="text-xs space-y-0.5">
                        <p className="font-medium text-[var(--text-primary)]">Validated Local QR Preview</p>
                        <p className="text-[var(--text-muted)]">
                          Stored privately in msit-private; visible only to eligible unpaid orders after save.
                        </p>
                      </div>
                    </div>
                  )}
                  {showAdvancedQrPath && (
                    <input
                      type="text"
                      value={qrObjectKey}
                      onChange={(e) => setQrObjectKey(e.target.value)}
                      placeholder={`payment-qr/${editingMethod.id}-...`}
                      className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 font-tabular"
                    />
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[var(--text-secondary)] mb-1">Order Payment Instructions (EN)</label>
                    <textarea
                      rows={2}
                      value={instructionsEn}
                      onChange={(e) => setInstructionsEn(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-2.5"
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--text-secondary)] mb-1">Order Payment Instructions (BN)</label>
                    <textarea
                      rows={2}
                      value={instructionsBn}
                      onChange={(e) => setInstructionsBn(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-2.5"
                    />
                  </div>
                </div>
                <label
                  style={{
                    borderColor: 'var(--semantic-amber-border)',
                    backgroundColor: 'var(--semantic-amber-bg)',
                    color: 'var(--semantic-amber)',
                  }}
                  className="flex items-start gap-2 rounded-lg border p-3 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={termsConfirmed}
                    onChange={(e) => setTermsConfirmed(e.target.checked)}
                    className="mt-0.5 accent-[var(--accent-primary)]"
                  />
                  <span>
                    Founder Commercial Gate: I confirm this receiver account complies with provider merchant/commercial terms and is authorized for authenticated order payment instructions.
                  </span>
                </label>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-2 font-medium text-white"
                >
                  {saving ? 'Saving...' : 'Save Receiver Configuration'}
                </button>
              </form>
            )}

            <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-4">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                {isDemoMode
                  ? 'Demo Manual Payment Methods (No real wallets or API keys stored)'
                  : 'Protected Manual Payment Methods Configuration'}
              </h2>
              <div className="space-y-2.5">
                {methods.map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3.5 text-sm"
                  >
                    <div className="space-y-0.5">
                      <p className="font-medium text-[var(--text-primary)]">{m.label_en}</p>
                      <p className="text-xs font-tabular text-[var(--text-muted)]">
                        {m.account_type ?? 'UNSET'} · {m.destination_account ? 'Account configured' : m.qr_object_key ? 'QR configured' : 'Receiver not configured'} ·{' '}
                        {m.founder_terms_confirmed ? 'Terms confirmed' : 'Terms pending'}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        disabled={!canSwitchEditingMethod(uploadingQr, saving)}
                        onClick={() => beginEditMethod(m)}
                        className="rounded border border-[var(--border-hairline)] px-2.5 py-1 text-xs hover:border-[var(--border-gold-strong)] disabled:opacity-50"
                      >
                        Configure
                      </button>
                      <label className="inline-flex items-center gap-1.5 text-xs">
                        <input
                          type="checkbox"
                          checked={m.enabled}
                          onChange={async (e) => {
                            setErrorMsg(null);
                            const res = await repo.adminTogglePaymentMethod(m.id, e.target.checked);
                            if (res.error) setErrorMsg(res.error.message);
                            else await load();
                          }}
                        />
                        <span>Enabled</span>
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {content && (
              <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-2 text-xs">
                <p className="font-tabular font-semibold text-[var(--accent-gold)]">Policy Version: {content.universal_policy_version}</p>
                <p className="text-[var(--text-secondary)]">{content.universal_policy_summary_en}</p>
              </section>
            )}
          </>
        )}
      </PageTransition>
    </AdminLayout>
  );
};

export const AdminAuditPage: React.FC = () => {
  const { repo, session, locale, t } = useApp();
  const [queues, setQueues] = useState<AdminQueuesDTO | null>(null);

  useEffect(() => {
    if (session?.role === 'FOUNDER_ADMIN') {
      repo.adminListQueues().then((r) => r.data && setQueues(r.data));
    }
  }, [repo, session]);

  return (
    <AdminLayout>
      <PageTransition className="space-y-6">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.admin.audit}</h1>
        {!queues ? (
          <ConsoleSkeleton variant="table" rows={6} />
        ) : (
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] divide-y divide-[var(--border-hairline)]">
            {queues.audit_events.map((ev) => (
              <div key={ev.id} className="p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-tabular font-semibold text-[var(--accent-gold)] mr-2">{ev.action}</span>
                  <span className="text-[var(--text-primary)]">{ev.summary}</span>
                </div>
                <span className="font-tabular text-[var(--text-muted)]">{formatDhakaTime(ev.created_at_utc, locale)}</span>
              </div>
            ))}
          </div>
        )}
      </PageTransition>
    </AdminLayout>
  );
};
