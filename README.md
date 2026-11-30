# MeticulouSaaS IT — AG-01 Local Integration & Staging Deployment Readiness

**Work Order:** AG-01 (V5.0) · **Branch:** `feat/ag01-local-integration-deployment`  
**Tagline:** *Every Digital Need. One Intelligent Solution.* · **Signature:** *Powered by Synthetic Intelligence*

## Overview
Bilingual (`bn` primary + `en` toggle) Progressive Web Application implementing the MeticulouSaaS IT Neo-Renaissance Futurism design system, 7-department / 39-service marketplace, interactive configurator, LaunchSite local brand customizer, cart & manual payment workflows, tenant-isolated customer workspace, single-founder AAL2 admin command center, and hardened Supabase PostgreSQL (`0001–0010`) + Auth + RLS + Private Storage + Edge Functions backend.

## Quick Start (Windows PowerShell / Linux / macOS)

```powershell
# 1. Install dependencies (use bun install --frozen-lockfile in CI/Linux, or npm on Windows without Bun)
npm install --legacy-peer-deps

# 2. Typecheck, 26 unit/SQL tests, and canonical catalog dry-run
npm run typecheck
npm test
npm run import:catalog -- --dry-run

# 3. Fail-closed production build (VITE_DEMO_MODE=false) & asset security verification
$env:VITE_DEMO_MODE="false"; npm run build
npm run verify:assets

# 4. Local production preview
npx vite preview --port 4173 --host 127.0.0.1
```

## Commercial & Security Boundaries
- Official emblem (`MSIT-LOGO-001`): `public/brand/MeticulousSaaS__Infinity_Globe_Emblem_86578265.png` (`SHA-256: 865782657a4a444ad90a9827aed36daa0103a721308123c8c5bee47ea1db0862`).
- All **145 canonical source rate rows** (`67` core + `54` add-ons + `14` solutions + `10` plans across `9` families; `141` `PRE_RELEASE`, `4` `PILOT_GATE`) remain `active: false` and `price_minor: null` until explicit founder approval.
- All 5 manual payment rails remain disabled until configured by the founder under AAL2 MFA with explicit commercial terms confirmation.

## AG-01 Handover & Operations Documentation
- `AGENTS.md` — Repository-level agent constitution and engineering rules
- `docs/AG01_EXECUTION_PLAN.md` · `docs/AG01_SOURCE_AUDIT.md`
- `docs/AG01_LOCAL_SETUP_GUIDE.md` · `docs/AG01_SUPABASE_SETUP_GUIDE.md` · `docs/AG01_VERCEL_DEPLOYMENT_GUIDE.md`
- `docs/AG01_ENVIRONMENT_MATRIX.md` · `docs/AG01_TEST_EVIDENCE.md` · `docs/AG01_ACCEPTANCE_MATRIX.md` · `docs/AG01_RELEASE_REPORT.md`
- `docs/FOUNDER_OPERATIONS_GUIDE.md` · `docs/FOUNDER_LAUNCH_CHECKLIST.md` · `docs/BACKUP_AND_ROLLBACK_GUIDE.md`
