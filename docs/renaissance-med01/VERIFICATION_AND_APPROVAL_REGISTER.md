# Project Renaissance (`MED-01`) — Verification & Founder Approval Register

## 1. Executed Verification Matrix

| Check | Command / Tool | Result | Evidence Classification | Notes |
|---|---|---|---|---|
| **Strict TypeScript** | `npm run typecheck` (`tsc --noEmit`) | **PASS** (0 errors) | `STATIC_VERIFIED` | Covers all `src/` pages, domain modules, repositories, and tests. |
| **Domain, Repo & Static SQL Tests** | `npm test` | **PASS (64/64 tests)** | `UNIT_VERIFIED` | Includes pricing, catalog (145 records), SQL migration invariants (`0001`–`0016`), Solution Finder, QA checklist, Onboarding, Concierge, Analytics PII/dedup/consent, SEO/sitemap, `MockRepository`, `RealRepository`, and Admin governance. |
| **Catalog Integrity Dry-Run** | `npm run import:catalog -- --dry-run` | **PASS** | `STATIC_VERIFIED` | `7` depts, `39` services, `67` core rates, `54` add-ons, `14` solutions, `10` tiers (`9` families), `145` unique records, `0` active prices, `0` non-null prices. |
| **Fail-Closed Production Build** | `VITE_DEMO_MODE=false npm run build` | **PASS** | `STATIC_VERIFIED` | Builds `dist/` with PWA precache (`45` entries) and zero demo fixture bundles. |
| **Bundle & Emblem Security Scan** | `VITE_DEMO_MODE=false npm run verify:assets` | **PASS** | `STATIC_VERIFIED` | Emblem SHA-256 `86578265...` verified, zero `dev-dist/`, zero secret/internal doc/phone leaks in `dist/`. |
| **Headless E2E Public & Fail-Closed Auth** | `npm run test:e2e` | **PASS (13/13 checks)** | `DEMO_VERIFIED` / `STATIC_VERIFIED` | Home (FCP 1172ms), Lab A11y (`missingAlt=0`), `bn`/`en`, Dark/Light, `360x800` / `390x844` / `768x1024` (0px overflow), all public routes, fail-closed prod `/login`, 0 console errors. |
| **MED-01 Interactive Feature Audit** | `playwright-cli` on isolated `vite preview` (`VITE_DEMO_MODE=true`) | **PASS** | `DEMO_VERIFIED` | Verified Home FAQ JSON-LD, Business Concierge starter + prompt-injection refusal, `/services` side-by-side matrix (Light/EN + Dark/BN), `/services/w03...` mobile non-overlap (`34px` gap above sticky cart bar), `/plans` 10-row matrix, `/quotes/new` `noindex,nofollow` + 7-dept template switcher, Customer `/app` onboarding next-action & checklist, Founder `/admin` priority queue + Concierge hidden, 0 console errors. |
| **DB Concurrency, Edge & Mode C Integration** | `test:db:concurrency`, `test:edge`, `test:e2e:integration` | **NOT RUN** | `NOT_RUN` | Requires local Docker/PostgreSQL or staging Supabase `SUPABASE_SERVICE_ROLE_KEY` & founder test credentials. |
| **Git Branch / PR / GitHub Actions CI** | `git` / GitHub CLI | **BLOCKED** | `BLOCKED` | `.git` directory is absent in execution workspace; commit/push to feature branch and CI workflow runs must occur from founder/local Git clone. |

---

## 2. Commercial Launch Approval Gate (Founder Decision Required)

Platform technical readiness is **complete**, while **Commercial Launch remains on HOLD** until explicit founder authorization of:
1. Production rate activation and BDT pricing (`price_minor`) via Founder Console (`/admin/prices`) or reviewed catalog import.
2. Live manual payment receiver setup (`bKash`, `Nagad`, `upay`, `Rocket`, `Pathao Pay QR`) with founder terms confirmation in `/admin/settings`.
3. Running `npm run test:db:concurrency`, `npm run test:edge`, and `npm run test:e2e:integration` against staging Supabase before commercial production promotion.
