# Acceptance & Findings Traceability Ledger (`C6` -> `C7`) — MeticulouSaaS IT

**Directive Reference:** Official CIO Master Execution Directive v3.0 (Work Order `C6`) -> v4.0 (Work Order `C7`)  
**CIO-Reviewed Commits:** `97a0afebb60d662da89ea68fa84a71c336b89b56` (`C5/FE-02`) -> `3d58228df8375f0c7addea8a0d8285af925ae56f` (`C6`) -> Work Order `C7`  
**Audit Date:** 2026-11-30  

> **Strict Evidence Taxonomy (10 Categories):**  
> `IMPLEMENTED` · `STATIC_VERIFIED` · `UNIT_VERIFIED` · `DEMO_VERIFIED` · `DB_VERIFIED` · `INTEGRATION_VERIFIED` · `STAGING_VERIFIED` · `FAIL` · `BLOCKED` · `NOT_RUN`

---

## 1. Cross-Directive Traceability (`C6 CIO-001..CIO-016` -> `C7 C7-001..C7-014`)

| C6 ID | C6 Scope & Artifacts | C7 Evolution / Follow-Up Finding | C7 Artifacts Added / Updated | Current Evidence Status |
| :--- | :--- | :--- | :--- | :--- |
| `CIO-001` | Pricing & cart integrity (`0006`, `src/domain/pricing.ts`) | `C7-004` (Pricing snapshot `FOR SHARE` row locking, bidirectional alias tracking `COALESCE(alias_of, id)`, two-package & package+addon overlap, `MAX_ADDONS_PER_ITEM=25`, `MAX_TOTAL_LINES=100`, `SAFE_COMMERCIAL_MAX_MINOR` overflow guard, shared TS/SQL fixtures) | `0008_atomic_idempotency_pricing_allocations.sql`, `src/domain/pricing.ts`, `src/domain/commercialFixtures.ts`, `src/domain/pricing.test.ts` | `UNIT_VERIFIED` / `STATIC_VERIFIED` (`DB_VERIFIED` **BLOCKED** in container) |
| `CIO-002` | Monotonic `price_version` sequence (`rate_version_seq` in `0006`) | `C7-001` (CI smoke test failure at line 119 where direct `UPDATE public.rate_options` ran under `authenticated`; fixed without weakening `0007`, dynamic `price_version` capture via `set_config`) | `supabase/tests/rls_and_ledger_smoke.sql`, `src/domain/sqlMigrations.test.ts` | `UNIT_VERIFIED` / `STATIC_VERIFIED` (`DB_VERIFIED` **BLOCKED** in container) |
| `CIO-003` | Scoped `idempotency_records` (`0006`) | `C7-002` (Atomic transaction-scoped `pg_advisory_xact_lock` + `SELECT ... FOR UPDATE` in `msit_acquire_idempotency` eliminating TOCTOU double-submit race; multi-connection concurrency test) | `0008_atomic_idempotency_pricing_allocations.sql`, `scripts/db-concurrency-test.ts` | `UNIT_VERIFIED` / `STATIC_VERIFIED` (`DB_VERIFIED` **BLOCKED** in container) |
| `CIO-004` | Method-aware normalization & permanent `verified_payment_references` (`0006`) | `C7-005` (Non-silent historical collision detection & reporting table `migration_conflict_reports` during backfill; consistent lock order `orders -> payment_submissions` in `rpc_admin_reject_payment` / `verify` / `refund` under `C7-003`) | `0008_atomic_idempotency_pricing_allocations.sql`, `scripts/db-concurrency-test.ts` | `UNIT_VERIFIED` / `STATIC_VERIFIED` (`DB_VERIFIED` **BLOCKED** in container) |
| `CIO-005` | Partial refunds (`PARTIALLY_REFUNDED`), overpayment tracking, Gross/Refunded/Net metrics (`0006`, `AdminDashboard.tsx`) | `C7-006` (Partial refund reconciliation with `subscription_cycle_allocations`: reverts underfunded `PAID_READY` cycles to `PENDING_PAYMENT`, flags underfunded `ACTIVE` subscriptions to `UNDERFUNDED_REVIEW`, adds `rpc_admin_reconcile_subscription_entitlement`) | `0008_atomic_idempotency_pricing_allocations.sql`, `src/domain/types.ts`, `src/data/realRepository.ts`, `src/data/mockRepository.ts`, `src/pages/app/WorkspaceOpsPages.tsx`, `src/pages/admin/AdminOperationsPages.tsx` | `UNIT_VERIFIED` / `DEMO_VERIFIED` / `STATIC_VERIFIED` (`DB_VERIFIED` **BLOCKED**) |
| `CIO-006` | Quote acceptance consent & offer versioning (`0006`, `QuoteNewPage.tsx`) | `C7-002` + `C7-007` (Upgraded `rpc_accept_quote` to atomic `msit_acquire_idempotency`; extended explicit `policy_accepted` + `policy_version` consent requirement to `rpc_request_subscription_renewal`) | `0008_atomic_idempotency_pricing_allocations.sql`, `src/data/repository.ts`, `src/pages/app/WorkspaceOpsPages.tsx` | `UNIT_VERIFIED` / `STATIC_VERIFIED` (`DB_VERIFIED` **BLOCKED**) |
| `CIO-007` | Subscription billing cycles & paid renewal orders (`0006`) | `C7-006` & `C7-007` (`subscription_cycle_allocations`, mixed one-time + recurring order allocation accounting, refund underfunding detection & founder reconciliation, explicit renewal policy consent + `FIXED_30_DAYS` disclosure) | `0008_atomic_idempotency_pricing_allocations.sql`, `src/pages/app/WorkspaceOpsPages.tsx`, `src/pages/admin/AdminOperationsPages.tsx`, `src/data/mockRepository.test.ts` | `UNIT_VERIFIED` / `STATIC_VERIFIED` (`DB_VERIFIED` **BLOCKED**) |
| `CIO-008` | Catalog import Edge Function (`dry_run`, base64url AAL2, `rpc_admin_apply_catalog_import`) | `C7-012` (Fixed HTTP status mapping so `VALIDATION:` returns `400` and `FORBIDDEN:` returns `403`, never `500`; added live HTTP Edge Function test suite `scripts/edge-runtime-test.ts`) | `supabase/functions/catalog-import/index.ts`, `scripts/edge-runtime-test.ts`, `src/domain/sqlMigrations.test.ts` | `STATIC_VERIFIED` (`INTEGRATION_VERIFIED` **BLOCKED** in container) |
| `CIO-009` | Delivery superseding & unpaid order transition blocks (`0006`) | `C7-010` (Added storage object existence verification `msit_storage_object_exists` + atomic idempotency to `rpc_admin_publish_delivery` & `rpc_submit_payment`) | `0009_rls_storage_and_receiver_hardening.sql`, `supabase/tests/rls_and_ledger_smoke.sql` | `STATIC_VERIFIED` (`DB_VERIFIED` **BLOCKED** in container) |
| `CIO-010` | Sealed `rate_options_public_view`, notification column guard, immutability triggers, `PUBLIC`/`anon` RPC revokes (`0007`) | `C7-008` (Fixed latent `anon` RLS defect from `0007`: split `services_public_read` & `policy_versions_public_read` into separate `anon, authenticated` and founder-only `authenticated` policies so `anon` never executes revoked `msit_is_founder_aal2()`) | `0009_rls_storage_and_receiver_hardening.sql`, `supabase/tests/rls_and_ledger_smoke.sql`, `src/domain/sqlMigrations.test.ts` | `STATIC_VERIFIED` (`DB_VERIFIED` **BLOCKED** in container) |
| `CIO-011` | Admin confirmation checkboxes, support inbox, 4-kind pricing tabs, truthful copy | `C7-006` & `C7-013` (Added subscription entitlement reconciliation controls in `AdminSubscriptionsPage`, `UNDERFUNDED_REVIEW` warnings, and bundle/route code splitting) | `src/pages/admin/AdminOperationsPages.tsx`, `src/App.tsx`, `vite.config.ts` | `UNIT_VERIFIED` / `DEMO_VERIFIED` |
| `CIO-012` | Protected `payment_method_secrets` & founder terms gate (`0006`) | `C7-011` (Added provider-appropriate receiver validation `msit_validate_payment_receiver_format` blocking `'1234'`/`'test'` placeholders, immutable `payment_method_secret_history` audit table, and validation parity in `MockRepository` + `rpc_admin_toggle_payment_method`) | `0009_rls_storage_and_receiver_hardening.sql`, `src/data/mockRepository.ts`, `src/data/mockRepository.test.ts` | `UNIT_VERIFIED` / `STATIC_VERIFIED` (`DB_VERIFIED` **BLOCKED**) |
| `CIO-013` | Private storage policies & `private-file-access` (`0007`) | `C7-009` & `C7-010` (Hardened `storage_owner_delete_own_orphan` with `NOT msit_is_storage_object_referenced(name)` + traversal check; verified object existence on payment proof submit & delivery publish) | `0009_rls_storage_and_receiver_hardening.sql`, `supabase/tests/rls_and_ledger_smoke.sql`, `scripts/edge-runtime-test.ts` | `STATIC_VERIFIED` (`DB_VERIFIED` / `INTEGRATION_VERIFIED` **BLOCKED**) |
| `CIO-014` | Repo hygiene (`dev-dist/` removed, pinned CI versions) | `C7-013` & `C7-014` (Added `supabase/config.toml`; upgraded `.github/workflows/ci.yml` to run Storage + Edge Runtime, fresh `0001–0009` install + repeated `seed.sql` + upgrade path `0001–0005 -> 0006–0009` + concurrency + Edge tests + CI artifact upload) | `supabase/config.toml`, `.github/workflows/ci.yml`, `package.json` | `STATIC_VERIFIED` (Live CI execution **BLOCKED** pending git push) |
| `CIO-015` | Smoke SQL guard & browser E2E (`scripts/e2e-verify.ts`) | `C7-001`, `C7-013`, `C7-014` (Fixed `rls_and_ledger_smoke.sql` CI failure; added `scripts/db-concurrency-test.ts`, `scripts/edge-runtime-test.ts`, fail-closed Mode C `scripts/e2e-integration.ts`, and lab perf/a11y assertions in `scripts/e2e-verify.ts`) | `supabase/tests/rls_and_ledger_smoke.sql`, `scripts/db-concurrency-test.ts`, `scripts/edge-runtime-test.ts`, `scripts/e2e-integration.ts`, `scripts/e2e-verify.ts` | `DEMO_VERIFIED` / `STATIC_VERIFIED` (`DB_VERIFIED` / `INTEGRATION_VERIFIED` **BLOCKED**) |
| `CIO-016` | Release docs, checklists & acceptance matrix | `C7-014` (Expanded full C7 doc suite: `ACCEPTANCE_TRACEABILITY.md`, `C7_SOURCE_AUDIT.md`, `C7_ACCEPTANCE_MATRIX.md`, `C7_QA_EVIDENCE.md`, `FOUNDER_SETUP_GUIDE.md`, `FOUNDER_OPERATIONS_GUIDE.md`, plus updates to existing docs) | `docs/*.md`, `README.md` | `IMPLEMENTED` / `STATIC_VERIFIED` |

