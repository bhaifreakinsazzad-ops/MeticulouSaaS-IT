# Changelog — MeticulouSaaS IT

## [R17 — Transactional UI Acceptance, Recovery & Commercial Preparation] (2026-11-30)
- Added visible-control Mode C transactions, founder short-lived proof inspection, PNG-only bounded receiver QR decoding with malformed JPEG/WEBP regression, and a localhost-locked AES-256-GCM synthetic restore rehearsal.
- Prepared current hosting/staging choices, 20-step founder UAT, a 145-row disabled approval worksheet and an unpublished policy draft. Commercial HOLD remains active.

## [UNI-03 — CI Recovery, Quote Conversion, QR Magic-Byte Validation & Migration 0014] (2026-11-30)
Built forward-only on `feat/uni03-final-mvp-recovery` (from `main` @ `9fb9ded`) under CIO Master Execution Directive V13.0.

### Fixed & Hardened
- **UNI3.1 / UNI3.3 CI & Browser Test Integrity (`d5975c1`)**: Fixed undefined `orderRow` -> `orderId` in `scripts/e2e-integration.ts`; scoped Solution Finder CTA (`data-testid="solution-finder-quote-cta"`), replaced `requestSubmit()` with real submit button click + unique `runId` DB assertion, and fixed async PWA Cache Storage audit.
- **UNI3.2 Quote Conversion & Guest Continuity**: Added shared `canSubmitQuoteRequest` helper fixing empty-cart submit button state in `QuoteNewPage.tsx`, validated URL query params, and added `sessionStorage` guest draft continuity cleared on login/submit.
- **UNI3.4 / UNI3.5 Migration `0014` & Binary QR Validation**: Added `validateQrImageMagicBytes` (PNG/JPEG/WEBP header checks), `AdminSettingsPage` local QR preview, `fileSelectionSeq` QA context guard, and forward-only `0014_uni03_strict_qr_and_occ.sql` enforcing fail-closed `storage.objects` metadata and mandatory `expected_price_version` OCC.

## [UNI-02 — Security Closure, Finder/Quote Continuity, QA Context & Migration 0013] (2026-11-30)
Built forward-only on `feat/uni02-mvp-launch-closure` (from `main` @ `0cee184`) under CIO Master Execution Directive V12.0.

### Fixed & Hardened
- **UNI2.1 Credential Audit & Scanner**: Verified historical `VITE_SUPABASE_SERVICE_ROLE_KEY` / `VITE_SUPABASE_JWT_SECRET` were `NOT_EXPOSED` in browser bundles; extended `scripts/verify-assets.ts` with explicit `VITE_SUPABASE_*` secret checks.
- **UNI2.2 / UNI2.3 Solution Finder & Quote Continuity**: Fixed `/quotes/new` route, added `STRATEGY_INTEL` (all 7 departments covered), removed `|| plan.active` leak, rendered solutions/add-ons/plans, and wired discovery context into `QuoteNewPage.tsx` (supporting structured custom quotes without empty-cart block).
- **UNI2.4 Delivery QA Context Binding**: Bound `AdminDeliveriesPage` QA checklist to `deliveryContextKey` + `pendingPublish` snapshot and re-validated inside submission handlers.
- **UNI2.5 / UNI2.6 Migration `0013`**: Added `0013_uni02_trusted_qr_and_occ.sql` validating real `storage.objects` MIME/size metadata into `file_objects` and advancing `price_version` on `draft_bn` edits; removed `Math.random()` nonce fallback in `realRepository.ts`.
- **UNI2.10 Mode C Browser UI E2E**: Expanded `scripts/e2e-integration.ts` to verify Finder -> Quote UI submission, `OrderDetail` brief/scope card, and PWA Cache Storage isolation.

## [UNI-01 — Baseline Recovery, Fail-Closed Governance, Migration 0012 & Unified Discovery] (2026-11-30)
Built forward-only on `main` (`6921ec7`) and integration branch `feat/uni01-unified-mvp` under CIO Master Execution Directive V11.0.

### Fixed & Hardened
- **UNI-00 Baseline Recovery (`6921ec7`)**: Consolidated duplicate `PAYMENT_QR` key in `src/domain/validation.ts`, restoring strict `tsc --noEmit` compilation on `main`.
- **UNI-06 Fail-Closed Founder Governance (`ea34ce8`)**: Wired `resolveFounderRateDraftState`, `groupFounderDraftsByCategory` (with explicit `unknown[]` bucket), `fetchSeqRef` stale-request invalidation, integrity lock, and `expected_price_version` OCC into `AdminPricesPage` (removing public fallback); wired `isMethodScopedAsyncResultCurrent`, `canSwitchEditingMethod`, and `methodSeqRef` into `AdminSettingsPage`; consolidated `adminListRateDrafts()` and `adminUploadPaymentQr()`.
- **UNI-07 / UNI-08 Migration `0012` & Exact Renewal (`3a5347d`)**: Added `0012_uni01_qr_binding_and_price_occ.sql` enforcing method-scoped QR keys (`payment-qr/<method_id>-...`), cross-method QR binding rejection, and `p_expected_price_version` OCC; strengthened `scripts/e2e-integration.ts` to assert exact `FIXED_30_DAYS` renewal intervals.
- **UNI-02 / UNI-03 / UNI-04 / UNI-05 Unified Capabilities (`7e79558`)**: Added canonical `SolutionFinder` (`src/domain/solutionFinder.ts`, `SolutionFinder.tsx`) on `HomePage` & `SearchPage`, department-scoped brief fields in `QuoteNewPage`, `FOUNDER_DELIVERY_QA_ITEMS` in `AdminDeliveriesPage`, and project brief/scope summary in `OrderDetail.tsx`.

