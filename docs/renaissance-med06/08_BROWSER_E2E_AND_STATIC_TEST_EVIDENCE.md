# MED-06 · 08 — Browser E2E & Static Test Evidence

**Release Classification:** `FRONTEND VERIFIED — BACKEND INTEGRATION PENDING`

---

## 1. Automated TypeScript & Unit/Static Test Matrix
| Check | Scope | Result |
| --- | --- | --- |
| `npm run typecheck` | Strict `tsc --noEmit` across entire frontend & scripts | **PASS** (`0` errors) |
| `npm test` | `15` test suites (`165` subtests covering pricing, catalog, SQL migrations, contact policy, commercial context, SolutionFinder, service guidance, QA checklist, onboarding, concierge, analytics, SEO, mock/real repositories, admin governance) | **PASS** (`165 / 165` passed) |
| `npm run import:catalog -- --dry-run` | Canonical catalog count (`7` depts, `39` services, `67` rates, `54` add-ons, `14` solutions, `10` tiers = `145` unique rates; `0` active, `0` priced) | **PASS** |
| `npx tsx scripts/verify-migration-upgrades.ts --plan-only` | Monotonic migration discovery (`0001..0021`) & dynamic historical baseline planning | **PASS** |
| `VITE_DEMO_MODE=false npm run build` | Fail-closed Vite production bundle + Workbox SW | **PASS** (`1.13s`) |
| `VITE_DEMO_MODE=false npm run verify:assets` | Emblem SHA-256 + `dist/` secret/demo/doc/sourcemap scanner | **PASS** |

---

## 2. Real Headless Chromium Verification (`playwright-cli` v0.1.22)
Executed against local Vite servers (both fail-closed non-demo production server and `VITE_DEMO_MODE=true` interactive demo server):
1. **Fail-Closed Non-Demo `/login` Check:** Confirmed `NOT_CONFIGURED` notice renders when Supabase credentials are unset (`scripts/e2e-verify.ts`).
2. **Full Demo E2E Suite (`BASE_URL=http://127.0.0.1:4173 npm run test:e2e`):** **`19 / 19` checks PASSED**:
   - Home Desktop (`1440x900`), emblem loaded (`naturalWidth > 0`), `overflow=0px`.
   - Lab Perf & A11y (`FCP=1408ms`, `DCL=872ms`, `Load=876ms`, `missingAlt=0`, `focusables=92`).
   - Bilingual `BN`/`EN` & Dark/Light theme toggles.
   - Responsive zero-overflow checks at `360x800`, `390x844`, and `768x1024`.
   - Public routes (`/services`, `/services/w03-...`, `/solutions`, `/plans`, `/search`).
   - RBAC (`CUSTOMER` blocked from `/admin`), Customer workspace routes, persisted onboarding submission (`STOREFRONT_BRAND_LOGO`), cross-account isolation (`CUSTOMER #1` -> `#2`), Founder Dashboard Gross/Refunded/Net metrics, `/admin/orders` approval, and `/admin/payments`, `/admin/deliveries`, `/admin/prices`, `/admin/settings`.
   - Browser Console Audit: `0` unexpected console/page errors.
3. **MED-07 Targeted UX & Dual-Theme Check:** Confirmed `/#solution-finder` scroll (`sfTop: 80px`), `/solutions?solution=K02` highlight banner, `/plans?plan=P01-PRESENCE` focus, `/services/s01-...` domain guidance, `Business Concierge` read-only labeling, Light Mode `/app` (`390x844`, `overflow=0px`), and Light Mode `/admin/prices` (`1440x900`, `overflow=0px`) with `0` console errors.

---

## 3. Suites Requiring Credentialed CI / Supabase Environment
Not runnable inside isolated AI Studio container:
- `npm run test:db:upgrades` (live Postgres)
- `npm run test:db:concurrency` (disposable Postgres)
- `npm run test:contact` (live PostgREST + RPC)
- `npm run test:edge` (live Edge Functions)
- `npm run test:e2e:integration` (Mode C Supabase E2E)
