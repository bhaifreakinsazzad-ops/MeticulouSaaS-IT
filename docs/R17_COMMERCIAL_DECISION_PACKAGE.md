# R17 commercial decision package

Prepared 30 November 2026. Nothing here authorizes a purchase, transfer, migration, receiver activation, public price, policy publication or production deployment.

## Hosting decision matrix

| Parameter | A — Upgrade current `w9h-engineering` to Vercel Pro | B — Restore `db-x-codex` Pro billing, then canary | C — Migrate static frontend to Cloudflare Pages |
|---|---|---|---|
| Commercial eligibility | Yes on Pro; Vercel says Pro is for professionals/businesses. Hobby is expressly personal/non-commercial only. | Yes only after billing is active and team ownership/access are reverified. | Cloudflare's self-serve agreement supports entities and has no non-commercial-only restriction; acceptable-use rules apply. Free Services carry no service liability and may be terminated. |
| Initial cost | USD 20 platform fee, taxes excluded; one deploying seat and USD 20 usage credit included. | At least USD 20/month plus any overdue balance/tax/usage; exact restoration charge is unknown until billing confirms it. | USD 0 within Free limits; DNS migration and operator time are not zero-cost. Workers Paid starts at USD 5/month if needed. |
| Expected minimum | USD 20/month plus tax and overages. | USD 20/month plus tax/overages after any arrears. | USD 0/month for static Pages within limits; optional paid services extra. |
| Applicable limits | Pro credit/on-demand model; spend controls must be set. | Same, once active. | Pages Free: 500 builds/month, 20,000 files/site, 25 MiB/file, 100 custom domains and 100 projects. Pages Functions consume Workers quotas; this SPA can call Supabase directly. |
| Domain impact | None expected; preserves aliases and external DNS. | Transfer risks aliases and already disabled both domains when billing was expired. | Apex domain requires Cloudflare zone/nameserver change; Auth redirects and Edge CORS must be updated and tested. |
| Deployment history | Preserved. | Preserved only if a later verified transfer succeeds. | Vercel history is not imported; Cloudflare starts new history. |
| Staging capability | Existing previews remain; protected non-demo UAT also needs an isolated backend. Per-project Vercel password protection is a separate USD 20/month Pro add-on; verify whether team-only Vercel Authentication is sufficient. | Same after billing/access are proven. | Preview deployments can be protected with Cloudflare Access. Backend isolation still requires a separate authorized Supabase target. |
| Migration complexity | Low: billing, environment recheck, canary, domain/function smoke. | High: settle billing, confirm owner/permissions, canary, transfer plan and rollback. | Medium/high: project, Git/CI, SPA fallback/headers/PWA, DNS, Auth callbacks, CORS, canary and rollback. |
| Rollback | Existing deployment history and domains remain in place. | Transfer back only after rehearsed rollback; never repeat the previous unverified move. | Keep Vercel untouched during canary; revert DNS after TTL-aware validation. |
| Founder action | Approve USD 20/month plus tax/overages and payment method; separately approve controlled upgrade. | Restore billing personally, settle any balance, confirm team ownership, then approve a canary—no transfer yet. | Approve Cloudflare account/terms, DNS migration and canary; accept Free-service risk. |

Current references: [Vercel terms](https://vercel.com/legal/terms), [Vercel Pro pricing](https://vercel.com/docs/plans/pro-plan), [Cloudflare Workers/Pages pricing](https://www.cloudflare.com/plans/developer-platform/), [Cloudflare self-serve agreement](https://www.cloudflare.com/terms/), [Pages limits](https://developers.cloudflare.com/pages/platform/limits/), and [protected previews](https://developers.cloudflare.com/pages/configuration/preview-deployments/).

Recommendation: choose Option A when the founder can authorize USD 20/month plus tax/usage. It is lowest risk because it keeps project identity, domains, environment and history. Option C is the cost-minimizing fallback but requires DNS/platform migration. Option B is not recommended while `db-x-codex` billing remains expired.

Before any future change: verify billing, commercial eligibility, owner/access and domain control; inventory environment and redirects; produce a fail-closed build; deploy a non-production canary; test Auth callbacks and exact CORS origins; prepare provider/DNS rollback; obtain explicit authorization; cut over; then verify both domains and actual application functions. Never transfer a live project to an unverified billing scope.

## Protected staging status

| Option | Prepared state | Limitation / founder decision |
|---|---|---|
| Separate hosted Supabase staging + protected frontend | Architecture and acceptance scripts prepared | Best founder UAT fidelity; requires authorization and quoted provider cost. No project created. |
| Protected temporary frontend + disposable backend | CI/local disposable backend and exact fixtures prepared | Requires a securely reachable temporary backend and access policy. Current public Vercel preview is not protected staging. |
| Local full-stack acceptance | Implemented in mandatory CI with Auth, Storage, Edge Functions, PostgreSQL, TOTP and browser UI | Real and isolated but not hosted staging and not directly suitable for founder participation. |

No public synthetic preview points at production financial data. Hosted staging and founder UAT remain pending.

## Commercial worksheet and selective pilot

`docs/COMMERCIAL_APPROVAL_WORKSHEET.csv` contains all 145 unique canonical rate records, scopes, units, compatible add-ons, delivery/subscription fields and blank amounts. Every row is pending and disabled; it contains no internal costs or margins.

Pilot candidate for evaluation only: LaunchSite, due to its bounded storefront scope. Historical candidates—BDT 1,499 once and optional hosting BDT 99/month from month two—are unapproved references, not authoritative prices. Founder must confirm scope, capacity, revisions, delivery, tax, margin and receiver.

## Receiver and subscription approvals

For bKash, Nagad, upay, Rocket and Pathao Pay Bangla QR, verify provider/business eligibility, account type, legal owner, exact receiver identifier, destination, customer instructions, PNG QR where applicable, refund path, settlement evidence and terms. Never guess a number or enable a rail during HOLD.

Current subscription behavior is fixed 30-day cycles, separate customer-authorized renewal orders, manual payment verification and no automatic debit. Founder must approve or replace the model, renewal timing, grace period, cancellation cutoff and underfunded-entitlement handling. A calendar-month model requires a scoped change and regression pass.

## Consolidated founder decisions still required

1. Commercial host (recommended A; fallback C), budget and authorization.
2. Hosted staging backend/access approach and any cost.
3. Encrypted backup destination, retention and proposed RPO/RTO.
4. Guided founder UAT session.
5. Pilot scope, public price, tax, delivery and revision terms.
6. Verified receiver details and explicit rail activation.
7. Subscription rules and grace/cancellation decisions.
8. Legal/privacy review and policy publication.
9. Separate production promotion authorization and explicit lifting of HOLD.
