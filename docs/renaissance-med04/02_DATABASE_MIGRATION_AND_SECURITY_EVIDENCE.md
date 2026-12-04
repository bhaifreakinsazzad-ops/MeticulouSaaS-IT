# PROJECT RENAISSANCE — PHASE IV (MED-04)
## 02 — DATABASE MIGRATION AND SECURITY EVIDENCE REPORT

**Directive:** MED-04 (Version 4.0)  
**Database Target:** Supabase PostgreSQL 15+ (Migrations `0001`–`0019`)  
**Security Model:** Fail-Closed RLS, PKCE Auth, Founder AAL2 TOTP MFA (`msit_is_founder_aal2()`), Atomic Idempotency, `security_invoker` Views  
**Date:** 2026-12-04

---

### 1. Monotonic Forward-Only Migration Inventory

All nineteen SQL migrations reside in `supabase/migrations/` in strict monotonic numeric order. Historical migrations `0001` through `0018` remain untouched; MED-04 database changes were added forward-only in `0019`:

```text
0001_core_identity_and_businesses.sql
0002_catalog_versioning_and_imports.sql
0003_commerce_ledger_and_subscriptions.sql
0004_fulfillment_support_audit_storage.sql
0005_rpc_transactions.sql
0006_commerce_financial_hardening.sql
0007_rls_privileges_and_storage_hardening.sql
0008_atomic_idempotency_pricing_allocations.sql
0009_rls_storage_and_receiver_hardening.sql
0010_security_invoker_views.sql
0011_public_catalog_security_boundary.sql
0012_uni01_qr_binding_and_price_occ.sql
0013_uni02_trusted_qr_and_occ.sql
0014_uni03_strict_qr_and_occ.sql
0015_uni04_trusted_qr_validation.sql
0016_delivery_revision_supersession.sql
0017_public_contact_settings.sql
0018_public_contact_security_boundary.sql
0019_engagement_requirements_and_structured_context.sql
```

Verified locally by `src/domain/sqlMigrations.test.ts` (18 static SQL/Edge/bundle verification tests passing inside the `147`-test suite).

---

### 2. Migration 0019 Technical Specifications

**File:** `supabase/migrations/0019_engagement_requirements_and_structured_context.sql`  
**Scope:** Resolves `R04-02` trigger privilege hardening, `R04-03` persisted engagement onboarding, `R04-04` structured `commercial_context`, and `R04-05` cross-tenant link isolation.

#### 2.1 Function Privilege Hardening (0018 Follow-Up)
```sql
REVOKE ALL ON FUNCTION public.msit_sync_published_content_settings() FROM PUBLIC, anon, authenticated;
```
Prevents direct RPC invocation of the internal `0018` trigger synchronization function from PostgREST roles.

#### 2.2 Structured Commercial Context (`quotes` & `orders`)
- Adds `commercial_context jsonb NOT NULL DEFAULT '{}'::jsonb` to `public.quotes` and `public.orders`.
- Introduces `public.msit_sanitize_commercial_context(p_ctx jsonb)` enforcing `jsonb_typeof(v_clean) = 'object'` and `octet_length(v_clean::text) <= 8192` (with execute privileges revoked from `PUBLIC, anon, authenticated`).
- Updates `rpc_request_quote(p_items, p_brief_notes, p_commercial_context)`, `rpc_create_order(..., p_commercial_context)`, `rpc_accept_quote(...)`, and `msit_hydrate_order_json(p_order_id)` while retaining all `0008` advisory-lock idempotency, sorted `FOR SHARE` locking, and anti-double-billing invariants.

#### 2.3 Persisted `public.engagement_requirements` Table & RLS
- **Statuses enforced via CHECK:** `'NOT_REQUIRED'`, `'REQUIRED'`, `'SUBMITTED'`, `'REVIEW_PENDING'`, `'APPROVED'`, `'REJECTED'`, `'COMPLETED'`, `'BLOCKED'`.
- **Categories enforced via CHECK:** `'PROFILE'`, `'BRAND_LOGO'`, `'PRODUCT_SKU'`, `'DOMAIN_ACCESS'`, `'COPY_DECK'`, `'GOAL_BRIEF'`, `'TRACKING_CONSENT'`, `'CUSTOM'`.
- **Parent constraint:** `CONSTRAINT chk_eng_req_parent CHECK (order_id IS NOT NULL OR quote_id IS NOT NULL)` with partial unique indexes `uq_eng_req_order_key` and `uq_eng_req_quote_key`.
- **RLS & Privileges:** Row-level security enabled (`engagement_requirements_owner_or_founder_read`: `owner_id = auth.uid() OR public.msit_is_founder_aal2()`). Direct `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE` revoked from `PUBLIC`, `anon`, and `authenticated`.

#### 2.4 Cross-Tenant Asset & SKU Isolation Trigger
Trigger `trg_msit_guard_engagement_requirement_links` executes `public.msit_guard_engagement_requirement_links()` `BEFORE INSERT OR UPDATE ON public.engagement_requirements`:
- Verifies `order_id` belongs to `NEW.owner_id` (else `FORBIDDEN`).
- Verifies `quote_id` belongs to `NEW.owner_id` (else `FORBIDDEN`).
- Verifies `linked_asset_id` belongs to `public.business_assets` with `owner_id = NEW.owner_id` (else `FORBIDDEN`).
- Loops over `linked_product_ids[]` and verifies every UUID belongs to `public.business_products` with `owner_id = NEW.owner_id` (else `FORBIDDEN`).

