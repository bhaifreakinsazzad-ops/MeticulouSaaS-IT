import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { BusinessAssetRecord, BusinessProductRecord, EngagementRequirementRecord, EngagementRequirementStatus, OrderRecord } from '../../domain/types';
import { AppLink } from '../../router';
import { StatusLabel } from '../../components/ui/StateViews';

const LABELS: Record<EngagementRequirementStatus, { en: string; bn: string }> = {
  NOT_REQUIRED: { en: 'OPTIONAL', bn: 'ঐচ্ছিক' },
  REQUIRED: { en: 'REQUIRED', bn: 'আবশ্যক' },
  SUBMITTED: { en: 'SUBMITTED', bn: 'জমাকৃত' },
  REVIEW_PENDING: { en: 'REVIEW PENDING', bn: 'পর্যালোচনাধীন' },
  APPROVED: { en: 'APPROVED', bn: 'অনুমোদিত' },
  REJECTED: { en: 'REVISION NEEDED', bn: 'সংশোধন প্রয়োজন' },
  COMPLETED: { en: 'COMPLETED', bn: 'সম্পন্ন' },
  BLOCKED: { en: 'BLOCKED', bn: 'ব্লকড' },
};

const field = 'w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]';

function RequirementCard({ req, assets, products, readOnly, choicesReady, onSaved }: {
  req: EngagementRequirementRecord; assets: BusinessAssetRecord[]; products: BusinessProductRecord[];
  readOnly: boolean; choicesReady: boolean; onSaved: () => Promise<void>;
}) {
  const { repo, locale, isOnline, toast } = useApp();
  const bn = locale === 'bn';
  const [note, setNote] = useState(req.submission_note ?? '');
  const [assetId, setAssetId] = useState(req.linked_asset_id ?? '');
  const [productIds, setProductIds] = useState(req.linked_product_ids ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const editable = !readOnly && req.status !== 'COMPLETED' && req.status !== 'NOT_REQUIRED';
  const canSubmit = editable && isOnline && choicesReady && !busy &&
    (note.trim().length >= 3 || Boolean(assetId) || productIds.length > 0);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError('');
    try {
      const result = await repo.submitEngagementRequirement({
        requirement_id: req.id, submission_note: note.trim(), linked_asset_id: assetId || null,
        linked_product_ids: productIds,
      });
      if (result.error || !result.data) {
        setError((bn ? result.error?.messageBn : undefined) ?? result.error?.message ?? (bn ? 'জমা দেওয়া যায়নি।' : 'Submission failed.'));
        return;
      }
      toast.success(bn ? 'তথ্য জমা হয়েছে।' : 'Requirement submitted.');
      await onSaved();
    } catch {
      setError(bn ? 'সংযোগ ব্যর্থ। আবার চেষ্টা করুন।' : 'Connection failed. Please retry.');
    } finally { setBusy(false); }
  }
  return (
    <article data-testid={`order-req-${req.requirement_key}`} className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-4 space-y-3">
      <div className="flex flex-wrap justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">{bn ? req.title_bn : req.title_en}</h3>
        <StatusLabel bordered tone={req.status === 'APPROVED' || req.status === 'COMPLETED' ? 'emerald' : req.status === 'REJECTED' || req.status === 'BLOCKED' ? 'rose' : req.status === 'REVIEW_PENDING' || req.status === 'SUBMITTED' ? 'blue' : 'gold'} label={LABELS[req.status][locale]} />
      </div>
      <p className="text-xs text-[var(--text-secondary)]">{bn ? req.guidance_bn : req.guidance_en}</p>
      <p className="text-xs text-[var(--text-muted)]">{req.required ? (bn ? 'আবশ্যক' : 'Required') : (bn ? 'ঐচ্ছিক' : 'Optional')}</p>
      {req.review_note && <p className="text-xs text-[var(--text-secondary)]">{bn ? 'রিভিউ: ' : 'Review: '}{req.review_note}</p>}
      {editable ? <form onSubmit={submit} className="space-y-3">
        <label className="block space-y-1 text-xs text-[var(--text-secondary)]">
          <span>{bn ? 'প্রয়োজনীয় তথ্য বা নোট' : 'Required information or note'}</span>
          <input data-testid={`req-note-${req.requirement_key}`} value={note} onChange={e => setNote(e.target.value)} maxLength={2000} className={field} />
        </label>
        <p className="text-xs text-[var(--text-muted)]">{bn ? 'পাসওয়ার্ড, OTP বা গোপন API key দেবেন না।' : 'Do not include passwords, OTPs or private API keys.'}</p>
        <label className="block space-y-1 text-xs text-[var(--text-secondary)]">
          <span>{bn ? 'বিদ্যমান অ্যাসেট সংযুক্ত করুন' : 'Link an existing asset'}</span>
          <select value={assetId} onChange={e => setAssetId(e.target.value)} className={field} disabled={!choicesReady}>
            <option value="">{bn ? 'কোনো অ্যাসেট নয়' : 'No asset'}</option>
            {assets.map(a => <option key={a.id} value={a.id}>{a.file_name}</option>)}
          </select>
        </label>
        {req.category === 'PRODUCT_SKU' && <fieldset className="space-y-2">
          <legend className="text-xs text-[var(--text-secondary)]">{bn ? 'প্রাসঙ্গিক পণ্য নির্বাচন করুন' : 'Select relevant products'}</legend>
          {products.map(p => <label key={p.id} className="flex gap-2 items-center text-sm text-[var(--text-primary)]">
            <input type="checkbox" checked={productIds.includes(p.id)} disabled={!choicesReady || (!productIds.includes(p.id) && productIds.length >= 25)} onChange={e => setProductIds(prev => e.target.checked ? [...prev, p.id] : prev.filter(id => id !== p.id))} />{p.name} · {p.sku}
          </label>)}
          {products.length === 0 && <p className="text-xs text-[var(--text-muted)]">{bn ? 'পণ্য যোগ করুন।' : 'Add products in your workspace.'}</p>}
        </fieldset>}
        {error && <p role="alert" className="text-sm text-[var(--semantic-rose)]">{error}</p>}
        <button type="submit" data-testid={`req-submit-${req.requirement_key}`} disabled={!canSubmit} className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-medium text-white disabled:opacity-50">
          {busy ? (bn ? 'জমা হচ্ছে...' : 'Submitting...') : (bn ? 'পর্যালোচনার জন্য জমা দিন' : 'Submit for review')}
        </button>
      </form> : req.submission_note && <p className="text-sm text-[var(--text-secondary)]">{req.submission_note}</p>}
    </article>
  );
}

