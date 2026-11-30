# AG-02 Test Evidence — MeticulouSaaS IT

## 1. Local Verification (`feat/ag01-local-integration-deployment`)
- `npm run typecheck` (`tsc --noEmit`): **PASS** (exit `0`)
- `npm test`: **PASS** (`27/27` subtests passed, including test #27 JWT scanner regression, exit `0`)
- `npm run import:catalog -- --dry-run`: **PASS** (`7/39/67/54/14/10/9`, `145` unique rates, `0` active, `0` non-null prices, exit `0`)
- **Unconfigured Fail-Closed Build** (`VITE_DEMO_MODE=false` without `VITE_SUPABASE_*`) + `npm run verify:assets`: **PASS** (exit `0`)
- **Configured Non-Demo Build** (`VITE_DEMO_MODE=false` + synthetic `VITE_SUPABASE_URL` + synthetic `anon` JWT `VITE_SUPABASE_ANON_KEY`) + `npm run verify:assets`: **PASS** (exit `0`)

## 2. GitHub Actions CI Evidence
- **Run ID:** `46357863660` (`https://github.com/bhaifreakinsazzad-ops/MeticulouSaaS-IT/actions/runs/46357863660`)
- **Tested Commit:** `d249a14dbeb579927e81e31f69013eff975ff7ad`
- **Job 1 (`Typecheck, Unit Tests, Catalog Dry-Run & Fail-Closed Build`):** **PASS (`success`)** — includes both Unconfigured Fail-Closed Build and Configured Non-Demo Build + `verify:assets`.
- **Job 3 (`Real Browser E2E, Performance, Accessibility, Responsive Layout & PWA Verification`):** **PASS (`success`)**
- **Job 2 (`Disposable PostgreSQL Fresh + Upgrade Migrations, Smoke, Concurrency & Edge Runtime`):** **FAIL (`failure` at Step 13)**
  - Steps 1–12 (**PASS**): `supabase start`, live upgrade path (`0001–0005` + `seed.sql` -> `0006–0009` + `rls_and_ledger_smoke.sql`), fresh `supabase db reset` (`0001–0009`), repeated `seed.sql` idempotency, transactional `rls_and_ledger_smoke.sql`, and multi-connection PostgreSQL concurrency (`npm run test:db:concurrency`).
  - Step 13 (**FAIL**): `Serve & verify live Edge Functions (catalog-import & private-file-access)`. Unauthenticated GitHub API returns `403` on job logs; founder/admin log inspection is required.
  - Step 15 (`Run Mode C real transactional browser & backend E2E`): **NOT_RUN** (skipped due to Step 13 failure).
