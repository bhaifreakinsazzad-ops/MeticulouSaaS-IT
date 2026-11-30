# Security Model — MeticulouSaaS IT (C6 Hardened)

## 1. Threat Model & Trust Boundaries
- **Public Browser (`VITE_*`)**: Untrusted client environment. Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (plus compile-time `VITE_DEMO_MODE`) are exposed. Zero `SERVICE_ROLE_KEY`, zero private receiver wallet numbers, zero internal candidate margins, zero `.map` sourcemaps, and zero demo credentials exist in `VITE_DEMO_MODE=false` production bundles.
- **Supabase PostgreSQL + RLS (`0001–0007`)**: Authoritative trust boundary for tenant isolation, role verification, price/discount computation, idempotency, payment state transitions, permanent reference locks, and append-only ledger/audit immutability.
- **Supabase Edge Functions (`catalog-import`, `private-file-access`)**: Server-side Deno runtime enforcing JWT verification with proper base64url `aal2` parsing (`decodeBase64Url`), strict `APP_URL` CORS allowlists (never `*`), and `Cache-Control: no-store`.

## 2. Authentication, RBAC & Single-Founder Enforcement
- **Real Authentication**: Supabase Auth (Email/Password + TOTP MFA). Self-signup `user_metadata` claims (`role`, `is_admin`, `founder`) are ignored; privilege derives strictly from `public.founder_roles`.
- **Single-Founder Uniqueness**: `uq_single_active_founder_admin` allows at most one active `FOUNDER_ADMIN`.
- **MFA (`aal2`) Gate**: `public.msit_is_founder_aal2()` requires BOTH an active `founder_roles` row matching `auth.uid()` AND `(auth.jwt()->>'aal') = 'aal2'`. All admin RPCs, `payment_method_secrets`, `audit_events`, `verified_payment_references`, `rate_options` direct reads, and `catalog-import` enforce `aal2`.
- **Session Hygiene & Open Redirect Defense**: `signOut()` clears client session, in-memory state, and scoped storage keys. `sanitizeRedirectPath()` blocks external URLs, protocol-relative URLs, path traversal, and customer-to-`/admin` redirects.

## 3. Fail-Closed Production Repository & Hygiene Enforcement
- `IS_DEMO_ENABLED` compiles out `mockRepository.ts` and `demoFixtures.ts` when `VITE_DEMO_MODE=false`.
- `RealRepository` fails closed (`NOT_CONFIGURED`) if Supabase env vars are absent.
- `scripts/verify-assets.ts` fails CI if `dev-dist/` exists, emblem SHA-256 changes, or `dist/` contains demo fixtures, secrets, BD phone numbers, internal metadata, or `.map` sourcemaps.

## 4. Row-Level Security (RLS), Sealed Views & Immutability (`0007`)
- RLS is enabled across all 38 database tables (default deny).
- **Sealed `rate_options` (`CIO-010`)**: Direct `SELECT` on `public.rate_options` is restricted exclusively to `msit_is_founder_aal2()` (`rate_options_public_read` dropped, `REVOKE SELECT ON rate_options FROM anon`). Public and customer catalog queries read `public.rate_options_public_view` (`security_invoker = false`), masking `price_minor` to `NULL` unless `active = true AND source_release_status = 'APPROVED'`.
- **Column-Level Notification Protection**: `REVOKE UPDATE ON notifications FROM authenticated; GRANT UPDATE (read_at_utc)` paired with `trg_msit_guard_notification_update` prevents tampering with notification content or ownership.
- **Append-Only Immutability**: `msit_prevent_immutable_mutation()` blocks `UPDATE`/`DELETE` on `verified_ledger_entries`, `receipts`, `audit_events`, `verified_payment_references`, and `rate_versions`.
- **Least-Privilege RPCs**: `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon` across all transactional RPCs; `GRANT EXECUTE TO authenticated` only.

## 5. Server-Authoritative Commerce, Idempotency & Payment Integrity (`0006`)
- **Zero Client Price Trust**: `rpc_create_order` rejects invalid/non-integer quantities, enforces `MAX_CART_ITEMS = 25`, checks base + add-on `price_version`/`price_minor`, enforces `addon_compatibility`, `K01`/`W03-LAUNCHSITE` mutual exclusivity, and signature solution component overlap prevention.
- **Scoped Idempotency**: `idempotency_records` scopes keys to `(actor_id, operation, idempotency_key)` and compares `payload_sha256` (`CONFLICT` on mismatch).
- **Permanent Payment Reference Lock**: Method-aware `msit_normalize_payment_reference` strips spaces/hyphens on MFS rails (`bkash`, `nagad`, `upay`, `rocket`) and inserts into append-only `verified_payment_references`, preventing cross-format bypass or reuse after partial/full refunds.
- **Protected Receiver Channels**: All 5 payment rails default to `enabled = false`. Enabling requires configured receiver account/QR AND explicit `founder_terms_confirmed = true`. Authenticated order owners read instructions strictly via `rpc_get_order_payment_instructions(order_id)`.

## 6. Private File Storage & Edge Function Hardening (`0007` & `CIO-013`)
- Private bucket `msit-private` (`public = false`) blocks `.svg`, `.html`, `.htm`, `.js`, `.mjs`, `.exe`, `.sh`, `.php` uploads.
- `storage_owner_delete_own_orphan` blocks customers from deleting submitted payment proofs or published deliveries.
- `private-file-access` validates `DELIVERY | PROOF | ASSET | PAYMENT_QR` authorization, safe key prefixes (`isSafeKey`), returns **120-second** signed URLs with `Cache-Control: no-store`, and writes an `audit_events` row.

## 7. PWA Cache & Offline Mutation Protection
- `vite-plugin-pwa` enforces `NetworkOnly` for `/api/*`, `/app`, `/admin`, `/checkout`, `/cart`, `/auth`, `https://*.supabase.co`, `/rest/v1/*`, `/auth/v1/*`, `/storage/v1/*`, `/functions/v1/*`, and `/private/*`.
- Offline order/payment/upload mutations fail fast (`OFFLINE`).
