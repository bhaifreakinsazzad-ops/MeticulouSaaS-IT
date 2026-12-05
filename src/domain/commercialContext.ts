import type {
  AddonDTO,
  CartItemInput,
  CatalogSummary,
  DepartmentDTO,
  ManagedPlanDTO,
  RateOptionDTO,
  ServiceFamilyDTO,
  SolutionDTO,
  StructuredCommercialContext,
} from './types';
import type {
  FinderBudgetBand,
  FinderComplexity,
  FinderEngagementMode,
  FinderObjective,
  FinderTimeline,
} from './solutionFinder';

export type DeptBriefId = 'T' | 'A' | 'W' | 'S' | 'B' | 'D' | 'G';
export type ScopeTrack = 'ENGINEERING' | 'CREATIVE' | 'GROWTH' | 'DOCUMENTATION';

export type MarketplaceStatusFilter = 'ALL' | 'ACTIVE' | 'PRE_RELEASE' | 'PILOT_GATE';
export type MarketplaceModeFilter = 'ALL' | 'FIXED_UNIT' | 'QUOTE_FROM' | 'MANAGED_LINKED';
export type MarketplaceSortOrder = 'CANONICAL' | 'NAME' | 'RATES_DESC';

export const VALID_FINDER_OBJECTIVES = new Set<FinderObjective>([
  'LAUNCH_PRESENCE',
  'SCALE_COMMERCE',
  'AUTOMATE_AI',
  'BRAND_CREATIVE',
  'GROWTH_MARKETING',
  'STRATEGY_INTEL',
  'DOCS_PITCH',
]);

export const VALID_FINDER_MODES = new Set<FinderEngagementMode>(['ONE_TIME', 'MANAGED', 'EITHER']);
export const VALID_FINDER_COMPLEXITY = new Set<FinderComplexity>(['STARTER', 'STANDARD', 'ENTERPRISE']);
export const VALID_FINDER_BUDGETS = new Set<FinderBudgetBand>(['ANY', 'LEAN', 'GROWTH', 'CUSTOM']);
export const VALID_FINDER_TIMELINES = new Set<FinderTimeline>(['ANY', 'URGENT_7D', 'STANDARD_30D', 'FLEXIBLE']);
export const VALID_SCOPE_TRACKS = new Set<ScopeTrack>(['ENGINEERING', 'CREATIVE', 'GROWTH', 'DOCUMENTATION']);

const DEPT_TO_TRACK: Record<DeptBriefId, ScopeTrack> = {
  T: 'ENGINEERING',
  A: 'ENGINEERING',
  W: 'ENGINEERING',
  S: 'GROWTH',
  B: 'CREATIVE',
  D: 'DOCUMENTATION',
  G: 'GROWTH',
};

const OBJECTIVE_DEFAULTS: Record<FinderObjective, { dept: DeptBriefId; track: ScopeTrack }> = {
  LAUNCH_PRESENCE: { dept: 'W', track: 'ENGINEERING' },
  SCALE_COMMERCE: { dept: 'T', track: 'ENGINEERING' },
  AUTOMATE_AI: { dept: 'A', track: 'ENGINEERING' },
  BRAND_CREATIVE: { dept: 'B', track: 'CREATIVE' },
  GROWTH_MARKETING: { dept: 'G', track: 'GROWTH' },
  STRATEGY_INTEL: { dept: 'S', track: 'GROWTH' },
  DOCS_PITCH: { dept: 'D', track: 'DOCUMENTATION' },
};

const PLAN_FAMILY_TO_DEPT: Record<string, DeptBriefId> = {
  P01: 'G',
  P02: 'G',
  P03: 'G',
  P04: 'G',
  P05: 'G',
  P06: 'W',
  P07: 'B',
  P08: 'S',
  P09: 'A',
};

export interface TrustedQuoteContext {
  department: DepartmentDTO | null;
  departmentId: DeptBriefId;
  service: ServiceFamilyDTO | null;
  rate: RateOptionDTO | null;
  addons: AddonDTO[];
  solution: SolutionDTO | null;
  plan: ManagedPlanDTO | null;
  objective: FinderObjective | '';
  mode: FinderEngagementMode | '';
  complexity: FinderComplexity | '';
  budget: FinderBudgetBand | '';
  timeline: FinderTimeline | '';
  scopeTrack: ScopeTrack;
  canonicalScopeFocus: string;
  contextSignature: string;
  hasExplicitSelection: boolean;
  ignoredParams: string[];
}

