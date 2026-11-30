# UNI-02 Verification Evidence — MeticulouSaaS IT

## 1. Historical Credential Exposure Assessment (UNI2.1)
- **Variables Audited:** `VITE_SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_JWT_SECRET` (previously present in Vercel Production env, removed in UNI-01).
- **Evidence:**
  - `git log --all -S "VITE_SUPABASE_SERVICE_ROLE_KEY"` and `git log --all -S "VITE_SUPABASE_JWT_SECRET"` show zero references in any source, config, or build file prior to `6478697` (UNI-01 documentation).
  - `Select-String` across `src/`, `vite.config.ts`, `index.html` confirms zero `import.meta.env.VITE_SUPABASE_SERVICE_ROLE_KEY` or `VITE_SUPABASE_JWT_SECRET` usage (Vite only inlines `VITE_*` variables referenced in source).
  - `scripts/verify-assets.ts` extended with explicit `VITE_SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_JWT_SECRET`, `VITE_SUPABASE_SECRET_KEY`, and `SUPABASE_JWT_SECRET` patterns.
- **Classification:** **`NOT_EXPOSED`** in browser bundles. Server-side `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_JWT_SECRET` remain in Vercel server-only env vars; `VITE_DEMO_MODE=false` is set on Production and Preview.

## 2. Local Verification Results (Branch `feat/uni02-mvp-launch-closure`)
- **TypeScript (`npm run typecheck`):** PASS (`tsc --noEmit`, 0 errors).
- **Unit & Static Security Tests (`npm test`):** PASS (`39/39` tests across 8 test suites).
- **Canonical Catalog Dry-Run (`npm run import:catalog -- --dry-run`):** PASS (`7` departments, `39` services, `67` core rates, `54` add-ons, `14` solutions, `10` plan tiers, `9` plan families = `145` unique records; `0` active, `0` non-null prices).
- **Fail-Closed Production Build (`VITE_DEMO_MODE=false npm run build`):** PASS (main entry `78.05 kB` / `17.71 kB` gzip).
- **Asset & Bundle Security (`npm run verify:assets`):** PASS (emblem SHA-256 `86578265...` verified, `0` secrets or demo leaks).

## 3. Hosted Infrastructure Parity (Read-Only Check)
- **Supabase (`qovpnxibcdwfqltvbsgq`):** `0001`–`0012` applied remotely; `npx supabase db push --dry-run --remote` confirms `0013_uni02_trusted_qr_and_occ.sql` is the sole pending forward migration.
- **Vercel (`w9h-engineering/meticulousaas`):** Production `dpl_EeaZU8cgCibeimrzwL7bBi6Mr222` (`READY`, `0cee184`). Commercial Pro transfer to `db-x-codex` pending founder action.
