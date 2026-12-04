export const ANALYTICS_EXTERNAL_PROVIDERS_ENABLED = false;
export const ANALYTICS_CONSENT_STORAGE_KEY = 'msit_analytics_consent_v1';

export type CanonicalAnalyticsEventName =
  | 'discovery_started'
  | 'discovery_completed'
  | 'recommendation_viewed'
  | 'service_viewed'
  | 'configuration_started'
  | 'configuration_completed'
  | 'addon_selected'
  | 'cart_updated'
  | 'quote_started'
  | 'quote_submitted'
  | 'quotation_accepted'
  | 'checkout_started'
  | 'account_created'
  | 'account_verified'
  | 'order_created'
  | 'proof_submitted'
  | 'payment_verified'
  | 'onboarding_ready'
  | 'delivery_accepted';

export const CANONICAL_CONVERSION_EVENTS: readonly CanonicalAnalyticsEventName[] = [
  'discovery_started',
  'discovery_completed',
  'recommendation_viewed',
  'service_viewed',
  'configuration_started',
  'configuration_completed',
  'addon_selected',
  'cart_updated',
  'quote_started',
  'quote_submitted',
  'quotation_accepted',
  'checkout_started',
  'account_created',
  'account_verified',
  'order_created',
  'proof_submitted',
  'payment_verified',
  'onboarding_ready',
  'delivery_accepted',
] as const;

export const NORTH_STAR_METRIC = {
  id: 'self_service_paid_client_onboarding_rate',
  name: 'Self-Service Paid Client Onboarding Rate',
  formula: 'confirmed_paid_orders_with_complete_onboarding / total_qualified_quote_or_checkout_starts',
  description:
    'Share of customer journeys starting self-service configuration or scoped quotation that reach founder-verified payment and complete workspace readiness.',
} as const;

export const CORE_KPIS = [
  { id: 'discovery_to_config_rate', label: 'Discovery-to-Configuration Rate', numerator: 'configuration_started', denominator: 'discovery_started' },
  { id: 'quote_submission_rate', label: 'Quote Brief Completion Rate', numerator: 'quote_submitted', denominator: 'quote_started' },
  {
    id: 'quote_to_order_conversion',
    label: 'Offered Quote Acceptance Rate (Client proxy uses quote_submitted; server quote_offered is canonical denominator)',
    numerator: 'quotation_accepted',
    denominator: 'quote_submitted',
  },
  { id: 'payment_verification_rate', label: 'Verified Manual Payment Rate', numerator: 'payment_verified', denominator: 'proof_submitted' },
  { id: 'onboarding_readiness_rate', label: 'Workspace Onboarding Readiness Rate', numerator: 'onboarding_ready', denominator: 'order_created' },
  {
    id: 'delivery_acceptance_rate',
    label: 'First-Cycle Delivery Acceptance Rate (tracks accepted deliveries against client order cycles; never fabricated)',
    numerator: 'delivery_accepted',
    denominator: 'order_created',
  },
] as const;

export interface AnalyticsRecordedEvent {
  id: string;
  event: CanonicalAnalyticsEventName;
  timestamp_utc: string;
  route: string;
  locale: 'bn' | 'en';
  flow_key?: string;
  props: Record<string, string | number | boolean>;
}

export const ALLOWED_PROP_KEYS = new Set([
  'service_id',
  'department_id',
  'availability',
  'rate_id',
  'addon_id',
  'addons_count',
  'addon_count',
  'action',
  'qty',
  'scope_track',
  'has_cart',
  'objective',
  'engagement_mode',
  'complexity',
  'budget_band',
  'timeline',
  'matched_services',
  'services_count',
  'primary_service_id',
  'quote_fallback',
  'method_id',
  'has_proof_file',
  'item_count',
  'items_count',
  'orders_count',
  'auth_mode',
  'email_confirmation_required',
  'locale',
  'source',
  'plan_id',
  'solution_id',
  'offer_version',
]);

const CANONICAL_EVENT_SET = new Set<string>(CANONICAL_CONVERSION_EVENTS);
const MSIT_DOC_CODE_RE = /\bMSIT-[A-Z0-9-]{3,}\b/gi;

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const BD_PHONE_RE = /(?:\+?88)?01[3-9]\d{8}/;
const URL_RE = /https?:\/\/|www\./i;
const SECRET_KEY_RE = /(?:sb_secret_|eyJ[A-Za-z0-9_-]{8,}\.|AIza[0-9A-Za-z_-]{16,}|sk_live_|sk_test_)/;
const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

export function sanitizeAnalyticsValue(raw: unknown): string | number | boolean | null {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== 'string') return null;

  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > 80) return '[REDACTED_LONG_TEXT]';
  if (EMAIL_RE.test(trimmed) || BD_PHONE_RE.test(trimmed) || URL_RE.test(trimmed) || SECRET_KEY_RE.test(trimmed)) {
    return '[REDACTED_PII]';
  }
  return trimmed;
}

export function scrubAnalyticsProps(
  rawProps: Record<string, unknown> | undefined,
): Record<string, string | number | boolean> {
  if (!rawProps) return {};
  const clean: Record<string, string | number | boolean> = {};
  for (const [key, val] of Object.entries(rawProps)) {
    const lowerKey = key.toLowerCase();
    if (!ALLOWED_PROP_KEYS.has(lowerKey)) {
      continue;
    }
    const sanitized = sanitizeAnalyticsValue(val);
    if (sanitized !== null) {
      clean[lowerKey] = sanitized;
    }
  }
  return clean;
}

