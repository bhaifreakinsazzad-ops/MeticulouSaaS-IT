# MED-06 · 05 — Client OS, Onboarding & Order Lifecycle

**Release Classification:** `FRONTEND VERIFIED — BACKEND INTEGRATION PENDING`

---

## 1. End-to-End Customer Workspace Architecture
The Client Operating System (`src/pages/app/*`) provides authenticated single-business workspace continuity:
- **`WorkspaceOverview.tsx`:** Displays factual order/subscription/unread metrics (showing `—` on partial load error instead of misleading `0`), a single Next Required Action banner (`deriveWorkspaceOnboarding()`), a clear 4-card separation of **Client Action Required**, **Pending Review**, **Payment Status**, and **Execution Readiness**, a state-derived Engagement Checklist, and Per-Engagement Readiness trackers.
- **`OrderDetail.tsx`:** Renders full order milestone progress (`01 Submitted` -> `02 Payment Verified` -> `03 In Progress` -> `04 Client Review` -> `05 Completed`), `Project Brief & Purchased Scope` + `StructuredCommercialContext` audit strip, separated **Client Action / Agency Review / Execution Readiness** cards, inline Engagement Onboarding Requirements (`order-req-*`) with asset/SKU pickers (`req-asset-*`, `req-product-*`), signed deliverable export, and `ConfirmDialog`-gated acceptance or revision requests.
- **`WorkspaceOpsPages.tsx` & `CustomerOrders.tsx`:** Display billing receipts, order balances, async support inbox threads, notifications, and 30-day manual subscription cycles (`UNDERFUNDED_REVIEW` alerts and explicit policy-consent renewal order creation) using localized customer-friendly labels rather than raw enum identifiers.

---

## 2. Deterministic Business Concierge Boundary
- `src/components/concierge/BusinessConcierge.tsx` and `src/domain/concierge.ts` act strictly as a **read-only deterministic Catalog & Scope Guide** (`Catalog & Scope Guide · Read-only`), never claiming generative AI chat or mutating commercial state.

---

## 3. Verified Demo E2E & Pending Live DB Acceptance
- **Verified in Chromium (`scripts/e2e-verify.ts`):** Customer `#1` workspace navigation, requirement submission (`STOREFRONT_BRAND_LOGO`) transitioning to `REVIEW PENDING` and persisting across page reload, and strict cross-account tenant isolation (`CUSTOMER #1` -> `CUSTOMER #2` quote draft & order access blocked).
- **Pending Antigravity Verification:** Run `npm run test:e2e:integration` (`scripts/e2e-integration.ts`, Mode C) against live/disposable Supabase after pushing migration `0021`.