## [AG-04 — Final MVP Completion, Acceptance Traceability, Payment QR Hardening & Staging Audit] (2026-11-30)
Built forward-only on branch `feat/ag03-complete-mvp-release` under CIO Master Execution Directive V8.0.

### Fixed & Hardened
- **Acceptance Traceability Restoration (AG4-001, AG4-002)**: Restored exact verbatim requirements MVP-01..55 and technical release gates AG3-G01..35 and AG4-G01..34 across documentation.
- **Dedicated Payment QR Validation (AG4-004)**: Added `PAYMENT_QR` validation in `src/domain/validation.ts` (PNG, JPEG, WEBP; max 5MB; reject PDF, SVG, HTML, scripts, executables) and collision-resistant UUID object keys (`payment-qr/${methodId}-${Date.now()}-${uuid}.${ext}`) with `upsert: false`.
- **Founder Draft Rate Access (AG4-003)**: Added `adminListCatalogDrafts()` to repository interface and implementations; wired to `AdminPricesPage` so draft prices are preserved, displayed, and editable by Founder AAL2 without public exposure.
- **Payment Method ID Isolation (AG4-005)**: Isolated QR upload state to specific `targetMethodId` at upload initiation to prevent cross-method race conditions.
- **Approved 5 Payment Rails (AG4-008)**: Enforced exact approved rails (`bKash`, `Nagad`, `upay`, `Rocket`, and `Pathao Pay Bangla QR`) and purged generic "Bank" implications.
- **Multi-Role Rate Privacy SQL Smoke Tests (AG4-007)**: Expanded `supabase/tests/rls_and_ledger_smoke.sql` to explicitly assert that Anonymous, Customer A, and Founder AAL1 see 0 rows from raw `rate_options`, while Founder AAL2 has full access.
- **Mode C E2E Script Hardening (AG4-006)**: Added explicit assertions on every critical RPC result and completed full second paid subscription renewal cycle (+30 days period extension, duplicate activation rejection, and partial refund underfunding reconciliation).
- **Staging & Hosting Infrastructure Audit (AG4-009, AG4-010)**: Audited Supabase project `qovpnxibcdwfqltvbsgq` and documented Vercel Pro team (`db-x-codex`) migration runbook for commercial TOS compliance.
- **AG-04 Documentation Suite (AG4-011..015)**: Authored `AG04_RELEASE_REPORT.md`, `AG04_FINDINGS_RESOLUTION.md`, `AG04_ACCEPTANCE_MATRIX.md`, `AG04_TEST_EVIDENCE.md`, `AG04_HOSTED_INFRASTRUCTURE_REPORT.md`, `AG04_EXECUTION_TRACKER.md`.

---

## [AG-03 — Complete MVP Implementation & Projection Architecture] (2026-11-30)
- **Forward-Only Migration `0011_published_rate_options_projection.sql`**: Created `published_rate_options` projection table and synchronization trigger, sealing raw `rate_options` behind Founder AAL2 RLS.
- **Complete MVP Feature Set**: Audited and confirmed all 55 Essential MVP requirements.
- **CI Pipeline Green**: All 3 jobs passed in GitHub Actions run `46376276765`.

---

## [AG-02 — Staging Readiness & View Security Invoker] (2026-11-30)
- **Forward-Only Migration `0010_view_security_invoker.sql`**: Configured `security_invoker = true` on PostgreSQL views to satisfy Supabase security linter 0010.
- **Edge Functions CORS & Vary Header Fix**: Ensured standard Vary headers for cross-origin staging calls.

---
Built forward-only on top of CIO-reviewed commit `3d58228df8375f0c7addea8a0d8285af925ae56f`.

