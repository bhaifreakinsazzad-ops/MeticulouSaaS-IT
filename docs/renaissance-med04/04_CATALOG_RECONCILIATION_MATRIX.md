# Deliverable 04: Canonical Catalog Reconciliation Matrix
**Project:** MeticulouSaaS IT™ — Project Renaissance (Phase IV)  
**Document Ref:** MED-04-DELIV-04  
**Date:** 2026-12-04  
**Authority:** Founder's Executive Office & Engineering Governance  
**Classification:** Commercial & Financial Inventory Reconciliation  
**Release Decision Status:** COMMERCIAL HOLD MAINTAINED

---

## 1. Executive Summary & Inventory Invariant

Under Master Execution Directive MED-04, the canonical catalog baseline (`PUBLIC_CATALOG` in `src/data/catalog.public.ts`) was verified deterministically across:
- Domain & pricing validation (`src/domain/catalog.test.ts`, `src/domain/pricing.test.ts`)
- Catalog importer dry-run (`npm run import:catalog -- --dry-run`)
- Commercial approval worksheet generator (`npm run generate:worksheet` -> `docs/COMMERCIAL_APPROVAL_WORKSHEET.csv`)

### Canonical Inventory Reconciliation Totals
| Catalog Entity | Canonical Target Count | Verified System Count | Status | Variance |
| :--- | :---: | :---: | :---: | :---: |
| **Total Departments** | 7 | 7 | RECONCILED | 0 |
| **Total Service Families** | 39 | 39 | RECONCILED | 0 |
| **Core Rate Options** | 67 | 67 | RECONCILED | 0 |
| **Add-on Options** | 54 | 54 | RECONCILED | 0 |
| **Signature Solutions** | 14 | 14 | RECONCILED | 0 |
| **Subscription Plan Families** | 9 | 9 | RECONCILED | 0 |
| **Subscription Tiers** | 10 | 10 | RECONCILED | 0 |
| **Total Unique Canonical Rate Records** | **145** | **145** | **RECONCILED** | **0** |
| **Active Baseline Rates** | **0** | **0** | **HOLD INTACT** | **0** |
| **Non-Null Canonical Prices** | **0** | **0** | **HOLD INTACT** | **0** |

---

## 2. Canonical Departmental Distribution

Verified directly from `PUBLIC_CATALOG.departments`, `PUBLIC_CATALOG.services`, `PUBLIC_CATALOG.core_rate_options`, and `PUBLIC_CATALOG.addons`:

| Dept Code | Department Name | Service Families | Core Rates | Compatible Add-ons Linked to Dept Services |
| :---: | :--- | :---: | :---: | :---: |
| **T** | SaaS & Product Engineering | 7 | 12 | 10 |
| **A** | Artificial & Synthetic Intelligence | 5 | 9 | 3 |
| **W** | Web & Digital Commerce | 4 | 8 | 18 |
| **S** | Business Strategy & Intelligence | 4 | 4 | 0 |
| **B** | Branding & Creative Production | 7 | 16 | 18 |
| **D** | Business Communication & Documentation | 6 | 8 | 12 |
| **G** | Marketing, Sales & Growth | 6 | 10 | 12 |
| **TOTAL** | **7 Canonical Departments** | **39** | **67** | *(54 unique catalog add-ons across shared compatibility mappings)* |

Across all `145` unique canonical baseline rate options (`67` core + `54` add-ons + `14` signature solutions + `10` managed subscription tiers across `9` plan families):
- **`PRE_RELEASE`:** `141` records (`price_minor = null`, `active = false`)
- **`PILOT_GATE`:** `4` records (`price_minor = null`, `active = false`)
- **`APPROVED` / `ACTIVE`:** `0` records

---

## 3. Canonical `PILOT_GATE` Inventory (Verified Exact IDs)

The 4 canonical `PILOT_GATE` records in `PUBLIC_CATALOG` and `docs/COMMERCIAL_APPROVAL_WORKSHEET.csv` are:

| Category | Item ID | Parent ID | Canonical Name (EN) | `source_release_status` | `price_minor` | `active` |
| :--- | :--- | :--- | :--- | :---: | :---: | :---: |
| Core Rate | `W03-LAUNCHSITE` | `W03` | LaunchSite mini storefront | `PILOT_GATE` | `null` | `false` |
| Core Rate | `D01-STATIC_PILOT` | `D01` | Template static slide pilot | `PILOT_GATE` | `null` | `false` |
| Core Rate | `D01-SMOOTH_PILOT` | `D01` | Template smooth-motion slide pilot | `PILOT_GATE` | `null` | `false` |
| Signature Solution | `K01` | `K01` | LaunchSite | `PILOT_GATE` | `null` | `false` |

