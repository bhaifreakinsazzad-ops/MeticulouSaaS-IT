import type {
  AddonDTO,
  AuditEventRecord,
  BusinessAssetRecord,
  BusinessProductRecord,
  BusinessProfileRecord,
  CartCalculationResult,
  CartItemInput,
  CatalogSummary,
  ContentSettingsRecord,
  DeliveryVersionRecord,
  ManagedPlanDTO,
  NotificationRecord,
  OrderRecord,
  OrderState,
  PaymentMethodConfig,
  PaymentMethodId,
  PaymentSubmissionRecord,
  QuoteRecord,
  RateOptionDTO,
  ReceiptRecord,
  ResultEnvelope,
  ServiceFamilyDTO,
  SolutionDTO,
  SubscriptionRecord,
  SupportThreadRecord,
  UserSession,
} from '../domain/types';

export interface SearchResultsDTO {
  services: ServiceFamilyDTO[];
  core_rates: RateOptionDTO[];
  addons: AddonDTO[];
  solutions: SolutionDTO[];
  plans: ManagedPlanDTO[];
}

export interface CreateOrderInput {
  items: CartItemInput[];
  brief_summary: string;
  policy_accepted: boolean;
  policy_version: string;
}

export interface SubmitPaymentInput {
  order_id: string;
  method_id: PaymentMethodId;
  reference_raw: string;
  submitted_amount_minor: number;
  proof_file_name?: string;
  idempotency_key: string;
}

export interface AdminQueuesDTO {
  orders: OrderRecord[];
  payments: PaymentSubmissionRecord[];
  receipts: ReceiptRecord[];
  quotes: QuoteRecord[];
  subscriptions: SubscriptionRecord[];
  customers: Array<{
    user_id: string;
    business_name: string;
    orders_count: number;
    verified_paid_minor: number;
  }>;
  audit_events: AuditEventRecord[];
  metrics: {
    verified_revenue_minor: number;
    pending_review_minor: number;
    unpaid_balance_minor: number;
    total_orders: number;
    active_subscriptions: number;
  };
}

export interface IRepository {
  readonly mode: 'DEMO_MOCK' | 'PRODUCTION_REAL';

  // Catalog
  listCatalog(): Promise<ResultEnvelope<CatalogSummary>>;
  listDemoRates(): Promise<ResultEnvelope<{ rates: RateOptionDTO[]; addons: AddonDTO[]; plans: ManagedPlanDTO[] }>>;
  getServiceBySlug(slug: string): Promise<ResultEnvelope<{ service: ServiceFamilyDTO; rates: RateOptionDTO[]; compatibleAddons: AddonDTO[] }>>;
  searchCatalog(query: string, departmentId?: string): Promise<ResultEnvelope<SearchResultsDTO>>;

  // Session & Auth
  getSession(): Promise<ResultEnvelope<UserSession | null>>;
  demoSignIn(accountType: 'CUSTOMER' | 'CUSTOMER_SECOND' | 'FOUNDER_ADMIN'): Promise<ResultEnvelope<UserSession>>;
  signOut(): Promise<ResultEnvelope<null>>;

  // Business Workspace
  getBusinessProfile(): Promise<ResultEnvelope<BusinessProfileRecord>>;
  updateBusinessProfile(patch: Partial<Omit<BusinessProfileRecord, 'id' | 'owner_id' | 'updated_at_utc'>>): Promise<ResultEnvelope<BusinessProfileRecord>>;
  listProducts(): Promise<ResultEnvelope<BusinessProductRecord[]>>;
  saveProduct(product: Omit<BusinessProductRecord, 'owner_id' | 'is_synthetic'>): Promise<ResultEnvelope<BusinessProductRecord>>;
  deleteProduct(productId: string): Promise<ResultEnvelope<null>>;
  listAssets(): Promise<ResultEnvelope<BusinessAssetRecord[]>>;
  saveAssetMetadata(asset: Omit<BusinessAssetRecord, 'id' | 'owner_id' | 'uploaded_at_utc'>): Promise<ResultEnvelope<BusinessAssetRecord>>;

