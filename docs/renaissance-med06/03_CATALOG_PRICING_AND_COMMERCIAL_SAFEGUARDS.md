# MED-06 · 03 — Catalog, Pricing & Commercial Safeguards

**Release Classification:** `FRONTEND VERIFIED — BACKEND INTEGRATION PENDING`

---

## 1. Commercial Hold Invariant Preserved
- **Zero Non-Null Source Prices:** All `145` baseline records in `src/data/catalog.ts` and `scripts/import-catalog.ts` maintain `price_minor = null` and `active = false` (`141 PRE_RELEASE`, `4 PILOT_GATE`).
- **Demo Isolation:** Synthetic prices (`DEMO-*` fixtures in `src/fixtures/demoFixtures.ts`) are dynamically imported in `src/context/AppContext.tsx` **only** when `VITE_DEMO_MODE === 'true'` or local Vite `DEV` without `VITE_DEMO_MODE=false`.
- **Bundle Verification (`VITE_DEMO_MODE=false npm run verify:assets`):** Confirmed `dist/` contains zero internal documents, zero source maps, zero demo price fixtures, and zero secret keys.

---

## 2. Pricing, Tax, Currency & Quote Safeguards
- **Integer Minor Currency (`BDT` Poisha):** All currency math in `src/domain/pricing.ts` operates strictly in integer minor units (`100` poisha = `1` BDT) with zero floating-point rounding drift.
- **Public Marketplace Integrity:** Customer-facing screens (`HomePage`, `ServicesPage`, `ServiceDetailPage`, `SolutionsPage`, `PlansPage`, `SearchPage`) never expose raw `PRE_RELEASE` / `PILOT_GATE` strings or invented numbers, showing localized `"Scope Ready · Quote Available"` / `"Pilot Approval Required"` notices and directing users to scoped quotations (`/quotes/new`).
- **Service-Specific Scope Guidance (`src/domain/serviceGuidance.ts`):** All `39` service families across `7` departments display department-accurate deliverable checklists and onboarding expectations aligned with `src/domain/onboarding.ts` and SQL migration `0021` (e.g., storefront SKU guidance applies strictly to commerce setups, never to `K02`, `S*`, or `D*` engagements).

---

## 3. Pending Commercial Release Gates
Production price activation (`AdminPricesPage`) and manual payment receiver configuration (`AdminSettingsPage`) remain paused under explicit founder commercial hold until:
1. Founder verifies legal/provider merchant terms and uploads PNG-only QR / receiver details under AAL2.
2. Founder explicitly activates approved rates via `adminUpdateRateDraft` with `expected_price_version` optimistic concurrency control.
