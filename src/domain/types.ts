export type Locale = 'bn' | 'en';
export type ThemeMode = 'dark' | 'light';

export type ErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION'
  | 'RATE_NOT_APPROVED'
  | 'PRICE_CHANGED'
  | 'INCOMPATIBLE_ADDON'
  | 'DUPLICATE_REFERENCE'
  | 'INVALID_TRANSITION'
  | 'OFFLINE'
  | 'NOT_CONFIGURED'
  | 'CONFLICT';

export interface ApiError {
  code: ErrorCode;
  message: string;
  messageBn?: string;
  details?: Record<string, unknown>;
}

export interface ResultEnvelope<T> {
  data: T | null;
  error: ApiError | null;
  request_id: string;
}

export type ReleaseStatus = 'PRE_RELEASE' | 'PILOT_GATE' | 'APPROVED' | 'DEMO_SYNTHETIC' | 'DEMO_APPROVED_FIXTURE';
export type PublicationState = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type PricingMode = 'fixed' | 'unit' | 'hourly' | 'from' | 'quote' | 'linked' | 'pass_through';

export interface DepartmentDTO {
  id: string;
  sequence: number;
  name_en: string;
  name_bn: string;
  description_en: string;
  description_bn: string;
  draftBn: boolean;
  service_ids: string[];
}

export interface ServiceFamilyDTO {
  id: string;
  department_id: string;
  name_en: string;
  name_bn: string;
  summary_en: string;
  summary_bn: string;
  draftBn: boolean;
  availability: 'UNAPPROVED' | 'PILOT_GATE' | 'ACTIVE';
  publication: PublicationState;
  slug: string;
}

export interface RateOptionDTO {
  id: string;
  parent_id: string;
  name_en: string;
  name_bn: string;
  mode: PricingMode;
  unit: string;
  unit_bn: string;
  quote_basis_qty: number;
  scope_en: string;
  scope_bn: string;
  draftBn: boolean;
  source_release_status: ReleaseStatus;
  active: boolean;
  price_minor: number | null;
  currency: 'BDT';
  price_version: string;
  is_recurring?: boolean;
  billing_period?: 'month' | 'one_time';
  included_qty?: number;
  is_demo_synthetic?: boolean;
  alias_of?: string;
}

export interface AddonDTO extends RateOptionDTO {
  compatible_parent_ids: string[];
}

export interface SolutionDTO extends RateOptionDTO {
  source_component_expression: string;
  component_rate_ids: string[];
  scope_keys: string[];
}

export interface ManagedPlanDTO extends RateOptionDTO {
  allowance_summary_en: string;
  allowance_summary_bn: string;
}

export interface CatalogSummary {
  departments: DepartmentDTO[];
  services: ServiceFamilyDTO[];
  core_rate_options: RateOptionDTO[];
  addons: AddonDTO[];
  solutions: SolutionDTO[];
  managed_plan_tiers: ManagedPlanDTO[];
  plan_family_ids: string[];
  counts: {
    departments: number;
    services: number;
    core_rate_options: number;
    addons: number;
    solutions: number;
    managed_plan_tiers: number;
    managed_plan_families: number;
    unique_rates: number;
  };
}

export interface CartAddonSelection {
  addon_id: string;
  requested_qty: number;
  snapshot_price_version?: string;
  snapshot_unit_price_minor?: number | null;
}

export interface CartItemInput {
  item_id: string;
  rate_id: string;
  parent_id: string;
  requested_qty: number;
  addons: CartAddonSelection[];
  discount_percent?: number;
  external_cost_minor?: number;
  tax_minor?: number;
  snapshot_price_version: string;
  snapshot_unit_price_minor: number | null;
  scope_key?: string;
  is_demo_rate?: boolean;
  demo_label?: string;
}

export interface PricedLineBreakdown {
  rate_id: string;
  name_en: string;
  mode: PricingMode;
  unit: string;
  requested_qty: number;
  included_qty: number;
  billable_qty: number;
  unit_price_minor: number | null;
  discount_minor: number;
  service_amount_minor: number | null;
  external_cost_minor: number;
  tax_minor: number;
  line_total_minor: number | null;
  is_recurring: boolean;
  instant_checkout_eligible: boolean;
  requires_quote: boolean;
  price_version: string;
  stale_price_detected: boolean;
  warnings: string[];
}

export interface CartCalculationResult {
  lines: PricedLineBreakdown[];
  one_time_total_minor: number;
  recurring_monthly_total_minor: number;
  external_costs_total_minor: number;
  tax_total_minor: number;
  grand_initial_payable_minor: number;
  can_instant_checkout: boolean;
  requires_quote: boolean;
  has_stale_prices: boolean;
  errors: ApiError[];
}

