import { calculateAuthoritativePricing, calculateCartPricing, type CatalogLookup } from '../domain/pricing';
import {
  canTransitionOrder,
  canTransitionPayment,
  canTransitionQuote,
  canTransitionSubscription,
  evaluateAmountMismatch,
  normalizePaymentReference,
} from '../domain/stateMachines';
import { validatePrivateUploadFile } from '../domain/validation';
import type {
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
  ContentSettingsRecord,
  DeliveryVersionRecord,
  ErrorCode,
  ManagedPlanDTO,
  NotificationRecord,
  OrderRecord,
  OrderState,
  PaymentMethodConfig,
  PaymentSubmissionRecord,
  QuoteRecord,
  RateOptionDTO,
  ReceiptRecord,
  ResultEnvelope,
  ServiceFamilyDTO,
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

export class MockRepository implements IRepository {
  readonly mode = 'DEMO_MOCK' as const;

  private session: UserSession | null = null;
  private isOnlineProvider: () => boolean;
  private catalog: CatalogSummary = deepClone(PUBLIC_CATALOG);
  private demoRates: RateOptionDTO[] = deepClone(DEMO_RATE_FIXTURES);
  private demoAddons: AddonDTO[] = deepClone(DEMO_ADDON_FIXTURES);
  private demoPlans: ManagedPlanDTO[] = deepClone(DEMO_PLAN_FIXTURES);

  private paymentMethods: PaymentMethodConfig[] = deepClone(INITIAL_PAYMENT_METHODS);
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
          contentSettings: this.contentSettings,
        }),
      );
    } catch {
      // ignore storage quota errors
    }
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

  async register(email: string, password: string, displayName: string) {
    if (!email.includes('@') || password.length < 8 || displayName.trim().length < 2) {
      return err<{ session: UserSession | null; emailConfirmationRequired: boolean }>(
        'VALIDATION',
        'Valid name, email, and 8+ char password required.',
        'সঠিক নাম, ইমেইল এবং কমপক্ষে ৮ অক্ষরের পাসওয়ার্ড দিন।',
      );
    }
    const created: UserSession = {
      user_id: `demo-user-${email.trim().toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12)}`,
      email: email.trim().toLowerCase(),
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

  async requestQuote(items: CartItemInput[], briefNotes: string): Promise<ResultEnvelope<QuoteRecord>> {
    if (!this.checkOnline()) {
      return err('OFFLINE', 'Quote submission disabled while offline.', 'অফলাইন অবস্থায় কোটেশন পাঠানো যাবে না।');
    }
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required to request a quote.', 'কোটেশন অনুরোধ করতে লগইন করুন।');
    if (!items.length) return err('VALIDATION', 'Select at least one service.', 'কমপক্ষে একটি সেবা নির্বাচন করুন।');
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

  async acceptQuote(quoteId: string, _idempotencyKey?: string): Promise<ResultEnvelope<OrderRecord>> {
    if (!this.checkOnline()) {
      return err('OFFLINE', 'Checkout disabled while offline.', 'অফলাইন অবস্থায় চেকআউট বন্ধ রয়েছে।');
    }
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');
    const quote = this.quotes.find((q) => q.id === quoteId);
    if (!quote) return err('NOT_FOUND', 'Quote not found.', 'কোটেশন পাওয়া যায়নি।');
    if (quote.owner_id !== user.user_id) return err('FORBIDDEN', 'Access denied.', 'অনুমতি নেই।');
    if (quote.state === 'ACCEPTED') {
      const existingOrder = this.orders.find((o) => o.brief_summary === quote.brief_notes && o.owner_id === user.user_id);
      if (existingOrder) return ok(deepClone(existingOrder));
      return err('CONFLICT', 'Quote already accepted.', 'কোটেশন ইতিমধ্যেই গৃহীত হয়েছে।');
    }
    if (new Date(quote.expires_at_utc).getTime() < Date.now()) {
      quote.state = 'EXPIRED';
      return err('INVALID_TRANSITION', 'Quote has expired and cannot be accepted.', 'কোটেশনের মেয়াদ উত্তীর্ণ হয়েছে।');
    }
    if (!canTransitionQuote(quote.state, 'ACCEPTED') || quote.offered_amount_minor === null) {
      return err('INVALID_TRANSITION', 'Only an offered quote with an approved amount can be accepted.', 'শুধুমাত্র অফারকৃত কোটেশন গ্রহণ করা যাবে।');
    }

    quote.state = 'ACCEPTED';
    const orderId = uid('ord');
    const now = new Date().toISOString();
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
          price_version: 'accepted-quote-v1',
          stale_price_detected: false,
          warnings: [],
        },
      ],
      one_time_total_minor: quote.offered_amount_minor,
      recurring_monthly_total_minor: 0,
      total_payable_minor: quote.offered_amount_minor,
      verified_paid_minor: 0,
      balance_due_minor: quote.offered_amount_minor,
      policy_version: this.contentSettings.universal_policy_version,
      policy_accepted_at_utc: now,
      brief_summary: quote.brief_notes,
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
          reason: `Created from accepted quote ${quote.quote_code}.`,
          created_at_utc: now,
        },
      ],
      deliveries: [],
    };
    this.orders.unshift(order);
    return ok(deepClone(order));
  }

  async createOrder(input: CreateOrderInput): Promise<ResultEnvelope<OrderRecord>> {
    if (!this.checkOnline()) {
      return err('OFFLINE', 'Checkout disabled while offline.', 'অফলাইন অবস্থায় চেকআউট বন্ধ রয়েছে।');
    }
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required before checkout.', 'চেকআউটের আগে লগইন করুন।');
    if (!input.policy_accepted) {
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
      policy_version: input.policy_version,
      policy_accepted_at_utc: now,
      brief_summary: input.brief_summary.trim() || 'Standard scoped brief',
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
    this.orders.unshift(order);

    // If order includes a recurring plan fixture, create a PENDING subscription (never active until verified payment + manual activation!)
    const recurringLine = calc.lines.find((l) => l.is_recurring);
    if (recurringLine) {
      this.subscriptions.unshift({
        id: uid('sub'),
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
        is_demo: true,
      });
    }

    return ok(deepClone(order));
  }

  async uploadPaymentProof(orderId: string, file: File): Promise<ResultEnvelope<{ object_key: string; file_name: string }>> {
    if (!this.checkOnline()) return err('OFFLINE', 'Upload disabled offline.');
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.');
    const check = validatePrivateUploadFile(file, 'PROOF');
    if (check.ok === false) return err('VALIDATION', check.error, check.errorBn);
    return ok({
      object_key: `demo/${user.user_id}/orders/${orderId}/proofs/${check.safeFileName}`,
      file_name: check.safeFileName,
    });
  }

  async submitPayment(input: SubmitPaymentInput): Promise<ResultEnvelope<PaymentSubmissionRecord>> {
    if (!this.checkOnline()) {
      return err('OFFLINE', 'Payment submission disabled while offline.', 'অফলাইন অবস্থায় পেমেন্ট জমা দেওয়া যাবে না।');
    }
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');

    const order = this.orders.find((o) => o.id === input.order_id);
    if (!order) return err('NOT_FOUND', 'Order not found.', 'অর্ডার পাওয়া যায়নি।');
    if (order.owner_id !== user.user_id) return err('FORBIDDEN', 'Access denied.', 'অনুমতি নেই।');
    if (order.state !== 'AWAITING_PAYMENT' && order.state !== 'PAYMENT_REVIEW') {
      return err('INVALID_TRANSITION', `Order state ${order.state} cannot accept payment submissions.`, 'এই অবস্থায় পেমেন্ট জমা দেওয়া যাবে না।');
    }

    const existingIdem = this.payments.find((p) => p.idempotency_key === input.idempotency_key);
    if (existingIdem) return ok(deepClone(existingIdem));

    const method = this.paymentMethods.find((m) => m.id === input.method_id && m.enabled);
    if (!method) return err('VALIDATION', 'Selected payment method is not enabled.', 'নির্বাচিত পেমেন্ট মাধ্যম সক্রিয় নয়।');

    const normalizedRef = normalizePaymentReference(input.reference_raw);
    if (normalizedRef.length < 4) {
      return err('VALIDATION', 'Enter a valid transaction reference (min 4 alphanumeric characters).', 'সঠিক ট্রানজেকশন রেফারেন্স দিন (কমপক্ষে ৪ অক্ষর)।');
    }
    if (!Number.isFinite(input.submitted_amount_minor) || !Number.isInteger(input.submitted_amount_minor) || input.submitted_amount_minor <= 0) {
      return err('VALIDATION', 'Submitted amount must be a positive integer in minor units.', 'জমাকৃত টাকার পরিমাণ শূন্যের বেশি হতে হবে।');
    }

    const alreadyVerifiedRef = this.payments.find(
      (p) => p.method_id === input.method_id && p.reference_normalized === normalizedRef && p.status === 'VERIFIED',
    );
    if (alreadyVerifiedRef) {
      return err('DUPLICATE_REFERENCE', `Reference ${normalizedRef} was already verified on another submission.`, `রেফারেন্স ${normalizedRef} ইতিপূর্বে যাচাইকৃত।`);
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

  async listSubscriptions(): Promise<ResultEnvelope<SubscriptionRecord[]>> {
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');
    return ok(deepClone(this.subscriptions.filter((s) => s.owner_id === user.user_id)));
  }

  async requestSubscriptionRenewal(subscriptionId: string): Promise<ResultEnvelope<SubscriptionRecord>> {
    const user = this.requireAuth();
    if (!user) return err('UNAUTHENTICATED', 'Sign in required.', 'লগইন প্রয়োজন।');
    const sub = this.subscriptions.find((s) => s.id === subscriptionId);
    if (!sub) return err('NOT_FOUND', 'Subscription not found.', 'সাবস্ক্রিপশন পাওয়া যায়নি।');
    if (sub.owner_id !== user.user_id) return err('FORBIDDEN', 'Access denied.', 'অনুমতি নেই।');
    if (sub.status === 'CANCELLED') {
      return err('INVALID_TRANSITION', 'Cancelled subscription cannot be renewed.', 'বাতিলকৃত সাবস্ক্রিপশন নবায়ন করা যাবে না।');
    }
    sub.renewal_requested = true;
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
    return ok(deepClone(this.contentSettings));
  }

  // --- FOUNDER ADMIN ---
  async adminListQueues(): Promise<ResultEnvelope<AdminQueuesDTO>> {
    const admin = this.requireFounder();
    if (!admin) return err('FORBIDDEN', 'Founder admin privileges required.', 'শুধুমাত্র ফাউন্ডার অ্যাডমিনের অনুমতি রয়েছে।');

    const verifiedRevenueMinor = this.receipts.reduce((sum, r) => sum + r.verified_amount_minor, 0);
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
      metrics: {
        verified_revenue_minor: verifiedRevenueMinor,
        pending_review_minor: pendingReviewMinor,
        unpaid_balance_minor: unpaidBalanceMinor,
        total_orders: this.orders.length,
        active_subscriptions: activeSubscriptions,
      },
    });
  }

  async adminApprovePayment(paymentId: string, verifiedAmountMinor: number, ledgerNote: string) {
    const admin = this.requireFounder();
    if (!admin) {
      return err<{ payment: PaymentSubmissionRecord; receipt: ReceiptRecord; order: OrderRecord }>(
        'FORBIDDEN',
        'Founder admin privileges required.',
        'অ্যাডমিন অনুমতি প্রয়োজন।',
      );
    }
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
    const alreadyVerifiedElsewhere = this.payments.find(
      (p) =>
        p.id !== payment.id &&
        p.method_id === payment.method_id &&
        p.reference_normalized === payment.reference_normalized &&
        p.status === 'VERIFIED',
    );
    if (alreadyVerifiedElsewhere) {
      return err<{ payment: PaymentSubmissionRecord; receipt: ReceiptRecord; order: OrderRecord }>(
        'DUPLICATE_REFERENCE',
        `Reference ${payment.reference_normalized} was already verified on payment ${alreadyVerifiedElsewhere.id}.`,
        'এই রেফারেন্সটি ইতিমধ্যেই অন্য পেমেন্টে যাচাইকৃত হয়েছে।',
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

    const existingReceipt = this.receipts.find((r) => r.payment_id === payment.id);
    if (existingReceipt) {
      return err<{ payment: PaymentSubmissionRecord; receipt: ReceiptRecord; order: OrderRecord }>(
        'CONFLICT',
        'Receipt already exists for this payment.',
        'এই পেমেন্টের জন্য রসিদ ইতিমধ্যেই তৈরি হয়েছে।',
      );
    }

    const now = new Date().toISOString();
    payment.status = 'VERIFIED';
    payment.verified_amount_minor = verifiedAmountMinor;
    payment.reviewed_at_utc = now;
    payment.review_actor_id = admin.user_id;
    payment.review_note = ledgerNote.trim();

    order.verified_paid_minor += verifiedAmountMinor;
    order.balance_due_minor = Math.max(0, order.total_payable_minor - order.verified_paid_minor);
    order.updated_at_utc = now;

    const prevState = order.state;
    if (order.balance_due_minor === 0 && (order.state === 'PAYMENT_REVIEW' || order.state === 'AWAITING_PAYMENT')) {
      order.state = 'CONFIRMED';
    } else if (order.balance_due_minor > 0 && order.state === 'PAYMENT_REVIEW') {
      // Partial payment verified; balance remains due
      order.state = 'AWAITING_PAYMENT';
    }

    const overpaymentMinor = Math.max(0, order.verified_paid_minor - order.total_payable_minor);
    const evtId = uid('evt');
    order.events.push({
      id: evtId,
      order_id: order.id,
      from_state: prevState,
      to_state: order.state,
      actor_role: 'FOUNDER_ADMIN',
      reason: `Verified ${payment.reference_normalized} (${verifiedAmountMinor} poisha). ${
        overpaymentMinor > 0
          ? `Overpayment of ${overpaymentMinor} poisha recorded pending founder refund/credit resolution.`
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

    return ok({
      payment: deepClone(payment),
      receipt: deepClone(receipt),
      order: deepClone(order),
    });
  }

  async adminRejectPayment(paymentId: string, reason: string) {
    const admin = this.requireFounder();
    if (!admin) {
      return err<{ payment: PaymentSubmissionRecord; order: OrderRecord }>('FORBIDDEN', 'Founder admin required.', 'অনুমতি নেই।');
    }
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

    return ok({
      payment: deepClone(payment),
      order: deepClone(order),
    });
  }

  async adminRefundPayment(paymentId: string, refundAmountMinor: number, reason: string) {
    const admin = this.requireFounder();
    if (!admin) return err<{ payment: PaymentSubmissionRecord; order: OrderRecord }>('FORBIDDEN', 'Founder admin required.');
    const payment = this.payments.find((p) => p.id === paymentId);
    if (!payment) return err<{ payment: PaymentSubmissionRecord; order: OrderRecord }>('NOT_FOUND', 'Payment not found.');
    if (!canTransitionPayment(payment.status, 'REFUNDED')) {
      return err<{ payment: PaymentSubmissionRecord; order: OrderRecord }>('INVALID_TRANSITION', 'Only verified payments can be refunded.');
    }
    const maxRefundable = payment.verified_amount_minor ?? payment.submitted_amount_minor;
    if (!Number.isSafeInteger(refundAmountMinor) || refundAmountMinor <= 0 || refundAmountMinor > maxRefundable) {
      return err<{ payment: PaymentSubmissionRecord; order: OrderRecord }>('VALIDATION', 'Invalid refund amount.');
    }
    if (!reason.trim()) return err<{ payment: PaymentSubmissionRecord; order: OrderRecord }>('VALIDATION', 'Refund reason required.');

    const order = this.orders.find((o) => o.id === payment.order_id)!;
    const now = new Date().toISOString();
    payment.status = 'REFUNDED';
    payment.review_note = `${payment.review_note ?? ''} | REFUND(${refundAmountMinor}): ${reason.trim()}`.trim();

    order.verified_paid_minor = Math.max(0, order.verified_paid_minor - refundAmountMinor);
    order.balance_due_minor = Math.max(0, order.total_payable_minor - order.verified_paid_minor);
    const prevState = order.state;
    if (order.balance_due_minor > 0 && order.state === 'CONFIRMED') {
      order.state = 'AWAITING_PAYMENT';
    }
    order.updated_at_utc = now;
    const evtId = uid('evt');
    order.events.push({
      id: evtId,
      order_id: order.id,
      from_state: prevState,
      to_state: order.state,
      actor_role: 'FOUNDER_ADMIN',
      reason: `Compensating refund entry recorded (${refundAmountMinor} poisha): ${reason.trim()}`,
      created_at_utc: now,
    });
    this.appendAudit(admin, 'PAYMENT_REFUNDED', 'PAYMENT', payment.id, `Refunded ${refundAmountMinor} minor units`);
    return ok({ payment: deepClone(payment), order: deepClone(order) });
  }

  async adminUpdateOrderState(orderId: string, nextState: OrderState, reason: string): Promise<ResultEnvelope<OrderRecord>> {
    const admin = this.requireFounder();
    if (!admin) return err('FORBIDDEN', 'Founder admin required.', 'অনুমতি নেই।');
    const order = this.orders.find((o) => o.id === orderId);
    if (!order) return err('NOT_FOUND', 'Order not found.', 'পাওয়া যায়নি।');
    if (!canTransitionOrder(order.state, nextState)) {
      return err('INVALID_TRANSITION', `Transition ${order.state} -> ${nextState} is not permitted.`, `${order.state} থেকে ${nextState} পরিবর্তন অনুমোদিত নয়।`);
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
  ): Promise<ResultEnvelope<DeliveryVersionRecord>> {
    const admin = this.requireFounder();
    if (!admin) return err('FORBIDDEN', 'Founder admin required.', 'অনুমতি নেই।');
    const order = this.orders.find((o) => o.id === orderId);
    if (!order) return err('NOT_FOUND', 'Order not found.', 'পাওয়া যায়নি।');
    if (order.state !== 'IN_PROGRESS' && order.state !== 'CLIENT_REVIEW' && order.state !== 'REVISION_REQUESTED') {
      return err('INVALID_TRANSITION', 'Order must be IN_PROGRESS or REVISION_REQUESTED to publish delivery.', 'ডেলিভারি প্রকাশের জন্য অর্ডার চলমান অবস্থায় থাকতে হবে।');
    }

    let safeName = fileNameFallback.trim() || 'demo-deliverable-package.zip';
    let sizeLabel = '1.8 MB (Sample)';
    if (file) {
      const check = validatePrivateUploadFile(file, 'DELIVERY');
      if (check.ok === false) return err('VALIDATION', check.error, check.errorBn);
      safeName = check.safeFileName;
      sizeLabel = `${Math.max(1, Math.round(file.size / 1024))} KB`;
    }

    const now = new Date().toISOString();
    const delivery: DeliveryVersionRecord = {
      id: uid('del'),
      order_id: order.id,
      version_label: versionLabel.trim() || `v${order.deliveries.length + 1}.0-demo`,
      file_name: safeName,
      file_size_label: sizeLabel,
      file_size_bytes: file?.size,
      storage_object_key: `demo/deliveries/${order.id}/${safeName}`,
      notes: notes.trim() || 'Published for client review.',
      published: true,
      published_at_utc: now,
      customer_status: 'PENDING_REVIEW',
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
    return ok(deepClone(delivery));
  }

  async adminActivatePlan(subscriptionId: string): Promise<ResultEnvelope<SubscriptionRecord>> {
    const admin = this.requireFounder();
    if (!admin) return err('FORBIDDEN', 'Founder admin required.', 'অনুমতি নেই।');
    const sub = this.subscriptions.find((s) => s.id === subscriptionId);
    if (!sub) return err('NOT_FOUND', 'Subscription not found.', 'পাওয়া যায়নি।');

    if (sub.linked_order_id) {
      const linkedOrder = this.orders.find((o) => o.id === sub.linked_order_id);
      if (linkedOrder && linkedOrder.verified_paid_minor <= 0) {
        return err('CONFLICT', 'Cannot activate subscription before verified payment.', 'যাচাইকৃত পেমেন্ট ছাড়া সাবস্ক্রিপশন সক্রিয় করা যাবে না।');
      }
    }

    if (sub.status === 'ACTIVE' && !sub.renewal_requested) {
      return err('CONFLICT', 'Subscription is already active and no renewal was requested.', 'সাবস্ক্রিপশন ইতিমধ্যেই সক্রিয় রয়েছে।');
    }
    if (!canTransitionSubscription(sub.status, 'ACTIVE')) {
      return err('INVALID_TRANSITION', `Cannot activate from ${sub.status}.`, 'এই অবস্থা থেকে সক্রিয় করা যাবে না।');
    }

    const start = sub.period_end_utc && sub.status === 'ACTIVE' ? new Date(sub.period_end_utc) : new Date();
    const end = new Date(start.getTime() + 30 * 86400 * 1000);
    sub.status = 'ACTIVE';
    sub.period_start_utc = sub.period_start_utc ?? start.toISOString();
    sub.period_end_utc = end.toISOString();
    sub.renewal_requested = false;

    const evtId = uid('evt');
    this.pushNotification(
      sub.owner_id,
      evtId,
      'SUBSCRIPTION',
      `Subscription ${sub.plan_name_en} activated`,
      `সাবস্ক্রিপশন ${sub.plan_name_bn} সক্রিয় হয়েছে`,
      `Active through ${end.toISOString().slice(0, 10)}.`,
      `মেয়াদ ${end.toISOString().slice(0, 10)} পর্যন্ত সক্রিয়।`,
      '/app/subscriptions',
    );
    this.appendAudit(admin, 'SUBSCRIPTION_ACTIVATED', 'SUBSCRIPTION', sub.id, `Activated/renewed ${sub.plan_id}`);
    return ok(deepClone(sub));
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
    for (const list of collections) {
      const target = list.find((r) => r.id === input.rate_id);
      if (target) {
        if (input.price_minor !== null && (!Number.isSafeInteger(input.price_minor) || input.price_minor < 0)) {
          return err('VALIDATION', 'Price must be null or a non-negative safe integer.');
        }
        target.price_minor = input.price_minor;
        target.active = input.active;
        target.source_release_status = input.source_release_status;
        if (input.scope_en !== undefined) target.scope_en = input.scope_en;
        if (input.scope_bn !== undefined) target.scope_bn = input.scope_bn;
        if (input.draftBn !== undefined) target.draftBn = input.draftBn;
        target.price_version = `v-${Date.now().toString(36)}`;
        this.appendAudit(admin, 'RATE_UPDATED', 'RATE', target.id, `active=${target.active}, status=${target.source_release_status}, price_minor=${target.price_minor}`);
        return ok(deepClone(target));
      }
    }
    return err('NOT_FOUND', `Rate ${input.rate_id} not found.`);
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

  async adminSaveContent(settings: ContentSettingsRecord): Promise<ResultEnvelope<ContentSettingsRecord>> {
    const admin = this.requireFounder();
    if (!admin) return err('FORBIDDEN', 'Founder admin required.', 'অনুমতি নেই।');
    this.contentSettings = deepClone(settings);
    this.appendAudit(admin, 'CONTENT_UPDATED', 'CONTENT', 'global', 'Updated homepage content settings.');
    return ok(deepClone(this.contentSettings));
  }

  async adminTogglePaymentMethod(methodId: PaymentMethodConfig['id'], enabled: boolean): Promise<ResultEnvelope<PaymentMethodConfig[]>> {
    const admin = this.requireFounder();
    if (!admin) return err('FORBIDDEN', 'Founder admin required.', 'অনুমতি নেই।');
    const method = this.paymentMethods.find((m) => m.id === methodId);
    if (!method) return err('NOT_FOUND', 'Payment method not found.', 'পাওয়া যায়নি।');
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
    quote.offered_amount_minor = amountMinor;
    quote.offer_notes = offerNotes.trim();
    quote.expires_at_utc = new Date(Date.now() + Math.max(1, expiryDays) * 86400 * 1000).toISOString();
    this.appendAudit(admin, 'QUOTE_OFFERED', 'QUOTE', quote.id, `Offered ${amountMinor} minor units`);
    return ok(deepClone(quote));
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
      key === 'adminListQueues';
    return async (...args: unknown[]) => {
      const res = await value.apply(target, args);
      if (!isReadOnly) {
        target.persistToStorage();
      }
      return res;
    };
  },
});
