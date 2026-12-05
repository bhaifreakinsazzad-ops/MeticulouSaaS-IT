# Catalog & Commercial Reconciliation (`MED-02`)

## 1. Canonical Baseline Counts (`npm run import:catalog -- --dry-run`)

| Metric | Verified Count | Policy Constraint |
|---|---:|---|
| Departments | **7** (`T, A, W, S, B, D, G`) | Canonical |
| Service Families | **39** | Canonical |
| Core Rate Options | **67** | Included in 145 unique baseline |
| Compatible Add-ons | **54** | Included in 145 unique baseline |
| Signature Solutions | **14** | Mapped to parent services (e.g. `K01` → `W03`) |
| Managed Retainer Families / Tiers | **9** families / **10** tiers | Strict `FIXED_30_DAYS` entitlement enforcement |
| Unique Rate Records | **145** | `141 PRE_RELEASE`, `4 PILOT_GATE` |
| Active Source Rates (`is_active = true`) | **0** | **FAIL-CLOSED HOLD** |
| Non-null Source Prices (`price_minor != null`) | **0** | **FAIL-CLOSED HOLD** |

---

## 2. Funnel Alignment Fixes Closed in `MED-02`

### A. URL-Synchronized Service Directory (`/services`)
- `ServicesPage.tsx` reads and writes `dept`, `q`, `status` (`ALL | PRE_RELEASE | PILOT_GATE`), `mode`, and `sort` (`code | name | rates`) to `URLSearchParams`.
- Sharing or reloading `/services?status=PILOT_GATE&sort=name` reproduces the exact filtered view on both desktop and mobile controls (`DEMO_VERIFIED`).

### B. Solution-to-Service-to-Quote Canonical Linkage
- **`SolutionsPage` (`src/pages/public/SolutionsPlansSearchPages.tsx`):** Quote CTA now resolves canonical `parentService.id` and routes to `/quotes/new?service=<parentSvcId>&solution=<solId>` (e.g., `/quotes/new?service=W03&solution=K01`).
- **`ServiceDetailPage` (`src/pages/public/ServiceDetailPage.tsx`):** Quote CTA preserves `?service=<svc.id>&rate=<selectedRateId>` alongside enriched deliverable scope & Zero Double-Billing rule cards.
- **`QuoteNewPage` (`src/pages/commerce/QuoteNewPage.tsx`):** Parses `?service=`, `?solution=`, `?rate=`, `?objective=`, `?mode=`, `?complexity=`, `?budget=`, and `?timeline=` to prefill department template, scope focus (`K01 · W03`), and discovery context banner cleanly.

### C. Non-Promissory Validity & Timeline Copy
- Fixed `"valid 7 days"` quote validity promises were removed from `QuoteNewPage.tsx` and `concierge.ts`; UI and Concierge copy now defer exact validity timestamps and sprint feasibility to the founder's issued quote offer (`offer.expires_at_utc`).
- `solutionFinder.ts` updated `URGENT_7D` and `STANDARD_30D` fit notes to explain that sprint timelines depend on founder confirmation and asset readiness rather than automatic SLA commitments.

---

## 3. Commercial Hold Governance Invariants Maintained
- `VITE_DEMO_MODE=false` production builds strip synthetic demo fixtures (`LaunchSite` demo pricing) and keep all `145` baseline records non-purchasable via direct checkout (`Quote Only`).
- `rate_options` draft mutations remain strictly behind founder AAL2 RPCs (`rpc_admin_save_rate_version` with optimistic concurrency version checks); `rate_options_public_view` / `published_rate_options` expose zero private/draft prices.
- Manual payment receivers remain disabled (`0` enabled receivers in production config) until founder terms & receiver account verification in `/admin/settings`.
