# Verification & Test Evidence Log (`MED-02`)

All checks recorded below reflect verbatim observed command outputs run after the final code changes.

---

## 1. Automated Verification Summary

| Check | Command | Verbatim Result | Classification |
|---|---|---|---|
| **Strict Typecheck** | `npm run typecheck` (`tsc --noEmit`) | Exit `0` — zero TypeScript diagnostics across `src/`, tests, and scripts | `STATIC_VERIFIED` |
| **Applet Compile & Lint** | `compile_applet` & `lint_applet` | `Build succeeded - the applet is compiled`; `tsc --noEmit` exit `0` | `STATIC_VERIFIED` |
| **Domain, Repo & Static SQL Tests** | `npm test` | **68 / 68 tests pass (`0` fail, `0` skipped, `1508ms`)** across pricing, catalog (`145`), SQL migrations (`0001`–`0017`), Solution Finder, Onboarding (`perEngagement`, `CANCELLED` exclusion, department scoping), Concierge (`D02` ranking, `K01`/ZDB split), Analytics (opt-in `false`, `ALLOWED_PROP_KEYS`, route normalization), SEO (`404` unknown routes, ID-free private canonicals), `MockRepository`, `RealRepository`, and Admin governance | `UNIT_VERIFIED` |
| **Catalog Dry-Run Integrity** | `npm run import:catalog -- --dry-run` | **PASS** — `departments: 7`, `services: 39`, `core_rate_options: 67`, `addons: 54`, `solutions: 14`, `managed_plan_tiers: 10`, `managed_plan_families: 9`, `unique_rates: 145`, `active_source_rates: 0`, `non_null_source_prices: 0` | `STATIC_VERIFIED` |
| **Fail-Closed Production Build** | `VITE_DEMO_MODE=false npm run build` | **PASS** (`1.14s`) — PWA v2.0.0 (`45` precache entries, `dist/sw.js`), clean chunk split | `STATIC_VERIFIED` |
| **Bundle & Emblem Security Audit** | `VITE_DEMO_MODE=false npm run verify:assets` | **PASS** — Emblem SHA-256 `865782657a4a444ad90a9827aed36daa0103a721308123c8c5bee47ea1db0862` verified, zero `dev-dist/`, zero secret/internal doc/phone leaks | `STATIC_VERIFIED` |
| **Browser E2E (Port 3000 Prod-Mode)** | `npm run test:e2e` | **PASS (13 / 13 checks)** — FCP `1816ms`, DCL `1138ms`, Load `1141ms`, `missingAlt=0`, `0px` overflow on `1440x900`, `768x1024`, `390x844`, `360x800`, `bn`/`en`, dark/light, fail-closed `/login`, `0` console errors | `STATIC_VERIFIED`, `DEMO_VERIFIED` |
| **Browser E2E (Port 3005 Demo-Mode)** | `BASE_URL=http://127.0.0.1:3005 npm run test:e2e` | **PASS (16 / 16 checks)** — All public checks + Customer RBAC `/admin` block, Customer `/app/orders`, `/app/subscriptions`, `/app/support`, Founder `/admin` Gross/Refunded/Net ledger, `/admin/payments`, `/admin/deliveries`, `/admin/prices`, `/admin/settings`, `0` console errors | `DEMO_VERIFIED` |
| **`MED-02` Interactive Playwright QA** | Isolated `playwright-cli` script on `http://127.0.0.1:3005` | **PASS (`0` console errors)** — Mobile `390x844` zero-overlap Concierge icon + open `W03` drawer, Footer `analytics-consent-toggle` (`false` default) & hidden public contact default, Light `/services?status=PILOT_GATE&sort=name`, `/solutions` `K01` CTA (`/quotes/new?service=W03&solution=K01`), `/quotes/new` → `/login` continuity banner & brief preservation back to Customer #1 `/quotes/new`, `/app` zero-`%` onboarding, `/admin` Priority Queue & `/admin/content` Governed Contact UI | `DEMO_VERIFIED` |
| **Live DB / Edge / Mode C E2E** | `test:db:concurrency`, `test:edge`, `test:e2e:integration` | **NOT RUN** — Requires Docker/PostgreSQL daemon & live Supabase credentials | `NOT_RUN` |
| **Git Branch & CI Workflows** | `git` / GitHub Actions | **BLOCKED** — Workspace lacks `.git` directory | `BLOCKED` |
