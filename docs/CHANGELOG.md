# Changelog — MeticulouSaaS IT (`FE-02 -> BE-01`)

All notable changes built on top of reviewed baseline commit `d15cc67258eab97d7273c2f37714b5b334544958` (`bhaifreakinsazzad-ops/MeticulouSaaS-IT`).

## Added (Backend, Security & QA)
- **Supabase PostgreSQL Migrations (`supabase/migrations/`)**:
  - `0001_core_identity_and_businesses.sql`: Profiles, businesses, single-active `founder_roles` (`uq_single_active_founder_admin`), and `msit_is_founder_aal2()` helper.
  - `0002_catalog_versioning_and_imports.sql`: Catalog departments, services, plans, rates (`rate_options_public_view`), `addon_compatibility`, `rate_price_history`, `staging_import_batches`.
  - `0003_commerce_ledger_and_subscriptions.sql`: Quotes, orders, order items, disabled-by-default payment methods (`payment_methods_authorized_view`), isolated `payment_method_secrets`, payments, `verified_ledger_entries`, `receipts`, `subscriptions`, `content_settings_public_view`.
  - `0004_fulfillment_support_audit_storage.sql`: Deliveries, bounded revisions, support tickets/messages, notifications, `file_assets`, `audit_logs`, and private `msit-private` storage bucket policies.
  - `0005_rpc_transactions.sql`: Transactional `SECURITY DEFINER` RPCs (`rpc_create_order`, `rpc_submit_payment_proof`, `rpc_admin_verify_payment`, `rpc_admin_reject_payment`, `rpc_admin_refund_payment`, `rpc_admin_publish_delivery`, `rpc_request_revision`, `rpc_admin_activate_subscription`, `rpc_admin_update_order_status`, `rpc_admin_publish_rate_price`).
- **Supabase Edge Functions (`supabase/functions/`)**:
  - `catalog-import/index.ts`: Founder AAL2 catalog import verification/batch logging with strict origin allowlist CORS.
  - `private-file-access/index.ts`: Ownership/founder-verified 120s signed URL generator for `msit-private` with `Cache-Control: no-store`.
- **Canonical Importer, Seed & Verification Scripts (`scripts/`)**:
  - `scripts/import-catalog.ts`: Verified CLI (`--dry-run`, `--emit-sql`, `--apply`) validating SHA-256, `7/39/67/54/14/10/9` (`145` rows), formula-prefix sanitization, and draft-only guardrails.
  - `supabase/seed.sql`: Idempotent deterministic catalog & disabled payment-method seed.
  - `supabase/tests/rls_and_ledger_smoke.sql`: Non-destructive `BEGIN; ... ROLLBACK;` RLS, AAL2, tenant isolation, price-tampering, duplicate-ref, and refund smoke tests.
- **Automated Tests (`src/data/realRepository.test.ts` + expanded domain/mock tests)**:
  - Verified `16/16` unit & repository contract tests covering pricing, upload security, state machines, mock ledger parity, and `RealRepository` fail-closed guarantees.
- **Documentation (`README.md`, `docs/*.md`)**:
  - `ADR.md`, `DB_SCHEMA.md`, `API_CONTRACT.md`, `BACKEND_HANDOFF.md`, `SECURITY_MODEL.md`, `DEPLOYMENT_RUNBOOK.md`, `QA_EVIDENCE.md`, `RELEASE_READINESS.md`, `CHANGELOG.md`.

## Changed (Hardening & Fixes)
- **Production Bundle & Asset Hygiene**:
  - Moved internal reference attachments out of `public/` into gitignored `private/reference-docs/`.
  - Preserved unmodified `MSIT-LOGO-001` emblem at `/public/brand/MeticulousSaaS__Infinity_Globe_Emblem_86578265.png`.
  - Removed hardcoded demo credentials from `src/pages/commerce/AuthPages.tsx`; gated demo UI in `SolutionsPage`/`PlansPage` behind `isDemoMode`.
  - Added `validatePrivateUploadFile` (`image/png,image/jpeg,image/webp`) to `LaunchSitePreviewPage` logo uploads.
- **Repository & Catalog Compatibility Fixes**:
  - Fixed `RealRepository.searchCatalog` department filtering on `core_rates` and added explicit generic type parameters to `mapSupabaseError<T>()`.
  - Added Node 22 `typeof navigator.onLine === 'boolean'` guard in `RealRepository` and `MockRepository`.
  - Removed overly restrictive `service_families(id)` FK on `addon_compatibility.parent_service_id` so plan-compatible add-ons (`P01..P09`) seed cleanly.
  - Aligned SQL `normalizePaymentReference` regex (`[^A-Za-z0-9-]`) with TypeScript `src/domain/stateMachines.ts`.
  - Tightened `scripts/verify-assets.ts` BD mobile regex boundary to avoid Three.js float false positives while scanning `dist/` for demo/secret leaks.
  - Excluded `supabase` from frontend `tsconfig.json` typecheck scope.