---

## 2. C6 Gate (`RC01–RC30`) -> C7 Gate (`C7-G01–C7-G30`) Mapping

- `RC01` -> `C7-G01` (Git hygiene & PR workflow — **BLOCKED** in container due to missing `.git`)
- `RC02–RC03` -> `C7-G02` (Pinned toolchain, `bun.lock` integrity, repo hygiene, `bun audit` documented)
- `RC04–RC05` -> `C7-G03` (Emblem SHA-256 + `7/39/67/54/14/10/9` = `145` baseline with `0` active & `0` non-null prices)
- `RC06–RC07` -> `C7-G04` (`typecheck` + `26/26` unit/repository/static SQL tests)
- `RC08–RC09` -> `C7-G05` & `C7-G06` (Pricing snapshot `FOR SHARE` lock, bidirectional aliases, two-package/package-addon overlap, shared fixtures, monotonic `price_version`)
- `RC10` -> `C7-G07` (Atomic advisory-lock idempotency + multi-connection concurrency test)
- `RC11–RC12` -> `C7-G08` & `C7-G09` (Consistent lock ordering, permanent reference lock + backfill collision table, partial refund reconciliation)
- `RC13–RC14` -> `C7-G10` & `C7-G11` (Quote consent, explicit renewal policy consent + `FIXED_30_DAYS`, cycle allocations & `UNDERFUNDED_REVIEW` founder reconciliation)
- `RC15–RC16` -> `C7-G12` & `C7-G13` (Storage existence verification on proofs & deliveries, provider receiver validation + `payment_method_secret_history`)
- `RC17–RC18` -> `C7-G14` & `C7-G15` (Forward-only `0008` & `0009`, `0001–0007` immutable, `anon` RLS split, orphan-only storage delete)
- `RC19` -> `C7-G16` (Edge Functions HTTP `400`/`403` mapping + live Edge runtime test script)
- `RC20–RC21` -> `C7-G17` & `C7-G18` (Fail-closed `VITE_DEMO_MODE=false` build, bundle isolation, `RealRepository` fail-closed contract)
- `RC22–RC27` -> `C7-G19` through `C7-G24` (Frontend bundle/route splitting, lab perf/a11y, responsive `360/390/768/1440`, bilingual/theme, PWA `NetworkOnly`, Mode A + Mode B browser E2E)
- `RC28–RC29` -> `C7-G25` through `C7-G29` (Live PostgreSQL fresh + upgrade migration test, smoke SQL fix verification, multi-connection concurrency, live Edge Runtime, Mode C real integration E2E, live staging deployment)
- `RC30` -> `C7-G30` (Founder commercial approvals, real receiver setup, and final launch authorization)

