# AG-01 Acceptance Matrix (`AG-G01` through `AG-G40`)

| Gate | Description | Status | Notes |
|---|---|---|---|
| `AG-G01` | Complete local Git repository available | `PASS` | Initialized & synced with `origin/main` (`a6bdc58ed0`) |
| `AG-G02` | Correct GitHub remote verified | `PASS` | `https://github.com/bhaifreakinsazzad-ops/MeticulouSaaS-IT.git` |
| `AG-G03` | Existing founder work preserved | `PASS` | `.vercel/` and `.env.local` preserved & gitignored |
| `AG-G04` | Reproducible dependency installation | `PASS` | `bun.lock` frozen in CI; `npm install --legacy-peer-deps` locally |
| `AG-G05` | TypeScript typecheck passes | `PASS` | Local & CI `npm run typecheck` exit `0` |
| `AG-G06` | All mandatory unit tests pass | `PASS` | Local & CI `26/26` passed |
| `AG-G07` | Existing CI failure corrected | `PASS` | `rls_and_ledger_smoke.sql` rebuilt & passed on fresh + upgrade PostgreSQL 15 in CI |
| `AG-G08` | Canonical catalog reconciled | `PASS` | `145` unique rates (`0` active, `0` priced) verified in CI |
| `AG-G09` | Fresh database migrations pass | `DB_VERIFIED` | `supabase db reset` (`0001–0009`) passed in CI run `46349947817` |
| `AG-G10` | Existing-schema upgrade passes | `DB_VERIFIED` | `0001–0005` + `seed.sql` -> `0006–0009` + smoke passed in CI run `46349947817` |
| `AG-G11` | SQL smoke suite passes | `DB_VERIFIED` | `rls_and_ledger_smoke.sql` passed on both upgrade and fresh DBs in CI `46349947817` |
| `AG-G12`–`AG-G16` | Auth, single founder, MFA, tenant isolation, server pricing | `DB_VERIFIED` / `STATIC_VERIFIED` | Enforced in `0001–0009`, smoke SQL, and `db-concurrency-test`; Mode C staging pending |
| `AG-G17` | Concurrent idempotency verified | `DB_VERIFIED` | `npm run test:db:concurrency` passed in CI run `46349947817` |
| `AG-G18`–`AG-G22` | Duplicate ref lock, refund accounting, renewal, reconciliation, consent | `DB_VERIFIED` | Verified in `rls_and_ledger_smoke.sql` & `db-concurrency-test` on PostgreSQL 15 |
| `AG-G23`–`AG-G24` | Private file authorization & referenced deletion protection | `STATIC_VERIFIED` | Enforced in `0009` & `private-file-access`; live Edge runtime step failed in CI |
| `AG-G25` | Edge Runtime integration verified | `FAIL` | Job 2 Step 13 (`npm run test:edge`) failed in CI run `46349947817` (admin log inspection needed) |
| `AG-G26` | Full Mode C transactional browser E2E passes | `BLOCKED` | Requires live Staging Supabase + test founder TOTP + test customer credentials |
| `AG-G27`–`AG-G31` | Visual identity, responsive `bn`/`en`, a11y, PWA, bundle security | `DEMO_VERIFIED` | Verified in local Chromium (`1440x900` & `390x844`), `verify:assets`, and CI `browser-e2e` |
| `AG-G32` | Development branch pushed | `PASS` | `feat/ag01-local-integration-deployment` pushed to `origin` |
| `AG-G33` | Mandatory GitHub Actions jobs pass | `FAIL` | Job 1 & Job 3 **PASS**; Job 2 failed at Step 13 (`Edge Functions`) |
| `AG-G34` | Vercel configuration validated | `IMPLEMENTED` | `vercel.json` authored with SPA rewrites, cache & CSP headers |
| `AG-G35` | Hosting commercial eligibility confirmed | `BLOCKED` | `w9h-engineering` is `hobby`; founder has `db-x-codex` (`pro`) |
| `AG-G36` | Authorized staging deployment verified | `BLOCKED` | Pending Vercel team/plan & env var alignment (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_DEMO_MODE=false`) |
| `AG-G37` | Backup and rollback procedure prepared | `IMPLEMENTED` | `docs/BACKUP_AND_ROLLBACK_GUIDE.md` |
| `AG-G38`–`AG-G40` | Founder readiness, commercial approval, production release auth | `BLOCKED` | Intentionally gated on founder sign-off |
