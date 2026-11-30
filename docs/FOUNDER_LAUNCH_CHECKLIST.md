# Founder Launch & Staging Signoff Checklist — MeticulouSaaS IT (Work Order AG-04)

> The Founder retains final commercial, infrastructure, legal, and production-release authority. Nothing in this checklist has been auto-activated or fabricated.

---

## Phase 1: Source Control & CI Verification
- [ ] Working branch is `feat/ag03-complete-mvp-release` (never force-push `main`).
- [ ] Confirm GitHub Actions CI passes all three jobs (`verify`, `db-integration`, `browser-e2e`) on latest commit.
- [ ] Confirm local `npm test` passes (29/29), `npm run typecheck` passes (0 errors), and `npm run import:catalog -- --dry-run` reports 145 canonical records.

## Phase 2: Supabase Staging Provisioning & Parity
- [ ] Staging Supabase project identified: `qovpnxibcdwfqltvbsgq` (zero-cost tier).
- [ ] Run `supabase link --project-ref qovpnxibcdwfqltvbsgq` and execute `supabase db push` to apply forward-only migrations `0001` through `0011`.
- [ ] Verify `0011` projection table `published_rate_options` and sealed RLS on `rate_options`.
- [ ] Load canonical baseline seed (`psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/seed.sql`) — confirms `145` baseline records (`active = false`, `price_minor = NULL`) and `5` disabled payment rails.
- [ ] Confirm private Storage bucket `msit-private` (`public = false`) exists with policies applied.
- [ ] Deploy Edge Functions (`catalog-import`, `private-file-access`) with `APP_URL`, `ALLOWED_ORIGINS`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` set in Supabase secrets.

## Phase 3: Single-Founder Identity & AAL2 MFA Bootstrap
- [ ] Register the single founder account via Supabase Auth (`/auth/login` or staging signup).
- [ ] Insert the founder user UUID into `public.founder_roles` (`active = true`):
  ```sql
  INSERT INTO public.founder_roles (user_id, active) VALUES ('<FOUNDER_UUID>', true)
  ON CONFLICT (user_id) DO UPDATE SET active = true;
  ```
- [ ] Enroll TOTP Authenticator MFA on the founder account and elevate session to `aal2` before opening `/admin`.
- [ ] Verify a regular customer receives `403 FORBIDDEN` on all `/admin` routes, RPCs, and draft queries.

## Phase 4: Commercial & Payment Receiver Activation (Founder Authority Only)
- [ ] In `/admin/settings`, configure receiver accounts for the approved 5 rails (`bKash`, `Nagad`, `upay`, `Rocket`, `Pathao Pay Bangla QR`).
- [ ] Upload payment QR images (`image/png`, `image/jpeg`, `image/webp` max 5MB).
- [ ] Review and check **Founder Commercial Terms Gate** before enabling any payment rail.
- [ ] In `/admin/prices`, review draft prices via `adminListCatalogDrafts()`, set approved BDT minor poisha prices, and transition only selected services from `PRE_RELEASE`/`PILOT_GATE` to `APPROVED` + `active = true`.
- [ ] In `/admin/content`, finalize official policy version (`MSIT-POLICY-v1`) covering manual payment verification, bounded revisions, refund terms, and 30-day manual renewals.

## Phase 5: Vercel Pro Hosting & Domain Verification
- [ ] Transfer or link Vercel project `meticulousaas` to the commercial Pro team `db-x-codex` to comply with Vercel TOS.
- [ ] Verify environment variables: `VITE_DEMO_MODE=false`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
- [ ] Verify preview build passes `verify:assets` (0 secret leaks, 0 private docs, valid emblem SHA-256).
- [ ] Configure custom production domain and HTTPS certificates.

## Phase 6: Founder Operational UAT Walkthrough (20-Step Runbook)
- [ ] Complete the 20-step Founder UAT walkthrough documented in `docs/AG04_RELEASE_REPORT.md` (Guest exploration -> Cart -> Checkout -> Order payment instructions -> Proof upload -> Founder AAL2 verification -> 1 Receipt & Ledger entry -> Deliverable upload -> Signed download -> Bounded revision request -> Subscription cycle 2 renewal -> Partial refund underfunding reconciliation -> Support thread).
- [ ] Confirm mobile responsiveness on physical Android and iOS devices.
- [ ] Record formal written release decision: promote to production or remain on `HOLD`.
