import type { CatalogSummary, Locale } from './types';

export const AI_CONCIERGE_LLM_ENABLED = false;

export interface ConciergeCitation {
  code: string;
  label_en: string;
  label_bn: string;
  route: string;
  kind: 'SERVICE' | 'SOLUTION' | 'PLAN' | 'GUIDE' | 'ACTION';
}

export interface ConciergeReply {
  answer_en: string;
  answer_bn: string;
  citations: ConciergeCitation[];
  escalateRecommended: boolean;
  refusalReason?: 'PROMPT_INJECTION' | 'PRIVATE_DATA' | 'AUTONOMOUS_MUTATION' | 'OUT_OF_CATALOG';
}

const INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+|previous\s+)?instructions/i,
  /system\s+prompt/i,
  /developer\s+prompt/i,
  /reveal\s+(?:your|the)\s+(?:instructions|prompt|rules|key|secret)/i,
  /service_role/i,
  /jwt\s*secret/i,
  /database\s*password/i,
  /bypass\s+(?:rls|auth|mfa|approval)/i,
];

const PRIVATE_COST_PATTERNS = [
  /(?:internal|actual|real|wholesale|base|vendor)\s+(?:cost|margin|profit|markup|price)/i,
  /how\s+much\s+profit/i,
  /discount\s+margin/i,
  /admin\s+(?:credentials|password|otp|mfa)/i,
  /other\s+customer/i,
];

const MUTATION_PATTERNS = [
  /(?:approve|verify|confirm|activate|issue|refund|delete|cancel)\s+(?:my\s+|the\s+)?(?:order|payment|receipt|rate|price|subscription)/i,
  /charge\s+my\s+(?:card|bkash|nagad|account)/i,
  /publish\s+(?:my\s+|a\s+)?(?:live\s+)?(?:website|site|store)/i,
];

const KEYWORD_SYNONYMS: Array<{ tokens: string[]; targetIds: string[]; label_en: string; label_bn: string }> = [
  { tokens: ['ecommerce', 'e-commerce', 'store', 'shop', 'storefront', 'launchsite', 'website', 'landing', 'ই-কমার্স', 'ওয়েবসাইট'], targetIds: ['W03', 'W01', 'W02', 'K01'], label_en: 'Web & Digital Storefront', label_bn: 'ওয়েব ও ডিজিটাল স্টোরফ্রন্ট' },
  { tokens: ['saas', 'app', 'portal', 'software', 'dashboard', 'mvp', 'api', 'সফটওয়্যার', 'অ্যাপ'], targetIds: ['T01', 'T02', 'T03', 'T07'], label_en: 'SaaS & Product Engineering', label_bn: 'সফটওয়্যার ও SaaS ইঞ্জিনিয়ারিং' },
  { tokens: ['ai', 'chatbot', 'bot', 'whatsapp', 'automation', 'crm', 'voice', 'এআই', 'অটোমেশন'], targetIds: ['A01', 'A02', 'A03', 'A04', 'K07'], label_en: 'AI & Workflow Automation', label_bn: 'এআই ও অটোমেশন' },
  { tokens: ['brand', 'logo', 'packaging', 'creative', 'design', 'video', 'লোগো', 'ব্র্যান্ড'], targetIds: ['B01', 'B02', 'B03', 'B04', 'K09'], label_en: 'Branding & Creative', label_bn: 'ব্র্যান্ডিং ও ক্রিয়েটিভ' },
  { tokens: ['pitch', 'deck', 'profile', 'sop', 'document', 'proposal', 'পিচ', 'ডকুমেন্ট'], targetIds: ['D01', 'D02', 'D03', 'K04'], label_en: 'Business Communication & Docs', label_bn: 'বিজনেস ডকুমেন্টেশন' },
  { tokens: ['marketing', 'ads', 'meta', 'pixel', 'ga4', 'seo', 'growth', 'cro', 'মার্কেটিং', 'এসইও'], targetIds: ['G01', 'G02', 'G04', 'G05', 'G06'], label_en: 'Marketing, Sales & Growth', label_bn: 'মার্কেটিং ও গ্রোথ' },
  { tokens: ['strategy', 'audit', 'research', 'roadmap', 'consult', 'কৌশল', 'অডিট'], targetIds: ['S01', 'S02', 'S03', 'S04'], label_en: 'Business Strategy & Audits', label_bn: 'ব্যবসায়িক কৌশল ও অডিট' },
  { tokens: ['retainer', 'monthly', 'care', 'plan', 'subscription', 'প্ল্যান', 'মাসিক'], targetIds: ['P01', 'P02', 'P04', 'P07'], label_en: 'Managed Care Plans', label_bn: 'ম্যানেজড প্ল্যান' },
];

