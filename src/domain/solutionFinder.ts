import type {
  AddonDTO,
  CatalogSummary,
  ManagedPlanDTO,
  ServiceFamilyDTO,
  SolutionDTO,
} from './types';

export type FinderObjective =
  | 'LAUNCH_PRESENCE'
  | 'SCALE_COMMERCE'
  | 'AUTOMATE_AI'
  | 'BRAND_CREATIVE'
  | 'GROWTH_MARKETING'
  | 'STRATEGY_INTEL'
  | 'DOCS_PITCH';

export type FinderEngagementMode = 'ONE_TIME' | 'MANAGED' | 'EITHER';
export type FinderComplexity = 'STARTER' | 'STANDARD' | 'ENTERPRISE';
export type FinderBudgetBand = 'ANY' | 'LEAN' | 'GROWTH' | 'CUSTOM';
export type FinderTimeline = 'ANY' | 'URGENT_7D' | 'STANDARD_30D' | 'FLEXIBLE';

export interface SolutionFinderInput {
  objective: FinderObjective;
  engagementMode: FinderEngagementMode;
  complexity: FinderComplexity;
  budgetBand?: FinderBudgetBand;
  timeline?: FinderTimeline;
}

export interface SolutionFinderResult {
  services: ServiceFamilyDTO[];
  solutions: SolutionDTO[];
  addons: AddonDTO[];
  plans: ManagedPlanDTO[];
  rationale_en: string;
  rationale_bn: string;
  recommendQuoteFallback: boolean;
  fitNotes_en: string[];
  fitNotes_bn: string[];
}

const OBJECTIVE_DEPT_MAP: Record<
  FinderObjective,
  {
    primaryDepts: string[];
    preferredServiceIds: string[];
    planPrefixes: string[];
    rationale_en: string;
    rationale_bn: string;
  }
> = {
  LAUNCH_PRESENCE: {
    primaryDepts: ['W', 'T'],
    preferredServiceIds: ['W01', 'W02', 'W03', 'W04'],
    planPrefixes: ['P01', 'P02', 'P09'],
    rationale_en:
      'Matched to Web & Digital Commerce families for rapid, mobile-first launch presence and structured lead capture.',
    rationale_bn:
      'দ্রুত মোবাইল-ফার্স্ট ওয়েব উপস্থিতি ও লিড ক্যাপচারের জন্য ওয়েব ও ডিজিটাল কমার্স সেবা নির্বাচন করা হয়েছে।',
  },
  SCALE_COMMERCE: {
    primaryDepts: ['W', 'T'],
    preferredServiceIds: ['W03', 'T01', 'T02', 'T03', 'T07'],
    planPrefixes: ['P01', 'P02', 'P03', 'P09'],
    rationale_en:
      'Matched to Digital Storefront and SaaS & Product Engineering families for scalable commerce, portals, and dashboards.',
    rationale_bn:
      'স্কেলেবল ডিজিটাল কমার্স, ক্লায়েন্ট পোর্টাল ও কাস্টম ড্যাশবোর্ডের জন্য কমার্স ও ইঞ্জিনিয়ারিং সেবা নির্বাচন করা হয়েছে।',
  },
  AUTOMATE_AI: {
    primaryDepts: ['A', 'T'],
    preferredServiceIds: ['A01', 'A02', 'A03', 'A04', 'A05'],
    planPrefixes: ['P04', 'P05', 'P09'],
    rationale_en:
      'Matched to Artificial & Synthetic Intelligence families for workflow automation, assistants, and CRM pipelines.',
    rationale_bn:
      'ওয়ার্কফ্লো অটোমেশন, এআই অ্যাসিস্ট্যান্ট ও সিআরএম পাইপলাইনের জন্য সিন্থেটিক ইন্টেলিজেন্স সেবা নির্বাচন করা হয়েছে।',
  },
  BRAND_CREATIVE: {
    primaryDepts: ['B', 'D'],
    preferredServiceIds: ['B01', 'B02', 'B03', 'B04', 'B05'],
    planPrefixes: ['P06', 'P07'],
    rationale_en:
      'Matched to Branding & Creative Production families for cohesive visual identity, design systems, and campaign assets.',
    rationale_bn:
      'সমন্বিত ব্র্যান্ড আইডেন্টিটি, ডিজাইন সিস্টেম ও ক্যাম্পেইন অ্যাসেটের জন্য ব্র্যান্ডিং ও ক্রিয়েটিভ সেবা নির্বাচন করা হয়েছে।',
  },
  GROWTH_MARKETING: {
    primaryDepts: ['G', 'S'],
    preferredServiceIds: ['G01', 'G02', 'G03', 'G04', 'G05', 'G06', 'S01', 'S03'],
    planPrefixes: ['P07', 'P08'],
    rationale_en:
      'Matched to Marketing, Sales & Growth and Business Strategy families for measurable acquisition and conversion.',
    rationale_bn:
      'পরিমাপযোগ্য গ্রোথ, মার্কেটিং ও কৌশলগত পরিকল্পনার জন্য গ্রোথ ও স্ট্র্যাটেজি সেবা নির্বাচন করা হয়েছে।',
  },
  STRATEGY_INTEL: {
    primaryDepts: ['S', 'G'],
    preferredServiceIds: ['S01', 'S02', 'S03', 'S04'],
    planPrefixes: ['P08', 'P09'],
    rationale_en:
      'Matched to Business Strategy & Intelligence families for opportunity audits, market research, and 90-day roadmaps.',
    rationale_bn:
      'বিজনেস অডিট, বাজার গবেষণা ও ৯০ দিনের রোডম্যাপের জন্য বিজনেস স্ট্র্যাটেজি ও ইন্টেলিজেন্স সেবা নির্বাচন করা হয়েছে।',
  },
  DOCS_PITCH: {
    primaryDepts: ['D', 'S'],
    preferredServiceIds: ['D01', 'D02', 'D03', 'D04', 'D05', 'D06', 'S02'],
    planPrefixes: ['P06', 'P08'],
    rationale_en:
      'Matched to Business Communication & Documentation families for executive pitch decks, proposals, and company profiles.',
    rationale_bn:
      'পিচ ডেক, প্রপোজাল ও বিজনেস ডকুমেন্টেশনের জন্য কমিউনিকেশন ও ডকুমেন্টেশন সেবা নির্বাচন করা হয়েছে।',
  },
};

