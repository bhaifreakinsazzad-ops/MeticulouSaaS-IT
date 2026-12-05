# Deployment & Environment Separation (`MED-03`)

## Runbook Modes (`docs/DEPLOYMENT_RUNBOOK.md`)
1. **Section `4A` — Demo Preview Mode (`VITE_DEMO_MODE=true`):** Isolated preview environments only. Uses synthetic demo fixtures and in-memory/browser mock repository with explicit `DEMO_NON_LEGAL_RECEIPT` watermarks. Must never run on production commercial domains.
2. **Section `4B` — Live Staging / Supabase Pre-Release (`VITE_DEMO_MODE=false`):** Connected to Supabase staging project (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_ENABLE_PWA=true`), applying migrations `0001`–`0018`, Edge Functions (`catalog-import`, `private-file-access`, `validate-payment-qr`), and founder TOTP MFA (`aal2`) while preserving `0` active prices until founder approval.
3. **Section `4C` — Commercial Production Release Gate:** Requires founder sign-off on commercial worksheet rows, verified payment receiver configuration, commercial-eligible Vercel plan, passing CI (`verify`, `db-integration`, `browser-e2e`), and `VITE_DEMO_MODE=false`.

## Secrets Discipline
- Never place `SUPABASE_SERVICE_ROLE_KEY`, database passwords, or signing keys in `VITE_*` variables or client bundles.
- Always remove `dev-dist/` prior to final build and run `VITE_DEMO_MODE=false npm run verify:assets`.