export type OrderState =
  | 'DRAFT'
  | 'AWAITING_PAYMENT'
  | 'PAYMENT_REVIEW'
  | 'CONFIRMED'
  | 'IN_PROGRESS'
  | 'CLIENT_REVIEW'
  | 'REVISION_REQUESTED'
  | 'COMPLETED'
  | 'CANCELLED';

export type PaymentState = 'SUBMITTED' | 'UNDER_REVIEW' | 'VERIFIED' | 'PARTIALLY_REFUNDED' | 'REJECTED' | 'REFUNDED';
export type QuoteState = 'REQUESTED' | 'OFFERED' | 'ACCEPTED' | 'EXPIRED';
export type SubscriptionState = 'PENDING' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED';

export type PaymentMethodId = 'bkash' | 'nagad' | 'upay' | 'rocket' | 'pathao_pay_qr';
export type PaymentAccountType = 'MERCHANT' | 'PERSONAL' | 'PAYMENT_GATEWAY_QR' | 'BANK';

export interface PaymentMethodConfig {
  id: PaymentMethodId;
  label_en: string;
  label_bn: string;
  enabled: boolean;
  account_hint_en: string;
  account_hint_bn: string;
  is_demo_placeholder: boolean;
}

export interface PaymentMethodAdminConfig extends PaymentMethodConfig {
  account_type: PaymentAccountType;
  destination_account?: string;
  destination_wallet_masked: string;
  destination_instructions_en: string;
  destination_instructions_bn: string;
  qr_object_key?: string | null;
  founder_terms_confirmed: boolean;
}

export interface ConfigurePaymentMethodInput {
  method_id: PaymentMethodId;
  account_type: PaymentAccountType;
  destination_account: string;
  account_hint_en: string;
  account_hint_bn: string;
  instructions_en: string;
  instructions_bn: string;
  qr_object_key?: string | null;
  founder_terms_confirmed: boolean;
  enabled: boolean;
}

export interface OrderPaymentInstructionDTO {
  id: PaymentMethodId;
  label_en: string;
  label_bn: string;
  account_type: PaymentAccountType;
  destination_account: string;
  destination_wallet_masked: string;
  instructions_en: string;
  instructions_bn: string;
  qr_object_key?: string | null;
  order_code: string;
  balance_due_minor: number;
}

export interface OrderEventRecord {
  id: string;
  order_id: string;
  from_state: OrderState | null;
  to_state: OrderState;
  actor_role: 'CUSTOMER' | 'FOUNDER_ADMIN' | 'SYSTEM';
  reason: string;
  created_at_utc: string;
}

export interface DeliveryVersionRecord {
  id: string;
  order_id: string;
  version_label: string;
  file_name: string;
  file_size_label: string;
  notes: string;
  published: boolean;
  published_at_utc: string | null;
  customer_status: 'PENDING_REVIEW' | 'APPROVED' | 'REVISION_REQUESTED';
  customer_feedback?: string;
  storage_object_key?: string;
  file_size_bytes?: number;
  checksum_sha256?: string;
  superseded?: boolean;
}

export interface PaymentSubmissionRecord {
  id: string;
  order_id: string;
  owner_id: string;
  method_id: PaymentMethodId;
  reference_raw: string;
  reference_normalized: string;
  submitted_amount_minor: number;
  expected_amount_minor: number;
  verified_amount_minor?: number | null;
  refunded_amount_minor?: number;
  proof_file_name?: string;
  proof_object_key?: string;
  status: PaymentState;
  duplicate_warning: boolean;
  amount_mismatch_warning: boolean;
  mismatch_type?: 'UNDERPAYMENT' | 'OVERPAYMENT' | 'EXACT';
  submitted_at_utc: string;
  reviewed_at_utc?: string;
  review_note?: string;
  review_actor_id?: string | null;
  idempotency_key: string;
}

export interface LedgerEntryRecord {
  id: string;
  order_id: string;
  payment_id: string;
  entry_type: 'CREDIT_VERIFIED' | 'DEBIT_REFUND';
  amount_minor: number;
  note: string;
  created_at_utc: string;
}

export interface ReceiptRecord {
  id: string;
  receipt_number: string;
  order_id: string;
  payment_id: string;
  owner_id: string;
  verified_amount_minor: number;
  currency: 'BDT';
  issued_at_utc: string;
  watermark: 'DEMO_NON_LEGAL_RECEIPT' | 'VERIFIED_PAYMENT_RECEIPT';
}

