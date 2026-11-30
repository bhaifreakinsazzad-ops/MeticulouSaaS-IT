import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBDTMinor, formatDhakaTime } from '../../domain/pricing';
import { canSubmitQuoteRequest } from '../../domain/validation';
import type { ContentSettingsRecord, QuoteRecord } from '../../domain/types';
import { AppLink, useRouter } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ErrorView, LoadingView, StatusLabel } from '../../components/ui/StateViews';

const VALID_FINDER_OBJECTIVES = new Set([
  'LAUNCH_PRESENCE',
  'SCALE_COMMERCE',
  'AUTOMATE_AI',
  'BRAND_CREATIVE',
  'GROWTH_MARKETING',
  'STRATEGY_INTEL',
  'DOCS_PITCH',
]);
const VALID_FINDER_MODES = new Set(['ONE_TIME', 'MANAGED', 'EITHER']);
const VALID_FINDER_COMPLEXITY = new Set(['STARTER', 'STANDARD', 'ENTERPRISE']);
const VALID_SCOPE_TRACKS = new Set(['ENGINEERING', 'CREATIVE', 'GROWTH', 'DOCUMENTATION']);
const GUEST_QUOTE_DRAFT_KEY = 'msit_guest_quote_draft_v1';
const GUEST_DRAFT_TTL_MS = 30 * 60 * 1000;

interface GuestQuoteDraft {
  briefNotes?: string;
  scopeTrack?: 'ENGINEERING' | 'CREATIVE' | 'GROWTH' | 'DOCUMENTATION';
  scopeFocus?: string;
  updatedAt?: number;
}

