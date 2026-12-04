# Admin Console Governance Specification (`MED-03`)

**Primary Module:** `src/pages/admin/AdminCatalogAndSettingsPages.tsx`, `src/pages/admin/AdminOperationsPages.tsx`, `src/pages/admin/AdminDashboard.tsx`

---

## 1. Governance Controls Enforced
- **Single-Founder Access (`founder_roles` + `aal2`):** Customer demo sessions are blocked from `/admin` (verified via E2E `RBAC Customer -> /admin Block`), and production RLS policies gate all mutations behind `msit_is_founder_aal2()`.
- **Public Content Settings Boundary (`0018`):** `AdminContentPage` loads admin settings through `rpc_admin_get_content()` / `getAdminContentSettings()` rather than reading exposed raw tables directly.
- **Commercial Hold Visibility:** Founder Operations Overview surfaces an explicit **Priority Action Queue & Launch Gates** alert (`145 canonical source rates remain inactive (price_minor = null) and manual receiver activation requires founder sign-off`).
- **Optimistic Concurrency & Stale Upload Guards:** Rate draft updates require `expected_price_version` (`UNI-06`), and QR uploads remain method-scoped (`§18.6`).
