# C7 QA & Verification Evidence Report — MeticulouSaaS IT

**Work Order:** C7 — Live Integration, Financial Integrity & Launch Readiness  
**Execution Date:** 2026-11-30  
**Environment:** Containerized Node `v22.23.5` · Bun `1.4.4` · npm `10.9.9` · `playwright-cli 0.1.22` (headless Chromium). PostgreSQL, Supabase CLI, Docker, Deno, and `.git` are **absent** in this container and reported truthfully as **`BLOCKED`**.

---

## 1. Executed Command Verification Log

| Check | Exact Command | Outcome | Evidence Status | Measured Output Summary |
| :--- | :--- | :--- | :--- | :--- |
| TypeScript Strict Check | `npm run typecheck` | PASS (exit 0) | `STATIC_VERIFIED` | `0` compiler errors across `src/` and `scripts/` |
| Unit, Repository & SQL Static Tests | `npm test` | PASS (exit 0) | `UNIT_VERIFIED` | `26/26` tests passed (`0` failed, `729ms`) covering `pricing.test.ts` (including 10 shared C7 commercial vectors & line/addon caps), `catalog.test.ts`, `sqlMigrations.test.ts` (`0001–0009` + C7.0 smoke regression guard), `mockRepository.test.ts` (renewal consent, `UNDERFUNDED_REVIEW` reconciliation, receiver validation), `realRepository.test.ts` |
| Canonical Catalog Dry-Run | `npm run import:catalog -- --dry-run` | PASS (exit 0) | `UNIT_VERIFIED` | `departments: 7, services: 39, core_rate_options: 67, addons: 54, solutions: 14, managed_plan_tiers: 10, managed_plan_families: 9, unique_rates: 145, active_source_rates: 0, non_null_source_prices: 0` |
| Fail-Closed Production Build | `VITE_DEMO_MODE=false npm run build` | PASS (exit 0) | `STATIC_VERIFIED` | Built cleanly in `825ms` with **`0` Vite chunk-size warnings**; `dist/sw.js` & `dist/manifest.webmanifest` generated |
| Asset, Emblem & Bundle Security Audit | `VITE_DEMO_MODE=false npm run verify:assets` | PASS (exit 0) | `STATIC_VERIFIED` | Emblem SHA-256 `865782657a4a444ad90a9827aed36daa0103a721308123c8c5bee47ea1db0862`; zero `dev-dist/`; zero secrets, demo fixtures, BD numbers, sourcemaps, or internal docs in `dist/` |
| Dependency Security Audit (Read-Only) | `bun audit` | INFO (0 high/crit) | `STATIC_VERIFIED` | `0` critical, `0` high, `2` moderate build-time-only transitive advisories in `vite-plugin-pwa > workbox-build > glob@11.1.0` & `minimatch@10.2.6/5.1.9` (not shipped to browser bundle) |
| Browser E2E — Mode A (Fail-Closed `:3000`) | `BASE_URL=http://127.0.0.1:3000 npm run test:e2e` | PASS (exit 0) | `DEMO_VERIFIED` / `STATIC_VERIFIED` | `13/13` checks passed: `emblemLoaded=true`, `overflow=0px` (`360/390/768/1440`), `FCP=1196ms`, `DCL=654ms`, `Load=658ms`, `missingAlt=0`, `focusables=53`, EN/BN & Dark/Light toggles, fail-closed `/login` `NOT_CONFIGURED` notice, `0` console/page errors |
| Browser E2E — Mode B (Demo Preview `:4173`) | `VITE_DEMO_MODE=true npm run build && vite preview :4173 && npm run test:e2e` | PASS (exit 0) | `DEMO_VERIFIED` | `16/16` checks passed: `emblemLoaded=true`, `overflow=0px` (`360/390/768/1440`), `FCP=1412ms`, `DCL=948ms`, `Load=950ms`, `missingAlt=0`, `focusables=54`, Customer `/admin` RBAC block, Customer Workspace routes, Founder Dashboard Gross/Refunded/Net metrics, Founder Operations routes, `0` console/page errors |
| Multi-Connection Concurrency Test | `npx tsx scripts/db-concurrency-test.ts --allow-blocked` | BLOCKED (truthful) | `BLOCKED` | Script compiles & executes cleanly; refuses to fake pass without `SUPABASE_URL`/`SUPABASE_ANON_KEY`/`SUPABASE_SERVICE_ROLE_KEY` |
| Live Edge Function Runtime Test | `npx tsx scripts/edge-runtime-test.ts --allow-blocked` | BLOCKED (truthful) | `BLOCKED` | Script compiles & executes cleanly; refuses to fake pass without live Edge Runtime URL |
| Mode C Real Integration Browser E2E | `npx tsx scripts/e2e-integration.ts --allow-blocked` | BLOCKED (truthful) | `BLOCKED` | Script compiles & executes cleanly; strictly requires `VITE_DEMO_MODE=false` + live Supabase staging credentials (zero mock fallback) |
| Live PostgreSQL Smoke & Upgrade Path | `supabase db reset` + `psql ... rls_and_ledger_smoke.sql` | BLOCKED | `BLOCKED` | `psql`, `postgres`, `supabase`, and `docker` unavailable in container; fully wired in `.github/workflows/ci.yml` |
| Git Branch & CI Push | `git checkout -b feat/c7-live-integration-hardening` | BLOCKED | `BLOCKED` | `.git` directory absent in container workspace |