### Fixed
- **CI Database Integration Smoke Failure (`C7.0` / `C7-001`)**: Resolved `psql:supabase/tests/rls_and_ledger_smoke.sql:119: ERROR: permission denied for table rate_options` without weakening Migration `0007`; kept negative test asserting `insufficient_privilege`, dynamically captured live `price_version` via `set_config`, and added static regression guard in `sqlMigrations.test.ts`.
- **Latent `anon` RLS Policy Defect (`C7-008`)**: Split `services_public_read` and `policy_versions_public_read` in Migration `0009` so `anon` never evaluates revoked `msit_is_founder_aal2()`.
- **Edge Function Error Status Mapping (`C7-012`)**: Updated `supabase/functions/catalog-import/index.ts` so `VALIDATION:` maps to HTTP `400` and `FORBIDDEN:` maps to HTTP `403` instead of `500`.

### Added
- **Forward-Only Migrations (`supabase/migrations/`)**:
  - `0008_atomic_idempotency_pricing_allocations.sql`: Atomic advisory-lock idempotency (`msit_acquire_idempotency` with `pg_advisory_xact_lock` + `FOR UPDATE`), consistent payment lock ordering (`orders -> payment_submissions`), deterministic `FOR SHARE` pricing snapshot locking, bidirectional alias + two-package + package-addon overlap guards, `migration_conflict_reports` backfill collision tracking, `subscription_cycle_allocations`, refund underfunding reconciliation (`UNDERFUNDED_REVIEW` + `rpc_admin_reconcile_subscription_entitlement`), and explicit renewal policy consent (`p_policy_accepted`, `p_policy_version`).
  - `0009_rls_storage_and_receiver_hardening.sql`: Clean `anon` vs founder RLS split, `msit_is_storage_object_referenced` + hardened `storage_owner_delete_own_orphan`, `msit_storage_object_exists` enforcement on payment proofs / deliveries / QRs, immutable `payment_method_secret_history`, and provider-appropriate `msit_validate_payment_receiver_format`.
- **Real Integration, Concurrency & Edge Suites**:
  - `supabase/config.toml` (sanitized local Supabase config with Auth, Storage & Edge Runtime enabled).
  - `scripts/db-concurrency-test.ts`, `scripts/edge-runtime-test.ts`, and fail-closed Mode C `scripts/e2e-integration.ts`.
  - `src/domain/commercialFixtures.ts` shared commercial pricing/conflict test vectors (`26/26` unit/static SQL tests passing).
- **C7 Release & Founder Documentation**: `docs/ACCEPTANCE_TRACEABILITY.md`, `docs/C7_SOURCE_AUDIT.md`, `docs/C7_ACCEPTANCE_MATRIX.md`, `docs/C7_QA_EVIDENCE.md`, `docs/FOUNDER_SETUP_GUIDE.md`, `docs/FOUNDER_OPERATIONS_GUIDE.md`.

### Changed & Optimized
- **Frontend Bundle & Route Splitting (`C7-013`)**: Lazy-loaded secondary public and commerce routes in `src/App.tsx` (keeping `HomePage` eager for LCP) and added Rolldown vendor chunk splitting in `vite.config.ts` (`vendor-react`, `vendor-supabase`, `vendor-motion`, `vendor-icons`, `vendor-three`), reducing app entry chunk `dist/assets/index-*.js` from `1,230 KB` raw (`323 KB` gzip) to **`79.52 KB` raw (`14.97 KB` gzip)** with zero chunk-size warnings.
- **UI & Repository Parity**: Updated `SubscriptionsPage`, `AdminSubscriptionsPage`, `RealRepository`, `MockRepository`, and `IRepository` with explicit renewal consent + `FIXED_30_DAYS` disclosure, `UNDERFUNDED_REVIEW` reconciliation actions, and provider-appropriate receiver validation.
- **CI Workflow Upgrade (`.github/workflows/ci.yml`)**: Enabled Storage & Edge Runtime in `db-integration`, added repeated `seed.sql` check, added live upgrade-path test (`0001–0005 -> 0006–0009`), wired `test:db:concurrency` & `test:edge`, and enabled browser E2E artifact uploads.

---

## [C6 — Release Candidate Hardening] (2026-11-30)
Built forward-only on top of CIO-reviewed baseline commit `97a0afebb60d662da89ea68fa84a71c336b89b56`.

### Added
- **Forward-Only Migrations (`supabase/migrations/`)**: `0006_commerce_financial_hardening.sql` and `0007_rls_privileges_and_storage_hardening.sql`.
- **Automated Tests & Real Browser E2E**: `src/domain/sqlMigrations.test.ts` and `scripts/e2e-verify.ts`.
- **C6 Release Documentation**: `docs/C6_SOURCE_AUDIT.md`, `docs/C6_ACCEPTANCE_MATRIX.md`, `docs/FOUNDER_LAUNCH_CHECKLIST.md`, `docs/KNOWN_LIMITATIONS.md`.

---

## [FE-02 -> BE-01] (Baseline `d15cc67258eab97d7273c2f37714b5b334544958`)
- Initial Supabase migrations `0001`–`0005`, Edge Functions, canonical importer CLI, `RealRepository` fail-closed implementation, and core React/Vite/PWA frontend.
