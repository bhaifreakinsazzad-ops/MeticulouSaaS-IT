# AG03 MVP Traceability Matrix — MeticulouSaaS IT (Corrected Baseline)

**Work Order:** AG-03 / AG-04 Reconciliation  
**Directive Reference:** Official CIO Master Execution Directive V8.0 — Section 3.2  
**Scope:** Canonical MVP-01 through MVP-55  
**Audit Date:** 2026-11-30  
**Current Classification:** HOLD — FINAL MVP VALIDATION AND HOSTED INTEGRATION REQUIRED  

> **Evidence Taxonomy:**  
> `STATIC` · `UNIT` · `DEMO` · `DATABASE` · `API_INTEGRATION` · `BROWSER_UI` · `HOSTED_STAGING` · `FOUNDER_UAT` · `PRODUCTION`

---

## 1. Canonical MVP Register Traceability Table (MVP-01 to MVP-55)

| ID | Canonical Requirement | Implementation Status | Outcome | Evidence Level | Verification Files & Artifacts |
|---|---|---|---|---|---|
| **MVP-01** | Official branded homepage | IMPLEMENTED | **PASS** | BROWSER_UI | `src/pages/public/ServicesPage.tsx`, `HeroOrbitalScene.tsx`, `scripts/verify-assets.ts` |
| **MVP-02** | Cinematic interactive design | IMPLEMENTED | **PASS** | BROWSER_UI | Three.js orbit scene, Anime.js choreography, Motion.dev primitives |
| **MVP-03** | Seven core departments | IMPLEMENTED | **PASS** | UNIT | `src/data/catalog.public.ts`, `src/domain/catalog.test.ts` (exact 7 depts) |
| **MVP-04** | Thirty-nine service families | IMPLEMENTED | **PASS** | UNIT | `src/data/catalog.public.ts`, `src/domain/catalog.test.ts` (exact 39 services) |
| **MVP-05** | Fifty-four matching add-ons | IMPLEMENTED | **PASS** | UNIT | `src/data/catalog.public.ts`, `src/domain/catalog.test.ts` (exact 54 addons) |
| **MVP-06** | Fourteen signature solutions | IMPLEMENTED | **PASS** | UNIT | `src/data/catalog.public.ts`, `src/domain/catalog.test.ts` (exact 14 solutions) |
| **MVP-07** | Managed subscription catalog | IMPLEMENTED | **PASS** | UNIT | `src/data/catalog.public.ts`, `src/domain/catalog.test.ts` (10 tiers / 9 families) |
| **MVP-08** | Universal bilingual search | IMPLEMENTED | **PASS** | UNIT / UI | `src/pages/public/SolutionsPlansSearchPages.tsx`, bilingual tokens in search |
| **MVP-09** | Dynamic service detail pages | IMPLEMENTED | **PASS** | BROWSER_UI | `src/pages/public/ServiceDetailPage.tsx`, dynamic slug routing |
| **MVP-10** | Interactive service configurator | IMPLEMENTED | **PASS** | UNIT / UI | Real-time poisha math, addon selection, `src/domain/pricing.test.ts` |
| **MVP-11** | LaunchSite preview | IMPLEMENTED | **PASS** | BROWSER_UI | `src/pages/public/ServiceDetailPage.tsx`, `AdminCatalogAndSettingsPages.tsx` |
| **MVP-12** | Cart | IMPLEMENTED | **PASS** | UNIT / UI | `src/pages/commerce/CartPage.tsx`, boundary caps (`MAX_ADDONS_PER_ITEM=25`) |
| **MVP-13** | Checkout | IMPLEMENTED | **PASS** | UNIT / UI | `src/pages/commerce/CheckoutPage.tsx`, authoritative pricing recalculation |
| **MVP-14** | Universal policy consent | IMPLEMENTED | **PASS** | DOMAIN / UNIT | Mandatory `policy_accepted` & `policy_version` verification on checkout |
| **MVP-15** | Customer registration | IMPLEMENTED | **PASS** | API_INTEGRATION | Supabase Auth PKCE flow, `src/pages/commerce/AuthPages.tsx` |
| **MVP-16** | Customer authentication | IMPLEMENTED | **PASS** | API_INTEGRATION | Email/password & session refresh; tested in Mode C E2E |
| **MVP-17** | Customer business profile | IMPLEMENTED | **PASS** | DATABASE / RLS | `0001_core_identity_and_businesses.sql`, tenant isolation |
| **MVP-18** | Product management | IMPLEMENTED | **PASS** | UI / DATABASE | `src/pages/app/BusinessAssetsProducts.tsx`, CRUD products under RLS |
| **MVP-19** | Private asset management | IMPLEMENTED | **PASS** | STORAGE / UNIT | Private bucket `msit-private`, MIME validation, signed URLs |
| **MVP-20** | Customer order workspace | IMPLEMENTED | **PASS** | UI / BROWSER | `src/pages/app/CustomerOrders.tsx`, `OrderDetail.tsx` |
| **MVP-21** | Manual payment instructions | IMPLEMENTED | **PASS** | API_INTEGRATION | `rpc_get_order_payment_instructions`, order-scoped receiver hints |
| **MVP-22** | Private payment QR workflow | IMPLEMENTED | **PASS** | STORAGE / UNIT | `adminUploadPaymentReceiverQr`, `payment-qr/` storage namespace, image-only |
| **MVP-23** | Payment proof submission | IMPLEMENTED | **PASS** | STORAGE / UNIT | `rpc_submit_payment`, storage object existence check (`0009`) |
| **MVP-24** | Founder payment verification | IMPLEMENTED | **PASS** | API_INTEGRATION | `rpc_admin_verify_payment`, single receipt generation, ledger entries |
| **MVP-25** | Receipt and ledger | IMPLEMENTED | **PASS** | DATABASE / SMOKE | Immutable receipts, `verified_ledger_entries`, poisha integer balance |
| **MVP-26** | Refund management | IMPLEMENTED | **PASS** | API_INTEGRATION | `rpc_admin_refund_payment`, `PARTIALLY_REFUNDED`, cumulative accounting |
| **MVP-27** | Custom quote management | IMPLEMENTED | **PASS** | DOMAIN / UNIT | `rpc_request_quote`, `rpc_admin_offer_quote`, `rpc_accept_quote` |
| **MVP-28** | Manual fulfillment | IMPLEMENTED | **PASS** | UI / DATABASE | `rpc_admin_update_order_state`, IN_PROGRESS -> DELIVERED -> COMPLETED |
| **MVP-29** | Private deliverable upload | IMPLEMENTED | **PASS** | STORAGE / UNIT | `rpc_admin_publish_delivery`, `deliveries/{orderId}` storage isolation |
| **MVP-30** | Delivery and revision workflow | IMPLEMENTED | **PASS** | UNIT / DOMAIN | `revisions_used < revision_allowance` enforced; signed URL download |
| **MVP-31** | Subscription purchase | IMPLEMENTED | **PASS** | API_INTEGRATION | Initial order checkout, payment verification, cycle 1 allocation |
| **MVP-32** | Manual subscription activation | IMPLEMENTED | **PASS** | API_INTEGRATION | `rpc_admin_activate_subscription`, active period set to 30 days |
| **MVP-33** | Paid subscription renewal | IMPLEMENTED | **PASS** | API_INTEGRATION | `rpc_request_subscription_renewal`, distinct renewal order, cycle 2 activation |
| **MVP-34** | Entitlement reconciliation | IMPLEMENTED | **PASS** | API_INTEGRATION | `UNDERFUNDED_REVIEW` flag, `rpc_admin_reconcile_subscription_entitlement` |
| **MVP-35** | Customer support | IMPLEMENTED | **PASS** | UI / DATABASE | `rpc_create_support_thread`, `rpc_reply_support_thread`, order linkage |
| **MVP-36** | In-app notifications | IMPLEMENTED | **PASS** | UI / DATABASE | `notifications` table, auto-dispatch on order/payment/delivery transitions |
| **MVP-37** | Founder Command Center | IMPLEMENTED | **PASS** | BROWSER_UI | `AdminDashboard.tsx`, `AdminOperationsPages.tsx`, queues & metrics |
| **MVP-38** | Catalog administration | IMPLEMENTED | **PASS** | UI / DATABASE | `rpc_admin_upsert_service_draft`, availability & publication controls |
| **MVP-39** | Price approval | IMPLEMENTED | **PASS** | UNIT / UI | `adminListCatalogDrafts()`, `rpc_admin_upsert_rate_draft`, monotonic versioning |
| **MVP-40** | Payment receiver administration | IMPLEMENTED | **PASS** | UI / DATABASE | `rpc_admin_configure_payment_method`, terms gate, QR upload |
| **MVP-41** | Universal policy administration | IMPLEMENTED | **PASS** | UI / DATABASE | `rpc_admin_save_content`, version tracking, policy summary |
| **MVP-42** | Basic business analytics | IMPLEMENTED | **PASS** | UI / FRONTEND | Gross verified, refunds, net receipts, active subscriptions, orders |
| **MVP-43** | Founder MFA | IMPLEMENTED | **PASS** | DATABASE / SMOKE | `msit_is_founder_aal2()` enforced across all administrative RPCs and tables |
| **MVP-44** | Tenant isolation | IMPLEMENTED | **PASS** | DATABASE / RLS | RLS policies enforce `owner_id = auth.uid()` across all customer tables |
| **MVP-45** | Bangla and English localization | IMPLEMENTED | **PASS** | UI / BROWSER | Bilingual dictionary, numeral formatting, language toggle |
| **MVP-46** | Responsive design | IMPLEMENTED | **PASS** | BROWSER_UI | Verified across 360px, 390px, 768px, 1024px, 1440px viewports |
| **MVP-47** | Accessibility | IMPLEMENTED | **PASS** | BROWSER_UI | Semantic HTML, ARIA labels, focus states, keyboard navigation |
| **MVP-48** | Installable PWA | IMPLEMENTED | **PASS** | PWA / BUILD | `vite-plugin-pwa`, manifest, service worker shell precache |
| **MVP-49** | Hosted Supabase integration | PARTIALLY_IMPLEMENTED | **BLOCKED** | HOSTED_STAGING | Migrations 0001–0011 prepared; remote push blocked on founder CLI auth |
| **MVP-50** | Vercel deployment and domain | PARTIALLY_IMPLEMENTED | **PASS** | VERCEL_API | Preview live; commercial plan transfer to Pro `db-x-codex` documented |
| **MVP-51** | Source control and CI | IMPLEMENTED | **PASS** | CI_RUNNER | GitHub Actions run 46376276765 succeeded; `feat/ag03-complete-mvp-release` |
| **MVP-52** | Backup and operational recovery | IMPLEMENTED | **PASS** | STATIC / RUNBOOK | Documented in `docs/BACKUP_AND_ROLLBACK_GUIDE.md` |
| **MVP-53** | Founder operational acceptance | PARTIALLY_IMPLEMENTED | **NOT_RUN** | FOUNDER_UAT | 20-step UAT runbook prepared; awaiting founder staging execution |
| **MVP-54** | Commercial configuration approval | PARTIALLY_IMPLEMENTED | **NOT_RUN** | FOUNDER_DECISION | Pending founder approval of live prices and receiver destination accounts |
| **MVP-55** | Authorized production release | PARTIALLY_IMPLEMENTED | **NOT_RUN** | PRODUCTION | Production deployment held until founder authorization |
