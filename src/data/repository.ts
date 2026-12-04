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
  SolutionDTO,
  StructuredCommercialContext,
  SubmitEngagementRequirementInput,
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
  idempotency_key?: string;
  commercial_context?: StructuredCommercialContext;
}

export interface SubmitPaymentInput {
  order_id: string;
  method_id: PaymentMethodId;
  reference_raw: string;
  submitted_amount_minor: number;
  proof_file_name?: string;
  proof_object_key?: string;
  idempotency_key: string;
}

export interface AdminQueuesDTO {
  orders: OrderRecord[];
  payments: PaymentSubmissionRecord[];
  receipts: ReceiptRecord[];
  quotes: QuoteRecord[];
  subscriptions: SubscriptionRecord[];
  support_threads: SupportThreadRecord[];
  customers: Array<{
    user_id: string;
    business_name: string;
    orders_count: number;
    verified_paid_minor: number;
  }>;
  audit_events: AuditEventRecord[];
  metrics: {
    verified_revenue_minor: number;
    refunded_total_minor: number;
    net_verified_revenue_minor: number;
    pending_review_minor: number;
    unpaid_balance_minor: number;
    total_orders: number;
    active_subscriptions: number;
  };
}

export interface IRepository {
  readonly mode: 'DEMO_MOCK' | 'PRODUCTION_REAL';

  // Catalog & Approved Pricing
  listCatalog(): Promise<ResultEnvelope<CatalogSummary>>;
  getApprovedRates(): Promise<ResultEnvelope<{ rates: RateOptionDTO[]; addons: AddonDTO[]; plans: ManagedPlanDTO[] }>>;
  /** @deprecated Demo harness only — returns NOT_CONFIGURED in production mode */
  listDemoRates(): Promise<ResultEnvelope<{ rates: RateOptionDTO[]; addons: AddonDTO[]; plans: ManagedPlanDTO[] }>>;
  getServiceBySlug(
    slug: string,
  ): Promise<ResultEnvelope<{ service: ServiceFamilyDTO; rates: RateOptionDTO[]; compatibleAddons: AddonDTO[] }>>;
  searchCatalog(query: string, departmentId?: string): Promise<ResultEnvelope<SearchResultsDTO>>;

  // Session & Auth
  getAuthCapabilities(): AuthCapabilities;
  getSession(): Promise<ResultEnvelope<UserSession | null>>;
  signIn(email: string, password: string): Promise<ResultEnvelope<UserSession>>;
  register(
    email: string,
    password: string,
    displayName: string,
    redirectTo?: string,
  ): Promise<ResultEnvelope<{ session: UserSession | null; emailConfirmationRequired: boolean }>>;
  requestPasswordReset(email: string): Promise<ResultEnvelope<{ sent: boolean }>>;
  updatePassword(newPassword: string): Promise<ResultEnvelope<null>>;
  exchangeAuthCallback(url: string): Promise<ResultEnvelope<UserSession | null>>;
  /** @deprecated Demo harness only — fails closed in production mode */
  demoSignIn(accountType: 'CUSTOMER' | 'CUSTOMER_SECOND' | 'FOUNDER_ADMIN'): Promise<ResultEnvelope<UserSession>>;
  signOut(): Promise<ResultEnvelope<null>>;

  // Business Workspace & Private Uploads
  getBusinessProfile(): Promise<ResultEnvelope<BusinessProfileRecord>>;
  updateBusinessProfile(
    patch: Partial<Omit<BusinessProfileRecord, 'id' | 'owner_id' | 'updated_at_utc'>>,
  ): Promise<ResultEnvelope<BusinessProfileRecord>>;
  listProducts(): Promise<ResultEnvelope<BusinessProductRecord[]>>;
  saveProduct(product: Omit<BusinessProductRecord, 'owner_id' | 'is_synthetic'>): Promise<ResultEnvelope<BusinessProductRecord>>;
  deleteProduct(productId: string): Promise<ResultEnvelope<null>>;
  listAssets(): Promise<ResultEnvelope<BusinessAssetRecord[]>>;
  uploadBusinessAsset(file: File, category: BusinessAssetRecord['category']): Promise<ResultEnvelope<BusinessAssetRecord>>;
  /** @deprecated Demo metadata helper — use uploadBusinessAsset in real mode */
  saveAssetMetadata(
    asset: Omit<BusinessAssetRecord, 'id' | 'owner_id' | 'uploaded_at_utc'>,
  ): Promise<ResultEnvelope<BusinessAssetRecord>>;

