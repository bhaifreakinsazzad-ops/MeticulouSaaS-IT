import React, { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBDTMinor, formatDhakaTime } from '../../domain/pricing';
import type { BusinessAssetRecord, BusinessProductRecord, BusinessProfileRecord } from '../../domain/types';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ConsoleSkeleton } from '../../components/ui/Skeleton';
import { ErrorView } from '../../components/ui/StateViews';
import { WorkspaceLayout } from './WorkspaceLayout';

export const BusinessProfilePage: React.FC = () => {
  const { repo, session, locale, t } = useApp();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<BusinessProfileRecord | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    repo.getBusinessProfile().then((res) => {
      if (res.data) setProfile(res.data);
      if (res.error) setErrorMsg(res.error.message);
      setLoading(false);
    });
  }, [repo, session]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSavedNotice(null);
    setErrorMsg(null);
    const res = await repo.updateBusinessProfile({
      business_name: profile.business_name,
      industry: profile.industry,
      short_description: profile.short_description,
      contact_email_placeholder: profile.contact_email_placeholder,
      contact_phone_placeholder: profile.contact_phone_placeholder,
      brand_primary_hex: profile.brand_primary_hex,
      brand_accent_hex: profile.brand_accent_hex,
      logo_preview_data_url: profile.logo_preview_data_url,
    });
    if (res.error || !res.data) {
      setErrorMsg(res.error?.message ?? 'Save failed.');
      return;
    }
    setProfile(res.data);
    setSavedNotice(locale === 'bn' ? 'ব্যবসার প্রোফাইল সংরক্ষিত হয়েছে (ডেমো মেমোরি)।' : 'Business profile updated in demo session.');
  };

  const handleLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f || !profile) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setProfile({ ...profile, logo_preview_data_url: reader.result });
      }
    };
    reader.readAsDataURL(f);
  };

  return (
    <WorkspaceLayout>
      {loading || !profile ? (
        <ConsoleSkeleton variant="form" />
      ) : (
        <PageTransition className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-6">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.workspace.business}</h1>
            <p className="text-xs text-[var(--text-muted)]">
              {locale === 'bn'
                ? 'গ্রাহক প্রতি ১টি ব্যবসা প্রোফাইল (সিন্থেটিক ডেমো মেটাডাটা)।'
                : 'Single business per customer account (synthetic demo metadata).'}
            </p>
          </div>

          {errorMsg && <ErrorView message={errorMsg} />}
          {savedNotice && <p className="text-xs font-medium text-emerald-400">{savedNotice}</p>}

          <form onSubmit={handleSave} className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">
                  {locale === 'bn' ? 'ব্যবসার নাম' : 'Business Name'}
                </label>
                <input
                  type="text"
                  required
                  value={profile.business_name}
                  onChange={(e) => setProfile({ ...profile, business_name: e.target.value })}
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">
                  {locale === 'bn' ? 'খাত / ইন্ডাস্ট্রি' : 'Industry'}
                </label>
                <input
                  type="text"
                  value={profile.industry}
                  onChange={(e) => setProfile({ ...profile, industry: e.target.value })}
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                {locale === 'bn' ? 'সংক্ষিপ্ত বিবরণ' : 'Short Description'}
              </label>
              <textarea
                rows={3}
                value={profile.short_description}
                onChange={(e) => setProfile({ ...profile, short_description: e.target.value })}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">Accent Color</label>
                <input
                  type="color"
                  value={profile.brand_accent_hex}
                  onChange={(e) => setProfile({ ...profile, brand_accent_hex: e.target.value })}
                  className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-1"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">Local Logo Preview</label>
                <input type="file" accept="image/*" onChange={handleLogoFile} className="w-full text-xs" />
              </div>
            </div>

            <button
              type="submit"
              className="rounded-lg bg-[#2459E0] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1D49BD]"
            >
              {t.common.save}
            </button>
          </form>
        </PageTransition>
      )}
    </WorkspaceLayout>
  );
};

