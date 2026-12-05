# MED-06 · 06 — Founder Console, Governance & Ledger

**Release Classification:** `FRONTEND VERIFIED — BACKEND INTEGRATION PENDING`

---

## 1. Founder Operational Console Architecture
- **Dashboard (`src/pages/admin/AdminDashboard.tsx`):**
  - Displays action-queue-first strip (`Pending Payments`, `Open Quotes`, `Underfunded Subs`, `Active Support`).
  - Separates truthful ledger totals: **Gross Verified Receipts**, **Recorded Refunds**, **Net Verified Receipts**, **Pending Verification**, and **Unpaid Balance** (never mislabeled as profit).
  - Priority Action Queue links directly to resubmission watches, expiring quote offers, active delivery publications, subscription entitlement reviews, open support threads, pending onboarding inputs, and the Commercial Hold Gate (`145` source rates at `price_minor = null`).
- **Catalog, Rate & Payment Method Governance (`src/pages/admin/AdminCatalogAndSettingsPages.tsx`):**
  - **Rate Governance (`AdminPricesPage`):** Category tabs (`Core Rates`, `Add-ons`, `Solutions`, `Managed Plans`), fail-closed lock panel on unauthorized/AAL1/empty draft query, optimistic concurrency control via `expected_price_version`, and explicit founder confirmation checkbox before activating any rate.
  - **Payment Receiver Settings (`AdminSettingsPage`):** Method-scoped async guards (`isMethodScopedAsyncResultCurrent`, `canSwitchEditingMethod`), PNG-only receiver QR upload validation, and explicit founder merchant-terms confirmation before saving.
  - **Content & Contact Controls (`AdminContentPage`):** Controls `launchsite_preview_enabled` and fail-closed `public_contact_enabled` + email/WhatsApp/operating hours.
- **Accessibility & Dual-Theme Contrast Fix:** Replaced dark-only Tailwind utilities (`text-emerald-400`, `text-amber-200`, `bg-amber-500/10`) and raw hex classes with WCAG AA CSS tokens across both Ivory Light and Obsidian Dark themes.

---

## 2. Verified Founder Console Flows
- **Unit Governance Tests (`adminGovernance.test.ts`):** Verify fail-closed AAL2 rate draft locks, method-scoped QR upload async cancellation, and OCC stale version rejections.
- **Browser E2E (`scripts/e2e-verify.ts`):** Verified `FOUNDER_ADMIN` login, Gross/Refunded/Net receipt metrics rendering, `/admin/orders` requirement approval (`admin-order-reqs-ord-demo-1001`), and zero-overflow rendering across `/admin/payments`, `/admin/deliveries`, `/admin/prices`, and `/admin/settings` in both themes.
