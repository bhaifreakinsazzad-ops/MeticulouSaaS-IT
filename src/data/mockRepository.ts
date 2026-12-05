import { calculateAuthoritativePricing, calculateCartPricing, type CatalogLookup } from '../domain/pricing';
import { provisionRequirementsForOrder } from '../domain/onboarding';
import {
  canTransitionOrder,
  canTransitionPayment,
  canTransitionQuote,
  canTransitionSubscription,
  evaluateAmountMismatch,
  normalizePaymentReference,
  reconcileLedgerTotals,
} from '../domain/stateMachines';
import {
  validatePrivateUploadFile,
  validatePublicContactSettings,
  validateQrImageMagicBytes,
} from '../domain/validation';
import type {
  AcceptQuoteInput,
  AddonDTO,
  AdminRateDraftInput,
  AdminServiceDraftInput,
  AuditEventRecord,
  AuthCapabilities,
  BusinessAssetRecord,
  BusinessProductRecord,
  BusinessProfileRecord,
  CartCalculationResult,
  CartItemInput,
  CatalogSummary,
  ConfigurePaymentMethodInput,
  ContentSettingsRecord,
  DeliveryVersionRecord,
  EngagementRequirementRecord,
  ErrorCode,
  LedgerEntryRecord,
  ManagedPlanDTO,
  NotificationRecord,
  OrderPaymentInstructionDTO,
  OrderRecord,
  OrderState,
  PaymentMethodAdminConfig,
  PaymentMethodConfig,
  PaymentMethodId,
  PaymentSubmissionRecord,
  QuoteRecord,
  RateOptionDTO,
  ReceiptRecord,
  ResultEnvelope,
  ReviewEngagementRequirementInput,
  ServiceFamilyDTO,
  StructuredCommercialContext,
  SubmitEngagementRequirementInput,
  SubscriptionBillingCycleRecord,
  SubscriptionRecord,
  SupportThreadRecord,
  UserSession,
} from '../domain/types';
import {
  DEMO_ADDON_FIXTURES,
  DEMO_CUSTOMER_ACCOUNT,
  DEMO_FOUNDER_ACCOUNT,
  DEMO_PLAN_FIXTURES,
  DEMO_RATE_FIXTURES,
  DEMO_SECOND_CUSTOMER_ACCOUNT,
  INITIAL_AUDIT_EVENTS,
  INITIAL_BUSINESS_ASSETS,
  INITIAL_BUSINESS_PRODUCTS,
  INITIAL_BUSINESS_PROFILE,
  INITIAL_CONTENT_SETTINGS,
  INITIAL_NOTIFICATIONS,
  INITIAL_ORDERS,
  INITIAL_PAYMENTS,
  INITIAL_PAYMENT_METHODS,
  INITIAL_QUOTES,
  INITIAL_RECEIPTS,
  INITIAL_SUBSCRIPTIONS,
  INITIAL_SUPPORT_THREADS,
} from '../fixtures/demoFixtures';
import { PUBLIC_CATALOG } from './catalog.public';
import type { AdminQueuesDTO, CreateOrderInput, IRepository, SearchResultsDTO, SubmitPaymentInput } from './repository';

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}-${Date.now().toString(36)}`;
}

function ok<T>(data: T): ResultEnvelope<T> {
  return { data, error: null, request_id: uid('req') };
}

function err<T>(code: ErrorCode, message: string, messageBn?: string): ResultEnvelope<T> {
  return {
    data: null,
    error: { code, message, messageBn },
    request_id: uid('req'),
  };
}

function deepClone<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

function stablePayloadHash(payload: unknown): string {
  const canonicalize = (val: unknown): unknown => {
    if (Array.isArray(val)) return val.map(canonicalize);
    if (val && typeof val === 'object') {
      return Object.keys(val as Record<string, unknown>)
        .sort()
        .reduce<Record<string, unknown>>((acc, key) => {
          const v = (val as Record<string, unknown>)[key];
          if (v !== undefined) acc[key] = canonicalize(v);
          return acc;
        }, {});
    }
    return val;
  };
  return JSON.stringify(canonicalize(payload));
}

interface StoredIdempotencyRecord {
  payloadHash: string;
  response: unknown;
}

interface PaymentMethodSecretMock {
  method_id: PaymentMethodId;
  account_type: PaymentMethodAdminConfig['account_type'];
  destination_account: string | null;
  qr_object_key: string | null;
  instructions_en: string | null;
  instructions_bn: string | null;
  founder_terms_confirmed: boolean;
  founder_confirmed_at_utc: string | null;
}

export class MockRepository implements IRepository {
  readonly mode = 'DEMO_MOCK' as const;

  private session: UserSession | null = null;
  private isOnlineProvider: () => boolean;
  private catalog: CatalogSummary = deepClone(PUBLIC_CATALOG);
  private demoRates: RateOptionDTO[] = deepClone(DEMO_RATE_FIXTURES);
  private demoAddons: AddonDTO[] = deepClone(DEMO_ADDON_FIXTURES);
  private demoPlans: ManagedPlanDTO[] = deepClone(DEMO_PLAN_FIXTURES);

  private paymentMethods: PaymentMethodConfig[] = deepClone(INITIAL_PAYMENT_METHODS);
  private paymentMethodSecrets: Map<PaymentMethodId, PaymentMethodSecretMock> = new Map(
    INITIAL_PAYMENT_METHODS.map((m) => [
      m.id,
      {
        method_id: m.id,
        account_type: m.id === 'pathao_pay_qr' ? 'PAYMENT_GATEWAY_QR' : 'MERCHANT',
        destination_account: m.id === 'pathao_pay_qr' ? '' : `DEMO-${m.id.toUpperCase()}-PLACEHOLDER`,
        qr_object_key: m.id === 'pathao_pay_qr' ? 'demo/payment-qr/pathao-placeholder.png' : null,
        instructions_en: m.account_hint_en,
        instructions_bn: m.account_hint_bn,
        founder_terms_confirmed: true,
        founder_confirmed_at_utc: '2026-11-26T00:00:00.000Z',
      },
    ]),
  );
  private businesses: Map<string, BusinessProfileRecord> = new Map([
    [DEMO_CUSTOMER_ACCOUNT.user_id, deepClone(INITIAL_BUSINESS_PROFILE)],
    [
      DEMO_SECOND_CUSTOMER_ACCOUNT.user_id,
      {
        ...deepClone(INITIAL_BUSINESS_PROFILE),
        id: 'biz-demo-02',
        owner_id: DEMO_SECOND_CUSTOMER_ACCOUNT.user_id,
        business_name: 'Chittagong Agro Export (Demo 2)',
      },
    ],
  ]);
  private products: BusinessProductRecord[] = deepClone(INITIAL_BUSINESS_PRODUCTS);
  private assets: BusinessAssetRecord[] = deepClone(INITIAL_BUSINESS_ASSETS);
  private orders: OrderRecord[] = deepClone(INITIAL_ORDERS);
  private payments: PaymentSubmissionRecord[] = deepClone(INITIAL_PAYMENTS);
  private receipts: ReceiptRecord[] = deepClone(INITIAL_RECEIPTS);
  private quotes: QuoteRecord[] = deepClone(INITIAL_QUOTES);
  private subscriptions: SubscriptionRecord[] = deepClone(INITIAL_SUBSCRIPTIONS);
  private notifications: NotificationRecord[] = deepClone(INITIAL_NOTIFICATIONS);
  private supportThreads: SupportThreadRecord[] = deepClone(INITIAL_SUPPORT_THREADS);
  private auditEvents: AuditEventRecord[] = deepClone(INITIAL_AUDIT_EVENTS);
  private contentSettings: ContentSettingsRecord = deepClone(INITIAL_CONTENT_SETTINGS);
  private verifiedReferences: Set<string> = new Set(
    INITIAL_PAYMENTS.filter((p) => p.status === 'VERIFIED').map(
      (p) => `${p.method_id}:${normalizePaymentReference(p.reference_raw, p.method_id)}`,
    ),
  );
  private ledgerEntries: LedgerEntryRecord[] = INITIAL_PAYMENTS.filter((p) => p.status === 'VERIFIED').map((p) => ({
    id: `led-${p.id}`,
    order_id: p.order_id,
    payment_id: p.id,
    entry_type: 'CREDIT_VERIFIED' as const,
    amount_minor: p.verified_amount_minor ?? p.submitted_amount_minor,
    currency: 'BDT' as const,
    note: p.review_note ?? 'Demo verified fixture.',
    actor_id: DEMO_FOUNDER_ACCOUNT.user_id,
    created_at_utc: p.reviewed_at_utc ?? p.submitted_at_utc,
  }));
  private idempotencyStore: Map<string, StoredIdempotencyRecord> = new Map();
  private rateVersionCounter = 1;

  constructor(isOnlineProvider?: () => boolean) {
    this.isOnlineProvider =
      isOnlineProvider ?? (() => (typeof navigator === 'undefined' || typeof navigator.onLine !== 'boolean' ? true : navigator.onLine));
    this.hydrateFromStorage();
  }

  private hydrateFromStorage() {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
    try {
      const rawSession = localStorage.getItem('msit_demo_session_v1');
      if (rawSession) this.session = JSON.parse(rawSession) as UserSession;
      const rawLedger = localStorage.getItem('msit_demo_ledger_v1');
      if (rawLedger) {
        const parsed = JSON.parse(rawLedger) as Record<string, unknown>;
        if (Array.isArray(parsed.businesses)) {
          this.businesses = new Map(parsed.businesses as Array<[string, BusinessProfileRecord]>);
        }
        if (Array.isArray(parsed.products)) this.products = parsed.products as BusinessProductRecord[];
        if (Array.isArray(parsed.assets)) this.assets = parsed.assets as BusinessAssetRecord[];
        if (Array.isArray(parsed.orders)) this.orders = parsed.orders as OrderRecord[];
        if (Array.isArray(parsed.payments)) this.payments = parsed.payments as PaymentSubmissionRecord[];
        if (Array.isArray(parsed.receipts)) this.receipts = parsed.receipts as ReceiptRecord[];
        if (Array.isArray(parsed.quotes)) this.quotes = parsed.quotes as QuoteRecord[];
        if (Array.isArray(parsed.subscriptions)) this.subscriptions = parsed.subscriptions as SubscriptionRecord[];
        if (Array.isArray(parsed.notifications)) this.notifications = parsed.notifications as NotificationRecord[];
        if (Array.isArray(parsed.supportThreads)) this.supportThreads = parsed.supportThreads as SupportThreadRecord[];
        if (Array.isArray(parsed.auditEvents)) this.auditEvents = parsed.auditEvents as AuditEventRecord[];
        if (Array.isArray(parsed.paymentMethods)) this.paymentMethods = parsed.paymentMethods as PaymentMethodConfig[];
        if (Array.isArray(parsed.paymentMethodSecrets)) {
          this.paymentMethodSecrets = new Map(parsed.paymentMethodSecrets as Array<[PaymentMethodId, PaymentMethodSecretMock]>);
        }
        if (Array.isArray(parsed.verifiedReferences)) {
          this.verifiedReferences = new Set(parsed.verifiedReferences as string[]);
        }
        if (Array.isArray(parsed.ledgerEntries)) {
          this.ledgerEntries = parsed.ledgerEntries as LedgerEntryRecord[];
        }
        if (Array.isArray(parsed.idempotencyStore)) {
          this.idempotencyStore = new Map(parsed.idempotencyStore as Array<[string, StoredIdempotencyRecord]>);
        }
        if (typeof parsed.rateVersionCounter === 'number') {
          this.rateVersionCounter = parsed.rateVersionCounter;
        }
        if (parsed.contentSettings) this.contentSettings = parsed.contentSettings as ContentSettingsRecord;
      }
    } catch {
      // ignore storage errors
    }
  }

  public persistToStorage() {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
    try {
      if (this.session) {
        localStorage.setItem('msit_demo_session_v1', JSON.stringify(this.session));
      } else {
        localStorage.removeItem('msit_demo_session_v1');
      }
      localStorage.setItem(
        'msit_demo_ledger_v1',
        JSON.stringify({
          businesses: Array.from(this.businesses.entries()),
          products: this.products,
          assets: this.assets,
          orders: this.orders,
          payments: this.payments,
          receipts: this.receipts,
          quotes: this.quotes,
          subscriptions: this.subscriptions,
          notifications: this.notifications,
          supportThreads: this.supportThreads,
          auditEvents: this.auditEvents,
          paymentMethods: this.paymentMethods,
          paymentMethodSecrets: Array.from(this.paymentMethodSecrets.entries()),
          verifiedReferences: Array.from(this.verifiedReferences.values()),
          ledgerEntries: this.ledgerEntries,
          idempotencyStore: Array.from(this.idempotencyStore.entries()),
          rateVersionCounter: this.rateVersionCounter,
          contentSettings: this.contentSettings,
        }),
      );
    } catch {
      // ignore storage quota errors
    }
  }

  private checkIdempotency<T>(
    actorId: string,
    operation: string,
    key: string | undefined,
    payload: unknown,
  ): { hit: true; result: ResultEnvelope<T> } | { hit: false; scopeKey: string | null; payloadHash: string } {
    const cleanKey = key?.trim();
    const payloadHash = stablePayloadHash(payload);
    if (!cleanKey) {
      return { hit: false, scopeKey: null, payloadHash };
    }
    const scopeKey = `${actorId}::${operation}::${cleanKey}`;
    const existing = this.idempotencyStore.get(scopeKey);
    if (existing) {
      if (existing.payloadHash !== payloadHash) {
        return {
          hit: true,
          result: err(
            'CONFLICT',
            'Idempotency key was already used with a different request payload.',
            'এই আইডেমপোটেন্সি কী ইতিমধ্যেই ভিন্ন অনুরোধের জন্য ব্যবহৃত হয়েছে।',
          ),
        };
      }
      return { hit: true, result: ok(deepClone(existing.response as T)) };
    }
    return { hit: false, scopeKey, payloadHash };
  }

  private recordIdempotency(scopeKey: string | null, payloadHash: string, response: unknown) {
    if (!scopeKey) return;
    this.idempotencyStore.set(scopeKey, { payloadHash, response: deepClone(response) });
  }

  private buildLookup(): CatalogLookup {
    const allRates: RateOptionDTO[] = [
      ...this.catalog.core_rate_options,
      ...this.catalog.solutions,
      ...this.catalog.managed_plan_tiers,
      ...this.demoRates,
      ...this.demoPlans,
    ];
    const allAddons: AddonDTO[] = [...this.catalog.addons, ...this.demoAddons];
    return {
      ratesById: new Map(allRates.map((r) => [r.id, r])),
      addonsById: new Map(allAddons.map((a) => [a.id, a])),
      solutionsById: new Map(this.catalog.solutions.map((s) => [s.id, s])),
    };
  }

  private requireAuth(): UserSession | null {
    return this.session;
  }

  private requireFounder(): UserSession | null {
    if (!this.session || this.session.role !== 'FOUNDER_ADMIN') return null;
    return this.session;
  }

  private checkOnline(): boolean {
    return this.isOnlineProvider();
  }

  private appendAudit(actor: UserSession, action: string, entityType: string, entityId: string, summary: string) {
    this.auditEvents.unshift({
      id: uid('aud'),
      actor_id: actor.user_id,
      actor_role: actor.role,
      action,
      entity_type: entityType,
      entity_id: entityId,
      summary,
      created_at_utc: new Date().toISOString(),
    });
  }

  private pushNotification(
    recipientId: string,
    eventId: string,
    type: NotificationRecord['type'],
    titleEn: string,
    titleBn: string,
    bodyEn: string,
    bodyBn: string,
    targetRoute: string,
  ) {
    const duplicate = this.notifications.find((n) => n.recipient_id === recipientId && n.event_id === eventId && n.type === type);
    if (duplicate) return;
    this.notifications.unshift({
      id: uid('notif'),
      recipient_id: recipientId,
      event_id: eventId,
      type,
      title_en: titleEn,
      title_bn: titleBn,
      body_en: bodyEn,
      body_bn: bodyBn,
      target_route: targetRoute,
      read_at_utc: null,
      created_at_utc: new Date().toISOString(),
    });
  }

  async listCatalog(): Promise<ResultEnvelope<CatalogSummary>> {
    return ok(deepClone(this.catalog));
  }

  async getApprovedRates(): Promise<ResultEnvelope<{ rates: RateOptionDTO[]; addons: AddonDTO[]; plans: ManagedPlanDTO[] }>> {
    const rates = [
      ...this.catalog.core_rate_options.filter((r) => r.active && r.price_minor !== null),
      ...this.demoRates.filter((r) => r.active && r.price_minor !== null),
    ];
    const addons = [
      ...this.catalog.addons.filter((a) => a.active && a.price_minor !== null),
      ...this.demoAddons.filter((a) => a.active && a.price_minor !== null),
    ];
    const plans = [
      ...this.catalog.managed_plan_tiers.filter((p) => p.active && p.price_minor !== null),
      ...this.demoPlans.filter((p) => p.active && p.price_minor !== null),
    ];
    return ok({
      rates: deepClone(rates),
      addons: deepClone(addons),
      plans: deepClone(plans),
    });
  }

  async listDemoRates(): Promise<ResultEnvelope<{ rates: RateOptionDTO[]; addons: AddonDTO[]; plans: ManagedPlanDTO[] }>> {
    return ok({
      rates: deepClone(this.demoRates),
      addons: deepClone(this.demoAddons),
      plans: deepClone(this.demoPlans),
    });
  }

  async getServiceBySlug(slug: string) {
    const service = this.catalog.services.find((s) => s.slug === slug);
    if (!service) {
      return err<{ service: CatalogSummary['services'][number]; rates: RateOptionDTO[]; compatibleAddons: AddonDTO[] }>(
        'NOT_FOUND',
        `Service "${slug}" not found.`,
        `সেবা "${slug}" পাওয়া যায়নি।`,
      );
    }
    const rates = this.catalog.core_rate_options.filter((r) => r.parent_id === service.id);
    const compatibleAddons = this.catalog.addons.filter((a) => a.compatible_parent_ids.includes(service.id));
    return ok({
      service: deepClone(service),
      rates: deepClone(rates),
      compatibleAddons: deepClone(compatibleAddons),
    });
  }

  async searchCatalog(query: string, departmentId?: string): Promise<ResultEnvelope<SearchResultsDTO>> {
    const q = query.trim().toLowerCase();
    const matches = (fields: Array<string | undefined>) => {
      if (!q) return true;
      return fields.some((f) => f && f.toLowerCase().includes(q));
    };

    const services = this.catalog.services.filter(
      (s) =>
        (!departmentId || departmentId === 'ALL' || s.department_id === departmentId) &&
        matches([s.id, s.name_en, s.name_bn, s.summary_en, s.summary_bn]),
    );
    const serviceIds = new Set(services.map((s) => s.id));

    const core_rates = this.catalog.core_rate_options.filter(
      (r) =>
        (!departmentId || departmentId === 'ALL' || serviceIds.has(r.parent_id) || r.parent_id.startsWith(departmentId)) &&
        matches([r.id, r.name_en, r.name_bn, r.scope_en, r.scope_bn]),
    );
    const addons = this.catalog.addons.filter((a) => matches([a.id, a.name_en, a.name_bn, a.scope_en]));
    const solutions = this.catalog.solutions.filter((sol) => matches([sol.id, sol.name_en, sol.name_bn, sol.scope_en]));
    const plans = this.catalog.managed_plan_tiers.filter((p) => matches([p.id, p.name_en, p.name_bn, p.scope_en]));

    return ok({
      services: deepClone(services),
      core_rates: deepClone(core_rates),
      addons: deepClone(addons),
      solutions: deepClone(solutions),
      plans: deepClone(plans),
    });
  }

  getAuthCapabilities(): AuthCapabilities {
    return {
      email_password_enabled: true,
      google_oauth_enabled: false,
      phone_otp_enabled: false,
      mfa_required_for_admin: false,
      backend_configured: false,
    };
  }

  async getSession(): Promise<ResultEnvelope<UserSession | null>> {
    return ok(this.session ? deepClone(this.session) : null);
  }

  async signIn(email: string, password: string): Promise<ResultEnvelope<UserSession>> {
    if (!email.includes('@') || password.length < 8) {
      return err('VALIDATION', 'Provide a valid email and password (min 8 chars).', 'সঠিক ইমেইল ও কমপক্ষে ৮ অক্ষরের পাসওয়ার্ড দিন।');
    }
    const cleanEmail = email.trim().toLowerCase();
    if (cleanEmail.includes('founder') || cleanEmail.includes('admin')) {
      return err('FORBIDDEN', 'Demo founder sign-in requires the explicit Demo Founder button.', 'ডেমো ফাউন্ডার প্রবেশের জন্য নির্ধারিত বোতাম ব্যবহার করুন।');
    }
    const created: UserSession = {
      ...deepClone(DEMO_CUSTOMER_ACCOUNT),
      email: cleanEmail,
      display_name: cleanEmail.split('@')[0] || 'Demo Customer',
      aal: 'demo',
    };
    this.session = created;
    return ok(deepClone(created));
  }

  async register(email: string, password: string, displayName: string, _redirectTo?: string) {
    const trimmedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail) || password.length < 8 || displayName.trim().length < 2) {
      return err<{ session: UserSession | null; emailConfirmationRequired: boolean }>(
        'VALIDATION',
        'Valid name, email, and 8+ char password required.',
        'সঠিক নাম, ইমেইল এবং কমপক্ষে ৮ অক্ষরের পাসওয়ার্ড দিন।',
      );
    }
    const created: UserSession = {
      user_id: `demo-user-${trimmedEmail.replace(/[^a-z0-9]/g, '').slice(0, 12)}`,
      email: trimmedEmail,
      display_name: displayName.trim(),
      role: 'CUSTOMER',
      is_demo_account: true,
      aal: 'demo',
    };
    this.session = created;
    return ok({ session: deepClone(created), emailConfirmationRequired: false });
  }

  async requestPasswordReset() {
    return err<{ sent: boolean }>(
      'NOT_CONFIGURED',
      'Password reset emails are inactive in demo mode.',
      'ডেমো মোডে পাসওয়ার্ড রিসেট ইমেইল নিষ্ক্রিয়।',
    );
  }

  async updatePassword() {
    return err<null>('NOT_CONFIGURED', 'Password update requires live auth backend.');
  }

  async exchangeAuthCallback() {
    return ok(this.session ? deepClone(this.session) : null);
  }

  async demoSignIn(accountType: 'CUSTOMER' | 'CUSTOMER_SECOND' | 'FOUNDER_ADMIN'): Promise<ResultEnvelope<UserSession>> {
    if (accountType === 'FOUNDER_ADMIN') {
      this.session = { ...deepClone(DEMO_FOUNDER_ACCOUNT), mfa_verified: true, aal: 'demo' };
    } else if (accountType === 'CUSTOMER_SECOND') {
      this.session = { ...deepClone(DEMO_SECOND_CUSTOMER_ACCOUNT), aal: 'demo' };
    } else {
      this.session = { ...deepClone(DEMO_CUSTOMER_ACCOUNT), aal: 'demo' };
    }
    return ok(deepClone(this.session));
  }

  async signOut(): Promise<ResultEnvelope<null>> {
    this.session = null;
    return ok(null);
  }

  async getBusinessProfile(): Promise<ResultEnvelope<BusinessProfileRecord>> {
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');
    const biz = this.businesses.get(user.user_id);
    if (!biz) {
      const created: BusinessProfileRecord = {
        ...deepClone(INITIAL_BUSINESS_PROFILE),
        id: uid('biz'),
        owner_id: user.user_id,
        business_name: `${user.display_name} Business`,
      };
      this.businesses.set(user.user_id, created);
      return ok(deepClone(created));
    }
    return ok(deepClone(biz));
  }

  async updateBusinessProfile(
    patch: Partial<Omit<BusinessProfileRecord, 'id' | 'owner_id' | 'updated_at_utc'>>,
  ): Promise<ResultEnvelope<BusinessProfileRecord>> {
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');
    if (patch.business_name !== undefined && patch.business_name.trim().length < 2) {
      return err('VALIDATION', 'Business name must be at least 2 characters.', 'ব্যবসার নাম কমপক্ষে ২ অক্ষরের হতে হবে।');
    }
    const existing = (await this.getBusinessProfile()).data!;
    const updated: BusinessProfileRecord = {
      ...existing,
      ...patch,
      updated_at_utc: new Date().toISOString(),
    };
    this.businesses.set(user.user_id, updated);
    return ok(deepClone(updated));
  }

  async listProducts(): Promise<ResultEnvelope<BusinessProductRecord[]>> {
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');
    return ok(deepClone(this.products.filter((p) => p.owner_id === user.user_id)));
  }

  async saveProduct(product: Omit<BusinessProductRecord, 'owner_id' | 'is_synthetic'>): Promise<ResultEnvelope<BusinessProductRecord>> {
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');
    if (!product.name.trim() || product.price_minor < 0) {
      return err('VALIDATION', 'Valid product name and non-negative price required.', 'সঠিক পণ্যের নাম এবং মূল্য প্রয়োজন।');
    }
    const idx = this.products.findIndex((p) => p.id === product.id);
    if (idx >= 0) {
      if (this.products[idx].owner_id !== user.user_id) {
        return err('FORBIDDEN', 'Cannot edit another account product.', 'অন্য অ্যাকাউন্টের পণ্য সম্পাদনা করা যাবে না।');
      }
      this.products[idx] = { ...product, owner_id: user.user_id, is_synthetic: true };
      return ok(deepClone(this.products[idx]));
    }
    const created: BusinessProductRecord = {
      ...product,
      id: product.id || uid('prod'),
      owner_id: user.user_id,
      is_synthetic: true,
    };
    this.products.unshift(created);
    return ok(deepClone(created));
  }

  async deleteProduct(productId: string): Promise<ResultEnvelope<null>> {
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');
    const existing = this.products.find((p) => p.id === productId);
    if (!existing) return err('NOT_FOUND', 'Product not found.', 'পণ্য পাওয়া যায়নি।');
    if (existing.owner_id !== user.user_id) return err('FORBIDDEN', 'Forbidden.', 'অনুমতি নেই।');
    this.products = this.products.filter((p) => p.id !== productId);
    return ok(null);
  }

  async listAssets(): Promise<ResultEnvelope<BusinessAssetRecord[]>> {
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');
    return ok(deepClone(this.assets.filter((a) => a.owner_id === user.user_id)));
  }

  async uploadBusinessAsset(file: File, category: BusinessAssetRecord['category']): Promise<ResultEnvelope<BusinessAssetRecord>> {
    if (!this.checkOnline()) return err('OFFLINE', 'Upload disabled while offline.', 'অফলাইন অবস্থায় আপলোড বন্ধ।');
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');
    const check = validatePrivateUploadFile(file, 'ASSET');
    if (check.ok === false) return err('VALIDATION', check.error, check.errorBn);
    const created: BusinessAssetRecord = {
      id: uid('asset'),
      owner_id: user.user_id,
      file_name: check.safeFileName,
      mime_type: file.type || 'application/octet-stream',
      size_kb: Math.max(1, Math.round(file.size / 1024)),
      category,
      uploaded_at_utc: new Date().toISOString(),
      storage_object_key: `demo/${user.user_id}/assets/${check.safeFileName}`,
      upload_status: 'METADATA_ONLY',
    };
    this.assets.unshift(created);
    return ok(deepClone(created));
  }

  async saveAssetMetadata(
    asset: Omit<BusinessAssetRecord, 'id' | 'owner_id' | 'uploaded_at_utc'>,
  ): Promise<ResultEnvelope<BusinessAssetRecord>> {
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');
    const created: BusinessAssetRecord = {
      ...asset,
      id: uid('asset'),
      owner_id: user.user_id,
      uploaded_at_utc: new Date().toISOString(),
      upload_status: 'METADATA_ONLY',
    };
    this.assets.unshift(created);
    return ok(deepClone(created));
  }

  async calculatePreview(items: CartItemInput[]): Promise<ResultEnvelope<CartCalculationResult>> {
    const res = calculateCartPricing(items, this.buildLookup());
    return ok(res);
  }

  async listPaymentMethods(): Promise<ResultEnvelope<PaymentMethodConfig[]>> {
    return ok(deepClone(this.paymentMethods.filter((m) => m.enabled)));
  }

  async requestQuote(
    items: CartItemInput[],
    briefNotes: string,
    commercialContext?: StructuredCommercialContext,
  ): Promise<ResultEnvelope<QuoteRecord>> {
    if (!this.checkOnline()) {
      return err('OFFLINE', 'Quote submission disabled while offline.', 'অফলাইন অবস্থায় কোটেশন পাঠানো যাবে না।');
    }
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required to request a quote.', 'কোটেশন অনুরোধ করতে লগইন করুন।');
    if (!items.length && briefNotes.trim().length < 5) {
      return err('VALIDATION', 'Select a service or provide at least 5 characters in your project brief.', 'কমপক্ষে একটি সেবা নির্বাচন করুন অথবা ৫ অক্ষরের প্রজেক্ট বিবরণ দিন।');
    }
    if (briefNotes.trim().length < 5) {
      return err('VALIDATION', 'Please provide a brief project note (at least 5 characters).', 'প্রজেক্টের সংক্ষিপ্ত বিবরণ দিন (কমপক্ষে ৫ অক্ষর)।');
    }

    const biz = (await this.getBusinessProfile()).data!;
    const created: QuoteRecord = {
      id: uid('qt'),
      quote_code: `MSIT-QT-${Math.floor(1000 + Math.random() * 9000)}`,
      owner_id: user.user_id,
      business_name: biz.business_name,
      state: 'REQUESTED',
      items: deepClone(items),
      brief_notes: briefNotes.trim(),
      commercial_context: commercialContext ? deepClone(commercialContext) : undefined,
      offered_amount_minor: null,
      expires_at_utc: new Date(Date.now() + 14 * 86400 * 1000).toISOString(),
      created_at_utc: new Date().toISOString(),
      is_demo: true,
    };
    this.quotes.unshift(created);
    return ok(deepClone(created));
  }

  async listQuotes(): Promise<ResultEnvelope<QuoteRecord[]>> {
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');
    return ok(deepClone(this.quotes.filter((q) => q.owner_id === user.user_id)));
  }

  async getOrderPaymentInstructions(orderId: string): Promise<ResultEnvelope<OrderPaymentInstructionDTO[]>> {
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');
    const order = this.orders.find((o) => o.id === orderId);
    if (!order) return err('NOT_FOUND', 'Order not found.', 'অর্ডার পাওয়া যায়নি।');
    if (user.role !== 'FOUNDER_ADMIN' && order.owner_id !== user.user_id) {
      return err('FORBIDDEN', 'Access denied.', 'অনুমতি নেই।');
    }

    const instructions: OrderPaymentInstructionDTO[] = [];
    for (const m of this.paymentMethods) {
      if (!m.enabled) continue;
      const secret = this.paymentMethodSecrets.get(m.id);
      if (!secret || !secret.founder_terms_confirmed) continue;
      const hasConfig = Boolean(secret.destination_account?.trim() || secret.qr_object_key?.trim());
      if (!hasConfig) continue;
      const dest = secret.destination_account?.trim() ?? '';
      const masked = dest.length > 4 ? `${dest.slice(0, 3)}***${dest.slice(-4)}` : dest;
      instructions.push({
        id: m.id,
        label_en: m.label_en,
        label_bn: m.label_bn,
        account_type: secret.account_type,
        destination_account: dest,
        destination_wallet_masked: masked,
        instructions_en: secret.instructions_en ?? m.account_hint_en,
        instructions_bn: secret.instructions_bn ?? m.account_hint_bn,
        qr_object_key: secret.qr_object_key,
        order_code: order.order_code,
        balance_due_minor: order.balance_due_minor,
      });
    }
    return ok(instructions);
  }

  async acceptQuote(quoteId: string, input: AcceptQuoteInput): Promise<ResultEnvelope<OrderRecord>> {
    if (!this.checkOnline()) {
      return err('OFFLINE', 'Checkout disabled while offline.', 'অফলাইন অবস্থায় চেকআউট বন্ধ রয়েছে।');
    }
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');

    const idem = this.checkIdempotency<OrderRecord>(user.user_id, 'accept_quote', input.idempotency_key, {
      quoteId,
      policy_version: input.policy_version,
      expected_offer_version: input.expected_offer_version ?? null,
      expected_amount_minor: input.expected_amount_minor ?? null,
    });
    if (idem.hit) return idem.result;

    if (!input.policy_accepted || !input.policy_version?.trim()) {
      return err(
        'VALIDATION',
        'Explicit policy acceptance and active policy version are required before accepting a quote.',
        'কোটেশন গ্রহণের আগে নীতিমালা সম্মতি ও কার্যকর নীতি সংস্করণ আবশ্যক।',
      );
    }

    const quote = this.quotes.find((q) => q.id === quoteId);
    if (!quote) return err('NOT_FOUND', 'Quote not found.', 'কোটেশন পাওয়া যায়নি।');
    if (quote.owner_id !== user.user_id) return err('FORBIDDEN', 'Access denied.', 'অনুমতি নেই।');
    if (quote.state === 'ACCEPTED') {
      return err('CONFLICT', 'Quote has already been accepted.', 'কোটেশন ইতিমধ্যেই গৃহীত হয়েছে।');
    }
    if (new Date(quote.expires_at_utc).getTime() <= Date.now()) {
      return err('INVALID_TRANSITION', 'Quote has expired and cannot be accepted.', 'কোটেশনের মেয়াদ উত্তীর্ণ হয়েছে।');
    }
    if (!canTransitionQuote(quote.state, 'ACCEPTED') || quote.offered_amount_minor === null || quote.offered_amount_minor <= 0) {
      return err('INVALID_TRANSITION', 'Only an offered quote with an approved amount can be accepted.', 'শুধুমাত্র অফারকৃত কোটেশন গ্রহণ করা যাবে।');
    }
    if (input.expected_offer_version !== undefined && (quote.offer_version ?? 1) !== input.expected_offer_version) {
      return err('PRICE_CHANGED', 'Quote offer version changed. Refresh before accepting.', 'কোটেশন অফার পরিবর্তিত হয়েছে। অনুগ্রহ করে রিফ্রেশ করুন।');
    }
    if (input.expected_amount_minor !== undefined && quote.offered_amount_minor !== input.expected_amount_minor) {
      return err('PRICE_CHANGED', 'Quote offer amount changed. Refresh before accepting.', 'কোটেশনের মূল্য পরিবর্তিত হয়েছে। অনুগ্রহ করে রিফ্রেশ করুন।');
    }

    const now = new Date().toISOString();
    const orderId = uid('ord');
    const offerVersion = quote.offer_version ?? 1;
    const order: OrderRecord = {
      id: orderId,
      order_code: `MSIT-DEMO-${Math.floor(1000 + Math.random() * 9000)}`,
      owner_id: user.user_id,
      business_name: quote.business_name,
      state: 'AWAITING_PAYMENT',
      lines: [
        {
          rate_id: quote.items[0]?.rate_id ?? 'QUOTE-LINE',
          name_en: `Accepted Quote (${quote.quote_code})`,
          mode: 'quote',
          unit: 'project',
          requested_qty: 1,
          included_qty: 0,
          billable_qty: 1,
          unit_price_minor: quote.offered_amount_minor,
          discount_minor: 0,
          service_amount_minor: quote.offered_amount_minor,
          external_cost_minor: 0,
          tax_minor: 0,
          line_total_minor: quote.offered_amount_minor,
          is_recurring: false,
          instant_checkout_eligible: true,
          requires_quote: false,
          price_version: `quote-offer-v${offerVersion}`,
          stale_price_detected: false,
          warnings: [],
        },
      ],
      one_time_total_minor: quote.offered_amount_minor,
      recurring_monthly_total_minor: 0,
      total_payable_minor: quote.offered_amount_minor,
      verified_paid_minor: 0,
      balance_due_minor: quote.offered_amount_minor,
      overpayment_minor: 0,
      refunded_total_minor: 0,
      policy_version: input.policy_version.trim(),
      policy_accepted_at_utc: now,
      brief_summary: quote.brief_notes,
      commercial_context: quote.commercial_context ? deepClone(quote.commercial_context) : undefined,
      is_demo: true,
      created_at_utc: now,
      updated_at_utc: now,
      revision_allowance: 1,
      revisions_used: 0,
      events: [
        {
          id: uid('evt'),
          order_id: orderId,
          from_state: null,
          to_state: 'AWAITING_PAYMENT',
          actor_role: 'CUSTOMER',
          reason: `Created from accepted quote ${quote.quote_code} (offer v${offerVersion}, policy ${input.policy_version.trim()}).`,
          created_at_utc: now,
        },
      ],
      deliveries: [],
    };
    const biz = this.businesses.get(user.user_id);
    const profileDone = Boolean(biz && biz.business_name.trim().length >= 2 && biz.industry.trim().length > 0);
    order.requirements = provisionRequirementsForOrder(order, profileDone, now, quote.items);
    quote.state = 'ACCEPTED';
    quote.accepted_order_id = orderId;
    this.orders.unshift(order);
    this.recordIdempotency(idem.scopeKey, idem.payloadHash, order);
    return ok(deepClone(order));
  }

  async createOrder(input: CreateOrderInput): Promise<ResultEnvelope<OrderRecord>> {
    if (!this.checkOnline()) {
      return err('OFFLINE', 'Checkout disabled while offline.', 'অফলাইন অবস্থায় চেকআউট বন্ধ রয়েছে।');
    }
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required before checkout.', 'চেকআউটের আগে লগইন করুন।');

    const idem = this.checkIdempotency<OrderRecord>(user.user_id, 'create_order', input.idempotency_key, {
      items: input.items,
      brief_summary: input.brief_summary.trim(),
      policy_version: input.policy_version,
    });
    if (idem.hit) return idem.result;

    if (!input.policy_accepted || !input.policy_version.trim()) {
      return err('VALIDATION', 'You must acknowledge the service policy and scoped terms.', 'সেবা নীতিমালা ও শর্তাবলী সম্মতি প্রদান আবশ্যক।');
    }
    if (!input.items.length) {
      return err('VALIDATION', 'Cart is empty.', 'কার্ট খালি।');
    }
    if (input.brief_summary.trim().length < 5) {
      return err('VALIDATION', 'Please enter a brief project description (at least 5 characters).', 'প্রজেক্টের সংক্ষিপ্ত বিবরণ দিন (কমপক্ষে ৫ অক্ষর)।');
    }

    const calc = calculateAuthoritativePricing(input.items, this.buildLookup());
    if (calc.has_stale_prices) {
      return err('PRICE_CHANGED', 'One or more item prices changed. Please refresh your cart.', 'কার্টের মূল্য পরিবর্তিত হয়েছে। অনুগ্রহ করে রিফ্রেশ করুন।');
    }
    if (!calc.can_instant_checkout || calc.errors.length > 0) {
      const firstErr = calc.errors[0];
      return err(
        firstErr?.code ?? 'RATE_NOT_APPROVED',
        firstErr?.message ?? 'Selected items require a quote or are not approved for instant checkout.',
        firstErr?.messageBn,
      );
    }

    const biz = (await this.getBusinessProfile()).data!;
    const now = new Date().toISOString();
    const orderId = uid('ord');
    const order: OrderRecord = {
      id: orderId,
      order_code: `MSIT-DEMO-${Math.floor(1000 + Math.random() * 9000)}`,
      owner_id: user.user_id,
      business_name: biz.business_name,
      state: 'AWAITING_PAYMENT',
      lines: calc.lines,
      one_time_total_minor: calc.one_time_total_minor,
      recurring_monthly_total_minor: calc.recurring_monthly_total_minor,
      total_payable_minor: calc.grand_initial_payable_minor,
      verified_paid_minor: 0,
      balance_due_minor: calc.grand_initial_payable_minor,
      overpayment_minor: 0,
      refunded_total_minor: 0,
      policy_version: input.policy_version,
      policy_accepted_at_utc: now,
      brief_summary: input.brief_summary.trim(),
      commercial_context: input.commercial_context ? deepClone(input.commercial_context) : undefined,
      is_demo: true,
      created_at_utc: now,
      updated_at_utc: now,
      revision_allowance: 1,
      revisions_used: 0,
      events: [
        {
          id: uid('evt'),
          order_id: orderId,
          from_state: null,
          to_state: 'AWAITING_PAYMENT',
          actor_role: 'CUSTOMER',
          reason: 'Order snapshot created awaiting manual payment submission.',
          created_at_utc: now,
        },
      ],
      deliveries: [],
    };
    const profileDone = Boolean(biz && biz.business_name.trim().length >= 2 && biz.industry.trim().length > 0);
    order.requirements = provisionRequirementsForOrder(order, profileDone, now);
    this.orders.unshift(order);

    const recurringLine = calc.lines.find((l) => l.is_recurring);
    if (recurringLine) {
      const subId = uid('sub');
      this.subscriptions.unshift({
        id: subId,
        owner_id: user.user_id,
        plan_id: recurringLine.rate_id,
        plan_name_en: recurringLine.name_en,
        plan_name_bn: recurringLine.name_en,
        status: 'PENDING',
        monthly_amount_minor: recurringLine.line_total_minor ?? 0,
        period_start_utc: null,
        period_end_utc: null,
        allowance_summary_en: 'Pending verified payment and manual activation.',
        allowance_summary_bn: 'পেমেন্ট যাচাই ও ম্যানুয়াল অ্যাক্টিভেশনের অপেক্ষায়।',
        linked_order_id: orderId,
        renewal_requested: false,
        pending_renewal_order_id: null,
        cycles: [
          {
            id: uid('cyc'),
            subscription_id: subId,
            cycle_number: 1,
            cycle_type: 'INITIAL',
            billing_basis: 'FIXED_30_DAYS',
            amount_minor: recurringLine.line_total_minor ?? 0,
            linked_order_id: orderId,
            is_free_intro: false,
            status: 'PENDING_PAYMENT',
            period_start_utc: null,
            period_end_utc: null,
            activated_at_utc: null,
          },
        ],
        is_demo: true,
      });
    }

    this.recordIdempotency(idem.scopeKey, idem.payloadHash, order);
    return ok(deepClone(order));
  }

  async uploadPaymentProof(orderId: string, file: File): Promise<ResultEnvelope<{ object_key: string; file_name: string }>> {
    if (!this.checkOnline()) return err('OFFLINE', 'Upload disabled offline.');
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.');
    const check = validatePrivateUploadFile(file, 'PROOF');
    if (check.ok === false) return err('VALIDATION', check.error, check.errorBn);
    return ok({
      object_key: `owners/${user.user_id}/orders/${orderId}/proofs/${check.safeFileName}`,
      file_name: check.safeFileName,
    });
  }

  async submitPayment(input: SubmitPaymentInput): Promise<ResultEnvelope<PaymentSubmissionRecord>> {
    if (!this.checkOnline()) {
      return err('OFFLINE', 'Payment submission disabled while offline.', 'অফলাইন অবস্থায় পেমেন্ট জমা দেওয়া যাবে না।');
    }
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');

    const normalizedRef = normalizePaymentReference(input.reference_raw, input.method_id);
    const idem = this.checkIdempotency<PaymentSubmissionRecord>(user.user_id, 'submit_payment', input.idempotency_key, {
      order_id: input.order_id,
      method_id: input.method_id,
      reference_normalized: normalizedRef,
      submitted_amount_minor: input.submitted_amount_minor,
      proof_object_key: input.proof_object_key ?? null,
    });
    if (idem.hit) return idem.result;

    const order = this.orders.find((o) => o.id === input.order_id);
    if (!order) return err('NOT_FOUND', 'Order not found.', 'অর্ডার পাওয়া যায়নি।');
    if (order.owner_id !== user.user_id) return err('FORBIDDEN', 'Access denied.', 'অনুমতি নেই।');
    if (order.state !== 'AWAITING_PAYMENT' && order.state !== 'PAYMENT_REVIEW') {
      return err('INVALID_TRANSITION', `Order state ${order.state} cannot accept payment submissions.`, 'এই অবস্থায় পেমেন্ট জমা দেওয়া যাবে না।');
    }
    if (order.balance_due_minor <= 0) {
      return err('CONFLICT', 'Order already has zero balance due.', 'এই অর্ডারের কোনো বকেয়া নেই।');
    }

    const method = this.paymentMethods.find((m) => m.id === input.method_id && m.enabled);
    if (!method) return err('VALIDATION', 'Selected payment method is not enabled.', 'নির্বাচিত পেমেন্ট মাধ্যম সক্রিয় নয়।');

    if (normalizedRef.length < 4) {
      return err('VALIDATION', 'Enter a valid transaction reference (min 4 alphanumeric characters).', 'সঠিক ট্রানজেকশন রেফারেন্স দিন (কমপক্ষে ৪ অক্ষর)।');
    }
    if (!Number.isSafeInteger(input.submitted_amount_minor) || input.submitted_amount_minor <= 0) {
      return err('VALIDATION', 'Submitted amount must be a positive integer in minor units.', 'জমাকৃত টাকার পরিমাণ শূন্যের বেশি হতে হবে।');
    }
    if (input.proof_object_key) {
      const expectedPrefix = `owners/${user.user_id}/orders/${order.id}/proofs/`;
      const demoPrefix = `demo/${user.user_id}/orders/${order.id}/proofs/`;
      if (
        input.proof_object_key.includes('..') ||
        (!input.proof_object_key.startsWith(expectedPrefix) && !input.proof_object_key.startsWith(demoPrefix))
      ) {
        return err('VALIDATION', 'Proof object path does not belong to this order.', 'প্রমাণ ফাইলের পাথ এই অর্ডারের জন্য বৈধ নয়।');
      }
    }

    const refRegistryKey = `${input.method_id}:${normalizedRef}`;
    if (this.verifiedReferences.has(refRegistryKey)) {
      return err(
        'DUPLICATE_REFERENCE',
        'This transaction reference cannot be reused because it has already been verified.',
        'এই ট্রানজেকশন রেফারেন্সটি পূর্বে যাচাইকৃত হওয়ায় পুনরায় ব্যবহার করা যাবে না।',
      );
    }

    const duplicatePendingRef = this.payments.some(
      (p) => p.method_id === input.method_id && p.reference_normalized === normalizedRef && p.status !== 'REJECTED',
    );
    const mismatch = evaluateAmountMismatch(input.submitted_amount_minor, order.balance_due_minor);
    const now = new Date().toISOString();

    const submission: PaymentSubmissionRecord = {
      id: uid('pay'),
      order_id: order.id,
      owner_id: user.user_id,
      method_id: input.method_id,
      reference_raw: input.reference_raw.trim(),
      reference_normalized: normalizedRef,
      submitted_amount_minor: Math.round(input.submitted_amount_minor),
      expected_amount_minor: order.balance_due_minor,
      verified_amount_minor: null,
      refunded_amount_minor: 0,
      proof_file_name: input.proof_file_name,
      proof_object_key: input.proof_object_key,
      status: 'SUBMITTED',
      duplicate_warning: duplicatePendingRef,
      amount_mismatch_warning: mismatch.hasMismatch,
      mismatch_type: mismatch.mismatchType,
      submitted_at_utc: now,
      idempotency_key: input.idempotency_key,
    };
    this.payments.unshift(submission);

    if (order.state === 'AWAITING_PAYMENT') {
      const evtId = uid('evt');
      order.state = 'PAYMENT_REVIEW';
      order.updated_at_utc = now;
      order.events.push({
        id: evtId,
        order_id: order.id,
        from_state: 'AWAITING_PAYMENT',
        to_state: 'PAYMENT_REVIEW',
        actor_role: 'CUSTOMER',
        reason: `Submitted manual payment reference ${normalizedRef} via ${method.label_en}.`,
        created_at_utc: now,
      });
    }

    this.recordIdempotency(idem.scopeKey, idem.payloadHash, submission);
    return ok(deepClone(submission));
  }

  async listOrders(): Promise<ResultEnvelope<OrderRecord[]>> {
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');
    return ok(deepClone(this.orders.filter((o) => o.owner_id === user.user_id)));
  }

  async getOrder(orderId: string) {
    const user = this.requireAuth();
    if (!user) {
      return err<{ order: OrderRecord; payments: PaymentSubmissionRecord[]; receipts: ReceiptRecord[] }>(
        'UNAUTHENTICATED',
        'Sign in required.',
        'লগইন প্রয়োজন।',
      );
    }
    const order = this.orders.find((o) => o.id === orderId);
    if (!order) {
      return err<{ order: OrderRecord; payments: PaymentSubmissionRecord[]; receipts: ReceiptRecord[] }>(
        'NOT_FOUND',
        'Order not found.',
        'অর্ডার পাওয়া যায়নি।',
      );
    }
    if (user.role !== 'FOUNDER_ADMIN' && order.owner_id !== user.user_id) {
      return err<{ order: OrderRecord; payments: PaymentSubmissionRecord[]; receipts: ReceiptRecord[] }>(
        'FORBIDDEN',
        'Access denied to another customer order.',
        'অন্য গ্রাহকের অর্ডার দেখার অনুমতি নেই।',
      );
    }
    return ok({
      order: deepClone(order),
      payments: deepClone(this.payments.filter((p) => p.order_id === order.id)),
      receipts: deepClone(this.receipts.filter((r) => r.order_id === order.id)),
    });
  }

  async submitEngagementRequirement(
    input: SubmitEngagementRequirementInput,
  ): Promise<ResultEnvelope<EngagementRequirementRecord>> {
    if (!this.checkOnline()) {
      return err('OFFLINE', 'Requirement submission disabled while offline.', 'অফলাইন অবস্থায় তথ্য জমা দেওয়া যাবে না।');
    }
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');

    let targetOrder: OrderRecord | undefined;
    let targetReq: EngagementRequirementRecord | undefined;
    for (const ord of this.orders) {
      const found = ord.requirements?.find((r) => r.id === input.requirement_id);
      if (found) {
        targetOrder = ord;
        targetReq = found;
        break;
      }
    }
    if (!targetOrder || !targetReq) {
      return err('NOT_FOUND', 'Engagement requirement not found.', 'অনবোর্ডিং চাহিদা পাওয়া যায়নি।');
    }
    if (targetOrder.owner_id !== user.user_id || targetReq.owner_id !== user.user_id) {
      return err('FORBIDDEN', 'Cannot modify another tenant requirement.', 'অন্য গ্রাহকের অর্ডারের তথ্য পরিবর্তন করা যাবে না।');
    }
    if (targetOrder.state === 'CANCELLED' || targetOrder.state === 'COMPLETED') {
      return err(
        'INVALID_TRANSITION',
        `Requirements for ${targetOrder.state} order cannot be edited.`,
        `${targetOrder.state} অর্ডারের তথ্য পরিবর্তন করা যাবে না।`,
      );
    }

    const assetId = input.linked_asset_id ?? null;
    if (assetId) {
      const asset = this.assets.find((a) => a.id === assetId && a.owner_id === user.user_id);
      if (!asset) {
        return err('FORBIDDEN', 'Linked asset does not belong to current account.', 'সংযুক্ত ফাইলটি আপনার অ্যাকাউন্টের নয়।');
      }
    }

    const productIds = Array.isArray(input.linked_product_ids) ? input.linked_product_ids : [];
    if (productIds.length > 25) {
      return err('VALIDATION', 'Too many product SKUs linked (max 25).', 'সর্বোচ্চ ২৫টি পণ্য যুক্ত করা যাবে।');
    }
    for (const pid of productIds) {
      const prod = this.products.find((p) => p.id === pid && p.owner_id === user.user_id);
      if (!prod) {
        return err('FORBIDDEN', 'Linked product SKU does not belong to current account.', 'সংযুক্ত পণ্যটি আপনার অ্যাকাউন্টের নয়।');
      }
    }

    const cleanNote = (input.submission_note ?? '').trim();
    if (cleanNote.length < 3 && !assetId && productIds.length === 0) {
      return err(
        'VALIDATION',
        'Provide a submission note (min 3 chars) or attach an asset/SKU.',
        'কমপক্ষে ৩ অক্ষরের নোট লিখুন অথবা একটি অ্যাসেট বা পণ্য যুক্ত করুন।',
      );
    }

    const now = new Date().toISOString();
    targetReq.status = targetReq.required ? 'REVIEW_PENDING' : 'SUBMITTED';
    targetReq.linked_asset_id = assetId;
    targetReq.linked_product_ids = [...productIds];
    targetReq.submission_note = cleanNote;
    targetReq.submitted_at_utc = now;
    targetReq.updated_at_utc = now;
    targetOrder.updated_at_utc = now;

    this.appendAudit(
      user,
      'ENGAGEMENT_REQUIREMENT_SUBMITTED',
      'ENGAGEMENT_REQUIREMENT',
      targetReq.id,
      `Submitted onboarding requirement ${targetReq.requirement_key} (${targetReq.status})`,
    );

    return ok(deepClone(targetReq));
  }

  async submitDeliveryFeedback(
    orderId: string,
    deliveryId: string,
    decision: 'APPROVED' | 'REVISION_REQUESTED',
    feedback: string,
  ): Promise<ResultEnvelope<OrderRecord>> {
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');
    const order = this.orders.find((o) => o.id === orderId);
    if (!order) return err('NOT_FOUND', 'Order not found.', 'অর্ডার পাওয়া যায়নি।');
    if (order.owner_id !== user.user_id) return err('FORBIDDEN', 'Access denied.', 'অনুমতি নেই।');
    if (order.state !== 'CLIENT_REVIEW') {
      return err('INVALID_TRANSITION', 'Order is not in CLIENT_REVIEW state.', 'অর্ডারটি ক্লায়েন্ট রিভিউ অবস্থায় নেই।');
    }

    const delivery = order.deliveries.find((d) => d.id === deliveryId && d.published);
    if (!delivery) return err('NOT_FOUND', 'Published delivery not found.', 'প্রকাশিত ডেলিভারি পাওয়া যায়নি।');
    if (delivery.superseded) {
      return err('CONFLICT', 'This delivery version was superseded by a newer publication.', 'এই ডেলিভারি সংস্করণটি নতুন সংস্করণ দ্বারা প্রতিস্থাপিত হয়েছে।');
    }
    if (delivery.customer_status !== 'PENDING_REVIEW') {
      return err('CONFLICT', 'This delivery version has already been reviewed.', 'এই ডেলিভারিটি ইতিমধ্যেই পর্যালোচনা করা হয়েছে।');
    }
    if (decision === 'APPROVED' && order.balance_due_minor > 0) {
      return err('CONFLICT', 'Cannot complete order while an unpaid balance remains due.', 'বকেয়া থাকা অবস্থায় অর্ডার সম্পন্ন করা যাবে না।');
    }

    if (decision === 'REVISION_REQUESTED' && order.revisions_used >= order.revision_allowance) {
      return err('CONFLICT', 'Included revision allowance is exhausted. Request extra revision add-on.', 'অন্তর্ভুক্ত রিভিশন সীমা শেষ হয়েছে।');
    }

    const now = new Date().toISOString();
    delivery.customer_status = decision;
    delivery.customer_feedback = feedback.trim();
    const targetState: OrderState = decision === 'APPROVED' ? 'COMPLETED' : 'REVISION_REQUESTED';
    if (decision === 'REVISION_REQUESTED') {
      order.revisions_used += 1;
    }

    const evtId = uid('evt');
    order.events.push({
      id: evtId,
      order_id: order.id,
      from_state: order.state,
      to_state: targetState,
      actor_role: 'CUSTOMER',
      reason: feedback.trim() || `Customer marked delivery ${delivery.version_label} as ${decision}.`,
      created_at_utc: now,
    });
    order.state = targetState;
    order.updated_at_utc = now;

    return ok(deepClone(order));
  }

  async requestDownloadUrl(orderId: string, deliveryId: string) {
    const user = this.requireAuth();
    if (!user) {
      return err<{ url: string; fileName: string; isSampleOnly: boolean }>('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');
    }
    const order = this.orders.find((o) => o.id === orderId);
    if (!order) {
      return err<{ url: string; fileName: string; isSampleOnly: boolean }>('NOT_FOUND', 'Order not found.', 'অর্ডার পাওয়া যায়নি।');
    }
    if (user.role !== 'FOUNDER_ADMIN' && order.owner_id !== user.user_id) {
      return err<{ url: string; fileName: string; isSampleOnly: boolean }>('FORBIDDEN', 'Private download unauthorized.', 'ডাউনলোডের অনুমতি নেই।');
    }
    const del = order.deliveries.find((d) => d.id === deliveryId && d.published);
    if (!del) {
      return err<{ url: string; fileName: string; isSampleOnly: boolean }>('NOT_FOUND', 'Delivery not published.', 'ডেলিভারি প্রকাশিত নয়।');
    }

    const sampleText = `MeticulouSaaS IT — Synthetic Demo Delivery Manifest\nOrder: ${order.order_code}\nVersion: ${del.version_label}\nFile: ${del.file_name}\nNotes: ${del.notes}\n\n[DEMO ONLY — Private signed URL downloads require backend storage integration.]`;
    const blobUrl = `data:text/plain;charset=utf-8,${encodeURIComponent(sampleText)}`;
    return ok({
      url: blobUrl,
      fileName: `${del.file_name}.txt`,
      isSampleOnly: true,
    });
  }

  async requestPaymentProofUrl(paymentId: string) {
    const user = this.requireAuth();
    if (!user) {
      return err<{ url: string; fileName: string; isSampleOnly: boolean }>('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');
    }
    const payment = this.payments.find((p) => p.id === paymentId);
    if (!payment?.proof_object_key) {
      return err<{ url: string; fileName: string; isSampleOnly: boolean }>('NOT_FOUND', 'Payment proof not found.', 'পেমেন্ট প্রমাণ পাওয়া যায়নি।');
    }
    if (user.role !== 'FOUNDER_ADMIN' && payment.owner_id !== user.user_id) {
      return err<{ url: string; fileName: string; isSampleOnly: boolean }>('FORBIDDEN', 'Payment proof access denied.', 'পেমেন্ট প্রমাণ দেখার অনুমতি নেই।');
    }
    const manifest = `MeticulouSaaS IT — Synthetic Payment Proof\nPayment: ${payment.id}\nFile: ${payment.proof_file_name ?? 'payment-proof'}\n\n[DEMO ONLY]`;
    return ok({
      url: `data:text/plain;charset=utf-8,${encodeURIComponent(manifest)}`,
      fileName: payment.proof_file_name ?? 'payment-proof.txt',
      isSampleOnly: true,
    });
  }

  async listSubscriptions(): Promise<ResultEnvelope<SubscriptionRecord[]>> {
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');
    return ok(deepClone(this.subscriptions.filter((s) => s.owner_id === user.user_id)));
  }

  async requestSubscriptionRenewal(
    subscriptionId: string,
    input: { policy_accepted: boolean; policy_version: string; idempotency_key?: string },
  ): Promise<ResultEnvelope<SubscriptionRecord>> {
    if (!this.checkOnline()) {
      return err('OFFLINE', 'Renewal request disabled while offline.', 'অফলাইন অবস্থায় নবায়ন অনুরোধ বন্ধ।');
    }
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');
    if (input.policy_accepted !== true) {
      return err('VALIDATION', 'Explicit policy consent is required before creating a renewal order.', 'নবায়ন অর্ডারের জন্য নীতিমালা সম্মতি প্রয়োজন।');
    }
    if (input.policy_version !== this.contentSettings.universal_policy_version) {
      return err('PRICE_CHANGED', 'Active policy version mismatch for subscription renewal.', 'সক্রিয় নীতিমালা সংস্করণ মেলেনি।');
    }

    const idem = this.checkIdempotency<SubscriptionRecord>(user.user_id, 'request_renewal', input.idempotency_key, {
      subscriptionId,
      policy_accepted: input.policy_accepted,
      policy_version: input.policy_version,
    });
    if (idem.hit) return idem.result;

    const sub = this.subscriptions.find((s) => s.id === subscriptionId);
    if (!sub) return err('NOT_FOUND', 'Subscription not found.', 'সাবস্ক্রিপশন পাওয়া যায়নি।');
    if (sub.owner_id !== user.user_id) return err('FORBIDDEN', 'Access denied.', 'অনুমতি নেই।');
    if (sub.status === 'CANCELLED') {
      return err('INVALID_TRANSITION', 'Cancelled subscription cannot be renewed.', 'বাতিলকৃত সাবস্ক্রিপশন নবায়ন করা যাবে না।');
    }
    if (sub.status === 'PENDING') {
      return err('INVALID_TRANSITION', 'Pending subscription must be initially activated before renewal.', 'প্রাথমিক অ্যাক্টিভেশনের আগে নবায়ন করা যাবে না।');
    }
    if (sub.renewal_requested || sub.pending_renewal_order_id) {
      return err('CONFLICT', 'A renewal order is already open for this subscription.', 'এই সাবস্ক্রিপশনের জন্য ইতিমধ্যেই নবায়ন অর্ডার খোলা আছে।');
    }

    const biz = (await this.getBusinessProfile()).data!;
    const now = new Date().toISOString();
    const renewalOrderId = uid('ord-ren');
    const cycles = sub.cycles ?? [];
    const nextCycleNumber = cycles.reduce((max, c) => Math.max(max, c.cycle_number), 0) + 1;

    const renewalOrder: OrderRecord = {
      id: renewalOrderId,
      order_code: `MSIT-REN-${Math.floor(1000 + Math.random() * 9000)}`,
      owner_id: user.user_id,
      business_name: biz.business_name,
      state: 'AWAITING_PAYMENT',
      lines: [
        {
          rate_id: sub.plan_id,
          name_en: `${sub.plan_name_en} (Renewal Cycle #${nextCycleNumber})`,
          mode: 'fixed',
          unit: 'month',
          requested_qty: 1,
          included_qty: 0,
          billable_qty: 1,
          unit_price_minor: sub.monthly_amount_minor,
          discount_minor: 0,
          service_amount_minor: sub.monthly_amount_minor,
          external_cost_minor: 0,
          tax_minor: 0,
          line_total_minor: sub.monthly_amount_minor,
          is_recurring: true,
          instant_checkout_eligible: true,
          requires_quote: false,
          price_version: `renewal-cycle-${nextCycleNumber}`,
          stale_price_detected: false,
          warnings: [],
        },
      ],
      one_time_total_minor: 0,
      recurring_monthly_total_minor: sub.monthly_amount_minor,
      total_payable_minor: sub.monthly_amount_minor,
      verified_paid_minor: 0,
      balance_due_minor: sub.monthly_amount_minor,
      overpayment_minor: 0,
      refunded_total_minor: 0,
      policy_version: this.contentSettings.universal_policy_version,
      policy_accepted_at_utc: now,
      brief_summary: `Manual renewal cycle #${nextCycleNumber} for ${sub.plan_name_en}.`,
      is_demo: true,
      created_at_utc: now,
      updated_at_utc: now,
      revision_allowance: 0,
      revisions_used: 0,
      events: [
        {
          id: uid('evt'),
          order_id: renewalOrderId,
          from_state: null,
          to_state: 'AWAITING_PAYMENT',
          actor_role: 'CUSTOMER',
          reason: `Renewal order created for subscription ${sub.id} cycle #${nextCycleNumber}.`,
          created_at_utc: now,
        },
      ],
      deliveries: [],
    };
    this.orders.unshift(renewalOrder);

    const newCycle: SubscriptionBillingCycleRecord = {
      id: uid('cyc'),
      subscription_id: sub.id,
      cycle_number: nextCycleNumber,
      cycle_type: 'RENEWAL',
      billing_basis: 'FIXED_30_DAYS',
      amount_minor: sub.monthly_amount_minor,
      linked_order_id: renewalOrderId,
      is_free_intro: false,
      status: 'PENDING_PAYMENT',
      period_start_utc: null,
      period_end_utc: null,
      activated_at_utc: null,
    };
    sub.cycles = [...cycles, newCycle];
    sub.renewal_requested = true;
    sub.pending_renewal_order_id = renewalOrderId;

    this.recordIdempotency(idem.scopeKey, idem.payloadHash, sub);
    return ok(deepClone(sub));
  }

  async listNotifications(): Promise<ResultEnvelope<NotificationRecord[]>> {
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');
    return ok(deepClone(this.notifications.filter((n) => n.recipient_id === user.user_id)));
  }

  async markNotificationRead(notificationId: string): Promise<ResultEnvelope<NotificationRecord>> {
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');
    const n = this.notifications.find((item) => item.id === notificationId);
    if (!n) return err('NOT_FOUND', 'Notification not found.', 'বিজ্ঞপ্তি পাওয়া যায়নি।');
    if (n.recipient_id !== user.user_id) return err('FORBIDDEN', 'Access denied.', 'অনুমতি নেই।');
    n.read_at_utc = n.read_at_utc ?? new Date().toISOString();
    return ok(deepClone(n));
  }

  async listSupportThreads(): Promise<ResultEnvelope<SupportThreadRecord[]>> {
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');
    return ok(deepClone(this.supportThreads.filter((t) => t.owner_id === user.user_id)));
  }

  async createSupportThread(subject: string, body: string, relatedOrderId?: string): Promise<ResultEnvelope<SupportThreadRecord>> {
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');
    if (subject.trim().length < 3 || body.trim().length < 5) {
      return err('VALIDATION', 'Subject and message body are required.', 'বিষয় এবং বিস্তারিত বার্তা লিখুন।');
    }
    const now = new Date().toISOString();
    const thread: SupportThreadRecord = {
      id: uid('sup'),
      owner_id: user.user_id,
      subject: subject.trim(),
      related_order_id: relatedOrderId,
      status: 'OPEN',
      updated_at_utc: now,
      messages: [
        {
          id: uid('msg'),
          sender_role: 'CUSTOMER',
          sender_name: user.display_name,
          body: body.trim(),
          created_at_utc: now,
        },
      ],
    };
    this.supportThreads.unshift(thread);
    return ok(deepClone(thread));
  }

  async replySupportThread(threadId: string, body: string): Promise<ResultEnvelope<SupportThreadRecord>> {
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');
    const thread = this.supportThreads.find((t) => t.id === threadId);
    if (!thread) return err('NOT_FOUND', 'Thread not found.', 'থ্রেড পাওয়া যায়নি।');
    if (thread.owner_id !== user.user_id) return err('FORBIDDEN', 'Access denied.', 'অনুমতি নেই।');
    const now = new Date().toISOString();
    thread.messages.push({
      id: uid('msg'),
      sender_role: 'CUSTOMER',
      sender_name: user.display_name,
      body: body.trim(),
      created_at_utc: now,
    });
    thread.status = 'OPEN';
    thread.updated_at_utc = now;
    return ok(deepClone(thread));
  }

  async getContentSettings(): Promise<ResultEnvelope<ContentSettingsRecord>> {
    const raw = deepClone(this.contentSettings);
    if (!raw.public_contact_enabled) {
      raw.public_contact_email = null;
      raw.public_contact_whatsapp_url = null;
      raw.public_contact_hours = null;
    }
    return ok(raw);
  }

  // --- FOUNDER ADMIN ---
  async adminListQueues(): Promise<ResultEnvelope<AdminQueuesDTO>> {
    const admin = this.requireFounder();
    if (!admin) return err('FORBIDDEN', 'Founder admin privileges required.', 'শুধুমাত্র ফাউন্ডার অ্যাডমিনের অনুমতি রয়েছে।');

    const grossVerifiedMinor = this.ledgerEntries
      .filter((e) => e.entry_type === 'CREDIT_VERIFIED')
      .reduce((sum, e) => sum + e.amount_minor, 0);
    const refundedTotalMinor = this.ledgerEntries
      .filter((e) => e.entry_type === 'DEBIT_REFUND')
      .reduce((sum, e) => sum + e.amount_minor, 0);
    const netVerifiedMinor = Math.max(0, grossVerifiedMinor - refundedTotalMinor);

    const pendingReviewMinor = this.payments
      .filter((p) => p.status === 'SUBMITTED' || p.status === 'UNDER_REVIEW')
      .reduce((sum, p) => sum + p.submitted_amount_minor, 0);
    const unpaidBalanceMinor = this.orders
      .filter((o) => o.state !== 'CANCELLED')
      .reduce((sum, o) => sum + o.balance_due_minor, 0);
    const activeSubscriptions = this.subscriptions.filter((s) => s.status === 'ACTIVE').length;

    const customerMap = new Map<string, { user_id: string; business_name: string; orders_count: number; verified_paid_minor: number }>();
    for (const [ownerId, biz] of this.businesses.entries()) {
      customerMap.set(ownerId, {
        user_id: ownerId,
        business_name: biz.business_name,
        orders_count: 0,
        verified_paid_minor: 0,
      });
    }
    for (const o of this.orders) {
      const existing = customerMap.get(o.owner_id) ?? {
        user_id: o.owner_id,
        business_name: o.business_name,
        orders_count: 0,
        verified_paid_minor: 0,
      };
      existing.orders_count += 1;
      existing.verified_paid_minor += o.verified_paid_minor;
      customerMap.set(o.owner_id, existing);
    }

    return ok({
      orders: deepClone(this.orders),
      payments: deepClone(this.payments),
      receipts: deepClone(this.receipts),
      quotes: deepClone(this.quotes),
      subscriptions: deepClone(this.subscriptions),
      customers: Array.from(customerMap.values()),
      audit_events: deepClone(this.auditEvents),
      support_threads: deepClone(this.supportThreads),
      metrics: {
        verified_revenue_minor: grossVerifiedMinor,
        refunded_total_minor: refundedTotalMinor,
        net_verified_revenue_minor: netVerifiedMinor,
        pending_review_minor: pendingReviewMinor,
        unpaid_balance_minor: unpaidBalanceMinor,
        total_orders: this.orders.length,
        active_subscriptions: activeSubscriptions,
      },
    });
  }

  private reconcileOrderFromLedger(order: OrderRecord) {
    const entries = this.ledgerEntries.filter((e) => e.order_id === order.id);
    const totals = reconcileLedgerTotals(entries, order.total_payable_minor);
    order.verified_paid_minor = totals.netVerifiedPaidMinor;
    order.balance_due_minor = totals.balanceDueMinor;
    order.overpayment_minor = totals.overpaymentMinor;
    order.refunded_total_minor = totals.refundedTotalMinor;
    return totals;
  }

  async adminApprovePayment(paymentId: string, verifiedAmountMinor: number, ledgerNote: string, idempotencyKey?: string) {
    const admin = this.requireFounder();
    if (!admin) {
      return err<{ payment: PaymentSubmissionRecord; receipt: ReceiptRecord; order: OrderRecord }>(
        'FORBIDDEN',
        'Founder admin privileges required.',
        'অ্যাডমিন অনুমতি প্রয়োজন।',
      );
    }

    const idem = this.checkIdempotency<{ payment: PaymentSubmissionRecord; receipt: ReceiptRecord; order: OrderRecord }>(
      admin.user_id,
      'admin_verify_payment',
      idempotencyKey,
      { paymentId, verifiedAmountMinor, ledgerNote: ledgerNote.trim() },
    );
    if (idem.hit) return idem.result;

    if (!ledgerNote.trim() || ledgerNote.trim().length < 5) {
      return err<{ payment: PaymentSubmissionRecord; receipt: ReceiptRecord; order: OrderRecord }>(
        'VALIDATION',
        'Provide an explicit ledger verification note (min 5 characters).',
        'পেমেন্ট যাচাইয়ের সুনির্দিষ্ট নোট লিখুন।',
      );
    }
    if (!Number.isSafeInteger(verifiedAmountMinor) || verifiedAmountMinor <= 0) {
      return err<{ payment: PaymentSubmissionRecord; receipt: ReceiptRecord; order: OrderRecord }>(
        'VALIDATION',
        'Verified amount must be a positive integer in minor units.',
        'যাচাইকৃত টাকার পরিমাণ সঠিক নয়।',
      );
    }

    const payment = this.payments.find((p) => p.id === paymentId);
    if (!payment) {
      return err<{ payment: PaymentSubmissionRecord; receipt: ReceiptRecord; order: OrderRecord }>(
        'NOT_FOUND',
        'Payment submission not found.',
        'পেমেন্ট পাওয়া যায়নি।',
      );
    }
    if (!canTransitionPayment(payment.status, 'VERIFIED')) {
      return err<{ payment: PaymentSubmissionRecord; receipt: ReceiptRecord; order: OrderRecord }>(
        'CONFLICT',
        `Payment ${payment.id} is already ${payment.status}. Repeated verification blocked.`,
        'এই পেমেন্টটি ইতিমধ্যেই যাচাই বা বাতিল হয়েছে। পুনরায় অনুমোদন করা যাবে না।',
      );
    }

    const order = this.orders.find((o) => o.id === payment.order_id);
    if (!order) {
      return err<{ payment: PaymentSubmissionRecord; receipt: ReceiptRecord; order: OrderRecord }>(
        'NOT_FOUND',
        'Linked order not found.',
        'সংশ্লিষ্ট অর্ডার পাওয়া যায়নি।',
      );
    }
    if (order.state === 'DRAFT' || order.state === 'CANCELLED' || order.state === 'COMPLETED') {
      return err<{ payment: PaymentSubmissionRecord; receipt: ReceiptRecord; order: OrderRecord }>(
        'INVALID_TRANSITION',
        `Cannot verify payment for order in state ${order.state}.`,
        'এই অবস্থার অর্ডারের পেমেন্ট যাচাই করা যাবে না।',
      );
    }

    const refKey = `${payment.method_id}:${payment.reference_normalized}`;
    if (this.verifiedReferences.has(refKey)) {
      return err<{ payment: PaymentSubmissionRecord; receipt: ReceiptRecord; order: OrderRecord }>(
        'DUPLICATE_REFERENCE',
        `Reference ${payment.reference_normalized} was already permanently verified on another payment.`,
        'এই রেফারেন্সটি ইতিমধ্যেই অন্য পেমেন্টে যাচাইকৃত হয়েছে।',
      );
    }

    const existingReceipt = this.receipts.find((r) => r.payment_id === payment.id);
    if (existingReceipt) {
      return err<{ payment: PaymentSubmissionRecord; receipt: ReceiptRecord; order: OrderRecord }>(
        'CONFLICT',
        'Receipt already exists for this payment.',
        'এই পেমেন্টের জন্য রসিদ ইতিমধ্যেই তৈরি হয়েছে।',
      );
    }

    const now = new Date().toISOString();
    this.verifiedReferences.add(refKey);
    payment.status = 'VERIFIED';
    payment.verified_amount_minor = verifiedAmountMinor;
    payment.refunded_amount_minor = payment.refunded_amount_minor ?? 0;
    payment.reviewed_at_utc = now;
    payment.review_actor_id = admin.user_id;
    payment.review_note = ledgerNote.trim();

    this.ledgerEntries.push({
      id: uid('led'),
      order_id: order.id,
      payment_id: payment.id,
      entry_type: 'CREDIT_VERIFIED',
      amount_minor: verifiedAmountMinor,
      note: ledgerNote.trim(),
      created_at_utc: now,
    });

    const totals = this.reconcileOrderFromLedger(order);
    order.updated_at_utc = now;

    const prevState = order.state;
    if (order.balance_due_minor === 0 && (order.state === 'PAYMENT_REVIEW' || order.state === 'AWAITING_PAYMENT')) {
      order.state = 'CONFIRMED';
    } else if (order.balance_due_minor > 0 && order.state === 'PAYMENT_REVIEW') {
      order.state = 'AWAITING_PAYMENT';
    }

    // Mark matching subscription billing cycle PAID_READY once order balance reaches 0
    if (order.balance_due_minor === 0) {
      for (const sub of this.subscriptions) {
        if (!sub.cycles) continue;
        for (const cyc of sub.cycles) {
          if (cyc.linked_order_id === order.id && cyc.status === 'PENDING_PAYMENT') {
            cyc.status = 'PAID_READY';
          }
        }
      }
    }

    const evtId = uid('evt');
    order.events.push({
      id: evtId,
      order_id: order.id,
      from_state: prevState,
      to_state: order.state,
      actor_role: 'FOUNDER_ADMIN',
      reason: `Verified ${payment.reference_normalized} (${verifiedAmountMinor} poisha). ${
        totals.overpaymentMinor > 0
          ? `Overpayment of ${totals.overpaymentMinor} poisha recorded pending founder refund/credit resolution.`
          : order.balance_due_minor > 0
            ? 'Partial balance remains due.'
            : 'Order confirmed.'
      }`,
      created_at_utc: now,
    });

    const receipt: ReceiptRecord = {
      id: uid('rcpt'),
      receipt_number: `DEMO-RCPT-${new Date().getFullYear()}-${String(this.receipts.length + 1).padStart(4, '0')}`,
      order_id: order.id,
      payment_id: payment.id,
      owner_id: order.owner_id,
      verified_amount_minor: verifiedAmountMinor,
      currency: 'BDT',
      issued_at_utc: now,
      watermark: 'DEMO_NON_LEGAL_RECEIPT',
    };
    this.receipts.unshift(receipt);

    this.pushNotification(
      order.owner_id,
      evtId,
      'PAYMENT',
      `Demo payment verified for ${order.order_code}`,
      `${order.order_code} অর্ডারের ডেমো পেমেন্ট যাচাই হয়েছে`,
      `Receipt ${receipt.receipt_number} issued. Current order status: ${order.state}.`,
      `রসিদ ${receipt.receipt_number} ইস্যু করা হয়েছে। বর্তমান অবস্থা: ${order.state}।`,
      `/app/orders/${order.id}`,
    );

    this.appendAudit(admin, 'PAYMENT_VERIFIED', 'PAYMENT', payment.id, `Verified ${payment.reference_normalized} -> ${receipt.receipt_number}`);

    const response = {
      payment: deepClone(payment),
      receipt: deepClone(receipt),
      order: deepClone(order),
    };
    this.recordIdempotency(idem.scopeKey, idem.payloadHash, response);
    return ok(response);
  }

  async adminRejectPayment(paymentId: string, reason: string, idempotencyKey?: string) {
    const admin = this.requireFounder();
    if (!admin) {
      return err<{ payment: PaymentSubmissionRecord; order: OrderRecord }>('FORBIDDEN', 'Founder admin required.', 'অনুমতি নেই।');
    }
    const idem = this.checkIdempotency<{ payment: PaymentSubmissionRecord; order: OrderRecord }>(
      admin.user_id,
      'admin_reject_payment',
      idempotencyKey,
      { paymentId, reason: reason.trim() },
    );
    if (idem.hit) return idem.result;

    if (!reason.trim() || reason.trim().length < 4) {
      return err<{ payment: PaymentSubmissionRecord; order: OrderRecord }>('VALIDATION', 'Provide rejection reason.', 'প্রত্যাখ্যানের কারণ উল্লেখ করুন।');
    }
    const payment = this.payments.find((p) => p.id === paymentId);
    if (!payment) {
      return err<{ payment: PaymentSubmissionRecord; order: OrderRecord }>('NOT_FOUND', 'Payment not found.', 'পাওয়া যায়নি।');
    }
    if (!canTransitionPayment(payment.status, 'REJECTED')) {
      return err<{ payment: PaymentSubmissionRecord; order: OrderRecord }>('INVALID_TRANSITION', 'Payment cannot be rejected in current state.', 'বর্তমান অবস্থায় বাতিল করা যাবে না।');
    }
    const order = this.orders.find((o) => o.id === payment.order_id)!;
    const now = new Date().toISOString();
    payment.status = 'REJECTED';
    payment.reviewed_at_utc = now;
    payment.review_actor_id = admin.user_id;
    payment.review_note = reason.trim();

    const prevState = order.state;
    const hasOtherPending = this.payments.some((p) => p.order_id === order.id && p.id !== payment.id && (p.status === 'SUBMITTED' || p.status === 'UNDER_REVIEW'));
    if (!hasOtherPending && order.balance_due_minor > 0 && order.state === 'PAYMENT_REVIEW') {
      order.state = 'AWAITING_PAYMENT';
    }
    const evtId = uid('evt');
    order.events.push({
      id: evtId,
      order_id: order.id,
      from_state: prevState,
      to_state: order.state,
      actor_role: 'FOUNDER_ADMIN',
      reason: `Payment rejected: ${payment.review_note}`,
      created_at_utc: now,
    });
    order.updated_at_utc = now;

    this.pushNotification(
      order.owner_id,
      evtId,
      'PAYMENT',
      `Payment review rejected for ${order.order_code}`,
      `${order.order_code}-এর পেমেন্ট প্রত্যাখ্যান করা হয়েছে`,
      `Reason: ${payment.review_note}. Please submit a valid reference.`,
      `কারণ: ${payment.review_note}। অনুগ্রহ করে সঠিক রেফারেন্স দিন।`,
      `/checkout/${order.id}`,
    );

    this.appendAudit(admin, 'PAYMENT_REJECTED', 'PAYMENT', payment.id, `Rejected ${payment.reference_normalized}: ${payment.review_note}`);

    const response = {
      payment: deepClone(payment),
      order: deepClone(order),
    };
    this.recordIdempotency(idem.scopeKey, idem.payloadHash, response);
    return ok(response);
  }

  async adminRefundPayment(
    paymentId: string,
    refundAmountMinor: number,
    reason: string,
    refundReference?: string,
    idempotencyKey?: string,
  ) {
    const admin = this.requireFounder();
    if (!admin) return err<{ payment: PaymentSubmissionRecord; order: OrderRecord }>('FORBIDDEN', 'Founder admin required.');

    const idem = this.checkIdempotency<{ payment: PaymentSubmissionRecord; order: OrderRecord }>(
      admin.user_id,
      'admin_refund_payment',
      idempotencyKey,
      { paymentId, refundAmountMinor, reason: reason.trim(), refundReference: refundReference?.trim() ?? null },
    );
    if (idem.hit) return idem.result;

    const payment = this.payments.find((p) => p.id === paymentId);
    if (!payment) return err<{ payment: PaymentSubmissionRecord; order: OrderRecord }>('NOT_FOUND', 'Payment not found.');
    if (payment.status !== 'VERIFIED' && payment.status !== 'PARTIALLY_REFUNDED') {
      return err<{ payment: PaymentSubmissionRecord; order: OrderRecord }>('INVALID_TRANSITION', 'Only verified or partially refunded payments can be refunded.');
    }

    const verifiedTotal = payment.verified_amount_minor ?? payment.submitted_amount_minor;
    const alreadyRefunded = payment.refunded_amount_minor ?? 0;
    const remainingRefundable = verifiedTotal - alreadyRefunded;
    if (!Number.isSafeInteger(refundAmountMinor) || refundAmountMinor <= 0 || refundAmountMinor > remainingRefundable) {
      return err<{ payment: PaymentSubmissionRecord; order: OrderRecord }>(
        'VALIDATION',
        `Invalid refund amount. Remaining refundable balance is ${remainingRefundable} minor units.`,
      );
    }
    if (reason.trim().length < 5) {
      return err<{ payment: PaymentSubmissionRecord; order: OrderRecord }>('VALIDATION', 'Refund reason (min 5 characters) required.');
    }

    const order = this.orders.find((o) => o.id === payment.order_id)!;
    const now = new Date().toISOString();
    const newRefundedTotal = alreadyRefunded + refundAmountMinor;
    const nextPaymentStatus = newRefundedTotal >= verifiedTotal ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
    if (!canTransitionPayment(payment.status, nextPaymentStatus)) {
      return err<{ payment: PaymentSubmissionRecord; order: OrderRecord }>('INVALID_TRANSITION', 'Refund state transition is not permitted.');
    }

    payment.refunded_amount_minor = newRefundedTotal;
    payment.status = nextPaymentStatus;
    payment.review_note = `${payment.review_note ?? ''} | REFUND(${refundAmountMinor}${refundReference ? `, ref=${refundReference.trim()}` : ''}): ${reason.trim()}`.trim();

    // Note: verifiedReferences is NEVER cleared on refund (CIO-004).
    this.ledgerEntries.push({
      id: uid('led'),
      order_id: order.id,
      payment_id: payment.id,
      entry_type: 'DEBIT_REFUND',
      amount_minor: refundAmountMinor,
      note: `${reason.trim()}${refundReference ? ` [ref: ${refundReference.trim()}]` : ''}`,
      created_at_utc: now,
    });

    this.reconcileOrderFromLedger(order);
    const prevState = order.state;
    // Never force CANCELLED; only reopen AWAITING_PAYMENT if CONFIRMED now has unpaid balance
    if (order.balance_due_minor > 0 && order.state === 'CONFIRMED') {
      order.state = 'AWAITING_PAYMENT';
    }
    order.updated_at_utc = now;

    // Reconcile linked subscription billing cycles if refund underfunds recurring coverage
    const recurringAvail = Math.max(0, order.verified_paid_minor - order.one_time_total_minor);
    const linkedCycles = this.subscriptions.flatMap((s) =>
      (s.cycles ?? [])
        .filter((c) => c.linked_order_id === order.id && !c.is_free_intro && (c.status === 'PAID_READY' || c.status === 'ACTIVE'))
        .map((c) => ({ sub: s, cycle: c })),
    );
    const totalNeeded = linkedCycles.reduce((sum, item) => sum + item.cycle.amount_minor, 0);
    if (totalNeeded > 0 && recurringAvail < totalNeeded) {
      for (const { sub, cycle } of linkedCycles) {
        if (cycle.status === 'PAID_READY') {
          cycle.status = 'PENDING_PAYMENT';
          this.appendAudit(admin, 'SUBSCRIPTION_CYCLE_UNFUNDED', 'SUBSCRIPTION', sub.id, `Cycle #${cycle.cycle_number} reverted to PENDING_PAYMENT after refund`);
        } else if (cycle.status === 'ACTIVE') {
          sub.entitlement_status = 'UNDERFUNDED_REVIEW';
          sub.entitlement_note = `Linked order ${order.order_code} became underfunded after refund (${reason.trim()}). Founder review required.`;
          this.appendAudit(admin, 'SUBSCRIPTION_UNDERFUNDED_REVIEW', 'SUBSCRIPTION', sub.id, `Active subscription flagged UNDERFUNDED_REVIEW after refund`);
        }
      }
    }

    const evtId = uid('evt');
    order.events.push({
      id: evtId,
      order_id: order.id,
      from_state: prevState,
      to_state: order.state,
      actor_role: 'FOUNDER_ADMIN',
      reason: `Compensating ${nextPaymentStatus === 'REFUNDED' ? 'full' : 'partial'} refund entry recorded (${refundAmountMinor} poisha): ${reason.trim()}`,
      created_at_utc: now,
    });

    this.pushNotification(
      order.owner_id,
      evtId,
      'PAYMENT',
      `Refund recorded for ${order.order_code}`,
      `${order.order_code} অর্ডারের রিফান্ড রেকর্ড হয়েছে`,
      `Compensating refund of ${refundAmountMinor} poisha recorded (${nextPaymentStatus}).`,
      `${refundAmountMinor} পয়সা রিফান্ড রেকর্ড করা হয়েছে।`,
      `/app/orders/${order.id}`,
    );
    this.appendAudit(admin, 'PAYMENT_REFUNDED', 'PAYMENT', payment.id, `Refunded ${refundAmountMinor} minor units (${nextPaymentStatus})`);

    const response = { payment: deepClone(payment), order: deepClone(order) };
    this.recordIdempotency(idem.scopeKey, idem.payloadHash, response);
    return ok(response);
  }

  async adminUpdateOrderState(orderId: string, nextState: OrderState, reason: string): Promise<ResultEnvelope<OrderRecord>> {
    const admin = this.requireFounder();
    if (!admin) return err('FORBIDDEN', 'Founder admin required.', 'অনুমতি নেই।');
    const order = this.orders.find((o) => o.id === orderId);
    if (!order) return err('NOT_FOUND', 'Order not found.', 'পাওয়া যায়নি।');
    if (!canTransitionOrder(order.state, nextState)) {
      return err('INVALID_TRANSITION', `Transition ${order.state} -> ${nextState} is not permitted.`, `${order.state} থেকে ${nextState} পরিবর্তন অনুমোদিত নয়।`);
    }
    if (nextState === 'CONFIRMED' && order.balance_due_minor > 0) {
      return err('CONFLICT', 'Order cannot be confirmed while an unpaid balance remains due.', 'বকেয়া থাকা অবস্থায় অর্ডার নিশ্চিত করা যাবে না।');
    }
    if (nextState === 'COMPLETED' && order.balance_due_minor > 0) {
      return err('CONFLICT', 'Order cannot be completed with unpaid balance due.', 'বকেয়া থাকা অবস্থায় অর্ডার সম্পন্ন করা যাবে না।');
    }
    const now = new Date().toISOString();
    const prevState = order.state;
    order.state = nextState;
    order.updated_at_utc = now;
    const evtId = uid('evt');
    order.events.push({
      id: evtId,
      order_id: order.id,
      from_state: prevState,
      to_state: nextState,
      actor_role: 'FOUNDER_ADMIN',
      reason: reason.trim() || `Updated status to ${nextState}.`,
      created_at_utc: now,
    });

    this.pushNotification(
      order.owner_id,
      evtId,
      'ORDER',
      `Order ${order.order_code} moved to ${nextState}`,
      `অর্ডার ${order.order_code}-এর বর্তমান অবস্থা ${nextState}`,
      reason.trim() || `Status updated by founder admin.`,
      reason.trim() || `ফাউন্ডার অ্যাডমিন দ্বারা স্ট্যাটাস হালনাগাদ হয়েছে।`,
      `/app/orders/${order.id}`,
    );
    this.appendAudit(admin, 'ORDER_TRANSITION', 'ORDER', order.id, `${prevState} -> ${nextState}`);
    return ok(deepClone(order));
  }

  async adminPublishDelivery(
    orderId: string,
    versionLabel: string,
    file: File | null,
    fileNameFallback: string,
    notes: string,
    idempotencyKey?: string,
  ): Promise<ResultEnvelope<DeliveryVersionRecord>> {
    const admin = this.requireFounder();
    if (!admin) return err('FORBIDDEN', 'Founder admin required.', 'অনুমতি নেই।');

    const idem = this.checkIdempotency<DeliveryVersionRecord>(admin.user_id, 'admin_publish_delivery', idempotencyKey, {
      orderId,
      versionLabel: versionLabel.trim(),
      fileName: file?.name ?? fileNameFallback.trim(),
      notes: notes.trim(),
    });
    if (idem.hit) return idem.result;

    const order = this.orders.find((o) => o.id === orderId);
    if (!order) return err('NOT_FOUND', 'Order not found.', 'পাওয়া যায়নি।');
    if (
      order.state !== 'CONFIRMED' &&
      order.state !== 'IN_PROGRESS' &&
      order.state !== 'CLIENT_REVIEW' &&
      order.state !== 'REVISION_REQUESTED'
    ) {
      return err(
        'INVALID_TRANSITION',
        `Order in state ${order.state} cannot accept delivery publication.`,
        'ডেলিভারি প্রকাশের জন্য অর্ডার নিশ্চিত বা চলমান অবস্থায় থাকতে হবে।',
      );
    }

    let safeName = fileNameFallback.trim() || 'demo-deliverable-package.zip';
    let sizeLabel = '1.8 MB (Sample)';
    if (file) {
      const check = validatePrivateUploadFile(file, 'DELIVERY');
      if (check.ok === false) return err('VALIDATION', check.error, check.errorBn);
      safeName = check.safeFileName;
      sizeLabel = `${Math.max(1, Math.round(file.size / 1024))} KB`;
    }

    // Supersede any previously pending delivery versions
    for (const existing of order.deliveries) {
      if (
        existing.published
        && ['PENDING_REVIEW', 'REVISION_REQUESTED'].includes(existing.customer_status)
        && !existing.superseded
      ) {
        existing.superseded = true;
      }
    }

    const now = new Date().toISOString();
    const delivery: DeliveryVersionRecord = {
      id: uid('del'),
      order_id: order.id,
      version_label: versionLabel.trim() || `v${order.deliveries.length + 1}.0-demo`,
      file_name: safeName,
      file_size_label: sizeLabel,
      file_size_bytes: file?.size,
      storage_object_key: `deliveries/${order.id}/${safeName}`,
      notes: notes.trim() || 'Published for client review.',
      published: true,
      published_at_utc: now,
      customer_status: 'PENDING_REVIEW',
      superseded: false,
    };
    order.deliveries.push(delivery);

    const prevState = order.state;
    order.state = 'CLIENT_REVIEW';
    order.updated_at_utc = now;
    const evtId = uid('evt');
    order.events.push({
      id: evtId,
      order_id: order.id,
      from_state: prevState,
      to_state: 'CLIENT_REVIEW',
      actor_role: 'FOUNDER_ADMIN',
      reason: `Published delivery ${delivery.version_label} (${delivery.file_name}).`,
      created_at_utc: now,
    });

    this.pushNotification(
      order.owner_id,
      evtId,
      'DELIVERY',
      `New delivery ${delivery.version_label} ready for review`,
      `নতুন ডেলিভারি ${delivery.version_label} রিভিউয়ের জন্য প্রস্তুত`,
      `${delivery.file_name} published for order ${order.order_code}.`,
      `অর্ডার ${order.order_code}-এর জন্য ${delivery.file_name} প্রকাশিত হয়েছে।`,
      `/app/orders/${order.id}`,
    );
    this.appendAudit(admin, 'DELIVERY_PUBLISHED', 'DELIVERY', delivery.id, `Published ${delivery.version_label} for ${order.order_code}`);

    this.recordIdempotency(idem.scopeKey, idem.payloadHash, delivery);
    return ok(deepClone(delivery));
  }

  async adminActivatePlan(subscriptionId: string, idempotencyKey?: string): Promise<ResultEnvelope<SubscriptionRecord>> {
    const admin = this.requireFounder();
    if (!admin) return err('FORBIDDEN', 'Founder admin required.', 'অনুমতি নেই।');

    const idem = this.checkIdempotency<SubscriptionRecord>(admin.user_id, 'admin_activate_subscription', idempotencyKey, {
      subscriptionId,
    });
    if (idem.hit) return idem.result;

    const sub = this.subscriptions.find((s) => s.id === subscriptionId);
    if (!sub) return err('NOT_FOUND', 'Subscription not found.', 'পাওয়া যায়নি।');
    if (sub.status === 'CANCELLED') {
      return err('INVALID_TRANSITION', 'Cancelled subscription cannot be activated.', 'বাতিলকৃত সাবস্ক্রিপশন সক্রিয় করা যাবে না।');
    }
    if (!canTransitionSubscription(sub.status, 'ACTIVE')) {
      return err('INVALID_TRANSITION', `Cannot activate from ${sub.status}.`, 'এই অবস্থা থেকে সক্রিয় করা যাবে না।');
    }

    const cycles = sub.cycles ?? [];
    const readyCycle = cycles.find((c) => c.status === 'PAID_READY');
    if (!readyCycle) {
      return err(
        'CONFLICT',
        'No unactivated paid billing cycle exists. Verified payment on the initial or renewal order is required first.',
        'সক্রিয়করণের জন্য কোনো যাচাইকৃত বিলিং সাইকেল পাওয়া যায়নি। আগে পেমেন্ট যাচাই করুন।',
      );
    }

    const linkedOrder = this.orders.find((o) => o.id === readyCycle.linked_order_id);
    if (!linkedOrder || linkedOrder.verified_paid_minor <= 0 || linkedOrder.balance_due_minor > 0) {
      return err(
        'CONFLICT',
        'Cannot activate subscription cycle before full verified payment on its billing order.',
        'সংশ্লিষ্ট অর্ডারের পূর্ণ যাচাইকৃত পেমেন্ট ছাড়া সাবস্ক্রিপশন সক্রিয় করা যাবে না।',
      );
    }

    const nowMs = Date.now();
    const existingEndMs = sub.period_end_utc ? new Date(sub.period_end_utc).getTime() : 0;
    const startMs = sub.status === 'ACTIVE' && existingEndMs > nowMs ? existingEndMs : nowMs;
    const endMs = startMs + 30 * 86400 * 1000;
    const nowIso = new Date(nowMs).toISOString();
    const startIso = new Date(startMs).toISOString();
    const endIso = new Date(endMs).toISOString();

    readyCycle.status = 'ACTIVE';
    readyCycle.period_start_utc = startIso;
    readyCycle.period_end_utc = endIso;
    readyCycle.activated_at_utc = nowIso;

    sub.status = 'ACTIVE';
    sub.entitlement_status = 'ACTIVE';
    sub.entitlement_note = '';
    sub.period_start_utc = sub.period_start_utc ?? startIso;
    sub.period_end_utc = endIso;
    sub.renewal_requested = false;
    if (sub.pending_renewal_order_id === readyCycle.linked_order_id) {
      sub.pending_renewal_order_id = null;
    }

    const evtId = uid('evt');
    this.pushNotification(
      sub.owner_id,
      evtId,
      'SUBSCRIPTION',
      `Subscription ${sub.plan_name_en} activated (Cycle #${readyCycle.cycle_number})`,
      `সাবস্ক্রিপশন ${sub.plan_name_bn} সক্রিয় হয়েছে (সাইকেল #${readyCycle.cycle_number})`,
      `Active through ${endIso.slice(0, 10)}.`,
      `মেয়াদ ${endIso.slice(0, 10)} পর্যন্ত সক্রিয়।`,
      '/app/subscriptions',
    );
    this.appendAudit(admin, 'SUBSCRIPTION_ACTIVATED', 'SUBSCRIPTION', sub.id, `Activated cycle #${readyCycle.cycle_number} for ${sub.plan_id}`);

    this.recordIdempotency(idem.scopeKey, idem.payloadHash, sub);
    return ok(deepClone(sub));
  }

  async adminReconcileSubscriptionEntitlement(
    subscriptionId: string,
    action: 'APPROVE_EXCEPTION' | 'SUSPEND_ACCESS' | 'CANCEL_SUBSCRIPTION' | 'RESTORE_ACTIVE',
    reason: string,
  ): Promise<ResultEnvelope<SubscriptionRecord>> {
    const admin = this.requireFounder();
    if (!admin) return err('FORBIDDEN', 'Founder admin required.', 'অনুমতি নেই।');
    if (reason.trim().length < 5) {
      return err('VALIDATION', 'Reconciliation reason required (min 5 chars).', 'কারণ লিখুন (ন্যূনতম ৫ অক্ষর)।');
    }
    const sub = this.subscriptions.find((s) => s.id === subscriptionId);
    if (!sub) return err('NOT_FOUND', 'Subscription not found.', 'পাওয়া যায়নি।');

    if (action === 'APPROVE_EXCEPTION') {
      sub.entitlement_status = 'EXCEPTION_APPROVED';
      sub.entitlement_note = reason.trim();
    } else if (action === 'SUSPEND_ACCESS') {
      sub.entitlement_status = 'SUSPENDED';
      sub.entitlement_note = reason.trim();
    } else if (action === 'CANCEL_SUBSCRIPTION') {
      sub.status = 'CANCELLED';
      sub.entitlement_status = 'CANCELLED';
      sub.entitlement_note = reason.trim();
      sub.renewal_requested = false;
      sub.pending_renewal_order_id = null;
      for (const c of sub.cycles ?? []) {
        if (c.status === 'PENDING_PAYMENT' || c.status === 'PAID_READY' || c.status === 'ACTIVE') {
          c.status = 'CANCELLED';
        }
      }
    } else if (action === 'RESTORE_ACTIVE') {
      if (sub.status === 'CANCELLED') {
        return err('INVALID_TRANSITION', 'Cancelled subscriptions cannot be restored.', 'বাতিলকৃত সাবস্ক্রিপশন পুনরায় চালু করা যাবে না।');
      }
      sub.entitlement_status = 'ACTIVE';
      sub.entitlement_note = reason.trim();
    }

    this.appendAudit(admin, `SUBSCRIPTION_ENTITLEMENT_${action}`, 'SUBSCRIPTION', sub.id, reason.trim());
    return ok(deepClone(sub));
  }

  async adminListRateDrafts(): Promise<ResultEnvelope<RateOptionDTO[]>> {
    const admin = this.requireFounder();
    if (!admin) return err('FORBIDDEN', 'Founder admin required.', 'অনুমতি নেই।');
    const merged = [
      ...this.catalog.core_rate_options,
      ...this.catalog.addons,
      ...this.catalog.solutions,
      ...this.catalog.managed_plan_tiers,
      ...this.demoRates,
      ...this.demoPlans,
    ];
    return ok(deepClone(merged));
  }

  async adminUpdateRateDraft(input: AdminRateDraftInput): Promise<ResultEnvelope<RateOptionDTO>> {
    const admin = this.requireFounder();
    if (!admin) return err('FORBIDDEN', 'Founder admin required.');
    const collections = [
      this.catalog.core_rate_options,
      this.catalog.addons,
      this.catalog.solutions,
      this.catalog.managed_plan_tiers,
      this.demoRates,
      this.demoPlans,
    ];
    if (!input.expected_price_version || !input.expected_price_version.trim()) {
      return err('VALIDATION', 'expected_price_version is required for founder rate updates.');
    }
    for (const list of collections) {
      const target = list.find((r) => r.id === input.rate_id);
      if (target) {
        if (target.price_version !== input.expected_price_version) {
          return err(
            'CONFLICT',
            `Rate draft ${target.id} was modified concurrently (expected ${input.expected_price_version}, current ${target.price_version}). Reload and retry.`,
          );
        }
        if (input.price_minor !== null && (!Number.isSafeInteger(input.price_minor) || input.price_minor < 0)) {
          return err('VALIDATION', 'Price must be null or a non-negative safe integer.');
        }
        if (input.active && (input.price_minor === null || input.source_release_status === 'PRE_RELEASE')) {
          return err('VALIDATION', 'Active rate requires a non-null approved price.');
        }
        target.price_minor = input.price_minor;
        target.active = input.active;
        target.source_release_status = input.source_release_status;
        if (input.scope_en !== undefined) target.scope_en = input.scope_en;
        if (input.scope_bn !== undefined) target.scope_bn = input.scope_bn;
        if (input.draftBn !== undefined) target.draftBn = input.draftBn;
        this.rateVersionCounter += 1;
        target.price_version = `v${this.rateVersionCounter}-${Math.random().toString(36).slice(2, 6)}`;
        this.appendAudit(admin, 'RATE_UPDATED', 'RATE', target.id, `ver=${target.price_version}, active=${target.active}, status=${target.source_release_status}, price_minor=${target.price_minor}`);
        return ok(deepClone(target));
      }
    }
    return err('NOT_FOUND', `Rate ${input.rate_id} not found.`);
  }

  /** @deprecated Compatibility alias — use adminListRateDrafts() */
  async adminListCatalogDrafts(): Promise<ResultEnvelope<RateOptionDTO[]>> {
    return this.adminListRateDrafts();
  }

  async adminUpdateServiceDraft(input: AdminServiceDraftInput): Promise<ResultEnvelope<ServiceFamilyDTO>> {
    const admin = this.requireFounder();
    if (!admin) return err('FORBIDDEN', 'Founder admin required.');
    const svc = this.catalog.services.find((s) => s.id === input.service_id);
    if (!svc) return err('NOT_FOUND', `Service ${input.service_id} not found.`);
    svc.availability = input.availability;
    svc.publication = input.publication;
    if (input.summary_en !== undefined) svc.summary_en = input.summary_en;
    if (input.summary_bn !== undefined) svc.summary_bn = input.summary_bn;
    if (input.draftBn !== undefined) svc.draftBn = input.draftBn;
    this.appendAudit(admin, 'SERVICE_UPDATED', 'SERVICE', svc.id, `availability=${svc.availability}, pub=${svc.publication}`);
    return ok(deepClone(svc));
  }

  async adminGetContentSettings(): Promise<ResultEnvelope<ContentSettingsRecord>> {
    const admin = this.requireFounder();
    if (!admin) return err('FORBIDDEN', 'Founder admin required.', 'অনুমতি নেই।');
    return ok(deepClone(this.contentSettings));
  }

  async adminSaveContent(settings: ContentSettingsRecord): Promise<ResultEnvelope<ContentSettingsRecord>> {
    const admin = this.requireFounder();
    if (!admin) return err('FORBIDDEN', 'Founder admin required.', 'অনুমতি নেই।');
    const check = validatePublicContactSettings(settings);
    if (check.ok === false) {
      return err('VALIDATION', check.error, check.errorBn);
    }
    this.contentSettings = {
      ...deepClone(settings),
      public_contact_enabled: check.enabled,
      public_contact_email: check.email,
      public_contact_whatsapp_url: check.whatsappUrl,
      public_contact_hours: check.hours,
    };
    this.appendAudit(
      admin,
      'CONTENT_UPDATED',
      'CONTENT',
      'global',
      `Updated homepage content settings (public_contact_enabled=${String(check.enabled)}).`,
    );
    return ok(deepClone(this.contentSettings));
  }

  async adminListPaymentMethodConfigs(): Promise<ResultEnvelope<PaymentMethodAdminConfig[]>> {
    const admin = this.requireFounder();
    if (!admin) return err('FORBIDDEN', 'Founder admin required.', 'অনুমতি নেই।');
    const list: PaymentMethodAdminConfig[] = this.paymentMethods.map((m) => {
      const secret = this.paymentMethodSecrets.get(m.id);
      const dest = secret?.destination_account ?? '';
      const masked = dest.length > 4 ? `${dest.slice(0, 3)}***${dest.slice(-4)}` : dest;
      return {
        ...deepClone(m),
        account_type: secret?.account_type ?? (m.id === 'pathao_pay_qr' ? 'PAYMENT_GATEWAY_QR' : 'MERCHANT'),
        destination_account: dest,
        destination_wallet_masked: masked,
        destination_instructions_en: secret?.instructions_en ?? m.account_hint_en,
        destination_instructions_bn: secret?.instructions_bn ?? m.account_hint_bn,
        qr_object_key: secret?.qr_object_key ?? null,
        founder_terms_confirmed: Boolean(secret?.founder_terms_confirmed),
      };
    });
    return ok(list);
  }

  async adminUploadPaymentQr(
    methodId: PaymentMethodConfig['id'],
    file: File,
  ): Promise<ResultEnvelope<{ object_key: string; file_name: string }>> {
    const admin = this.requireFounder();
    if (!admin) return err('FORBIDDEN', 'Founder admin required.', 'অনুমতি নেই।');
    if (!this.isOnlineProvider()) return err('OFFLINE', 'Upload requires internet connectivity.', 'ইন্টারনেট সংযোগ প্রয়োজন।');
    const check = validatePrivateUploadFile(file, 'PAYMENT_QR');
    if (check.ok === false) return err('VALIDATION', check.error, check.errorBn);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const magic = validateQrImageMagicBytes(bytes, file.type);
    if (magic.ok === false) return err('VALIDATION', magic.error, magic.errorBn);
    const nonce =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : Math.random().toString(36).slice(2);
    const objectKey = `payment-qr/${methodId}-${Date.now()}-${nonce}-${check.safeFileName}`;
    this.appendAudit(admin, 'PAYMENT_QR_UPLOADED', 'PAYMENT_METHOD', methodId, `Uploaded QR asset ${objectKey}`);
    return ok({ object_key: objectKey, file_name: check.safeFileName });
  }

  private validatePaymentReceiverFormat(
    methodId: PaymentMethodConfig['id'],
    accountType: ConfigurePaymentMethodInput['account_type'],
    dest: string,
    qr: string | null,
  ): string | null {
    const cleanDest = dest.trim();
    const cleanQr = qr?.trim() || '';
    const digitsOnly = cleanDest.replace(/\D/g, '');
    const lower = cleanDest.toLowerCase();

    if (cleanDest) {
      if (
        lower === 'test' ||
        lower === 'placeholder' ||
        lower === 'dummy' ||
        lower === 'n/a' ||
        /^1234+$/.test(cleanDest) ||
        /^0+$/.test(cleanDest) ||
        /^(\+?88)?01[3-9]0{8}$/.test(cleanDest) ||
        /^(\+?88)?01[3-9]1{8}$/.test(cleanDest)
      ) {
        return 'Placeholder or trivial test payment destination is not permitted.';
      }
    }

    if (cleanQr) {
      if (
        cleanQr.includes('..') ||
        !cleanQr.startsWith('payment-qr/') ||
        !/\.(png|jpg|jpeg|webp)$/i.test(cleanQr)
      ) {
        return 'QR object key must be a valid image under payment-qr/ without path traversal.';
      }
    }

    if (methodId === 'bkash' || methodId === 'nagad' || methodId === 'rocket' || methodId === 'upay') {
      if (!cleanDest) {
        return `${methodId} requires a valid destination wallet number or merchant account code.`;
      }
      if (accountType === 'BANK') {
        if (cleanDest.length < 8 || digitsOnly.length < 6) {
          return 'Bank destination must include a valid bank account number (minimum 8 characters and 6 digits).';
        }
      } else {
        const isBdMobile = /^(\+?88)?01[3-9]\d{8,9}$/.test(cleanDest);
        const isMerchantCode =
          accountType === 'MERCHANT' &&
          /^[A-Za-z0-9][A-Za-z0-9._-]{5,39}$/.test(cleanDest) &&
          digitsOnly.length >= 3;
        if (!isBdMobile && !isMerchantCode) {
          return `${methodId} destination must be an 11-digit BD mobile wallet (12-digit for Rocket) or a structured merchant account code.`;
        }
      }
    } else if (methodId === 'pathao_pay_qr') {
      const hasValidDest = cleanDest.length >= 6 && digitsOnly.length >= 3;
      if (!cleanQr && !hasValidDest) {
        return 'Pathao Pay QR requires either a private payment-qr/ image or a valid merchant destination code.';
      }
    }
    return null;
  }

  async adminConfigurePaymentMethod(input: ConfigurePaymentMethodInput): Promise<ResultEnvelope<PaymentMethodAdminConfig>> {
    const admin = this.requireFounder();
    if (!admin) return err('FORBIDDEN', 'Founder admin required.', 'অনুমতি নেই।');
    const method = this.paymentMethods.find((m) => m.id === input.method_id);
    if (!method) return err('NOT_FOUND', 'Payment method not found.', 'পাওয়া যায়নি।');

    if (input.enabled && !input.founder_terms_confirmed) {
      return err(
        'VALIDATION',
        'Founder commercial terms confirmation is required before enabling a payment receiver channel.',
        'পেমেন্ট চ্যানেল চালু করার আগে প্রতিষ্ঠাতার বাণিজ্যিক শর্তাবলি নিশ্চিত করা আবশ্যক।',
      );
    }

    const dest = input.destination_account.trim();
    const qr = input.qr_object_key?.trim() || null;
    if (input.enabled && !dest && !qr) {
      return err(
        'VALIDATION',
        'A destination account or private QR object key is required before enabling a payment channel.',
        'পেমেন্ট চ্যানেল চালু করার আগে অ্যাকাউন্ট নম্বর বা QR অবজেক্ট কী প্রদান করতে হবে।',
      );
    }

    if (input.enabled || dest || qr) {
      const fmtError = this.validatePaymentReceiverFormat(input.method_id, input.account_type, dest, qr);
      if (fmtError) {
        return err('VALIDATION', fmtError, 'পেমেন্ট রিসিভারের ফরম্যাট বৈধ নয়।');
      }
    }

    if (input.account_hint_en) method.account_hint_en = input.account_hint_en.trim();
    if (input.account_hint_bn) method.account_hint_bn = input.account_hint_bn.trim();

    const now = new Date().toISOString();
    const secret: PaymentMethodSecretMock = {
      method_id: input.method_id,
      account_type: input.account_type,
      destination_account: dest || null,
      qr_object_key: qr,
      instructions_en: input.instructions_en.trim() || null,
      instructions_bn: input.instructions_bn.trim() || null,
      founder_terms_confirmed: input.founder_terms_confirmed,
      founder_confirmed_at_utc: input.founder_terms_confirmed ? now : null,
    };
    this.paymentMethodSecrets.set(input.method_id, secret);
    method.enabled = Boolean(input.enabled && secret.founder_terms_confirmed && (dest || qr));

    const masked = dest.length > 4 ? `${dest.slice(0, 3)}***${dest.slice(-4)}` : dest;
    this.appendAudit(admin, 'PAYMENT_METHOD_CONFIGURED', 'PAYMENT_METHOD', input.method_id, `Configured ${input.method_id} (enabled=${method.enabled}, terms=${secret.founder_terms_confirmed})`);
    return ok({
      ...deepClone(method),
      account_type: secret.account_type,
      destination_account: dest,
      destination_wallet_masked: masked,
      destination_instructions_en: secret.instructions_en ?? method.account_hint_en,
      destination_instructions_bn: secret.instructions_bn ?? method.account_hint_bn,
      qr_object_key: secret.qr_object_key,
      founder_terms_confirmed: secret.founder_terms_confirmed,
    });
  }

  /** @deprecated Compatibility alias — use adminUploadPaymentQr() */
  async adminUploadPaymentReceiverQr(methodId: PaymentMethodConfig['id'], file: File): Promise<ResultEnvelope<{ object_key: string }>> {
    const res = await this.adminUploadPaymentQr(methodId, file);
    if (res.error || !res.data) {
      return { data: null, error: res.error, request_id: res.request_id };
    }
    return ok({ object_key: res.data.object_key });
  }

  async adminTogglePaymentMethod(methodId: PaymentMethodConfig['id'], enabled: boolean): Promise<ResultEnvelope<PaymentMethodConfig[]>> {
    const admin = this.requireFounder();
    if (!admin) return err('FORBIDDEN', 'Founder admin required.', 'অনুমতি নেই।');
    const method = this.paymentMethods.find((m) => m.id === methodId);
    if (!method) return err('NOT_FOUND', 'Payment method not found.', 'পাওয়া যায়নি।');
    if (enabled) {
      const secret = this.paymentMethodSecrets.get(methodId);
      const hasDestination = Boolean(secret?.destination_account?.trim() || secret?.qr_object_key?.trim());
      if (!secret || !secret.founder_terms_confirmed || !hasDestination) {
        return err(
          'VALIDATION',
          'Configure receiver destination/QR and confirm founder commercial terms before enabling this payment method.',
          'এই পেমেন্ট মাধ্যম সক্রিয় করার আগে রিসিভার অ্যাকাউন্ট/QR এবং ফাউন্ডার শর্তাবলী নিশ্চিত করুন।',
        );
      }
      const fmtError = this.validatePaymentReceiverFormat(
        methodId,
        secret.account_type,
        secret.destination_account ?? '',
        secret.qr_object_key,
      );
      if (fmtError) {
        return err('VALIDATION', fmtError, 'পেমেন্ট রিসিভারের ফরম্যাট বৈধ নয়।');
      }
    }
    method.enabled = enabled;
    this.appendAudit(admin, 'PAYMENT_METHOD_TOGGLED', 'PAYMENT_METHOD', methodId, `${methodId} enabled=${enabled}`);
    return ok(deepClone(this.paymentMethods));
  }

  async adminReplySupportThread(threadId: string, body: string): Promise<ResultEnvelope<SupportThreadRecord>> {
    const admin = this.requireFounder();
    if (!admin) return err('FORBIDDEN', 'Founder admin required.', 'অনুমতি নেই।');
    const thread = this.supportThreads.find((t) => t.id === threadId);
    if (!thread) return err('NOT_FOUND', 'Support thread not found.', 'পাওয়া যায়নি।');
    const now = new Date().toISOString();
    thread.messages.push({
      id: uid('msg'),
      sender_role: 'FOUNDER_ADMIN',
      sender_name: admin.display_name,
      body: body.trim(),
      created_at_utc: now,
    });
    thread.status = 'REPLIED';
    thread.updated_at_utc = now;
    this.pushNotification(
      thread.owner_id,
      uid('sup-reply'),
      'SUPPORT',
      `Reply on support ticket: ${thread.subject}`,
      `সাপোর্ট টিকেটে উত্তর এসেছে: ${thread.subject}`,
      body.trim().slice(0, 120),
      body.trim().slice(0, 120),
      '/app/support',
    );
    return ok(deepClone(thread));
  }

  async adminOfferQuote(quoteId: string, amountMinor: number, offerNotes: string, expiryDays = 14): Promise<ResultEnvelope<QuoteRecord>> {
    const admin = this.requireFounder();
    if (!admin) return err('FORBIDDEN', 'Founder admin required.', 'অনুমতি নেই।');
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      return err('VALIDATION', 'Offered amount must be a positive integer in minor units.');
    }
    const quote = this.quotes.find((q) => q.id === quoteId);
    if (!quote) return err('NOT_FOUND', 'Quote not found.', 'পাওয়া যায়নি।');
    if (!canTransitionQuote(quote.state, 'OFFERED')) {
      return err('INVALID_TRANSITION', 'Quote cannot be offered in current state.', 'কোটেশন অফার করা যাবে না।');
    }
    quote.state = 'OFFERED';
    quote.offer_version = (quote.offer_version ?? 0) + 1;
    quote.offered_amount_minor = amountMinor;
    quote.offer_notes = offerNotes.trim();
    quote.expires_at_utc = new Date(Date.now() + Math.max(1, expiryDays) * 86400 * 1000).toISOString();
    this.appendAudit(admin, 'QUOTE_OFFERED', 'QUOTE', quote.id, `Offered v${quote.offer_version}: ${amountMinor} minor units`);
    return ok(deepClone(quote));
  }

  async adminReviewEngagementRequirement(
    input: ReviewEngagementRequirementInput,
  ): Promise<ResultEnvelope<EngagementRequirementRecord>> {
    const admin = this.requireFounder();
    if (!admin) return err('FORBIDDEN', 'Founder admin required.', 'অনুমতি নেই।');
    if (!['APPROVED', 'COMPLETED', 'REJECTED', 'BLOCKED'].includes(input.decision)) {
      return err('VALIDATION', 'Invalid requirement review decision.');
    }
    const cleanNote = (input.review_note ?? '').trim();
    if ((input.decision === 'REJECTED' || input.decision === 'BLOCKED') && cleanNote.length < 5) {
      return err(
        'VALIDATION',
        'Rejection/blocker note requires at least 5 characters.',
        'প্রত্যাখ্যান বা ব্লকারের কারণ কমপক্ষে ৫ অক্ষরের হতে হবে।',
      );
    }

    let targetOrder: OrderRecord | undefined;
    let targetReq: EngagementRequirementRecord | undefined;
    for (const ord of this.orders) {
      const found = ord.requirements?.find((r) => r.id === input.requirement_id);
      if (found) {
        targetOrder = ord;
        targetReq = found;
        break;
      }
    }
    if (!targetOrder || !targetReq) {
      return err('NOT_FOUND', 'Engagement requirement not found.', 'অনবোর্ডিং চাহিদা পাওয়া যায়নি।');
    }

    const now = new Date().toISOString();
    targetReq.status = input.decision;
    targetReq.review_note = cleanNote;
    targetReq.reviewed_at_utc = now;
    targetReq.reviewed_by = admin.user_id;
    targetReq.updated_at_utc = now;
    targetOrder.updated_at_utc = now;

    this.pushNotification(
      targetReq.owner_id,
      `${targetReq.id}-${input.decision}-${Date.now()}`,
      'ORDER',
      input.decision === 'APPROVED' || input.decision === 'COMPLETED'
        ? `Onboarding Input Approved — ${targetReq.title_en}`
        : `Action Needed on Onboarding Input — ${targetReq.title_en}`,
      input.decision === 'APPROVED' || input.decision === 'COMPLETED'
        ? `অনবোর্ডিং তথ্য অনুমোদিত — ${targetReq.title_bn}`
        : `অনবোর্ডিং তথ্যে সংশোধন প্রয়োজন — ${targetReq.title_bn}`,
      cleanNote || `Status updated to ${input.decision}.`,
      cleanNote || `বর্তমান অবস্থা: ${input.decision}`,
      `/app/orders/${targetOrder.id}`,
    );

    this.appendAudit(
      admin,
      `ENGAGEMENT_REQUIREMENT_${input.decision}`,
      'ENGAGEMENT_REQUIREMENT',
      targetReq.id,
      `Reviewed ${targetReq.requirement_key} -> ${input.decision}${cleanNote ? ` (${cleanNote})` : ''}`,
    );

    return ok(deepClone(targetReq));
  }

  // Deprecated demo wrappers forwarding to unified handlers
  async adminApproveDemoPayment(paymentId: string, note: string) {
    const payment = this.payments.find((p) => p.id === paymentId);
    const amount = payment?.submitted_amount_minor ?? 0;
    return this.adminApprovePayment(paymentId, amount, note);
  }

  async adminRejectDemoPayment(paymentId: string, reason: string) {
    return this.adminRejectPayment(paymentId, reason);
  }

  async adminPublishDemoDelivery(orderId: string, versionLabel: string, fileName: string, notes: string) {
    return this.adminPublishDelivery(orderId, versionLabel, null, fileName, notes);
  }

  async adminActivateDemoPlan(subscriptionId: string) {
    return this.adminActivatePlan(subscriptionId);
  }
}

const rawMockRepository = new MockRepository();
export const mockRepository: IRepository = new Proxy(rawMockRepository, {
  get(target, prop, receiver) {
    const value = Reflect.get(target, prop, receiver);
    if (typeof value !== 'function') return value;
    const key = String(prop);
    const isReadOnly =
      key.startsWith('list') ||
      key.startsWith('get') ||
      key.startsWith('search') ||
      key === 'calculatePreview' ||
      key === 'adminListQueues' ||
      key === 'adminGetContentSettings';
    return async (...args: unknown[]) => {
      const res = await value.apply(target, args);
      if (!isReadOnly) {
        target.persistToStorage();
      }
      return res;
    };
  },
});