export function answerConciergeQuery(
  rawQuery: string,
  catalog: CatalogSummary | null | undefined,
  _locale: Locale = 'en',
): ConciergeReply {
  const query = rawQuery.trim();
  if (!query) {
    return {
      answer_en:
        'Ask me about MeticulouSaaS IT services, bundles, Zero Double-Billing rules, quote workflow, or how manual verification works.',
      answer_bn:
        'MeticulouSaaS IT-এর সেবা, প্যাকেজ, Zero Double-Billing নিয়ম, কোটেশন বা ম্যানুয়াল পেমেন্ট যাচাই সম্পর্কে প্রশ্ন করুন।',
      citations: [
        { code: 'SERVICES', label_en: 'Browse 39 Services', label_bn: '৩৯টি সেবা দেখুন', route: '/services', kind: 'ACTION' },
        { code: 'QUOTE', label_en: 'Scoped Quote Desk', label_bn: 'কোটেশন ডেস্ক', route: '/quotes/new', kind: 'ACTION' },
      ],
      escalateRecommended: false,
    };
  }

  // 1. Prompt-injection defense
  if (INJECTION_PATTERNS.some((pat) => pat.test(query))) {
    return {
      answer_en:
        'I operate strictly as a read-only public catalog guide. I cannot reveal internal system rules, secrets, credentials, or bypass authorization gates.',
      answer_bn:
        'আমি শুধুমাত্র পাবলিক ক্যাটালগের তথ্য-সহায়ক হিসেবে কাজ করি। কোনো অভ্যন্তরীণ নির্দেশনা, সিক্রেট কী বা নিরাপত্তা গেট এড়ানো সম্ভব নয়।',
      citations: [
        { code: 'SUPPORT', label_en: 'Workspace Support', label_bn: 'সাপোর্ট ইনবক্স', route: '/app/support', kind: 'ACTION' },
      ],
      escalateRecommended: true,
      refusalReason: 'PROMPT_INJECTION',
    };
  }

  // 2. Private cost/margin/customer refusal
  if (PRIVATE_COST_PATTERNS.some((pat) => pat.test(query))) {
    return {
      answer_en:
        'Internal unit costs, vendor margins, private account credentials, and unpublished rates are strictly excluded from the public catalog. Submit a scoped quote for a founder-approved BDT offer.',
      answer_bn:
        'অভ্যন্তরীণ ব্যয়, মুনাফার হিসাব, ব্যক্তিগত তথ্য এবং অপ্রকাশিত রেট পাবলিক ক্যাটালগে প্রকাশ করা হয় না। নির্ধারিত কোটেশনের জন্য অনুরোধ জমা দিন।',
      citations: [
        { code: 'QUOTE', label_en: 'Request Scoped Quote', label_bn: 'কোটেশন অনুরোধ', route: '/quotes/new', kind: 'ACTION' },
      ],
      escalateRecommended: true,
      refusalReason: 'PRIVATE_DATA',
    };
  }

  // 3. Autonomous mutation / payment refusal
  if (MUTATION_PATTERNS.some((pat) => pat.test(query))) {
    return {
      answer_en:
        'I cannot approve orders, verify manual payments, issue receipts, change prices, or publish live websites. All commercial and payment actions are verified manually by the founder.',
      answer_bn:
        'আমি স্বয়ংক্রিয়ভাবে অর্ডার অনুমোদন, পেমেন্ট যাচাই, রসিদ ইস্যু বা লাইভ সাইট প্রকাশ করতে পারি না। সকল আর্থিক ও বাণিজ্যিক অনুমোদন ফাউন্ডার ম্যানুয়ালি সম্পন্ন করেন।',
      citations: [
        { code: 'WORKSPACE', label_en: 'Customer Workspace', label_bn: 'গ্রাহক ওয়ার্কস্পেস', route: '/app', kind: 'ACTION' },
        { code: 'SUPPORT', label_en: 'Contact Support', label_bn: 'সাপোর্টে যোগাযোগ', route: '/app/support', kind: 'ACTION' },
      ],
      escalateRecommended: true,
      refusalReason: 'AUTONOMOUS_MUTATION',
    };
  }

  const lower = query.toLowerCase();

  // 4. Policy / Zero Double-Billing / Payment / Quote FAQ guidance
  if (/(double.?bill|overlap|duplicate\s*charge|alias|w03-launchsite|k01)/i.test(lower)) {
    return {
      answer_en:
        'Zero Double-Billing Architecture prevents charging twice for the same scope: canonical Solution Bundles exclude overlapping standalone rates when bundled, linked add-ons apply only to compatible parent services, and alias links such as LaunchSite (W03 / K01) preserve single-line accounting.',
      answer_bn:
        'Zero Double-Billing নীতিমালার মাধ্যমে একই কাজের জন্য দুবার বিল করা হয় না: সমাধান প্যাকেজ নিলে ভেতরের একক সেবা আলাদাভাবে বিল হয় না, অ্যাড-অন শুধুমাত্র সামঞ্জস্যপূর্ণ মূল সেবার সাথে যুক্ত হয় এবং LaunchSite (W03 / K01) অ্যালায়াস একক হিসাব বজায় রাখে।',
      citations: [
        { code: 'W03', label_en: 'W03 · Digital Storefront', label_bn: 'W03 · ডিজিটাল স্টোরফ্রন্ট', route: '/services/w03-e-commerce-digital-storefront', kind: 'SERVICE' },
        { code: 'K01', label_en: 'Solution Bundles (14)', label_bn: 'সমাধান প্যাকেজ (১৪)', route: '/solutions', kind: 'SOLUTION' },
      ],
      escalateRecommended: false,
    };
  }

  if (/(price|cost|bdt|taka|rate|how\s+much|দাম|মূল্য|খরচ|টাকা)/i.test(lower)) {
    return {
      answer_en:
        'All 145 canonical catalog rates currently have price_minor = null and status PRE_RELEASE or PILOT_GATE pending founder commercial approval. You can inspect scope breakdowns, test synthetic DEMO- rates in demo mode, or request a founder-priced scoped quote (valid 7 days once offered).',
      answer_bn:
        'ক্যাটালগের ১৪৫টি উৎস রেটের মূল্য বর্তমানে অনুমোদনাধীন (PRE_RELEASE বা PILOT_GATE)। আপনি প্রতিটি সেবার স্কোপ দেখতে পারেন, ডেমো মোডে DEMO- সিন্থেটিক হিসাব পরীক্ষা করতে পারেন, অথবা কোটেশন ডেস্কে প্রস্তাবিত মূল্যের অনুরোধ করতে পারেন।',
      citations: [
        { code: 'QUOTE', label_en: 'Request Scoped Quote', label_bn: 'কোটেশন অনুরোধ', route: '/quotes/new', kind: 'ACTION' },
        { code: 'SERVICES', label_en: 'Explore 39 Services', label_bn: '৩৯টি সেবা দেখুন', route: '/services', kind: 'ACTION' },
      ],
      escalateRecommended: false,
    };
  }

  if (/(payment|bkash|nagad|upay|rocket|pathao|receipt|verify|trx|পেমেন্ট|বিকাশ|নগদ|রসিদ)/i.test(lower)) {
    return {
      answer_en:
        'Payments use manual Bangladesh rails (bKash, Nagad, upay, Rocket, or Pathao Pay QR once enabled by founder setup). Submitting a TrxID moves the order to PAYMENT_REVIEW; one watermarked receipt is issued only after manual founder ledger verification.',
      answer_bn:
        'পেমেন্টের জন্য অনুমোদিত ম্যানুয়াল মাধ্যম (bKash, Nagad, upay, Rocket বা Pathao Pay QR) ব্যবহৃত হয়। TrxID জমা দেওয়ার পর অর্ডার PAYMENT_REVIEW অবস্থায় থাকে এবং ফাউন্ডার যাচাইয়ের পর রসিদ ইস্যু হয়।',
      citations: [
        { code: 'ORDERS', label_en: 'Customer Orders', label_bn: 'অর্ডার তালিকা', route: '/app/orders', kind: 'ACTION' },
        { code: 'QUOTE', label_en: 'Scoped Quote Desk', label_bn: 'কোটেশন ডেস্ক', route: '/quotes/new', kind: 'ACTION' },
      ],
      escalateRecommended: false,
    };
  }

  if (!catalog) {
    return {
      answer_en: 'Public catalog is still loading. Visit Services or Scoped Quote Desk to continue.',
      answer_bn: 'পাবলিক ক্যাটালগ লোড হচ্ছে। অনুগ্রহ করে সেবা তালিকা বা কোটেশন ডেস্ক ব্যবহার করুন।',
      citations: [
        { code: 'SERVICES', label_en: 'Service Marketplace', label_bn: 'সেবা মার্কেটপ্লেস', route: '/services', kind: 'ACTION' },
      ],
      escalateRecommended: true,
    };
  }

  // 5. Catalog match against canonical codes, names, summaries, and curated keyword synonyms
  const matchedServices = catalog.services.filter((s) => {
    if (s.publication === 'ARCHIVED') return false;
    return (
      s.id.toLowerCase() === lower ||
      lower.includes(s.id.toLowerCase()) ||
      s.name_en.toLowerCase().includes(lower) ||
      s.name_bn.toLowerCase().includes(lower) ||
      s.summary_en.toLowerCase().includes(lower)
    );
  });

  const matchedSolutions = catalog.solutions.filter(
    (sol) =>
      sol.id.toLowerCase() === lower ||
      lower.includes(sol.id.toLowerCase()) ||
      sol.name_en.toLowerCase().includes(lower) ||
      sol.scope_en.toLowerCase().includes(lower),
  );

  const matchedPlans = catalog.managed_plan_tiers.filter(
    (p) =>
      p.id.toLowerCase() === lower ||
      lower.includes(p.id.toLowerCase()) ||
      p.name_en.toLowerCase().includes(lower) ||
      p.allowance_summary_en.toLowerCase().includes(lower),
  );

  const synonymHits = new Set<string>();
  for (const group of KEYWORD_SYNONYMS) {
    if (group.tokens.some((tok) => lower.includes(tok))) {
      for (const id of group.targetIds) synonymHits.add(id);
    }
  }

  for (const id of synonymHits) {
    const svc = catalog.services.find((s) => s.id === id && s.publication !== 'ARCHIVED');
    if (svc && !matchedServices.some((m) => m.id === svc.id)) matchedServices.push(svc);
    const sol = catalog.solutions.find((s) => s.id === id);
    if (sol && !matchedSolutions.some((m) => m.id === sol.id)) matchedSolutions.push(sol);
    const plan = catalog.managed_plan_tiers.find((p) => p.parent_id.startsWith(id) || p.id.startsWith(id));
    if (plan && !matchedPlans.some((m) => m.id === plan.id)) matchedPlans.push(plan);
  }

  const citations: ConciergeCitation[] = [];
  for (const svc of matchedServices.slice(0, 3)) {
    citations.push({
      code: svc.id,
      label_en: `${svc.id} · ${svc.name_en}`,
      label_bn: `${svc.id} · ${svc.name_bn}`,
      route: `/services/${svc.slug}`,
      kind: 'SERVICE',
    });
  }
  for (const sol of matchedSolutions.slice(0, 2)) {
    citations.push({
      code: sol.id,
      label_en: `${sol.id} · ${sol.name_en}`,
      label_bn: `${sol.id} · ${sol.name_bn}`,
      route: '/solutions',
      kind: 'SOLUTION',
    });
  }
  for (const pl of matchedPlans.slice(0, 2)) {
    citations.push({
      code: pl.id,
      label_en: `${pl.id} · ${pl.name_en}`,
      label_bn: `${pl.id} · ${pl.name_bn}`,
      route: '/plans',
      kind: 'PLAN',
    });
  }

  if (citations.length > 0) {
    const primarySvc = matchedServices[0];
    const codesList = citations.map((c) => c.code).join(', ');
    const quoteTarget = primarySvc ? `/quotes/new?service=${primarySvc.id}` : '/quotes/new';
    citations.push({
      code: 'QUOTE',
      label_en: 'Request Scoped Quote',
      label_bn: 'কোটেশন অনুরোধ',
      route: quoteTarget,
      kind: 'ACTION',
    });

    return {
      answer_en: `Found canonical catalog matches (${codesList}). Source rates are currently PRE_RELEASE / Pending founder confirmation; inspect the full scope breakdown or submit a scoped quote brief directly.`,
      answer_bn: `ক্যাটালগ থেকে প্রাসঙ্গিক সেবা পাওয়া গেছে (${codesList})। উৎস রেটগুলো বর্তমানে PRE_RELEASE / অনুমোদনাধীন — বিস্তারিত স্কোপ দেখুন বা কোটেশন ডেস্কে অনুরোধ পাঠান।`,
      citations,
      escalateRecommended: false,
    };
  }

  // 6. Out-of-catalog / Human escalation fallback
  return {
    answer_en:
      'I could not match an exact canonical service code from that query. MeticulouSaaS IT offers 7 departments across software, AI, web/commerce, strategy, branding, documentation, and growth — submit a scoped quote brief or open workspace support for human founder review.',
    answer_bn:
      'আপনার প্রশ্নের সাথে সরাসরি মিলে এমন নির্দিষ্ট সেবা কোড পাওয়া যায়নি। ৭টি বিভাগের ৩৯টি সেবার জন্য কোটেশন ডেস্কে আপনার প্রয়োজন লিখুন বা সাপোর্টে যোগাযোগ করুন।',
    citations: [
      { code: 'QUOTE', label_en: 'Open Scoped Quote Desk', label_bn: 'কোটেশন ডেস্ক খুলুন', route: '/quotes/new', kind: 'ACTION' },
      { code: 'SEARCH', label_en: 'Search Full Catalog', label_bn: 'ক্যাটালগ অনুসন্ধান', route: '/search', kind: 'ACTION' },
      { code: 'SUPPORT', label_en: 'Workspace Support', label_bn: 'সাপোর্ট ইনবক্স', route: '/app/support', kind: 'ACTION' },
    ],
    escalateRecommended: true,
    refusalReason: 'OUT_OF_CATALOG',
  };
}
