# QA Evidence — MeticulouSaaS IT (FE-02 -> BE-01)

## 1. Execution Environment & Baseline
- **OS**: Linux container (`/app/applet`)
- **Node.js / npm**: `v22.23.5` / `npm 10.9.9`
- **Reviewed Baseline Commit**: `d15cc67258eab97d7273c2f37714b5b334544958` (`bhaifreakinsazzad-ops/MeticulouSaaS-IT`)
- **Canonical Catalog Source SHA-256**: `0c78ff78973325f01e1f79b82577bf850f5c214cd950d6aaf0914a499c2bbce0`
- **Official Emblem (`MSIT-LOGO-001`) SHA-256**: `865782657a4a444ad90a9827aed36daa0103a721308123c8c5bee47ea1db0862` (`/public/brand/MeticulousSaaS__Infinity_Globe_Emblem_86578265.png`)

## 2. Executed Checks & Recorded Results (Pass)

| Check | Command | Result | Key Evidence |
| :--- | :--- | :--- | :--- |
| TypeScript Typecheck | `npm run typecheck` (`tsc --noEmit`) | **PASS** (exit `0`) | Zero compiler errors across `src/` & `scripts/` |
| Unit & Repository Suite | `npm test` (`npx tsx --test src/domain/pricing.test.ts src/domain/catalog.test.ts src/data/mockRepository.test.ts src/data/realRepository.test.ts`) | **PASS** (exit `0`) | **16 / 16 tests passed**, 0 failed |
| Catalog Import Dry-Run | `npm run import:catalog -- --dry-run` | **PASS** (exit `0`) | Verified SHA-256, counts `7/39/67/54/14/10/9` = `145` unique, `0` active, `0` non-null prices |
| Deterministic Seed Emission | `npx tsx scripts/import-catalog.ts --emit-sql supabase/seed.sql --dry-run` | **PASS** (exit `0`) | Generated idempotent `supabase/seed.sql` (501 lines) |
| Production Bundle (`VITE_DEMO_MODE=false`) | `VITE_DEMO_MODE=false npm run build && VITE_DEMO_MODE=false npm run verify:assets` | **PASS** (exit `0`) | 2204 modules compiled; `mockRepository` & `demoFixtures` dead-code-eliminated from `dist/`; 27 PWA precache entries; zero secrets, demo credentials, sourcemaps, or internal candidate metadata |
| Demo Bundle (`VITE_DEMO_MODE=true`) | `VITE_DEMO_MODE=true npm run build && VITE_DEMO_MODE=true npm run verify:assets` | **PASS** (exit `0`) | 2206 modules compiled; includes `mockRepository`; 29 PWA precache entries; asset scan clean |

### Unit Test Breakdown (`16 / 16` Passing)
- `src/domain/pricing.test.ts`: Server-authoritative discount/tax/external-cost stripping, stale add-on/parent mismatch detection, zero-payable included-only rejection, `parseDecimalBDTToMinor`, `sanitizeRedirectPath`, and `validatePrivateUploadFile` (executable `.svg`/`.html`/`.js` rejection & size limits).
- `src/domain/catalog.test.ts`: Canonical department/service/rate/addon/solution/plan counts (`7/39/67/54/14/10/9`), 145 unique source rows, zero `active` rows, zero non-null prices, zero internal metadata leakage.
- `src/data/mockRepository.test.ts`: Full commercial workflow including partial payment, duplicate normalized reference rejection (`DUPLICATE_REFERENCE`), atomic refund ledger reversal, quote lifecycle, bounded delivery revision `CONFLICT`, subscription payment gating, and offline mutation guard.
- `src/data/realRepository.test.ts`: Unconfigured `PUBLIC_CATALOG` discovery fallback, fail-closed `NOT_CONFIGURED` errors on `listDemoRates`, `demoSignIn`, and all mutations, plus `getAuthCapabilities()` truthful defaults.

## 3. Environment-Blocked / Not Run Checks (Truthful Disclosure)

| Check | Status | Exact Blocker in Container | Required Action Before Staging Signoff |
| :--- | :--- | :--- | :--- |
| Git Branch, Commit SHA & Secret History Scan | **BLOCKED** | `/app/applet/.git` directory does not exist in container | Initialize/attach remote repo, create `feat/fe02-be01-mvp`, commit, and scan history |
| Live Supabase Migrations & Seed (`supabase db push`, `psql -f supabase/seed.sql`) | **BLOCKED** | `supabase` CLI, `psql`, and remote Supabase credentials unavailable in container | Run against free-tier staging Supabase project per `docs/DEPLOYMENT_RUNBOOK.md` |
| Live PostgreSQL RLS & Ledger Smoke (`supabase/tests/rls_and_ledger_smoke.sql`) | **BLOCKED** | No live PostgreSQL/`psql` instance in container | Execute `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_and_ledger_smoke.sql` |
| Headless Browser E2E & Responsive Screenshots (`360/390/768/1440`, `bn/en`, `dark/light`) | **NOT_RUN** | Playwright package and Chromium binary not installed in container | Install Playwright Chromium on runner (`npm run test:e2e`) and capture viewport screenshots against staging URL |
| Live End-to-End Staging Transaction (Signup -> Order -> Proof -> Founder AAL2 Verify -> Receipt -> Signed Download) | **BLOCKED** | Dependent on live staging Supabase + founder TOTP enrollment | Execute manually on deployed staging MVP before commercial activation |
