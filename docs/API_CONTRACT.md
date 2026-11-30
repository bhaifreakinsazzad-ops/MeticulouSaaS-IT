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

## `IRepository` to Supabase Table / View / RPC / Edge Function Mapping

| Method | Production Target (`RealRepository`) | Auth / Guard |
| --- | --- | --- |
| `getAuthCapabilities()` | Env flags (`VITE_SUPABASE_URL`, `VITE_ENABLE_*`) | Public |
| `listCatalog()`, `getServiceBySlug()`, `searchCatalog()` | `departments`, `service_families`, `rate_options_public_view`, `addon_compatibility`, `solution_components` (or sanitized `PUBLIC_CATALOG` if unconfigured) | Anon + Auth |
| `getApprovedRates()` | `rate_options_public_view` filtered `active=true & price_minor IS NOT NULL` | Anon + Auth |
| `getSession()`, `signIn()`, `register()`, `requestPasswordReset()`, `updatePassword()`, `exchangeAuthCallback()`, `signOut()` | `supabase.auth.*` + `profiles` + `founder_roles` + `mfa.getAuthenticatorAssuranceLevel()` | Supabase Auth |
| `getBusinessProfile()`, `updateBusinessProfile()` | `public.businesses` | `owner_id = auth.uid()` |
| `listProducts()`, `saveProduct()`, `deleteProduct()` | `public.business_products` | `owner_id = auth.uid()` |
| `listAssets()`, `uploadBusinessAsset()` | `storage` (`msit-private`: `owners/<uid>/assets/...`) + `public.business_assets` | `owner_id = auth.uid()` + MIME/size allowlist |
| `calculatePreview()` | Authoritative `calculateAuthoritativePricing()` over `rate_options_public_view` | Public |
| `listPaymentMethods()` | `public.payment_methods_authorized_view` | Authenticated |
| `requestQuote()`, `listQuotes()`, `acceptQuote()` | `rpc_request_quote`, `public.quotes`, `rpc_accept_quote` | Owner + unexpired `OFFERED` check |
| `createOrder()` | `rpc_create_order` | Owner + `universal_policy_version` + server price calc |
| `uploadPaymentProof()`, `submitPayment()` | `storage` (`owners/<uid>/orders/<id>/proofs/...`) + `rpc_submit_payment` | Owner + unique `idempotency_key` |
| `listOrders()`, `getOrder()` | `orders` + `order_events` + `delivery_versions` + `payment_submissions` + `receipts` | `owner_id = auth.uid()` or Founder AAL2 |
| `submitDeliveryFeedback()` | `rpc_submit_delivery_feedback` | Owner + `revisions_used < revision_allowance` |
| `requestDownloadUrl()` | Edge Function `private-file-access` | Owner (`published=true`) or Founder AAL2 -> 120s URL |
| `listSubscriptions()`, `requestSubscriptionRenewal()` | `public.subscriptions`, `rpc_request_subscription_renewal` | `owner_id = auth.uid()` |
| `listNotifications()`, `markNotificationRead()` | `public.notifications` | `recipient_id = auth.uid()` |
| `listSupportThreads()`, `createSupportThread()`, `replySupportThread()` | `support_threads`, `rpc_create_support_thread`, `rpc_reply_support_thread` | Owner or Founder AAL2 |
| `getContentSettings()` | `public.content_settings_public_view` | Anon + Auth |
| `adminListQueues()` | Multi-table select (`orders`, `payments`, `receipts`, `quotes`, `subscriptions`, `businesses`, `audit_events`) | `msit_is_founder_aal2()` |
| `adminApprovePayment()` / `adminRejectPayment()` / `adminRefundPayment()` | `rpc_admin_verify_payment` / `rpc_admin_reject_payment` / `rpc_admin_refund_payment` | `msit_is_founder_aal2()` + explicit note |
| `adminUpdateOrderState()`, `adminOfferQuote()`, `adminPublishDelivery()`, `adminActivatePlan()` | `rpc_admin_update_order_state`, `rpc_admin_offer_quote`, `storage` + `rpc_admin_publish_delivery`, `rpc_admin_activate_subscription` | `msit_is_founder_aal2()` |
| `adminUpdateRateDraft()`, `adminUpdateServiceDraft()`, `adminSaveContent()`, `adminTogglePaymentMethod()` | `rpc_admin_upsert_rate_draft`, `rpc_admin_upsert_service_draft`, `rpc_admin_save_content`, `rpc_admin_toggle_payment_method` | `msit_is_founder_aal2()` |

## State Machines (`src/domain/stateMachines.ts` & `0005_rpc_transactions.sql`)
- **Order**: `DRAFT -> AWAITING_PAYMENT -> PAYMENT_REVIEW -> CONFIRMED -> IN_PROGRESS -> CLIENT_REVIEW <-> REVISION_REQUESTED -> COMPLETED` (plus bounded `CANCELLED` paths). `COMPLETED` blocked unless `balance_due_minor === 0`.
- **Payment**: `SUBMITTED -> UNDER_REVIEW -> VERIFIED | REJECTED`; `VERIFIED -> REFUNDED` (via compensating `DEBIT_REFUND` ledger entry). Double verification blocked (`INVALID_TRANSITION`).
- **Quote**: `REQUESTED -> OFFERED -> ACCEPTED | EXPIRED`. Expired quotes transition to `EXPIRED` and block acceptance.
- **Subscription**: `PENDING -> ACTIVE <-> EXPIRED | CANCELLED`. Activation requires linked order `verified_paid_minor > 0`.
