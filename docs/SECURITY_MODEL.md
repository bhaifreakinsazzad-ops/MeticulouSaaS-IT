# Security Model — MeticulouSaaS IT (AG-04 Hardened)

## 1. Threat Model & Trust Boundaries
- **Public Browser (`VITE_*`)**: Untrusted client environment. Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (plus compile-time `VITE_DEMO_MODE`) are exposed. Zero `SERVICE_ROLE_KEY`, zero private receiver wallet numbers, zero internal candidate margins, zero `.map` sourcemaps, and zero demo credentials exist in `VITE_DEMO_MODE=false` production bundles.
- **Supabase PostgreSQL + RLS (`0001–0012`)**: Authoritative trust boundary for tenant isolation, role verification, price/discount computation, atomic advisory-lock idempotency, lock-ordered payment transitions, permanent reference locks, cycle allocation accounting, private storage orphan checks, append-only audit/history immutability, view security invoker rules (`0010`), published rate projection isolation (`0011`), and method-scoped QR binding + rate draft OCC (`0012`).
- **Supabase Edge Functions (`catalog-import`, `private-file-access`)**: Server-side Deno runtime enforcing JWT verification with proper base64url `aal2` parsing (`decodeBase64Url`), strict `APP_URL`/`ALLOWED_ORIGINS` CORS allowlists (never `*`), semantic `400`/`403` error status mapping, and `Cache-Control: no-store`.

## 2. Authentication, RBAC & Single-Founder Enforcement
- **Real Authentication**: Supabase Auth (Email/Password + TOTP MFA). Self-signup `user_metadata` claims (`role`, `is_admin`, `founder`) are ignored; privilege derives strictly from `public.founder_roles`.
- **Single-Founder Uniqueness**: `uq_single_active_founder_admin` allows at most one active `FOUNDER_ADMIN`.
- **MFA (`aal2`) Gate**: `public.msit_is_founder_aal2()` requires BOTH an active `founder_roles` row matching `auth.uid()` AND `(auth.jwt()->>'aal') = 'aal2'`.
- **Clean `anon` Privilege Isolation (`0009`)**: `anon` never evaluates `msit_is_founder_aal2()` on public tables (`services_public_read` and `policy_versions_public_read` are split cleanly from founder-only `TO authenticated` policies).

## 3. Fail-Closed Production Repository & Hygiene Enforcement
- `IS_DEMO_ENABLED` compiles out `mockRepository.ts` and `demoFixtures.ts` when `VITE_DEMO_MODE=false`.
- `RealRepository` fails closed (`NOT_CONFIGURED`) if Supabase env vars are absent.
- `scripts/verify-assets.ts` fails CI if `dev-dist/` exists, emblem SHA-256 changes, or `dist/` contains demo fixtures, secrets, BD phone numbers, internal metadata, or `.map` sourcemaps.

## 4. Row-Level Security (RLS), Sealed Views & Immutability (`0007`, `0009`, `0010`, `0011`)
- RLS is enabled across all database tables (default deny).
- **Sealed `rate_options` & Published Projection (`0011`)**: Direct `SELECT` on `public.rate_options` is restricted exclusively to `msit_is_founder_aal2()`. The public catalog queries `public.published_rate_options` projection (synchronized by `trg_msit_sync_published_rate`), masking unapproved `price_minor` to `NULL`.
- **Founder Draft Rate Access (`adminListCatalogDrafts()`)**: Founder AAL2 queries raw `rate_options` directly under RLS, preserving draft rates for editing while preventing any leakage to unauthenticated or customer users.
- **PostgreSQL View Security Invoker (`0010`)**: Views have `security_invoker = true` to satisfy database security audits.
- **Column-Level Notification Protection**: `GRANT UPDATE (read_at_utc)` + `trg_msit_guard_notification_update`.
- **Append-Only Immutability**: `msit_prevent_immutable_mutation()` blocks `UPDATE`/`DELETE` on `verified_ledger_entries`, `receipts`, `audit_events`, `verified_payment_references`, `rate_versions`, and `payment_method_secret_history`.
- **Least-Privilege RPCs**: `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon`; `GRANT EXECUTE TO authenticated` only.

