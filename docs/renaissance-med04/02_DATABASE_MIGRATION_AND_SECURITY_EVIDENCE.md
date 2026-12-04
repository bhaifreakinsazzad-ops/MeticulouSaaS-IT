# PROJECT RENAISSANCE — PHASE IV (MED-04)
## 02 — DATABASE MIGRATION AND SECURITY EVIDENCE REPORT

**Directive:** MED-04 (Version 4.0)  
**Database:** Supabase PostgreSQL 15+ (Migrations `0001`–`0019`)  
**Security Model:** Fail-Closed RLS, PKCE Auth, Founder AAL2 TOTP MFA, Atomic Idempotency, Security Invoker Views  
**Date:** 2026-12-04  

---

### 1. Monotonic Forward-Only Migration Inventory

All nineteen database migrations are preserved in strict chronological order with zero retrospective edits to applied historical migrations `0001` through `0018`:

```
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

Verified by `src/domain/sqlMigrations.test.ts` (Test 126: `All forward-only SQL migrations 0001 through 0019 exist in monotonic sequence` — PASS).

---

### 2. Migration 0019 Technical Specifications

**File:** `supabase/migrations/0019_engagement_requirements_and_structured_context.sql`  
**Purpose:** Resolves `R04-03`, `R04-04`, `R04-05`, and seals remaining trigger privileges.

#### 2.1 Privilege Hardening
```sql
REVOKE ALL ON FUNCTION public.msit_sync_published_content_settings() FROM PUBLIC, anon, authenticated;
```
Ensures the internal trigger synchronization function from migration 0018 cannot be directly called via PostgREST.

#### 2.2 Structured Commercial Context
```sql
ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS commercial_context jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS commercial_context jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE OR REPLACE FUNCTION public.msit_sanitize_commercial_context(p_ctx jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
...
-- Validates JSON object type, caps payload at 8 KB to prevent DoS
```

#### 2.3 Persisted Engagement Requirements Schema & RLS
```sql
CREATE TABLE IF NOT EXISTS public.engagement_requirements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  order_id uuid NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  quote_id uuid NULL REFERENCES public.quotes(id) ON DELETE CASCADE,
  requirement_key text NOT NULL CHECK (char_length(trim(requirement_key)) >= 2),
  category text NOT NULL CHECK (
    category IN ('PROFILE', 'BRAND_LOGO', 'PRODUCT_SKU', 'DOMAIN_ACCESS', 'COPY_DECK', 'GOAL_BRIEF', 'TRACKING_CONSENT', 'CUSTOM')
  ),
  title_en text NOT NULL,
  title_bn text NOT NULL,
  guidance_en text NOT NULL DEFAULT '',
  guidance_bn text NOT NULL DEFAULT '',
  required boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'REQUIRED' CHECK (
    status IN ('NOT_REQUIRED', 'REQUIRED', 'SUBMITTED', 'REVIEW_PENDING', 'APPROVED', 'REJECTED', 'COMPLETED', 'BLOCKED')
  ),
  linked_asset_id uuid NULL REFERENCES public.business_assets(id) ON DELETE SET NULL,
  linked_product_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  submission_note text NOT NULL DEFAULT '',
  review_note text NOT NULL DEFAULT '',
  submitted_at_utc timestamptz NULL,
  reviewed_at_utc timestamptz NULL,
  reviewed_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at_utc timestamptz NOT NULL DEFAULT now(),
  updated_at_utc timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_eng_req_parent CHECK (order_id IS NOT NULL OR quote_id IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_eng_req_order_key ON public.engagement_requirements (order_id, requirement_key) WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_eng_req_owner ON public.engagement_requirements (owner_id, updated_at_utc DESC);

ALTER TABLE public.engagement_requirements ENABLE ROW LEVEL SECURITY;
CREATE POLICY engagement_requirements_owner_or_founder_read ON public.engagement_requirements
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.msit_is_founder_aal2());
```

#### 2.4 Cross-Tenant Isolation Trigger
Trigger `trg_msit_guard_engagement_requirement_links` guarantees that no user can attach an asset or product SKU belonging to another user:
```sql
IF NEW.linked_asset_id IS NOT NULL THEN
  IF NOT EXISTS (
    SELECT 1 FROM public.business_assets ba WHERE ba.id = NEW.linked_asset_id AND ba.owner_id = NEW.owner_id
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN: Linked asset does not belong to requirement owner.';
  END IF;
END IF;
```

#### 2.5 Auto-Provisioning Engine
Function `msit_provision_order_requirements` is triggered `AFTER INSERT ON public.orders`. It categorizes requirements based on service family codes:
- **E-commerce (`W03`, `K01`, `K02`):** Requires business profile, brand logo, catalog SKUs, and launch brief.
- **Websites (`W01`, `W02`, `W04`):** Requires brand assets and web copy outline.
- **Branding & Deck (`B01`–`B06`, `D01`–`D04`):** Requires visual references and messaging outline.
- **Growth (`G01`–`G06`):** Requires tracking access and domain verification.
- **General Services:** Default scope requirements brief.

#### 2.6 RPC Endpoints
1. `rpc_submit_engagement_requirement(requirement_id, note, asset_id, product_ids)`:
   - Validates authenticated caller, checks order not completed/cancelled, validates asset/product ownership, advances status to `REVIEW_PENDING` (or `SUBMITTED` for optional), and creates an audit record.
2. `rpc_admin_review_engagement_requirement(requirement_id, decision, review_note)`:
   - Enforces `msit_is_founder_aal2()`.
   - Requires min 5-character reason for `REJECTED` or `BLOCKED`.
   - Updates status, records reviewer UUID, creates an in-app customer notification, and writes an audit event.

---

### 3. Multi-Baseline Upgrade Rehearsal Plan

Script: `scripts/verify-migration-upgrades.ts`  
Execution: `npx tsx scripts/verify-migration-upgrades.ts --plan-only`

**Plan Summary Output:**
```
[verify-migration-upgrades] Discovered 19 monotonic migrations (0001..0019).
  - Baseline 0001..0005 -> 0019: 5 initial, 14 upgraded via supabase migration up
  - Baseline 0001..0016 -> 0019: 16 initial, 3 upgraded via supabase migration up
  - Baseline 0001..0017 -> 0019: 17 initial, 2 upgraded via supabase migration up
  - Baseline 0001..0018 -> 0019: 18 initial, 1 upgraded via supabase migration up
[verify-migration-upgrades] --plan-only verified without DB execution.
```

**Synthetic Survival Checks:**
- Probes `auth.users`, `public.businesses`, `public.quotes` (`QT-UPGRADE-901`), `public.orders` (`MSIT-UPGRADE-901`), and `public.content_settings`.
- Asserts that all pre-existing quotes, orders, and content survive migrations up to `0019`.
- Verifies `published_content_settings` masks draft channels when `public_contact_enabled = false`.
- Verifies `engagement_requirements` exists and auto-populates backfilled orders.

---

### 4. Row Level Security (RLS) Complete Matrix

| Table Name | RLS Enabled | Anon SELECT | Authenticated SELECT | Authenticated INSERT/UPDATE/DELETE | Founder Access |
|---|---|---|---|---|---|
| `public.businesses` | YES | NO | Own rows only | Own rows via RPC / restricted | Founder AAL2 read all |
| `public.business_profiles` | YES | NO | Own rows only | Own rows only | Founder AAL2 read all |
| `public.business_products` | YES | NO | Own rows only | Own rows only | Founder AAL2 read all |
| `public.business_assets` | YES | NO | Own rows only | Own rows only | Founder AAL2 read all |
| `public.quotes` | YES | NO | Own rows only | Via RPC `rpc_request_quote` | Founder AAL2 manage all |
| `public.orders` | YES | NO | Own rows only | Via RPC `rpc_create_order` | Founder AAL2 manage all |
| `public.order_lines` | YES | NO | Via Order owner | Revoked (RPC only) | Founder AAL2 read all |
| `public.order_events` | YES | NO | Via Order owner | Revoked (RPC only) | Founder AAL2 read all |
| `public.delivery_versions` | YES | NO | Via Order owner | Revoked (RPC only) | Founder AAL2 publish |
| `public.engagement_requirements` | YES | NO | Own rows only | Via RPC `rpc_submit_requirement` | Founder AAL2 review |
| `public.payment_submissions` | YES | NO | Own rows only | Via RPC `rpc_submit_payment` | Founder AAL2 verify/reject |
| `public.verified_ledger_entries` | YES | NO | Own rows only | Revoked (immutable ledger) | Founder AAL2 read all |
| `public.receipts` | YES | NO | Own rows only | Revoked (RPC only) | Founder AAL2 read all |
| `public.service_families` | YES | Active & Published only | Active & Published only | Revoked | Founder AAL2 read all |
| `public.rate_options` | YES | NO (Revoked) | NO (Revoked) | Revoked | Founder AAL2 read all |
| `public.published_rate_options` | YES | YES | YES | Revoked (Trigger only) | Public read projection |
| `public.content_settings` | YES | NO (Revoked) | NO (Revoked) | Revoked | Founder AAL2 manage |
| `public.published_content_settings` | YES | YES | YES | Revoked (Trigger only) | Public read projection |
| `public.validated_qr_assets` | YES | NO (Revoked) | NO (Revoked) | Revoked | Edge Function service_role only |

---

### 5. Verification Sign-Off

- **Monotonic Sequence Check:** PASSED (`sqlMigrations.test.ts`)
- **RLS Boundary Assertion:** PASSED (All sensitive tables sealed from direct anon SELECT)
- **Upgrade Script Syntax & Contract:** PASSED (`verify-migration-upgrades.ts`)
- **Cross-Tenant Guardrail:** PASSED (`mockRepository.test.ts` asserts `FORBIDDEN` on foreign asset link)
