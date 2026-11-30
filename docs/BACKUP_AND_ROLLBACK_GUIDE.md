# Backup & Rollback Guide — MeticulouSaaS IT

## 1. Database Backup & Recovery (Supabase PostgreSQL)
- **Current hosted gap (30 November 2026):** The project listed no physical backups and point-in-time recovery is disabled. No isolated restore rehearsal has been completed. Source migrations and a public-schema dump alone do not recover Auth identities or private Storage objects.
- **Release requirement:** Select an authorized backup location and encryption method, capture business data and private objects with access controls, and restore representative records into an isolated environment. Record actual recovery time and data gaps before commercial activation.
- **Before any remote migration (`supabase db push`)**:
  - Trigger/verify a Supabase Dashboard backup (or `pg_dump --schema=public --format=custom` to an encrypted local backup outside the repo).
  - Never run `supabase db reset` on staging or production.
- **Forward-only Rollback Policy**:
  - Applied migrations `0001`–`0015` are immutable. Correct a new migration with a later forward-only migration after review.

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
