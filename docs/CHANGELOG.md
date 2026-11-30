# Changelog — MeticulouSaaS IT

## [C7 — Live Integration, Financial Integrity & Launch Readiness] (2026-11-30)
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
