# AGENTS.md — MeticulouSaaS IT Repository Constitution

## 1. Project Constitution
- **Brand:** MeticulouSaaS IT — *Every Digital Need. One Intelligent Solution.* (*Powered by Synthetic Intelligence.*)
- **Operating Model:** Bangladesh-first, Bangla (`bn`) & English (`en`), BDT (`minor` integer poisha), installable PWA, single Founder Super Admin (`founder_roles` + TOTP `aal2`), guest-first catalog discovery, manual-first fulfillment & payment verification, zero-cost-first infrastructure.
- **Canonical Inventory Baseline:** 7 departments, 39 service families, 67 core pricing options, 54 add-ons, 14 signature solutions, 9 managed subscription families, 10 subscription tiers (`145` unique baseline records; `141 PRE_RELEASE`, `4 PILOT_GATE`, `0` active, `0` non-null prices by default).
- **Official Emblem:** `public/brand/MeticulousSaaS__Infinity_Globe_Emblem_86578265.png` (SHA-256: `865782657a4a444ad90a9827aed36daa0103a721308123c8c5bee47ea1db0862`). Never alter or replace.

## 2. Architecture & Stack
- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Motion (`motion`), Anime.js (`animejs`), Three.js (`three`), `vite-plugin-pwa`. Do not migrate to Next.js.
- **Backend:** Supabase PostgreSQL (migrations `0001`–`0011`+), Supabase Auth (PKCE + TOTP MFA `aal2`), Row Level Security (RLS), Private Storage (`msit-private`), PostgreSQL RPCs (`SECURITY DEFINER`), Supabase Edge Functions (`catalog-import`, `private-file-access`).
- **Package Manager:** `bun` with committed `bun.lock` (`bun install --frozen-lockfile` in CI; `npm install --legacy-peer-deps` on Windows if Bun is not installed).

## 3. Essential Development Commands
- `npm run typecheck` — Strict TypeScript check (`tsc --noEmit`).
- `npm test` — Domain, pricing, catalog, repository, and static SQL migration unit tests (`29` tests).
- `npm run import:catalog -- --dry-run` — Verifies canonical 145-record catalog integrity without DB writes.
- `VITE_DEMO_MODE=false npm run build` (PowerShell: `$env:VITE_DEMO_MODE="false"; npm run build`) — Fail-closed production build.
- `npm run verify:assets` — Verifies emblem SHA-256, absence of `dev-dist/`, and zero secret/demo leaks in `dist/`.
- `npm run test:db:concurrency` — Multi-connection PostgreSQL concurrency suite (disposable/local DB only).
- `npm run test:edge` — Live Edge Function runtime security & CORS verification.
- `npm run test:e2e` / `npm run test:e2e:integration` — Mode A/B and Mode C browser E2E suites.

## 4. Security & Commercial Invariants
- Never weaken RLS, `msit_is_founder_aal2()`, `rate_options_public_view`, or financial validation to make tests pass.
- Never place `SUPABASE_SERVICE_ROLE_KEY`, database passwords, or private keys in `VITE_*` variables or `dist/`.
- Never run `supabase db reset`, `rls_and_ledger_smoke.sql`, or `db-concurrency-test.ts` against staging/production databases.
- Never auto-activate prices, enable payment rails, or deploy to production (`main` / `vercel --prod`) without explicit founder authorization.
- All SQL migrations are strictly forward-only (`0012_*.sql`+); never edit applied migrations `0001`–`0011`.

## 5. Source Control & Deployment Gates
- Work on feature branches (`feat/...`); never force-push or rewrite Git history without explicit approval.
- Mandatory CI (`.github/workflows/ci.yml`) must pass all 3 jobs (`verify`, `db-integration`, `browser-e2e`) before any staging/production promotion.
- Commercial Vercel deployments require a commercial-eligible Vercel plan (e.g., Pro team) and `VITE_DEMO_MODE=false`.
