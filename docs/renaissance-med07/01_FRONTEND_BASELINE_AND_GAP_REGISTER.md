# MED-07 · 01 — Frontend Baseline & Gap Register

**Organization:** MeticulouSaaS IT™ (*Every Digital Need. One Intelligent Solution.*)  
**Final Classification:** `FRONTEND VERIFIED — BACKEND INTEGRATION PENDING`

---

## 1. Audit Summary & Resolved Frontend Gaps

| ID | Finding | Resolution Applied | Verification |
| --- | --- | --- | --- |
| `F07-01` | Top CTA & Footer leaked admin routes/contact email (`meticulousaas@gmail.com`) and raw enum labels (`PRE_RELEASE`, `PILOT_GATE`) | `TopNav.tsx`, `Footer.tsx`, `seo.ts`, `dictionary.ts` hardened fail-closed; admin links gated on `FOUNDER_ADMIN`; raw statuses localized | `npm test`, `playwright-cli` |
| `F07-02` | Hash navigation (`/#solution-finder`) reset scroll to `0` instead of scrolling smoothly to `#solution-finder` | `router.tsx` now tracks `hash` across `navigate`/`popstate`; `HomePage.tsx` scrolls smoothly to `#solution-finder` (`reducedMotion`-aware) | `playwright-cli` (`sfTop: 80px`) |
| `F07-03` | `BusinessConcierge` presented `'AI Business Concierge'` despite deterministic read-only rules | Renamed to `'Business Concierge'` / `'বিজনেস কনসিয়ার্জ'` (`Catalog & Scope Guide · Read-only`) | `playwright-cli` |
| `F07-04` | HomePage lacked Managed Plans discovery band and post-FAQ final conversion band | Added **Managed Growth Plans Discovery Band** (`/plans?plan=...`) and **Final Conversion Band** (with fail-closed contact check) | `playwright-cli` |
| `F07-05` | `ServiceDetailPage` showed generic storefront bias; `SolutionsPage` & `PlansPage` lacked deep-link focus (`?solution=`, `?plan=`) | Added `src/domain/serviceGuidance.ts` (`39` services across `7` depts), `K02` scope clarification card, deep-link highlighting, and clear-highlight banners | `serviceGuidance.test.ts`, `playwright-cli` |
| `F07-06` | `768px` tablet viewport TopNav overflow (`4px`); dark-only classes in `AdminCatalogAndSettingsPages`, `ConfirmDialog`, `OfflineBanner` | Tuned `TopNav.tsx` `md`/`lg` spacing; replaced dark-only Tailwind/hex styles with WCAG AA semantic CSS variables | `test:e2e` (`768px` = `0px` overflow) |
| `F07-07` | Client OS & Checkout mixed action states and exposed raw enums (`FIXED_30_DAYS`, `del.customer_status`, `UNDERFUNDED_REVIEW`) | Added 4-part **Client Action / Pending Review / Payment Status / Execution Readiness** separation in `WorkspaceOverview` & `OrderDetail`, localized enums in `WorkspaceOpsPages` & `CheckoutPage` | `typecheck`, `test:e2e`, `playwright-cli` |