/**
 * Pure deterministic Solution Finder operating strictly on canonical public
 * MSIT CatalogSummary. Never accesses private rates or unpublished records.
 */
export function recommendCanonicalSolutions(
  catalog: CatalogSummary | null | undefined,
  input: SolutionFinderInput,
): SolutionFinderResult {
  if (!catalog) {
    return {
      services: [],
      solutions: [],
      addons: [],
      plans: [],
      rationale_en: 'Catalog is loading. You may submit a custom quote request directly.',
      rationale_bn: 'ক্যাটালগ লোড হচ্ছে। আপনি সরাসরি কাস্টম কোটেশন অনুরোধ পাঠাতে পারেন।',
      recommendQuoteFallback: true,
      fitNotes_en: [],
      fitNotes_bn: [],
    };
  }

  const rule = OBJECTIVE_DEPT_MAP[input.objective];
  const visibleServices = catalog.services.filter((s) => s.publication !== 'ARCHIVED');

  const scored = visibleServices
    .filter((s) => rule.primaryDepts.includes(s.department_id))
    .sort((a, b) => {
      if (a.publication === 'PUBLISHED' && b.publication !== 'PUBLISHED') return -1;
      if (b.publication === 'PUBLISHED' && a.publication !== 'PUBLISHED') return 1;
      const aPref = rule.preferredServiceIds.indexOf(a.id);
      const bPref = rule.preferredServiceIds.indexOf(b.id);
      const aRank = aPref >= 0 ? aPref : 99;
      const bRank = bPref >= 0 ? bPref : 99;
      if (aRank !== bRank) return aRank - bRank;
      if (a.availability === 'ACTIVE' && b.availability !== 'ACTIVE') return -1;
      if (b.availability === 'ACTIVE' && a.availability !== 'ACTIVE') return 1;
      return a.id.localeCompare(b.id);
    });

  const maxServices = input.complexity === 'STARTER' ? 2 : input.complexity === 'STANDARD' ? 3 : 4;
  const services = scored.slice(0, maxServices);
  const serviceIds = new Set(services.map((s) => s.id));

  const visibleIds = new Set(visibleServices.map((s) => s.id));
  const rateParentById = new Map(catalog.core_rate_options.map((r) => [r.id, r.parent_id]));
  const addonById = new Map(catalog.addons.map((a) => [a.id, a]));
  const planIds = new Set(catalog.managed_plan_tiers.map((p) => p.id));
  const solutions =
    input.engagementMode === 'MANAGED'
      ? []
      : catalog.solutions
          .filter((sol) => {
            const componentParents = new Set(sol.component_rate_ids.flatMap((id) => {
              const parent = rateParentById.get(id);
              return parent ? [parent] : [];
            }));
            // Every component must exist. Service components must be discoverable;
            // add-ons must match an included service; recurring tiers are explicit.
            const valid = sol.component_rate_ids.length > 0 && sol.component_rate_ids.every((id) => {
              const parent = rateParentById.get(id);
              if (parent) return visibleIds.has(parent);
              const addon = addonById.get(id);
              if (addon) return addon.compatible_parent_ids.some((p) => componentParents.has(p) && visibleIds.has(p));
              return planIds.has(id);
            });
            return valid && [...componentParents].some((id) => serviceIds.has(id));
          })
          .slice(0, 2);

  const addons = catalog.addons
    .filter((ad) => ad.compatible_parent_ids.some((id) => serviceIds.has(id)))
    .slice(0, 3);

  const plans =
    input.engagementMode === 'ONE_TIME'
      ? []
      : catalog.managed_plan_tiers
          .filter((p) =>
            rule.planPrefixes.some((prefix) => p.parent_id.startsWith(prefix) || p.id.startsWith(prefix)),
          )
          .slice(0, 2);

  const recommendQuoteFallback =
    services.length === 0 ||
    input.complexity === 'ENTERPRISE' ||
    input.budgetBand === 'CUSTOM' ||
    services.every((s) => s.availability !== 'ACTIVE');

  const fitNotes_en: string[] = [];
  const fitNotes_bn: string[] = [];

  if (input.budgetBand === 'LEAN') {
    fitNotes_en.push(
      'Prioritize essential fixed-scope starter tiers or a single bundled Solution to avoid duplicate add-ons (where public pricing is unavailable, the amount remains pending founder confirmation).',
    );
    fitNotes_bn.push(
      'খরচ সাশ্রয়ী রাখতে প্রাথমিক একক স্কোপ বা সমন্বিত বান্ডেল প্যাকেজ দিয়ে শুরু করা শ্রেয় (প্রকাশিত মূল্য না থাকলে চূড়ান্ত দর ফাউন্ডার অনুমোদনের পর নির্ধারিত হয়)।',
    );
  } else if (input.budgetBand === 'GROWTH') {
    fitNotes_en.push(
      'Pair core execution with tracking/care add-ons under Zero Double-Billing rules; request a scoped founder quote for combined BDT confirmation.',
    );
    fitNotes_bn.push(
      'মূল সেবার সাথে Zero Double-Billing নীতিতে ট্র্যাকিং বা কেয়ার অ্যাড-অন যুক্ত করুন এবং সম্মিলিত মূল্যের জন্য কোটেশন অনুরোধ করুন।',
    );
  } else if (input.budgetBand === 'CUSTOM') {
    fitNotes_en.push('Scoped founder quotation recommended before kickoff to bound custom architecture and external APIs.');
    fitNotes_bn.push('কাস্টম আর্কিটেকচার ও ইন্টিগ্রেশন নির্ধারণে কাজের আগে ফাউন্ডার কোটেশন নেওয়া জরুরি।');
  }

  if (input.timeline === 'URGENT_7D') {
    fitNotes_en.push('Upload brand logo, copy, and product inputs early in Workspace to support fast-track kickoff readiness (final timeline confirmed on founder review).');
    fitNotes_bn.push('দ্রুত কিকঅফ প্রস্তুতির জন্য ওয়ার্কস্পেসে লোগো, কপি ও পণ্যের তথ্য আগে থেকেই আপলোড করুন (চূড়ান্ত সময়সীমা ফাউন্ডার পর্যালোচনায় নির্ধারিত হবে)।');
  } else if (input.timeline === 'STANDARD_30D') {
    fitNotes_en.push('A 30-day preference can guide milestone planning; actual feasibility and delivery timing require founder review.');
    fitNotes_bn.push('৩০ দিনের পছন্দকে পরিকল্পনায় বিবেচনা করা যেতে পারে; প্রকৃত সময়সীমা ফাউন্ডার পর্যালোচনায় নিশ্চিত হবে।');
  } else if (input.timeline === 'FLEXIBLE') {
    fitNotes_en.push('Flexible phased rollout allows sequencing core foundation delivery before secondary add-ons.');
    fitNotes_bn.push('নমনীয় ধাপভিত্তিক বাস্তবায়নের মাধ্যমে মূল কাঠামোর পর ধাপে ধাপে অ্যাড-অন যুক্ত করা যায়।');
  }

  return {
    services,
    solutions,
    addons,
    plans,
    rationale_en: rule.rationale_en,
    rationale_bn: rule.rationale_bn,
    recommendQuoteFallback,
    fitNotes_en,
    fitNotes_bn,
  };
}