---

## 3. Work Order Evolution Lineage (`C7` -> `AG-01` -> `AG-02` -> `AG-03` -> `AG-04`)

| Phase / Directive | Focus Area | Key Architectural & Implementation Milestones | Artifacts Produced / Hardened | Evidence Level |
|---|---|---|---|---|
| **C7 (Directive V4.0)** | Security & Idempotency Baseline | Migrations 0008–0009; atomic advisory locking; storage existence checks; partial refund `UNDERFUNDED_REVIEW` | `0008_*.sql`, `0009_*.sql`, `scripts/db-concurrency-test.ts`, `scripts/edge-runtime-test.ts` | `UNIT_VERIFIED`, `STATIC_VERIFIED` |
| **AG-01 (Directive V5.0)** | Antigravity Platform Takeover | Local workstation bringup; Git branch reconciliation; repo hygiene; initial Mode C browser automation | `src/data/mockRepository.ts`, `src/data/realRepository.ts`, `scripts/e2e-integration.ts` | `UNIT_VERIFIED`, `STATIC_VERIFIED` |
| **AG-02 (Directive V6.0)** | Staging Readiness & DB Fixes | Edge Runtime CORS/Vary header fix; Migration 0010 (`security_invoker = true` on views); CI pipeline hardening | `0010_view_security_invoker.sql`, `supabase/functions/catalog-import/index.ts`, `.github/workflows/ci.yml` | `CI_RUNNER`, `UNIT_VERIFIED` |
| **AG-03 (Directive V7.0)** | Complete MVP Implementation | Migration 0011 (sealed `rate_options` with `published_rate_options` projection); 55 Essential MVP features verified; CI green | `0011_published_rate_options_projection.sql`, `docs/AG03_*`, `src/domain/types.ts` | `CI_RUNNER`, `UNIT_VERIFIED`, `BROWSER_UI` |
| **AG-04 (Directive V8.0)** | Acceptance Traceability & Final Hardening | Verbatim MVP-01..55 & AG3-G01..35 restoration; image-only `PAYMENT_QR` validation; `adminListCatalogDrafts()`; Mode C cycle 2 +30d verification; Supabase/Vercel audit | `src/domain/validation.ts`, `src/data/repository.ts`, `docs/AG04_*`, `supabase/tests/rls_and_ledger_smoke.sql` | `UNIT_VERIFIED`, `STATIC_VERIFIED`, `CI_RUNNER` |

