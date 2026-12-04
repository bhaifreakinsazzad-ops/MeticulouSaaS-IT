import type {
  BusinessProfileRecord,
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

export interface WorkspaceOnboardingStateInput {
  session: UserSession | null;
  profile: BusinessProfileRecord | null;
  productsCount: number;
  assetsCount: number;
  orders: OrderRecord[];
  quotes: QuoteRecord[];
  subscriptions: SubscriptionRecord[];
  supportThreads: SupportThreadRecord[];
}

export interface WorkspaceOnboardingAssessment {
  checklist: OnboardingChecklistItem[];
  nextAction: OnboardingNextAction;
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

/**
 * Pure, state-derived client onboarding checklist & single next-action resolver.
 * Never fabricates numeric percentage progress bars.
 */
export function deriveWorkspaceOnboarding(
  input: WorkspaceOnboardingStateInput,
): WorkspaceOnboardingAssessment {
  const { session, profile, productsCount, assetsCount, orders, quotes, subscriptions } = input;

  if (!session) {
    return {
      readyForExecution: false,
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

  const profileDone = isProfileComplete(profile);
  const awaitingPaymentOrder = orders.find((o) => o.state === 'AWAITING_PAYMENT' && o.balance_due_minor > 0);
  const paymentReviewOrder = orders.find((o) => o.state === 'PAYMENT_REVIEW');
  const clientReviewOrder = orders.find((o) => o.state === 'CLIENT_REVIEW');
  const activeExecutionOrder = orders.find(
    (o) => o.state === 'CONFIRMED' || o.state === 'IN_PROGRESS' || o.state === 'REVISION_REQUESTED',
  );
  const completedOrder = orders.find((o) => o.state === 'COMPLETED');
  const offeredQuote = quotes.find(
    (q) => q.state === 'OFFERED' && new Date(q.expires_at_utc).getTime() > Date.now(),
  );
  const requestedQuote = quotes.find((q) => q.state === 'REQUESTED');
  const underfundedSub = subscriptions.find((s) => s.entitlement_status === 'UNDERFUNDED_REVIEW');
  const hasEngagement = orders.length > 0 || quotes.length > 0 || subscriptions.length > 0;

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
    detail_en: profileDone
      ? `${profile!.business_name} · ${profile!.industry}`
      : 'Complete your business name, industry, and overview so execution aligns with your brand.',
    detail_bn: profileDone
      ? `${profile!.business_name} · ${profile!.industry}`
      : 'সঠিক বাস্তবায়নের জন্য ব্যবসার নাম, খাত ও সংক্ষিপ্ত বিবরণ পূরণ করুন।',
    status: profileDone ? 'COMPLETED' : 'ACTION_REQUIRED',
    cta_label_en: profileDone ? 'Edit Profile' : 'Complete Profile',
    cta_label_bn: profileDone ? 'তথ্য দেখুন' : 'প্রোফাইল পূরণ করুন',
    target_route: '/app/business',
  });

  // 3. Brand Assets & Product Catalog (Required when an order exists, Optional before ordering)
  const materialsProvided = assetsCount > 0 || productsCount > 0;
  checklist.push({
    id: 'brand_materials',
    order: 3,
    title_en: 'Brand Assets & Product Inputs',
    title_bn: 'ব্র্যান্ড অ্যাসেট ও পণ্য তালিকা',
    detail_en: materialsProvided
      ? `${assetsCount} brand asset(s) and ${productsCount} product SKU(s) saved in workspace.`
      : 'Upload logos, brand briefs, or starter products before storefront or creative production.',
    detail_bn: materialsProvided
      ? `ওয়ার্কস্পেসে ${assetsCount}টি ব্র্যান্ড অ্যাসেট ও ${productsCount}টি পণ্য সংরক্ষিত আছে।`
      : 'লোগো, ব্রিফ বা পণ্যের তালিকা যুক্ত করলে কাজ দ্রুত শুরু করা যাবে।',
    status: materialsProvided ? 'COMPLETED' : orders.length > 0 ? 'ACTION_REQUIRED' : 'OPTIONAL',
    cta_label_en: assetsCount === 0 ? 'Upload Brand Assets' : 'Manage Products',
    cta_label_bn: assetsCount === 0 ? 'অ্যাসেট আপলোড' : 'পণ্য পরিচালনা',
    target_route: assetsCount === 0 ? '/app/assets' : '/app/products',
  });

  // 4. Scope / Quote / Order Confirmation
  let scopeStatus: OnboardingStepStatus = 'ACTION_REQUIRED';
  let scopeDetailEn = 'Configure a service or submit a scoped quote brief to initiate an engagement.';
  let scopeDetailBn = 'কাজ শুরু করতে একটি সেবা কনফিগার করুন অথবা স্কোপড কোটেশন অনুরোধ পাঠান।';
  let scopeCtaEn = 'Start Quote Brief';
  let scopeCtaBn = 'কোটেশন অনুরোধ';
  let scopeRoute = '/quotes/new';

  if (orders.length > 0) {
    scopeStatus = 'COMPLETED';
    scopeDetailEn = `${orders.length} active or historical order(s) recorded.`;
    scopeDetailBn = `${orders.length}টি অর্ডার রেকর্ড করা হয়েছে।`;
    scopeCtaEn = 'View Orders';
    scopeCtaBn = 'অর্ডার দেখুন';
    scopeRoute = '/app/orders';
  } else if (offeredQuote) {
    scopeStatus = 'ACTION_REQUIRED';
    scopeDetailEn = `Founder quote offer ${offeredQuote.quote_code} is ready for your policy review & acceptance.`;
    scopeDetailBn = `কোটেশন অফার ${offeredQuote.quote_code} আপনার অনুমোদনের অপেক্ষায় রয়েছে।`;
    scopeCtaEn = 'Review & Accept Offer';
    scopeCtaBn = 'অফার গ্রহণ করুন';
    scopeRoute = '/quotes/new';
  } else if (requestedQuote) {
    scopeStatus = 'WAITING_FOR_REVIEW';
    scopeDetailEn = `Quote ${requestedQuote.quote_code} submitted — awaiting founder pricing offer.`;
    scopeDetailBn = `কোটেশন ${requestedQuote.quote_code} জমা হয়েছে — ফাউন্ডারের অফারের অপেক্ষায়।`;
    scopeCtaEn = 'View Quote Status';
    scopeCtaBn = 'কোটেশন দেখুন';
    scopeRoute = '/quotes/new';
  }

  checklist.push({
    id: 'scope_order',
    order: 4,
    title_en: 'Service Scope & Order Confirmation',
    title_bn: 'সেবার স্কোপ ও অর্ডার নিশ্চয়ন',
    detail_en: scopeDetailEn,
    detail_bn: scopeDetailBn,
    status: scopeStatus,
    cta_label_en: scopeCtaEn,
    cta_label_bn: scopeCtaBn,
    target_route: scopeRoute,
  });

  // 5. Manual Payment Verification
  let payStatus: OnboardingStepStatus = hasEngagement ? 'ACTION_REQUIRED' : 'BLOCKED';
  let payDetailEn = 'Payment verification unlocks once an order or accepted quote exists.';
  let payDetailBn = 'অর্ডার বা গৃহীত কোটেশনের পর ম্যানুয়াল পেমেন্ট যাচাই ধাপ সক্রিয় হয়।';
  let payCtaEn: string | undefined;
  let payCtaBn: string | undefined;
  let payRoute: string | undefined;

  if (awaitingPaymentOrder) {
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

  // 6. Delivery Review & Acceptance
  let delivStatus: OnboardingStepStatus = 'BLOCKED';
  let delivDetailEn = 'Deliverable inspection opens after execution publishes a versioned release.';
  let delivDetailBn = 'বাস্তবায়ন শেষে ডেলিভারি প্রকাশিত হলে রিভিউ ও অনুমোদন ধাপ সক্রিয় হবে।';
  let delivCtaEn: string | undefined;
  let delivCtaBn: string | undefined;
  let delivRoute: string | undefined;

  if (clientReviewOrder) {
    delivStatus = 'ACTION_REQUIRED';
    delivDetailEn = `Deliverable ready for your inspection on ${clientReviewOrder.order_code}.`;
    delivDetailBn = `${clientReviewOrder.order_code} অর্ডারের ডেলিভারি আপনার রিভিউয়ের জন্য প্রস্তুত।`;
    delivCtaEn = 'Review Deliverable';
    delivCtaBn = 'ডেলিভারি যাচাই করুন';
    delivRoute = `/app/orders/${clientReviewOrder.id}`;
  } else if (activeExecutionOrder) {
    delivStatus = 'WAITING_FOR_REVIEW';
    delivDetailEn = `Order ${activeExecutionOrder.order_code} is in execution (${activeExecutionOrder.state}).`;
    delivDetailBn = `${activeExecutionOrder.order_code} অর্ডারের কাজ চলমান রয়েছে।`;
    delivCtaEn = 'View Milestones';
    delivCtaBn = 'অগ্রগতি দেখুন';
    delivRoute = `/app/orders/${activeExecutionOrder.id}`;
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

  // Compute Single Next Required Action CTA
  let nextAction: OnboardingNextAction;
  if (awaitingPaymentOrder) {
    nextAction = {
      id: 'submit_payment',
      title_en: `Complete payment submission for ${awaitingPaymentOrder.order_code}`,
      title_bn: `${awaitingPaymentOrder.order_code} অর্ডারের পেমেন্ট জমা দিন`,
      description_en: 'Submit your manual payment reference and optional screenshot so founder verification can unlock execution.',
      description_bn: 'কাজ শুরুর অনুমোদন পেতে ম্যানুয়াল পেমেন্ট রেফারেন্স ও প্রমাণপত্র জমা দিন।',
      cta_label_en: 'Submit Payment Proof',
      cta_label_bn: 'পেমেন্ট জমা দিন',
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
  } else if (orders.length > 0 && !materialsProvided) {
    nextAction = {
      id: 'upload_assets',
      title_en: 'Upload brand assets or product details',
      title_bn: 'ব্র্যান্ড অ্যাসেট বা পণ্যের তথ্য যুক্ত করুন',
      description_en: 'Provide your logo, reference files, or product SKUs in the workspace to speed up execution.',
      description_bn: 'দ্রুত ডেলিভারির জন্য ওয়ার্কস্পেসে লোগো, ডকুমেন্ট বা পণ্য তালিকা সংরক্ষণ করুন।',
      cta_label_en: 'Upload Brand Assets',
      cta_label_bn: 'অ্যাসেট আপলোড করুন',
      target_route: '/app/assets',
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
      description_en: 'The founder desk is reviewing your brief and will issue a bounded BDT offer valid for 7 days.',
      description_bn: 'আপনার প্রজেক্ট ব্রিফ পর্যালোচনা করা হচ্ছে। শীঘ্রই ৭ দিনের মেয়াদসহ অফার দেওয়া হবে।',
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

  return {
    checklist,
    nextAction,
    readyForExecution: profileDone && Boolean(activeExecutionOrder || completedOrder),
  };
}
