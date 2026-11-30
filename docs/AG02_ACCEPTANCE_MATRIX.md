# AG-02 Acceptance Matrix (`AG2-G01` through `AG2-G38`)

| Gate | Requirement | Status | Commit / Evidence | Blocker |
|---|---|---|---|---|
| `AG2-G01` | Existing workspace & founder files preserved | `PASS` | `.env.local` & `.vercel/project.json` intact & gitignored | None |
| `AG2-G02` | Latest GitHub baseline verified | `PASS` | Merged `origin/main` (`95242a6`) | None |
| `AG2-G03`–`AG2-G12` | Edge `PAYMENT_QR` A–I, CORS, AAL1/AAL2, Storage, `catalog-import` | `IMPLEMENTED` / `STATIC_VERIFIED` | `edge-runtime-test.ts`, `catalog-import`, `private-file-access` | CI Run `46357863660` Step 13 failed; log access `403` |
| `AG2-G13` | Canonical environment configuration established | `PASS` | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_DEMO_MODE=false` | Vercel env alignment pending |
| `AG2-G14` | Public key & privileged secret distinction verified | `UNIT_VERIFIED` | `verify-assets.ts` + `sqlMigrations.test.ts` #27 | None |
| `AG2-G15` | Configured non-demo build passes | `PASS` | Local & CI `46357863660` Job 1 | None |
| `AG2-G16` | Reproducible dependency strategy established | `PASS` | `bun install --frozen-lockfile` in CI; `npm install --legacy-peer-deps` locally | None |
| `AG2-G17`–`AG2-G22` | Full Mode C transactional journey & cross-tenant isolation | `IMPLEMENTED` | `scripts/e2e-integration.ts` wired in CI | Blocked behind Step 13 in CI |
| `AG2-G23`–`AG2-G24` | All mandatory GitHub Actions jobs pass & match SHA | `FAIL` | Run `46357863660` (`d249a14`): Job 1 & 3 PASS, Job 2 Step 13 FAIL | Step 13 Edge log inspection |
| `AG2-G25`–`AG2-G27` | Authorized Supabase staging, migrations, Cloud Edge | `BLOCKED` | `qovpnxibcdwfqltvbsgq` untouched | Founder environment classification |
| `AG2-G28`–`AG2-G32` | Commercially eligible Vercel scope, staging deploy, SPA/CSP/PWA | `BLOCKED` | `db-x-codex` (`pro`) audited; `vercel.json` ready | Founder transfer/env authorization |
| `AG2-G33`–`AG2-G35` | Founder account/MFA, UAT, backup/recovery readiness | `BLOCKED` | `BACKUP_AND_ROLLBACK_GUIDE.md` ready | Founder staging & MFA enrollment |
| `AG2-G36`–`AG2-G38` | Commercial activation, production auth & deploy | `BLOCKED` | `145` rates inactive, `5` payment rails disabled | Founder commercial sign-off |
