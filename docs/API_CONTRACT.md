# Typed API, Repository & RPC Contract (`IRepository`) — AG-04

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

## `IRepository` to Supabase Table / View / RPC / Edge Function Mapping (C7)

| Method | Production Target (`RealRepository`) | Auth / C7 Hardening Guard |
| --- | --- | --- |
| `getAuthCapabilities()` | Env flags (`VITE_SUPABASE_URL`, `VITE_ENABLE_*`) | Public |
| `listCatalog()`, `getServiceBySlug()`, `searchCatalog()` | `departments`, `service_families`, `rate_options_public_view`, `addon_compatibility`, `solution_components` (or sanitized `PUBLIC_CATALOG` if unconfigured) | Anon + Auth (`services_public_read` / `policy_versions_public_read` split cleanly from founder helper in `0009`; direct `rate_options` read sealed) |
| `getApprovedRates()` | `rate_options_public_view` filtered `active=true & price_minor IS NOT NULL` | Anon + Auth |
| `getSession()`, `signIn()`, `register()`, `requestPasswordReset()`, `updatePassword()`, `exchangeAuthCallback()`, `signOut()` | `supabase.auth.*` + `profiles` + `founder_roles` + `mfa.getAuthenticatorAssuranceLevel()` | Supabase Auth |
| `getBusinessProfile()`, `updateBusinessProfile()`, `listProducts()`, `saveProduct()`, `deleteProduct()`, `listAssets()`, `uploadBusinessAsset()` | `businesses`, `business_products`, `business_assets`, `msit-private` | `owner_id = auth.uid()` + MIME/size allowlist + orphan-only storage delete (`0009`) |
| `calculatePreview()` | `calculateAuthoritativePricing()` (`MAX_CART_ITEMS=25`, `MAX_ADDONS_PER_ITEM=25`, `MAX_TOTAL_LINES=100`, `SAFE_COMMERCIAL_MAX_MINOR`, bidirectional alias & two-package/package-addon overlap) | Public (parity with `0008` `rpc_create_order`) |
| `listPaymentMethods()` | `public.payment_methods_authorized_view` | Authenticated |
| `getOrderPaymentInstructions(orderId)` | `rpc_get_order_payment_instructions` | Authenticated order owner or Founder AAL2; requires `founder_terms_confirmed = true` |
| `requestQuote()`, `listQuotes()`, `acceptQuote(quoteId, AcceptQuoteInput)` | `rpc_request_quote`, `public.quotes`, `rpc_accept_quote` | Atomic advisory-lock idempotency (`0008`), requires `policy_accepted: true`, `policy_version`, `expected_offer_version`/`expected_amount_minor` check |
| `createOrder(input)` | `rpc_create_order` | Atomic `msit_acquire_idempotency`, `FOR SHARE` rate locking in deterministic order, bidirectional alias & package overlap checks, line/overflow caps (`0008`) |
| `uploadPaymentProof()`, `submitPayment(input)` | `msit-private` + `rpc_submit_payment` | Atomic idempotency, `msit_storage_object_exists` check (`0009`), method-aware normalization, permanent `verified_payment_references` check |
| `listOrders()`, `getOrder()` | `orders` + `order_events` + `delivery_versions` + `payment_submissions` + `receipts` | `owner_id = auth.uid()` or Founder AAL2 |
| `submitDeliveryFeedback()` | `rpc_submit_delivery_feedback` | Owner, blocks superseded deliveries, enforces `revisions_used < revision_allowance`, blocks unpaid completion |
| `requestDownloadUrl()` | Edge Function `private-file-access` | Owner or Founder AAL2 -> 120s signed URL (`DELIVERY`, `PROOF`, `ASSET`, `PAYMENT_QR`), `Cache-Control: no-store` |
| `listSubscriptions()`, `requestSubscriptionRenewal(subId, RequestRenewalInput)` *(C7)* | `public.subscriptions` + `subscription_billing_cycles`, `rpc_request_subscription_renewal` | Requires explicit `policy_accepted: true` + active `policy_version` (`0008`); creates payable renewal order + `PENDING_PAYMENT` billing cycle |
| `listNotifications()`, `markNotificationRead()` | `public.notifications` | Column-level `UPDATE (read_at_utc)` + trigger guard |
| `listSupportThreads()`, `createSupportThread()`, `replySupportThread()`, `adminReplySupportThread()` | `support_threads`, `rpc_create_support_thread`, `rpc_reply_support_thread` | Owner or Founder AAL2 |
| `getContentSettings()` | `public.content_settings_public_view` | Anon + Auth |
| `adminListQueues()` | Multi-table select including `support_threads`, `verified_ledger_entries`, `subscription_billing_cycles` | `msit_is_founder_aal2()`; separates Gross Verified, Refunded, and Net Verified metrics |
| `adminApprovePayment(id, minor, note, idemKey?)` / `adminRejectPayment(id, reason, idemKey?)` / `adminRefundPayment(id, minor, reason, ref?, idemKey?)` | `rpc_admin_verify_payment` / `rpc_admin_reject_payment` / `rpc_admin_refund_payment` | `msit_is_founder_aal2()`, consistent lock order (`orders` -> `payment_submissions`), atomic idempotency, `subscription_cycle_allocations` & refund underfunding detection (`UNDERFUNDED_REVIEW`) |
| `adminUpdateOrderState()`, `adminOfferQuote()`, `adminPublishDelivery()`, `adminActivatePlan(subId, idemKey?)`, `adminReconcileSubscriptionEntitlement(subId, action, reason)` *(C7)* | `rpc_admin_update_order_state`, `rpc_admin_offer_quote`, `rpc_admin_publish_delivery`, `rpc_admin_activate_subscription`, `rpc_admin_reconcile_subscription_entitlement` | `msit_is_founder_aal2()`, `msit_storage_object_exists` on delivery publish (`0009`), explicit founder reconciliation (`APPROVE_EXCEPTION`, `SUSPEND_ACCESS`, `CANCEL_SUBSCRIPTION`, `RESTORE_ACTIVE`) |
| `adminUpdateRateDraft()`, `adminUpdateServiceDraft()`, `adminSaveContent()`, `adminListPaymentMethodConfigs()`, `adminConfigurePaymentMethod()`, `adminTogglePaymentMethod()` | `rpc_admin_upsert_rate_draft`, `rpc_admin_upsert_service_draft`, `rpc_admin_save_content`, `rpc_admin_configure_payment_method`, `rpc_admin_toggle_payment_method` | `msit_is_founder_aal2()`, provider-appropriate receiver validation (`msit_validate_payment_receiver_format`), immutable `payment_method_secret_history` logging (`0009`) |
| `adminListCatalogDrafts()` *(AG-04)* | `rate_options` table | `msit_is_founder_aal2()`; queries raw rates under founder AAL2 RLS so draft prices are preserved for editing and never exposed publicly |
| `adminUploadPaymentReceiverQr(methodId, file)` *(AG-04)* | `msit-private/payment-qr/` | `msit_is_founder_aal2()`; enforces dedicated `PAYMENT_QR` validation (PNG/JPEG/WEBP max 5MB, PDF/SVG blocked), collision-resistant UUID key, `upsert: false`, isolated method binding |

## State Machines (`src/domain/stateMachines.ts`, `0006` & `0008`)
- **Order**: `DRAFT -> AWAITING_PAYMENT -> PAYMENT_REVIEW -> CONFIRMED -> IN_PROGRESS -> CLIENT_REVIEW <-> REVISION_REQUESTED -> COMPLETED` (plus bounded `CANCELLED`). `CONFIRMED` & `COMPLETED` require `balance_due_minor === 0`.
- **Payment**: `SUBMITTED -> UNDER_REVIEW -> VERIFIED | REJECTED`; `VERIFIED -> PARTIALLY_REFUNDED | REFUNDED`; `PARTIALLY_REFUNDED -> PARTIALLY_REFUNDED | REFUNDED`.
- **Quote**: `REQUESTED -> OFFERED -> OFFERED | ACCEPTED | EXPIRED`.
- **Subscription**: `PENDING -> ACTIVE <-> EXPIRED | CANCELLED` (`CANCELLED` is terminal); `entitlement_status`: `PENDING | ACTIVE | UNDERFUNDED_REVIEW | SUSPENDED | EXCEPTION_APPROVED | CANCELLED`.
