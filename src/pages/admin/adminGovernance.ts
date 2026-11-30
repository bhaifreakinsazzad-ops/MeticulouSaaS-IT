import type {
  ApiError,
  CatalogSummary,
  RateOptionDTO,
  ResultEnvelope,
  UserSession,
} from '../../domain/types';

export type FounderDraftLoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface FounderDraftLoadState {
  locked: boolean;
  drafts: RateOptionDTO[];
  error: ApiError | null;
}

export function hasFounderRateAccess(session: UserSession | null, isDemoMode: boolean): boolean {
  if (!session || session.role !== 'FOUNDER_ADMIN') {
    return false;
  }
  if (!isDemoMode && !session.mfa_verified) {
    return false;
  }
  return true;
}

/**
 * §18.5 Fail-closed founder rate draft state resolver.
 * Never falls back to public masked catalog DTOs when founder session/AAL2
 * is missing or when adminListRateDrafts() returns an error.
 */
export function resolveFounderRateDraftState(
  session: UserSession | null,
  isDemoMode: boolean,
  result: ResultEnvelope<RateOptionDTO[]> | null,
): FounderDraftLoadState {
  if (!session || session.role !== 'FOUNDER_ADMIN') {
    return {
      locked: true,
      drafts: [],
      error: {
        code: 'FORBIDDEN',
        message: 'Founder Admin session is required to inspect or edit draft rates.',
        messageBn: 'খসড়া দর দেখতে বা সম্পাদনা করতে ফাউন্ডার অ্যাডমিন সেশন প্রয়োজন।',
      },
    };
  }

  if (!isDemoMode && !session.mfa_verified) {
    return {
      locked: true,
      drafts: [],
      error: {
        code: 'FORBIDDEN',
        message: 'MFA AAL2 verification is required before loading private founder rate drafts.',
        messageBn: 'প্রাইভেট খসড়া দর লোড করতে MFA AAL2 যাচাই প্রয়োজন।',
      },
    };
  }

  if (!result || result.error || !result.data) {
    return {
      locked: true,
      drafts: [],
      error: result?.error ?? {
        code: 'NOT_CONFIGURED',
        message: 'Founder rate drafts could not be loaded (fail-closed).',
        messageBn: 'ফাউন্ডার খসড়া দর লোড করা যায়নি (ফেইল-ক্লোজড)।',
      },
    };
  }

  return {
    locked: false,
    drafts: result.data,
    error: null,
  };
}

export interface GroupedFounderDrafts {
  core: RateOptionDTO[];
  addons: RateOptionDTO[];
  solutions: RateOptionDTO[];
  plans: RateOptionDTO[];
  unknown: RateOptionDTO[];
}

export function groupFounderDraftsByCategory(
  drafts: RateOptionDTO[],
  catalog: CatalogSummary | null,
): GroupedFounderDrafts {
  const addonIds = new Set(catalog?.addons.map((a) => a.id) ?? []);
  const solutionIds = new Set(catalog?.solutions.map((s) => s.id) ?? []);
  const planIds = new Set(catalog?.managed_plan_tiers.map((p) => p.id) ?? []);
  const coreIds = new Set(catalog?.core_rate_options.map((c) => c.id) ?? []);

  const grouped: GroupedFounderDrafts = {
    core: [],
    addons: [],
    solutions: [],
    plans: [],
    unknown: [],
  };

  for (const r of drafts) {
    if (r.is_demo_synthetic) continue;
    if (addonIds.has(r.id) || r.id.startsWith('ADD-')) {
      grouped.addons.push(r);
    } else if (solutionIds.has(r.id) || r.id.startsWith('SOL-')) {
      grouped.solutions.push(r);
    } else if (planIds.has(r.id) || r.id.startsWith('P0')) {
      grouped.plans.push(r);
    } else if (coreIds.has(r.id)) {
      grouped.core.push(r);
    } else {
      grouped.unknown.push(r);
    }
  }

  return grouped;
}

/**
 * §18.6 Async method-scope guard preventing stale-closure QR upload or save
 * responses from mutating another payment method after method switching or cancel.
 */
export function isMethodScopedAsyncResultCurrent(
  activeMethodId: string | null,
  activeSeq: number,
  expectedMethodId: string,
  expectedSeq: number,
): boolean {
  return activeMethodId === expectedMethodId && activeSeq === expectedSeq;
}

export function canSwitchEditingMethod(uploadingQr: boolean, savingMethod: boolean): boolean {
  return !uploadingQr && !savingMethod;
}
