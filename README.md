# MeticulouSaaS IT — Staging MVP (FE-02 -> BE-01)

**Status:** `HARDENED STAGING MVP — LIVE SUPABASE PROVISIONING & PUBLIC RELEASE PENDING`  
**Reviewed Baseline Commit:** `d15cc67258eab97d7273c2f37714b5b334544958`  
**Tagline:** *Every Digital Need. One Intelligent Solution.* · **Signature:** *Powered by Synthetic Intelligence*

## Overview
Bilingual (`bn` primary + `en` toggle) Progressive Web Application implementing the MeticulouSaaS IT Neo-Renaissance Futurism design system, 7-department / 39-service marketplace, interactive configurator, LaunchSite local brand customizer, cart & manual payment workflows, tenant-isolated customer workspace, single-founder AAL2 admin command center, and Supabase PostgreSQL + Auth + RLS + Private Storage backend artifacts.

### Architecture Highlights
- **Frontend Hardening (`FE-02`)**:
  - Internal reference documents moved out of `public/` into gitignored `private/reference-docs/`.
  - Official emblem (`MSIT-LOGO-001`) preserved unmodified at `/public/brand/MeticulousSaaS__Infinity_Globe_Emblem_86578265.png` (`SHA-256: 865782657a4a444ad90a9827aed36daa0103a721308123c8c5bee47ea1db0862`).
  - Route-level code splitting (`React.lazy` + `ConsoleSkeleton`) for `/app/*` and `/admin/*`.
  - Compile-time dead-code elimination of `mockRepository` / `demoFixtures` in `VITE_DEMO_MODE=false` builds.
  - Race-guarded preview pricing, account-scoped carts (`msit_cart_v1:<user_id>` vs guest cart with merge prompt), exact decimal BDT input/parsing (`parseDecimalBDTToMinor`), open-redirect sanitization, and file-type/size validation (`PROOF`, `ASSET`, `DELIVERY`).
- **Supabase Backend (`BE-01`)**:
  - Versioned migrations `supabase/migrations/0001`–`0005` covering 34 RLS-protected tables, single active founder constraint, private `msit-private` bucket, safe public views (`rate_options_public_view`, `content_settings_public_view`, `payment_methods_authorized_view`), and 19 `SECURITY DEFINER` transactional RPCs.
  - Edge Functions: `catalog-import` and `private-file-access` (120s signed URLs, origin-checked CORS, `Cache-Control: no-store`).
  - Idempotent seed (`supabase/seed.sql`) and CLI importer (`scripts/import-catalog.ts`).

### Commercial & Security Boundaries
- All **145 canonical source rate rows** (`67` core + `54` add-ons + `14` solutions + `10` plans across `9` families; `141` `PRE_RELEASE`, `4` `PILOT_GATE`) remain `active: false` and `price_minor: null` until explicit founder approval.
- Source maps disabled in production Vite builds; PWA precache excludes private `/app`, `/admin`, `/checkout`, `/cart`, `/auth`, and Supabase/Edge endpoints (`NetworkOnly`).

## Setup, Commands & Verification

```bash
# 1. Install dependencies (Node.js v22.23.5 / npm 10.9.9)
npm install

# 2. Configure environment
cp .env.example .env.local
# Fill VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY for live Supabase staging
# Set VITE_DEMO_MODE=true only for local isolated demo preview

# 3. Validate typecheck, unit/repository tests, and catalog dry-run
npm run typecheck
npm test
npm run import:catalog -- --dry-run

# 4. Build & verify production (no-demo) and demo bundles
VITE_DEMO_MODE=false npm run build && VITE_DEMO_MODE=false npm run verify:assets
VITE_DEMO_MODE=true npm run build && VITE_DEMO_MODE=true npm run verify:assets

# 5. Apply Supabase migrations & seed against target staging Postgres
supabase db push
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/seed.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_and_ledger_smoke.sql
```

## Documentation Index
- `docs/ADR.md` — Architecture decision records
- `docs/API_CONTRACT.md` — Typed `IRepository` contracts, DTOs, RPC mappings & state machines
- `docs/DB_SCHEMA.md` — Tables, constraints, indexes, views, and transactional RPC catalog
- `docs/SECURITY_MODEL.md` — Authentication, MFA AAL2, RLS, storage, and bundle isolation controls
- `docs/DEPLOYMENT_RUNBOOK.md` — Supabase provisioning, Edge Function deployment, backup/restore & rollback
- `docs/QA_EVIDENCE.md` — Verified command outputs, exit codes, and truthfully blocked external checks
- `docs/RELEASE_READINESS.md` — `NG01–NG24` matrix status & founder go-live prerequisites (`NG24`)
- `docs/BACKEND_HANDOFF.md` — Preserved FE-01 baseline history & FE-02/BE-01 status transition
- `docs/CHANGELOG.md` — Release delta log from baseline `d15cc67258eab97d7273c2f37714b5b334544958`
