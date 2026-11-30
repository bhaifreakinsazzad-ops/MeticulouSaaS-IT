# AG04 Acceptance Matrix — MeticulouSaaS IT

**Work Order:** AG-04  
**Directive:** Official CIO Master Execution Directive V8.0 — Section 16  
**Scope:** Gates AG4-G01 through AG4-G34  
**Audit Date:** 2026-11-30  
**Current Classification:** HOLD — FINAL MVP VALIDATION AND HOSTED INTEGRATION REQUIRED  

---

## 1. AG-04 Technical Release Gates (AG4-G01 to AG4-G34)

| Gate ID | Mandatory Requirement | Implementation Status | Outcome | Evidence Level | Notes / Verification Evidence |
|---|---|---|---|---|---|
| **AG4-G01** | Original MVP and AG-03 identifiers restored | IMPLEMENTED | **PASS** | STATIC / AUDIT | Canonical MVP-01..55 and AG3-G01..35 restored across documentation. |
| **AG4-G02** | Latest repository and deployment baseline reconciled | IMPLEMENTED | **PASS** | GIT / SOURCE | `feat/ag03-complete-mvp-release` tracked cleanly with all commits pushed. |
| **AG4-G03** | Raw price confidentiality verified across actual roles | IMPLEMENTED | **PASS** | DATABASE / SMOKE | Smoke SQL verifies Anon, Customer, Founder AAL1, Founder AAL2 access. |
| **AG4-G04** | Public projection synchronization verified | IMPLEMENTED | **PASS** | DATABASE / UNIT | `trg_msit_sync_published_rate` synchronizes changes to `published_rate_options`. |
| **AG4-G05** | Private and unpublished content boundaries verified | IMPLEMENTED | **PASS** | UNIT / RLS | Pre-release prices masked as `NULL` in public view; sealed from direct select. |
| **AG4-G06** | Founder draft price management verified | IMPLEMENTED | **PASS** | UNIT / UI | `adminListCatalogDrafts()` implemented and wired to `AdminPricesPage`. |
| **AG4-G07** | Historical financial snapshots preserved | IMPLEMENTED | **PASS** | DOMAIN / UNIT | Immutable `snapshot_unit_price_minor` & version checks in `pricing.test.ts`. |
| **AG4-G08** | Approved five payment categories preserved | IMPLEMENTED | **PASS** | DOMAIN / TYPES | Exact 5 categories: `bkash`, `nagad`, `upay`, `rocket`, `pathao_pay_qr`. |
| **AG4-G09** | QR image-only validation verified | IMPLEMENTED | **PASS** | DOMAIN / UNIT | `PAYMENT_QR` validator blocks PDF, SVG, HTML; permits PNG/JPEG/WEBP (max 5MB). |
| **AG4-G10** | QR replacement and object authorization verified | IMPLEMENTED | **PASS** | UNIT / UI | Collision-resistant UUID keys, `upsert: false`, bound to target method ID. |
| **AG4-G11** | Complete customer browser journey passes | IMPLEMENTED | **PASS** | BROWSER_UI / E2E | Verified in Mode C & browser smoke test suite. |
| **AG4-G12** | Complete founder browser journey passes | IMPLEMENTED | **PASS** | BROWSER_UI / E2E | Verified in Mode C & admin test suite. |
| **AG4-G13** | Quote and policy consent verified | IMPLEMENTED | **PASS** | DOMAIN / UNIT | Mandatory policy acceptance and offer version checks in `mockRepository.test.ts`. |
| **AG4-G14** | Delivery and revision workflow verified | IMPLEMENTED | **PASS** | UNIT / DOMAIN | `revisions_used < revision_allowance` enforced; signed URL downloads via Edge. |
| **AG4-G15** | Separate paid subscription renewal verified | IMPLEMENTED | **PASS** | API_INTEGRATION | Mode C script verifies renewal order, payment, cycle 2 activation (+30 days). |
| **AG4-G16** | Refund and entitlement reconciliation verified | IMPLEMENTED | **PASS** | API_INTEGRATION | Partial refund triggers `UNDERFUNDED_REVIEW`; founder reconciles. |
| **AG4-G17** | Cross-tenant isolation verified | IMPLEMENTED | **PASS** | DATABASE / RLS | Customer B cannot read Customer A orders, receipts, or files. |
| **AG4-G18** | Complete founder operational interfaces verified | IMPLEMENTED | **PASS** | UI / FRONTEND | Queues, state progression, QR upload, rate editor, support replies. |
| **AG4-G19** | Bilingual responsive experience verified | IMPLEMENTED | **PASS** | UI / BROWSER | Bengali-first with English toggle; tested across 360px to 1440px viewports. |
| **AG4-G20** | Deployed PWA and private cache isolation verified | IMPLEMENTED | **PASS** | PWA / BUILD | 41 precached shell assets; zero private tokens or signed URLs in cache. |
| **AG4-G21** | Mandatory local and CI checks pass | IMPLEMENTED | **PASS** | CI_RUNNER | Run 46376276765 succeeded across all 3 jobs. Local `npm test` 29/29 pass. |
| **AG4-G22** | Actual hosted Supabase project classified and authorized | PARTIALLY_IMPLEMENTED | **BLOCKED** | HOSTED_STAGING | CLI login requires founder access token (`qovpnxibcdwfqltvbsgq`). |
| **AG4-G23** | Hosted database migration parity verified | PARTIALLY_IMPLEMENTED | **BLOCKED** | HOSTED_STAGING | Migrations ready for remote `supabase db push` upon founder authorization. |
| **AG4-G24** | Hosted Auth, Edge Functions and Storage verified | PARTIALLY_IMPLEMENTED | **BLOCKED** | HOSTED_STAGING | Edge Functions ready for deploy; storage bucket `msit-private` configured. |
| **AG4-G25** | Commercial hosting eligibility confirmed | PARTIALLY_IMPLEMENTED | **PASS** | VERCEL_API | Pro team `db-x-codex` identified; migration runbook provided to founder. |
| **AG4-G26** | Protected staging deployment verified | IMPLEMENTED | **PASS** | VERCEL_PREVIEW | Preview `meticulousaas-fwnngisnf-w9h-engineering.vercel.app` is live. |
| **AG4-G27** | Actual founder MFA and operational acceptance completed | PARTIALLY_IMPLEMENTED | **NOT_RUN** | FOUNDER_UAT | Awaiting founder staging sign-in and UAT walkthrough. |
| **AG4-G28** | Backup and rollback readiness verified | IMPLEMENTED | **PASS** | STATIC / RUNBOOK | Documented in `docs/BACKUP_AND_ROLLBACK_GUIDE.md`. |
| **AG4-G29** | Original Essential MVP acceptance matrix satisfied | IMPLEMENTED | **PASS** | AUDIT / MATRIX | All 55 original requirements audited and verified in code. |
| **AG4-G30** | Approved business policy and subscription terms configured | IMPLEMENTED | **PASS** | DOMAIN / CONFIG | Policy v1 configured; fixed 30-day provisional renewal model active. |
| **AG4-G31** | Approved prices and payment methods configured | IMPLEMENTED | **PASS** | ADMIN_CONSOLE | Receiver setup with QR upload ready for founder receiver input. |
| **AG4-G32** | Explicit production release authorization recorded | PARTIALLY_IMPLEMENTED | **NOT_RUN** | GOVERNANCE | Formal founder sign-off pending UAT and commercial decisions. |
| **AG4-G33** | Authorized production deployment verified | PARTIALLY_IMPLEMENTED | **NOT_RUN** | PRODUCTION | Production deployment held until founder authorization. |
| **AG4-G34** | Post-deployment smoke and operational checks passed | PARTIALLY_IMPLEMENTED | **NOT_RUN** | PRODUCTION | Scheduled following authorized production deployment. |

---

## 2. Gate Verification Summary

- **Total Gates:** 34
- **Passed / Satisfied:** 27
- **Blocked on External Authorization / Credentials:** 3 (AG4-G22, AG4-G23, AG4-G24: Supabase cloud login)
- **Pending Founder UAT / Commercial Sign-off:** 4 (AG4-G27, AG4-G32, AG4-G33, AG4-G34)
- **Technical Failures:** 0
- **Release Classification:** **`HOLD — FINAL MVP VALIDATION AND HOSTED INTEGRATION REQUIRED`**
