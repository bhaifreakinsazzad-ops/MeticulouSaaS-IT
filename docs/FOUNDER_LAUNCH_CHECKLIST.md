# Founder launch and staging signoff

## Candidate and database

- [x] Candidate code `3dca0c2` passed all three CI jobs in run `46454337592`; preview `dpl_2uvb48zCsh83XFV9v7ZUHjv9coNT` is READY.
- [x] Production project `qovpnxibcdwfqltvbsgq` has migration versions 0001 through 0015, the three active Edge Functions, and the private `msit-private` storage bucket. Verified 30 November 2026.
- [ ] Verify the protected staging target and isolated test data before running transactional UAT. The existing production database is already initialized.
- [ ] Verify recovery by restoring a backup into a separate environment.

## Phase 3: Single-Founder Identity & AAL2 MFA Bootstrap
- [x] The confirmed founder account was authorized and activated in production on 30 November 2026. Hosted readback found exactly one active founder.
- [x] The founder enrolled a TOTP authenticator through the release preview. Supabase confirms one verified factor. The founder should confirm a fresh AAL2 session in `/app/security` before operations.
- [ ] Verify a regular customer receives `403 FORBIDDEN` on all `/admin` routes, RPCs, and draft queries.

## Phase 4: Commercial & Payment Receiver Activation (Founder Authority Only)
- [ ] In `/admin/settings`, configure only founder-approved receiver accounts from the supported rails (`bKash`, `Nagad`, `upay`, `Rocket`, `Pathao Pay Bangla QR`).
- [ ] Upload payment QR images (`image/png`, `image/jpeg`, `image/webp` max 5MB).
- [ ] Review and check **Founder Commercial Terms Gate** before enabling any payment rail.
- [ ] In `/admin/prices`, review draft prices via `adminListCatalogDrafts()`, set approved BDT minor poisha prices, and transition only selected services from `PRE_RELEASE`/`PILOT_GATE` to `APPROVED` + `active = true`.
- [ ] Confirm the universal policy version, manual payment verification, bounded revisions, refund terms and renewal interval before publication.

## Phase 5: Vercel Pro Hosting & Domain Verification
- [ ] Restore active billing on the existing Pro team `db-x-codex` or approve another eligible hosting plan. The attempted transfer returned both domains as `402 DEPLOYMENT_DISABLED` because Pro billing was `expired`; the existing project was returned to `w9h-engineering` and both domains recovered.
- [ ] Verify environment variables: `VITE_DEMO_MODE=false`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
- [ ] Verify preview build passes `verify:assets` (0 secret leaks, 0 private docs, valid emblem SHA-256).
- [ ] Confirm both public HTTPS domains resolve to the authorized release.

## Phase 6: Founder Operational UAT Walkthrough (20-Step Runbook)
- [ ] Complete the 20-step Founder UAT walkthrough documented in `docs/AG04_RELEASE_REPORT.md` (Guest exploration -> Cart -> Checkout -> Order payment instructions -> Proof upload -> Founder AAL2 verification -> 1 Receipt & Ledger entry -> Deliverable upload -> Signed download -> Bounded revision request -> Subscription cycle 2 renewal -> Partial refund underfunding reconciliation -> Support thread).
- [ ] Confirm mobile responsiveness on physical Android and iOS devices.
- [x] Founder decision on 30 November 2026: keep the existing Vercel project on `w9h-engineering` and pause commercial launch on `HOLD`. No candidate production promotion or transfer to the expired Pro team is authorized.
