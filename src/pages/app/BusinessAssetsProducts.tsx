import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBDTMinor, formatDhakaTime } from '../../domain/pricing';
import { parseDecimalBDTToMinor, validatePrivateUploadFile } from '../../domain/validation';
import type { BusinessAssetRecord, BusinessProductRecord, BusinessProfileRecord } from '../../domain/types';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ConsoleSkeleton } from '../../components/ui/Skeleton';
import { ErrorView, StatusLabel } from '../../components/ui/StateViews';
import { WorkspaceLayout } from './WorkspaceLayout';

export const BusinessProfilePage: React.FC = () => {
  const { repo, session, locale, t, isDemoMode, toast } = useApp();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [profile, setProfile] = useState<BusinessProfileRecord | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const seqRef = useRef(0);

  const loadProfile = useCallback(async () => {
    if (!session) return;
    const seq = ++seqRef.current;
    setLoading(true);
    setErrorMsg(null);
    const res = await repo.getBusinessProfile();
    if (seqRef.current !== seq) return;
    if (res.data) setProfile(res.data);
    if (res.error) setErrorMsg(locale === 'bn' && res.error.messageBn ? res.error.messageBn : res.error.message);
    setLoading(false);
  }, [repo, session, locale]);

  useEffect(() => {
    setProfile(null);
    setSavedNotice(null);
    setErrorMsg(null);
    if (session) {
      loadProfile();
    } else {
      setLoading(false);
    }
  }, [session?.user_id, loadProfile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSavedNotice(null);
    setErrorMsg(null);
    setSaving(true);
    const res = await repo.updateBusinessProfile({
      business_name: profile.business_name,
      industry: profile.industry,
      short_description: profile.short_description,
      contact_email_placeholder: profile.contact_email_placeholder,
      contact_phone_placeholder: profile.contact_phone_placeholder,
      brand_primary_hex: profile.brand_primary_hex,
      brand_accent_hex: profile.brand_accent_hex,
      logo_preview_data_url: isDemoMode ? profile.logo_preview_data_url : undefined,
    });
    setSaving(false);
    if (res.error || !res.data) {
      const msg = res.error?.message ?? 'Save failed.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }
    setProfile(res.data);
    const notice =
      locale === 'bn'
        ? isDemoMode
          ? 'ব্যবসার প্রোফাইল সংরক্ষিত হয়েছে (ডেমো মেমোরি)।'
          : 'ব্যবসার প্রোফাইল সফলভাবে সংরক্ষিত হয়েছে।'
        : isDemoMode
          ? 'Business profile updated in demo session.'
          : 'Business profile saved.';
    setSavedNotice(notice);
    toast.success(notice);
  };

  const handleLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f || !profile) return;
    const validation = validatePrivateUploadFile(f, 'ASSET');
    if (!validation.ok) {
      const msg = locale === 'bn' ? validation.errorBn : validation.error;
      setErrorMsg(msg);
      toast.error(msg);
      e.target.value = '';
      return;
    }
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
      {loading ? (
        <ConsoleSkeleton variant="form" />
      ) : !profile ? (
        <ErrorView
          message={errorMsg ?? (locale === 'bn' ? 'ব্যবসার প্রোফাইল লোড করা যায়নি।' : 'Could not load business profile.')}
          action={
            <button
              type="button"
              onClick={loadProfile}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-2 text-xs font-medium text-white"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{locale === 'bn' ? 'পুনরায় লোড' : 'Retry'}</span>
            </button>
          }
        />
      ) : (
        <PageTransition className="atelier-card rounded-xl p-6 space-y-6">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.workspace.business}</h1>
            <p className="text-xs text-[var(--text-muted)]">
              {locale === 'bn'
                ? 'গ্রাহক প্রতি ১টি ব্যবসা প্রোফাইল (একক-ব্যবসা ওয়ার্কস্পেস)।'
                : 'Single business per customer account (strictly isolated workspace).'}
            </p>
          </div>

          {errorMsg && <ErrorView message={errorMsg} />}
          {savedNotice && (
            <p className="text-xs font-medium" style={{ color: 'var(--semantic-emerald)' }}>
              {savedNotice}
            </p>
          )}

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
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-[var(--text-primary)]"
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
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-[var(--text-primary)]"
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
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 text-[var(--text-primary)]"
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
              {isDemoMode && (
                <div>
                  <label className="block text-xs text-[var(--text-secondary)] mb-1">Local Logo Preview</label>
                  <input type="file" accept=".png,.jpg,.jpeg,.webp" onChange={handleLogoFile} className="w-full text-xs text-[var(--text-secondary)]" />
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50"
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
  const { repo, session, locale, t, isDemoMode, toast } = useApp();
  const [products, setProducts] = useState<BusinessProductRecord[]>([]);
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [priceMajor, setPriceMajor] = useState('500.00');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const seqRef = useRef(0);

  const load = useCallback(async () => {
    if (!session) return;
    const seq = ++seqRef.current;
    setLoading(true);
    setErrorMsg(null);
    const res = await repo.listProducts();
    if (seqRef.current !== seq) return;
    if (res.data) setProducts(res.data);
    if (res.error) setErrorMsg(locale === 'bn' && res.error.messageBn ? res.error.messageBn : res.error.message);
    setLoading(false);
  }, [repo, session, locale]);

  useEffect(() => {
    setProducts([]);
    setErrorMsg(null);
    if (session) load();
    else setLoading(false);
  }, [session?.user_id, load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!name.trim() || !sku.trim()) return;
    const parsed = parseDecimalBDTToMinor(priceMajor);
    if (!parsed.ok) {
      setErrorMsg(locale === 'bn' ? parsed.errorBn : parsed.error);
      return;
    }
    const res = await repo.saveProduct({
      id: `prod-${Date.now().toString(36)}`,
      name: name.trim(),
      sku: sku.trim(),
      price_minor: parsed.minor,
      currency: 'BDT',
      short_note: isDemoMode ? 'Synthetic demo product record.' : 'Customer workspace product record.',
    });
    if (res.error) {
      setErrorMsg(res.error.message);
      return;
    }
    setName('');
    setSku('');
    toast.success(locale === 'bn' ? 'পণ্য যোগ করা হয়েছে।' : 'Product saved.');
    await load();
  };

  return (
    <WorkspaceLayout>
      {loading ? (
        <ConsoleSkeleton variant="list" rows={3} />
      ) : (
        <PageTransition className="space-y-6">
          <div className="atelier-card rounded-xl p-6 space-y-4">
            <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.workspace.products}</h1>
            {errorMsg && <ErrorView message={errorMsg} />}
            <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={locale === 'bn' ? 'পণ্যের নাম' : 'Product Name'}
                className="sm:col-span-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-[var(--text-primary)]"
              />
              <input
                type="text"
                required
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="SKU"
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 font-tabular text-[var(--text-primary)]"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={priceMajor}
                  onChange={(e) => setPriceMajor(e.target.value)}
                  aria-label="Price BDT"
                  className="w-28 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-2.5 py-2 font-tabular text-[var(--text-primary)]"
                />
                <button
                  type="submit"
                  aria-label="Add product"
                  className="rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-3 py-2 text-white shrink-0"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </form>
          </div>

          <div className="space-y-3">
            {products.map((p) => (
              <div
                key={p.id}
                className="atelier-card rounded-xl p-4 flex items-center justify-between gap-3"
              >
                <div>
                  <p className="font-tabular text-xs font-semibold text-[var(--accent-gold)]">{p.sku}</p>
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
                    style={{ color: 'var(--semantic-rose)' }}
                    className="rounded-lg p-1.5 hover:bg-[var(--semantic-rose-bg)]"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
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
  const { repo, session, locale, t, isDemoMode, toast } = useApp();
  const [assets, setAssets] = useState<BusinessAssetRecord[]>([]);
  const [category, setCategory] = useState<BusinessAssetRecord['category']>('LOGO');
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const seqRef = useRef(0);

  const load = useCallback(async () => {
    if (!session) return;
    const seq = ++seqRef.current;
    setLoading(true);
    setErrorMsg(null);
    const res = await repo.listAssets();
    if (seqRef.current !== seq) return;
    if (res.data) setAssets(res.data);
    if (res.error) setErrorMsg(locale === 'bn' && res.error.messageBn ? res.error.messageBn : res.error.message);
    setLoading(false);
  }, [repo, session, locale]);

  useEffect(() => {
    setAssets([]);
    setErrorMsg(null);
    if (session) load();
    else setLoading(false);
  }, [session?.user_id, load]);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    const validation = validatePrivateUploadFile(file, 'ASSET');
    if (!validation.ok) {
      setErrorMsg(locale === 'bn' ? validation.errorBn : validation.error);
      e.target.value = '';
      return;
    }
    setUploading(true);
    const res = await repo.uploadBusinessAsset(file, category);
    setUploading(false);
    e.target.value = '';
    if (res.error) {
      setErrorMsg(locale === 'bn' && res.error.messageBn ? res.error.messageBn : res.error.message);
      return;
    }
    toast.success(locale === 'bn' ? 'অ্যাসেট আপলোড সম্পন্ন হয়েছে।' : 'Asset uploaded.');
    await load();
  };

  return (
    <WorkspaceLayout>
      {loading ? (
        <ConsoleSkeleton variant="list" rows={3} />
      ) : (
        <PageTransition className="space-y-6">
          <div className="atelier-card rounded-xl p-6 space-y-4">
            <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{t.workspace.assets}</h1>
            <p className="text-xs text-[var(--text-secondary)]">
              {isDemoMode
                ? locale === 'bn'
                  ? 'ডেমো মোডে বৈধতা যাচাইকৃত ফাইলের মেটাডাটা সংরক্ষিত হয়।'
                  : 'Demo mode validates file types and records synthetic asset metadata.'
                : locale === 'bn'
                  ? 'আপলোডকৃত PNG, JPG, WebP, PDF বা TXT ফাইল প্রাইভেট স্টোরেজে সংরক্ষিত হয় (SVG/HTML/JS নিষিদ্ধ)।'
                  : 'Validated PNG, JPG, WebP, PDF, or TXT files upload to private tenant-scoped storage (SVG/HTML/JS blocked).'}
            </p>
            {errorMsg && <ErrorView message={errorMsg} />}
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as BusinessAssetRecord['category'])}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-[var(--text-primary)]"
              >
                <option value="LOGO">LOGO</option>
                <option value="PRODUCT_PHOTO">PRODUCT_PHOTO</option>
                <option value="BRIEF_DOC">BRIEF_DOC</option>
                <option value="OTHER">OTHER</option>
              </select>
              <input
                type="file"
                disabled={uploading}
                accept=".png,.jpg,.jpeg,.webp,.pdf,.txt"
                onChange={handleFile}
                className="text-xs text-[var(--text-secondary)]"
              />
              {uploading && <StatusLabel bordered tone="gold" label="Uploading..." />}
            </div>
          </div>

          <div className="space-y-3">
            {assets.map((a) => (
              <div
                key={a.id}
                className="atelier-card rounded-xl p-4 flex flex-wrap items-center justify-between gap-2 text-sm"
              >
                <div>
                  <p className="font-medium text-[var(--text-primary)]">{a.file_name}</p>
                  <p className="text-xs font-tabular text-[var(--text-muted)]">
                    {a.category} · {a.size_kb} KB · {formatDhakaTime(a.uploaded_at_utc, locale)}
                    {a.upload_status ? ` · ${a.upload_status}` : ''}
                  </p>
                </div>
                {a.upload_status && <StatusLabel bordered tone="blue" label={a.upload_status} />}
              </div>
            ))}
          </div>
        </PageTransition>
      )}
    </WorkspaceLayout>
  );
};
