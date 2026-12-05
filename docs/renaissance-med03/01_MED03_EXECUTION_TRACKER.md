# MED-03 Execution Tracker (`MED03-A01` .. `MED03-C05`)

| Task ID | Scope | Primary Artifacts | Status |
| :--- | :--- | :--- | :--- |
| `MED03-A01` | Public contact security boundary (`0018`) & repository projection switch | `supabase/migrations/0018_public_contact_security_boundary.sql`, `src/data/realRepository.ts`, `src/data/mockRepository.ts`, `src/data/repository.ts` | DONE |
| `MED03-A02` | Engagement-scoped onboarding & cross-engagement metric integrity | `src/domain/onboarding.ts`, `src/pages/app/WorkspaceOverview.tsx`, `src/domain/onboarding.test.ts` | DONE |
| `MED03-A03` | Quote draft continuity v2 (`updatedAt` TTL, `ownerId` isolation, `contextSignature` conflict banner) | `src/pages/commerce/QuoteNewPage.tsx`, `src/pages/commerce/AuthPages.tsx` | DONE |
| `MED03-A04` | Trusted commercial route parser & URL builders | `src/domain/commercialContext.ts`, `src/domain/commercialContext.test.ts`, `SolutionFinder.tsx`, `ServiceDetailPage.tsx`, `SolutionsPlansSearchPages.tsx`, `CartPage.tsx` | DONE |
| `MED03-A05` | Canonical 145-record catalog & 145-row worksheet parity verification | `scripts/import-catalog.ts --dry-run`, `docs/COMMERCIAL_APPROVAL_WORKSHEET.csv` | DONE (local DTO parity; external private JSON `BLOCKED`) |
| `MED03-A06` | Marketplace filter parity (`ACTIVE` option, archived exclusion, BN/EN synonyms) & finder fit notes | `src/pages/public/ServicesPage.tsx`, `src/domain/solutionFinder.ts`, `src/domain/solutionFinder.test.ts` | DONE |
| `MED03-A07` | Concierge live rate inspection, core/addon resolution, synthetic/archived filtering & ≥60 tests | `src/domain/concierge.ts`, `src/domain/concierge.test.ts` (`68` tests) | DONE |
| `MED03-A08` | Analytics privacy hardening (strip doc codes, unknown event reject, route/UUID normalization, dedup cap) | `src/domain/analytics.ts`, `src/domain/analytics.test.ts`, callers scrubbed | DONE |
| `MED03-A09` | Founder admin draft governance & public content RPC alignment | `src/pages/admin/AdminCatalogAndSettingsPages.tsx`, `0018`, repo tests | DONE |
| `MED03-A10` | Environment separation & deployment runbook (`4A`/`4B`/`4C`) | `docs/DEPLOYMENT_RUNBOOK.md` | DONE |
| `MED03-B01..B08` | Responsive visual QA (`320px`–`1440px`, BN/EN, Dark/Light, emblem SHA-256) | Chromium E2E + visual screenshot audit (cleaned after run) | DONE |
| `MED03-C01..C05` | Final compile, lint, typecheck, test suite, fail-closed build, E2E & 21 docs | `/docs/renaissance-med03/*` | DONE |
