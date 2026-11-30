# AG-01 Test Evidence — MeticulouSaaS IT

## 1. Local Baseline Verification (Workstation: Windows 11 Pro AMD64, Node v22.14.0, npm 10.9.2)
- `npm run typecheck` (`tsc --noEmit`): **PASS** (exit `0`)
- `npm test`: **PASS** (`26/26` subtests passed, `0` failed, exit `0`)
- `npm run import:catalog -- --dry-run`: **PASS** (`7` departments, `39` services, `67` core rates, `54` addons, `14` solutions, `10` plan tiers, `9` plan families, `145` unique rates, `0` active, `0` non-null prices, exit `0`)
- `$env:VITE_DEMO_MODE="false"; npm run build`: **PASS** (built in `762ms`, PWA precache `41` entries, `dist/assets/index-*.js` = `54.80 kB` raw / `12.43 kB` gzip, exit `0`)
- `npm run verify:assets`: **PASS** (emblem SHA-256 `865782657a4a444ad90a9827aed36daa0103a721308123c8c5bee47ea1db0862` verified, `dev-dist/` absent, `dist/` clean of secrets/demo leaks, exit `0`)

## 2. Local Browser Verification (`VITE_DEMO_MODE=false` at `http://127.0.0.1:4173/`)
- **Desktop (`1440x900`):** HTTP 200, `0` console errors, `0` failed requests, emblem loaded (`290.12 x 290.12 px` in hero), `0` horizontal overflow.
- **Theme & Localization:** Dark <-> Light theme toggle and Bangla (`bn`) <-> English (`en`) toggle verified live.
- **Mobile (`390x844`):** `0` horizontal overflow, responsive navigation menu rendered.
- **Routes:** `/services` (7 departments, 39 service families), `/login` (fail-closed `NOT_CONFIGURED` alert, 0 demo buttons), `/checkout` (sign-in redirect gate), `/manifest.webmanifest` (HTTP 200, valid JSON).

## 3. GitHub Actions CI Evidence (`feat/ag01-local-integration-deployment`)
- **Run ID:** `46349947817` (`https://github.com/bhaifreakinsazzad-ops/MeticulouSaaS-IT/actions/runs/46349947817`)
- **Tested Commit:** `506d1ffb1749bcc77bde3df52b442011aeb9bfd0`
- **Job 1 — `Typecheck, Unit Tests, Catalog Dry-Run & Fail-Closed Build`:** **PASS (`success`)** (`bun install --frozen-lockfile`, `typecheck`, `26/26` unit/SQL tests, catalog dry-run, `VITE_DEMO_MODE=false` build, `verify:assets`).
- **Job 3 — `Real Browser E2E, Performance, Accessibility, Responsive Layout & PWA Verification`:** **PASS (`success`)** (`npm run test:e2e` on headless Chromium).
- **Job 2 — `Disposable PostgreSQL Fresh + Upgrade Migrations, Smoke, Concurrency & Edge Runtime`:** **FAIL (`failure` on Step 13)**
  - Steps 1–12 (**PASS**): `supabase start`, live upgrade path (`0001–0005` + `seed.sql` -> `0006–0009` + `rls_and_ledger_smoke.sql`), fresh `supabase db reset` (`0001–0009`), repeated `seed.sql` idempotency, transactional `rls_and_ledger_smoke.sql`, and multi-connection PostgreSQL concurrency (`npm run test:db:concurrency`).
  - Step 13 (**FAIL**): `Serve & verify live Edge Functions (catalog-import & private-file-access)`. Unauthenticated GitHub API returns `403` on job logs, so founder/admin log inspection of Step 13 is required.
