# MED-06 · 09 — Antigravity Hosted Integration Handoff

**Target Repository:** `https://github.com/bhaifreakinsazzad-ops/MeticulouSaaS-IT`  
**Target Supabase Project:** `qovpnxibcdwfqltvbsgq` (`https://qovpnxibcdwfqltvbsgq.supabase.co`)  
**Target Vercel Domain:** `https://app-meticulousaas.nonspot.shop` (`w9h-engineering`)  
**Release Classification:** `FRONTEND VERIFIED — BACKEND INTEGRATION PENDING`

---

## 1. Exact Integration Runbook for Antigravity / Operator Shell

### Step 1 — Commit & Push to Feature Branch
Inspect diffs, stage verified MED-06 & MED-07 frontend, SQL migration (`0021`), CI script, test, and doc updates on a feature branch (e.g., `fix/renaissance-integrated-release`), and push to trigger `.github/workflows/ci.yml`:
```bash
git status
npm run typecheck && npm test && VITE_DEMO_MODE=false npm run build && npm run verify:assets
```

### Step 2 — Confirm All 3 CI Jobs Pass
Verify `.github/workflows/ci.yml` passes:
1. `verify` (TypeScript, unit/static suite, catalog dry-run, fail-closed `dist/` asset audit)
2. `db-integration` (`test:db:upgrades` across dynamic baselines `0001..0021`, `test:db:concurrency`, `rls_and_ledger_smoke.sql`, `test:contact`)
3. `browser-e2e` (Mode A/B + Mode C `test:e2e:integration`)

### Step 3 — Hosted Supabase Migration Push & Function Redeploy
In a credentialed operator shell linked to `qovpnxibcdwfqltvbsgq`:
```bash
supabase link --project-ref qovpnxibcdwfqltvbsgq
supabase db push --include-all
supabase functions deploy validate-payment-qr --project-ref qovpnxibcdwfqltvbsgq --no-verify-jwt
supabase functions deploy private-file-access --project-ref qovpnxibcdwfqltvbsgq --no-verify-jwt
supabase functions deploy catalog-import --project-ref qovpnxibcdwfqltvbsgq --no-verify-jwt
```
Confirm Supabase **Security Advisor** reports `0` mutable `search_path` warnings and `0` unguarded view/table warnings, and run `npm run test:edge` against hosted Edge Functions.

### Step 4 — Commercial Release Hold Checklist (Founder Action Required)
Do **not** lift commercial hold or publish prices until founder explicitly completes:
- Commercial-eligible hosting verification (`w9h-engineering` Vercel Pro plan check; `VITE_DEMO_MODE=false`)
- Protected payment receiver configuration + PNG-only QR upload (`AdminSettingsPage` under AAL2)
- Explicit rate approval (`AdminPricesPage` under AAL2)
- Legal/privacy & contact-settings review (`AdminContentPage`)
- Live staging UAT sign-off
