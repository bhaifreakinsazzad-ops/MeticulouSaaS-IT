# MeticulouSaaS IT — AG-04 Final MVP Completion & Commercial Release Readiness

**Work Order:** AG-04 (V8.0) · **Branch:** `feat/ag03-complete-mvp-release`  
**Tagline:** *Every Digital Need. One Intelligent Solution.* · **Signature:** *Powered by Synthetic Intelligence*

## Overview
Bilingual (`bn` primary + `en` toggle) Progressive Web Application implementing the MeticulouSaaS IT Neo-Renaissance Futurism design system, 7-department / 39-service marketplace, interactive configurator, LaunchSite local brand customizer, cart & manual payment workflows, tenant-isolated customer workspace, single-founder AAL2 admin command center, and hardened Supabase PostgreSQL (`0001–0011`) + Auth + RLS + Private Storage + Edge Functions backend.

## Quick Start (Windows PowerShell / Linux / macOS)

```powershell
# 1. Install dependencies (use bun install --frozen-lockfile in CI/Linux, or npm on Windows without Bun)
npm install --legacy-peer-deps

# 2. Typecheck, 29 unit/SQL tests, and canonical catalog dry-run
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
- Approved 5 manual payment rails (`bKash`, `Nagad`, `upay`, `Rocket`, and `Pathao Pay Bangla QR`) remain disabled until configured by the founder under AAL2 MFA with explicit commercial terms confirmation and valid receiver formatting.
- Payment receiver QR uploads accept PNG only (max 5 MB), followed by bounded server-side pixel decoding and immutable digest registration.
- Draft rates are preserved and editable exclusively via `adminListCatalogDrafts()` under Founder AAL2 RLS.

## AG-04 Handover & Operations Documentation Suite
- `AGENTS.md` — Repository-level agent constitution and engineering rules
- `docs/AG04_RELEASE_REPORT.md` — Master release assessment, commercial roadmap, and UAT runbook
- `docs/AG04_FINDINGS_RESOLUTION.md` — Comprehensive root causes and resolutions for AG4-001 through AG4-015
- `docs/AG04_ACCEPTANCE_MATRIX.md` — Detailed audit of release gates AG4-G01 through AG4-G34
- `docs/AG04_TEST_EVIDENCE.md` — Consolidated local and CI test logs, build outputs, and cryptographic proofs
- `docs/AG04_HOSTED_INFRASTRUCTURE_REPORT.md` — Supabase staging and Vercel Pro hosting audit
- `docs/AG04_EXECUTION_TRACKER.md` — Full workstream execution status and gate alignment
- `docs/AG03_MVP_TRACEABILITY_MATRIX.md` — Restored verbatim traceability for canonical requirements MVP-01 through MVP-55
- `docs/AG03_ACCEPTANCE_MATRIX.md` — Restored technical release gate matrix for AG3-G01 through AG3-G35
- `docs/ACCEPTANCE_TRACEABILITY.md` — Cross-directive lineage (`C6` -> `C7` -> `AG-01` -> `AG-02` -> `AG-03` -> `AG-04`)
- `docs/FOUNDER_OPERATIONS_GUIDE.md` · `docs/FOUNDER_LAUNCH_CHECKLIST.md` · `docs/BACKUP_AND_ROLLBACK_GUIDE.md`
