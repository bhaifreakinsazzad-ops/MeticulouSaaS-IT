import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { AdminQueuesDTO } from '../../data/repository';
import { formatBDTMinor, formatDhakaTime } from '../../domain/pricing';
import type { ContentSettingsRecord, PaymentMethodConfig } from '../../domain/types';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ConsoleSkeleton } from '../../components/ui/Skeleton';
import { AdminLayout } from './AdminLayout';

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
                  <p className="text-emerald-400">{formatBDTMinor(c.verified_paid_minor, locale)}</p>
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
  const { catalog, locale, t } = useApp();
  return (
    <AdminLayout>
      <PageTransition className="space-y-6">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.admin.catalog}</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Read-only catalog governance view: {catalog?.counts.departments} departments · {catalog?.counts.services}{' '}
            services · {catalog?.counts.addons} add-ons · {catalog?.counts.solutions} solutions.
          </p>
        </div>
        {!catalog ? (
          <ConsoleSkeleton variant="table" rows={6} />
        ) : (
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] divide-y divide-[var(--border-hairline)]">
            {catalog.services.map((s) => (
              <div key={s.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                <div>
                  <span className="font-tabular font-semibold text-[#C6A66D] mr-2">{s.id}</span>
                  <span className="font-medium text-[var(--text-primary)]">{locale === 'bn' ? s.name_bn : s.name_en}</span>
                </div>
                <span className="font-tabular text-[var(--text-muted)]">{s.availability}</span>
              </div>
            ))}
          </div>
        )}
      </PageTransition>
    </AdminLayout>
  );
};

export const AdminPricesPage: React.FC = () => {
  const { catalog, demoRates, locale, t } = useApp();
  return (
    <AdminLayout>
      <PageTransition className="space-y-6">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.admin.prices}</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            145 canonical source rows remain active: false / price_minor: null until backend price release migration.
          </p>
        </div>

        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-[#C6A66D]">Synthetic DEMO Fixtures ({demoRates.length})</h2>
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] divide-y divide-[var(--border-hairline)]">
            {demoRates.map((r) => (
              <div key={r.id} className="p-3.5 flex items-center justify-between text-xs">
                <span className="font-tabular font-semibold text-[var(--text-primary)]">
                  {r.id} ({r.mode})
                </span>
                <span className="font-tabular text-[#C6A66D]">{formatBDTMinor(r.price_minor, locale)}</span>
              </div>
            ))}
          </div>
        </section>

        {catalog && (
          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Inactive Source Core Rates ({catalog.core_rate_options.length})
            </h2>
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] divide-y divide-[var(--border-hairline)] max-h-[420px] overflow-y-auto">
              {catalog.core_rate_options.map((r) => (
                <div key={r.id} className="p-3 flex items-center justify-between text-xs">
                  <span>
                    <span className="font-tabular text-[#C6A66D] mr-2">{r.id}</span>
                    {r.name_en}
                  </span>
                  <span className="font-tabular text-[var(--text-muted)]">
                    {r.source_release_status} · {formatBDTMinor(r.price_minor, locale)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </PageTransition>
    </AdminLayout>
  );
};

export const AdminPlansPage: React.FC = () => {
  const { catalog, demoPlans, locale, t } = useApp();
  return (
    <AdminLayout>
      <PageTransition className="space-y-6">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.admin.plans}</h1>
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] divide-y divide-[var(--border-hairline)]">
          {[...demoPlans, ...(catalog?.managed_plan_tiers ?? [])].map((p) => (
            <div key={p.id} className="p-4 flex items-center justify-between text-xs">
              <div>
                <p className="font-tabular text-[#C6A66D]">{p.id}</p>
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
  const { repo, session, t } = useApp();
  const [settings, setSettings] = useState<ContentSettingsRecord | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (session?.role === 'FOUNDER_ADMIN') {
      repo.getContentSettings().then((r) => r.data && setSettings(r.data));
    }
  }, [repo, session]);

  return (
    <AdminLayout>
      <PageTransition className="space-y-6">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.admin.content}</h1>
        {!settings ? (
          <ConsoleSkeleton variant="form" />
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await repo.adminSaveContent(settings);
              setSaved(true);
            }}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-4 text-sm"
          >
            {saved && <p className="text-xs text-emerald-400">Saved homepage content overrides in demo store.</p>}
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
            <button type="submit" className="rounded-lg bg-[#2459E0] px-5 py-2 text-xs font-medium text-white">
              {t.common.save}
            </button>
          </form>
        )}
      </PageTransition>
    </AdminLayout>
  );
};

export const AdminSettingsPage: React.FC = () => {
  const { repo, session, t } = useApp();
  const [methods, setMethods] = useState<PaymentMethodConfig[]>([]);
  const [content, setContent] = useState<ContentSettingsRecord | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (session?.role === 'FOUNDER_ADMIN') {
      setLoading(true);
      Promise.all([repo.listPaymentMethods(), repo.getContentSettings()]).then(([m, c]) => {
        if (m.data) setMethods(m.data);
        if (c.data) setContent(c.data);
        setLoading(false);
      });
    } else {
      setLoading(false);
    }
  }, [repo, session]);

  return (
    <AdminLayout>
      <PageTransition className="space-y-6">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.admin.settings}</h1>

        {loading ? (
          <ConsoleSkeleton variant="form" />
        ) : (
          <>
            <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-4">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Demo Manual Payment Methods (No real wallets or API keys stored)
              </h2>
              <div className="space-y-2.5">
                {methods.map((m) => (
                  <label
                    key={m.id}
                    className="flex items-center justify-between rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 text-sm"
                  >
                    <span>{m.label_en}</span>
                    <input
                      type="checkbox"
                      checked={m.enabled}
                      onChange={async (e) => {
                        const res = await repo.adminTogglePaymentMethod(m.id, e.target.checked);
                        if (res.data) setMethods(res.data);
                      }}
                    />
                  </label>
                ))}
              </div>
            </section>

            {content && (
              <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-2 text-xs">
                <p className="font-tabular font-semibold text-[#C6A66D]">Policy Version: {content.universal_policy_version}</p>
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
                  <span className="font-tabular font-semibold text-[#C6A66D] mr-2">{ev.action}</span>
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