export type EngagementRequirementCategory =
  | 'PROFILE'
  | 'BRAND_LOGO'
  | 'PRODUCT_SKU'
  | 'DOMAIN_ACCESS'
  | 'COPY_DECK'
  | 'GOAL_BRIEF'
  | 'TRACKING_CONSENT'
  | 'CUSTOM';

export type EngagementRequirementStatus =
  | 'NOT_REQUIRED'
  | 'REQUIRED'
  | 'SUBMITTED'
  | 'REVIEW_PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'COMPLETED'
  | 'BLOCKED';

export interface StructuredCommercialContext {
  dept?: string;
  service_id?: string;
  rate_id?: string;
  addon_ids?: string[];
  solution_id?: string;
  plan_id?: string;
  objective?: string;
  mode?: string;
  complexity?: string;
  budget?: string;
  timeline?: string;
  scope_track?: string;
  canonical_scope_focus?: string;
  context_signature?: string;
  source_route?: string;
}

export interface EngagementRequirementRecord {
  id: string;
  owner_id: string;
  order_id?: string | null;
  quote_id?: string | null;
  requirement_key: string;
  category: EngagementRequirementCategory;
  title_en: string;
  title_bn: string;
  guidance_en: string;
  guidance_bn: string;
  required: boolean;
  status: EngagementRequirementStatus;
  linked_asset_id?: string | null;
  linked_product_ids: string[];
  submission_note: string;
  review_note: string;
  submitted_at_utc?: string | null;
  reviewed_at_utc?: string | null;
  reviewed_by?: string | null;
  created_at_utc: string;
  updated_at_utc: string;
}

export interface SubmitEngagementRequirementInput {
  requirement_id: string;
  submission_note: string;
  linked_asset_id?: string | null;
  linked_product_ids?: string[];
}

export interface ReviewEngagementRequirementInput {
  requirement_id: string;
  decision: 'APPROVED' | 'COMPLETED' | 'REJECTED' | 'BLOCKED';
  review_note?: string;
}

export interface OrderRecord {
  id: string;
  order_code: string;
  owner_id: string;
  business_name: string;
  state: OrderState;
  lines: PricedLineBreakdown[];
  one_time_total_minor: number;
  recurring_monthly_total_minor: number;
  total_payable_minor: number;
  verified_paid_minor: number;
  balance_due_minor: number;
  overpayment_minor?: number;
  refunded_total_minor?: number;
  policy_version: string;
  policy_accepted_at_utc: string;
  brief_summary: string;
  commercial_context?: StructuredCommercialContext;
  is_demo: boolean;
  created_at_utc: string;
  updated_at_utc: string;
  events: OrderEventRecord[];
  deliveries: DeliveryVersionRecord[];
  requirements?: EngagementRequirementRecord[];
  revision_allowance: number;
  revisions_used: number;
}

export interface QuoteRecord {
  id: string;
  quote_code: string;
  owner_id: string;
  business_name: string;
  state: QuoteState;
  items: CartItemInput[];
  brief_notes: string;
  commercial_context?: StructuredCommercialContext;
  offered_amount_minor: number | null;
  offer_notes?: string;
  offer_version?: number;
  policy_version?: string;
  policy_accepted_at_utc?: string;
  accepted_order_id?: string;
  expires_at_utc: string;
  created_at_utc: string;
  is_demo: boolean;
}

export interface AcceptQuoteInput {
  policy_accepted: boolean;
  policy_version: string;
  expected_offer_version?: number;
  expected_amount_minor?: number;
  idempotency_key?: string;
}

export type SubscriptionEntitlementStatus =
  | 'PENDING'
  | 'ACTIVE'
  | 'UNDERFUNDED_REVIEW'
  | 'SUSPENDED'
  | 'EXCEPTION_APPROVED'
  | 'CANCELLED';

export type SubscriptionReconcileAction =
  | 'APPROVE_EXCEPTION'
  | 'SUSPEND_ACCESS'
  | 'CANCEL_SUBSCRIPTION'
  | 'RESTORE_ACTIVE';

export interface RequestRenewalInput {
  policy_accepted: boolean;
  policy_version: string;
  idempotency_key?: string;
}

export interface SubscriptionBillingCycleRecord {
  id: string;
  subscription_id: string;
  cycle_number: number;
  cycle_type: 'INITIAL' | 'RENEWAL';
  billing_basis: 'FIXED_30_DAYS';
  amount_minor: number;
  allocated_minor?: number;
  linked_order_id?: string | null;
  allocated_payment_id?: string | null;
  is_free_intro: boolean;
  status: 'PENDING_PAYMENT' | 'PAID_READY' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
  period_start_utc: string | null;
  period_end_utc: string | null;
  activated_at_utc?: string | null;
}

