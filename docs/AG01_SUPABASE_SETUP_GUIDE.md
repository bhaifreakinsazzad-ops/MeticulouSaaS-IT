# AG-01 Supabase Setup Guide

> **Safety Rule:** Never run `supabase db reset`, `rls_and_ledger_smoke.sql`, or `db-concurrency-test.ts` against a staging or production database containing real records.

## 1. Environment Separation
- **Local Disposable:** `supabase start` (uses `supabase/config.toml`, `project_id = "meticulousaas-it-local"`).
- **Staging / Production:** Linked remote project (`qovpnxibcdwfqltvbsgq.supabase.co`).

## 2. Applying Migrations (`0001`–`0009`)
1. Authenticate via `supabase login` (founder completes browser auth).
2. Link project: `supabase link --project-ref <AUTHORIZED_PROJECT_REF>`
3. Inspect pending migrations: `supabase migration list`
4. Push forward-only migrations: `supabase db push`
5. Seed canonical catalog (idempotent, 0 active prices, 5 disabled payment rails):
   `psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -f supabase/seed.sql`

## 3. Deploying Edge Functions
```bash
supabase functions deploy catalog-import
supabase functions deploy private-file-access
```
Configure Edge Function secrets (`ALLOWED_ORIGINS`, `APP_URL`) in Supabase Dashboard -> Edge Functions -> Secrets. Both functions enforce internal JWT + `aal2` / tenant ownership checks before any privileged operation.

## 4. Founder Super Admin Bootstrap & TOTP MFA
1. Founder signs up / signs in via Supabase Auth email+password.
2. Insert founder `user_id` into `public.founder_roles (user_id, role, active)` via SQL Editor (unique index `uq_single_active_founder_admin` enforces a single active founder).
3. Founder enrolls TOTP authenticator in `/admin` / Account Security to obtain `aal2` sessions for all privileged RPCs.
