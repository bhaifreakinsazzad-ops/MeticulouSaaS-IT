# Deployment & Operations Runbook — MeticulouSaaS IT (C7)

## 1. Prerequisites & Pinned Tooling
- Node.js `v22.23.5`, Bun `1.4.4` (with frozen `bun.lock`), npm `10.9.9`
- Supabase CLI `2.22.6`, PostgreSQL client (`psql`), Docker (for local `supabase start`), and a zero-cost-tier Supabase project (Staging first; Production only after founder go-live approval)
- Git repository access (`https://github.com/bhaifreakinsazzad-ops/MeticulouSaaS-IT`)

## 2. Environment Configuration
### Client Build Variables (Public Bundle)
- `VITE_SUPABASE_URL=https://<project-ref>.supabase.co`
- `VITE_SUPABASE_ANON_KEY=<supabase-anon-key>`
- `VITE_DEMO_MODE=false` (MUST be `false` for staging & production builds)
- `VITE_ENABLE_GOOGLE_OAUTH=false` / `VITE_ENABLE_PHONE_OTP=false` (unless explicitly enabled by founder)

### Server / Edge Function Secrets (Never Prefix with `VITE_`)
Configure via `supabase secrets set`:
- `SUPABASE_URL=https://<project-ref>.supabase.co`
- `SUPABASE_ANON_KEY=<supabase-anon-key>`
- `SUPABASE_SERVICE_ROLE_KEY=<service-role-key>`
- `APP_URL=https://<your-staging-or-prod-domain>`
- `ALLOWED_ORIGINS=https://<your-staging-or-prod-domain>` (strict CORS allowlist; never `*`)

## 3. Git Branch & PR Setup (Run on Git Clone)
```bash
git checkout -b feat/c7-live-integration-hardening
git status
git add .
git commit -m "feat(c7): fix smoke ci, add 0008-0009 financial/storage hardening, split bundles, and live integration suites"
git push -u origin feat/c7-live-integration-hardening
```

## 4. Database Schema (`0001–0009`), Seed, Upgrade Check & Smoke Verification (Staging)
1. **Link Supabase Project & Apply Forward-Only Migrations (`0001`–`0009`)**:
   ```bash
   supabase link --project-ref <staging-project-ref>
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
5. **Run Non-Destructive RLS, Storage, Receiver & Ledger Smoke Suite (`BEGIN; ... ROLLBACK;`)** *(disposable staging/local DB only)*:
   ```bash
   psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -c "SET msit.allow_smoke_test = 'true';" -f supabase/tests/rls_and_ledger_smoke.sql
   ```

## 5. Edge Function Deployment, Concurrency & Live Runtime Verification
1. Confirm private bucket `msit-private` (`public = false`) exists with `0007` + `0009` policies applied.
2. Deploy hardened Edge Functions:
   ```bash
   supabase secrets set APP_URL="https://<staging-domain>" ALLOWED_ORIGINS="https://<staging-domain>"
   supabase functions deploy catalog-import
   supabase functions deploy private-file-access
   ```
3. Run live multi-connection concurrency & Edge HTTP verification:
   ```bash
   SUPABASE_URL="https://<staging-ref>.supabase.co" \
   SUPABASE_ANON_KEY="<anon-key>" \
   SUPABASE_SERVICE_ROLE_KEY="<service-role-key>" \
   npm run test:db:concurrency

   SUPABASE_URL="https://<staging-ref>.supabase.co" \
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
   - Configure authorized receiver accounts & confirm commercial terms in `/admin/settings` (format validated; history logged to `payment_method_secret_history`).
   - Approve selected draft rates in `/admin/prices`.

## 7. Frontend Build, Hygiene Scan, Mode C Integration E2E & Static Hosting
```bash
bun install --frozen-lockfile
npm run typecheck
npm test
VITE_DEMO_MODE=false npm run build
VITE_DEMO_MODE=false npm run verify:assets
```
Deploy `dist/` to static hosting with SPA rewrite (`/* -> /index.html`, excluding `/assets/*`, `/brand/*`, `/manifest.webmanifest`, `/sw.js`, `/workbox-*.js`) and security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`). Then execute Mode C fail-closed real integration browser E2E (`npm run test:e2e:integration`) against the live staging URL.

## 8. Backup, Restore & Forward-Only Rollback
- **Pre-Migration Backup**: `pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges -f "backup_$(date -u +%Y%m%d_%H%M%SZ).dump"`
- **Restore**: `pg_restore --clean --if-exists --no-owner --no-privileges -d "$DATABASE_URL" backup_YYYYMMDD_HHMMSSZ.dump`
- **Migration Policy**: Never alter applied migrations `0001`–`0009`; roll forward with `0010_*.sql`.