export interface SubscriptionRecord {
  id: string;
  owner_id: string;
  plan_id: string;
  plan_name_en: string;
  plan_name_bn: string;
  status: SubscriptionState;
  entitlement_status?: SubscriptionEntitlementStatus;
  entitlement_note?: string;
  monthly_amount_minor: number;
  period_start_utc: string | null;
  period_end_utc: string | null;
  allowance_summary_en: string;
  allowance_summary_bn: string;
  linked_order_id?: string;
  renewal_requested: boolean;
  billing_policy?: string;
  pending_renewal_order_id?: string | null;
  cycles?: SubscriptionBillingCycleRecord[];
  is_demo: boolean;
}

export interface NotificationRecord {
  id: string;
  recipient_id: string;
  event_id: string;
  type: 'ORDER' | 'PAYMENT' | 'DELIVERY' | 'SUBSCRIPTION' | 'SUPPORT';
  title_en: string;
  title_bn: string;
  body_en: string;
  body_bn: string;
  target_route: string;
  read_at_utc: string | null;
  created_at_utc: string;
}

export interface SupportMessage {
  id: string;
  sender_role: 'CUSTOMER' | 'FOUNDER_ADMIN';
  sender_name: string;
  body: string;
  created_at_utc: string;
}

export interface SupportThreadRecord {
  id: string;
  owner_id: string;
  subject: string;
  related_order_id?: string;
  status: 'OPEN' | 'REPLIED' | 'CLOSED';
  updated_at_utc: string;
  messages: SupportMessage[];
}

export interface BusinessProfileRecord {
  id: string;
  owner_id: string;
  business_name: string;
  industry: string;
  short_description: string;
  contact_email_placeholder: string;
  contact_phone_placeholder: string;
  brand_primary_hex: string;
  brand_accent_hex: string;
  logo_preview_data_url?: string;
  updated_at_utc: string;
}

export interface BusinessProductRecord {
  id: string;
  owner_id: string;
  name: string;
  sku: string;
  price_minor: number;
  currency: 'BDT';
  short_note: string;
  image_preview_url?: string;
  is_synthetic: boolean;
}

export interface BusinessAssetRecord {
  id: string;
  owner_id: string;
  file_name: string;
  mime_type: string;
  size_kb: number;
  category: 'LOGO' | 'PRODUCT_PHOTO' | 'BRIEF_DOC' | 'OTHER';
  uploaded_at_utc: string;
  storage_object_key?: string;
  upload_status?: 'UPLOADED' | 'METADATA_ONLY';
}

export interface UserSession {
  user_id: string;
  email: string;
  display_name: string;
  role: 'CUSTOMER' | 'FOUNDER_ADMIN';
  is_demo_account: boolean;
  mfa_verified?: boolean;
  mfa_enrolled?: boolean;
  aal?: 'aal1' | 'aal2' | 'demo';
}

export interface AuthCapabilities {
  email_password_enabled: boolean;
  google_oauth_enabled: boolean;
  phone_otp_enabled: boolean;
  mfa_required_for_admin: boolean;
  backend_configured: boolean;
}

export interface AuditEventRecord {
  id: string;
  actor_id: string;
  actor_role: 'CUSTOMER' | 'FOUNDER_ADMIN' | 'SYSTEM';
  action: string;
  entity_type: string;
  entity_id: string;
  summary: string;
  created_at_utc: string;
}

export interface ContentSettingsRecord {
  hero_headline_bn: string;
  hero_headline_en: string;
  featured_solution_ids: string[];
  launchsite_preview_enabled: boolean;
  universal_policy_version: string;
  universal_policy_summary_en: string;
  universal_policy_summary_bn: string;
  public_contact_enabled?: boolean;
  public_contact_email?: string | null;
  public_contact_whatsapp_url?: string | null;
  public_contact_hours?: string | null;
}

export interface AdminRateDraftInput {
  rate_id: string;
  price_minor: number | null;
  active: boolean;
  source_release_status: ReleaseStatus;
  scope_en?: string;
  scope_bn?: string;
  draftBn?: boolean;
  expected_price_version?: string;
}

export interface AdminServiceDraftInput {
  service_id: string;
  availability: ServiceFamilyDTO['availability'];
  publication: PublicationState;
  summary_en?: string;
  summary_bn?: string;
  draftBn?: boolean;
}
