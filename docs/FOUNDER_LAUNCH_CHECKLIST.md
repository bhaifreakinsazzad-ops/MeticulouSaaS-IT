# Founder launch and staging signoff

## Candidate and database

- [ ] Confirm the three mandatory GitHub Actions jobs pass for the release candidate and record its commit and preview.
- [x] Production project `qovpnxibcdwfqltvbsgq` has migration versions 0001 through 0015, the three active Edge Functions, and the private `msit-private` storage bucket. Verified 30 November 2026.
- [ ] Verify the protected staging target and isolated test data before running transactional UAT. The existing production database is already initialized.
- [ ] Verify recovery by restoring a backup into a separate environment.

## Phase 3: Single-Founder Identity & AAL2 MFA Bootstrap
- [ ] Register the single founder account via the app’s Supabase Auth flow (`/register` or `/login`).
- [ ] Insert the founder user UUID into `public.founder_roles` (`active = true`):
  ```sql
  INSERT INTO public.founder_roles (user_id, active) VALUES ('<FOUNDER_UUID>', true)
  ON CONFLICT (user_id) DO UPDATE SET active = true;
  ```
- [ ] Open `/app/security` on the signed-in founder account, enroll an authenticator and verify its six-digit code and elevate session to `aal2` before opening `/admin`.
- [ ] Verify a regular customer receives `403 FORBIDDEN` on all `/admin` routes, RPCs, and draft queries.

## Phase 4: Commercial & Payment Receiver Activation (Founder Authority Only)
- [ ] In `/admin/settings`, configure only founder-approved receiver accounts from the supported rails (`bKash`, `Nagad`, `upay`, `Rocket`, `Pathao Pay Bangla QR`).
- [ ] Upload payment QR images (`image/png`, `image/jpeg`, `image/webp` max 5MB).
- [ ] Review and check **Founder Commercial Terms Gate** before enabling any payment rail.
- [ ] In `/admin/prices`, review draft prices via `adminListCatalogDrafts()`, set approved BDT minor poisha prices, and transition only selected services from `PRE_RELEASE`/`PILOT_GATE` to `APPROVED` + `active = true`.
- [ ] Confirm the universal policy version, manual payment verification, bounded revisions, refund terms and renewal interval before publication.

## Phase 5: Vercel Pro Hosting & Domain Verification
- [ ] Transfer or link Vercel project `meticulousaas` to the commercial Pro team `db-x-codex` to comply with Vercel TOS.
- [ ] Verify environment variables: `VITE_DEMO_MODE=false`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
- [ ] Verify preview build passes `verify:assets` (0 secret leaks, 0 private docs, valid emblem SHA-256).
- [ ] Confirm both public HTTPS domains resolve to the authorized release.

## Phase 6: Founder Operational UAT Walkthrough (20-Step Runbook)
- [ ] Complete the 20-step Founder UAT walkthrough documented in `docs/AG04_RELEASE_REPORT.md` (Guest exploration -> Cart -> Checkout -> Order payment instructions -> Proof upload -> Founder AAL2 verification -> 1 Receipt & Ledger entry -> Deliverable upload -> Signed download -> Bounded revision request -> Subscription cycle 2 renewal -> Partial refund underfunding reconciliation -> Support thread).
- [ ] Confirm mobile responsiveness on physical Android and iOS devices.
- [ ] Record formal written release decision: promote to production or remain on `HOLD`.