## 5. Server-Authoritative Commerce, Concurrency & Financial Integrity (`0006`, `0008`, `0009`)
- **Atomic Idempotency (`0008`)**: `msit_acquire_idempotency` acquires `pg_advisory_xact_lock(hashtextextended(actor|op|key, 0))` + `SELECT ... FOR UPDATE`, eliminating concurrent duplicate-order / double-submit races and rejecting payload hash mismatches with `CONFLICT`.
- **Deadlock-Free Payment Lock Ordering (`0008`)**: `rpc_admin_verify_payment`, `rpc_admin_reject_payment`, and `rpc_admin_refund_payment` consistently lock `orders` BEFORE `payment_submissions`.
- **Pricing Snapshot Locking & Complete Overlap Detection (`0008`)**: `rpc_create_order` locks selected `rate_options` in deterministic ID order (`FOR SHARE`), detects bidirectional canonical alias conflicts, two-package component overlap, and package+addon overlap, and enforces `25` items / `25` add-ons per item / `100` total lines / `SAFE_COMMERCIAL_MAX_MINOR` caps.
- **Permanent Payment Reference Lock & Non-Silent Collision Detection (`0006` + `0008`)**: Normalized references stay permanently locked in `verified_payment_references`; historical backfill collisions are recorded explicitly in `migration_conflict_reports` (never silently dropped).
- **Subscription Cycle Allocations & Refund Reconciliation (`0008`)**: `subscription_cycle_allocations` tracks cycle-level funding; partial/full refunds revert underfunded `PAID_READY` cycles to `PENDING_PAYMENT` and flag underfunded `ACTIVE` subscriptions to `UNDERFUNDED_REVIEW` for explicit founder reconciliation.
- **Protected Receiver Channels & Secret History (`0009`)**: `msit_validate_payment_receiver_format` enforces provider-appropriate BD MFS formats for the approved 5 rails (`bKash`, `Nagad`, `upay`, `Rocket`, and `Pathao Pay Bangla QR`) and rejects trivial placeholders (`1234`, `test`); every update appends an immutable `payment_method_secret_history` row.

## 6. Private File Storage, Dedicated QR Validation & Edge Function Hardening (`0007`, `0009`, AG-04)
- Private bucket `msit-private` (`public = false`) blocks `.svg`, `.html`, `.htm`, `.js`, `.mjs`, `.exe`, `.sh`, `.php` uploads.
- **Dedicated Payment QR Validation (`PAYMENT_QR`)**: Receiver QR publication accepts PNG only (max 5 MB), then performs bounded server-side decompression, dimension checks, SHA-256 registration and replacement detection. PDFs, JPEG, WEBP, SVG, HTML and executables fail closed. General payment proofs retain their separate permitted formats. Object keys use collision-resistant UUIDs with `upsert: false` and method binding.
- `storage_owner_delete_own_orphan` checks `position('..' IN name) = 0` AND `NOT msit_is_storage_object_referenced(name)`, blocking customers from deleting submitted payment proofs, published deliveries, or payment QRs while permitting genuine orphan cleanup.
- `msit_storage_object_exists` verifies object existence in `storage.objects` before accepting payment proofs, delivery files, or QR keys.
- `private-file-access` returns **120-second** signed URLs with `Cache-Control: no-store` and logs every access to `audit_events`.

## 7. PWA Cache & Offline Mutation Protection
- `vite-plugin-pwa` enforces `NetworkOnly` for `/api/*`, `/app`, `/admin`, `/checkout`, `/cart`, `/auth`, `https://*.supabase.co`, `/rest/v1/*`, `/auth/v1/*`, `/storage/v1/*`, `/functions/v1/*`, and `/private/*`.
- Offline order/payment/upload mutations fail fast (`OFFLINE`).