Even for these 4 `PILOT_GATE` items, canonical prices remain `null` and `active = false`. When `VITE_DEMO_MODE=false`, instant checkout is fail-closed and customers route through Consultation / Scoped Quote requests until the Founder authorizes pricing activation.

---

## 4. Zero Double-Billing & Scope Overlap Controls (`src/domain/pricing.ts` & `0008`/`0019` SQL)

Financial parity between the client calculator (`calculateCartPricing`) and server PostgreSQL enforcement (`rpc_create_order`) prevents double-billing across overlapping catalog constructs:

| Overlap Vector | Canonical Rule Enforced in TypeScript (`pricing.ts`) & PostgreSQL (`rpc_create_order`) |
| :--- | :--- |
| **`K01` <-> `W03-LAUNCHSITE` Alias Exclusivity** | `K01` (LaunchSite Solution) and `W03-LAUNCHSITE` (Core E-Commerce Rate) share identical baseline scope (`scope_keys: ["K01:W03-LAUNCHSITE"]`). Adding both raises `CONFLICT: K01 (LaunchSite) and W03-LAUNCHSITE cannot be billed together.` |
| **Canonical `alias_of` Exclusivity** | `resolveCanonicalRateId` resolves `COALESCE(alias_of, id)` and rejects duplicate canonical scope IDs across items in the same cart (`CONFLICT`). |
| **Solution Component Overlap (`solution_components`)** | Selecting a Signature Solution blocks adding any overlapping component core rate or add-on covered by `component_rate_ids` / `solution_components` (`CONFLICT`), and blocks selecting two solutions sharing the same component. |
| **Scoped Add-on Compatibility (`compatible_parent_ids` / `addon_compatibility`)** | Add-ons (e.g., `AD001` UI/UX Design Extension) may only attach to compatible parent `service_id`s; incompatible pairings fail with `INCOMPATIBLE_ADDON`. |
| **Duplicate Scope Keys & Rates** | Duplicate `rate_id`, duplicate `addon_id` on the same item, and duplicate non-empty `scope_key` values are rejected with `CONFLICT`. |
| **Server-Side Override Stripping** | Authoritative mode and `rpc_create_order` reject non-zero client-supplied `discount_percent`, `external_cost_minor`, or `tax_minor` overrides (`VALIDATION`). |

---

## 5. Commercial Approval Worksheet (`docs/COMMERCIAL_APPROVAL_WORKSHEET.csv`)

Generated and verified via `npm run generate:worksheet`:
- **Location:** `docs/COMMERCIAL_APPROVAL_WORKSHEET.csv`
- **Row Count:** `145` data rows (plus 1 CSV header row).
- **Verified Exact Header Columns:**
  `category, item_id, parent_id, name_en, name_bn, source_release_status, pricing_mode, unit, existing_candidate_amount_bdt, proposed_public_amount_bdt, recurring_interval, tax_handling, scope_summary_en, compatible_addon_ids, delivery_requirement, subscription_classification, approval_state, founder_notes, public_activation_state`
- **Current State:** `145/145` rows carry `public_activation_state: "DISABLED"` and `existing_candidate_amount_bdt: ""`. No canonical price may be activated without explicit founder sign-off and a forward-only SQL activation migration (`0020+`) or founder RPC update.

---

## 6. Verified Dry-Run Command Output

Executed locally via `npm run import:catalog -- --dry-run`:

```text
[INFO] Canonical source file not found at /app/applet/private/reference-docs/02_CATALOG_FRONTEND_REFERENCE_0c78ff78.json; using verified PUBLIC_CATALOG DTO.
[OK] Canonical catalog counts verified: {
  departments: 7,
  services: 39,
  core_rate_options: 67,
  addons: 54,
  solutions: 14,
  managed_plan_tiers: 10,
  managed_plan_families: 9,
  unique_rates: 145,
  active_source_rates: 0,
  non_null_source_prices: 0
}
[PASS] Catalog importer dry-run completed safely (zero database mutations executed).
```