export interface MarketplaceFilterContext {
  dept: string;
  status: MarketplaceStatusFilter;
  mode: MarketplaceModeFilter;
  sort: MarketplaceSortOrder;
  query: string;
  ignoredParams: string[];
}

function isDeptBriefId(id: string): id is DeptBriefId {
  return id === 'T' || id === 'A' || id === 'W' || id === 'S' || id === 'B' || id === 'D' || id === 'G';
}

function resolveServiceFromRateId(
  rateId: string,
  catalog: CatalogSummary,
  extraRates: RateOptionDTO[],
): ServiceFamilyDTO | null {
  const rate =
    catalog.core_rate_options.find((r) => r.id === rateId) ??
    extraRates.find((r) => r.id === rateId) ??
    null;
  if (!rate) return null;
  return (
    catalog.services.find((s) => s.id === rate.parent_id && s.publication !== 'ARCHIVED') ?? null
  );
}

/**
 * Parses and strictly validates commercial URL parameters against the canonical
 * catalog before any value enters quote state, discovery UI, or brief payloads.
 * Any unknown, tampered, archived, or cross-service-incompatible parameter is dropped.
 */
export function parseTrustedQuoteContext(
  search: string,
  catalog: CatalogSummary | null | undefined,
  extraRates: RateOptionDTO[] = [],
): TrustedQuoteContext {
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  const ignoredParams: string[] = [];

  const rawDept = (params.get('dept') ?? '').trim();
  const rawService = (params.get('service') ?? '').trim();
  const rawRate = (params.get('rate') ?? '').trim();
  const rawAddon = (params.get('addon') ?? params.get('addons') ?? '').trim();
  const rawSolution = (params.get('solution') ?? '').trim();
  const rawPlan = (params.get('plan') ?? '').trim();
  const rawObjective = (params.get('objective') ?? '').trim();
  const rawMode = (params.get('mode') ?? '').trim();
  const rawComplexity = (params.get('complexity') ?? '').trim();
  const rawBudget = (params.get('budget') ?? '').trim();
  const rawTimeline = (params.get('timeline') ?? '').trim();

  const objective = VALID_FINDER_OBJECTIVES.has(rawObjective as FinderObjective)
    ? (rawObjective as FinderObjective)
    : '';
  if (rawObjective && !objective) ignoredParams.push('objective');

  const mode = VALID_FINDER_MODES.has(rawMode as FinderEngagementMode)
    ? (rawMode as FinderEngagementMode)
    : '';
  if (rawMode && !mode) ignoredParams.push('mode');

  const complexity = VALID_FINDER_COMPLEXITY.has(rawComplexity as FinderComplexity)
    ? (rawComplexity as FinderComplexity)
    : '';
  if (rawComplexity && !complexity) ignoredParams.push('complexity');

  const budget = VALID_FINDER_BUDGETS.has(rawBudget as FinderBudgetBand)
    ? (rawBudget as FinderBudgetBand)
    : '';
  if (rawBudget && !budget) ignoredParams.push('budget');

  const timeline = VALID_FINDER_TIMELINES.has(rawTimeline as FinderTimeline)
    ? (rawTimeline as FinderTimeline)
    : '';
  if (rawTimeline && !timeline) ignoredParams.push('timeline');

  if (!catalog) {
    const fallbackDept = objective ? OBJECTIVE_DEFAULTS[objective].dept : 'T';
    const fallbackTrack = objective ? OBJECTIVE_DEFAULTS[objective].track : DEPT_TO_TRACK[fallbackDept];
    if (rawDept) ignoredParams.push('dept');
    if (rawService) ignoredParams.push('service');
    if (rawRate) ignoredParams.push('rate');
    if (rawAddon) ignoredParams.push('addon');
    if (rawSolution) ignoredParams.push('solution');
    if (rawPlan) ignoredParams.push('plan');

    return {
      department: null,
      departmentId: fallbackDept,
      service: null,
      rate: null,
      addons: [],
      solution: null,
      plan: null,
      objective,
      mode,
      complexity,
      budget,
      timeline,
      scopeTrack: fallbackTrack,
      canonicalScopeFocus: complexity && objective ? `${objective} (${complexity})` : '',
      contextSignature: buildContextSignature({ objective, mode, complexity, budget, timeline }),
      hasExplicitSelection: Boolean(objective || mode || complexity || budget || timeline),
      ignoredParams,
    };
  }

  // 1. Validate solution first
  const solution = rawSolution ? catalog.solutions.find((s) => s.id === rawSolution) ?? null : null;
  if (rawSolution && !solution) ignoredParams.push('solution');

  // 2. Validate managed plan tier or family prefix
  let plan: ManagedPlanDTO | null = null;
  if (rawPlan) {
    plan =
      catalog.managed_plan_tiers.find((p) => p.id === rawPlan) ??
      (catalog.plan_family_ids.includes(rawPlan)
        ? catalog.managed_plan_tiers.find((p) => p.parent_id === rawPlan) ?? null
        : null);
    if (!plan) ignoredParams.push('plan');
  }

  // 3. Validate explicit service (allowing non-archived service ID or canonical rate ID pointing to non-archived parent)
  let explicitService: ServiceFamilyDTO | null = null;
  if (rawService) {
    explicitService =
      catalog.services.find((s) => s.id === rawService && s.publication !== 'ARCHIVED') ??
      resolveServiceFromRateId(rawService, catalog, extraRates);
    if (!explicitService) ignoredParams.push('service');
  }

  // 4. Validate rate option (must belong to non-archived service, and match explicitService if both given)
  let rate: RateOptionDTO | null = null;
  if (rawRate) {
    const candidateRate =
      catalog.core_rate_options.find((r) => r.id === rawRate) ??
      extraRates.find((r) => r.id === rawRate) ??
      null;
    if (candidateRate) {
      const rateParentService =
        catalog.services.find((s) => s.id === candidateRate.parent_id && s.publication !== 'ARCHIVED') ?? null;
      if (rateParentService && (!explicitService || explicitService.id === rateParentService.id)) {
        rate = candidateRate;
        if (!explicitService) {
          explicitService = rateParentService;
        }
      } else {
        ignoredParams.push('rate');
      }
    } else {
      ignoredParams.push('rate');
    }
  }

  // Derive service from solution component if none explicitly resolved
  let service = explicitService;
  if (!service && solution) {
    for (const componentId of solution.component_rate_ids) {
      const derived =
        catalog.services.find(
          (s) =>
            (s.id === componentId || componentId.startsWith(`${s.id}-`)) &&
            s.publication !== 'ARCHIVED',
        ) ?? resolveServiceFromRateId(componentId, catalog, extraRates);
      if (derived) {
        service = derived;
        break;
      }
    }
  }

  // 5. Validate explicit department parameter
  const explicitDepartment = rawDept
    ? catalog.departments.find((d) => d.id === rawDept) ?? null
    : null;
  if (rawDept && (!explicitDepartment || (service && service.department_id !== explicitDepartment.id))) {
    ignoredParams.push('dept');
  }

  // 6. Validate add-ons (deduplicated, valid in catalog, and parent-compatible with resolved service if any)
  const addons: AddonDTO[] = [];
  if (rawAddon) {
    const seen = new Set<string>();
    const requestedTokens = rawAddon
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
      .slice(0, 10);
    let anyRejected = false;
    for (const token of requestedTokens) {
      if (seen.has(token)) continue;
      const foundAddon = catalog.addons.find((a) => a.id === token);
      if (!foundAddon) {
        anyRejected = true;
        continue;
      }
      if (service && !foundAddon.compatible_parent_ids.includes(service.id)) {
        anyRejected = true;
        continue;
      }
      seen.add(token);
      addons.push(foundAddon);
    }
    if (anyRejected) ignoredParams.push('addon');
  }

  // 7. Derive canonical department and scope track
  let departmentId: DeptBriefId = 'T';
  if (service && isDeptBriefId(service.department_id)) {
    departmentId = service.department_id;
  } else if (explicitDepartment && isDeptBriefId(explicitDepartment.id)) {
    departmentId = explicitDepartment.id;
  } else if (plan && PLAN_FAMILY_TO_DEPT[plan.parent_id]) {
    departmentId = PLAN_FAMILY_TO_DEPT[plan.parent_id];
  } else if (objective) {
    departmentId = OBJECTIVE_DEFAULTS[objective].dept;
  }

  const department = catalog.departments.find((d) => d.id === departmentId) ?? null;

  const scopeTrack: ScopeTrack = objective
    ? OBJECTIVE_DEFAULTS[objective].track
    : DEPT_TO_TRACK[departmentId];

  // 8. Build canonical-only scopeFocus (zero untrusted URL text)
  const focusParts: string[] = [];
  if (solution) focusParts.push(solution.id);
  if (plan) focusParts.push(plan.id);
  if (service) {
    focusParts.push(rate ? `${service.id} / ${rate.id}` : service.id);
  }
  if (addons.length > 0) {
    focusParts.push(`+${addons.map((a) => a.id).join(', ')}`);
  }
  const baseFocus = focusParts.join(' · ');
  const canonicalScopeFocus = baseFocus
    ? `${baseFocus}${complexity ? ` (${complexity})` : ''}`
    : '';

  const contextSignature = buildContextSignature({
    dept: explicitDepartment && !service ? explicitDepartment.id : undefined,
    service: service?.id,
    rate: rate?.id,
    addons: addons.map((a) => a.id),
    solution: solution?.id,
    plan: plan?.id,
    objective: objective || undefined,
    mode: mode || undefined,
    complexity: complexity || undefined,
    budget: budget || undefined,
    timeline: timeline || undefined,
  });

  const hasExplicitSelection = Boolean(
    service ||
      rate ||
      addons.length > 0 ||
      solution ||
      plan ||
      explicitDepartment ||
      objective ||
      mode ||
      complexity ||
      budget ||
      timeline,
  );

  return {
    department,
    departmentId,
    service,
    rate,
    addons,
    solution,
    plan,
    objective,
    mode,
    complexity,
    budget,
    timeline,
    scopeTrack,
    canonicalScopeFocus,
    contextSignature,
    hasExplicitSelection,
    ignoredParams,
  };
}

