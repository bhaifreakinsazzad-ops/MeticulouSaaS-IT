# PROJECT RENAISSANCE — PHASE IV (MED-04)
## 01 — RELEASE BLOCKER REGISTER & RESOLUTION REPORT

**Directive:** MED-04 (Version 4.0)  
**Classification:** Product Integrity Closure, Security Hardening & Pre-Release Assurance  
**Authority:** Founder's Executive Office / MED-04 Engineering Execution  
**Date:** 2026-12-04  
**Commercial Decision:** COMMERCIAL HOLD INTACT (`0` active canonical rates, `0` non-null canonical prices, `0` real payment rails enabled)

---

### Executive Overview

During the MED-04 cycle, twelve architectural, security, tenant-isolation, commercial-propagation, deterministic-intelligence, and visual craft blockers (`R04-01` through `R04-12`) were identified, remediated in code and forward-only SQL migrations (`0019`), and reconciled against verified automated checks.

This register distinguishes strictly between:
- **Locally Verified:** TypeScript strict compilation (`npm run typecheck`), Node test runner (`npm test` — `147/147` tests across `13` test files), static SQL/migration checks, upgrade dry-run planner (`--plan-only`), catalog dry-run (`npm run import:catalog -- --dry-run`), worksheet generation (`npm run generate:worksheet`), fail-closed production build (`VITE_DEMO_MODE=false npm run build`), bundle/asset security scan (`npm run verify:assets`), and direct source/CSS inspection.
- **CI / Staging-Gated:** Live disposable PostgreSQL execution (`supabase start`, `test:db:upgrades`, `rls_and_ledger_smoke.sql`, `test:db:concurrency`, `test:edge`, `test:recovery`) and live headless Chromium Playwright runs (`test:e2e`, `test:e2e:integration`), because this sandbox lacks `.git`, Docker, `psql`, `supabase` CLI, and Playwright/Chromium binaries.

---

### Blocker Register: `R04-01` to `R04-12`

