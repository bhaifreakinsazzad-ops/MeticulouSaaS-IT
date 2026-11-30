# AG-01 Source Audit — MeticulouSaaS IT

## 1. Workstation & Repository State
- **OS:** Microsoft Windows 11 Pro 10.0.26300 (AMD64), 7.72 GB RAM, 142.96 GB free on `E:`.
- **Installed Tools:** `git 2.55.0.windows.3`, `node v22.14.0`, `npm 10.9.2`, `vercel 68.0.0` (logged in as `whole9yards`).
- **Missing Local Tools:** `bun`, `docker`, `supabase` CLI, `psql`, `gh`, `wsl` (system software not installed without founder approval; live disposable PostgreSQL + Storage + Edge Runtime + Playwright E2E run in GitHub Actions `ubuntu-latest` CI).
- **Initial Workspace Anomaly:** Local folder was an extracted pre-C7 archive without `.git`, plus founder-created `.vercel/project.json` and `.env.local`. Git was initialized non-destructively against `origin/main` (`a6bdc58ed0dd362604d81066c4110f67f9bb48c5`) and branched to `feat/ag01-local-integration-deployment` with `.vercel/` and `.env.local` preserved and gitignored.

## 2. Defects Identified & Fixed in AG-01
1. **CI Failure on `a6bdc58ed0` (`src/domain/sqlMigrations.test.ts:118`):** `supabase/tests/rls_and_ledger_smoke.sql` had been reduced to a 78-line stub missing executable assertions for `DUPLICATE_REFERENCE`, `PARTIALLY_REFUNDED`, `rpc_request_subscription_renewal`, `UNDERFUNDED_REVIEW`, `rpc_admin_reconcile_subscription_entitlement(uuid, text, text)`, and `payment_method_secret_history`. Rebuilt with full transactional SQL assertions (`BEGIN; ... ROLLBACK;`) using real seeded IDs (`P01-PRESENCE`, `bkash`).
2. **`verify:assets` JWT leak on `.env.local` builds (`src/data/supabaseClient.ts`):** Dynamic `(import.meta).env[key]` caused Vite to inline all `VITE_*` variables from `.env.local` (including `VITE_PUBLIC_SUPABASE_ANON_KEY`) into `dist/assets/StateViews-*.js`. Replaced with static `import.meta.env?.VITE_*` property reads.
3. **Schema mismatches in `scripts/db-concurrency-test.ts`:** Referenced non-existent `payment_methods` table (actual: `payment_method_configs`) and `instructions_en`/`instructions_bn` columns (actual: `destination_instructions_en`/`destination_instructions_bn`), and lacked a non-local URL safety guard (`ALLOW_DESTRUCTIVE_TEST_DB=true`). Fixed all three.
4. **Unauthenticated checkout Bangla copy (`src/i18n/dictionary.ts`):** Updated `checkout.signInRequiredDesc` to reference the customer's account rather than "demo customer account" in production mode.
5. **Missing `vercel.json`:** Created `vercel.json` with Vite SPA rewrites, immutable `/assets/*` caching, `no-store` for `/sw.js`, and strict CSP/security headers.
6. **Vercel Commercial Eligibility & Env Mismatch:** Linked project `meticulousaas` (`prj_9dv3qvjUtCoG1Azpaq1yTO43Luz0`) is under `w9h-engineering` (`hobby` plan — ineligible for commercial use), whereas founder also owns `db-x-codex` (`pro` plan). Additionally, Vercel env vars use `VITE_PUBLIC_SUPABASE_*` instead of `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`, and `VITE_DEMO_MODE=false` is not yet set on Preview/Production.
