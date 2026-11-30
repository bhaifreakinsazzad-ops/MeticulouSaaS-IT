# Typed API, Repository & RPC Contract (`IRepository`)

All repository calls return `ResultEnvelope<T>`:

```ts
export interface ResultEnvelope<T> {
  data: T | null;
  error: ApiError | null;
  request_id: string;
}
```

## Canonical Error Codes
`UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `VALIDATION`, `RATE_NOT_APPROVED`, `PRICE_CHANGED`, `INCOMPATIBLE_ADDON`, `DUPLICATE_REFERENCE`, `INVALID_TRANSITION`, `OFFLINE`, `NOT_CONFIGURED`, `CONFLICT`.

## `IRepository` to Supabase Table / View / RPC / Edge Function Mapping (C6)

| Method | Production Target (`RealRepository`) | Auth / C6 Hardening Guard |
| --- | --- | --- |
| `getAuthCapabilities()` | Env flags (`VITE_SUPABASE_URL`, `VITE_ENABLE_*`) | Public |
| `listCatalog()`, `getServiceBySlug()`, `searchCatalog()` | `departments`, `service_families`, `rate_options_public_view`, `addon_compatibility`, `solution_components` (or sanitized `PUBLIC_CATALOG` if unconfigured) | Anon + Auth (`rate_options` direct read sealed) |
| `getApprovedRates()` | `rate_options_public_view` filtered `active=true & price_minor IS NOT NULL` | Anon + Auth |
| `getSession()`, `signIn()`, `register()`, `requestPasswordReset()`, `updatePassword()`, `exchangeAuthCallback()`, `signOut()` | `supabase.auth.*` + `profiles` + `founder_roles` + `mfa.getAuthenticatorAssuranceLevel()` | Supabase Auth |
| `getBusinessProfile()`, `updateBusinessProfile()`, `listProducts()`, `saveProduct()`, `deleteProduct()`, `listAssets()`, `uploadBusinessAsset()` | `businesses`, `business_products`, `business_assets`, `msit-private` | `owner_id = auth.uid()` + MIME/size allowlist |
| `calculatePreview()` | `calculateAuthoritativePricing()` (`MAX_CART_ITEMS = 25`, stale add-ons, solution-component overlap guard) | Public |
| `listPaymentMethods()` | `public.payment_methods_authorized_view` | Authenticated |
| `getOrderPaymentInstructions(orderId)` *(C6)* | `rpc_get_order_payment_instructions` | Authenticated order owner or Founder AAL2; requires `founder_terms_confirmed = true` |
| `requestQuote()`, `listQuotes()`, `acceptQuote(quoteId, AcceptQuoteInput)` *(C6)* | `rpc_request_quote`, `public.quotes`, `rpc_accept_quote` | Requires `policy_accepted: true`, `policy_version`, `expected_offer_version`/`expected_amount_minor` check, unexpired `OFFERED` state |
| `createOrder(input)` | `rpc_create_order` | Scoped `idempotency_records`, strict integer qty validation, stale add-on/rate check, solution overlap check |
| `uploadPaymentProof()`, `submitPayment(input)` | `msit-private` + `rpc_submit_payment` | Scoped idempotency, method-aware `msit_normalize_payment_reference`, permanent `verified_payment_references` check |
| `listOrders()`, `getOrder()` | `orders` + `order_events` + `delivery_versions` + `payment_submissions` + `receipts` | `owner_id = auth.uid()` or Founder AAL2 |
| `submitDeliveryFeedback()` | `rpc_submit_delivery_feedback` | Owner, blocks superseded deliveries, enforces `revisions_used < revision_allowance`, blocks unpaid completion |
| `requestDownloadUrl()` | Edge Function `private-file-access` | Owner or Founder AAL2 -> 120s signed URL (`DELIVERY`, `PROOF`, `ASSET`, `PAYMENT_QR`), `Cache-Control: no-store` |
| `listSubscriptions()`, `requestSubscriptionRenewal(subId, idemKey?)` *(C6)* | `public.subscriptions` + `subscription_billing_cycles`, `rpc_request_subscription_renewal` | Creates payable renewal order + `PENDING_PAYMENT` billing cycle |
| `listNotifications()`, `markNotificationRead()` | `public.notifications` | Column-level `UPDATE (read_at_utc)` + trigger guard |
| `listSupportThreads()`, `createSupportThread()`, `replySupportThread()`, `adminReplySupportThread()` | `support_threads`, `rpc_create_support_thread`, `rpc_reply_support_thread` | Owner or Founder AAL2 |
| `getContentSettings()` | `public.content_settings_public_view` | Anon + Auth |
| `adminListQueues()` | Multi-table select including `support_threads`, `verified_ledger_entries`, `subscription_billing_cycles` | `msit_is_founder_aal2()`; separates Gross Verified, Refunded, and Net Verified metrics |
| `adminApprovePayment(id, minor, note, idemKey?)` / `adminRejectPayment()` / `adminRefundPayment(id, minor, reason, ref?, idemKey?)` *(C6)* | `rpc_admin_verify_payment` / `rpc_admin_reject_payment` / `rpc_admin_refund_payment` | `msit_is_founder_aal2()`, scoped idempotency, permanent reference lock, partial/full refunds (`PARTIALLY_REFUNDED` -> `REFUNDED`) |
| `adminUpdateOrderState()`, `adminOfferQuote()`, `adminPublishDelivery()`, `adminActivatePlan(subId, idemKey?)` | `rpc_admin_update_order_state`, `rpc_admin_offer_quote`, `rpc_admin_publish_delivery`, `rpc_admin_activate_subscription` | `msit_is_founder_aal2()`, unpaid `CONFIRMED`/`COMPLETED` blocked, prior pending deliveries superseded, 1 paid cycle consumed per activation |
| `adminUpdateRateDraft()`, `adminUpdateServiceDraft()`, `adminSaveContent()`, `adminListPaymentMethodConfigs()`, `adminConfigurePaymentMethod()`, `adminTogglePaymentMethod()` | `rpc_admin_upsert_rate_draft` (`rate_version_seq`), `rpc_admin_upsert_service_draft`, `rpc_admin_save_content`, `rpc_admin_configure_payment_method`, `rpc_admin_toggle_payment_method` | `msit_is_founder_aal2()`, `founder_terms_confirmed` required to enable payment rail |

## State Machines (`src/domain/stateMachines.ts` & `0006_commerce_financial_hardening.sql`)
- **Order**: `DRAFT -> AWAITING_PAYMENT -> PAYMENT_REVIEW -> CONFIRMED -> IN_PROGRESS -> CLIENT_REVIEW <-> REVISION_REQUESTED -> COMPLETED` (plus bounded `CANCELLED`). `CONFIRMED` & `COMPLETED` require `balance_due_minor === 0`. Partial refund on `CONFIRMED` order reopens `AWAITING_PAYMENT` rather than auto-cancelling.
- **Payment**: `SUBMITTED -> UNDER_REVIEW -> VERIFIED | REJECTED`; `VERIFIED -> PARTIALLY_REFUNDED | REFUNDED`; `PARTIALLY_REFUNDED -> PARTIALLY_REFUNDED | REFUNDED`.
- **Quote**: `REQUESTED -> OFFERED -> OFFERED | ACCEPTED | EXPIRED`.
- **Subscription**: `PENDING -> ACTIVE <-> EXPIRED | CANCELLED` (`CANCELLED` is terminal).