  // Commerce
  calculatePreview(items: CartItemInput[]): Promise<ResultEnvelope<CartCalculationResult>>;
  listPaymentMethods(): Promise<ResultEnvelope<PaymentMethodConfig[]>>;
  requestQuote(items: CartItemInput[], briefNotes: string): Promise<ResultEnvelope<QuoteRecord>>;
  listQuotes(): Promise<ResultEnvelope<QuoteRecord[]>>;
  acceptQuote(quoteId: string): Promise<ResultEnvelope<OrderRecord>>;
  createOrder(input: CreateOrderInput): Promise<ResultEnvelope<OrderRecord>>;
  submitPayment(input: SubmitPaymentInput): Promise<ResultEnvelope<PaymentSubmissionRecord>>;
  listOrders(): Promise<ResultEnvelope<OrderRecord[]>>;
  getOrder(orderId: string): Promise<ResultEnvelope<{ order: OrderRecord; payments: PaymentSubmissionRecord[]; receipts: ReceiptRecord[] }>>;

  // Fulfillment, Subscriptions, Billing, Support, Notifications
  submitDeliveryFeedback(orderId: string, deliveryId: string, decision: 'APPROVED' | 'REVISION_REQUESTED', feedback: string): Promise<ResultEnvelope<OrderRecord>>;
  requestDownloadUrl(orderId: string, deliveryId: string): Promise<ResultEnvelope<{ url: string; fileName: string; isSampleOnly: boolean }>>;
  listSubscriptions(): Promise<ResultEnvelope<SubscriptionRecord[]>>;
  requestSubscriptionRenewal(subscriptionId: string): Promise<ResultEnvelope<SubscriptionRecord>>;
  listNotifications(): Promise<ResultEnvelope<NotificationRecord[]>>;
  markNotificationRead(notificationId: string): Promise<ResultEnvelope<NotificationRecord>>;
  listSupportThreads(): Promise<ResultEnvelope<SupportThreadRecord[]>>;
  createSupportThread(subject: string, body: string, relatedOrderId?: string): Promise<ResultEnvelope<SupportThreadRecord>>;
  replySupportThread(threadId: string, body: string): Promise<ResultEnvelope<SupportThreadRecord>>;

  // Content
  getContentSettings(): Promise<ResultEnvelope<ContentSettingsRecord>>;

  // Founder Admin
  adminListQueues(): Promise<ResultEnvelope<AdminQueuesDTO>>;
  adminApproveDemoPayment(paymentId: string, note: string): Promise<ResultEnvelope<{ payment: PaymentSubmissionRecord; receipt: ReceiptRecord; order: OrderRecord }>>;
  adminRejectDemoPayment(paymentId: string, reason: string): Promise<ResultEnvelope<{ payment: PaymentSubmissionRecord; order: OrderRecord }>>;
  adminUpdateOrderState(orderId: string, nextState: OrderState, reason: string): Promise<ResultEnvelope<OrderRecord>>;
  adminPublishDemoDelivery(orderId: string, versionLabel: string, fileName: string, notes: string): Promise<ResultEnvelope<DeliveryVersionRecord>>;
  adminActivateDemoPlan(subscriptionId: string): Promise<ResultEnvelope<SubscriptionRecord>>;
  adminSaveContent(settings: ContentSettingsRecord): Promise<ResultEnvelope<ContentSettingsRecord>>;
  adminTogglePaymentMethod(methodId: PaymentMethodConfig['id'], enabled: boolean): Promise<ResultEnvelope<PaymentMethodConfig[]>>;
  adminReplySupportThread(threadId: string, body: string): Promise<ResultEnvelope<SupportThreadRecord>>;
  adminOfferQuote(quoteId: string, amountMinor: number, offerNotes: string): Promise<ResultEnvelope<QuoteRecord>>;
}
