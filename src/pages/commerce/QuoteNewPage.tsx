import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Lock, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { trackConversionEvent } from '../../domain/analytics';
import {
  buildQuoteContextUrl,
  parseTrustedQuoteContext,
  toStructuredCommercialContext,
  VALID_SCOPE_TRACKS,
  type DeptBriefId,
  type ScopeTrack,
} from '../../domain/commercialContext';
import { formatBDTMinor, formatDhakaTime } from '../../domain/pricing';
import { canSubmitQuoteRequest } from '../../domain/validation';
import type { ContentSettingsRecord, QuoteRecord } from '../../domain/types';
import { AppLink, useRouter } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ErrorView, LoadingView, StatusLabel } from '../../components/ui/StateViews';

const GUEST_QUOTE_DRAFT_KEY = 'msit_guest_quote_draft_v2';
const LEGACY_GUEST_QUOTE_DRAFT_KEY = 'msit_guest_quote_draft_v1';
const GUEST_DRAFT_TTL_MS = 30 * 60 * 1000;

const DEPT_BRIEF_TEMPLATES: Record<
  DeptBriefId,
  {
    track: ScopeTrack;
    name_en: string;
    name_bn: string;
    prompt_en: string;
    prompt_bn: string;
    focusPlaceholder_en: string;
    focusPlaceholder_bn: string;
  }
> = {
  T: {
    track: 'ENGINEERING',
    name_en: 'T · SaaS & Product Engineering',
    name_bn: 'T · সফটওয়্যার ও SaaS ইঞ্জিনিয়ারিং',
    prompt_en: 'Core user roles, key workflows, required third-party APIs, and launch target date',
    prompt_bn: 'ব্যবহারকারীর ভূমিকা, মূল ওয়ার্কফ্লো, প্রয়োজনীয় API এবং লঞ্চের লক্ষ্যমাত্রা',
    focusPlaceholder_en: 'e.g. Web SaaS MVP, Admin + Customer roles, Bangla + English',
    focusPlaceholder_bn: 'যেমন: ওয়েব SaaS MVP, অ্যাডমিন ও গ্রাহক পোর্টাল',
  },
  A: {
    track: 'ENGINEERING',
    name_en: 'A · Artificial & Synthetic Intelligence',
    name_bn: 'A · এআই ও অটোমেশন',
    prompt_en: 'Channel (WhatsApp/Web/Voice), knowledge base readiness, CRM destination, escalation triggers',
    prompt_bn: 'চ্যানেল (WhatsApp/ওয়েব/ভয়েস), তথ্যভান্ডার, CRM সংযোগ ও হিউম্যান হস্তান্তর নিয়ম',
    focusPlaceholder_en: 'e.g. Support AI Chatbot + Lead CRM Sync (EN + BN)',
    focusPlaceholder_bn: 'যেমন: এআই চ্যাটবট ও লিড সিআরএম পাইপলাইন',
  },
  W: {
    track: 'ENGINEERING',
    name_en: 'W · Web & Digital Commerce',
    name_bn: 'W · ওয়েব ও ডিজিটাল কমার্স',
    prompt_en: 'Number of pages or product SKUs, domain/brand readiness, checkout/booking requirements',
    prompt_bn: 'পৃষ্ঠা বা পণ্যের সংখ্যা, ডোমেইন/ব্র্যান্ড প্রস্তুতি ও অর্ডার/বুকিং প্রয়োজনীয়তা',
    focusPlaceholder_en: 'e.g. LaunchSite storefront, 25 SKUs, custom domain ready',
    focusPlaceholder_bn: 'যেমন: LaunchSite স্টোরফ্রন্ট, ২৫টি পণ্য, ডোমেইন প্রস্তুত',
  },
  S: {
    track: 'GROWTH',
    name_en: 'S · Business Strategy & Intelligence',
    name_bn: 'S · ব্যবসায়িক কৌশল ও অডিট',
    prompt_en: 'Business stage, primary decision bottleneck, target segments, and competitor scope',
    prompt_bn: 'ব্যবসার বর্তমান পর্যায়, মূল সমস্যা, লক্ষ্য গ্রাহক ও প্রতিযোগী বিশ্লেষণ পরিধি',
    focusPlaceholder_en: 'e.g. 90-day BD market entry & unit economics audit',
    focusPlaceholder_bn: 'যেমন: ৯০-দিনের গ্রোথ অডিট ও বাজার বিশ্লেষণ',
  },
  B: {
    track: 'CREATIVE',
    name_en: 'B · Branding & Creative Production',
    name_bn: 'B · ব্র্যান্ডিং ও ক্রিয়েটিভ',
    prompt_en: 'Deliverable count (logo, packaging, ad creatives, video), brand tone, and print/digital formats',
    prompt_bn: 'ডিজাইন সংখ্যা, ব্র্যান্ড টোন, এবং প্রিন্ট/ডিজিটাল ফরম্যাটের প্রয়োজনীয়তা',
    focusPlaceholder_en: 'e.g. Brand identity suite + 10 social ad creatives',
    focusPlaceholder_bn: 'যেমন: লোগো ব্র্যান্ড গাইড ও ১০টি বিজ্ঞাপন ডিজাইন',
  },
  D: {
    track: 'DOCUMENTATION',
    name_en: 'D · Business Docs & Pitch Decks',
    name_bn: 'D · ডকুমেন্টেশন ও পিচ ডেক',
    prompt_en: 'Target audience (investors/enterprise clients/staff), approximate slide/page count, raw data ready?',
    prompt_bn: 'উদ্দিষ্ট পাঠক, আনুমানিক স্লাইড/পৃষ্ঠা সংখ্যা ও তথ্য/কনটেন্ট প্রস্তুতি',
    focusPlaceholder_en: 'e.g. 15-slide Seed Investor Pitch Deck (EN)',
    focusPlaceholder_bn: 'যেমন: ১৫ স্লাইডের ইনভেস্টর পিচ ডেক',
  },
  G: {
    track: 'GROWTH',
    name_en: 'G · Marketing, Sales & Growth',
    name_bn: 'G · মার্কেটিং, সেলস ও গ্রোথ',
    prompt_en: 'Active channels (Meta/Google/SEO), monthly tracking setup status (GA4/Pixel), conversion objective',
    prompt_bn: 'প্ল্যাটফর্ম (Meta/Google/SEO), পিক্সেল/GA4 অবস্থা ও মূল কনভার্সন লক্ষ্য',
    focusPlaceholder_en: 'e.g. GTM + GA4 + Meta Pixel CAPI + 1 launch campaign',
    focusPlaceholder_bn: 'যেমন: GA4/পিক্সেল ট্র্যাকিং ও ক্যাম্পেইন লঞ্চ',
  },
};

