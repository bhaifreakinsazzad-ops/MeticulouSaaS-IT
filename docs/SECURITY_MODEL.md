# Security Model — MeticulouSaaS IT (FE-02 -> BE-01)

## 1. Threat Model & Trust Boundaries
- **Public Browser (`VITE_*`)**: Untrusted client environment. Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (plus compile-time `VITE_DEMO_MODE` flag) are exposed. Zero `SERVICE_ROLE_KEY`, zero private receiver wallet numbers, zero internal candidate margins, and zero demo credentials are permitted in `VITE_DEMO_MODE=false` production bundles.
- **Supabase PostgreSQL + RLS**: Authoritative trust boundary for tenant isolation, role verification, price/discount computation, payment state transitions, and immutable ledger recording.
- **Supabase Edge Functions (`catalog-import`, `private-file-access`)**: Server-side Deno runtime enforcing JWT verification, `founder_roles` + `aal2` privilege checks (where required), strict origin allowlists, and non-cacheable responses.

## 2. Authentication, RBAC & Single-Founder Enforcement
- **Real Authentication**: Powered by Supabase Auth (Email/Password + TOTP MFA). Self-signup metadata (`role`, `is_admin`, `founder`) is ignored; privilege derives exclusively from `public.founder_roles`.
- **Single-Founder Uniqueness**: `uq_single_active_founder_admin` partial unique index ensures at most one active `FOUNDER_ADMIN` record in `public.founder_roles`.
- **MFA (`aal2`) Gate**: Helper function `public.msit_is_founder_aal2()` requires BOTH an active row in `public.founder_roles` matching `auth.uid()` AND `(auth.jwt()->>'aal') = 'aal2'`. All admin RPCs (`rpc_admin_verify_payment`, `rpc_admin_reject_payment`, `rpc_admin_refund_payment`, `rpc_admin_publish_delivery`, `rpc_admin_activate_subscription`, `rpc_admin_update_order_status`, `rpc_admin_publish_rate_price`), `payment_method_secrets`, `audit_logs`, `rate_cards`, `rate_price_history`, and `catalog-import` enforce `aal2`.
- **Session Hygiene & Sign-Out Isolation**: `signOut()` clears client session, in-memory repository state, cart/checkout state, and scoped storage keys. Open redirects are blocked via `sanitizeRedirectPath()` in `src/domain/stateMachines.ts` (allowing only relative `/` paths and blocking `//`, `http(s):`, `javascript:`, backslashes).

## 3. Fail-Closed Production Repository & Demo Elimination
- `IS_DEMO_ENABLED` statically compiles out `mockRepository.ts` and `demoFixtures.ts` when `VITE_DEMO_MODE=false`.
- `RealRepository` fails closed (`NOT_CONFIGURED`) if Supabase environment variables are absent—it never falls back to mock data, fake login, or synthetic pricing.
- `scripts/verify-assets.ts` inspects `dist/` on non-demo builds to fail CI if `mockRepository`, `demoFixtures`, demo credentials, `internal_*` / `candidate_*` / `margin_*` tokens, BD mobile patterns, or `.map` sourcemaps appear.

## 4. Row-Level Security (RLS) & Safe Public Views
- RLS is enabled across all 34 database tables (default deny).
- Public catalog browsing uses non-sensitive tables or column-restricted views:
  - `rate_options_public_view` exposes only active published rates and excludes internal margin/candidate metadata (`internal_notes`, `margin_band`).
  - `content_settings_public_view` excludes private notes.
  - `payment_methods_authorized_view` withholds `payment_method_secrets` (wallet/QR/account instructions) from guests and general browsing; authorized buyers only receive payment instructions when creating/viewing their own pending order/payment context, while `payment_method_secrets` remains restricted to `msit_is_founder_aal2()`.
- Customer-owned records (`customer_profiles`, `businesses`, `quotes`, `orders`, `order_items`, `payments`, `receipts`, `subscriptions`, `deliveries`, `revisions`, `support_tickets`, `ticket_messages`, `notifications`, `file_assets`) enforce `customer_id = auth.uid()` or matching business ownership unless `msit_is_founder_aal2()` is satisfied.

## 5. Server-Authoritative Commerce & Payment Ledger Integrity
- **Zero Client Price Trust**: `rpc_create_order` recalculates subtotals and totals strictly from active database `rate_options` (`price_minor IS NOT NULL`) and valid `addon_compatibility` rules (`K01` / `W03-LAUNCHSITE` mutual exclusivity enforced). Client-sent totals, discounts, external costs, and tax fields are ignored/rejected if tampered.
- **Unique Payment Reference Guard**: `normalizePaymentReference()` (matching SQL and TS `[^A-Za-z0-9-]`) normalizes wallet transaction IDs; a partial unique index prevents reusing a `VERIFIED` `(method_id, reference_normalized)`.
- **Atomic Verification & Refund Reversal**: `rpc_admin_verify_payment` locks order and payment rows `FOR UPDATE`, writes an immutable `CREDIT` row to `verified_ledger_entries`, updates `orders.paid_minor`, and inserts at most one `receipts` record. `rpc_admin_refund_payment` inserts an offsetting `REFUND` ledger entry without deleting historical records.

## 6. Private File Storage & Edge Function Hardening
- **Private Bucket (`msit-private`)**: Zero public read access. Storage policies enforce `customer_id/entity_type/entity_id/...` path scoping.
- **Upload Validation**: `validatePrivateUploadFile` (`src/domain/stateMachines.ts`) restricts MIME types, extensions, and byte limits (`<= 10 MB` receipts, `<= 25 MB` assets/deliveries) and explicitly rejects `.svg`, `.html`, `.htm`, `.js`, and `.mjs` uploads to prevent stored XSS.
- **Signed URLs (`private-file-access`)**: Verifies JWT, checks record ownership or `msit_is_founder_aal2()`, returns short-lived **120-second** signed URLs, and sets `Cache-Control: no-store`.
- **Restricted CORS**: Both `catalog-import` and `private-file-access` enforce `getCorsHeaders(req)` restricted to `APP_URL` / localhost origins (never `*` on authenticated endpoints).
- **CSV/Formula Injection Defense**: `scripts/import-catalog.ts` and `catalog-import` strip/reject spreadsheet formula prefixes (`=`, `+`, `-`, `@`) on imported catalog string cells.

## 7. PWA Cache & Offline Mutation Protection
- `vite.config.ts` (`vite-plugin-pwa`) enforces `NetworkOnly` for `/api/*`, `/app`, `/admin`, `/checkout`, `/cart`, `/auth`, `https://*.supabase.co`, `/rest/v1/*`, `/auth/v1/*`, `/storage/v1/*`, `/functions/v1/*`, and `/private/*`.
- Both `RealRepository` and `MockRepository` guard `isOnline()` so mutations fail fast when offline rather than queuing stale financial state.
