# MED-05 — Release assurance checkpoint (2026-12-05)

Status: IMPLEMENTED CHANGES — VERIFICATION PENDING — COMMERCIAL HOLD.

## Baseline and evidence

- Main audited: aeb04637286548c79c27ddc50a07e7fb7f2d416e.
- Mandatory CI run 47517515486: verify and browser-e2e passed; db-integration failed in Mode C waiting for obsolete Discovery Context text.
- CodeQL run 47532215410 succeeded but is not the mandatory three-job CI.
- Main's smoke SQL had been reduced from 582 lines to 70, replacing important ledger, security and onboarding behavior checks with comments or non-asserting queries.
- Candidate: fix/renaissance-med05-release-assurance, draft PR #42. Check exact current head and mandatory CI before merge.

## Changes committed

- Restored the full rollback-only historical smoke suite from a9df8c0, repaired business_assets columns to category, storage_object_key and size_kb, and used a synthetic metadata-only owned path. Added regression check requiring executable RPC calls rather than comment tokens.
- Added a stable quote context selector and actual objective assertion to Mode C; target the actual quote submit button.
- Mount Quote Desk after authentication/catalog initialization and key its lifecycle by resolved identity and route context. Prevent conflicting draft submission and unauthorized restoration.
- Fail closed on missing persisted real-order requirements, required profile review and unpaid balances; preserve historical demo fallback only for old fixtures.
- Retain active customer requirement UI; add explicit reusable-input retrieval failure and retry, offline/ownership submission guard, read-only completed inputs, input labels and bounds.
- Removed outdated universal commercial status and fixed renewal promises from SEO metadata. Validate every recommended solution component including add-on compatibility; make scheduling preference conditional.
- Independently extracted and compared exact 145 rate IDs from MeticulouSaaS_Master_Catalog_v1.1.pdf with sanitized public catalog. No missing or extra IDs; all 145 inactive and prices null. Verified K01 alias, K02 component membership and four pilot gate IDs. Added exact-ID regression coverage. This is ID-level reconciliation, not full scope/rate/policy reconciliation.

## Remaining release blockers (do not mark complete without evidence)

1. All three mandatory CI jobs must pass on exact PR head with full restored SQL smoke suite. Verify four upgrade paths, real contact-access roles, concurrency, Edge, and Mode C. Inspect logs; do not remove tests to obtain green.
2. Actual email-confirmation and account-switch behavior with real Auth, draft ownership and recovery; verify customer requirements persisted and reviewed.
3. Migration 0019 still uses shape-only commercial context sanitizer and regex-based requirement provisioning (including incorrect K02 storefront mapping). A forward-only, isolated-tested corrective migration is required: canonical server-validated context and union of approved component requirements, no untrusted brief keyword authority. Preserve historical reviewed submissions; do not rewrite applied migrations. K02 per PDF is Business Identity & Knowledge Kit (B01-LOGO, B01-GUIDE, D03-PROFILE, D04-KB, D05-COPY), not W03. Mixed service bundles require union of actual approved component requirements. Test authoritative fulfillment transitions and approved payment terms. Local PostgreSQL/Supabase CLI/Docker unavailable in this execution environment; no hosted database mutation authorized.
4. Full official scope reconciliation (deliverables, limits, revisions, prices, exclusions, dependencies, add-ons) and approved commercial policy. Do not copy printed prices to public source.
5. Final human visual and accessibility acceptance; real device and staging UAT; analytics value/route privacy and durable operational measurement remain to verify.
6. Protected staging and commercial-eligible hosting, hosted migrations/Edge parity, exact Auth redirects/CORS, backup/restore including Auth/private storage, founder UAT and operational capacity.
7. Approved pilot offerings, public contact settings, supported verified payment receivers, terms, explicit founder commercial HOLD lift and production authorization.

## Release rule

CodeQL is separate from mandatory verify/db-integration/browser-e2e. No pending, skipped, failed or historic run counts as final acceptance. The founder must accept the exact verified candidate. Preserve commercial HOLD, original emblem and inactive baseline catalog. No paid infrastructure, hosted migration, live payment, production merge/promotion or commercial activation is authorized by this checkpoint. Destructive tests only on disposable local/CI infrastructure.

Review links:
- https://github.com/bhaifreakinsazzad-ops/MeticulouSaaS-IT/pull/42
- https://github.com/bhaifreakinsazzad-ops/MeticulouSaaS-IT/actions
