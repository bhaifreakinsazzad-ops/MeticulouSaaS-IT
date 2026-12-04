# Customer Journey & Onboarding Specification (`MED-03`)

## 1. End-to-End Customer Flow
1. **Discovery (`/` & `/services`):** Guests explore 7 departments, 39 service families, Solution Finder (`SolutionFinder.tsx`), search (`BILINGUAL_SEARCH_SYNONYMS`), and deterministic Catalog Concierge without mandatory sign-in.
2. **Configuration (`/services/:slug` & `/solutions` & `/plans`):** Users inspect approved scope, add-ons, Zero Double-Billing exclusions (`K01` / `W03`), and launch `/quotes/new` via `buildQuoteContextUrl`.
3. **Authentication Bridge (`/quotes/new` <-> `/login` / `/register`):** `QuoteNewPage.tsx` preserves draft notes (`msit_guest_quote_draft_v2`, 30-min TTL) across auth redirects via validated `sanitizeRedirectPath`.
4. **Workspace Onboarding (`/app`):** Active engagement readiness (`src/domain/onboarding.ts`) scopes setup completeness to the selected/active order or engagement rather than conflating distinct customer projects.

## 2. Onboarding Refinements Implemented in `MED-03`
- Eliminated cross-engagement SKU/profile conflation in `src/domain/onboarding.ts` and `src/pages/app/WorkspaceOverview.tsx`.
- Enforced `CANCELLED`-order exclusion from active workload calculations.
- Validated engagement-scoped progress calculation and edge cases via `src/domain/onboarding.test.ts` (part of `141/141` passing test run).
