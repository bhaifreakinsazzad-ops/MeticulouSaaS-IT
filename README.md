# MeticulouSaaS IT — C6 Staging Release Candidate

**Status:** `STAGING RELEASE CANDIDATE — CODE & BROWSER VERIFIED; LIVE SUPABASE STAGING DB & GIT PUSH PENDING`  
**CIO-Reviewed Baseline Commit:** `97a0afebb60d662da89ea68fa84a71c336b89b56`  
**Tagline:** *Every Digital Need. One Intelligent Solution.* · **Signature:** *Powered by Synthetic Intelligence*

## Overview
Bilingual (`bn` primary + `en` toggle) Progressive Web Application implementing the MeticulouSaaS IT Neo-Renaissance Futurism design system, 7-department / 39-service marketplace, interactive configurator, LaunchSite local brand customizer, cart & manual payment workflows, tenant-isolated customer workspace, single-founder AAL2 admin command center, and hardened Supabase PostgreSQL + Auth + RLS + Private Storage + Edge Functions backend.

### C6 Hardening Highlights
- **Forward-Only Database & Financial Hardening (`0006` & `0007`)**:
  - Actor+operation-scoped `idempotency_records` with SHA-256 payload conflict detection.
  - Method-aware `msit_normalize_payment_reference` and append-only `verified_payment_references` permanently locked even after partial or full refunds.
  - Partial refunds (`PARTIALLY_REFUNDED` -> `REFUNDED`), `refund_records`, `orders.overpayment_minor`, non-auto-cancelling refund flow, and truthful Gross / Refunded / Net founder revenue metrics.
  - Quote offer versioning (`offer_version`) with mandatory policy consent capture (`AcceptQuoteInput`).
  - Dedicated `subscription_billing_cycles` (1-to-1 cycle-to-order linkage, `FIXED_30_DAYS`) requiring paid renewal orders before cycle activation.
  - Delivery superseding (`delivery_versions.superseded`), monotonic `rate_version_seq`, protected `payment_method_secrets` with mandatory founder commercial terms gate (`rpc_admin_configure_payment_method`), and order-scoped `rpc_get_order_payment_instructions`.
  - Direct `rate_options` table read bypass closed (`rate_options_public_view`), column-level `notifications` updates (`read_at_utc` + trigger), append-only immutability triggers (`msit_prevent_immutable_mutation`), and explicit `PUBLIC`/`anon` RPC revokes.
- **Hardened Edge Functions & CI**:
  - Base64url JWT `aal2` verification, strict `APP_URL` CORS allowlists, `Cache-Control: no-store`, transactional `catalog-import` (`dry_run` default), and `private-file-access` (`DELIVERY | PROOF | ASSET | PAYMENT_QR`).
  - Stale `dev-dist/` artifacts removed and guarded by `verify:assets`; `.github/workflows/ci.yml` pinned (`bun 1.4.4`, `node 22.23.5`, `supabase 2.22.6`) with `verify`, `db-integration`, and `browser-e2e` jobs.
- **Real Browser & Unit Verification**:
  - `22/22` unit/repository/static-SQL tests passing; `12/12` fail-closed production browser E2E checks + `15/15` interactive demo browser E2E checks passing (`0px` overflow across `360/390/768/1440`, `0` console errors).

### Commercial & Security Boundaries
- Official emblem (`MSIT-LOGO-001`) preserved unmodified at `/public/brand/MeticulousSaaS__Infinity_Globe_Emblem_86578265.png` (`SHA-256: 865782657a4a444ad90a9827aed36daa0103a721308123c8c5bee47ea1db0862`).
- All **145 canonical source rate rows** (`67` core + `54` add-ons + `14` solutions + `10` plans across `9` families; `141` `PRE_RELEASE`, `4` `PILOT_GATE`) remain `active: false` and `price_minor: null` until explicit founder approval.
- All 5 manual payment rails remain disabled until configured by the founder under AAL2 MFA with explicit commercial terms confirmation.

## Setup, Commands & Verification

```bash
# 1. Install dependencies from frozen bun.lock (Bun 1.4.4 / Node.js v22.23.5)
bun install --frozen-lockfile

# 2. Validate typecheck, unit/SQL tests, and canonical catalog dry-run
npm run typecheck
npm test
npm run import:catalog -- --dry-run

# 3. Build & verify fail-closed production bundle (VITE_DEMO_MODE=false)
VITE_DEMO_MODE=false npm run build
VITE_DEMO_MODE=false npm run verify:assets

# 4. Run real browser E2E verification against local dev/preview server
BASE_URL=http://127.0.0.1:3000 npm run test:e2e

# 5. Apply Supabase migrations (0001-0007), seed & disposable-DB smoke suite on staging
supabase db push
psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -f supabase/seed.sql
psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -c "SET msit.allow_smoke_test = 'true';" -f supabase/tests/rls_and_ledger_smoke.sql
```

## Documentation Index
- `docs/C6_SOURCE_AUDIT.md` — C6 baseline audit & `CIO-001–CIO-016` findings resolution matrix
- `docs/C6_ACCEPTANCE_MATRIX.md` — `RC01–RC30` release acceptance matrix (strictly truthful status)
- `docs/FOUNDER_LAUNCH_CHECKLIST.md` — Step-by-step staging & commercial go-live checklist
- `docs/KNOWN_LIMITATIONS.md` — Transparent disclosure of container blockers & intentional product boundaries
- `docs/ADR.md` — Architecture decision records (`ADR-001` through `ADR-009`)
- `docs/API_CONTRACT.md` — Typed `IRepository` contracts, DTOs, RPC mappings & state machines
- `docs/DB_SCHEMA.md` — Migrations `0001–0007`, tables, views, triggers, and RPCs
- `docs/SECURITY_MODEL.md` — Auth, MFA AAL2, RLS, storage, and bundle isolation controls
- `docs/DEPLOYMENT_RUNBOOK.md` — Staging/production provisioning, Edge Function deploy, backup & rollback
- `docs/QA_EVIDENCE.md` — Verified command outputs, browser E2E evidence & blocked external checks
- `docs/RELEASE_READINESS.md` — Release readiness summary & founder go-live gates
- `docs/BACKEND_HANDOFF.md` — Backend handoff summary across FE-01 -> FE-02/BE-01 -> C6
- `docs/CHANGELOG.md` — Full release delta log
