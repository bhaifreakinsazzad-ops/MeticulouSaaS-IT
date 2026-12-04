import type {
  BusinessProfileRecord,
  EngagementRequirementRecord,
  OrderRecord,
  QuoteRecord,
  SubscriptionRecord,
  SupportThreadRecord,
  UserSession,
} from './types';

export type OnboardingStepStatus =
  | 'COMPLETED'
  | 'ACTION_REQUIRED'
  | 'WAITING_FOR_REVIEW'
  | 'SUBMITTED'
  | 'REJECTED'
  | 'BLOCKED'
  | 'OPTIONAL';

export interface OnboardingChecklistItem {
  id: string;
  order: number;
  title_en: string;
  title_bn: string;
  detail_en: string;
  detail_bn: string;
  status: OnboardingStepStatus;
  scope_label_en?: string;
  scope_label_bn?: string;
  cta_label_en?: string;
  cta_label_bn?: string;
  target_route?: string;
}

export interface OnboardingNextAction {
  id: string;
  title_en: string;
  title_bn: string;
  description_en: string;
  description_bn: string;
  cta_label_en: string;
  cta_label_bn: string;
  target_route: string;
  urgency: 'ACTION_REQUIRED' | 'WAITING' | 'READY';
}

export interface EngagementReadinessItem {
  id: string;
  kind: 'ORDER' | 'QUOTE' | 'SUBSCRIPTION';
  code: string;
  title_en: string;
  title_bn: string;
  status: OnboardingStepStatus;
  scope_summary_en: string;
  scope_summary_bn: string;
  ready_for_execution: boolean;
  next_step_en: string;
  next_step_bn: string;
  target_route: string;
}

export interface SecondaryActionItem {
  id: string;
  label_en: string;
  label_bn: string;
  target_route: string;
  status: OnboardingStepStatus;
}

export interface WorkspaceOnboardingStateInput {
  session: UserSession | null;
  profile: BusinessProfileRecord | null;
  productsCount: number;
  assetsCount: number;
  orders: OrderRecord[];
  quotes: QuoteRecord[];
  subscriptions: SubscriptionRecord[];
  supportThreads: SupportThreadRecord[];
  failedSections?: string[];
}

export interface WorkspaceOnboardingAssessment {
  checklist: OnboardingChecklistItem[];
  nextAction: OnboardingNextAction;
  secondaryActions: SecondaryActionItem[];
  engagements: EngagementReadinessItem[];
  readyForExecution: boolean;
}

function isProfileComplete(profile: BusinessProfileRecord | null): boolean {
  if (!profile) return false;
  return (
    profile.business_name.trim().length >= 2 &&
    profile.industry.trim().length >= 2 &&
    profile.short_description.trim().length >= 5
  );
}

interface EngagementScopeRequirements {
  requiresProductCatalog: boolean;
  requiresBrandAssets: boolean;
  hasInFlightEngagement: boolean;
}

function classifySingleScope(rateIds: string[], descriptors: string[]): Omit<EngagementScopeRequirements, 'hasInFlightEngagement'> {
  const normalizedIds = rateIds.map((id) => id.toUpperCase());
  const normalizedDesc = descriptors.map((d) => d.toLowerCase());

  // Audits (S*), documentation-only (D*), or infrastructure maintenance plans don't force logo uploads
  const hasExplicitNonVisualOnly =
    normalizedIds.length > 0 &&
    normalizedIds.every((id) => id.startsWith('S') || id.startsWith('D') || id.startsWith('P06') || id.includes('AUDIT'));

  // Only e-commerce/storefront scopes (W03, LaunchSite, Storefront, Marketplace) require product SKUs.
  // W04 (Booking Forms & Lead Capture) intentionally uses brand/copy assets, NOT product SKUs.
  const requiresProductCatalog =
    normalizedIds.some(
      (id) =>
        id.startsWith('W03') ||
        id.includes('LAUNCHSITE') ||
        id.includes('STOREFRONT') ||
        id.includes('ECOM') ||
        id.includes('MARKETPLACE'),
    ) ||
    (normalizedIds.length === 0 &&
      normalizedDesc.some((d) => /\b(storefront|e-?commerce|sku|product shop|marketplace)\b/i.test(d)));

  const requiresBrandAssets =
    !hasExplicitNonVisualOnly &&
    (requiresProductCatalog ||
      normalizedIds.some(
        (id) => id.startsWith('W') || id.startsWith('B') || id.startsWith('G') || id.startsWith('K') || id.startsWith('T'),
      ) ||
      (normalizedIds.length === 0 &&
        normalizedDesc.some((d) => /\b(brand|logo|website|design|creative|campaign|landing)\b/i.test(d))));

  return { requiresProductCatalog, requiresBrandAssets };
}

function classifyEngagementScope(
  activeOrders: OrderRecord[],
  activeQuotes: QuoteRecord[],
  subscriptions: SubscriptionRecord[],
): EngagementScopeRequirements {
  const rateIds: string[] = [];
  const descriptors: string[] = [];

  for (const ord of activeOrders) {
    if (ord.state === 'COMPLETED') continue;
    descriptors.push(ord.brief_summary);
    for (const line of ord.lines) {
      rateIds.push(line.rate_id);
      descriptors.push(line.name_en);
    }
  }
  for (const qt of activeQuotes) {
    descriptors.push(qt.brief_notes);
    for (const item of qt.items) {
      rateIds.push(item.rate_id);
      if (item.parent_id) rateIds.push(item.parent_id);
    }
  }

  const hasInFlightOrder = activeOrders.some((o) => o.state !== 'COMPLETED');
  const hasInFlightQuote = activeQuotes.length > 0;
  const hasActiveSub = subscriptions.some((s) => s.status !== 'CANCELLED');
  const single = classifySingleScope(rateIds, descriptors);

  return {
    requiresProductCatalog: single.requiresProductCatalog,
    requiresBrandAssets: single.requiresBrandAssets,
    hasInFlightEngagement: hasInFlightOrder || hasInFlightQuote || hasActiveSub,
  };
}

function hasSubstantiveBrief(order: OrderRecord | undefined, quote: QuoteRecord | undefined): boolean {
  const raw = (order?.brief_summary ?? quote?.brief_notes ?? '').trim();
  if (raw.length < 12) return false;
  return !/^(test|demo brief|na|n\/a|pending)$/i.test(raw);
}

/**
 * Pure, state-derived client onboarding checklist & engagement-aware next-action resolver.
 * Never fabricates numeric ratio progress claims.
 */
