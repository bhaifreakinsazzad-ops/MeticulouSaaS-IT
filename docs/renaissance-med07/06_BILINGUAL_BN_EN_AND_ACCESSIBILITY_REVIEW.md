# MED-07 · 06 — Bilingual (`bn` / `en`) & Accessibility Review

**Final Classification:** `FRONTEND VERIFIED — BACKEND INTEGRATION PENDING`

---

## 1. Bilingual Coverage (`bn` & `en`)
- Updated `src/i18n/dictionary.ts`, `src/domain/serviceGuidance.ts`, `WorkspaceOverview.tsx`, `OrderDetail.tsx`, `CustomerOrders.tsx`, `WorkspaceOpsPages.tsx`, `CheckoutPage.tsx`, `PaymentSubmissionPage.tsx`, and `SolutionsPlansSearchPages.tsx` so customer journeys operate naturally in both Bangla (`bn`) and English (`en`).
- Removed raw English technical tokens (`PRE_RELEASE`, `PILOT_GATE`, `FIXED_30_DAYS`, `PAID_READY`, `UNDERFUNDED_REVIEW`, `PENDING_REVIEW`, `OPEN`, `Due:`) from customer-facing surfaces.
- Preserved Bangla line-height rule (`html[lang="bn"] body { line-height: 1.62; }`, `:lang(bn) .atelier-headline { line-height: 1.3; }`) in `src/index.css`.

---

## 2. Accessibility Audit (`playwright-cli` & Code Inspection)
- **Landmarks & Heading Hierarchy:** Confirmed `<main id="main-content">`, `<nav>`, `<h1>` present on landing page, `78–92` keyboard-focusable controls, and `0` images missing `alt` attributes (`scripts/e2e-verify.ts`).
- **Focus & Motion:** `:focus-visible` outlines (`2px solid var(--accent-primary)`), `prefers-reduced-motion` support in CSS and `#solution-finder` hash scrolling, and keyboard Escape + Tab focus trapping in `ConfirmDialog.tsx`.
- **Contrast:** Eliminated dark-only `text-emerald-400` / `text-amber-200` / `bg-amber-950/90` classes on Ivory Light surfaces, enforcing semantic CSS tokens across public, Client OS, and Founder Console routes.
