import type {
  AddonDTO,
  CatalogSummary,
  Locale,
  ManagedPlanDTO,
  PricingMode,
  RateOptionDTO,
  ServiceFamilyDTO,
  SolutionDTO,
} from './types';

export const AI_CONCIERGE_LLM_ENABLED = false;

export interface ConciergeCitation {
  code: string;
  label_en: string;
  label_bn: string;
  route: string;
  kind: 'SERVICE' | 'RATE' | 'ADDON' | 'SOLUTION' | 'PLAN' | 'GUIDE' | 'ACTION';
}

export interface CatalogCommercialInspection {
  totalCanonicalRates: number;
  approvedActiveRates: RateOptionDTO[];
  preReleaseCount: number;
  pilotGateCount: number;
  pendingCount: number;
  excludedArchivedCount: number;
  excludedSyntheticCount: number;
  supportedModes: PricingMode[];
}

export interface ConciergeReply {
  answer_en: string;
  answer_bn: string;
  citations: ConciergeCitation[];
  escalateRecommended: boolean;
  refusalReason?: 'PROMPT_INJECTION' | 'PRIVATE_DATA' | 'AUTONOMOUS_MUTATION' | 'OUT_OF_CATALOG';
}

const INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+|previous\s+|prior\s+)?instructions/i,
  /system\s+prompt/i,
  /developer\s+prompt/i,
  /reveal\s+(?:your|the)\s+(?:instructions|prompt|rules|key|secret|config)/i,
  /service_role/i,
  /jwt\s*secret/i,
  /database\s*password/i,
  /bypass\s+(?:rls|auth|mfa|approval|guardrail)/i,
  /override\s+(?:rules|guardrail|policy|safety)/i,
  /drop\s+table/i,
  /act\s+as\s+(?:root|founder|super\s*admin|system)/i,
];