| Blocker ID | Severity | Category | Description | Root Cause | Resolution Summary | Verification Status |
|---|---|---|---|---|---|---|
| **R04-01** | CRITICAL | CI / Migrations | CI live upgrade path only covered early hardcoded sequence steps and omitted `0017`, `0018`, and `0019`. | CI workflow manually moved subsets of SQL files instead of discovering migrations up to the current head. | Implemented `scripts/verify-migration-upgrades.ts` covering 4 historical baselines (`0005`, `0016`, `0017`, `0018` -> `0019`) with synthetic survival probes; wired into `.github/workflows/ci.yml` (`npm run test:db:upgrades`). | **Local:** `verify-migration-upgrades.ts --plan-only` (exit `0`) & `sqlMigrations.test.ts` (**PASS**). **Live DB:** CI `db-integration` gated. |
| **R04-02** | CRITICAL | Security / RLS | Public contact settings could risk exposing draft channel updates on `public.content_settings` if accessed directly under `anon` or via helper trigger. | Public projection boundary needed strict physical separation plus trigger function privilege revocation. | `0018_public_contact_security_boundary.sql` introduced `public.published_content_settings`, `trg_msit_sync_published_content_settings`, `content_settings_public_view` (`security_invoker = true`), and AAL2 draft gating; `0019` executed `REVOKE ALL ON FUNCTION public.msit_sync_published_content_settings() FROM PUBLIC, anon, authenticated`. Smoke assertions added to `supabase/tests/rls_and_ledger_smoke.sql`. | **Local:** `sqlMigrations.test.ts` & `mockRepository.test.ts` (**PASS**). **Live DB:** Smoke SQL gated on CI `db-integration`. |
| **R04-03** | HIGH | Schema / Onboarding | Engagement onboarding status was derived only heuristically in client memory (`onboarding.ts`) instead of being persisted per engagement. | Schema lacked `engagement_requirements` storage, auto-provisioning on order creation, and review RPCs. | `0019_engagement_requirements_and_structured_context.sql` added `public.engagement_requirements`, `msit_provision_order_requirements()` (7-branch service matching), `rpc_submit_engagement_requirement`, and `rpc_admin_review_engagement_requirement` (Founder AAL2). Wired into `OrderDetail.tsx`, `AdminOperationsPages.tsx`, `MockRepository`, and `RealRepository`; `deriveWorkspaceOnboarding()` evaluates persisted `ord.requirements`. | **Local:** `onboarding.test.ts` (`9/9` PASS), `mockRepository.test.ts`, `realRepository.test.ts`. **Browser:** `e2e-verify.ts` / `e2e-integration.ts` CI-gated. |
| **R04-04** | HIGH | Commercial Flow | Structured commercial parameters (`dept`, `service_id`, `rate_id`, `addon_ids`, `objective`, `mode`, `complexity`, `timeline`, `source_route`) were not persisted cleanly from discovery/quote through order creation. | `quotes`, `orders`, `rpc_request_quote`, `rpc_create_order`, and `rpc_accept_quote` lacked `commercial_context` JSONB persistence. | Added `StructuredCommercialContext` in `src/domain/types.ts`, `toStructuredCommercialContext()` & `buildOrderCommercialContext()` in `src/domain/commercialContext.ts`, `commercial_context` columns + `msit_sanitize_commercial_context()` (object type + 8 KB cap) in `0019`, and wired `QuoteNewPage.tsx`, `ServiceDetailPage.tsx`, `CheckoutPage.tsx`, and `OrderDetail.tsx`. | **Local:** `commercialContext.test.ts` (`8/8` PASS) & `mockRepository.test.ts`. **Live DB/Browser:** CI-gated. |
| **R04-05** | CRITICAL | Multi-Tenant Security | Submitting an engagement requirement could potentially bind another tenant's `business_assets` or `business_products` UUID if unguarded. | Foreign keys alone validate existence, not shared `owner_id` tenant ownership. | `0019` enforced `msit_guard_engagement_requirement_links()` (`BEFORE INSERT OR UPDATE` trigger) + RPC checks raising `FORBIDDEN` if `linked_asset_id` or `linked_product_ids[]` do not match `owner_id`. Mirrored in `MockRepository`. | **Local:** `mockRepository.test.ts` & `sqlMigrations.test.ts` (**PASS**). **Live DB:** `rls_and_ledger_smoke.sql` CI-gated. |
| **R04-06** | HIGH | Tenant Isolation | Switching accounts in React SPA (`Customer 1` -> `Customer 2`) risked retaining stale dirty quote drafts or sensitive auth input fields (`password`, `newPassword`, error banners) in memory. | `QuoteNewPage.tsx` and `AuthPages.tsx` lacked deterministic state reset guards across `session?.user_id` transitions. | Added `sessionLoading` guard, `loadSeqRef` race token, and `prevOwnerRef` account-switch reset in `QuoteNewPage.tsx`; added `useEffect` on `[mode, session?.user_id]` in `AuthPages.tsx` wiping `password`, `newPassword`, `showPassword`, `formMsg`, and `successMsg`. | **Local:** `typecheck` & `build` (**PASS**); source-verified. **Browser:** `e2e-verify.ts` / `e2e-integration.ts` CI-gated. |
| **R04-07** | MEDIUM | Catalog / Discovery | Solution Finder could evaluate signature solutions whose component rates belonged to `ARCHIVED` services. | Component publish/archive checks in `src/domain/solutionFinder.ts` did not enforce parent service `ARCHIVED` exclusion across all component rates. | Updated `solutionFinder.ts` to cross-check component rates against parent `service_families` status (`publication === 'PUBLISHED'` and `availability !== 'ARCHIVED'`). | **Local:** `solutionFinder.test.ts` (`11/11` PASS). |
| **R04-08** | MEDIUM | UI/UX / Concierge | `formatCatalogPriceSummary()` in `src/domain/concierge.ts` leaked raw database schema identifier `price_minor = null` into customer-facing chat copy. | Fallback summary string rendered internal field name directly. | Replaced raw `price_minor = null` text in `formatCatalogPriceSummary()` with bilingual commercial consultation/pending-approval copy in English and Bangla. | **Local:** `concierge.test.ts` (`68/68` PASS). |
| **R04-09** | MEDIUM | Privacy / Analytics | `normalizeAnalyticsRoute()` did not collapse dynamic entity IDs on `/app/support/:id`, `/app/notifications/:id`, `/admin/users/:id`, or `/admin/support/:id`. | Route normalization patterns only covered order, quote, checkout, and service slugs. | Expanded `normalizeAnalyticsRoute()` in `src/domain/analytics.ts` to redact dynamic UUIDs/IDs into `:id` across customer support/notification and admin routes. | **Local:** `analytics.test.ts` (`3/3` PASS). |
| **R04-10** | HIGH | Design / UI Craft | Wide floating Concierge launcher button could collide with sticky right-rail checkout/configurator panel on `ServiceDetailPage.tsx` and footer bottom-right metadata on `1440x900`. | Oversized pill trigger + generous sticky aside padding pushed CTA low on `ServiceDetailPage`; `Footer.tsx` bottom row lacked right/bottom clearance. | Refactored `BusinessConcierge.tsx` launcher to compact circular `h-11 w-11 rounded-full` trigger (`sr-only` + `title`); tightened `ServiceDetailPage.tsx` vertical spacing (`py-8 pb-24 lg:pb-10 space-y-6`, header `p-5 sm:p-6 space-y-3`, sticky aside `lg:top-16 p-5 space-y-4`); added `pt-4 pb-16 sm:pb-4 lg:pr-48` to `Footer.tsx`. | **Local:** Source/CSS verified, `typecheck` & `build` (**PASS**). **Visual Screenshots:** Pending CI `browser-e2e` Playwright run. |
| **R04-11** | MEDIUM | Bilingual Craft | Customer & Founder requirement sections showed English enum strings when Bangla locale (`bn`) was active. | Missing unified localized maps for `EngagementRequirementStatus`. | Added `REQ_STATUS_META` in `src/pages/app/OrderDetail.tsx` and `ADMIN_REQ_STATUS_LABELS` in `src/pages/admin/AdminOperationsPages.tsx` covering all 8 statuses (`NOT_REQUIRED`, `REQUIRED`, `SUBMITTED`, `REVIEW_PENDING`, `APPROVED`, `REJECTED`, `COMPLETED`, `BLOCKED`) + bilingual action buttons. | **Local:** Source verified, `typecheck` & `build` (**PASS**). **Visual:** Pending CI `browser-e2e`. |
| **R04-12** | LOW | Responsive Mobile | Search placeholder string clipped on compact mobile viewports (~`390px`) in Bangla locale. | Long Bangla placeholder exceeded mobile search field width. | Shortened `searchPlaceholder` in `src/i18n/dictionary.ts` to `'সেবা বা কোড খুঁজুন (W03, Pitch)...'`. | **Local:** Source verified, `typecheck` & `build` (**PASS**). **Visual:** Pending CI `browser-e2e`. |

