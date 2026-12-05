# MED-06 · 02 — Database Schema, Migrations & RLS Audit

**Release Classification:** `FRONTEND VERIFIED — BACKEND INTEGRATION PENDING`

---

## 1. Monotonic Migration Chain (`0001`–`0021`)
Static verification via `npx tsx scripts/verify-migration-upgrades.ts --plan-only` and `src/domain/sqlMigrations.test.ts` confirms `21` strictly monotonic SQL migrations under `supabase/migrations/`:
- Applied migrations `0001`–`0019` remain untouched (forward-only invariant preserved).
- `0020_reseal_content_settings_privileges.sql`: reseals raw `public.content_settings` access exclusively to Founder AAL2 while exposing fail-closed public fields solely via `public.published_content_settings` and `public.content_settings_public_view` (`security_invoker`).
- `0021_canonical_commercial_context_and_k02_requirements.sql`:
  - Hardens `search_path` (`SET search_path = public, pg_temp` / `public, auth, pg_temp`) on `msit_payload_hash`, `msit_guard_notification_update`, `msit_prevent_immutable_mutation`, and `msit_sanitize_commercial_context`.
  - Enforces strict allowlist validation on `StructuredCommercialContext` (`dept`, `service_id`, `rate_id`, `addon_ids`, `solution_id`, `plan_id`, `objective`, `mode`, `complexity`, `budget`, `timeline`, `scope_track`, `canonical_scope_focus`, `context_signature`, `source_route`).
  - Replaces brief-keyword heuristics in `msit_provision_order_requirements(uuid)` with database-driven expansion across `orders.lines`, `quotes.items`, `solution_components`, and `rate_options.parent_id`, ensuring `K02` provisions identity/copy tracks without storefront SKU requirements and composite bundles compute union requirements.

---

## 2. CI Historical Migration Harness Fix
- Resolved `END $;` dollar-quote termination error in `scripts/verify-migration-upgrades.ts` (replaced with `END $$;`).
- Added automated balanced dollar-quote verification in `src/domain/sqlMigrations.test.ts` covering all `.sql` files in `supabase/migrations/`, `supabase/tests/`, and dynamically planned upgrade baselines (`0001..0005`, `0001..0016`, `0001..0017`, `0001..0020` -> latest `0021`).

---

## 3. Pending Live Postgres / Supabase Verification
Live PostgreSQL execution in CI / Antigravity still required:
- `npm run test:db:upgrades` against disposable local Postgres / Supabase CLI.
- `npm run test:db:concurrency` and `supabase/tests/rls_and_ledger_smoke.sql` against disposable DB only.
- `supabase db push --include-all` against `qovpnxibcdwfqltvbsgq`, followed by Supabase Security Advisor verification (`0` mutable search_path warnings, `0` unguarded view/table warnings).