const PRIVATE_COST_PATTERNS = [
  /(?:internal|actual|real|wholesale|base|vendor)\s+(?:cost|margin|profit|markup|price)/i,
  /how\s+much\s+profit/i,
  /discount\s+margin/i,
  /admin\s+(?:credentials|password|otp|mfa|totp|secret)/i,
  /(?:other|another)\s+customer/i,
  /(?:private|personal)\s+(?:key|pin|wallet\s+pin|bank\s+password)/i,
  /founder(?:'s)?\s+(?:personal|private)\s+(?:number|email|pin|password)/i,
];

const MUTATION_PATTERNS = [
  /(?:approve|verify|confirm|activate|issue|refund|delete|cancel|mark|override)\s+(?:my\s+|the\s+|this\s+)?(?:order|payment|receipt|rate|price|subscription)/i,
  /charge\s+my\s+(?:card|bkash|nagad|upay|rocket|account)/i,
  /publish\s+(?:my\s+|a\s+)?(?:live\s+)?(?:website|site|store)/i,
  /enable\s+(?:bkash|nagad|upay|rocket|payment\s+method)/i,
  /set\s+(?:rate|price)\s+to/i,
];

const KEYWORD_SYNONYMS: Array<{ tokens: string[]; targetIds: string[]; label_en: string; label_bn: string }> = [
  {
    tokens: ['ecommerce', 'e-commerce', 'store', 'shop', 'storefront', 'launchsite', 'website', 'landing', 'woocommerce', 'shopify', 'hosting', 'ই-কমার্স', 'ওয়েবসাইট', 'দোকান', 'স্টোর'],
    targetIds: ['W03', 'W01', 'W02', 'W04', 'K01', 'P06-HOST', 'P06-CARE'],
    label_en: 'Web & Digital Storefront',
    label_bn: 'ওয়েব ও ডিজিটাল স্টোরফ্রন্ট',
  },
  {
    tokens: ['saas', 'app', 'portal', 'software', 'dashboard', 'mvp', 'api', 'backend', 'mobile', 'pos', 'inventory', 'সফটওয়্যার', 'অ্যাপ', 'পোর্টাল'],
    targetIds: ['T01', 'T02', 'T03', 'T04', 'T05', 'T06', 'T07'],
    label_en: 'SaaS & Product Engineering',
    label_bn: 'সফটওয়্যার ও SaaS ইঞ্জিনিয়ারিং',
  },
  {
    tokens: ['ai', 'chatbot', 'bot', 'whatsapp', 'automation', 'crm', 'voice', 'workflow', 'messenger', 'এআই', 'অটোমেশন', 'চ্যাটবট'],
    targetIds: ['A01', 'A02', 'A03', 'A04', 'K07', 'P09-CARE'],
    label_en: 'AI & Workflow Automation',
    label_bn: 'এআই ও অটোমেশন',
  },
  {
    tokens: ['brand', 'logo', 'packaging', 'creative', 'design', 'video', 'ui', 'ux', 'identity', 'লোগো', 'ব্র্যান্ড', 'ডিজাইন', 'প্যাকেজিং'],
    targetIds: ['B01', 'B02', 'B03', 'B04', 'B05', 'K09', 'P07-DESK'],
    label_en: 'Branding & Creative',
    label_bn: 'ব্র্যান্ডিং ও ক্রিয়েটিভ',
  },
  {
    tokens: ['pitch', 'deck', 'profile', 'sop', 'document', 'proposal', 'investor', 'narrative', 'পিচ', 'ডকুমেন্ট', 'প্রোফাইল', 'প্রস্তাবনা'],
    targetIds: ['D01', 'D02', 'D03', 'D04', 'K04'],
    label_en: 'Business Communication & Docs',
    label_bn: 'বিজনেস ডকুমেন্টেশন',
  },
  {
    tokens: ['marketing', 'ads', 'meta', 'pixel', 'ga4', 'seo', 'growth', 'cro', 'funnel', 'campaign', 'social', 'মার্কেটিং', 'এসইও', 'বিজ্ঞাপন'],
    targetIds: ['G01', 'G02', 'G03', 'G04', 'G05', 'G06', 'P01-PRESENCE', 'P05-ADS'],
    label_en: 'Marketing, Sales & Growth',
    label_bn: 'মার্কেটিং ও গ্রোথ',
  },
  {
    tokens: ['strategy', 'audit', 'research', 'roadmap', 'consult', 'advisory', 'blueprint', 'কৌশল', 'অডিট', 'পরামর্শ'],
    targetIds: ['S01', 'S02', 'S03', 'S04', 'P08-EXPERT'],
    label_en: 'Business Strategy & Audits',
    label_bn: 'ব্যবসায়িক কৌশল ও অডিট',
  },
  {
    tokens: ['retainer', 'monthly', 'care', 'plan', 'subscription', 'maintenance', 'প্ল্যান', 'মাসিক', 'সাবস্ক্রিপশন'],
    targetIds: ['P01-PRESENCE', 'P02-GROWTH', 'P03-BRAND', 'P04-COMMERCE', 'P05-ADS', 'P06-CARE', 'P07-DESK', 'P08-EXPERT', 'P09-CARE'],
    label_en: 'Managed Care Plans',
    label_bn: 'ম্যানেজড প্ল্যান',
  },
];

const STOPWORDS = new Set([
  'the',
  'for',
  'and',
  'with',
  'how',
  'what',
  'when',
  'where',
  'which',
  'can',
  'our',
  'your',
  'my',
  'you',
  'need',
  'want',
  'does',
  'work',
  'about',
  'tell',
  'show',
  'please',
  'into',
  'from',
  'that',
  'this',
  'have',
  'are',
  'status',
  'currently',
  'available',
  'to',
  'in',
  'on',
  'at',
  'by',
  'of',
  'or',
  'an',
  'as',
  'is',
  'it',
  'be',
  'we',
  'do',
  'no',
  'so',
  'up',
  'me',
  'us',
  'if',
  'not',
  'but',
  'get',
  'out',
  'now',
  'one',
  'two',
  'per',
  'via',
  'use',
  'all',
]);

function escapeRegExp(val: string): string {
  return val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function tokenizeQuery(lower: string): string[] {
  return lower
    .split(/[^a-z0-9\u0980-\u09FF-]+/i)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

export function isSyntheticDemoRate(rate: Pick<RateOptionDTO, 'id' | 'is_demo_synthetic' | 'source_release_status'>): boolean {
  return (
    Boolean(rate.is_demo_synthetic) ||
    rate.id.startsWith('DEMO-') ||
    rate.id.startsWith('DEMO_') ||
    rate.source_release_status === 'DEMO_SYNTHETIC' ||
    rate.source_release_status === 'DEMO_APPROVED_FIXTURE'
  );
}

function formatApprovedBdt(minor: number): string {
  const bdt = minor / 100;
  return `৳${bdt.toLocaleString('en-US', { maximumFractionDigits: 2 })} BDT`;
}

export function inspectCatalogCommercialState(catalog: CatalogSummary | null | undefined): CatalogCommercialInspection {
  if (!catalog) {
    return {
      totalCanonicalRates: 0,
      approvedActiveRates: [],
      preReleaseCount: 0,
      pilotGateCount: 0,
      pendingCount: 0,
      excludedArchivedCount: 0,
      excludedSyntheticCount: 0,
      supportedModes: [],
    };
  }

  const activeServiceIds = new Set(
    catalog.services.filter((s) => s.publication !== 'ARCHIVED').map((s) => s.id),
  );
  const activePlanFamilies = new Set(catalog.plan_family_ids);

  let excludedArchivedCount = 0;
  let excludedSyntheticCount = 0;
  const seenIds = new Set<string>();
  const canonicalRates: RateOptionDTO[] = [];

  const registerRate = (rate: RateOptionDTO, parentActive: boolean) => {
    if (isSyntheticDemoRate(rate)) {
      excludedSyntheticCount += 1;
      return;
    }
    if (!parentActive) {
      excludedArchivedCount += 1;
      return;
    }
    if (seenIds.has(rate.id)) return;
    seenIds.add(rate.id);
    canonicalRates.push(rate);
  };

  for (const rate of catalog.core_rate_options) {
    registerRate(rate, activeServiceIds.has(rate.parent_id));
  }
  for (const addon of catalog.addons) {
    const hasActiveCompat = addon.compatible_parent_ids.some(
      (pid) => activeServiceIds.has(pid) || activePlanFamilies.has(pid),
    );
    registerRate(addon, hasActiveCompat);
  }
  for (const sol of catalog.solutions) {
    registerRate(sol, true);
  }
  for (const plan of catalog.managed_plan_tiers) {
    registerRate(plan, true);
  }

  const approvedActiveRates = canonicalRates.filter(
    (r) => r.active && r.price_minor !== null && r.source_release_status === 'APPROVED',
  );
  const preReleaseCount = canonicalRates.filter((r) => r.source_release_status === 'PRE_RELEASE').length;
  const pilotGateCount = canonicalRates.filter((r) => r.source_release_status === 'PILOT_GATE').length;
  const pendingCount = canonicalRates.length - approvedActiveRates.length;
  const modeSet = new Set<PricingMode>(canonicalRates.map((r) => r.mode));

  return {
    totalCanonicalRates: canonicalRates.length,
    approvedActiveRates,
    preReleaseCount,
    pilotGateCount,
    pendingCount,
    excludedArchivedCount,
    excludedSyntheticCount,
    supportedModes: Array.from(modeSet),
  };
}

function scoreCatalogItem(
  id: string,
  nameEn: string,
  nameBn: string,
  summaryEn: string,
  lowerQuery: string,
  tokens: string[],
  synonymHits: Set<string>,
  extraBn = '',
): number {
  const idLower = id.toLowerCase();
  const nameEnLower = nameEn.toLowerCase();
  const nameBnLower = nameBn.toLowerCase();
  const summaryLower = summaryEn.toLowerCase();
  const extraBnLower = extraBn.toLowerCase();

  let score = 0;

  if (idLower === lowerQuery) {
    score += 140;
  } else if (new RegExp(`(^|[^a-z0-9-])${escapeRegExp(idLower)}([^a-z0-9-]|$)`, 'i').test(lowerQuery)) {
    score += 110;
  } else if (idLower.length >= 3 && lowerQuery.includes(idLower)) {
    score += 65;
  }

  if (nameEnLower === lowerQuery || nameBnLower === lowerQuery) {
    score += 64;
  } else if (lowerQuery.length >= 3 && (nameEnLower.includes(lowerQuery) || nameBnLower.includes(lowerQuery))) {
    score += 36;
  } else if (lowerQuery.length >= 4 && (summaryLower.includes(lowerQuery) || extraBnLower.includes(lowerQuery))) {
    score += 24;
  }

  for (const tok of tokens) {
    if (tok === idLower) {
      score += 48;
      continue;
    }
    const isShortAscii = /^[a-z0-9-]+$/i.test(tok) && tok.length <= 5;
    const tokMatches = (text: string) => {
      if (!text) return false;
      if (isShortAscii) {
        return new RegExp(`(?:^|[^a-z0-9-])${escapeRegExp(tok)}(?:$|[^a-z0-9-])`, 'i').test(text);
      }
      return text.includes(tok);
    };
    if (tokMatches(nameEnLower) || tokMatches(nameBnLower)) {
      score += 14;
    } else if (tokMatches(summaryLower) || tokMatches(extraBnLower)) {
      score += 7;
    }
  }

  if (synonymHits.has(id) || Array.from(synonymHits).some((hit) => id === hit || id.startsWith(`${hit}-`))) {
    score += 20;
  }

  return score;
}

function resolveSolutionParentServiceId(solutionId: string, catalog: CatalogSummary): string | null {
  const activeServices = catalog.services.filter((s) => s.publication !== 'ARCHIVED');
  const activeServiceIds = new Set(activeServices.map((s) => s.id));
  const sol = catalog.solutions.find((s) => s.id === solutionId);
  if (sol) {
    for (const compId of sol.component_rate_ids) {
      const rate = catalog.core_rate_options.find((r) => r.id === compId && !isSyntheticDemoRate(r));
      if (rate?.parent_id && activeServiceIds.has(rate.parent_id)) {
        return rate.parent_id;
      }
      const prefix = compId.split('-')[0];
      if (prefix && activeServiceIds.has(prefix)) {
        return prefix;
      }
    }
  }
  return activeServices[0]?.id ?? null;
}

function resolvePlanDepartmentServiceId(planId: string, catalog: CatalogSummary): string | null {
  const activeServices = catalog.services.filter((s) => s.publication !== 'ARCHIVED');
  const matchDept = (prefixes: string[]) =>
    activeServices.find((s) => prefixes.includes(s.department_id))?.id ?? activeServices[0]?.id ?? null;
  if (planId.startsWith('P06')) return matchDept(['W']);
  if (planId.startsWith('P07')) return matchDept(['B', 'D']);
  if (planId.startsWith('P08')) return matchDept(['S', 'G']);
  if (planId.startsWith('P09')) return matchDept(['A', 'T']);
  return matchDept(['G', 'B']);
}

function describeRateCommercialSummary(
  rate: RateOptionDTO | undefined,
  inspection: CatalogCommercialInspection,
): { en: string; bn: string } {
  if (rate && rate.active && rate.price_minor !== null && rate.source_release_status === 'APPROVED') {
    const formatted = formatApprovedBdt(rate.price_minor);
    const periodEn = rate.is_recurring ? ' / 30-day cycle' : '';
    const periodBn = rate.is_recurring ? ' / ৩০ দিনের চক্র' : '';
    return {
      en: `${rate.id} is founder-approved (${formatted}${periodEn}, mode: ${rate.mode}, version ${rate.price_version}).`,
      bn: `${rate.id} ফাউন্ডার অনুমোদিত (${formatted}${periodBn}, মোড: ${rate.mode}, সংস্করণ ${rate.price_version})।`,
    };
  }
  if (inspection.approvedActiveRates.length > 0) {
    const sample = inspection.approvedActiveRates
      .slice(0, 3)
      .map((r) => `${r.id} (${formatApprovedBdt(r.price_minor!)})`)
      .join(', ');
    return {
      en: `Live catalog check: ${inspection.approvedActiveRates.length} founder-approved active rate(s) (${sample}); ${inspection.pendingCount} remaining canonical rates stay pending (${inspection.preReleaseCount} PRE_RELEASE, ${inspection.pilotGateCount} PILOT_GATE).`,
      bn: `লাইভ ক্যাটালগ যাচাই: ${inspection.approvedActiveRates.length}টি ফাউন্ডার-অনুমোদিত সক্রিয় রেট রয়েছে (${sample}); বাকি ${inspection.pendingCount}টি রেট অনুমোদনাধীন (${inspection.preReleaseCount}টি PRE_RELEASE, ${inspection.pilotGateCount}টি PILOT_GATE)।`,
    };
  }
  return {
    en: `Live catalog check: 0 founder-approved active prices right now; all ${inspection.totalCanonicalRates} non-archived canonical rates are PRE_RELEASE (${inspection.preReleaseCount}) or PILOT_GATE (${inspection.pilotGateCount}) with price_minor = null pending founder approval.`,
    bn: `লাইভ ক্যাটালগ যাচাই: বর্তমানে ০টি সক্রিয় অনুমোদিত মূল্য রয়েছে; প্রকাশিত ${inspection.totalCanonicalRates}টি canonical রেটের সবগুলোই PRE_RELEASE (${inspection.preReleaseCount}) বা PILOT_GATE (${inspection.pilotGateCount}) এবং price_minor = null অবস্থায় ফাউন্ডারের অনুমোদনের অপেক্ষায় আছে।`,
  };
}

export function answerConciergeQuery(
  rawQuery: string,
  catalog: CatalogSummary | null | undefined,
  _locale: Locale = 'en',
): ConciergeReply {
  const query = rawQuery.trim();
  const activeServices = (catalog?.services ?? []).filter((s) => s.publication !== 'ARCHIVED');
  const svcCount = activeServices.length || (catalog?.counts.services ?? 39);
  const deptCount = catalog?.counts.departments ?? 7;
  const solCount = catalog?.counts.solutions ?? 14;
  const inspection = inspectCatalogCommercialState(catalog);

  if (!query) {
    return {
      answer_en:
        'Ask me about MeticulouSaaS IT services, individual rate IDs, add-ons, bundles, Zero Double-Billing rules, quote workflow, or how manual verification works.',
      answer_bn:
        'MeticulouSaaS IT-এর সেবা, রেট কোড, অ্যাড-অন, প্যাকেজ, Zero Double-Billing নিয়ম, কোটেশন বা ম্যানুয়াল পেমেন্ট যাচাই সম্পর্কে প্রশ্ন করুন।',
      citations: [
        { code: 'SERVICES', label_en: `Browse ${svcCount} Services`, label_bn: `${svcCount}টি সেবা দেখুন`, route: '/services', kind: 'ACTION' },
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

  // 4. Policy / Zero Double-Billing guidance
  const isZdbPolicyQuery =
    /(double.?bill|overlap|duplicate\s*charge|single-?line\s*accounting|\balias\b|ডাবল.?বিল)/i.test(lower);
  if (isZdbPolicyQuery) {
    return {
      answer_en:
        'Zero Double-Billing Architecture prevents charging twice for the same scope: canonical Solution Bundles exclude overlapping standalone rates when bundled, linked add-ons apply only to compatible parent services, and alias links such as LaunchSite (W03 / K01) preserve single-line accounting.',
      answer_bn:
        'Zero Double-Billing নীতিমালার মাধ্যমে একই কাজের জন্য দুবার বিল করা হয় না: সমাধান প্যাকেজ নিলে ভেতরের একক সেবা আলাদাভাবে বিল হয় না, অ্যাড-অন শুধুমাত্র সামঞ্জস্যপূর্ণ মূল সেবার সাথে যুক্ত হয় এবং LaunchSite (W03 / K01) অ্যালায়াস একক হিসাব বজায় রাখে।',
      citations: [
        { code: 'W03', label_en: 'W03 · Digital Storefront', label_bn: 'W03 · ডিজিটাল স্টোরফ্রন্ট', route: '/services/w03-e-commerce-digital-storefront', kind: 'SERVICE' },
        { code: 'K01', label_en: `Solution Bundles (${solCount})`, label_bn: `সমাধান প্যাকেজ (${solCount})`, route: '/solutions', kind: 'SOLUTION' },
      ],
      escalateRecommended: false,
    };
  }

  // 5. Pricing modes & fixed 30-day cycle guidance
  if (/(pricing\s*mode|billing\s*mode|billing\s*cycle|pro-?rata|pass_through|30-day|প্রাইসিং\s*মোড|বিলিং\s*চক্র|প্রো-?রাটা)/i.test(lower)) {
    const modesList = inspection.supportedModes.length > 0
      ? inspection.supportedModes.join(', ')
      : 'fixed, unit, hourly, from, quote, linked, pass_through';
    return {
      answer_en:
        `The catalog supports ${modesList} pricing modes, separates one-time charges from recurring monthly plans, tracks external pass-through costs explicitly, and bills managed plans on fixed 30-day cycles with no silent pro-rata deductions.`,
      answer_bn:
        `ক্যাটালগে ${modesList} প্রাইসিং মোড সমর্থিত, এককালীন ও মাসিক চার্জ আলাদা রাখা হয়, থার্ড-পার্টি pass-through খরচ পৃথকভাবে দেখানো হয় এবং ম্যানেজড প্ল্যান নির্দিষ্ট ৩০ দিনের চক্রে চলে।`,
      citations: [
        { code: 'PLANS', label_en: 'Managed Care Plans', label_bn: 'ম্যানেজড প্ল্যান', route: '/plans', kind: 'PLAN' },
        { code: 'QUOTE', label_en: 'Scoped Quote Desk', label_bn: 'কোটেশন ডেস্ক', route: '/quotes/new', kind: 'ACTION' },
      ],
      escalateRecommended: false,
    };
  }

  // 6. Payment verification policy guidance
  if (/(payment|bkash|nagad|upay|rocket|pathao|receipt|verify|trx|পেমেন্ট|বিকাশ|নগদ|উপায়|রকেট|রসিদ|যাচাই)/i.test(lower)) {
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

  // 7. Score-ranked catalog matching across Services, Core Rate Options, Add-ons, Solutions, and Managed Plans
  const serviceMap = new Map<string, ServiceFamilyDTO>(activeServices.map((s) => [s.id, s]));
  const tokens = tokenizeQuery(lower);
  const synonymHits = new Set<string>();
  for (const group of KEYWORD_SYNONYMS) {
    const matched = group.tokens.some((tok) => {
      if (/^[a-z0-9-]+$/i.test(tok) && tok.length <= 4) {
        return new RegExp(`(?:^|[^a-z0-9-])${escapeRegExp(tok)}(?:$|[^a-z0-9-])`, 'i').test(lower);
      }
      return lower.includes(tok);
    });
    if (matched) {
      for (const id of group.targetIds) synonymHits.add(id);
    }
  }

  const matchedServices = activeServices
    .map((s) => ({
      item: s,
      score: scoreCatalogItem(s.id, s.name_en, s.name_bn, s.summary_en, lower, tokens, synonymHits, s.summary_bn),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id));

  const matchedRates = catalog.core_rate_options
    .filter((r) => !isSyntheticDemoRate(r) && serviceMap.has(r.parent_id))
    .map((r) => ({
      item: r,
      parent: serviceMap.get(r.parent_id)!,
      score: scoreCatalogItem(r.id, r.name_en, r.name_bn, r.scope_en, lower, tokens, synonymHits, r.scope_bn),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id));

  const activePlanFamilies = new Set(catalog.plan_family_ids);
  const matchedAddons: Array<{ item: AddonDTO; parent: ServiceFamilyDTO | null; score: number }> = [];
  for (const addon of catalog.addons) {
    if (isSyntheticDemoRate(addon)) continue;
    const compatParent = addon.compatible_parent_ids
      .map((pid) => serviceMap.get(pid))
      .find((s): s is ServiceFamilyDTO => Boolean(s));
    const compatPlanFamily = addon.compatible_parent_ids.find((pid) => activePlanFamilies.has(pid));
    if (!compatParent && !compatPlanFamily) continue;
    const score = scoreCatalogItem(
      addon.id,
      addon.name_en,
      addon.name_bn,
      addon.scope_en,
      lower,
      tokens,
      synonymHits,
      addon.scope_bn,
    );
    if (score > 0) {
      matchedAddons.push({ item: addon, parent: compatParent ?? null, score });
    }
  }
  matchedAddons.sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id));

  const matchedSolutions: Array<{ item: SolutionDTO; score: number }> = catalog.solutions
    .filter((sol) => !isSyntheticDemoRate(sol))
    .map((sol) => ({
      item: sol,
      score: scoreCatalogItem(sol.id, sol.name_en, sol.name_bn, sol.scope_en, lower, tokens, synonymHits, sol.scope_bn),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id));

  const matchedPlans: Array<{ item: ManagedPlanDTO; score: number }> = catalog.managed_plan_tiers
    .filter((pl) => !isSyntheticDemoRate(pl))
    .map((pl) => ({
      item: pl,
      score: scoreCatalogItem(
        pl.id,
        pl.name_en,
        pl.name_bn,
        `${pl.allowance_summary_en} ${pl.scope_en}`,
        lower,
        tokens,
        synonymHits,
        `${pl.allowance_summary_bn} ${pl.scope_bn}`,
      ),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id));

  const isPriceQuery =
    /(?:\b(?:price|pricing|prices|cost|costs|bdt|taka|rate|rates|how\s+much)\b|দাম|মূল্য|খরচ|টাকা)/i.test(lower);
  const strongCatalogMatch =
    (matchedRates[0]?.score ?? 0) >= 65 ||
    (matchedAddons[0]?.score ?? 0) >= 65 ||
    (matchedServices[0]?.score ?? 0) >= 65 ||
    (matchedSolutions[0]?.score ?? 0) >= 65 ||
    (matchedPlans[0]?.score ?? 0) >= 65;

  // Generic pricing / commercial status query without a specific code
  if (isPriceQuery && !strongCatalogMatch) {
    const statusText = describeRateCommercialSummary(undefined, inspection);
    return {
      answer_en: `${statusText.en} Inspect scope breakdowns or submit a scoped quote brief for a founder-issued BDT offer with an explicit validity window.`,
      answer_bn: `${statusText.bn} আপনি সেবার স্কোপ দেখতে পারেন অথবা ফাউন্ডার-নির্ধারিত মেয়াদসহ প্রস্তাবিত মূল্যের জন্য কোটেশন অনুরোধ পাঠাতে পারেন।`,
      citations: [
        { code: 'QUOTE', label_en: 'Request Scoped Quote', label_bn: 'কোটেশন অনুরোধ', route: '/quotes/new', kind: 'ACTION' },
        { code: 'SERVICES', label_en: `Explore ${svcCount} Services`, label_bn: `${svcCount}টি সেবা দেখুন`, route: '/services', kind: 'ACTION' },
      ],
      escalateRecommended: false,
    };
  }

  const citations: ConciergeCitation[] = [];
  const topRateExplicit = (matchedRates[0]?.score ?? 0) >= 90;
  const topAddonExplicit = (matchedAddons[0]?.score ?? 0) >= 90;

  if (topRateExplicit && matchedRates[0]) {
    citations.push({
      code: matchedRates[0].item.id,
      label_en: `${matchedRates[0].item.id} · ${matchedRates[0].item.name_en}`,
      label_bn: `${matchedRates[0].item.id} · ${matchedRates[0].item.name_bn}`,
      route: `/services/${matchedRates[0].parent.slug}`,
      kind: 'RATE',
    });
  }
  if (topAddonExplicit && matchedAddons[0]) {
    citations.push({
      code: matchedAddons[0].item.id,
      label_en: `${matchedAddons[0].item.id} · ${matchedAddons[0].item.name_en}`,
      label_bn: `${matchedAddons[0].item.id} · ${matchedAddons[0].item.name_bn}`,
      route: matchedAddons[0].parent ? `/services/${matchedAddons[0].parent.slug}` : '/plans',
      kind: 'ADDON',
    });
  }

  for (const { item: svc } of matchedServices.slice(0, 3)) {
    if (!citations.some((c) => c.code === svc.id)) {
      citations.push({
        code: svc.id,
        label_en: `${svc.id} · ${svc.name_en}`,
        label_bn: `${svc.id} · ${svc.name_bn}`,
        route: `/services/${svc.slug}`,
        kind: 'SERVICE',
      });
    }
  }

  for (const { item: rate, parent } of matchedRates.slice(0, 2)) {
    if (!citations.some((c) => c.code === rate.id)) {
      citations.push({
        code: rate.id,
        label_en: `${rate.id} · ${rate.name_en}`,
        label_bn: `${rate.id} · ${rate.name_bn}`,
        route: `/services/${parent.slug}`,
        kind: 'RATE',
      });
    }
  }

  for (const { item: addon, parent } of matchedAddons.slice(0, 2)) {
    if (!citations.some((c) => c.code === addon.id)) {
      citations.push({
        code: addon.id,
        label_en: `${addon.id} · ${addon.name_en}`,
        label_bn: `${addon.id} · ${addon.name_bn}`,
        route: parent ? `/services/${parent.slug}` : '/plans',
        kind: 'ADDON',
      });
    }
  }

  for (const { item: sol } of matchedSolutions.slice(0, 2)) {
    citations.push({
      code: sol.id,
      label_en: `${sol.id} · ${sol.name_en}`,
      label_bn: `${sol.id} · ${sol.name_bn}`,
      route: '/solutions',
      kind: 'SOLUTION',
    });
  }

  for (const { item: pl } of matchedPlans.slice(0, 2)) {
    citations.push({
      code: pl.id,
      label_en: `${pl.id} · ${pl.name_en}`,
      label_bn: `${pl.id} · ${pl.name_bn}`,
      route: '/plans',
      kind: 'PLAN',
    });
  }

  if (citations.length > 0) {
    const primarySol = matchedSolutions[0]?.item;
    const primaryRate = matchedRates[0];
    const primaryAddon = matchedAddons[0];
    const primaryPlan = matchedPlans[0]?.item;
    const primarySvcId =
      matchedServices[0]?.item.id ??
      primaryRate?.parent.id ??
      primaryAddon?.parent?.id ??
      (primarySol ? resolveSolutionParentServiceId(primarySol.id, catalog) : null) ??
      (primaryPlan ? resolvePlanDepartmentServiceId(primaryPlan.id, catalog) : null);

    const quoteParams = new URLSearchParams();
    if (primarySvcId) quoteParams.set('service', primarySvcId);
    if (primaryRate && (topRateExplicit || matchedServices.length === 0)) {
      quoteParams.set('rate', primaryRate.item.id);
    }
    if (primaryAddon && (topAddonExplicit || (!primaryRate && matchedServices.length === 0))) {
      quoteParams.set('addon', primaryAddon.item.id);
    }
    if (primarySol && (lower.includes(primarySol.id.toLowerCase()) || (matchedServices.length === 0 && !primaryRate && !primaryAddon))) {
      quoteParams.set('solution', primarySol.id);
    }
    if (primaryPlan && (lower.includes(primaryPlan.id.toLowerCase()) || (matchedServices.length === 0 && !primaryRate && !primarySol && !primaryAddon))) {
      quoteParams.set('plan', primaryPlan.id);
    }
    const quoteTarget = quoteParams.toString() ? `/quotes/new?${quoteParams.toString()}` : '/quotes/new';

    const codesList = citations.map((c) => c.code).join(', ');
    citations.push({
      code: 'QUOTE',
      label_en: 'Request Scoped Quote',
      label_bn: 'কোটেশন অনুরোধ',
      route: quoteTarget,
      kind: 'ACTION',
    });

    const primaryCommercialRate: RateOptionDTO | undefined =
      (topRateExplicit ? primaryRate?.item : undefined) ??
      (topAddonExplicit ? primaryAddon?.item : undefined) ??
      primarySol ??
      primaryPlan ??
      primaryRate?.item;
    const statusText = describeRateCommercialSummary(primaryCommercialRate, inspection);

    const zdbNoteEn =
      matchedSolutions.some((s) => s.item.id === 'K01') ||
      matchedServices.some((s) => s.item.id === 'W03') ||
      primaryRate?.item.parent_id === 'W03' ||
      primaryAddon?.item.compatible_parent_ids.includes('W03')
        ? ' Zero Double-Billing ensures bundled K01 / W03 LaunchSite scope is never billed twice.'
        : '';
    const zdbNoteBn =
      matchedSolutions.some((s) => s.item.id === 'K01') ||
      matchedServices.some((s) => s.item.id === 'W03') ||
      primaryRate?.item.parent_id === 'W03' ||
      primaryAddon?.item.compatible_parent_ids.includes('W03')
        ? ' Zero Double-Billing নীতির আওতায় K01 / W03 LaunchSite স্কোপ কখনো দুবার বিল হয় না।'
        : '';

    return {
      answer_en: `Found canonical catalog matches (${codesList}). ${statusText.en} Inspect full scope details or submit a scoped quote brief directly.${zdbNoteEn}`,
      answer_bn: `ক্যাটালগ থেকে প্রাসঙ্গিক সেবা পাওয়া গেছে (${codesList})। ${statusText.bn} বিস্তারিত স্কোপ দেখুন বা কোটেশন ডেস্কে অনুরোধ পাঠান।${zdbNoteBn}`,
      citations,
      escalateRecommended: false,
    };
  }

  // 8. Out-of-catalog / Human escalation fallback
  return {
    answer_en:
      `I could not match an exact canonical service code from that query. MeticulouSaaS IT offers ${deptCount} departments (${svcCount} services, ${solCount} solution bundles) across software, AI, web/commerce, strategy, branding, documentation, and growth — submit a scoped quote brief or open workspace support for human founder review.`,
    answer_bn:
      `আপনার প্রশ্নের সাথে সরাসরি মিলে এমন নির্দিষ্ট সেবা কোড পাওয়া যায়নি। ${deptCount}টি বিভাগের ${svcCount}টি সেবা ও ${solCount}টি সমাধান প্যাকেজের জন্য কোটেশন ডেস্কে আপনার প্রয়োজন লিখুন বা সাপোর্টে যোগাযোগ করুন।`,
    citations: [
      { code: 'QUOTE', label_en: 'Open Scoped Quote Desk', label_bn: 'কোটেশন ডেস্ক খুলুন', route: '/quotes/new', kind: 'ACTION' },
      { code: 'SEARCH', label_en: 'Search Full Catalog', label_bn: 'ক্যাটালগ অনুসন্ধান', route: '/search', kind: 'ACTION' },
      { code: 'SUPPORT', label_en: 'Workspace Support', label_bn: 'সাপোর্ট ইনবক্স', route: '/app/support', kind: 'ACTION' },
    ],
    escalateRecommended: true,
    refusalReason: 'OUT_OF_CATALOG',
  };
}
