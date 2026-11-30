# Founder Launch & Staging Signoff Checklist — MeticulouSaaS IT

> The founder retains final commercial, infrastructure, legal, and production-release authority. Nothing in this checklist has been auto-activated or fabricated.

## Phase 1: Source Control & CI Verification
- [ ] Attach local workspace to `https://github.com/bhaifreakinsazzad-ops/MeticulouSaaS-IT` if applying from an exported artifact.
- [ ] Create and push branch `feat/c6-release-hardening` (never force-push `main`).
- [ ] Confirm GitHub Actions CI passes all three jobs (`verify`, `db-integration`, `browser-e2e`).

## Phase 2: Supabase Staging Provisioning
- [ ] Create/select staging Supabase project (free/zero-cost tier first).
- [ ] Apply migrations `0001` through `0007` in sequence (`supabase db push`).
- [ ] Load canonical baseline seed (`psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/seed.sql`) — confirms `145` draft rates (`active = false`, `price_minor = NULL`) and `5` disabled payment rails.
- [ ] Execute disposable-DB smoke verification on a staging/disposable database:
  ```bash
  psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -c "SET msit.allow_smoke_test = 'true';" -f supabase/tests/rls_and_ledger_smoke.sql
  ```
- [ ] Create private Storage bucket `msit-private` (`public = false`) if not already created by migration `0004`.
- [ ] Deploy Edge Functions (`catalog-import`, `private-file-access`) with `APP_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` set in Supabase Edge Function secrets.

## Phase 3: Single-Founder Identity & AAL2 MFA
- [ ] Register the single founder account via Supabase Auth.
- [ ] Insert the founder user UUID into `public.founder_roles` (`active = true`).
- [ ] Enroll TOTP Authenticator MFA on the founder account and confirm `aal2` session elevation before opening `/admin`.
- [ ] Verify a non-founder test customer receives `403 FORBIDDEN` on `/admin` routes, admin RPCs, and `catalog-import`.

## Phase 4: Commercial & Payment Receiver Activation (Founder Authority Only)
- [ ] In `/admin/settings`, configure only authorized merchant/commercial receiver accounts (bKash, Nagad, upay, Rocket, Pathao Pay Bangla QR), upload any private QR image to `msit-private/payment-qr/...`, review provider terms, check **Founder Commercial Gate**, and enable chosen rails.
- [ ] In `/admin/prices`, explicitly set approved BDT minor-unit prices and transition only selected services/rates/plans from `PRE_RELEASE`/`PILOT_GATE` to `APPROVED` + `active = true`.
- [ ] In `/admin/content` & `policy_versions`, finalize official English & Bangla policy version (`MSIT-POLICY-v1`) covering manual payment verification, bounded revisions, refund terms, and manual renewals.

## Phase 5: Staging End-to-End Dry Run & Production Release
- [ ] Deploy static frontend with `VITE_DEMO_MODE=false`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_ANON_KEY` (verify `npm run verify:assets` passes on the built `dist/`).
- [ ] Run one complete real-staging rehearsal: Customer signup -> Cart -> Checkout -> Order-scoped payment instructions -> Proof upload -> Payment submission -> Founder AAL2 verification (1 receipt) -> Partial refund test -> Delivery publish -> Bounded revision test -> Subscription renewal cycle test.
- [ ] Confirm custom domain HTTPS, `APP_URL` CORS origin match, and Supabase automated daily backup schedule before promoting from Staging to Production.