  // Commerce & Manual Payments
  calculatePreview(items: CartItemInput[]): Promise<ResultEnvelope<CartCalculationResult>>;
  listPaymentMethods(): Promise<ResultEnvelope<PaymentMethodConfig[]>>;
  getOrderPaymentInstructions(orderId: string): Promise<ResultEnvelope<OrderPaymentInstructionDTO[]>>;
  requestQuote(
    items: CartItemInput[],
    briefNotes: string,
    commercialContext?: StructuredCommercialContext,
  ): Promise<ResultEnvelope<QuoteRecord>>;
  listQuotes(): Promise<ResultEnvelope<QuoteRecord[]>>;
  acceptQuote(quoteId: string, input: AcceptQuoteInput): Promise<ResultEnvelope<OrderRecord>>;
  createOrder(input: CreateOrderInput): Promise<ResultEnvelope<OrderRecord>>;
  uploadPaymentProof(orderId: string, file: File): Promise<ResultEnvelope<{ object_key: string; file_name: string }>>;
  submitPayment(input: SubmitPaymentInput): Promise<ResultEnvelope<PaymentSubmissionRecord>>;
  listOrders(): Promise<ResultEnvelope<OrderRecord[]>>;
  getOrder(
    orderId: string,
  ): Promise<ResultEnvelope<{ order: OrderRecord; payments: PaymentSubmissionRecord[]; receipts: ReceiptRecord[] }>>;
  submitEngagementRequirement(input: SubmitEngagementRequirementInput): Promise<ResultEnvelope<EngagementRequirementRecord>>;

  // Fulfillment, Subscriptions, Billing, Support, Notifications
  submitDeliveryFeedback(
    orderId: string,
    deliveryId: string,
    decision: 'APPROVED' | 'REVISION_REQUESTED',
    feedback: string,
  ): Promise<ResultEnvelope<OrderRecord>>;
  requestDownloadUrl(
    orderId: string,
    deliveryId: string,
  ): Promise<ResultEnvelope<{ url: string; fileName: string; isSampleOnly: boolean }>>;
  requestPaymentProofUrl(
    paymentId: string,
  ): Promise<ResultEnvelope<{ url: string; fileName: string; isSampleOnly: boolean }>>;
  listSubscriptions(): Promise<ResultEnvelope<SubscriptionRecord[]>>;
  requestSubscriptionRenewal(
    subscriptionId: string,
    input: { policy_accepted: boolean; policy_version: string; idempotency_key?: string },
  ): Promise<ResultEnvelope<SubscriptionRecord>>;
  listNotifications(): Promise<ResultEnvelope<NotificationRecord[]>>;
  markNotificationRead(notificationId: string): Promise<ResultEnvelope<NotificationRecord>>;
  listSupportThreads(): Promise<ResultEnvelope<SupportThreadRecord[]>>;
  createSupportThread(subject: string, body: string, relatedOrderId?: string): Promise<ResultEnvelope<SupportThreadRecord>>;
  replySupportThread(threadId: string, body: string): Promise<ResultEnvelope<SupportThreadRecord>>;

  // Content & Policy
  getContentSettings(): Promise<ResultEnvelope<ContentSettingsRecord>>;

