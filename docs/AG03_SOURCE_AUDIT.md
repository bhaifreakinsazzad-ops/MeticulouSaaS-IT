# AG03 Source Audit & Architecture — MeticulouSaaS IT

**Work Order:** AG-03  
**Directive:** Official CIO Master Execution Directive V7.0  
**Branch:** `feat/ag03-complete-mvp-release`  
**Latest Commits:**  
- `af9704e`: `fix(security): implement migration 0011 public catalog security boundary and reseal raw rate_options`  
- `ec12a49`: `feat(admin): implement direct private QR upload for payment receiver configuration (MVP-32)`  

---

## 1. Codebase Architecture Overview

MeticulouSaaS IT is engineered as a zero-cost-first, bilingual Progressive Web Application on React 19, TypeScript, and Vite 8, backed by a hardened Supabase PostgreSQL database architecture (migrations 0001 through 0011).

```
MeticulouSaaS-IT/
├── .github/workflows/
│   └── ci.yml                     # 3-job CI pipeline: verify, db-integration, browser-e2e
├── docs/                          # Architecture records, operational runbooks, AG-01..AG-03 reports
├── private/                       # Founder confidential assets & canonical reference docs
├── public/
│   ├── brand/                     # Official emblem (Infinity Globe Emblem 86578265)
│   ├── favicon.ico
│   └── pwa-icon-*.png
├── scripts/
│   ├── edge-runtime-test.ts       # 569-line Edge Function & Storage CORS test suite
│   ├── import-catalog.ts          # Idempotent 145-record catalog importer
│   └── verify-assets.ts           # SHA-256 emblem & dist/ secret leak scanner
├── src/
│   ├── components/
│   │   ├── brand/                 # Brand emblems, luxury borders, Neo-Renaissance badges
│   │   ├── catalog/               # Service cards, department navigation, solution matrices
│   │   ├── layout/                # Responsive navigation, bilingual switch, footer
│   │   └── ui/                    # Motion primitives, state views, accessible skeletons
│   ├── context/
│   │   └── AppContext.tsx          # Unified application state, auth session, cart, i18n
│   ├── data/
│   │   ├── catalog.public.ts      # Canonical 145-record static public baseline DTO
│   │   ├── mockRepository.ts      # Comprehensive offline & demo repository with C6/C7 rules
│   │   ├── realRepository.ts      # Fail-closed Supabase RPC and client repository
│   │   └── repository.ts          # Unified repository interface contract
│   ├── domain/
│   │   ├── catalog.ts             # Department, service, solution, plan schemas & validation
│   │   ├── pricing.ts             # Integer poisha arithmetic, authoritative calculation
│   │   ├── stateMachines.ts       # Order, payment, quote, subscription state transitions
│   │   ├── types.ts               # Complete TypeScript domain entity definitions
│   │   └── validation.ts          # BDT decimal parser, redirect & file upload validators
│   ├── i18n/
│   │   └── dictionary.ts          # Complete Bengali (bn) and English (en) dictionaries
│   └── pages/
│       ├── admin/                 # Founder command center: queues, orders, catalog, settings
│       ├── app/                   # Tenant workspace: orders, products, assets, quotes
│       ├── commerce/              # Cart, checkout, manual payment submission, quotes
│       └── public/                # Homepage, 7-department catalog, services, solutions
└── supabase/
    ├── functions/
    │   ├── catalog-import/        # Edge function for automated catalog synchronization
    │   └── private-file-access/   # Edge function for time-bounded signed URL generation
    ├── migrations/                # Monotonic SQL migrations 0001 through 0011
    └── tests/
        └── rls_and_ledger_smoke.sql # Security definer & ledger integrity smoke suite
```

---

## 2. Dependency Audit & Health

- **Runtime Dependencies:**
  - `react`: `^19.0.0`
  - `react-dom`: `^19.0.0`
  - `react-router-dom`: `^7.2.0`
  - `@supabase/supabase-js`: `^2.49.1`
  - `motion`: `^12.4.7`
  - `animejs`: `^3.2.2`
  - `three`: `^0.174.0`
  - `lucide-react`: `^1.16.0`
- **Development Dependencies:**
  - `vite`: `^8.4.0`
  - `typescript`: `~5.7.2`
  - `tailwindcss`: `^4.0.9`
  - `vite-plugin-pwa`: `^0.21.1`
  - `tsx`: `^4.19.3`

---

## 3. Database Schema Monotonic Sequence

1. `0001_core_identity_and_businesses.sql` — Profiles, tenant businesses, roles, core audit.
2. `0002_catalog_structure.sql` — Departments, services, rate options, pricing structures.
3. `0003_commerce_lifecycle.sql` — Orders, line items, payment submissions, receipts, deliveries.
4. `0004_rls_policies_hardening.sql` — Multi-tenant RLS boundaries, founder role assertions.
5. `0005_rpc_workflows.sql` — Order checkout, payment submission, order state transitions.
6. `0006_commerce_financial_hardening.sql` — Scoped idempotency, renewal cycles, quote consent, rate versions.
7. `0007_seal_rate_options_and_lock_rpcs.sql` — Immutable audit logs, sealing draft rates, revoking public RPC.
8. `0008_atomic_idempotency_pricing_allocations.sql` — Advisory lock concurrency, FOR SHARE pricing locks, cycle allocations.
9. `0009_rls_storage_and_receiver_hardening.sql` — Private storage object protection, receiver validation, secret history.
10. `0010_security_invoker_views.sql` — Replaced `SECURITY DEFINER` views with `security_invoker = true`.
11. `0011_public_catalog_security_boundary.sql` — Created `published_rate_options` projection table, trigger replication, resealed raw `rate_options` from public access.

---

## 4. Verification & Linting Status

- `npm run typecheck`: **0 errors** (Clean).
- `npm test`: **29/29 tests pass** (Clean).
- `npm run import:catalog -- --dry-run`: **145 records verified** (Clean).
- `npm run verify:assets`: **Emblem verified (SHA-256: `86578265...`), dist/ scanned, 0 secrets** (Clean).
- `VITE_DEMO_MODE=false npm run build`: **Vite 8 production build succeeded in 1.09s** (Clean).