export function normalizeAnalyticsRoute(rawRoute: string): string {
  const withoutQuery = (rawRoute.split('?')[0] || '/').split('#')[0] || '/';
  const trimmed = withoutQuery.length > 1 && withoutQuery.endsWith('/') ? withoutQuery.slice(0, -1) : withoutQuery;
  if (/^\/app\/orders\/[^/]+$/i.test(trimmed)) {
    return '/app/orders/:id';
  }
  if (/^\/app\/quotes\/[^/]+$/i.test(trimmed)) {
    return '/app/quotes/:id';
  }
  if (/^\/checkout\/[^/]+$/i.test(trimmed)) {
    return '/checkout/:id';
  }
  if (/^\/admin\/(?:orders|payments|quotes|deliveries)\/[^/]+$/i.test(trimmed)) {
    return trimmed.replace(/\/[^/]+$/, '/:id');
  }
  return trimmed.replace(UUID_RE, ':uuid').replace(MSIT_DOC_CODE_RE, ':code');
}

export function sanitizeAnalyticsFlowKey(rawFlowKey?: string): string | undefined {
  if (!rawFlowKey) return undefined;
  const trimmed = rawFlowKey.trim();
  if (!trimmed) return undefined;
  if (
    EMAIL_RE.test(trimmed) ||
    BD_PHONE_RE.test(trimmed) ||
    URL_RE.test(trimmed) ||
    SECRET_KEY_RE.test(trimmed) ||
    MSIT_DOC_CODE_RE.test(trimmed)
  ) {
    return undefined;
  }
  const normalized = trimmed.replace(UUID_RE, ':uuid');
  return normalized.length > 80 ? normalized.slice(0, 80) : normalized;
}

const sessionBuffer: AnalyticsRecordedEvent[] = [];
const dedupRegistry = new Map<string, number>();
export const MAX_DEDUP_REGISTRY_SIZE = 500;
let memoryConsent: boolean = false;

export function getAnalyticsConsent(): boolean {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const stored = window.localStorage.getItem(ANALYTICS_CONSENT_STORAGE_KEY);
      if (stored === 'true') return true;
      if (stored === 'false') return false;
      return false;
    }
  } catch {
    // ignore storage restriction
  }
  return memoryConsent;
}

export function setAnalyticsConsent(granted: boolean): void {
  memoryConsent = granted;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(ANALYTICS_CONSENT_STORAGE_KEY, granted ? 'true' : 'false');
    }
  } catch {
    // ignore
  }
}

export function resetConsentAndClearData(): void {
  memoryConsent = false;
  clearRecordedAnalyticsEvents();
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(ANALYTICS_CONSENT_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

export function trackConversionEvent(
  event: CanonicalAnalyticsEventName,
  options?: {
    route?: string;
    locale?: 'bn' | 'en';
    flowKey?: string;
    dedupWindowMs?: number;
    props?: Record<string, unknown>;
  },
): AnalyticsRecordedEvent | null {
  if (!CANONICAL_EVENT_SET.has(event)) return null;
  if (!getAnalyticsConsent()) return null;

  const rawRoute =
    options?.route ??
    (typeof window !== 'undefined' && window.location ? window.location.pathname : '/');
  const route = normalizeAnalyticsRoute(rawRoute);
  const locale = options?.locale ?? 'en';
  const flowKey = sanitizeAnalyticsFlowKey(options?.flowKey);
  const dedupWindowMs = options?.dedupWindowMs ?? 3000;

  if (flowKey) {
    const composite = `${event}::${flowKey}`;
    const now = Date.now();
    const prevTs = dedupRegistry.get(composite);
    if (prevTs !== undefined && now - prevTs < dedupWindowMs) {
      return null;
    }
    if (dedupRegistry.size >= MAX_DEDUP_REGISTRY_SIZE) {
      for (const [k, ts] of dedupRegistry.entries()) {
        if (now - ts >= dedupWindowMs) {
          dedupRegistry.delete(k);
        }
      }
      while (dedupRegistry.size >= MAX_DEDUP_REGISTRY_SIZE) {
        const oldestKey = dedupRegistry.keys().next().value;
        if (!oldestKey) break;
        dedupRegistry.delete(oldestKey);
      }
    }
    dedupRegistry.set(composite, now);
  }

  const record: AnalyticsRecordedEvent = {
    id: `evt-${Date.now().toString(36)}-${sessionBuffer.length + 1}`,
    event,
    timestamp_utc: new Date().toISOString(),
    route,
    locale,
    flow_key: flowKey,
    props: scrubAnalyticsProps(options?.props),
  };

  sessionBuffer.push(record);
  if (sessionBuffer.length > 200) {
    sessionBuffer.shift();
  }
  return record;
}

export function getRecordedAnalyticsEvents(): readonly AnalyticsRecordedEvent[] {
  return [...sessionBuffer];
}

export function clearRecordedAnalyticsEvents(): void {
  sessionBuffer.length = 0;
  dedupRegistry.clear();
}