export function buildContextSignature(input: {
  dept?: string;
  service?: string;
  rate?: string;
  addons?: string[];
  solution?: string;
  plan?: string;
  objective?: string;
  mode?: string;
  complexity?: string;
  budget?: string;
  timeline?: string;
}): string {
  const parts = [
    input.dept ? `dept=${input.dept}` : '',
    input.service ? `svc=${input.service}` : '',
    input.rate ? `rate=${input.rate}` : '',
    input.addons && input.addons.length > 0 ? `addons=${[...input.addons].sort().join(',')}` : '',
    input.solution ? `sol=${input.solution}` : '',
    input.plan ? `plan=${input.plan}` : '',
    input.objective ? `obj=${input.objective}` : '',
    input.mode ? `mode=${input.mode}` : '',
    input.complexity ? `cx=${input.complexity}` : '',
    input.budget && input.budget !== 'ANY' ? `budget=${input.budget}` : '',
    input.timeline && input.timeline !== 'ANY' ? `tl=${input.timeline}` : '',
  ].filter(Boolean);
  return parts.length > 0 ? parts.join('|') : 'DEFAULT';
}

export function buildQuoteContextUrl(
  opts: {
    dept?: string;
    service?: string;
    rate?: string;
    addons?: string[];
    solution?: string;
    plan?: string;
    objective?: FinderObjective;
    mode?: FinderEngagementMode;
    complexity?: FinderComplexity;
    budget?: FinderBudgetBand;
    timeline?: FinderTimeline;
  },
  basePath = '/quotes/new',
): string {
  const qs = new URLSearchParams();
  if (opts.dept) qs.set('dept', opts.dept);
  if (opts.service) qs.set('service', opts.service);
  if (opts.rate) qs.set('rate', opts.rate);
  if (opts.addons && opts.addons.length > 0) qs.set('addon', opts.addons.join(','));
  if (opts.solution) qs.set('solution', opts.solution);
  if (opts.plan) qs.set('plan', opts.plan);
  if (opts.objective) qs.set('objective', opts.objective);
  if (opts.mode) qs.set('mode', opts.mode);
  if (opts.complexity) qs.set('complexity', opts.complexity);
  if (opts.budget && opts.budget !== 'ANY') qs.set('budget', opts.budget);
  if (opts.timeline && opts.timeline !== 'ANY') qs.set('timeline', opts.timeline);
  const str = qs.toString();
  return str ? `${basePath}?${str}` : basePath;
}

