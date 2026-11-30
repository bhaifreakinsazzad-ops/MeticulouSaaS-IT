# AG-01 Acceptance Matrix (`AG-G01` through `AG-G40`)

| Gate | Description | Status | Notes |
|---|---|---|---|
| `AG-G01` | Complete local Git repository available | `PASS` | Initialized & synced with `origin/main` (`a6bdc58ed0`) |
| `AG-G02` | Correct GitHub remote verified | `PASS` | `https://github.com/bhaifreakinsazzad-ops/MeticulouSaaS-IT.git` |
| `AG-G03` | Existing founder work preserved | `PASS` | `.vercel/` and `.env.local` preserved & gitignored |
| `AG-G04` | Reproducible dependency installation | `PASS` | `bun.lock` preserved; `npm install --legacy-peer-deps` locally |
| `AG-G05` | TypeScript typecheck passes | `PASS` | `npm run typecheck` exit `0` |
| `AG-G06` | All mandatory unit tests pass | `PASS` | `26/26` passed |
| `AG-G07` | Existing CI failure corrected | `UNIT_VERIFIED` | `rls_and_ledger_smoke.sql` rebuilt; CI push pending |
| `AG-G08` | Canonical catalog reconciled | `UNIT_VERIFIED` | `145` unique rates (`0` active, `0` priced) |
| `AG-G09`–`AG-G11` | Fresh migrations, upgrade path, SQL smoke suite | `IMPLEMENTED` | Pending live CI `db-integration` run |
| `AG-G12`–`AG-G26` | Auth, MFA, tenant isolation, pricing, concurrency, storage, Edge, Mode C E2E | `IMPLEMENTED` | Pending live CI `db-integration` + Staging Mode C |
| `AG-G27`–`AG-G31` | Visual identity, responsive `bn`/`en`, a11y, PWA, bundle security | `DEMO_VERIFIED` | Verified in Chromium at `1440x900` & `390x844` + `verify:assets` |
| `AG-G32`–`AG-G33` | Development branch pushed & mandatory CI jobs pass | `NOT_RUN` | Executing in Step 8 |
| `AG-G34` | Vercel configuration validated | `IMPLEMENTED` | `vercel.json` authored with SPA rewrites, cache & CSP headers |
| `AG-G35` | Hosting commercial eligibility confirmed | `BLOCKED` | `w9h-engineering` is `hobby`; founder has `db-x-codex` (`pro`) |
| `AG-G36` | Authorized staging deployment verified | `BLOCKED` | Pending Vercel plan/team & env var alignment |
| `AG-G37` | Backup and rollback procedure prepared | `IMPLEMENTED` | `docs/BACKUP_AND_ROLLBACK_GUIDE.md` |
| `AG-G38`–`AG-G40` | Founder readiness, commercial approval, production release auth | `BLOCKED` | Intentionally gated on founder sign-off |
