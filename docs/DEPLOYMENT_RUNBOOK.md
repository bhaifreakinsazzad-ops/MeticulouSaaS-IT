# Deployment & Operations Runbook — MeticulouSaaS IT

## 1. Prerequisites & Tooling
- Node.js `v22+` and npm `v10+`
- Supabase CLI (`supabase`), PostgreSQL client (`psql`), and a free-tier Supabase project (Staging first; Production only after founder go-live approval)
- Git repository access (`https://github.com/bhaifreakinsazzad-ops/MeticulouSaaS-IT`)

## 2. Environment Configuration
### Client Build Variables (Safe for Public Bundle)
Configure in hosting dashboard or `.env.production.local` (never commit):
- `VITE_SUPABASE_URL=https://<project-ref>.supabase.co`
- `VITE_SUPABASE_ANON_KEY=<supabase-anon-key>`
- `VITE_DEMO_MODE=false` (MUST be `false` for staging & production builds)
- `VITE_APP_NAME=MeticulouSaaS IT`

### Server / Edge Function Secrets (Never Prefix with `VITE_`)
Configure via `supabase secrets set`:
- `SUPABASE_URL=https://<project-ref>.supabase.co`
- `SUPABASE_SERVICE_ROLE_KEY=<service-role-key>` (for `catalog-import` & `private-file-access`)
- `APP_URL=https://<your-staging-or-prod-domain>` (CORS allowlist origin)

## 3. Git Branch & Handover Setup (Run in Repo Root)
```bash
git checkout -b feat/fe02-be01-mvp
git status
git add .
git commit -m "feat(fe02-be01): harden frontend and integrate supabase backend"
git push -u origin feat/fe02-be01-mvp
```

## 4. Database Schema, Seed & Smoke Verification (Staging)
1. **Link Supabase Project**:
   ```bash
   supabase link --project-ref <staging-project-ref>
   ```
2. **Apply Migrations (`0001` through `0005`)**:
   ```bash
   supabase db push
   ```
3. **Verify Canonical Import Dry-Run & Generate/Verify Seed**:
   ```bash
   npm run import:catalog -- --dry-run
   ```
   Expected: source SHA-256 `0c78ff78973325f01e1f79b82577bf850f5c214cd950d6aaf0914a499c2bbce0`, counts `7 / 39 / 67 / 54 / 14 / 10 / 9` (`145` unique rows), `0` active rows, `0` non-null prices.
4. **Load Idempotent Seed (`supabase/seed.sql`)**:
   ```bash
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/seed.sql
   ```
5. **Run Non-Destructive RLS & Ledger Smoke Test (`BEGIN; ... ROLLBACK;`)**:
   ```bash
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_and_ledger_smoke.sql
   ```
   Confirm all assertions pass cleanly and rollback leaves staging state untouched.

## 5. Edge Function Deployment & Storage Setup
1. Confirm private storage bucket `msit-private` exists (created by `0004_fulfillment_support_audit_storage.sql`) with public access disabled.
2. Set Edge Function secrets and deploy:
   ```bash
   supabase secrets set APP_URL="https://<staging-domain>"
   supabase functions deploy catalog-import --no-verify-jwt=false
   supabase functions deploy private-file-access --no-verify-jwt=false
   ```

## 6. Private Founder Bootstrap & TOTP MFA Enrollment
1. Create the single founder user account through Supabase Auth (or sign up in `/auth` on staging).
2. Copy the founder's `auth.users.id` UUID from Supabase Dashboard -> Authentication -> Users.
3. Promote the single founder inside SQL Editor (replace `<FOUNDER_UUID>` and `<FOUNDER_EMAIL>`):
   ```sql
   INSERT INTO public.founder_roles (user_id, role, active)
   VALUES ('<FOUNDER_UUID>', 'FOUNDER_ADMIN', true)
   ON CONFLICT (user_id) DO UPDATE SET role = 'FOUNDER_ADMIN', active = true;
   ```
   (`uq_single_active_founder_admin` prevents adding a second active `FOUNDER_ADMIN`.)
4. Sign into `/admin` -> **Security / MFA**, enroll a TOTP authenticator app, and verify a 6-digit code so the JWT reaches `aal2`.
5. Keep all `145` catalog rates inactive and all 5 payment rails disabled (`enabled = false`) until explicit founder commercial signoff.

## 7. Frontend Build, Asset Scan & Static Hosting
1. Run local checks and production build:
   ```bash
   npm run typecheck
   npm test
   VITE_DEMO_MODE=false npm run build
   VITE_DEMO_MODE=false npm run verify:assets
   ```
2. Deploy `dist/` to static hosting (Cloudflare Pages, Vercel static output, or Netlify) with:
   - SPA fallback rewrite (`/* -> /index.html` status 200) **excluding** `/api/*`, `/assets/*`, `/brand/*`, `/manifest.webmanifest`, `/sw.js`, `/workbox-*.js`.
   - Security headers: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`.

## 8. Backup, Restore & Rollback
- **Logical Backup (Before any price publish or migration)**:
  ```bash
  pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges -f "backup_$(date +%Y%m%d_%H%M%S).dump"
  ```
- **Restore**:
  ```bash
  pg_restore --clean --if-exists --no-owner --no-privileges -d "$DATABASE_URL" backup_YYYYMMDD_HHMMSS.dump
  ```
- **Schema / App Rollback**: Never edit historical applied migrations (`0001`–`0005`); apply a new forward-only corrective migration (`0006_*.sql`). Static hosting rollbacks revert directly to the previous immutable `dist/` deployment artifact.
