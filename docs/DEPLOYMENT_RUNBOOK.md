# Deployment & Operations Runbook — MeticulouSaaS IT (Work Order AG-04)

## 1. Prerequisites & Pinned Tooling
- Node.js `v22.23.5`+, Bun `1.4.4` (with frozen `bun.lock`), npm `10.9.9`
- Supabase CLI `v2.22.6`+ / `v3.4.0`+, PostgreSQL client (`psql`), Docker (for local `supabase start`), and a zero-cost-tier Supabase project (Staging `qovpnxibcdwfqltvbsgq`; Production only after founder go-live approval)
- Git repository: `https://github.com/bhaifreakinsazzad-ops/MeticulouSaaS-IT` (Branch: `feat/ag03-complete-mvp-release`)

## 2. Environment Configuration
### Client Build Variables (Public Bundle)
- `VITE_SUPABASE_URL=https://<project-ref>.supabase.co`
- `VITE_SUPABASE_ANON_KEY=<supabase-anon-key>`
- `VITE_DEMO_MODE=false` (MUST be `false` for staging & production builds)
- `VITE_ENABLE_GOOGLE_OAUTH=false` / `VITE_ENABLE_PHONE_OTP=false` (truthful auth capabilities)

### Server / Edge Function Secrets (Never Prefix with `VITE_`)
Configure via `supabase secrets set`:
- `SUPABASE_URL=https://<project-ref>.supabase.co`
- `SUPABASE_ANON_KEY=<supabase-anon-key>`
- `SUPABASE_SERVICE_ROLE_KEY=<service-role-key>`
- `APP_URL=https://<your-staging-or-prod-domain>`
- `ALLOWED_ORIGINS=https://<your-staging-or-prod-domain>` (strict CORS allowlist; never `*`)

## 3. Git Branch & Repository Workflow
```bash
git checkout feat/ag03-complete-mvp-release
git status
npm test
npm run typecheck
npm run import:catalog -- --dry-run
npm run build
npm run verify:assets
git add .
git commit -m "feat(ag04): restore acceptance traceability, harden payment QR, draft rates, and complete AG-04 release suite"
git push origin feat/ag03-complete-mvp-release
```

## 4. Database Schema (`0001–0018`), Seed & Environment Safety Boundaries

### 4A. Hosted Staging / UAT Operations (Protected Environments)
1. **Link Supabase Project & Apply Forward-Only Migrations (`0001`–`0018`)**:
   ```bash
   supabase link --project-ref <project-ref>
   supabase db push
   ```
2. **Verify Canonical Catalog Dry-Run**:
   ```bash
   npm run import:catalog -- --dry-run
   ```
   Expected: `7` departments, `39` services, `67` core, `54` add-ons, `14` solutions, `10` plan tiers (`9` families) = `145` unique rows; `0` active; `0` non-null prices.
3. **Load Idempotent Seed (`supabase/seed.sql`) & Verify Repeatability**:
   ```bash
   psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -f supabase/seed.sql
   psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -f supabase/seed.sql
   ```
4. **Inspect Backfill Collision Reports (Upgraded Environments)**:
   ```sql
   SELECT * FROM public.migration_conflict_reports WHERE resolved = false;
   ```
5. **Confirm Public Security Boundaries on Hosted Staging**:
   - Raw `public.rate_options` and raw `public.content_settings` reject anonymous/non-founder PostgREST reads (`0011` and `0018`).
   - Public clients read exclusively from `public.rate_options_public_view` and `public.content_settings_public_view`.
   - Founder edits load unmasked drafts strictly via `rpc_admin_get_content()` (`AAL2`) and persist via `rpc_admin_save_content(jsonb)`.

