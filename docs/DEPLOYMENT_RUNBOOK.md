# Deployment & Operations Runbook — MeticulouSaaS IT (C6)

## 1. Prerequisites & Pinned Tooling
- Node.js `v22.23.5`, Bun `1.4.4` (with `bun.lock`), npm `10.9.9`
- Supabase CLI `2.22.6`, PostgreSQL client (`psql`), and a zero-cost-tier Supabase project (Staging first; Production only after founder go-live approval)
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
- `APP_URL=https://<your-staging-or-prod-domain>` (strict CORS allowlist origin)

## 3. Git Branch & PR Setup (Run on Git Clone)
```bash
git checkout -b feat/c6-release-hardening
git status
git add .
git commit -m "feat(c6): release candidate hardening, forward-only sql 0006-0007, and browser e2e"
git push -u origin feat/c6-release-hardening
```

## 4. Database Schema (`0001–0007`), Seed & Disposable Smoke Verification (Staging)
1. **Link Supabase Project & Apply Forward-Only Migrations (`0001`–`0007`)**:
   ```bash
   supabase link --project-ref <staging-project-ref>
   supabase db push
   ```
2. **Verify Canonical Catalog Dry-Run**:
   ```bash
   npm run import:catalog -- --dry-run
   ```
   Expected: `7` departments, `39` services, `67` core, `54` add-ons, `14` solutions, `10` plan tiers (`9` families) = `145` unique rows; `0` active; `0` non-null prices.
3. **Load Idempotent Seed (`supabase/seed.sql`)**:
   ```bash
   psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -f supabase/seed.sql
   ```
4. **Run Non-Destructive RLS & Ledger Smoke Suite (`BEGIN; ... ROLLBACK;`)** *(requires disposable-DB opt-in guard)*:
   ```bash
   psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -c "SET msit.allow_smoke_test = 'true';" -f supabase/tests/rls_and_ledger_smoke.sql
   ```

## 5. Edge Function Deployment & Storage Setup
1. Confirm private bucket `msit-private` (`public = false`) exists with `0007` policies applied.
2. Deploy hardened Edge Functions:
   ```bash
   supabase secrets set APP_URL="https://<staging-domain>"
   supabase functions deploy catalog-import --no-verify-jwt=false
   supabase functions deploy private-file-access --no-verify-jwt=false
   ```

## 6. Private Founder Bootstrap, AAL2 MFA & Commercial Activation
1. Sign up the single founder account via Supabase Auth and copy `<FOUNDER_UUID>`.
2. Insert into `public.founder_roles`:
   ```sql
   INSERT INTO public.founder_roles (user_id, active)
   VALUES ('<FOUNDER_UUID>', true)
   ON CONFLICT (user_id) DO UPDATE SET active = true;
   ```
3. Enroll TOTP Authenticator MFA and verify code to elevate JWT to `aal2`.
4. Only after founder approval:
   - Configure authorized receiver accounts & confirm commercial terms in `/admin/settings`.
   - Approve selected draft rates in `/admin/prices`.

## 7. Frontend Build, Hygiene Scan & Static Hosting
```bash
bun install --frozen-lockfile
npm run typecheck
npm test
VITE_DEMO_MODE=false npm run build
VITE_DEMO_MODE=false npm run verify:assets
```
Deploy `dist/` to static hosting with SPA rewrite (`/* -> /index.html`, excluding `/assets/*`, `/brand/*`, `/manifest.webmanifest`, `/sw.js`, `/workbox-*.js`) and security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`).

## 8. Backup, Restore & Forward-Only Rollback
- **Pre-Migration Backup**: `pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges -f "backup_$(date -u +%Y%m%d_%H%M%SZ).dump"`
- **Restore**: `pg_restore --clean --if-exists --no-owner --no-privileges -d "$DATABASE_URL" backup_YYYYMMDD_HHMMSSZ.dump`
- **Migration Policy**: Never alter applied migrations `0001`–`0007`; roll forward with `0008_*.sql`.