export function deriveWorkspaceOnboarding(
  input: WorkspaceOnboardingStateInput,
): WorkspaceOnboardingAssessment {
  const {
    session,
    profile,
    productsCount,
    assetsCount,
    orders,
    quotes,
    subscriptions,
    supportThreads,
    failedSections = [],
  } = input;

  if (!session) {
    return {
      readyForExecution: false,
      secondaryActions: [],
      engagements: [],
      checklist: [
        {
          id: 'account',
          order: 1,
          title_en: 'Customer Account Session',
          title_bn: 'গ্রাহক অ্যাকাউন্ট সেশন',
          detail_en: 'Sign in or register to unlock your isolated client workspace.',
          detail_bn: 'আপনার নিজস্ব ওয়ার্কস্পেস ব্যবহার করতে সাইন ইন বা নিবন্ধন করুন।',
          status: 'ACTION_REQUIRED',
          cta_label_en: 'Sign In',
          cta_label_bn: 'সাইন ইন করুন',
          target_route: '/login?redirect=/app',
        },
      ],
      nextAction: {
        id: 'sign_in',
        title_en: 'Sign in to access your onboarding checklist',
        title_bn: 'অনবোর্ডিং চেকলিস্ট দেখতে সাইন ইন করুন',
        description_en: 'Authenticate to review active quotes, orders, payment verification, and deliverables.',
        description_bn: 'কোটেশন, অর্ডার, পেমেন্ট যাচাই ও ডেলিভারি ফাইল দেখতে সাইন ইন করুন।',
        cta_label_en: 'Sign In to Workspace',
        cta_label_bn: 'সাইন ইন করুন',
        target_route: '/login?redirect=/app',
        urgency: 'ACTION_REQUIRED',
      },
    };
  }

  const failedSet = new Set(failedSections);
  const profileUnavailable = failedSet.has('profile');
  const ordersUnavailable = failedSet.has('orders');
  const quotesUnavailable = failedSet.has('quotes');
  const subsUnavailable = failedSet.has('subscriptions');
  const productsUnavailable = failedSet.has('products');
  const assetsUnavailable = failedSet.has('assets');
  const hasCriticalLoadFailure =
    profileUnavailable ||
    ordersUnavailable ||
    quotesUnavailable ||
    subsUnavailable ||
    productsUnavailable ||
    assetsUnavailable;

  const nowMs = Date.now();
  const activeOrders = orders.filter((o) => o.state !== 'CANCELLED');
  const activeQuotes = quotes.filter(
    (q) => q.state === 'REQUESTED' || (q.state === 'OFFERED' && new Date(q.expires_at_utc).getTime() > nowMs),
  );
  const expiredQuotes = quotes.filter(
    (q) => q.state === 'EXPIRED' || (q.state === 'OFFERED' && new Date(q.expires_at_utc).getTime() <= nowMs),
  );
  const activeSubs = subscriptions.filter((s) => s.status !== 'CANCELLED');

  const scopeReqs = classifyEngagementScope(activeOrders, activeQuotes, activeSubs);
  const profileDone = !profileUnavailable && isProfileComplete(profile);

  const awaitingPaymentOrder = activeOrders.find((o) => o.state === 'AWAITING_PAYMENT' && o.balance_due_minor > 0);
  const partialBalanceOrder = activeOrders.find(
    (o) => o.state === 'AWAITING_PAYMENT' && o.verified_paid_minor > 0 && o.balance_due_minor > 0,
  );
  const paymentReviewOrder = activeOrders.find((o) => o.state === 'PAYMENT_REVIEW');
  const clientReviewOrder = activeOrders.find((o) => o.state === 'CLIENT_REVIEW');
  const revisionOrder = activeOrders.find((o) => o.state === 'REVISION_REQUESTED');
  const activeExecutionOrder = activeOrders.find(
    (o) => o.state === 'CONFIRMED' || o.state === 'IN_PROGRESS' || o.state === 'REVISION_REQUESTED',
  );
  const completedOrder = activeOrders.find((o) => o.state === 'COMPLETED');
  const offeredQuote = activeQuotes.find((q) => q.state === 'OFFERED');
  const requestedQuote = activeQuotes.find((q) => q.state === 'REQUESTED');
  const underfundedSub = activeSubs.find((s) => s.entitlement_status === 'UNDERFUNDED_REVIEW');
  const pendingRenewalSub = activeSubs.find((s) => Boolean(s.pending_renewal_order_id));
  const repliedSupportThread = supportThreads.find((t) => t.status === 'REPLIED');

  const hasEngagement = activeOrders.length > 0 || activeQuotes.length > 0 || activeSubs.length > 0;
  const primaryInFlightOrder = awaitingPaymentOrder ?? paymentReviewOrder ?? clientReviewOrder ?? activeExecutionOrder ?? activeOrders[0];
  const primaryInFlightQuote = offeredQuote ?? requestedQuote ?? activeQuotes[0];

  const checklist: OnboardingChecklistItem[] = [];

  // 1. Account Session
  checklist.push({
    id: 'account',
    order: 1,
    title_en: 'Account Verified & Active',
    title_bn: 'অ্যাকাউন্ট সক্রিয়',
    detail_en: `Signed in as ${session.display_name} (${session.role}).`,
    detail_bn: `${session.display_name} হিসেবে সক্রিয় সেশন চালু আছে।`,
    status: 'COMPLETED',
  });

  // 2. Business Profile Readiness
  checklist.push({
    id: 'business_profile',
    order: 2,
    title_en: 'Business Identity Profile',
    title_bn: 'ব্যবসার প্রোফাইল তথ্য',
    detail_en: profileUnavailable
      ? 'Business profile status temporarily unavailable due to a workspace load error.'
      : profileDone
        ? `${profile!.business_name} · ${profile!.industry}`
        : 'Complete your business name, industry, and overview so execution aligns with your brand.',
    detail_bn: profileUnavailable
      ? 'লোড ত্রুটির কারণে ব্যবসার প্রোফাইল তথ্য সাময়িকভাবে অপ্রাপ্য।'
      : profileDone
        ? `${profile!.business_name} · ${profile!.industry}`
        : 'সঠিক বাস্তবায়নের জন্য ব্যবসার নাম, খাত ও সংক্ষিপ্ত বিবরণ পূরণ করুন।',
    status: profileUnavailable ? 'BLOCKED' : profileDone ? 'COMPLETED' : 'ACTION_REQUIRED',
    cta_label_en: profileUnavailable ? 'Retry Load' : profileDone ? 'Edit Profile' : 'Complete Profile',
    cta_label_bn: profileUnavailable ? 'পুনরায় লোড' : profileDone ? 'তথ্য দেখুন' : 'প্রোফাইল পূরণ করুন',
    target_route: profileUnavailable ? '/app' : '/app/business',
  });

  // 3. Brand Assets & Engagement-Scoped Product Inputs
  const materialsProvided =
    !assetsUnavailable &&
    !productsUnavailable &&
    (scopeReqs.requiresProductCatalog ? assetsCount > 0 && productsCount > 0 : assetsCount > 0 || productsCount > 0);

  let materialsStatus: OnboardingStepStatus = 'OPTIONAL';
  let materialsDetailEn =
    'Optional unless your active engagement includes branding, storefront, or marketing creatives.';
  let materialsDetailBn =
    'ব্র্যান্ডিং, স্টোরফ্রন্ট বা ক্রিয়েটিভ কাজ না থাকলে এই ধাপ ঐচ্ছিক।';

  if (assetsUnavailable || productsUnavailable) {
    materialsStatus = 'BLOCKED';
    materialsDetailEn = 'Materials readiness could not be verified because workspace assets or products failed to load.';
    materialsDetailBn = 'অ্যাসেট বা পণ্য তালিকা লোড না হওয়ায় প্রস্তুতি যাচাই করা যায়নি।';
  } else if (materialsProvided) {
    materialsStatus = 'COMPLETED';
    materialsDetailEn = `${assetsCount} brand asset(s) and ${productsCount} product SKU(s) saved in workspace.`;
    materialsDetailBn = `ওয়ার্কস্পেসে ${assetsCount}টি ব্র্যান্ড অ্যাসেট ও ${productsCount}টি পণ্য সংরক্ষিত আছে।`;
  } else if (scopeReqs.requiresProductCatalog && activeOrders.some((o) => o.state !== 'COMPLETED')) {
    materialsStatus = 'ACTION_REQUIRED';
    materialsDetailEn =
      productsCount === 0 && assetsCount === 0
        ? 'Your active commerce engagement requires brand files and starter product SKUs.'
        : productsCount === 0
          ? 'Upload starter product SKUs in your workspace for storefront setup.'
          : 'Upload your brand logo or storefront visual assets.';
    materialsDetailBn =
      productsCount === 0
        ? 'সক্রিয় স্টোরফ্রন্ট অর্ডারের জন্য অনুগ্রহ করে পণ্যের তালিকা ও ব্র্যান্ড অ্যাসেট যুক্ত করুন।'
        : 'স্টোরফ্রন্ট সেটআপের জন্য ব্র্যান্ড লোগো বা ভিজ্যুয়াল অ্যাসেট আপলোড করুন।';
  } else if (scopeReqs.requiresBrandAssets && activeOrders.some((o) => o.state !== 'COMPLETED')) {
    materialsStatus = 'ACTION_REQUIRED';
    materialsDetailEn = 'Upload brand logo, guidelines, or brief reference files for active production.';
    materialsDetailBn = 'চলমান প্রজেক্টের জন্য লোগো, ব্র্যান্ড গাইড বা রেফারেন্স ফাইল আপলোড করুন।';
  }

  checklist.push({
    id: 'brand_materials',
    order: 3,
    title_en: 'Brand Assets & Catalog Inputs',
    title_bn: 'ব্র্যান্ড অ্যাসেট ও পণ্য তালিকা',
    detail_en: materialsDetailEn,
    detail_bn: materialsDetailBn,
    status: materialsStatus,
    scope_label_en: scopeReqs.requiresProductCatalog
      ? 'Commerce Scope'
      : scopeReqs.requiresBrandAssets
        ? 'Creative / Web Scope'
        : 'Optional Scope',
    scope_label_bn: scopeReqs.requiresProductCatalog
      ? 'ই-কমার্স স্কোপ'
      : scopeReqs.requiresBrandAssets
        ? 'ওয়েব / ক্রিয়েটিভ স্কোপ'
        : 'ঐচ্ছিক ধাপ',
    cta_label_en: scopeReqs.requiresProductCatalog && productsCount === 0 ? 'Manage Products' : 'Upload Brand Assets',
    cta_label_bn: scopeReqs.requiresProductCatalog && productsCount === 0 ? 'পণ্য যোগ করুন' : 'অ্যাসেট আপলোড',
    target_route: scopeReqs.requiresProductCatalog && productsCount === 0 ? '/app/products' : '/app/assets',
  });

  // 4. Scope / Brief / Quote / Order Confirmation
  let scopeStatus: OnboardingStepStatus = 'ACTION_REQUIRED';
  let scopeDetailEn = 'Configure a service or submit a scoped quote brief to initiate an engagement.';
  let scopeDetailBn = 'কাজ শুরু করতে একটি সেবা কনফিগার করুন অথবা স্কোপড কোটেশন অনুরোধ পাঠান।';
  let scopeCtaEn = 'Start Quote Brief';
  let scopeCtaBn = 'কোটেশন অনুরোধ';
  let scopeRoute = '/quotes/new';

  if (ordersUnavailable && quotesUnavailable) {
    scopeStatus = 'BLOCKED';
    scopeDetailEn = 'Order and quote status temporarily unavailable; retry loading workspace data.';
    scopeDetailBn = 'অর্ডার ও কোটেশন তথ্য সাময়িকভাবে অপ্রাপ্য; পুনরায় চেষ্টা করুন।';
    scopeCtaEn = 'Retry Load';
    scopeCtaBn = 'পুনরায় লোড';
    scopeRoute = '/app';
  } else if (activeOrders.length > 0) {
    const briefReady = hasSubstantiveBrief(primaryInFlightOrder, primaryInFlightQuote);
    scopeStatus = briefReady ? 'COMPLETED' : 'ACTION_REQUIRED';
    scopeDetailEn = briefReady
      ? `${activeOrders.length} active or completed order(s) recorded with scoped project brief.`
      : `Order ${primaryInFlightOrder?.order_code ?? ''} recorded — expand your project brief or upload a brief doc for clarity.`;
    scopeDetailBn = briefReady
      ? `${activeOrders.length}টি কার্যকর অর্ডার ও প্রজেক্ট ব্রিফ সংরক্ষিত রয়েছে।`
      : 'অর্ডার তৈরি হয়েছে — কাজের স্পষ্টতার জন্য প্রজেক্ট ব্রিফ ডকুমেন্ট বা বিবরণ আপডেট করুন।';
    scopeCtaEn = briefReady ? 'View Orders' : 'Add Brief File';
    scopeCtaBn = briefReady ? 'অর্ডার দেখুন' : 'ব্রিফ ফাইল দিন';
    scopeRoute = briefReady ? '/app/orders' : '/app/assets';
  } else if (offeredQuote) {
    scopeStatus = 'ACTION_REQUIRED';
    scopeDetailEn = `Founder quote offer ${offeredQuote.quote_code} is ready for your policy review & acceptance.`;
    scopeDetailBn = `কোটেশন অফার ${offeredQuote.quote_code} আপনার অনুমোদনের অপেক্ষায় রয়েছে।`;
    scopeCtaEn = 'Review & Accept Offer';
    scopeCtaBn = 'অফার গ্রহণ করুন';
    scopeRoute = '/quotes/new';
  } else if (requestedQuote) {
    scopeStatus = 'SUBMITTED';
    scopeDetailEn = `Quote ${requestedQuote.quote_code} submitted — awaiting founder pricing offer.`;
    scopeDetailBn = `কোটেশন ${requestedQuote.quote_code} জমা হয়েছে — ফাউন্ডারের অফারের অপেক্ষায়।`;
    scopeCtaEn = 'View Quote Status';
    scopeCtaBn = 'কোটেশন দেখুন';
    scopeRoute = '/quotes/new';
  } else if (expiredQuotes.length > 0) {
    scopeStatus = 'ACTION_REQUIRED';
    scopeDetailEn = `Previous quote ${expiredQuotes[0].quote_code} expired. Submit a refreshed quote brief when ready.`;
    scopeDetailBn = `পূর্ববর্তী কোটেশন ${expiredQuotes[0].quote_code}-এর মেয়াদ শেষ হয়েছে। নতুন অনুরোধ পাঠান।`;
  }

  checklist.push({
    id: 'scope_order',
    order: 4,
    title_en: 'Service Scope & Brief Readiness',
    title_bn: 'সেবার স্কোপ ও প্রজেক্ট ব্রিফ',
    detail_en: scopeDetailEn,
    detail_bn: scopeDetailBn,
    status: scopeStatus,
    cta_label_en: scopeCtaEn,
    cta_label_bn: scopeCtaBn,
    target_route: scopeRoute,
  });

  // 5. Manual Payment Verification (isolated strictly from old COMPLETED orders if an unpaid order exists)
  let payStatus: OnboardingStepStatus = hasEngagement ? 'ACTION_REQUIRED' : 'BLOCKED';
  let payDetailEn = 'Payment verification unlocks once an order or accepted quote exists.';
  let payDetailBn = 'অর্ডার বা গৃহীত কোটেশনের পর ম্যানুয়াল পেমেন্ট যাচাই ধাপ সক্রিয় হয়।';
  let payCtaEn: string | undefined;
  let payCtaBn: string | undefined;
  let payRoute: string | undefined;

  if (ordersUnavailable) {
    payStatus = 'BLOCKED';
    payDetailEn = 'Payment verification status is temporarily unavailable while orders fail to load.';
    payDetailBn = 'অর্ডার তথ্য লোড না হওয়ায় পেমেন্ট যাচাই অবস্থা প্রদর্শন করা যাচ্ছে না।';
  } else if (partialBalanceOrder) {
    payStatus = 'ACTION_REQUIRED';
    payDetailEn = `Deposit verified on ${partialBalanceOrder.order_code}; remaining balance requires manual payment submission.`;
    payDetailBn = `${partialBalanceOrder.order_code} অর্ডারে আংশিক পেমেন্ট যাচাই হয়েছে; অবশিষ্ট বকেয়া জমা দিন।`;
    payCtaEn = 'Pay Remaining Balance';
    payCtaBn = 'বকেয়া পরিশোধ করুন';
    payRoute = `/checkout/${partialBalanceOrder.id}`;
  } else if (awaitingPaymentOrder) {
    payStatus = 'ACTION_REQUIRED';
    payDetailEn = `Order ${awaitingPaymentOrder.order_code} requires manual payment reference & proof submission.`;
    payDetailBn = `অর্ডার ${awaitingPaymentOrder.order_code}-এর পেমেন্ট রেফারেন্স ও প্রমাণপত্র জমা দিন।`;
    payCtaEn = 'Submit Payment Proof';
    payCtaBn = 'পেমেন্ট জমা দিন';
    payRoute = `/checkout/${awaitingPaymentOrder.id}`;
  } else if (paymentReviewOrder) {
    payStatus = 'WAITING_FOR_REVIEW';
    payDetailEn = `Payment for ${paymentReviewOrder.order_code} is under manual founder ledger verification.`;
    payDetailBn = `${paymentReviewOrder.order_code} অর্ডারের পেমেন্ট ফাউন্ডার দ্বারা যাচাই করা হচ্ছে।`;
    payCtaEn = 'Track Payment Review';
    payCtaBn = 'পেমেন্ট অবস্থা দেখুন';
    payRoute = `/app/orders/${paymentReviewOrder.id}`;
  } else if (activeExecutionOrder || completedOrder) {
    payStatus = 'COMPLETED';
    payDetailEn = 'Payment verified by founder ledger with official receipt issued.';
    payDetailBn = 'ফাউন্ডার লেজারে পেমেন্ট যাচাই সম্পন্ন এবং রসিদ ইস্যু হয়েছে।';
    payCtaEn = 'View Receipts';
    payCtaBn = 'রসিদ দেখুন';
    payRoute = '/app/billing';
  }

  checklist.push({
    id: 'payment_verification',
    order: 5,
    title_en: 'Manual Payment & Receipt Verification',
    title_bn: 'ম্যানুয়াল পেমেন্ট ও রসিদ যাচাই',
    detail_en: payDetailEn,
    detail_bn: payDetailBn,
    status: payStatus,
    cta_label_en: payCtaEn,
    cta_label_bn: payCtaBn,
    target_route: payRoute,
  });

  // 6. Delivery Review & Revision Readiness (prioritize in-flight reviews/execution over old completed orders)
  let delivStatus: OnboardingStepStatus = 'BLOCKED';
  let delivDetailEn = 'Deliverable inspection opens after execution publishes a versioned release.';
  let delivDetailBn = 'বাস্তবায়ন শেষে ডেলিভারি প্রকাশিত হলে রিভিউ ও অনুমোদন ধাপ সক্রিয় হবে।';
  let delivCtaEn: string | undefined;
  let delivCtaBn: string | undefined;
  let delivRoute: string | undefined;

  if (ordersUnavailable) {
    delivStatus = 'BLOCKED';
    delivDetailEn = 'Deliverable readiness is temporarily unavailable while orders fail to load.';
    delivDetailBn = 'অর্ডার লোড না হওয়ায় ডেলিভারি অবস্থা অপ্রাপ্য।';
  } else if (clientReviewOrder) {
    delivStatus = 'ACTION_REQUIRED';
    delivDetailEn = `Deliverable ready for your inspection on ${clientReviewOrder.order_code}.`;
    delivDetailBn = `${clientReviewOrder.order_code} অর্ডারের ডেলিভারি আপনার রিভিউয়ের জন্য প্রস্তুত।`;
    delivCtaEn = 'Review Deliverable';
    delivCtaBn = 'ডেলিভারি যাচাই করুন';
    delivRoute = `/app/orders/${clientReviewOrder.id}`;
  } else if (revisionOrder) {
    delivStatus = 'WAITING_FOR_REVIEW';
    delivDetailEn = `Revision feedback submitted on ${revisionOrder.order_code}; revised version in preparation.`;
    delivDetailBn = `${revisionOrder.order_code} অর্ডারে রিভিশন নোট পাঠানো হয়েছে; নতুন সংস্করণ প্রস্তুত হচ্ছে।`;
    delivCtaEn = 'View Revision Status';
    delivCtaBn = 'রিভিশন দেখুন';
    delivRoute = `/app/orders/${revisionOrder.id}`;
  } else if (activeExecutionOrder) {
    delivStatus = 'WAITING_FOR_REVIEW';
    delivDetailEn = `Order ${activeExecutionOrder.order_code} is in execution (${activeExecutionOrder.state}).`;
    delivDetailBn = `${activeExecutionOrder.order_code} অর্ডারের কাজ চলমান রয়েছে।`;
    delivCtaEn = 'View Milestones';
    delivCtaBn = 'অগ্রগতি দেখুন';
    delivRoute = `/app/orders/${activeExecutionOrder.id}`;
  } else if (awaitingPaymentOrder || paymentReviewOrder) {
    delivStatus = 'BLOCKED';
    delivDetailEn = 'Awaiting payment verification for your active order before deliverable preparation starts.';
    delivDetailBn = 'নতুন অর্ডারের পেমেন্ট যাচাই সম্পন্ন হলে ডেলিভারি ধাপ চালু হবে।';
  } else if (completedOrder) {
    delivStatus = 'COMPLETED';
    delivDetailEn = `Completed deliverable accepted on ${completedOrder.order_code}.`;
    delivDetailBn = `${completedOrder.order_code} অর্ডারের ডেলিভারি চূড়ান্তভাবে অনুমোদিত।`;
    delivCtaEn = 'Access Files';
    delivCtaBn = 'ফাইল দেখুন';
    delivRoute = `/app/orders/${completedOrder.id}`;
  }

  checklist.push({
    id: 'delivery_acceptance',
    order: 6,
    title_en: 'Deliverable Review & Acceptance',
    title_bn: 'ডেলিভারি রিভিউ ও অনুমোদন',
    detail_en: delivDetailEn,
    detail_bn: delivDetailBn,
    status: delivStatus,
    cta_label_en: delivCtaEn,
    cta_label_bn: delivCtaBn,
    target_route: delivRoute,
  });

  // Per-engagement readiness summaries (strictly per-order/quote/subscription — never poisoned by another order)
  const engagements: EngagementReadinessItem[] = [];
  for (const ord of activeOrders) {
    const ordScope = classifySingleScope(
      ord.lines.map((l) => l.rate_id),
      [ord.brief_summary, ...ord.lines.map((l) => l.name_en)],
    );
    const persisted = ord.requirements;
    const pendingRequirements = persisted?.filter(req => req.required && req.status !== 'APPROVED' && req.status !== 'COMPLETED' && req.status !== 'NOT_REQUIRED') ?? [];
    const ordNeedsMaterials = ord.state !== 'COMPLETED' && (
      persisted !== undefined
        ? persisted.length === 0 || pendingRequirements.length > 0
        : ((ordScope.requiresProductCatalog && (productsCount === 0 || assetsCount === 0)) ||
          (ordScope.requiresBrandAssets && assetsCount === 0 && productsCount === 0))
    );
    const paymentVerified =
      ord.state === 'CONFIRMED' ||
      ord.state === 'IN_PROGRESS' ||
      ord.state === 'CLIENT_REVIEW' ||
      ord.state === 'REVISION_REQUESTED' ||
      ord.state === 'COMPLETED';
    const ordReady = profileDone && paymentVerified && ord.balance_due_minor <= 0 && !ordNeedsMaterials && !hasCriticalLoadFailure;

    const status: OnboardingStepStatus =
      ord.state === 'COMPLETED'
        ? 'COMPLETED'
        : ord.state === 'AWAITING_PAYMENT' || ord.state === 'CLIENT_REVIEW' || (paymentVerified && ordNeedsMaterials)
          ? 'ACTION_REQUIRED'
          : 'WAITING_FOR_REVIEW';

    const scopeSummaryEn = ordScope.requiresProductCatalog
      ? 'Storefront / SKUs & Brand Assets'
      : ordScope.requiresBrandAssets
        ? 'Brand / Project Assets'
        : 'Profile & Brief Only';
    const scopeSummaryBn = ordScope.requiresProductCatalog
      ? 'পণ্য তালিকা ও ব্র্যান্ড অ্যাসেট'
      : ordScope.requiresBrandAssets
        ? 'ব্র্যান্ড / প্রজেক্ট অ্যাসেট'
        : 'শুধু প্রোফাইল ও ব্রিফ';

    let nextEn = 'Execution milestone active';
    let nextBn = 'কাজ চলমান';
    let targetRoute = `/app/orders/${ord.id}`;

    if (ord.state === 'AWAITING_PAYMENT') {
      nextEn = ord.verified_paid_minor > 0 ? 'Pay remaining balance' : 'Submit manual payment proof';
      nextBn = ord.verified_paid_minor > 0 ? 'বকেয়া পেমেন্ট জমা দিন' : 'পেমেন্ট রেফারেন্স জমা দিন';
      targetRoute = `/checkout/${ord.id}`;
    } else if (ord.state === 'PAYMENT_REVIEW') {
      nextEn = 'Awaiting payment verification';
      nextBn = 'পেমেন্ট যাচাইয়ের অপেক্ষায়';
    } else if (ord.state === 'CLIENT_REVIEW') {
      nextEn = 'Inspect published deliverable';
      nextBn = 'ডেলিভারি ফাইল যাচাই করুন';
    } else if (ord.state === 'REVISION_REQUESTED') {
      nextEn = 'Revision in progress';
      nextBn = 'রিভিশন প্রস্তুত হচ্ছে';
    } else if (ord.state === 'COMPLETED') {
      nextEn = 'Delivered & accepted';
      nextBn = 'সম্পন্ন ও অনুমোদিত';
    } else if (ordNeedsMaterials && persisted !== undefined) {
      nextEn = pendingRequirements.some(req => req.status === 'REVIEW_PENDING' || req.status === 'SUBMITTED') && pendingRequirements.every(req => req.status === 'REVIEW_PENDING' || req.status === 'SUBMITTED')
        ? 'Awaiting requirements review' : 'Complete this project’s requirements';
      nextBn = nextEn === 'Awaiting requirements review' ? 'তথ্য পর্যালোচনার অপেক্ষায়' : 'এই প্রজেক্টের প্রয়োজনীয় তথ্য পূরণ করুন';
      targetRoute = `/app/orders/${ord.id}`;
    } else if (ordNeedsMaterials) {
      nextEn = ordScope.requiresProductCatalog && productsCount === 0 ? 'Add starter SKUs' : 'Upload brand assets';
      nextBn = ordScope.requiresProductCatalog && productsCount === 0 ? 'পণ্য তালিকা যুক্ত করুন' : 'ব্র্যান্ড অ্যাসেট আপলোড করুন';
      targetRoute = ordScope.requiresProductCatalog && productsCount === 0 ? '/app/products' : '/app/assets';
    }

    engagements.push({
      id: ord.id,
      kind: 'ORDER',
      code: ord.order_code,
      title_en: ord.brief_summary,
      title_bn: ord.brief_summary,
      status,
      scope_summary_en: scopeSummaryEn,
      scope_summary_bn: scopeSummaryBn,
      ready_for_execution: ordReady,
      next_step_en: nextEn,
      next_step_bn: nextBn,
      target_route: targetRoute,
    });
  }
  for (const qt of activeQuotes.slice(0, 4)) {
    engagements.push({
      id: qt.id,
      kind: 'QUOTE',
      code: qt.quote_code,
      title_en: qt.brief_notes,
      title_bn: qt.brief_notes,
      status: qt.state === 'OFFERED' ? 'ACTION_REQUIRED' : 'SUBMITTED',
      scope_summary_en: qt.state === 'OFFERED' ? 'Scoped Offer Ready' : 'Founder Scope Review',
      scope_summary_bn: qt.state === 'OFFERED' ? 'দর প্রস্তাব প্রস্তুত' : 'ফাউন্ডার পর্যালোচনা',
      ready_for_execution: false,
      next_step_en: qt.state === 'OFFERED' ? 'Review & accept founder offer' : 'Awaiting founder offer',
      next_step_bn: qt.state === 'OFFERED' ? 'অফার পর্যালোচনা ও গ্রহণ করুন' : 'ফাউন্ডারের অফারের অপেক্ষায়',
      target_route: '/quotes/new',
    });
  }
  for (const sub of activeSubs.slice(0, 4)) {
    const subReady =
      profileDone &&
      sub.status === 'ACTIVE' &&
      sub.entitlement_status !== 'UNDERFUNDED_REVIEW' &&
      !sub.pending_renewal_order_id &&
      !hasCriticalLoadFailure;
    engagements.push({
      id: sub.id,
      kind: 'SUBSCRIPTION',
      code: sub.plan_id,
      title_en: sub.plan_name_en,
      title_bn: sub.plan_name_bn,
      status:
        sub.entitlement_status === 'UNDERFUNDED_REVIEW' || sub.pending_renewal_order_id
          ? 'ACTION_REQUIRED'
          : sub.status === 'ACTIVE'
            ? 'COMPLETED'
            : 'WAITING_FOR_REVIEW',
      scope_summary_en: '30-Day Manual Retainer',
      scope_summary_bn: '৩০-দিনের ম্যানুয়াল রিটেনার',
      ready_for_execution: subReady,
      next_step_en: sub.pending_renewal_order_id
        ? 'Complete renewal order payment'
        : sub.entitlement_status === 'UNDERFUNDED_REVIEW'
          ? 'Resolve billing review'
          : sub.status === 'ACTIVE'
            ? 'Active fixed 30-day cycle'
            : 'Pending activation',
      next_step_bn: sub.pending_renewal_order_id
        ? 'নবায়ন পেমেন্ট সম্পন্ন করুন'
        : sub.entitlement_status === 'UNDERFUNDED_REVIEW'
          ? 'বিলিং পর্যালোচনা সমাধান করুন'
          : sub.status === 'ACTIVE'
            ? 'সক্রিয় ৩০-দিনের চক্র'
            : 'অ্যাক্টিভেশনের অপেক্ষায়',
      target_route: sub.pending_renewal_order_id ? `/checkout/${sub.pending_renewal_order_id}` : '/app/subscriptions',
    });
  }

  // Secondary actions when multiple tasks need attention
  const secondaryActions: SecondaryActionItem[] = [];
  if (!profileDone && !profileUnavailable) {
    secondaryActions.push({
      id: 'sec_profile',
      label_en: 'Complete Business Profile',
      label_bn: 'ব্যবসার প্রোফাইল সম্পূর্ণ করুন',
      target_route: '/app/business',
      status: 'ACTION_REQUIRED',
    });
  }
  if (materialsStatus === 'ACTION_REQUIRED') {
    secondaryActions.push({
      id: 'sec_materials',
      label_en: scopeReqs.requiresProductCatalog && productsCount === 0 ? 'Add Storefront SKUs' : 'Upload Brand Assets',
      label_bn: scopeReqs.requiresProductCatalog && productsCount === 0 ? 'পণ্য তালিকা যুক্ত করুন' : 'ব্র্যান্ড অ্যাসেট আপলোড',
      target_route: scopeReqs.requiresProductCatalog && productsCount === 0 ? '/app/products' : '/app/assets',
      status: 'ACTION_REQUIRED',
    });
  }
  if (repliedSupportThread) {
    secondaryActions.push({
      id: 'sec_support_reply',
      label_en: `Founder replied on "${repliedSupportThread.subject}"`,
      label_bn: `সাপোর্ট টিকেটে উত্তর এসেছে: ${repliedSupportThread.subject}`,
      target_route: '/app/support',
      status: 'ACTION_REQUIRED',
    });
  }

  // Compute Single Next Required Action CTA
  const pendingInputOrder = activeOrders.find(ord => ord.state !== 'COMPLETED' && ord.requirements !== undefined &&
    (ord.requirements.length === 0 || ord.requirements.some(req => req.required && !['APPROVED','COMPLETED','NOT_REQUIRED'].includes(req.status))));
  let nextAction: OnboardingNextAction;
  if (awaitingPaymentOrder) {
    const isPartial = awaitingPaymentOrder.verified_paid_minor > 0;
    nextAction = {
      id: 'submit_payment',
      title_en: isPartial
        ? `Pay remaining balance on ${awaitingPaymentOrder.order_code}`
        : `Complete payment submission for ${awaitingPaymentOrder.order_code}`,
      title_bn: isPartial
        ? `${awaitingPaymentOrder.order_code} অর্ডারের বকেয়া পরিশোধ করুন`
        : `${awaitingPaymentOrder.order_code} অর্ডারের পেমেন্ট জমা দিন`,
      description_en: isPartial
        ? 'An initial payment has been verified; submit manual payment reference for the remaining balance.'
        : 'Submit your manual payment reference and optional screenshot so founder verification can unlock execution.',
      description_bn: isPartial
        ? 'প্রাথমিক পেমেন্ট যাচাই হয়েছে; অবশিষ্ট বকেয়া পরিশোধের রেফারেন্স জমা দিন।'
        : 'কাজ শুরুর অনুমোদন পেতে ম্যানুয়াল পেমেন্ট রেফারেন্স ও প্রমাণপত্র জমা দিন।',
      cta_label_en: isPartial ? 'Pay Remaining Balance' : 'Submit Payment Proof',
      cta_label_bn: isPartial ? 'বকেয়া পরিশোধ করুন' : 'পেমেন্ট জমা দিন',
      target_route: `/checkout/${awaitingPaymentOrder.id}`,
      urgency: 'ACTION_REQUIRED',
    };
  } else if (clientReviewOrder) {
    nextAction = {
      id: 'review_delivery',
      title_en: `Inspect published deliverable for ${clientReviewOrder.order_code}`,
      title_bn: `${clientReviewOrder.order_code} অর্ডারের ডেলিভারি যাচাই করুন`,
      description_en: 'Download the latest delivery version and either approve completion or submit bounded revision feedback.',
      description_bn: 'সর্বশেষ ডেলিভারি ফাইল পরীক্ষা করে অনুমোদন দিন অথবা প্রয়োজনীয় রিভিশন নোট পাঠান।',
      cta_label_en: 'Inspect & Respond',
      cta_label_bn: 'ডেলিভারি দেখুন',
      target_route: `/app/orders/${clientReviewOrder.id}`,
      urgency: 'ACTION_REQUIRED',
    };
  } else if (offeredQuote) {
    nextAction = {
      id: 'accept_quote_offer',
      title_en: `Review founder quote offer ${offeredQuote.quote_code}`,
      title_bn: `ফাউন্ডারের কোটেশন অফার ${offeredQuote.quote_code} পর্যালোচনা করুন`,
      description_en: 'Review the offered BDT amount, acknowledge the universal service policy, and convert it into an order.',
      description_bn: 'প্রস্তাবিত মূল্য ও নীতিমালা যাচাই করে অফারটি অর্ডারে রূপান্তর করুন।',
      cta_label_en: 'Review Quote Offer',
      cta_label_bn: 'অফার দেখুন',
      target_route: '/quotes/new',
      urgency: 'ACTION_REQUIRED',
    };
  } else if (pendingRenewalSub?.pending_renewal_order_id) {
    nextAction = {
      id: 'pay_renewal_order',
      title_en: `Submit renewal payment for ${pendingRenewalSub.plan_name_en}`,
      title_bn: `${pendingRenewalSub.plan_name_bn} নবায়নের পেমেন্ট জমা দিন`,
      description_en: 'Your fixed 30-day renewal order is ready for manual payment reference submission.',
      description_bn: 'আপনার পরবর্তী ৩০-দিনের নবায়ন অর্ডার পেমেন্ট জমার জন্য প্রস্তুত।',
      cta_label_en: 'Submit Renewal Payment',
      cta_label_bn: 'নবায়ন পেমেন্ট দিন',
      target_route: `/checkout/${pendingRenewalSub.pending_renewal_order_id}`,
      urgency: 'ACTION_REQUIRED',
    };
  } else if (underfundedSub) {
    nextAction = {
      id: 'resolve_subscription',
      title_en: `Resolve billing review on ${underfundedSub.plan_name_en}`,
      title_bn: `${underfundedSub.plan_name_bn} সাবস্ক্রিপশন পর্যালোচনা সমাধান করুন`,
      description_en: 'A managed plan cycle requires payment reconciliation or founder review.',
      description_bn: 'ম্যানেজড প্ল্যানটির পেমেন্ট বা অনুমোদন যাচাই প্রয়োজন।',
      cta_label_en: 'Open Subscriptions',
      cta_label_bn: 'সাবস্ক্রিপশন দেখুন',
      target_route: '/app/subscriptions',
      urgency: 'ACTION_REQUIRED',
    };
  } else if (hasCriticalLoadFailure) {
    nextAction = {
      id: 'resolve_partial_load',
      title_en: 'Restore workspace sections to confirm readiness',
      title_bn: 'প্রস্তুতি নিশ্চিত করতে ওয়ার্কস্পেস তথ্য পুনরায় লোড করুন',
      description_en: `Some workspace sections failed to load (${failedSections.join(', ')}). Retry before taking action.`,
      description_bn: 'কিছু তথ্য লোড না হওয়ায় প্রস্তুতি যাচাই সম্পন্ন হয়নি। পুনরায় লোড করুন।',
      cta_label_en: 'Retry Workspace Load',
      cta_label_bn: 'পুনরায় লোড করুন',
      target_route: '/app',
      urgency: 'ACTION_REQUIRED',
    };
  } else if (!profileDone) {
    nextAction = {
      id: 'complete_profile',
      title_en: 'Complete your business profile',
      title_bn: 'আপনার ব্যবসার প্রোফাইল সম্পূর্ণ করুন',
      description_en: 'Set your official business name, sector, and brand context before kicking off project deliverables.',
      description_bn: 'প্রজেক্ট বাস্তবায়নের আগে আপনার ব্যবসার নাম, খাত ও সংক্ষিপ্ত বিবরণ যোগ করুন।',
      cta_label_en: 'Complete Business Profile',
      cta_label_bn: 'প্রোফাইল পূরণ করুন',
      target_route: '/app/business',
      urgency: 'ACTION_REQUIRED',
    };
  } else if (pendingInputOrder) {
    const waiting = pendingInputOrder.requirements!.length > 0 && pendingInputOrder.requirements!.filter(req => req.required && !['APPROVED','COMPLETED','NOT_REQUIRED'].includes(req.status)).every(req => req.status === 'REVIEW_PENDING' || req.status === 'SUBMITTED');
    nextAction = {
      id: 'upload_assets',
      title_en: waiting ? 'Awaiting project input review' : 'Complete this project’s requirements',
      title_bn: waiting ? 'প্রজেক্টের তথ্য পর্যালোচনার অপেক্ষায়' : 'এই প্রজেক্টের প্রয়োজনীয় তথ্য পূরণ করুন',
      description_en: 'Review the persisted requirements and review decisions for this specific engagement.',
      description_bn: 'এই প্রজেক্টের প্রয়োজনীয় তথ্য ও পর্যালোচনার অবস্থা দেখুন।',
      cta_label_en: 'Open Project Requirements',
      cta_label_bn: 'প্রজেক্টের প্রয়োজনীয় তথ্য দেখুন',
      target_route: `/app/orders/${pendingInputOrder.id}`,
      urgency: waiting ? 'WAITING' : 'ACTION_REQUIRED',
    };
  } else if (materialsStatus === 'ACTION_REQUIRED') {
    nextAction = {
      id: 'upload_assets',
      title_en: scopeReqs.requiresProductCatalog && productsCount === 0
        ? 'Add starter products & brand assets'
        : 'Upload brand assets for active execution',
      title_bn: scopeReqs.requiresProductCatalog && productsCount === 0
        ? 'পণ্য তালিকা ও ব্র্যান্ড অ্যাসেট যুক্ত করুন'
        : 'চলমান কাজের জন্য ব্র্যান্ড অ্যাসেট আপলোড করুন',
      description_en: 'Provide your logo, reference files, or product SKUs in the workspace to keep delivery on track.',
      description_bn: 'দ্রুত ডেলিভারির জন্য ওয়ার্কস্পেসে লোগো, ডকুমেন্ট বা পণ্য তালিকা সংরক্ষণ করুন।',
      cta_label_en: scopeReqs.requiresProductCatalog && productsCount === 0 ? 'Manage Products' : 'Upload Brand Assets',
      cta_label_bn: scopeReqs.requiresProductCatalog && productsCount === 0 ? 'পণ্য পরিচালনা' : 'অ্যাসেট আপলোড করুন',
      target_route: scopeReqs.requiresProductCatalog && productsCount === 0 ? '/app/products' : '/app/assets',
      urgency: 'ACTION_REQUIRED',
    };
  } else if (paymentReviewOrder) {
    nextAction = {
      id: 'wait_payment_review',
      title_en: `Waiting for founder payment verification (${paymentReviewOrder.order_code})`,
      title_bn: `ফাউন্ডারের পেমেন্ট যাচাইয়ের অপেক্ষায় (${paymentReviewOrder.order_code})`,
      description_en: 'Your manual TrxID reference is in the founder review queue. You can inspect timeline status anytime.',
      description_bn: 'আপনার পেমেন্ট রেফারেন্স ফাউন্ডারের পর্যালোচনায় রয়েছে। যেকোনো সময় অগ্রগতি দেখতে পারেন।',
      cta_label_en: 'View Order Timeline',
      cta_label_bn: 'অর্ডার দেখুন',
      target_route: `/app/orders/${paymentReviewOrder.id}`,
      urgency: 'WAITING',
    };
  } else if (requestedQuote) {
    nextAction = {
      id: 'wait_quote_offer',
      title_en: `Waiting for scoped quote offer (${requestedQuote.quote_code})`,
      title_bn: `কোটেশন অফারের অপেক্ষায় (${requestedQuote.quote_code})`,
      description_en: 'The founder desk is reviewing your brief and will issue a bounded BDT offer with a founder-specified validity window.',
      description_bn: 'আপনার প্রজেক্ট ব্রিফ পর্যালোচনা করা হচ্ছে। শীঘ্রই নির্ধারিত মেয়াদসহ অফার দেওয়া হবে।',
      cta_label_en: 'View Quote Request',
      cta_label_bn: 'কোটেশন দেখুন',
      target_route: '/quotes/new',
      urgency: 'WAITING',
    };
  } else if (activeExecutionOrder) {
    nextAction = {
      id: 'track_execution',
      title_en: `Execution active on ${activeExecutionOrder.order_code}`,
      title_bn: `${activeExecutionOrder.order_code} অর্ডারের কাজ চলমান`,
      description_en: 'Track order milestones, communicate via support, or upload supplemental brand materials.',
      description_bn: 'অর্ডারের অগ্রগতি দেখুন বা প্রয়োজনে সাপোর্ট ইনবক্সে বার্তা পাঠান।',
      cta_label_en: 'Track Milestones',
      cta_label_bn: 'অগ্রগতি দেখুন',
      target_route: `/app/orders/${activeExecutionOrder.id}`,
      urgency: 'READY',
    };
  } else if (completedOrder) {
    nextAction = {
      id: 'ready_next_outcome',
      title_en: 'Workspace onboarding complete — start your next outcome',
      title_bn: 'অনবোর্ডিং সম্পন্ন — পরবর্তী ডিজিটাল লক্ষ্য শুরু করুন',
      description_en: 'Download past deliverables anytime, or explore additional service families and managed care plans.',
      description_bn: 'পূর্ববর্তী ফাইল ডাউনলোড করুন অথবা নতুন সেবা ও ম্যানেজড প্ল্যান অন্বেষণ করুন।',
      cta_label_en: 'Explore Service Catalog',
      cta_label_bn: 'সেবা দেখুন',
      target_route: '/services',
      urgency: 'READY',
    };
  } else {
    nextAction = {
      id: 'start_first_quote',
      title_en: 'Select a service or submit your first project brief',
      title_bn: 'আপনার প্রথম প্রজেক্ট বা কোটেশন শুরু করুন',
      description_en: 'Explore 39 service families or describe your goal in the Scoped Quote Desk.',
      description_bn: '৩৯টি সেবা পরিবার দেখুন অথবা কোটেশন ডেস্কে আপনার প্রয়োজন লিখুন।',
      cta_label_en: 'Open Quote Desk',
      cta_label_bn: 'কোটেশন শুরু করুন',
      target_route: '/quotes/new',
      urgency: 'ACTION_REQUIRED',
    };
  }

  const hasBlockingWork = Boolean(
    awaitingPaymentOrder ||
      partialBalanceOrder ||
      paymentReviewOrder ||
      underfundedSub ||
      pendingRenewalSub?.pending_renewal_order_id ||
      materialsStatus === 'ACTION_REQUIRED' ||
      activeOrders.some(ord => ord.state !== 'COMPLETED' && ord.requirements !== undefined && !engagements.find(e => e.id === ord.id && e.kind === 'ORDER')?.ready_for_execution),
  );

  return {
    checklist,
    nextAction,
    secondaryActions: secondaryActions.slice(0, 3),
    engagements,
    readyForExecution:
      !hasCriticalLoadFailure &&
      profileDone &&
      !hasBlockingWork &&
      Boolean(activeExecutionOrder || completedOrder) &&
      (activeOrders.every(ord => ord.state === 'COMPLETED' || engagements.some(e => e.id === ord.id && e.kind === 'ORDER' && e.ready_for_execution))),
  };
}

