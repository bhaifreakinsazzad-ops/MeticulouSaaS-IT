# Founder launch and staging signoff

**COMMERCIAL HOLD remains active.** Technical preparation does not authorize merge, production promotion, prices, receivers or public policy.

## Candidate and infrastructure

- [ ] R17 candidate passes all three mandatory CI jobs at its final SHA and the PR evidence is reconciled.
- [x] Production Supabase has migrations 0001–0015, three active Edge Functions and private `msit-private` Storage (read-only verification, 30 November 2026).
- [x] Exactly one confirmed founder role and one verified TOTP factor were previously read back.
- [ ] Select and provision protected hosted staging with a disposable/separate backend. Current public preview is not protected staging.
- [x] Synthetic encrypted public-schema/private-file restore rehearsal is wired into disposable CI.
- [ ] Approve an encrypted hosted backup destination and complete a representative hosted restore, including Auth/Storage gaps.

## Hosting

- [ ] Choose Option A, B or C in `R17_COMMERCIAL_DECISION_PACKAGE.md`. Recommendation: upgrade current `w9h-engineering` scope to Vercel Pro when USD 20/month plus tax/usage is authorized.
- [ ] Do not transfer to `db-x-codex` unless billing, owner/access, canary and rollback are independently verified.
- [ ] Verify production env names, Auth callbacks, exact Edge CORS origins, both domains and rollback after any authorized change.

## Guided founder UAT

- [ ] Complete all 20 operations in `FOUNDER_UAT_RUNBOOK.md` on protected staging using synthetic data and no real money.
- [ ] Record actual founder pass/fail; do not substitute CI for founder participation.
- [ ] Confirm physical Android and iOS/PWA experience.

## Commercial approval

- [ ] Review all 145 disabled rows in `COMMERCIAL_APPROVAL_WORKSHEET.csv`; approve only selected public prices, tax, delivery and revision terms.
- [ ] Confirm a selective pilot scope. Historical LaunchSite BDT 1,499 and BDT 99/month hosting figures remain unapproved candidates.
- [ ] Verify exact bKash/Nagad/upay/Rocket/Pathao Pay account ownership and provider eligibility; upload PNG receiver QR only where applicable.
- [ ] Approve subscription interval, renewal timing, grace, cancellation and underfunded-entitlement handling. No automatic debit.
- [ ] Obtain legal/privacy/tax review of `COMMERCIAL_POLICY_DRAFT.md`, then explicitly approve a version before publication.
- [ ] Provide separate explicit authorization for payment-rail activation, selected rate activation, PR merge and production promotion.
- [ ] Explicitly lift the commercial HOLD only after every release gate is satisfied.
