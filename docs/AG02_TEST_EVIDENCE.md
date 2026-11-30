# AG-02 Test Evidence — MeticulouSaaS IT

## 1. Local Verification (`feat/ag01-local-integration-deployment`)
- `npm run typecheck` (`tsc --noEmit`): **PASS** (exit `0`, 0 errors)
- `npm test`: **PASS** (`28/28` subtests passed, including monotonic migration sequence 0001–0010, linter 0010 token verification, and JWT scanner regression, exit `0`)
- `npm run import:catalog -- --dry-run`: **PASS** (`7/39/67/54/14/10/9`, `145` unique rates, `0` active, `0` non-null prices, exit `0`)
- **Unconfigured Fail-Closed Build** (`VITE_DEMO_MODE=false` without `VITE_SUPABASE_*`) + `npm run verify:assets`: **PASS** (exit `0`, emblem SHA-256 verified: `865782657a4a444ad90a9827aed36daa0103a721308123c8c5bee47ea1db0862`, 0 leaks)
- **Configured Non-Demo Build** (`VITE_DEMO_MODE=false` + synthetic `VITE_SUPABASE_URL` + synthetic `anon` JWT `VITE_SUPABASE_ANON_KEY`) + `npm run verify:assets`: **PASS** (exit `0`)
- **Database Linter 0010 Resolution:** Forward-only migration `supabase/migrations/0010_security_invoker_views.sql` sets `security_invoker = true` on `content_settings_public_view`, `payment_methods_authorized_view`, and `rate_options_public_view`.

## 2. GitHub Actions CI Evidence
- **Previous Run ID:** `46357863660` (`https://github.com/bhaifreakinsazzad-ops/MeticulouSaaS-IT/actions/runs/46357863660`)
  - Tested Commit: `d249a14dbeb579927e81e31f69013eff975ff7ad`
  - Job 1 (`verify`): **PASS (`success`)**
  - Job 3 (`browser-e2e`): **PASS (`success`)**
  - Job 2 (`db-integration`): Failed at Step 13 (`edge-runtime-test.ts`) due to `Vary: Accept-Encoding, Origin` strict string comparison failure.
- **Root Cause & Correction:**
  - `goodOptions.headers.get('vary')` returned `'Accept-Encoding, Origin'` because Deno/Edge Runtime automatically appends `Accept-Encoding` during HTTP content negotiation.
  - Corrected `scripts/edge-runtime-test.ts` line 167 to parse RFC 7231 comma-separated tokens and assert that `origin` is included in `varyTokens`.
  - Restored full 569-line `scripts/edge-runtime-test.ts` suite with all PAYMENT_QR Tests A through I, PROOF, ASSET, and DELIVERY.
- **Latest Code Commit:** `fba0ecb` (pushed to `origin/feat/ag01-local-integration-deployment`).
