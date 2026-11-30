# AG-02 Source Audit — MeticulouSaaS IT

- **Work Order:** AG-02 (CIO Master Execution Directive V6.0)
- **Branch:** `feat/ag01-local-integration-deployment`
- **Starting `origin/main` SHA:** `95242a69776ae50b2a37e2c01249c49fb817801a`

## Root Causes Identified & Resolved
1. **Confirmed `PAYMENT_QR` CI Failure (`scripts/edge-runtime-test.ts:128`):**
   - `private-file-access` enforces `if (!body.order_id || !body.method_id)` (`400`) before evaluating payment-method availability (`404`). The previous test omitted `order_id`.
   - Rebuilt `scripts/edge-runtime-test.ts` with separated Tests A–I (missing `order_id` -> `400`, disabled method on owned order -> `404`, enabled QR on owned order -> `200` + Storage download, cross-tenant -> `403`, paid order -> `403`, missing QR object -> non-200, Founder AAL1 -> `403`, Founder AAL2 -> `200`, tampered JWT -> `401`) plus `PROOF`, `ASSET`, `DELIVERY`, and `catalog-import` checks.
2. **Edge Function CORS Hardening (`catalog-import/index.ts`, `private-file-access/index.ts`):**
   - Replaced localhost regex fallback with explicit `ALLOWED_ORIGINS` + `APP_URL` exact-origin allowlist, returning HTTP `403` JSON with zero `Access-Control-Allow-Origin` header on untrusted origins, and retaining `Vary: Origin` + `Cache-Control: no-store`.
3. **Production Bug in `catalog-import/index.ts` (`serviceClient` vs `callerClient`):**
   - `rpc_admin_apply_catalog_import` (`0006`) checks `IF current_user <> 'service_role' AND NOT public.msit_is_founder_aal2()`. Inside a `SECURITY DEFINER` function, `current_user` is `postgres`, so `serviceClient.rpc(...)` failed `403`. Switched to `callerClient.rpc(...)` so PostgreSQL `msit_is_founder_aal2()` enforces the verified Founder AAL2 JWT directly.
4. **Bundle Secret Scanner (`scripts/verify-assets.ts` & `src/domain/sqlMigrations.test.ts`):**
   - Replaced broad JWT regex rejection with JWT payload inspection: rejects `service_role`, session JWTs (`sub`), and unrecognized JWTs while permitting only an `anon` JWT that exactly matches `VITE_SUPABASE_ANON_KEY`. Added unit test coverage (test #27).
5. **Mode C Transactional E2E (`scripts/e2e-integration.ts`) & CI Pipeline (`.github/workflows/ci.yml`):**
   - Replaced CPU busy-wait `sleepSync` with async `waitFor`, added real TOTP AAL2 enrollment, full customer/founder/delivery/subscription/quote/cross-tenant assertions, and wired Configured Non-Demo Build + Mode C E2E into CI.
6. **Vercel & Git History Audit (Read-Only):**
   - Verified `db-x-codex` (`pro` plan) hosts 6 projects (`cusinier`, `ai-shala`, `pawbond-mvp-app`, `moonopoly`, `freakin-si`, `vibe-coder`) with no `meticulousaas` collision.
   - Git history scan: `0` tracked `.env*` files.
7. **Supabase Database Linter Error `0010_security_definer_view` (`0010_security_invoker_views.sql`):**
   - Supabase flagged `public.content_settings_public_view`, `public.rate_options_public_view`, and `public.payment_methods_authorized_view` as `SECURITY DEFINER`.
   - Created forward-only migration `supabase/migrations/0010_security_invoker_views.sql` setting `security_invoker = true` and configuring appropriate table grants and RLS read policies.
8. **Edge Function Vary Header Assertion (`scripts/edge-runtime-test.ts`):**
   - CI Step 13 returned `Vary: Accept-Encoding, Origin` due to Deno compression negotiation. Updated line 167 to parse RFC 7231 comma-separated tokens and verify that `origin` is included.
9. **Environment Variable Alignment (Vercel Legacy Compatibility):**
   - Added static fallback in `src/data/supabaseClient.ts` and `scripts/verify-assets.ts` to support legacy `VITE_PUBLIC_SUPABASE_*` if present, without restoring dynamic `import.meta.env` access.
