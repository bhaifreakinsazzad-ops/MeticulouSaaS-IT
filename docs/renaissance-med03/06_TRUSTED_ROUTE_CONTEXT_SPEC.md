# Trusted Route Context Specification (`MED-03`)

**Module:** `/src/domain/commercialContext.ts`  
**Unit Verification:** `/src/domain/commercialContext.test.ts` (`ROUTE-01` .. `ROUTE-07`)

---

## 1. Design Guarantee
All public discovery-to-quote URL query parameters (`dept`, `service`, `rate`, `addon`/`addons`, `solution`, `plan`, `objective`, `mode`, `complexity`, `budget`, `timeline`) are treated as untrusted input until validated against non-archived entities in `CatalogSummary`.

## 2. Validation Rules Enforced
1. **Allowlisted Enums:** Finder parameters (`objective`, `mode`, `complexity`, `budget`, `timeline`) are checked against strict union Sets (`VALID_FINDER_*`); unknown values are dropped into `ignoredParams`.
2. **Non-Archived Entity Checks:** `service` must exist in `catalog.services` with `publication !== 'ARCHIVED'`.
3. **Parent Compatibility:** `rate` must exist in `core_rate_options` (non-synthetic) matching the resolved service parent; `addon` IDs must exist in `catalog.addons` compatible with the resolved service/plan family.
4. **Canonical Scope Focus:** `canonicalScopeFocus` is derived strictly from validated canonical codes, eliminating untrusted arbitrary URL text injection into brief state.
5. **Marketplace Filter Parity (`parseMarketplaceFilters`):** Validates `dept`, `status` (`ALL | ACTIVE | PRE_RELEASE | PILOT_GATE`), pricing `mode`, and `sort` allowlists safely.

## 3. Wired Producers & Consumers
- **Producers:** `SolutionFinder.tsx`, `ServiceDetailPage.tsx`, `SolutionsPlansSearchPages.tsx` (`SolutionsPage`, `PlansPage`), `CartPage.tsx`, `concierge.ts` (`QUOTE` citation routes).
- **Consumers:** `QuoteNewPage.tsx`, `ServicesPage.tsx`.
