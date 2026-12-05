# PROJECT RENAISSANCE — MED-06: HOSTED REPAIR & RELEASE ASSURANCE

**Organization:** MeticulouSaaS IT™  
**Target Supabase Project:** `qovpnxibcdwfqltvbsgq` (`https://qovpnxibcdwfqltvbsgq.supabase.co`)  
**Target Vercel Production:** `meticulousaas` (`w9h-engineering`) / `https://app-meticulousaas.nonspot.shop`  
**GitHub Source Candidate:** `fix/renaissance-integrated-release` (PR #43 lineage)

---

## 1. Execution Scope & Container Boundary (WP-00)

Inside the AI Studio execution container (`/app/applet`):
- Source files, forward-only migrations (`0001`–`0021`), Edge Function sources, tests, and production bundle verification run locally against Node/Vite tooling.
- `.git` metadata, `gh` CLI, `supabase` CLI, local `psql`/Docker Postgres, and live Vercel deployment tokens are **not** mounted inside this sandbox. Accordingly, remote branch pushes, Supabase migration application (`db push`), Edge Function redeploys, and Vercel promotions remain founder-executed / CI-executed release actions documented below.

---

## 2. CI Failure Elimination & SQL Delimiter Guard (WP-01)

- **Root Cause Fixed:** CI job `47541419417` failed in `scripts/verify-migration-upgrades.ts` due to an unterminated PostgreSQL dollar-quoted block (`END $;` instead of `END $$;` at line 459).
- **Fix Applied:**
  - Corrected `END $;` to `END $$;` in `scripts/verify-migration-upgrades.ts`.
  - Added post-upgrade `0021` checks inside `buildPostUpgradeAssertionSql` asserting `search_path=` in `pg_proc.proconfig` across all four hardened functions and key-stripping in `msit_sanitize_commercial_context`.
  - Added an automated dollar-quote delimiter balance & `END $$;` integrity test in `src/domain/sqlMigrations.test.ts` scanning every `.sql` file in `supabase/migrations/` and `supabase/tests/`, plus generated upgrade harness SQL across historical baselines (`5, 16, 17, 19, 20`).
- **PR #43 Fixes Preserved:** Custom quote empty-cart brief routing (`QuoteNewPage.tsx`, `validation.ts`) and E2E draft continuity checks (`e2e-integration.ts`) remain intact.

---

## 3. Supabase Security, Migration `0020` & Forward Migration `0021` (WP-02 / WP-03)

### 3.1 Migration `0020` & Hosted Drift Reseal
`0020_reseal_content_settings_privileges.sql` reseals `public.content_settings` to Founder AAL2 only while guaranteeing anonymous and customer read access strictly via `public.published_content_settings` and `public.content_settings_public_view`.

### 3.2 Forward-Only Migration `0021_canonical_commercial_context_and_k02_requirements.sql`
1. **Supabase Security Advisor `search_path` Hardening:** Sets explicit `search_path` on all remaining functions:
   - `public.msit_payload_hash(jsonb)` -> `SET search_path = public, pg_temp`
   - `public.msit_guard_notification_update()` -> `SET search_path = public, pg_temp`
   - `public.msit_prevent_immutable_mutation()` -> `SET search_path = public, pg_temp`
   - `public.msit_sanitize_commercial_context(jsonb)` -> `STABLE SECURITY DEFINER SET search_path = public, auth, pg_temp` + `REVOKE ALL ... FROM PUBLIC, anon, authenticated`.
2. **Strict Commercial Context Sanitization:**
   - Strips unrecognized top-level keys, preserving only the canonical `StructuredCommercialContext` allowlist (`dept`, `service_id`, `rate_id`, `addon_ids`, `solution_id`, `plan_id`, `objective`, `mode`, `complexity`, `budget`, `timeline`, `scope_track`, `canonical_scope_focus`, `context_signature`, `source_route`).
   - Verifies referenced catalog IDs against `departments`, `service_families` (non-`ARCHIVED`), and `rate_options` (`CORE`/`SOLUTION`/`PLAN_TIER`/`ADDON`) and validates all enums and length bounds.
3. **Authoritative Union Provisioning & `K02` Remediation:**
   - Replaces brief-text/regex matching in `msit_provision_order_requirements(uuid)` with database-driven resolution across `orders.lines`, accepted `quotes.items`, `solution_components`, and `rate_options.parent_id`.
   - `K02` (*Founder Identity & Pitch Pack*, components `B01-LOGO`, `B01-GUIDE`, `D03-PROFILE`, `D04-KB`, `D05-COPY`) now provisions `CREATIVE_SOURCE_ASSETS` & `CREATIVE_COPY_OUTLINE` only — never `STOREFRONT_CATALOG_SKUS`.
   - Composite solutions (`K03`, `K04`, `K05`, `K06`) and mixed orders provision the true **union** of all matching requirement tracks.
   - `rpc_accept_quote(...)` now invokes `msit_provision_order_requirements(v_order_id)` **after** updating `quotes.accepted_order_id = v_order_id` so accepted quote items and solution components expand accurately.
   - Open non-completed orders receive safe forward reconciliation (inserting missing union requirements and removing only unsubmitted stale auto-rows without touching customer-submitted or founder-reviewed rows).
4. **Frontend Sync & Cleanup:**
   - `src/domain/onboarding.ts` and `src/data/mockRepository.ts` now expand `PUBLIC_CATALOG.solutions` (`K01`–`K14`) and `quotes.items` identically to SQL `0021`.
   - Removed orphaned/unused `src/pages/app/OrderRequirements.tsx` (`OrderDetail.tsx` renders inline `data-testid="order-requirements-section"`).

### 3.3 Hosted Supabase Operator Runbook (`qovpnxibcdwfqltvbsgq`)
Run in a credentialed operator shell linked to project `qovpnxibcdwfqltvbsgq`:
```bash
supabase link --project-ref qovpnxibcdwfqltvbsgq
supabase db push --include-all   # Applies 0020 and 0021 cleanly in forward order
```
After push, verify in Supabase Dashboard -> **Database -> Security Advisor** that `0` function-mutable-`search_path` warnings and `0` exposed raw-table warnings remain.

---

## 4. Edge Function & Hosting Parity (WP-05)

### 4.1 `validate-payment-qr` Drift Notice (CRITICAL BEFORE PRODUCTION PAYMENT QR CHANGES)
- **Hosted v3 vs Repo Parity Gap:** Hosted `validate-payment-qr` (v3) previously permitted JPEG/WEBP assets, whereas repository canonical `supabase/functions/validate-payment-qr/index.ts`, `supabase/functions/private-file-access/index.ts`, and migration `0015` enforce strict **PNG-only** validation with full `DecompressionStream('deflate')` verification.
- **Required Hosted Redeploy:**
```bash
supabase functions deploy validate-payment-qr --project-ref qovpnxibcdwfqltvbsgq --no-verify-jwt
supabase functions deploy private-file-access --project-ref qovpnxibcdwfqltvbsgq --no-verify-jwt
supabase functions deploy catalog-import --project-ref qovpnxibcdwfqltvbsgq --no-verify-jwt
```
*(Verify function secrets `ALLOWED_ORIGINS=https://app-meticulousaas.nonspot.shop`, `APP_URL=https://app-meticulousaas.nonspot.shop`, and `ALLOW_LOCAL_ORIGINS=false` in hosted production.)*

### 4.2 Vercel Deployment & Commercial Hold Gate
- **Domain:** `https://app-meticulousaas.nonspot.shop` (`vercel.json` enforces CSP, HSTS, `X-Frame-Options: DENY`, SPA rewrites excluding `/brand/`, `/assets/`, `/icons/`, `sw.js`, and `manifest.webmanifest`).
- **Required Vercel Production Environment:**
  - `VITE_DEMO_MODE=false` (fail-closed)
  - `VITE_SUPABASE_URL=https://qovpnxibcdwfqltvbsgq.supabase.co`
  - `VITE_SUPABASE_ANON_KEY=<anon_key_only>` (never service role key)
- **Commercial Hold Invariant:** Keep the canonical catalog baseline (`145` rates: `141 PRE_RELEASE`, `4 PILOT_GATE`, `0` active, `0` non-null prices) unpublished until explicit founder price/method authorization. Emblem `public/brand/MeticulousSaaS__Infinity_Globe_Emblem_86578265.png` remains verified at SHA-256 `865782657a4a444ad90a9827aed36daa0103a721308123c8c5bee47ea1db0862`.
