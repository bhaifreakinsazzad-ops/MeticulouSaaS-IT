# Known Limitations & Environment Blockers — MeticulouSaaS IT (C6)

This document transparently lists every execution boundary and deferred capability as of Work Order **C6**.

## 1. Execution Environment Blockers (Not Code Defects)
1. **Git Metadata Absent (`.git` not present in container)**  
   - `git status`, branch creation (`feat/c6-release-hardening`), and live `git diff` against `97a0afebb60d662da89ea68fa84a71c336b89b56` could not be executed inside this workspace container (`git` returned exit code 128).
   - **Remediation**: Apply changes to a clone of `https://github.com/bhaifreakinsazzad-ops/MeticulouSaaS-IT` on branch `feat/c6-release-hardening` and push via standard PR workflow.
2. **PostgreSQL (`psql`) & Supabase CLI Absent in Container**  
   - Live execution of `supabase db reset` (migrations `0001`–`0007`), `supabase/seed.sql`, and `supabase/tests/rls_and_ledger_smoke.sql` could not be performed locally in this container.
   - **Mitigation**: All migrations (`0001`–`0007`), smoke assertions, and Edge Functions are statically verified by `src/domain/sqlMigrations.test.ts` and wired into the `.github/workflows/ci.yml` `db-integration` job for immediate automated verification in GitHub Actions / staging.
3. **Live Supabase Staging Credentials & Edge Function Deployment**  
   - No live Supabase URL, anon key, or service role key was provided in this environment. Production builds (`VITE_DEMO_MODE=false`) intentionally fail closed (`NOT_CONFIGURED`) until founder-provisioned environment variables are supplied.

## 2. Intentional Product & Commercial Boundaries (Constitution)
- **Zero Auto-Activated Prices**: All `145` canonical source rate records remain `active = false`, `price_minor = null` (`141 PRE_RELEASE`, `4 PILOT_GATE`) until explicit founder approval.
- **Disabled Payment Rails**: All 5 manual payment channels remain disabled with zero real merchant numbers until configured under Founder AAL2 with explicit terms confirmation.
- **Manual-First Operations**: No automated payment gateway webhooks, auto-charging card billing, SMS/email marketing blasts, or autonomous AI fulfillment exist in this MVP. Notifications remain in-app only.
- **Future Multi-Model AI & BYOK**: Reserved for authorized future phases; zero unauthorized LLM/AI API expenditure is active.

## 3. Non-Blocking Technical Notes
- **Main Bundle Chunk Size Warning**: Vite reports `dist/assets/index-*.js` (~1.23 MB raw / ~324 KB gzip) and `HeroOrbitalScene` (~565 KB raw / ~141 KB gzip, lazy-loaded). Admin and customer workspaces are already route-split via `React.lazy`; further vendor manual-chunk tuning (e.g., splitting `@supabase/supabase-js` and `motion`) can be considered in a future performance pass if desired.
- **Demo Mode Isolated From Production**: Interactive `MockRepository` tests and Demo E2E (`15/15` PASS) validate full UI/domain parity; `VITE_DEMO_MODE=false` dead-code-eliminates `mockRepository.ts` and `demoFixtures.ts` from production `dist/`.