#### 2.5 Auto-Provisioning Engine (`msit_provision_order_requirements`)
Triggered via `trg_msit_provision_order_requirements` (`AFTER INSERT ON public.orders`, plus idempotent backfill for non-cancelled prior orders):
1. Always seeds `BUSINESS_PROFILE` (`PROFILE`), auto-marked `COMPLETED` if `public.businesses` already holds verified business name (>= 2 chars) & non-empty industry, else `REQUIRED`.
2. Matches order scope/context against 4 domain branches + generic fallback:
   - Storefront / LaunchSite (`W03|K01|K02|LAUNCHSITE|STOREFRONT|COMMERCE`) -> `STOREFRONT_BRAND_LOGO`, `STOREFRONT_CATALOG_SKUS`, `STOREFRONT_LAUNCH_BRIEF`
   - Web / Landing / Booking (`W01|W02|W04|P06|WEBSITE|LANDING|BOOKING`) -> `WEB_BRAND_ASSETS`, `WEB_COPY_GOAL_BRIEF`
   - Brand / Docs / Pitch (`B0[1-6]|D0[1-4]|K08|K09|BRAND|LOGO|PITCH|DECK|SLIDE`) -> `CREATIVE_SOURCE_ASSETS`, `CREATIVE_COPY_OUTLINE`
   - Growth / Tracking (`G0[1-6]|AD011|P0[1-5]|PIXEL|SEO|GROWTH|TRACKING`) -> `GROWTH_TRACKING_ACCESS`
   - Default fallback -> `SCOPE_REQUIREMENTS_BRIEF` + optional `OPTIONAL_SUPPORTING_FILES` (`NOT_REQUIRED`)

#### 2.6 Customer & Founder RPCs
- `rpc_submit_engagement_requirement(p_requirement_id, p_submission_note, p_linked_asset_id, p_linked_product_ids)`:
  - Validates caller session (`auth.uid()`), ownership (`v_req.owner_id = v_uid`), mutable parent order state (not `CANCELLED`/`COMPLETED`), tenant ownership of attached asset/SKUs (max 25 SKUs), and non-empty submission payload (note >= 3 chars or attachment).
  - Transitions status to `REVIEW_PENDING` (when `required = true`) or `SUBMITTED` (optional) and records an `audit_events` entry.
- `rpc_admin_review_engagement_requirement(p_requirement_id, p_decision, p_review_note)`:
  - Enforces `public.msit_is_founder_aal2()` (`FORBIDDEN` otherwise).
  - Restricts `p_decision` to `'APPROVED' | 'COMPLETED' | 'REJECTED' | 'BLOCKED'`, requiring >= 5-char `review_note` for `REJECTED` or `BLOCKED`.
  - Updates `engagement_requirements`, notifies the owner pointing to `/app/orders/<order_id>`, and writes an `audit_events` row.

---

### 3. Smoke Suite & Upgrade Rehearsal Coverage

#### 3.1 `supabase/tests/rls_and_ledger_smoke.sql`
Extended during MED-04 with SQL smoke assertions for `0018` and `0019`:
- `0018`: Verifies `anon`, `CUSTOMER`, and `FOUNDER_ADMIN (aal1)` cannot directly `SELECT` draft `public.content_settings`, while `content_settings_public_view` / `published_content_settings` expose only published contact channels and `rpc_admin_get_content()` unlocks under Founder `aal2`.
- `0019`: Verifies `engagement_requirements` auto-provisioning on order creation, cross-tenant `Customer #2` asset linkage raising `FORBIDDEN`, `rpc_submit_engagement_requirement` transition to `REVIEW_PENDING`, `rpc_admin_review_engagement_requirement` `aal2` gate + status decision (`APPROVED`), and `commercial_context` propagation across `rpc_request_quote` -> `rpc_admin_offer_quote` -> `rpc_accept_quote`.
- Preserves static smoke invariants verified by `sqlMigrations.test.ts`: disposable opt-in guard (`msit.allow_smoke_test`), **exactly 1** negative `UPDATE public.rate_options` (`insufficient_privilege`), and **0** calls to `msit_hydrate_subscription_json(`.

#### 3.2 Upgrade Rehearsal Plan (`scripts/verify-migration-upgrades.ts`)
Executed locally with `--plan-only`:
```text
[verify-migration-upgrades] Discovered 19 monotonic migrations (0001..0019).
  - Baseline 0001..0005 -> 0019: 5 initial, 14 upgraded via supabase migration up
  - Baseline 0001..0016 -> 0019: 16 initial, 3 upgraded via supabase migration up
  - Baseline 0001..0017 -> 0019: 17 initial, 2 upgraded via supabase migration up
  - Baseline 0001..0018 -> 0019: 18 initial, 1 upgraded via supabase migration up
[verify-migration-upgrades] --plan-only verified without DB execution.
```

---

### 4. Verification Boundary Disclosure (Local vs CI `db-integration`)

| Check | Local Sandbox Status | CI (`db-integration`) Gate |
|---|---|---|
| Static SQL syntax, privilege & smoke-guard assertions (`sqlMigrations.test.ts`) | **PASSED (18/18 tests)** | Executed inside `verify` job (`npm test`) |
| Migration upgrade plan discovery (`verify-migration-upgrades.ts --plan-only`) | **PASSED (exit 0)** | Full live execution via `npm run test:db:upgrades` |
| Edge Function static CORS / JWT AAL2 / status mapping (`sqlMigrations.test.ts`) | **PASSED** | Live Edge Function runtime suite (`npm run test:edge`) |
| Live PostgreSQL `supabase db reset`, `seed.sql` idempotency, `rls_and_ledger_smoke.sql`, `test:db:concurrency`, `test:recovery` | **CI / STAGING PENDING** (no Docker / `psql` / `supabase` CLI in preview sandbox) | Required passing steps in `.github/workflows/ci.yml` (`db-integration` job) |
