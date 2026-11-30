# Founder Staging & Commercial Setup Guide (15 Steps) — MeticulouSaaS IT

This beginner-friendly guide walks the single Founder Super Admin through standing up a **zero-cost-first Supabase staging environment**, verifying real database/storage/Edge transactions, and preparing for controlled commercial launch.

> **Safety Rule:** Never use real customer money or production credentials until every staging step below passes cleanly.

---

## Step 1 — Verify Local Prerequisites
Install or confirm pinned tooling on your workstation:
- **Node.js** `v22.23.5` · **Bun** `1.4.4` · **Git**
- **Supabase CLI** `2.22.6` · **PostgreSQL client (`psql`)**
- Clone the repository and install dependencies from the frozen lockfile:
  ```bash
  git clone https://github.com/bhaifreakinsazzad-ops/MeticulouSaaS-IT.git
  cd MeticulouSaaS-IT
  bun install --frozen-lockfile
  ```

## Step 2 — Run Offline Verification Gates First
Confirm code quality and canonical inventory before touching any cloud service:
```bash
npm run typecheck
npm test
npm run import:catalog -- --dry-run
VITE_DEMO_MODE=false npm run build
VITE_DEMO_MODE=false npm run verify:assets
```
Expected: `26/26` unit/SQL tests pass; `145` unique canonical records (`141 PRE_RELEASE`, `4 PILOT_GATE`, `0` active, `0` priced); zero secrets or demo fixtures in `dist/`.