---

## 4. AG-04 Release Gate Alignment (`AG4-G01` to `AG4-G34`)

All 34 AG-04 technical and operational gates are formally audited in `docs/AG04_ACCEPTANCE_MATRIX.md`. The traceability lineage ensures zero orphaned findings, zero lost security guarantees, and strict forward-only database migration integrity.

---

## 5. R17 acceptance extension

| Gate | Evidence | Status before final CI |
|---|---|---|
| R17-UI-01 | Visible browser controls mutate disposable Supabase across order/payment/delivery/quote/support/subscription/refund paths | IMPLEMENTED / CI PENDING |
| R17-AUTH-01 | Customer admin denial; founder fresh AAL1 denial; TOTP invalid/expired/current and AAL2 elevation | IMPLEMENTED / CI PENDING |
| R17-QR-01 | PNG-only bounded decompression, digest registry, malformed/disguised payload rejection and replacement denial | UNIT_VERIFIED / CI PENDING |
| R17-REC-01 | Loopback-locked AES-256-GCM public-schema + private-object delete/restore/hash rehearsal | IMPLEMENTED / CI PENDING |
| R17-STG-01 | Protected hosted staging with separate/disposable backend | BLOCKED — FOUNDER HOST/COST DECISION |
| R17-UAT-01 | Actual 20-step founder acceptance | NOT RUN — PROTECTED STAGING REQUIRED |
| R17-COM-01 | 145-row approval worksheet, receiver/subscription decisions and unpublished policy draft | PREPARED / FOUNDER APPROVAL PENDING |
| R17-REL-01 | Merge, production promotion and commercial activation | BLOCKED — HOLD |