export function provisionRequirementsForOrder(
  order: OrderRecord,
  profileDone: boolean,
  now: string,
): EngagementRequirementRecord[] {
  const isStorefrontOrW03 =
    order.lines.some(
      (l) =>
        l.rate_id.toUpperCase().startsWith('W03') ||
        l.rate_id.toUpperCase().includes('LAUNCHSITE') ||
        l.rate_id.toUpperCase().includes('STOREFRONT') ||
        l.rate_id.toUpperCase().includes('ECOM'),
    ) ||
    order.commercial_context?.service_id === 'W03' ||
    Boolean(order.commercial_context?.rate_id?.includes('LAUNCHSITE')) ||
    order.brief_summary.toLowerCase().includes('storefront');

  const baseRequirements: EngagementRequirementRecord[] = [];

  if (isStorefrontOrW03) {
    baseRequirements.push(
      {
        id: `req_${order.id}_logo`,
        owner_id: order.owner_id,
        order_id: order.id,
        quote_id: null,
        requirement_key: 'STOREFRONT_BRAND_LOGO',
        category: 'BRAND_LOGO',
        title_en: 'Official Brand Vector Logo',
        title_bn: 'অফিসিয়াল ব্র্যান্ড লোগো',
        guidance_en: 'Upload your vector SVG or high-resolution PNG transparent logo for storefront headers and invoices.',
        guidance_bn: 'স্টোরফ্রন্ট হেডার ও রসিদের জন্য স্বচ্ছ ব্যাকগ্রাউন্ডের হাই-রেজোলিউশন লোগো আপলোড করুন।',
        required: true,
        status: 'REQUIRED',
        linked_asset_id: null,
        linked_product_ids: [],
        submission_note: '',
        review_note: '',
        submitted_at_utc: null,
        reviewed_at_utc: null,
        reviewed_by: null,
        created_at_utc: now,
        updated_at_utc: now,
      },
      {
        id: `req_${order.id}_skus`,
        owner_id: order.owner_id,
        order_id: order.id,
        quote_id: null,
        requirement_key: 'INITIAL_PRODUCT_CATALOG',
        category: 'PRODUCT_SKU',
        title_en: 'Starter Product Catalog or SKU List',
        title_bn: 'প্রাথমিক পণ্য তালিকা ও বিবরণ',
        guidance_en: 'Link at least 1-5 products from your business workspace or specify item details for initial staging.',
        guidance_bn: 'প্রাথমিক স্টোরফ্রন্ট সেটআপের জন্য ওয়ার্কস্পেস থেকে ১-৫টি পণ্য যুক্ত করুন।',
        required: true,
        status: 'REQUIRED',
        linked_asset_id: null,
        linked_product_ids: [],
        submission_note: '',
        review_note: '',
        submitted_at_utc: null,
        reviewed_at_utc: null,
        reviewed_by: null,
        created_at_utc: now,
        updated_at_utc: now,
      },
      {
        id: `req_${order.id}_domain`,
        owner_id: order.owner_id,
        order_id: order.id,
        quote_id: null,
        requirement_key: 'TECHNICAL_DOMAIN_DNS',
        category: 'DOMAIN_ACCESS',
        title_en: 'Custom Domain & Hosting Preferences',
        title_bn: 'ডোমেইন ও হোস্টিং তথ্য',
        guidance_en: 'Provide your custom domain registrar details or preferred staging subdomain.',
        guidance_bn: 'আপনার কাঙ্ক্ষিত ডোমেইন বা স্টোরফ্রন্ট সাবডোমেইনের নাম উল্লেখ করুন।',
        required: true,
        status: 'REQUIRED',
        linked_asset_id: null,
        linked_product_ids: [],
        submission_note: '',
        review_note: '',
        submitted_at_utc: null,
        reviewed_at_utc: null,
        reviewed_by: null,
        created_at_utc: now,
        updated_at_utc: now,
      },
      {
        id: `req_${order.id}_profile`,
        owner_id: order.owner_id,
        order_id: order.id,
        quote_id: null,
        requirement_key: 'BUSINESS_IDENTITY_CONTACT',
        category: 'PROFILE',
        title_en: 'Business Bio & Contact Details',
        title_bn: 'ব্যবসার বিবরণ ও যোগাযোগ',
        guidance_en: 'Verify official phone number, support email, and physical/registered address.',
        guidance_bn: 'ব্যবসার অফিসিয়াল ফোন, ইমেইল ও নিবন্ধিত ঠিকানা যাচাই করুন।',
        required: false,
        status: profileDone ? 'APPROVED' : 'REQUIRED',
        linked_asset_id: null,
        linked_product_ids: [],
        submission_note: profileDone ? 'Profile information pre-verified from business account' : '',
        review_note: profileDone ? 'Auto-approved from completed business profile' : '',
        submitted_at_utc: profileDone ? now : null,
        reviewed_at_utc: profileDone ? now : null,
        reviewed_by: profileDone ? 'SYSTEM' : null,
        created_at_utc: now,
        updated_at_utc: now,
      },
    );
  } else {
    baseRequirements.push(
      {
        id: `req_${order.id}_brief`,
        owner_id: order.owner_id,
        order_id: order.id,
        quote_id: null,
        requirement_key: 'PRIMARY_TECHNICAL_BRIEF',
        category: 'GOAL_BRIEF',
        title_en: 'Technical Brief & Workflow Specification',
        title_bn: 'টেকনিক্যাল ব্রিফ ও স্পেসিফিকেশন',
        guidance_en: 'Provide detailed project specifications, workflows, and desired milestones.',
        guidance_bn: 'প্রজেক্টের বিস্তারিত কাজের বিবরণ ও প্রত্যাশিত মাইলস্টোন উল্লেখ করুন।',
        required: true,
        status: 'REQUIRED',
        linked_asset_id: null,
        linked_product_ids: [],
        submission_note: '',
        review_note: '',
        submitted_at_utc: null,
        reviewed_at_utc: null,
        reviewed_by: null,
        created_at_utc: now,
        updated_at_utc: now,
      },
      {
        id: `req_${order.id}_assets`,
        owner_id: order.owner_id,
        order_id: order.id,
        quote_id: null,
        requirement_key: 'BRAND_IDENTITY_ASSET',
        category: 'BRAND_LOGO',
        title_en: 'Brand Assets & Guidelines',
        title_bn: 'ব্র্যান্ড অ্যাসেট ও গাইডলাইন',
        guidance_en: 'Upload logo or brand guidelines relevant to this engagement.',
        guidance_bn: 'প্রজেক্টের প্রয়োজনে লোগো বা ব্র্যান্ড গাইডলাইন আপলোড করুন।',
        required: false,
        status: 'REQUIRED',
        linked_asset_id: null,
        linked_product_ids: [],
        submission_note: '',
        review_note: '',
        submitted_at_utc: null,
        reviewed_at_utc: null,
        reviewed_by: null,
        created_at_utc: now,
        updated_at_utc: now,
      },
      {
        id: `req_${order.id}_credentials`,
        owner_id: order.owner_id,
        order_id: order.id,
        quote_id: null,
        requirement_key: 'CREDENTIALS_AND_ACCESS',
        category: 'CUSTOM',
        title_en: 'Integration Credentials & API Keys',
        title_bn: 'ইন্টিগ্রেশন ক্রেডেনশিয়াল ও এক্সেস',
        guidance_en: 'Provide staging or sandboxed access credentials required for implementation.',
        guidance_bn: 'বাস্তবায়নের জন্য প্রয়োজনীয় টেস্ট এনভায়রনমেন্ট ক্রেডেনশিয়াল প্রদান করুন।',
        required: false,
        status: 'REQUIRED',
        linked_asset_id: null,
        linked_product_ids: [],
        submission_note: '',
        review_note: '',
        submitted_at_utc: null,
        reviewed_at_utc: null,
        reviewed_by: null,
        created_at_utc: now,
        updated_at_utc: now,
      },
    );
  }

  return baseRequirements;
}

