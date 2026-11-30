# Backup & Rollback Guide — MeticulouSaaS IT

## 1. Database Backup & Recovery (Supabase PostgreSQL)
- **Before any remote migration (`supabase db push`)**:
  - Trigger/verify a Supabase Dashboard backup (or `pg_dump --schema=public --format=custom` to an encrypted local backup outside the repo).
  - Never run `supabase db reset` on staging or production.
- **Forward-only Rollback Policy**:
  - Migrations `0001`–`0009` are immutable. If a future migration `0010+` introduces a defect, author a new forward-only corrective migration (`0011_*.sql`) rather than editing applied history.

## 2. Frontend Deployment Rollback (Vercel)
1. Open Vercel Dashboard -> `meticulousaas` -> **Deployments**.
2. Locate the last known-good Production deployment.
3. Click **Promote to Production** (instant rollback without rebuilding).
4. Or via CLI after founder authorization: `vercel rollback <deployment-url>`.

## 3. Security Incident Response
1. Immediately disable affected payment rail(s) in Founder Command Center (`rpc_admin_toggle_payment_method(..., false)`).
2. Rotate compromised Supabase keys / JWT secrets in Supabase Dashboard and re-sync Vercel environment variables.
3. Review `public.audit_events` and `public.payment_method_secret_history` for unauthorized actions.
4. Revoke/re-enroll Founder TOTP MFA factor if account compromise is suspected.