### 4B. Strictly Forbidden on Protected Hosted Staging / Production Databases
> **STOP — READ BEFORE RUNNING ANY DB SCRIPT:**
> Never execute destructive resets, transactional smoke harnesses that insert synthetic test identities, multi-connection concurrency harnesses, or synthetic restore rehearsals against hosted staging or production databases:
> - **FORBIDDEN on staging/prod:** `supabase db reset`
> - **FORBIDDEN on staging/prod:** `supabase/tests/rls_and_ledger_smoke.sql` (`msit.allow_smoke_test = 'true'`)
> - **FORBIDDEN on staging/prod:** `npm run test:db:concurrency` (`scripts/db-concurrency-test.ts`)
> - **FORBIDDEN on staging/prod:** `scripts/recovery-rehearsal.ts` without an explicitly isolated disposable target DB

### 4C. Disposable Local / Ephemeral CI Database Verification Only
Run the commands below **only** against an ephemeral local Docker Postgres instance (`supabase start`) or an isolated CI runner PostgreSQL container:
```bash
# Disposable local / CI Postgres only:
psql "$LOCAL_DISPOSABLE_DB_URL" -v ON_ERROR_STOP=1 -c "SET msit.allow_smoke_test = 'true';" -f supabase/tests/rls_and_ledger_smoke.sql
DATABASE_URL="$LOCAL_DISPOSABLE_DB_URL" npm run test:db:concurrency
```

## 5. Edge Function Deployment & Live Runtime Verification
1. Confirm private bucket `msit-private` (`public = false`) exists with `0007` + `0009` policies applied.
2. Deploy hardened Edge Functions:
   ```bash
   supabase secrets set APP_URL="https://<staging-domain>" ALLOWED_ORIGINS="https://<staging-domain>"
   supabase functions deploy catalog-import
   supabase functions deploy private-file-access
   ```
3. Run live Edge HTTP verification and concurrency tests:
   ```bash
   SUPABASE_URL="https://qovpnxibcdwfqltvbsgq.supabase.co" \
   SUPABASE_ANON_KEY="<anon-key>" \
   SUPABASE_SERVICE_ROLE_KEY="<service-role-key>" \
   EDGE_TEST_ORIGIN="https://<staging-domain>" \
   npm run test:edge
   ```

## 6. Private Founder Bootstrap, AAL2 MFA & Commercial Activation
1. Sign up the single founder account via Supabase Auth and copy `<FOUNDER_UUID>`.
2. Insert into `public.founder_roles` (enforced by `uq_single_active_founder_admin`):
   ```sql
   INSERT INTO public.founder_roles (user_id, active)
   VALUES ('<FOUNDER_UUID>', true)
   ON CONFLICT (user_id) DO UPDATE SET active = true;
   ```
3. Enroll TOTP Authenticator MFA and verify code to elevate JWT to `aal2`.
4. Only after founder approval:
   - Configure authorized receiver accounts for the approved 5 rails (`bKash`, `Nagad`, `upay`, `Rocket`, `Pathao Pay Bangla QR`) & confirm commercial terms in `/admin/settings`.
   - Upload receiver QR images as PNG only (max 5 MB); candidate backend performs bounded pixel decoding before registration.
   - Review draft prices via `adminListCatalogDrafts()` and approve selected rates in `/admin/prices`.

## 7. Frontend Build, Hygiene Scan, Vercel Pro Hosting & Mode C E2E
```bash
bun install --frozen-lockfile # or npm install --legacy-peer-deps
npm run typecheck
npm test
VITE_DEMO_MODE=false npm run build
npm run verify:assets
```
1. Deploy `dist/` to Vercel Pro team `db-x-codex` for commercial compliance.
2. Ensure SPA rewrite (`/* -> /index.html`) and security headers are active.
3. Execute Mode C fail-closed real integration browser E2E (`npm run test:e2e:integration`) against the live staging URL.

## 8. Backup, Restore & Forward-Only Rollback
- **Pre-Migration Backup**: `pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges -f "backup_$(date -u +%Y%m%d_%H%M%SZ).dump"`
- **Restore**: `pg_restore --clean --if-exists --no-owner --no-privileges -d "$DATABASE_URL" backup_YYYYMMDD_HHMMSSZ.dump`
- **Migration Policy**: Never alter applied migrations `0001`–`0011`; roll forward strictly with `0012_*.sql`+.
