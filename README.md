# MeticulouSaaS IT — C7 Hardened Staging Candidate

**Release Classification:** `HOLD — LIVE STAGING VALIDATION BLOCKED` *(Code, Unit, Static SQL, Fail-Closed Build & Headless Chromium Browser E2E verified; Live PostgreSQL/Storage/Edge/Staging execution & Git push pending outside this container)*  
**Latest CIO-Reviewed Commit:** `3d58228df8375f0c7addea8a0d8285af925ae56f`  
**Tagline:** *Every Digital Need. One Intelligent Solution.* · **Signature:** *Powered by Synthetic Intelligence*

## Overview
Bilingual (`bn` primary + `en` toggle) Progressive Web Application implementing the MeticulouSaaS IT Neo-Renaissance Futurism design system, 7-department / 39-service marketplace, interactive configurator, LaunchSite local brand customizer, cart & manual payment workflows, tenant-isolated customer workspace, single-founder AAL2 admin command center, and hardened Supabase PostgreSQL (`0001–0009`) + Auth + RLS + Private Storage + Edge Functions backend.

### C7 Hardening Highlights
- **CI Database Smoke Fix (`C7.0`)**: Resolved `rls_and_ledger_smoke.sql:119` permission error without weakening Migration `0007`; preserved negative privilege check and added static regression guard.
- **Forward-Only Migrations (`0008` & `0009`)**:
  - Atomic advisory-lock idempotency (`msit_acquire_idempotency` with `pg_advisory_xact_lock` + `FOR UPDATE`), deadlock-free lock ordering (`orders -> payment_submissions`), deterministic `FOR SHARE` pricing snapshot locks, bidirectional alias + two-package + package-addon overlap guards, `migration_conflict_reports` collision logging, `subscription_cycle_allocations`, refund underfunding reconciliation (`UNDERFUNDED_REVIEW` + `rpc_admin_reconcile_subscription_entitlement`), and explicit renewal policy consent.
  - Clean `anon` vs founder RLS split, true orphan-only storage deletion (`msit_is_storage_object_referenced`), storage object existence checks (`msit_storage_object_exists`), immutable `payment_method_secret_history`, and provider-appropriate receiver validation (`msit_validate_payment_receiver_format`).
- **Frontend Performance Pass**: Lazy-loaded secondary routes + Rolldown vendor code splitting reduced initial app entry chunk `dist/assets/index-*.js` from `1,230 KB` raw (`323 KB` gzip) to **`79.52 KB` raw (`14.97 KB` gzip)** with zero build warnings.
- **Live Integration & CI Tooling**: Added `supabase/config.toml`, `scripts/db-concurrency-test.ts`, `scripts/edge-runtime-test.ts`, fail-closed Mode C `scripts/e2e-integration.ts`, and upgraded `.github/workflows/ci.yml` (fresh + upgrade `0001–0005 -> 0006–0009` migrations, Storage + Edge Runtime, concurrency, Edge tests, E2E artifacts).

### Commercial & Security Boundaries
- Official emblem (`MSIT-LOGO-001`) preserved unmodified at `/public/brand/MeticulousSaaS__Infinity_Globe_Emblem_86578265.png` (`SHA-256: 865782657a4a444ad90a9827aed36daa0103a721308123c8c5bee47ea1db0862`).
- All **145 canonical source rate rows** (`67` core + `54` add-ons + `14` solutions + `10` plans across `9` families; `141` `PRE_RELEASE`, `4` `PILOT_GATE`) remain `active: false` and `price_minor: null` until explicit founder approval.
- All 5 manual payment rails remain disabled until configured by the founder under AAL2 MFA with provider-format validation and explicit commercial terms confirmation.

## Setup, Commands & Verification

```bash
# 1. Install dependencies from frozen bun.lock (Bun 1.4.4 / Node.js v22.23.5)
bun install --frozen-lockfile

# 2. Validate typecheck, 26 unit/SQL tests, and canonical catalog dry-run
npm run typecheck
npm test
npm run import:catalog -- --dry-run

# 3. Build & verify fail-closed production bundle (VITE_DEMO_MODE=false)
VITE_DEMO_MODE=false npm run build
VITE_DEMO_MODE=false npm run verify:assets

# 4. Run real browser E2E verification (Mode A/B)
BASE_URL=http://127.0.0.1:3000 npm run test:e2e

# 5. Live Supabase staging / local integration verification (requires Supabase CLI / Staging env)
supabase db push
psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -f supabase/seed.sql
psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -c "SET msit.allow_smoke_test = 'true';" -f supabase/tests/rls_and_ledger_smoke.sql
npm run test:db:concurrency
npm run test:edge
npm run test:e2e:integration
```

## Documentation Index
- `docs/ACCEPTANCE_TRACEABILITY.md` — Cross-directive traceability (`C6 CIO-001..016` & `RC01..30` -> `C7 C7-001..014` & `C7-G01..G30`)
- `docs/C7_SOURCE_AUDIT.md` — Root cause analysis of CI run `46338074968` & `C7-001..C7-014` remediation ledger
- `docs/C7_ACCEPTANCE_MATRIX.md` — `C7-G01..C7-G30` release gate matrix (strict 10-status taxonomy)
- `docs/C7_QA_EVIDENCE.md` — Executed command logs, before/after bundle sizes, lab Chromium timings & blocked checks
- `docs/FOUNDER_SETUP_GUIDE.md` — 15-step beginner-friendly staging & commercial launch setup guide
- `docs/FOUNDER_OPERATIONS_GUIDE.md` — Daily founder operating manual (payments, refunds, underfunded plans, deliveries, receivers)
- `docs/RELEASE_READINESS.md` — Honest release classification (`HOLD — LIVE STAGING VALIDATION BLOCKED`)
- `docs/KNOWN_LIMITATIONS.md` — Container blockers, `bun audit` notes & constitutional boundaries
- `docs/DB_SCHEMA.md` · `docs/API_CONTRACT.md` · `docs/SECURITY_MODEL.md` · `docs/DEPLOYMENT_RUNBOOK.md` · `docs/CHANGELOG.md`