function readGuestQuoteDraft(): GuestQuoteDraft | null {
  try {
    const raw = sessionStorage.getItem(GUEST_QUOTE_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GuestQuoteDraft;
    if (typeof parsed.updatedAt === 'number' && Date.now() - parsed.updatedAt > GUEST_DRAFT_TTL_MS) {
      sessionStorage.removeItem(GUEST_QUOTE_DRAFT_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export const QuoteNewPage: React.FC = () => {
  const { cart, catalog, session, repo, locale, t, clearCart, isOnline, isDemoMode, toast } = useApp();
  const { navigate, search } = useRouter();
  const params = new URLSearchParams(search);
  const rawObjective = params.get('objective') ?? '';
  const rawMode = params.get('mode') ?? '';
  const rawComplexity = params.get('complexity') ?? '';
  const rawServiceId = params.get('service') ?? '';

  const finderObjective = VALID_FINDER_OBJECTIVES.has(rawObjective) ? rawObjective : '';
  const finderMode = VALID_FINDER_MODES.has(rawMode) ? rawMode : '';
  const finderComplexity = VALID_FINDER_COMPLEXITY.has(rawComplexity) ? rawComplexity : '';
  const recommendedService = catalog?.services.find((s) => s.id === rawServiceId && s.publication !== 'ARCHIVED');
  const finderServiceId = recommendedService ? recommendedService.id : '';

  const initialTrack: 'ENGINEERING' | 'CREATIVE' | 'GROWTH' | 'DOCUMENTATION' =
    finderObjective === 'BRAND_CREATIVE'
      ? 'CREATIVE'
      : finderObjective === 'GROWTH_MARKETING' || finderObjective === 'STRATEGY_INTEL'
        ? 'GROWTH'
        : finderObjective === 'DOCS_PITCH'
          ? 'DOCUMENTATION'
          : 'ENGINEERING';

  const [initialDraft] = useState<GuestQuoteDraft | null>(() => readGuestQuoteDraft());
  const [briefNotes, setBriefNotes] = useState(() =>
    typeof initialDraft?.briefNotes === 'string' ? initialDraft.briefNotes : '',
  );
  const [scopeTrack, setScopeTrack] = useState<'ENGINEERING' | 'CREATIVE' | 'GROWTH' | 'DOCUMENTATION'>(() =>
    initialDraft?.scopeTrack && VALID_SCOPE_TRACKS.has(initialDraft.scopeTrack)
      ? initialDraft.scopeTrack
      : initialTrack,
  );
  const [scopeFocus, setScopeFocus] = useState(() =>
    typeof initialDraft?.scopeFocus === 'string' && initialDraft.scopeFocus.trim().length > 0
      ? initialDraft.scopeFocus
      : finderServiceId
        ? `${finderServiceId}${finderComplexity ? ` (${finderComplexity})` : ''}`
        : '',
  );
  const [quotes, setQuotes] = useState<QuoteRecord[]>([]);
  const [content, setContent] = useState<ContentSettingsRecord | null>(null);
  const [consentMap, setConsentMap] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadQuotes = async () => {
    setLoading(true);
    const [qRes, cRes] = await Promise.all([repo.listQuotes(), repo.getContentSettings()]);
    if (qRes.data) setQuotes(qRes.data);
    if (cRes.data) setContent(cRes.data);
    setLoading(false);
  };

  useEffect(() => {
    if (session) {
      loadQuotes();
      try {
        sessionStorage.removeItem(GUEST_QUOTE_DRAFT_KEY);
      } catch {
        // ignore
      }
    } else {
      setLoading(false);
    }
  }, [session?.user_id]);

  useEffect(() => {
    if (!session) {
      try {
        sessionStorage.setItem(
          GUEST_QUOTE_DRAFT_KEY,
          JSON.stringify({
            briefNotes: briefNotes.slice(0, 2000),
            scopeTrack,
            scopeFocus: scopeFocus.slice(0, 200),
            updatedAt: Date.now(),
          }),
        );
      } catch {
        // ignore
      }
    }
  }, [session, briefNotes, scopeTrack, scopeFocus]);

  const canSubmit = canSubmitQuoteRequest({
    submitting,
    isOnline,
    cartLength: cart.length,
    briefNotes,
  });

  const handleClearDraft = () => {
    setBriefNotes('');
    setScopeTrack(initialTrack);
    setScopeFocus(finderServiceId ? `${finderServiceId}${finderComplexity ? ` (${finderComplexity})` : ''}` : '');
    try {
      sessionStorage.removeItem(GUEST_QUOTE_DRAFT_KEY);
    } catch {
      // ignore
    }
  };

  const handleSubmitQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!session) {
      navigate(`/login?redirect=${encodeURIComponent(`/quotes/new${search}`)}`);
      return;
    }
    if (!canSubmit) {
      setErrorMsg(
        locale === 'bn'
          ? 'কার্টে সেবা যোগ করুন অথবা প্রজেক্ট ব্রিফে কমপক্ষে ৫ অক্ষরের বিবরণ লিখুন।'
          : 'Add a service to your cart or provide at least 5 characters in your project brief.',
      );
      return;
    }
    setSubmitting(true);
    const discoveryMeta = [
      finderObjective ? `Objective:${finderObjective}` : '',
      finderMode ? `Mode:${finderMode}` : '',
      finderComplexity ? `Complexity:${finderComplexity}` : '',
      finderServiceId ? `Service:${finderServiceId}` : '',
    ]
      .filter(Boolean)
      .join(' | ');
    const structuredPrefix = `[${scopeTrack}]${scopeFocus.trim() ? ` ${scopeFocus.trim()}` : ''}${discoveryMeta ? ` (${discoveryMeta})` : ''} — `;
    const finalBrief = `${structuredPrefix}${briefNotes.trim() || 'Scoped quote inquiry submitted from storefront.'}`;
    const res = await repo.requestQuote(cart, finalBrief);
    setSubmitting(false);
    if (res.error) {
      setErrorMsg(locale === 'bn' && res.error.messageBn ? res.error.messageBn : res.error.message);
      return;
    }
    toast.success(locale === 'bn' ? 'কোটেশন অনুরোধ জমা হয়েছে।' : 'Quote request submitted.');
    clearCart();
    setBriefNotes('');
    await loadQuotes();
  };

  const activePolicyVersion = content?.universal_policy_version ?? (isDemoMode ? 'MSIT-POLICY-DEMO-v1' : '');

  const handleAcceptOffer = async (qt: QuoteRecord) => {
    setErrorMsg(null);
    if (!activePolicyVersion) {
      setErrorMsg('Active policy version could not be verified. Reload and try again.');
      return;
    }
    if (!consentMap[qt.id]) {
      setErrorMsg(
        locale === 'bn'
          ? 'কোটেশন অফার গ্রহণের আগে নীতিমালা সম্মতিতে টিক দিন।'
          : 'You must acknowledge the universal service policy before accepting this quote.',
      );
      return;
    }
    const res = await repo.acceptQuote(qt.id, {
      policy_accepted: true,
      policy_version: activePolicyVersion,
      expected_offer_version: qt.offer_version ?? 1,
      expected_amount_minor: qt.offered_amount_minor ?? undefined,
      idempotency_key: `qt-accept-${qt.id}-v${qt.offer_version ?? 1}`,
    });
    if (res.error || !res.data) {
      setErrorMsg(locale === 'bn' && res.error?.messageBn ? res.error.messageBn : res.error?.message ?? 'Could not accept quote.');
      return;
    }
    navigate(`/checkout/${res.data.id}`);
  };

  return (
    <PageTransition className="mx-auto max-w-5xl px-4 sm:px-6 py-10 space-y-8">
      <div className="space-y-2">
        <StatusLabel
          bordered
          tone="gold"
          label={locale === 'bn' ? 'নির্ধারিত স্কোপ কোটেশন' : 'Scoped Quote Desk'}
        />
        <h1 className="font-display text-3xl font-semibold text-[var(--text-primary)]">{t.cart.submitQuote}</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          {locale === 'bn'
            ? 'খসড়া বা প্রারম্ভিক (from/quote) সেবাসমূহের জন্য নির্ধারিত স্কোপ কোটেশন অনুরোধ করুন এবং ফাউন্ডারের দেওয়া অফার গ্রহণ করুন।'
            : 'Request a bounded quote for draft or starting-from services, and accept offered quotes into awaiting-payment orders.'}
        </p>
      </div>

      {!session && (
        <div className="rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-6 space-y-3">
          <p className="text-sm font-medium text-[var(--text-primary)]">{t.checkout.signInRequiredTitle}</p>
          <p className="text-xs text-[var(--text-secondary)]">{t.checkout.signInRequiredDesc}</p>
          <AppLink
            to={`/login?redirect=${encodeURIComponent(`/quotes/new${search}`)}`}
            className="inline-flex rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-2 text-xs font-medium text-white"
          >
            {t.checkout.goToLogin}
          </AppLink>
        </div>
      )}

      {recommendedService && (
        <div className="rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] px-5 py-3.5 text-xs flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-semibold text-[var(--accent-gold)] mr-2">
              {locale === 'bn' ? 'ডিসকভারি প্রসঙ্গ:' : 'Discovery Context:'}
            </span>
            <span className="text-[var(--text-primary)] font-medium">
              {recommendedService.id} · {locale === 'bn' ? recommendedService.name_bn : recommendedService.name_en}
            </span>
            {finderMode && <span className="text-[var(--text-muted)] ml-2">({finderMode})</span>}
          </div>
          <AppLink to={`/services/${recommendedService.slug}`} className="text-[var(--accent-primary)] hover:underline">
            {locale === 'bn' ? 'সেবা কনফিগার দেখুন →' : 'Configure Service →'}
          </AppLink>
        </div>
      )}

      {errorMsg && <ErrorView message={errorMsg} />}

      <form
        onSubmit={handleSubmitQuote}
        data-testid="quote-brief-form"
        className="atelier-card rounded-xl p-6 space-y-4"
      >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
            <span className="font-tabular">
              {locale === 'bn' ? `কার্টে আইটেম: ${cart.length}` : `Cart items included: ${cart.length}`}
            </span>
            <AppLink to="/services" className="text-[var(--semantic-blue)] hover:underline whitespace-nowrap">
              {t.cart.browseServices}
            </AppLink>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[var(--text-secondary)] mb-1">
                {locale === 'bn' ? 'প্রজেক্ট বিভাগ' : 'Project Scope Track'}
              </label>
              <select
                value={scopeTrack}
                onChange={(e) => setScopeTrack(e.target.value as 'ENGINEERING' | 'CREATIVE' | 'GROWTH' | 'DOCUMENTATION')}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-[var(--text-primary)]"
              >
                <option value="ENGINEERING">{locale === 'bn' ? 'সফটওয়্যার / ওয়েব / এআই ইঞ্জিনিয়ারিং' : 'Engineering & AI'}</option>
                <option value="CREATIVE">{locale === 'bn' ? 'ব্র্যান্ডিং ও ক্রিয়েটিভ' : 'Branding & Creative'}</option>
                <option value="GROWTH">{locale === 'bn' ? 'মার্কেটিং ও গ্রোথ' : 'Marketing & Growth'}</option>
                <option value="DOCUMENTATION">{locale === 'bn' ? 'পিচ ডেক ও ডকুমেন্টেশন' : 'Docs & Presentations'}</option>
              </select>
            </div>
            <div>
              <label className="block text-[var(--text-secondary)] mb-1">
                {scopeTrack === 'ENGINEERING'
                  ? locale === 'bn'
                    ? 'লক্ষ্য প্ল্যাটফর্ম / ইন্টিগ্রেশন'
                    : 'Target Platform / Integrations'
                  : scopeTrack === 'CREATIVE'
                    ? locale === 'bn'
                      ? 'ডেলিভারেবল ফরম্যাট / ব্র্যান্ড নির্দেশনা'
                      : 'Deliverable Format / Brand Notes'
                    : scopeTrack === 'GROWTH'
                      ? locale === 'bn'
                        ? 'ক্যাম্পেইন লক্ষ্য ও প্ল্যাটফর্ম'
                        : 'Campaign Goal & Channels'
                      : locale === 'bn'
                        ? 'ডকুমেন্টের ধরন ও পৃষ্ঠা/স্লাইড সংখ্যা'
                        : 'Document Purpose & Slide/Page Scope'}
              </label>
              <input
                type="text"
                value={scopeFocus}
                onChange={(e) => setScopeFocus(e.target.value)}
                placeholder={locale === 'bn' ? 'যেমন: ওয়েব অ্যাপ, বাংলা+ইংরেজি, ১৫ স্লাইড' : 'e.g. Web PWA, EN+BN, 15 slides'}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-[var(--text-primary)]"
              />
            </div>
          </div>
          <div>
            <label htmlFor="quote-brief" className="block text-sm font-medium text-[var(--text-primary)] mb-1.5">
              {t.checkout.briefLabel}
            </label>
            <textarea
              id="quote-brief"
              rows={4}
              value={briefNotes}
              onChange={(e) => setBriefNotes(e.target.value)}
              placeholder={t.checkout.briefPlaceholder}
              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 text-sm text-[var(--text-primary)]"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={session ? !canSubmit : false}
              data-testid="quote-submit-btn"
              className="rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50"
            >
              {session
                ? t.cart.submitQuote
                : locale === 'bn'
                  ? 'কোটেশন জমা দিতে লগইন করুন'
                  : 'Sign in to Submit Quote'}
            </button>
            {!session && (briefNotes.trim().length > 0 || scopeFocus.trim().length > 0) && (
              <button
                type="button"
                onClick={handleClearDraft}
                className="rounded-lg border border-[var(--border-hairline)] px-3 py-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {locale === 'bn' ? 'খসড়া মুছুন' : 'Clear draft'}
              </button>
            )}
          </div>
        </form>

      {loading ? (
        <LoadingView />
      ) : (
        session && (
          <section className="space-y-4">
            <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              {locale === 'bn' ? 'আপনার কোটেশনসমূহ' : 'Your Quotes'} ({quotes.length})
            </h2>
            <div className="space-y-3">
              {quotes.map((qt) => {
                const isExpired = new Date(qt.expires_at_utc).getTime() <= Date.now();
                return (
                  <div
                    key={qt.id}
                    data-testid={`customer-quote-${qt.id}`}
                    className="atelier-card rounded-xl p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2.5 text-xs">
                          <span className="font-tabular font-semibold text-[var(--accent-gold)]">
                            {qt.quote_code} {qt.offer_version ? `· v${qt.offer_version}` : ''}
                          </span>
                          <StatusLabel
                            bordered
                            tone={qt.state === 'OFFERED' ? 'gold' : qt.state === 'ACCEPTED' ? 'emerald' : isExpired ? 'rose' : 'neutral'}
                            label={t.quoteStates[qt.state]}
                          />
                        </div>
                        <p className="text-sm font-medium text-[var(--text-primary)]">{qt.brief_notes}</p>
                        {qt.offer_notes && <p className="text-xs text-[var(--text-secondary)]">{qt.offer_notes}</p>}
                        <p className="inline-flex items-center gap-1.5 text-xs font-tabular text-[var(--text-muted)]">
                          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            {locale === 'bn' ? 'মেয়াদ:' : 'Expires:'} {formatDhakaTime(qt.expires_at_utc, locale)}
                          </span>
                        </p>
                      </div>

                      <div className="text-right">
                        <span className="font-tabular text-base font-semibold text-[var(--text-primary)]">
                          {formatBDTMinor(qt.offered_amount_minor, locale)}
                        </span>
                      </div>
                    </div>

                    {qt.state === 'OFFERED' && !isExpired && (
                      <div className="pt-3 border-t border-[var(--border-hairline)] space-y-3">
                        {content && (
                          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 text-xs text-[var(--text-secondary)] space-y-1">
                            <p className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                              <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-gold)]" aria-hidden="true" />
                              <span>{activePolicyVersion}</span>
                            </p>
                            <p>{locale === 'bn' ? content.universal_policy_summary_bn : content.universal_policy_summary_en}</p>
                          </div>
                        )}
                        <label className="flex items-start gap-2.5 cursor-pointer text-xs text-[var(--text-primary)]">
                          <input
                            type="checkbox"
                            data-testid={`quote-consent-${qt.id}`}
                            checked={Boolean(consentMap[qt.id])}
                            onChange={(e) => setConsentMap({ ...consentMap, [qt.id]: e.target.checked })}
                            className="mt-0.5 h-4 w-4 accent-[var(--accent-primary)]"
                          />
                          <span>{t.checkout.policyConsentLabel}</span>
                        </label>
                        <button
                          type="button"
                          data-testid={`accept-quote-${qt.id}`}
                          disabled={!isOnline || !consentMap[qt.id]}
                          onClick={() => handleAcceptOffer(qt)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{locale === 'bn' ? 'অফার গ্রহণ ও পেমেন্ট' : 'Accept & Checkout'}</span>
                        </button>
                      </div>
                    )}

                    {qt.state === 'OFFERED' && isExpired && (
                      <p className="text-xs font-medium" style={{ color: 'var(--semantic-rose)' }}>
                        {locale === 'bn' ? 'এই কোটেশনটির মেয়াদ উত্তীর্ণ হয়েছে।' : 'This quote offer has expired.'}
                      </p>
                    )}

                    {qt.state === 'ACCEPTED' && qt.accepted_order_id && (
                      <AppLink
                        to={`/app/orders/${qt.accepted_order_id}`}
                        className="inline-flex text-xs font-medium text-[var(--semantic-blue)] hover:underline"
                      >
                        {t.checkout.goToWorkspaceOrder} →
                      </AppLink>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )
      )}
    </PageTransition>
  );
};