export function OrderRequirements({ order, onSaved }: { order: OrderRecord; onSaved: () => Promise<void> }) {
  const { repo, session, locale } = useApp();
  const bn = locale === 'bn';
  const [assets, setAssets] = useState<BusinessAssetRecord[]>([]);
  const [products, setProducts] = useState<BusinessProductRecord[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setState('loading');
    setAssets([]); setProducts([]);
    Promise.all([repo.listAssets(), repo.listProducts()]).then(([a, p]) => {
      if (!current) return;
      if (a.error || p.error || !a.data || !p.data) { setState('error'); return; }
      setAssets(a.data); setProducts(p.data); setState('ready');
    }).catch(() => { if (current) setState('error'); });
    return () => { current = false; };
  }, [repo, session?.user_id, order.id, attempt]);
  if (!session || order.owner_id !== session.user_id) return null;
  const reqs = order.requirements;
  const readOnly = order.state === 'COMPLETED' || order.state === 'CANCELLED';
  const context = order.commercial_context;
  return <section data-testid="order-requirements-section" className="atelier-card rounded-xl p-4 sm:p-6 space-y-4">
    <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">{bn ? 'প্রজেক্টের প্রয়োজনীয় তথ্য' : 'Project onboarding requirements'}</h2>
    <p className="text-sm text-[var(--text-secondary)]">{bn ? 'এই অর্ডারের জন্য প্রাসঙ্গিক তথ্য জমা দিন। জমা ও অনুমোদন আলাদা ধাপ।' : 'Submit the inputs for this order. Submission and approval are separate steps.'}</p>
    {context && Object.keys(context).length > 0 && <div data-testid="order-commercial-context" className="rounded-lg border border-[var(--border-hairline)] p-3 text-xs text-[var(--text-secondary)]">
      {bn ? 'নির্বাচিত সেবা: ' : 'Selected scope: '}{[context.service_id, context.rate_id, context.solution_id, context.plan_id].filter(Boolean).join(' · ') || (bn ? 'কাস্টম স্কোপ' : 'Custom scope')}
    </div>}
    <div className="flex flex-wrap gap-3 text-xs font-medium text-[var(--accent-gold)]"><AppLink to="/app/business">{bn ? 'বিজনেস প্রোফাইল' : 'Business profile'}</AppLink><AppLink to="/app/assets">{bn ? 'অ্যাসেট যোগ করুন' : 'Add assets'}</AppLink><AppLink to="/app/products">{bn ? 'পণ্য পরিচালনা' : 'Manage products'}</AppLink></div>
    {state === 'loading' && <p role="status" className="text-xs text-[var(--text-muted)]">{bn ? 'অ্যাসেট লোড হচ্ছে...' : 'Loading reusable assets...'}</p>}
    {state === 'error' && <div role="alert" className="text-sm text-[var(--text-secondary)]">{bn ? 'অ্যাসেট লোড করা যায়নি।' : 'Could not load reusable assets.'} <button type="button" className="underline" onClick={() => setAttempt(n => n + 1)}>{bn ? 'আবার চেষ্টা করুন' : 'Retry'}</button></div>}
    {!reqs?.length ? <p className="text-sm text-[var(--text-muted)]">{bn ? 'এই অর্ডারের প্রয়োজনীয় তথ্য এখনো পাওয়া যায়নি। প্রয়োজনে সাপোর্টে যোগাযোগ করুন।' : 'No requirements are available for this order yet. Contact support if needed.'} <AppLink to="/app/support" className="underline">{bn ? 'সাপোর্ট' : 'Support'}</AppLink></p> : reqs.map(req => <RequirementCard key={req.id + ':' + req.updated_at_utc} req={req} assets={assets} products={products} readOnly={readOnly} choicesReady={state === 'ready'} onSaved={onSaved} />)}
  </section>;
}