export function toStructuredCommercialContext(
  ctx: TrustedQuoteContext,
  overrides?: {
    departmentId?: DeptBriefId;
    scopeTrack?: ScopeTrack;
    scopeFocus?: string;
    sourceRoute?: string;
  },
): StructuredCommercialContext {
  const addonIds = ctx.addons.map((a) => a.id).slice(0, 20);
  return {
    dept: overrides?.departmentId ?? ctx.departmentId,
    ...(ctx.service ? { service_id: ctx.service.id } : {}),
    ...(ctx.rate ? { rate_id: ctx.rate.id } : {}),
    ...(addonIds.length > 0 ? { addon_ids: addonIds } : {}),
    ...(ctx.solution ? { solution_id: ctx.solution.id } : {}),
    ...(ctx.plan ? { plan_id: ctx.plan.id } : {}),
    ...(ctx.objective ? { objective: ctx.objective } : {}),
    ...(ctx.mode ? { mode: ctx.mode } : {}),
    ...(ctx.complexity ? { complexity: ctx.complexity } : {}),
    ...(ctx.budget && ctx.budget !== 'ANY' ? { budget: ctx.budget } : {}),
    ...(ctx.timeline && ctx.timeline !== 'ANY' ? { timeline: ctx.timeline } : {}),
    scope_track: overrides?.scopeTrack ?? ctx.scopeTrack,
    canonical_scope_focus: (overrides?.scopeFocus ?? ctx.canonicalScopeFocus).slice(0, 160),
    context_signature: ctx.contextSignature,
    ...(overrides?.sourceRoute ? { source_route: overrides.sourceRoute } : {}),
  };
}

