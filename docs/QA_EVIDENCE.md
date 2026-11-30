# QA Evidence — MeticulouSaaS IT (Work Order C6)

## 1. Execution Environment & Toolchain
- **OS**: Linux container (`/app/applet`)
- **Node.js / npm / Bun**: `v22.23.5` / `npm 10.9.9` / `bun 1.4.4` (using frozen `bun.lock`)
- **Browser Automation**: Pre-installed `playwright-cli` `0.1.22` + headless Chromium (`/ms-playwright`)
- **CIO-Reviewed Baseline Commit**: `97a0afebb60d662da89ea68fa84a71c336b89b56` (`bhaifreakinsazzad-ops/MeticulouSaaS-IT`)
- **Official Emblem (`MSIT-LOGO-001`) SHA-256**: `865782657a4a444ad90a9827aed36daa0103a721308123c8c5bee47ea1db0862` (`/public/brand/MeticulousSaaS__Infinity_Globe_Emblem_86578265.png`)

## 2. Executed Automated Checks & Recorded Results (PASS)

| Check | Command | Exit | Key Observed Evidence |
| :--- | :--- | :---: | :--- |
| TypeScript Strict Typecheck | `npm run typecheck` (`tsc --noEmit`) | `0` | Zero compiler errors across `src/` & `scripts/` |
| Expanded Unit, Repository & Static SQL Suite | `npm test` (`npx tsx --test src/domain/pricing.test.ts src/domain/catalog.test.ts src/domain/sqlMigrations.test.ts src/data/mockRepository.test.ts src/data/realRepository.test.ts`) | `0` | **22 / 22 tests passed**, 0 failed |
| Canonical Catalog Dry-Run | `npm run import:catalog -- --dry-run` | `0` | `7` departments, `39` services, `67` core, `54` add-ons, `14` solutions, `10` plan tiers (`9` families) = `145` unique; `0` active; `0` non-null prices |
| Fail-Closed Production Build | `VITE_DEMO_MODE=false npm run build` | `0` | `2204` modules transformed; `dist/manifest.webmanifest`, `dist/sw.js`, `27` precache entries; `mockRepository` & `demoFixtures` eliminated |
| Asset, Emblem & Hygiene Verification | `VITE_DEMO_MODE=false npm run verify:assets` | `0` | Emblem SHA-256 verified; `dev-dist/` absent; zero secrets, demo fixtures, sourcemaps, or internal docs in `public/` or `dist/` |
| Real Browser E2E — Fail-Closed Production Server | `BASE_URL=http://127.0.0.1:3000 npm run test:e2e` | `0` | **12 / 12 checks passed**: `360x800`, `390x844`, `768x1024`, `1440x900` (`0px` overflow), emblem loaded, `bn`/`en` & `dark`/`light` toggles, public routes, fail-closed `/login`, `0` console errors |
| Real Browser E2E — Interactive Demo Preview | `VITE_DEMO_MODE=true` on `:4173` + `npm run test:e2e` | `0` | **15 / 15 checks passed**: all public/responsive checks + Customer RBAC `/admin` block, Customer Workspace (`/app/orders`, `/app/subscriptions`, `/app/support`), Founder Dashboard (Gross/Refunded/Net metrics), `/admin/payments`, `/admin/deliveries`, `/admin/prices`, `/admin/settings`, `0` console errors |

### Visual Inspection Critique & Polish Applied
Screenshots captured via `playwright-cli` (`e2e-home-desktop.png`, `e2e-home-mobile-390.png`, `e2e-services-detail.png`, `e2e-customer-workspace.png`, `e2e-admin-dashboard.png`, `e2e-admin-settings.png`) were visually inspected:
1. **Mobile Hero Contrast Polish**: Reduced `HeroOrbitalScene` canvas opacity below `lg` (`opacity-35 lg:opacity-90`) in `HomePage.tsx` so narrow-screen (`360px`/`390px`) hero copy and stats stay crisp.
2. **Truthful Backend Mode Badge**: Updated `TopNav.tsx` so unconfigured production mode displays `Catalog Mode` / `ক্যাটালগ মোড` rather than `Live`.

## 3. Environment-Blocked Checks (Truthful Disclosure)

| Check | Status | Exact Blocker in Container | Remediation Path |
| :--- | :---: | :--- | :--- |
| Git Branching & Live Diff (`feat/c6-release-hardening`) | **BLOCKED** | `.git` directory absent in workspace container (`git status` exit 128) | Apply to Git clone of `bhaifreakinsazzad-ops/MeticulouSaaS-IT` and push PR |
| Live PostgreSQL Migrations (`0001–0007`) & `rls_and_ledger_smoke.sql` | **BLOCKED** | `supabase` CLI and `psql` absent in container | Run `.github/workflows/ci.yml` (`db-integration` job) or staging `supabase db push` + `psql -c "SET msit.allow_smoke_test = 'true';" -f supabase/tests/rls_and_ledger_smoke.sql` |
| Live Supabase Staging Auth/MFA, Edge Function Deploy & Signed URL E2E | **BLOCKED** | No founder-provisioned Supabase staging credentials in environment | Follow `docs/FOUNDER_LAUNCH_CHECKLIST.md` & `docs/DEPLOYMENT_RUNBOOK.md` |