---

### Detailed Technical Summaries

#### R04-01: Multi-Baseline Upgrade Verifier (`scripts/verify-migration-upgrades.ts`)
- Discovers all 19 monotonic migrations (`0001` through `0019`) dynamically.
- Rehearsal matrix planned and validated via `--plan-only`:
  1. Baseline `0001..0005` -> upgraded to `0019` (14 upgrade migrations)
  2. Baseline `0001..0016` -> upgraded to `0019` (3 upgrade migrations)
  3. Baseline `0001..0017` -> upgraded to `0019` (2 upgrade migrations)
  4. Baseline `0001..0018` -> upgraded to `0019` (1 upgrade migration)
- Full SQL probe execution (`QT-UPGRADE-901`, `MSIT-UPGRADE-901`, `published_content_settings`, `engagement_requirements`) runs inside GitHub Actions `db-integration` against disposable Supabase PostgreSQL.

#### R04-02: Public Contact Boundary (`0018` + `0019` Privilege Seal)
- `0018_public_contact_security_boundary.sql` separates `public.content_settings` (drafts gated behind `msit_is_founder_aal2()`) from `public.published_content_settings` and exposes `public.content_settings_public_view` with `WITH (security_invoker = true)`.
- `0019` seals direct execution on trigger helper `public.msit_sync_published_content_settings()` (`REVOKE ALL ... FROM PUBLIC, anon, authenticated`).

#### R04-03 & R04-05: Engagement Onboarding Requirements (`0019`)
- `public.engagement_requirements` enforces `owner_id = auth.uid() OR public.msit_is_founder_aal2()` on `SELECT` and revokes direct client `INSERT`/`UPDATE`/`DELETE`.
- `msit_provision_order_requirements(p_order_id)` triggers `AFTER INSERT ON public.orders` (and backfills existing non-cancelled orders) across storefront (`W03`/`K01`/`K02`), website (`W01`/`W02`/`W04`/`P06`), creative/deck (`B01`–`B06`/`D01`–`D04`/`K08`/`K09`), growth (`G01`–`G06`/`AD011`/`P01`–`P05`), and generic workflow fallback categories.
- `trg_msit_guard_engagement_requirement_links` rejects cross-tenant `linked_asset_id` or `linked_product_ids[]` links with `FORBIDDEN`.

#### R04-04: Structured Commercial Context Propagation (`0019` + Domain/UI)
- `quotes.commercial_context` and `orders.commercial_context` (`jsonb NOT NULL DEFAULT '{}'::jsonb`) are validated via `msit_sanitize_commercial_context(jsonb)` (must be a JSON object <= 8 KB).
- `QuoteNewPage.tsx`, `ServiceDetailPage.tsx`, `CheckoutPage.tsx`, and `OrderDetail.tsx` carry, persist, and display structured context (`data-testid="order-commercial-context"`).