## Step 3 — Create a Free-Tier Staging Project in Supabase
1. Sign in to [Supabase](https://supabase.com) and create a new **Staging** project (name e.g. `meticulousaas-it-staging`, region closest to Bangladesh such as `ap-southeast-1` Singapore).
2. Save the database password securely in your password manager (never commit it to Git).
3. In **Project Settings -> API**, copy:
   - `Project URL` (`https://<staging-ref>.supabase.co`)
   - `anon` public key
   - `service_role` secret key (**server/CLI only — NEVER put in `VITE_*` variables!**)

## Step 4 — Link the Repository to Your Staging Project
```bash
supabase login
supabase link --project-ref <staging-ref>
```

## Step 5 — Push Forward-Only Migrations (`0001` through `0009`)
Apply all 9 migrations in strict forward order:
```bash
supabase db push
```
Confirm in Supabase Dashboard -> **Database -> Migrations** that `0001` through `0009` are all applied without errors.

## Step 6 — Load the Canonical Draft Catalog & Disabled Payment Rails
Run the idempotent seed script against your staging database URL:
```bash
psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -f supabase/seed.sql
```
Verify:
- `145` canonical catalog rate options exist, all `active = false`, `price_minor IS NULL`.
- All `5` manual payment rails (`bkash`, `nagad`, `rocket`, `upay`, `pathao_pay_qr`) exist with `enabled = false`.
- Running `seed.sql` a second time succeeds cleanly with zero duplicate rows.

## Step 7 — Run the Transactional RLS, Storage & Ledger Smoke Suite
On a **disposable** local or staging database (never run against live customer production data):
```bash
psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -c "SET msit.allow_smoke_test = 'true';" -f supabase/tests/rls_and_ledger_smoke.sql
```
This runs inside `BEGIN; ... ROLLBACK;` and verifies `anon` catalog/policy reads, `0007` privilege locks, bidirectional aliases, package overlaps, atomic idempotency, payment verification/rejection/refunds, storage orphan-only deletion, receiver validation, renewal consent, and `UNDERFUNDED_REVIEW` reconciliation.

## Step 8 — Check `migration_conflict_reports` (Upgrades Only)
If you upgraded an existing database from `0001–0005` to `0006–0009`, inspect any historical reference collisions detected by Migration `0008`:
```sql
SELECT * FROM public.migration_conflict_reports WHERE resolved = false;
```
On a fresh staging database, this table will have `0` rows.

## Step 9 — Configure Edge Function Secrets & Deploy Edge Functions
Set server-side secrets (replace `<your-staging-domain>` with your actual staging URL, e.g. `https://staging.meticulousaas.com`):
```bash
supabase secrets set \
  APP_URL="https://<your-staging-domain>" \
  ALLOWED_ORIGINS="https://<your-staging-domain>,http://localhost:3000"
```
Deploy both Edge Functions:
```bash
supabase functions deploy catalog-import
supabase functions deploy private-file-access
```

## Step 10 — Verify Multi-Connection Concurrency & Live Edge Functions
Run the automated C7 integration scripts against your staging instance:
```bash
SUPABASE_URL="https://<staging-ref>.supabase.co" \
SUPABASE_ANON_KEY="<anon-key>" \
SUPABASE_SERVICE_ROLE_KEY="<service-role-key>" \
npm run test:db:concurrency

SUPABASE_URL="https://<staging-ref>.supabase.co" \
SUPABASE_ANON_KEY="<anon-key>" \
SUPABASE_SERVICE_ROLE_KEY="<service-role-key>" \
EDGE_TEST_ORIGIN="https://<your-staging-domain>" \
npm run test:edge
```

## Step 11 — Configure Supabase Auth & Redirect URLs
In Supabase Dashboard -> **Authentication -> URL Configuration**:
- Set **Site URL** to `https://<your-staging-domain>`.
- Add `https://<your-staging-domain>/auth/callback` to **Redirect URLs**.
- Keep **Email/Password** enabled; keep **Anonymous Sign-Ins** disabled; enable **MFA TOTP (App Authenticator)**.

## Step 12 — Bootstrap the Single Founder Super Admin Account & TOTP `aal2`
1. Register your single founder email via `/register` (or Supabase Dashboard -> Auth -> Users) and copy your user UUID `<FOUNDER_UUID>`.
2. Promote that single user in SQL Editor (enforced by unique index `uq_single_active_founder_admin`):
   ```sql
   INSERT INTO public.founder_roles (user_id, active)
   VALUES ('<FOUNDER_UUID>', true)
   ON CONFLICT (user_id) DO UPDATE SET active = true;
   ```
3. Sign in at `/login`, enroll your Authenticator app (Google Authenticator / Authy / 1Password) TOTP MFA factor, and verify the 6-digit code so your session reaches **`aal2`**.

## Step 13 — Build & Deploy the Fail-Closed Frontend (`VITE_DEMO_MODE=false`)
Configure your static host (Cloudflare Pages / Vercel / Netlify free tier) with:
- `VITE_SUPABASE_URL=https://<staging-ref>.supabase.co`
- `VITE_SUPABASE_ANON_KEY=<anon-key>`
- `VITE_DEMO_MODE=false`
- `VITE_ENABLE_GOOGLE_OAUTH=false` (unless explicitly configured)
- `VITE_ENABLE_PHONE_OTP=false` (unless explicitly configured)

Build command: `VITE_DEMO_MODE=false npm run build && VITE_DEMO_MODE=false npm run verify:assets` · Output directory: `dist`

## Step 14 — Run Mode C Real Integration Browser E2E
Create a real staging test customer account and execute Mode C (zero mock fallback):
```bash
BASE_URL="https://<your-staging-domain>" \
VITE_SUPABASE_URL="https://<staging-ref>.supabase.co" \
E2E_CUSTOMER_EMAIL="<staging-customer-email>" \
E2E_CUSTOMER_PASSWORD="<staging-customer-password>" \
E2E_FOUNDER_EMAIL="<founder-email>" \
E2E_FOUNDER_PASSWORD="<founder-password>" \
npm run test:e2e:integration
```

## Step 15 — Founder Commercial Activation Gate (Explicit Signoff Only)
Only after staging passes completely and you are ready to accept real BDT payments on Production:
1. Sign in as Founder (`aal2`) -> `/admin/settings`: enter your real authorized merchant/receiver wallet or bank account, upload private Pathao Pay QR (if used), check **Founder Commercial Terms Confirmed**, and enable only the payment rails you actively monitor.
2. Go to `/admin/prices`: review, set approved BDT prices, and explicitly activate ONLY the specific services/packages/plans you are ready to sell.
3. Verify `/admin/audit` records every receiver change and rate activation cleanly.