interface GuestQuoteDraft {
  version: 2;
  draftId: string;
  ownerId: string | null;
  contextSignature: string;
  contextUrl?: string;
  briefNotes: string;
  scopeTrack: ScopeTrack;
  scopeFocus: string;
  departmentId: DeptBriefId;
  updatedAt: number;
}

function clearStoredDraft(): void {
  try {
    sessionStorage.removeItem(GUEST_QUOTE_DRAFT_KEY);
    sessionStorage.removeItem(LEGACY_GUEST_QUOTE_DRAFT_KEY);
  } catch {
    // ignore
  }
}

function readGuestQuoteDraft(currentUserId: string | null): GuestQuoteDraft | null {
  try {
    sessionStorage.removeItem(LEGACY_GUEST_QUOTE_DRAFT_KEY);
    const raw = sessionStorage.getItem(GUEST_QUOTE_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GuestQuoteDraft>;
    const now = Date.now();
    if (
      parsed.version !== 2 ||
      typeof parsed.updatedAt !== 'number' ||
      !Number.isFinite(parsed.updatedAt) ||
      parsed.updatedAt <= 0 ||
      now - parsed.updatedAt > GUEST_DRAFT_TTL_MS ||
      parsed.updatedAt > now + 60_000
    ) {
      clearStoredDraft();
      return null;
    }

    const ownerId = typeof parsed.ownerId === 'string' && parsed.ownerId.trim() ? parsed.ownerId : null;
    if (ownerId && currentUserId && ownerId !== currentUserId) {
      clearStoredDraft();
      return null;
    }
    if (ownerId && !currentUserId) {
      // Signed-in draft should never leak back into a subsequent anonymous session
      clearStoredDraft();
      return null;
    }

    const departmentId =
      parsed.departmentId && parsed.departmentId in DEPT_BRIEF_TEMPLATES
        ? parsed.departmentId
        : 'T';
    const scopeTrack =
      parsed.scopeTrack && VALID_SCOPE_TRACKS.has(parsed.scopeTrack)
        ? parsed.scopeTrack
        : DEPT_BRIEF_TEMPLATES[departmentId].track;

    return {
      version: 2,
      draftId: typeof parsed.draftId === 'string' && parsed.draftId ? parsed.draftId : `qd-${now.toString(36)}`,
      ownerId,
      contextSignature:
        typeof parsed.contextSignature === 'string' && parsed.contextSignature ? parsed.contextSignature : 'DEFAULT',
      contextUrl: typeof parsed.contextUrl === 'string' && (parsed.contextUrl === '/quotes/new' || parsed.contextUrl.startsWith('/quotes/new?')) && parsed.contextUrl.length <= 2048 ? parsed.contextUrl : undefined,
      briefNotes: typeof parsed.briefNotes === 'string' ? parsed.briefNotes.slice(0, 2000) : '',
      scopeTrack,
      scopeFocus: typeof parsed.scopeFocus === 'string' ? parsed.scopeFocus.slice(0, 200) : '',
      departmentId,
      updatedAt: parsed.updatedAt,
    };
  } catch {
    clearStoredDraft();
    return null;
  }
}

export const QuoteNewPage: React.FC = () => {
  const { session, sessionLoading, catalog, catalogError, locale } = useApp();
  const { search } = useRouter();
  if (sessionLoading || (!catalog && !catalogError)) {
    return <LoadingView label={locale === 'bn' ? 'কোটেশন প্রস্তুত হচ্ছে...' : 'Preparing quote desk...'} />;
  }
  if (!catalog && catalogError) return <ErrorView message={catalogError} />;
  return <QuoteDesk key={JSON.stringify([session?.user_id ?? null, search])} />;
};

const QuoteDesk: React.FC = () => {
  const { cart, catalog, demoRates, session, sessionLoading, repo, locale, t, clearCart, isOnline, isDemoMode, toast } = useApp();
  const { navigate, search } = useRouter();

  const trustedCtx = useMemo(
    () => parseTrustedQuoteContext(search, catalog, demoRates),
    [search, catalog, demoRates],
  );
  const {
    departmentId: derivedDept,
    service: recommendedService,
    rate: recommendedRate,
    addons: recommendedAddons,
    solution: recommendedSolution,
    plan: recommendedPlan,
    objective: finderObjective,
    mode: finderMode,
    complexity: finderComplexity,
    budget: finderBudget,
    timeline: finderTimeline,
    scopeTrack: initialTrack,
    canonicalScopeFocus,
    contextSignature,
    hasExplicitSelection,
  } = trustedCtx;
  const finderServiceId = recommendedService?.id ?? '';

  const [initialDraft] = useState<GuestQuoteDraft | null>(() => readGuestQuoteDraft(session?.user_id ?? null));
  const draftMatchesContext = Boolean(
    initialDraft && (!session || initialDraft.ownerId === session.user_id) &&
      initialDraft.contextSignature === contextSignature,
  );
  // A generated canonical focus is navigation context, not a customer's draft.
  // Legacy v2 records created by passive visits are ignored unless they contain
  // a meaningful user edit. Do not silently adopt a real anonymous brief.
  const hasDraftPayload = Boolean(initialDraft && (
    initialDraft.briefNotes.trim().length > 0 ||
    (initialDraft.contextSignature === contextSignature &&
      initialDraft.scopeFocus.trim() !== canonicalScopeFocus.trim()) ||
    (initialDraft.contextSignature !== contextSignature &&
      (!initialDraft.contextUrl ||
        initialDraft.scopeFocus.trim() !== parseTrustedQuoteContext(initialDraft.contextUrl.split('?')[1] ?? '', catalog, demoRates).canonicalScopeFocus.trim()))
  ));
  const [conflictingDraft, setConflictingDraft] = useState<GuestQuoteDraft | null>(() =>
    initialDraft && hasDraftPayload && !draftMatchesContext ? initialDraft : null,
  );
  const [restoredFromDraft, setRestoredFromDraft] = useState<boolean>(
    Boolean(draftMatchesContext && hasDraftPayload),
  );
  const [draftId] = useState<string>(
    () => initialDraft?.draftId ?? `qd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
  );

  const [departmentId, setDepartmentId] = useState<DeptBriefId>(() =>
    draftMatchesContext && hasDraftPayload && initialDraft?.departmentId && initialDraft.departmentId in DEPT_BRIEF_TEMPLATES
      ? initialDraft.departmentId
      : derivedDept,
  );
  const [briefNotes, setBriefNotes] = useState(() =>
    draftMatchesContext && hasDraftPayload && typeof initialDraft?.briefNotes === 'string' ? initialDraft.briefNotes : '',
  );
  const [scopeTrack, setScopeTrack] = useState<ScopeTrack>(() =>
    draftMatchesContext && hasDraftPayload && initialDraft?.scopeTrack && VALID_SCOPE_TRACKS.has(initialDraft.scopeTrack)
      ? initialDraft.scopeTrack
      : initialTrack,
  );
  const [scopeFocus, setScopeFocus] = useState(() =>
    draftMatchesContext && hasDraftPayload && typeof initialDraft?.scopeFocus === 'string' && initialDraft.scopeFocus.trim().length > 0
      ? initialDraft.scopeFocus
      : canonicalScopeFocus,
  );
  const [quotes, setQuotes] = useState<QuoteRecord[]>([]);
  const [content, setContent] = useState<ContentSettingsRecord | null>(null);
  const [consentMap, setConsentMap] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadSeqRef = useRef(0);

  const loadQuotes = async () => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setLoadError(null);
    const [qRes, cRes] = await Promise.all([repo.listQuotes(), repo.getContentSettings()]);
    if (loadSeqRef.current !== seq) return;
    if (qRes.error || cRes.error) {
      const err = qRes.error ?? cRes.error;
      setLoadError(locale === 'bn' && err?.messageBn ? err.messageBn : err?.message ?? 'Could not load quote history.');
    }
    if (qRes.data) setQuotes(qRes.data);
    if (cRes.data) setContent(cRes.data);
    setLoading(false);
  };

  useEffect(() => {
    trackConversionEvent('quote_started', {
      locale,
      flowKey: finderServiceId || recommendedSolution?.id || recommendedPlan?.id || departmentId,
      props: { department_id: departmentId, has_cart: cart.length > 0 },
    });
  }, [departmentId, finderServiceId, recommendedSolution?.id, recommendedPlan?.id, cart.length, locale]);

  useEffect(() => {
    if (sessionLoading) return;
    if (session) {
      void loadQuotes();
    } else {
      setQuotes([]);
      setLoading(false);
    }
    return () => { loadSeqRef.current += 1; };
  }, [session?.user_id, sessionLoading]);

  // Synchronize fresh route context when no user-typed brief is active
  useEffect(() => {
    if (!conflictingDraft && !restoredFromDraft && briefNotes.trim().length === 0) {
      setDepartmentId(derivedDept);
      setScopeTrack(initialTrack);
      setScopeFocus(canonicalScopeFocus);
    }
  }, [derivedDept, initialTrack, canonicalScopeFocus, conflictingDraft, restoredFromDraft, briefNotes]);

  useEffect(() => {
    if (sessionLoading) return;
    const hasContent = briefNotes.trim().length > 0 || scopeFocus.trim() !== canonicalScopeFocus.trim()
      || departmentId !== derivedDept || scopeTrack !== initialTrack;
    if (conflictingDraft || !catalog) return;
    if (!hasContent) { clearStoredDraft(); return; }
    try {
      sessionStorage.setItem(
        GUEST_QUOTE_DRAFT_KEY,
        JSON.stringify({
          version: 2,
          draftId,
          ownerId: session?.user_id ?? null,
          contextSignature,
          contextUrl: buildQuoteContextUrl({
            dept: !finderServiceId && new URLSearchParams(search).get('dept') === derivedDept ? derivedDept : undefined, service: finderServiceId || undefined, rate: recommendedRate?.id,
            addons: recommendedAddons.map(a => a.id), solution: recommendedSolution?.id, plan: recommendedPlan?.id,
            objective: finderObjective || undefined, mode: finderMode || undefined, complexity: finderComplexity || undefined,
            budget: finderBudget || undefined, timeline: finderTimeline || undefined,
          }),
          briefNotes: briefNotes.slice(0, 2000),
          scopeTrack,
          scopeFocus: scopeFocus.slice(0, 200),
          departmentId,
          updatedAt: Date.now(),
        } satisfies GuestQuoteDraft),
      );
    } catch {
      // ignore
    }
  }, [
    sessionLoading,
    session?.user_id,
    draftId,
    contextSignature,
    briefNotes,
    scopeTrack,
    scopeFocus,
    departmentId,
    conflictingDraft,
    canonicalScopeFocus,
    derivedDept,
    initialTrack,
    catalog,
  ]);

  const canSubmit = canSubmitQuoteRequest({
    submitting: submitting || Boolean(conflictingDraft),
    isOnline,
    cartLength: cart.length,
    briefNotes,
  });

  const handleRestoreConflictingDraft = () => {
    if (!conflictingDraft) return;
    if (conflictingDraft.ownerId && conflictingDraft.ownerId !== session?.user_id) {
      setErrorMsg(locale === 'bn' ? 'এই খসড়াটি বর্তমান অ্যাকাউন্টের নয়।' : 'This draft does not belong to the current account.');
      return;
    }
    if (conflictingDraft.contextSignature !== contextSignature && conflictingDraft.contextUrl) {
      const restored = parseTrustedQuoteContext(conflictingDraft.contextUrl.split('?')[1] ?? '', catalog, demoRates);
      if (restored.contextSignature !== conflictingDraft.contextSignature) {
        setErrorMsg(locale === 'bn' ? 'পুরোনো সেবা নির্বাচন আর বৈধ নয়। বর্তমান নির্বাচন রাখুন।' : 'The saved selection is no longer valid. Keep the current selection.');
        return;
      }
      try {
        sessionStorage.setItem(GUEST_QUOTE_DRAFT_KEY, JSON.stringify({ ...conflictingDraft, ownerId: session?.user_id ?? null }));
      } catch {
        setErrorMsg(locale === 'bn' ? 'খসড়া সংরক্ষণ করা যায়নি।' : 'Draft storage is unavailable.');
        return;
      }
      navigate(conflictingDraft.contextUrl);
      return;
    }
    if (conflictingDraft.contextSignature !== contextSignature) {
      setErrorMsg(locale === 'bn' ? 'পুরোনো নির্বাচন পুনরুদ্ধার করা যাচ্ছে না।' : 'The original selection cannot be safely restored.');
      return;
    }
    setDepartmentId(conflictingDraft.departmentId);
    setScopeTrack(conflictingDraft.scopeTrack);
    setScopeFocus(conflictingDraft.scopeFocus);
    setBriefNotes(conflictingDraft.briefNotes);
    setConflictingDraft(null);
    setRestoredFromDraft(true);
  };

  const handleClearDraft = () => {
    setBriefNotes('');
    setDepartmentId(derivedDept);
    setScopeTrack(initialTrack);
    setScopeFocus(canonicalScopeFocus);
    setConflictingDraft(null);
    setRestoredFromDraft(false);
    clearStoredDraft();
  };

  const handleSubmitQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (conflictingDraft || sessionLoading) return;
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
      `Dept:${departmentId}`,
      finderObjective ? `Objective:${finderObjective}` : '',
      finderMode ? `Mode:${finderMode}` : '',
      finderComplexity ? `Complexity:${finderComplexity}` : '',
      finderBudget && finderBudget !== 'ANY' ? `Budget:${finderBudget}` : '',
      finderTimeline && finderTimeline !== 'ANY' ? `Timeline:${finderTimeline}` : '',
      finderServiceId ? `Service:${finderServiceId}` : '',
      recommendedRate ? `Rate:${recommendedRate.id}` : '',
      recommendedAddons.length > 0 ? `Addons:${recommendedAddons.map((a) => a.id).join(',')}` : '',
      recommendedSolution ? `Solution:${recommendedSolution.id}` : '',
      recommendedPlan ? `Plan:${recommendedPlan.id}` : '',
    ]
      .filter(Boolean)
      .join(' | ');
    const structuredPrefix = `[${scopeTrack}]${scopeFocus.trim() ? ` ${scopeFocus.trim()}` : ''}${discoveryMeta ? ` (${discoveryMeta})` : ''} — `;
    const finalBrief = `${structuredPrefix}${briefNotes.trim() || 'Scoped quote inquiry submitted from storefront.'}`;
    const structuredCtx = toStructuredCommercialContext(trustedCtx, {
      departmentId,
      scopeTrack,
      scopeFocus,
      sourceRoute: '/quotes/new',
    });
    const res = await repo.requestQuote(cart, finalBrief, structuredCtx);
    setSubmitting(false);
    if (res.error) {
      setErrorMsg(locale === 'bn' && res.error.messageBn ? res.error.messageBn : res.error.message);
      return;
    }
    trackConversionEvent('quote_submitted', {
      locale,
      flowKey: finderServiceId || departmentId,
      props: { department_id: departmentId, scope_track: scopeTrack },
    });
    toast.success(locale === 'bn' ? 'কোটেশন অনুরোধ জমা হয়েছে।' : 'Quote request submitted.');
    clearCart();
    setBriefNotes('');
    setRestoredFromDraft(false);
    clearStoredDraft();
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
    trackConversionEvent('quotation_accepted', {
      locale,
      flowKey: qt.id,
      props: { offer_version: qt.offer_version ?? 1 },
    });
    navigate(`/checkout/${res.data.id}`);
  };

  const deptTemplate = DEPT_BRIEF_TEMPLATES[departmentId];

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
            ? '৭টি বিভাগের ডাইনামিক টেমপ্লেট ব্যবহার করে কোটেশন অনুরোধ পাঠান এবং ফাউন্ডার নির্ধারিত মেয়াদের অফার গ্রহণ করুন।'
            : 'Complete a department-tailored brief for draft or starting-from services, then accept offered BDT quotes within founder-specified validity into awaiting-payment orders.'}
        </p>
      </div>

      {/* 5-Stage Quote Lifecycle Bar */}
      <ol className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]" aria-label="Quote lifecycle">
        {[
          { num: '01', en: 'Brief Submitted', bn: 'ব্রিফ জমা' },
          { num: '02', en: 'Founder Offer', bn: 'ফাউন্ডার অফার' },
          { num: '03', en: 'Policy Consent', bn: 'নীতিমালা সম্মতি' },
          { num: '04', en: 'Order Created', bn: 'অর্ডার তৈরি' },
          { num: '05', en: 'Manual Verification', bn: 'পেমেন্ট যাচাই' },
        ].map((step) => (
          <li
            key={step.num}
            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-2.5 py-2 flex items-center gap-2"
          >
            <span className="font-tabular font-semibold text-[var(--accent-gold)]">{step.num}</span>
            <span className="text-[var(--text-secondary)]">{locale === 'bn' ? step.bn : step.en}</span>
          </li>
        ))}
      </ol>

      {!session && (
        <div className="rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-6 space-y-3">
          <p className="text-sm font-medium text-[var(--text-primary)]">{t.checkout.signInRequiredTitle}</p>
          <p className="text-xs text-[var(--text-secondary)]">
            {t.checkout.signInRequiredDesc}{' '}
            <span className="text-[var(--accent-gold)] font-medium">
              {locale === 'bn'
                ? '(আপনার লেখা খসড়া ৩০ মিনিট পর্যন্ত ব্রাউজারে সংরক্ষিত থাকবে)'
                : '(Your guest brief draft is preserved in this tab for 30 minutes across sign-in.)'}
            </span>
          </p>
          <AppLink
            to={`/login?redirect=${encodeURIComponent(`/quotes/new${search}`)}`}
            className="inline-flex rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-2 text-xs font-medium text-white"
          >
            {t.checkout.goToLogin}
          </AppLink>
        </div>
      )}

      {conflictingDraft && (
        <div
          data-testid="quote-draft-conflict"
          className="rounded-xl border border-[var(--semantic-amber-border)] bg-[var(--semantic-amber-bg)] p-4 space-y-3 text-xs"
        >
          <div className="flex items-start gap-2.5 text-[var(--text-primary)]">
            <AlertTriangle className="w-4 h-4 text-[var(--accent-gold)] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold">
                {locale === 'bn'
                  ? 'একটি সংরক্ষিত খসড়া পাওয়া গেছে'
                  : 'A saved draft needs your confirmation'}
              </p>
              <p className="text-[var(--text-secondary)]">
                {locale === 'bn'
                  ? `পূর্বের খসড়া পাওয়া গেছে। এই অ্যাকাউন্টে মূল নির্বাচনসহ খসড়া ফিরিয়ে আনুন অথবা বর্তমান নির্বাচন দিয়ে নতুনভাবে শুরু করুন।`
                  : `A saved draft is available. Restore it to this account and its original selection, or discard it to continue with the current selection.`}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="restore-conflicting-draft"
              onClick={handleRestoreConflictingDraft}
              className="rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-primary-hover)]"
            >
              {locale === 'bn' ? 'পূর্বের খসড়া ফিরিয়ে আনুন' : 'Restore saved draft'}
            </button>
            <button
              type="button"
              data-testid="discard-conflicting-draft"
              onClick={handleClearDraft}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]"
            >
              {locale === 'bn' ? 'বর্তমান নির্বাচন রাখুন' : 'Keep current selection'}
            </button>
          </div>
        </div>
      )}

      {restoredFromDraft && !conflictingDraft && (
        <div
          data-testid="quote-draft-restored"
          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-4 py-2.5 text-xs text-[var(--text-secondary)] flex items-center justify-between gap-2"
        >
          <span>
            {locale === 'bn'
              ? 'পূর্ববর্তী সংরক্ষিত খসড়া (৩০-মিনিট সেশন সুরক্ষা) সফলভাবে পুনরুদ্ধার করা হয়েছে।'
              : 'Saved brief draft restored from this session (30-minute TTL protection).'}
          </span>
        </div>
      )}

      {hasExplicitSelection && (
        <div data-testid="quote-commercial-context" data-objective={finderObjective || undefined} data-service={recommendedService?.id} data-rate={recommendedRate?.id} className="rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] px-5 py-3.5 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-[var(--accent-gold)] mr-1">
              {locale === 'bn' ? 'যাচাইকৃত প্রসঙ্গ:' : 'Verified Context:'}
            </span>
            {recommendedSolution && (
              <span className="text-[var(--text-primary)] font-medium mr-1">
                {recommendedSolution.id} · {locale === 'bn' ? recommendedSolution.name_bn : recommendedSolution.name_en}
              </span>
            )}
            {recommendedPlan && (
              <span className="text-[var(--text-primary)] font-medium mr-1">
                {recommendedPlan.id} · {locale === 'bn' ? recommendedPlan.name_bn : recommendedPlan.name_en}
              </span>
            )}
            {recommendedService && (
              <span className="text-[var(--text-primary)] font-medium">
                {recommendedService.id} · {locale === 'bn' ? recommendedService.name_bn : recommendedService.name_en}
              </span>
            )}
            {recommendedRate && (
              <span className="text-[var(--text-muted)] ml-1 font-tabular">[{recommendedRate.id}]</span>
            )}
            {recommendedAddons.length > 0 && (
              <span className="text-[var(--text-muted)] ml-1 font-tabular">
                [+{recommendedAddons.map((a) => a.id).join(', ')}]
              </span>
            )}
            {finderMode && <span className="text-[var(--text-muted)] ml-1">({finderMode})</span>}
          </div>
          {recommendedService ? (
            <AppLink to={`/services/${recommendedService.slug}`} className="text-[var(--accent-primary)] hover:underline">
              {locale === 'bn' ? 'সেবা কনফিগার দেখুন →' : 'Configure Service →'}
            </AppLink>
          ) : recommendedPlan ? (
            <AppLink to="/plans" className="text-[var(--accent-primary)] hover:underline">
              {locale === 'bn' ? 'প্ল্যান তালিকা দেখুন →' : 'View Managed Plans →'}
            </AppLink>
          ) : (
            <AppLink to="/solutions" className="text-[var(--accent-primary)] hover:underline">
              {locale === 'bn' ? 'সমাধান তালিকা দেখুন →' : 'View Solutions →'}
            </AppLink>
          )}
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

        {/* Dynamic 7-Department Brief Template Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label htmlFor="quote-dept-template" className="block text-[var(--text-secondary)] mb-1">
              {locale === 'bn' ? 'বিভাগভিত্তিক টেমপ্লেট (৭ বিভাগ)' : 'Department Template (7 Depts)'}
            </label>
            <select
              id="quote-dept-template"
              value={departmentId}
              onChange={(e) => {
                const nextDept = e.target.value as DeptBriefId;
                setDepartmentId(nextDept);
                setScopeTrack(DEPT_BRIEF_TEMPLATES[nextDept].track);
              }}
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-[var(--text-primary)]"
            >
              {(Object.keys(DEPT_BRIEF_TEMPLATES) as DeptBriefId[]).map((id) => (
                <option key={id} value={id}>
                  {locale === 'bn' ? DEPT_BRIEF_TEMPLATES[id].name_bn : DEPT_BRIEF_TEMPLATES[id].name_en}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="quote-scope-track" className="block text-[var(--text-secondary)] mb-1">
              {locale === 'bn' ? 'প্রজেক্ট বিভাগ' : 'Project Scope Track'}
            </label>
            <select
              id="quote-scope-track"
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
            <label htmlFor="quote-scope-focus" className="block text-[var(--text-secondary)] mb-1">
              {locale === 'bn' ? 'নির্ধারিত লক্ষ্য ও পরিসীমা' : 'Deliverable Scope Focus'}
            </label>
            <input
              id="quote-scope-focus"
              type="text"
              value={scopeFocus}
              onChange={(e) => setScopeFocus(e.target.value)}
              placeholder={locale === 'bn' ? deptTemplate.focusPlaceholder_bn : deptTemplate.focusPlaceholder_en}
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-[var(--text-primary)]"
            />
          </div>
        </div>

        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
          <span className="font-semibold text-[var(--accent-gold)] mr-1.5">
            {locale === 'bn' ? 'বিভাগীয় নির্দেশিকা:' : 'Template Checklist:'}
          </span>
          <span>{locale === 'bn' ? deptTemplate.prompt_bn : deptTemplate.prompt_en}</span>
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

        {/* Credential & Secret Hygiene Banner */}
        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 text-[11px] text-[var(--text-muted)] flex items-start gap-2">
          <Lock className="w-3.5 h-3.5 text-[var(--accent-gold)] shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            {locale === 'bn'
              ? 'নিরাপত্তা সতর্কতা: প্রজেক্ট ব্রিফে কখনোই পাসওয়ার্ড, ওটিপি, API সিক্রেট কী বা ব্যাংকের গোপন পিন লিখবেন না।'
              : 'Security Notice: Never paste passwords, OTP codes, private API secrets, or banking credentials into project briefs.'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={Boolean(conflictingDraft) || (session ? !canSubmit : false)}
            data-testid="quote-submit-btn"
            className="rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50"
          >
            {session
              ? t.cart.submitQuote
              : locale === 'bn'
                ? 'কোটেশন জমা দিতে লগইন করুন'
                : 'Sign in to Submit Quote'}
          </button>
          {(briefNotes.trim().length > 0 || scopeFocus.trim().length > 0) && (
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
            {loadError && (
              <ErrorView
                message={loadError}
                action={
                  <button
                    type="button"
                    onClick={loadQuotes}
                    className="rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
                  >
                    {locale === 'bn' ? 'পুনরায় চেষ্টা করুন' : 'Retry'}
                  </button>
                }
              />
            )}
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