export function buildOrderCommercialContext(
  items: CartItemInput[],
  catalog: CatalogSummary | null | undefined,
  sourceRoute = '/checkout',
): StructuredCommercialContext {
  const primary = items[0];
  if (!primary) {
    return { source_route: sourceRoute };
  }
  const addonIds = items.flatMap((i) => i.addons.map((a) => a.addon_id)).slice(0, 20);
  const service = catalog?.services.find((s) => s.id === primary.parent_id);
  const solution = catalog?.solutions.find((s) => s.id === primary.rate_id);
  const plan = catalog?.managed_plan_tiers.find((p) => p.id === primary.rate_id);
  const planDept = plan ? PLAN_FAMILY_TO_DEPT[plan.parent_id] : undefined;
  const dept = service?.department_id ?? planDept ?? (isDeptBriefId(primary.parent_id.slice(0, 1)) ? primary.parent_id.slice(0, 1) : undefined);

  return {
    ...(dept ? { dept } : {}),
    ...(service ? { service_id: service.id } : {}),
    rate_id: primary.rate_id,
    ...(addonIds.length > 0 ? { addon_ids: addonIds } : {}),
    ...(solution ? { solution_id: solution.id } : {}),
    ...(plan ? { plan_id: plan.id } : {}),
    canonical_scope_focus: service?.name_en ?? solution?.name_en ?? plan?.name_en ?? primary.rate_id,
    source_route: sourceRoute,
  };
}

/**
 * Validates marketplace query string parameters against canonical catalog departments
 * and allowlisted status / pricing mode / sorting modes.
 */
export function parseMarketplaceFilters(
  search: string,
  catalog: CatalogSummary | null | undefined,
): MarketplaceFilterContext {
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  const ignoredParams: string[] = [];

  const rawDept = (params.get('dept') ?? '').trim();
  let dept = 'ALL';
  if (rawDept && rawDept !== 'ALL') {
    if (catalog && catalog.departments.some((d) => d.id === rawDept)) {
      dept = rawDept;
    } else if (!catalog && isDeptBriefId(rawDept)) {
      dept = rawDept;
    } else {
      ignoredParams.push('dept');
    }
  }

  const rawStatus = (params.get('status') ?? '').trim();
  let status: MarketplaceStatusFilter = 'ALL';
  if (rawStatus && rawStatus !== 'ALL') {
    if (rawStatus === 'ACTIVE' || rawStatus === 'PRE_RELEASE' || rawStatus === 'PILOT_GATE') {
      status = rawStatus;
    } else {
      ignoredParams.push('status');
    }
  }

  const rawMode = (params.get('mode') ?? '').trim();
  let mode: MarketplaceModeFilter = 'ALL';
  if (rawMode && rawMode !== 'ALL') {
    if (rawMode === 'FIXED_UNIT' || rawMode === 'QUOTE_FROM' || rawMode === 'MANAGED_LINKED') {
      mode = rawMode;
    } else {
      ignoredParams.push('mode');
    }
  }

  const rawSort = (params.get('sort') ?? '').trim();
  let sort: MarketplaceSortOrder = 'CANONICAL';
  if (rawSort && rawSort !== 'CANONICAL') {
    if (rawSort === 'NAME' || rawSort === 'RATES_DESC') {
      sort = rawSort;
    } else {
      ignoredParams.push('sort');
    }
  }

  const rawQ = params.get('q') ?? '';
  const query = rawQ.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 100);

  return { dept, status, mode, sort, query, ignoredParams };
}