---

## 2. Measured Before vs. After Frontend Performance Optimization (`VITE_DEMO_MODE=false`)

| Bundle / Metric | C6 Baseline (`3d58228d`) | C7 Optimized | Measured Delta |
| :--- | :--- | :--- | :--- |
| App Entry Chunk (`dist/assets/index-*.js`) | `1,230 KB` raw / `323 KB` gzip | **`79.52 KB` raw / `14.97 KB` gzip** | **-93.5% raw / -95.4% gzip** |
| Vendor React Chunk (`vendor-react-*.js`) | Bundled inside `index-*.js` | `430.91 KB` raw / `129.53 KB` gzip | Cache-isolated vendor chunk |
| Vendor Supabase Chunk (`vendor-supabase-*.js`) | Bundled inside `index-*.js` | `217.49 KB` raw / `56.22 KB` gzip | Cache-isolated vendor chunk |
| Vendor Motion Chunk (`vendor-motion-*.js`) | Bundled inside `index-*.js` | `158.88 KB` raw / `54.23 KB` gzip | Cache-isolated vendor chunk |
| Vendor Icons Chunk (`vendor-icons-*.js`) | Bundled inside `index-*.js` | `13.63 KB` raw / `4.97 KB` gzip | Cache-isolated vendor chunk |
| Three.js Chunk (`vendor-three-*.js`, async) | `565 KB` raw / `141 KB` gzip | `559.52 KB` raw / `138.61 KB` gzip | Async-loaded via `HeroOrbitalScene` |
| Secondary Public & Commerce Routes | Eagerly bundled in `index-*.js` | Lazy-loaded `4.0 KB – 36.0 KB` chunks | Loaded on navigation only |
| Vite Chunk Size Warnings | `2` warnings (>500 kB) | **`0` warnings** | Eliminated cleanly |
| Headless Chromium Lab FCP / DCL / Load | Not measured in C6 | Mode A: `1196ms / 654ms / 658ms` · Mode B: `1412ms / 948ms / 950ms` | Baseline established |

---

## 3. Visual Inspection Summary (Screenshots Verified via Headless Chromium)
- **Desktop Landing (`1440x900`)**: Official `MSIT-LOGO-001` Infinity Globe emblem renders crisply inside obsidian tile; bilingual Bengali hero typography and Neo-Renaissance palette (`#101114`, `#2459E0`, `#C6A66D`) preserved with `0px` horizontal overflow.
- **Mobile Landing (`390x844`)**: Top utility bar, `EN/বাংলা` toggle, theme toggle, Cart pill, hamburger menu, hero heading, CTAs, and search bar stack cleanly with `0px` horizontal overflow.
- **Customer Workspace (`1440x900`)**: Left navigation rail, Support Inbox thread, and workspace panels render cleanly with clear contrast and `0px` overflow.
- **Founder Admin Dashboard (`1440x900`)**: Gross Verified Receipts, Recorded Refunds, and Net Verified Receipts display clearly separated in dedicated summary cards with zero layout defects.