  // Founder Admin Operations (Server/AAL2 protected)
  adminListQueues(): Promise<ResultEnvelope<AdminQueuesDTO>>;
  adminApprovePayment(
    paymentId: string,
    verifiedAmountMinor: number,
    ledgerNote: string,
    idempotencyKey?: string,
  ): Promise<ResultEnvelope<{ payment: PaymentSubmissionRecord; receipt: ReceiptRecord; order: OrderRecord }>>;
  adminRejectPayment(
    paymentId: string,
    reason: string,
    idempotencyKey?: string,
  ): Promise<ResultEnvelope<{ payment: PaymentSubmissionRecord; order: OrderRecord }>>;
  adminRefundPayment(
    paymentId: string,
    refundAmountMinor: number,
    reason: string,
    refundReference?: string,
    idempotencyKey?: string,
  ): Promise<ResultEnvelope<{ payment: PaymentSubmissionRecord; order: OrderRecord }>>;
  adminUpdateOrderState(orderId: string, nextState: OrderState, reason: string): Promise<ResultEnvelope<OrderRecord>>;
  adminPublishDelivery(
    orderId: string,
    versionLabel: string,
    file: File | null,
    fileNameFallback: string,
    notes: string,
    idempotencyKey?: string,
  ): Promise<ResultEnvelope<DeliveryVersionRecord>>;
  adminActivatePlan(subscriptionId: string, idempotencyKey?: string): Promise<ResultEnvelope<SubscriptionRecord>>;
  adminReconcileSubscriptionEntitlement(
    subscriptionId: string,
    action: 'APPROVE_EXCEPTION' | 'SUSPEND_ACCESS' | 'CANCEL_SUBSCRIPTION' | 'RESTORE_ACTIVE',
    reason: string,
  ): Promise<ResultEnvelope<SubscriptionRecord>>;
  adminListRateDrafts(): Promise<ResultEnvelope<RateOptionDTO[]>>;
  adminUpdateRateDraft(input: AdminRateDraftInput): Promise<ResultEnvelope<RateOptionDTO>>;
  /** @deprecated Compatibility alias — use adminListRateDrafts() */
  adminListCatalogDrafts(): Promise<ResultEnvelope<RateOptionDTO[]>>;
  adminUpdateServiceDraft(input: AdminServiceDraftInput): Promise<ResultEnvelope<ServiceFamilyDTO>>;
  adminGetContentSettings(): Promise<ResultEnvelope<ContentSettingsRecord>>;
  adminSaveContent(settings: ContentSettingsRecord): Promise<ResultEnvelope<ContentSettingsRecord>>;
  adminListPaymentMethodConfigs(): Promise<ResultEnvelope<PaymentMethodAdminConfig[]>>;
  adminUploadPaymentQr(
    methodId: PaymentMethodConfig['id'],
    file: File,
  ): Promise<ResultEnvelope<{ object_key: string; file_name: string }>>;
  adminConfigurePaymentMethod(input: ConfigurePaymentMethodInput): Promise<ResultEnvelope<PaymentMethodAdminConfig>>;
  /** @deprecated Compatibility alias — use adminUploadPaymentQr() */
  adminUploadPaymentReceiverQr(methodId: PaymentMethodConfig['id'], file: File): Promise<ResultEnvelope<{ object_key: string }>>;
  adminTogglePaymentMethod(methodId: PaymentMethodConfig['id'], enabled: boolean): Promise<ResultEnvelope<PaymentMethodConfig[]>>;
  adminReplySupportThread(threadId: string, body: string): Promise<ResultEnvelope<SupportThreadRecord>>;
  adminOfferQuote(
    quoteId: string,
    amountMinor: number,
    offerNotes: string,
    expiryDays?: number,
  ): Promise<ResultEnvelope<QuoteRecord>>;
  adminReviewEngagementRequirement(
    input: ReviewEngagementRequirementInput,
  ): Promise<ResultEnvelope<EngagementRequirementRecord>>;

  /** @deprecated Demo wrapper — calls adminApprovePayment in mock mode */
  adminApproveDemoPayment(
    paymentId: string,
    note: string,
  ): Promise<ResultEnvelope<{ payment: PaymentSubmissionRecord; receipt: ReceiptRecord; order: OrderRecord }>>;
  /** @deprecated Demo wrapper — calls adminRejectPayment in mock mode */
  adminRejectDemoPayment(
    paymentId: string,
    reason: string,
  ): Promise<ResultEnvelope<{ payment: PaymentSubmissionRecord; order: OrderRecord }>>;
  /** @deprecated Demo wrapper — calls adminPublishDelivery in mock mode */
  adminPublishDemoDelivery(
    orderId: string,
    versionLabel: string,
    fileName: string,
    notes: string,
  ): Promise<ResultEnvelope<DeliveryVersionRecord>>;
  /** @deprecated Demo wrapper — calls adminActivatePlan in mock mode */
  adminActivateDemoPlan(subscriptionId: string): Promise<ResultEnvelope<SubscriptionRecord>>;
}