export const BusinessProductsPage: React.FC = () => {
  const { repo, session, locale, t } = useApp();
  const [products, setProducts] = useState<BusinessProductRecord[]>([]);
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [priceMajor, setPriceMajor] = useState('500');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const res = await repo.listProducts();
    if (res.data) setProducts(res.data);
    setLoading(false);
  };

  useEffect(() => {
    if (session) load();
  }, [session]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !sku.trim()) return;
    await repo.saveProduct({
      id: `prod-${Date.now().toString(36)}`,
      name: name.trim(),
      sku: sku.trim(),
      price_minor: Math.max(100, Math.round((Number(priceMajor) || 500) * 100)),
      currency: 'BDT',
      short_note: 'Synthetic demo product record.',
    });
    setName('');
    setSku('');
    await load();
  };

  return (
    <WorkspaceLayout>
      {loading ? (
        <ConsoleSkeleton variant="list" rows={3} />
      ) : (
        <PageTransition className="space-y-6">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-4">
            <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.workspace.products}</h1>
            <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={locale === 'bn' ? 'পণ্যের নাম (ডেমো)' : 'Demo Product Name'}
                className="sm:col-span-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2"
              />
              <input
                type="text"
                required
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="SKU"
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 font-tabular"
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  value={priceMajor}
                  onChange={(e) => setPriceMajor(e.target.value)}
                  aria-label="Price BDT"
                  className="w-24 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-2.5 py-2 font-tabular"
                />
                <button type="submit" className="rounded-lg bg-[#2459E0] px-3 py-2 text-white">
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </form>
          </div>

          <div className="space-y-3">
            {products.map((p) => (
              <div
                key={p.id}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-4 flex items-center justify-between gap-3"
              >
                <div>
                  <p className="font-tabular text-xs text-[#C6A66D]">{p.sku}</p>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">{p.name}</p>
                </div>
                <div className="flex items-center gap-4">
                  <span className="font-tabular text-sm text-[var(--text-secondary)]">
                    {formatBDTMinor(p.price_minor, locale)}
                  </span>
                  <button
                    type="button"
                    aria-label={`Delete ${p.name}`}
                    onClick={async () => {
                      await repo.deleteProduct(p.id);
                      await load();
                    }}
                    className="text-rose-400 hover:text-rose-300"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </PageTransition>
      )}
    </WorkspaceLayout>
  );
};

export const BusinessAssetsPage: React.FC = () => {
  const { repo, session, locale, t } = useApp();
  const [assets, setAssets] = useState<BusinessAssetRecord[]>([]);
  const [category, setCategory] = useState<BusinessAssetRecord['category']>('LOGO');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const res = await repo.listAssets();
    if (res.data) setAssets(res.data);
    setLoading(false);
  };

  useEffect(() => {
    if (session) load();
  }, [session]);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await repo.saveAssetMetadata({
      file_name: file.name,
      mime_type: file.type || 'application/octet-stream',
      size_kb: Math.max(1, Math.round(file.size / 1024)),
      category,
    });
    await load();
  };

  return (
    <WorkspaceLayout>
      {loading ? (
        <ConsoleSkeleton variant="list" rows={3} />
      ) : (
        <PageTransition className="space-y-6">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-4">
            <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.workspace.assets}</h1>
            <p className="text-xs text-[var(--text-secondary)]">
              {locale === 'bn'
                ? 'ডেমো মোডে শুধুমাত্র ফাইলের মেটাডাটা সংরক্ষিত হয়। প্রোডাকশনে প্রাইভেট অবজেক্ট স্টোরেজ ব্যবহৃত হবে।'
                : 'Demo mode stores local asset metadata only; production uploads stream to private bucket storage.'}
            </p>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as BusinessAssetRecord['category'])}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2"
              >
                <option value="LOGO">LOGO</option>
                <option value="PRODUCT_PHOTO">PRODUCT_PHOTO</option>
                <option value="BRIEF_DOC">BRIEF_DOC</option>
                <option value="OTHER">OTHER</option>
              </select>
              <input type="file" onChange={handleFile} className="text-xs" />
            </div>
          </div>

          <div className="space-y-3">
            {assets.map((a) => (
              <div
                key={a.id}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-4 flex items-center justify-between text-sm"
              >
                <div>
                  <p className="font-medium text-[var(--text-primary)]">{a.file_name}</p>
                  <p className="text-xs font-tabular text-[var(--text-muted)]">
                    {a.category} · {a.size_kb} KB · {formatDhakaTime(a.uploaded_at_utc, locale)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </PageTransition>
      )}
    </WorkspaceLayout>
  );
};
