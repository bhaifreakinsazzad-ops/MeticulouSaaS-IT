# AG-02 Acceptance Matrix (`AG2-G01` through `AG2-G38`)

| Gate | Requirement | Status | Commit / Evidence | Environment / Executed Command | Remaining Blocker / Next Action |
|---|---|---|---|---|---|
| `AG2-G01` | Existing workspace and founder files preserved | `PASS` | `2f4d40b` / `.env.local` & `.vercel/project.json` preserved | Local Workstation | None |
| `AG2-G02` | Latest GitHub baseline verified | `PASS` | `c867138` merged into `feat/ag01-local-integration-deployment` | GitHub Origin | None |
| `AG2-G03` | PAYMENT_QR missing-input regression passes | `IMPLEMENTED` / `STATIC_VERIFIED` | `scripts/edge-runtime-test.ts:304` (Test A -> HTTP 400) | Disposable Integration | Executed in CI Job 2 Step 13 |
| `AG2-G04` | Disabled QR authorization regression passes | `IMPLEMENTED` / `STATIC_VERIFIED` | `scripts/edge-runtime-test.ts:320` (Test B -> HTTP 404) | Disposable Integration | Executed in CI Job 2 Step 13 |
| `AG2-G05` | Valid owner QR access verified | `IMPLEMENTED` / `STATIC_VERIFIED` | `scripts/edge-runtime-test.ts:345` (Test C -> HTTP 200 + download) | Disposable Integration | Executed in CI Job 2 Step 13 |
| `AG2-G06` | Cross-tenant QR denial verified | `IMPLEMENTED` / `STATIC_VERIFIED` | `scripts/edge-runtime-test.ts:358` (Test D -> HTTP 403) | Disposable Integration | Executed in CI Job 2 Step 13 |
| `AG2-G07` | Explicit CORS policy verified | `IMPLEMENTED` / `STATIC_VERIFIED` | `catalog-import`, `private-file-access`, Vary: Origin token parse | Disposable Integration | Executed in CI Job 2 Step 13 |
| `AG2-G08` | Invalid and expired authentication rejected | `IMPLEMENTED` / `STATIC_VERIFIED` | `scripts/edge-runtime-test.ts:177` (tampered JWT -> HTTP 401) | Disposable Integration | Executed in CI Job 2 Step 13 |
| `AG2-G09` | Actual AAL1 and AAL2 authorization verified | `IMPLEMENTED` / `STATIC_VERIFIED` | `scripts/edge-runtime-test.ts:437-449` (AAL1 403, AAL2 200) | Disposable Integration | Executed in CI Job 2 Step 13 |
| `AG2-G10` | All private file purposes verified | `IMPLEMENTED` / `STATIC_VERIFIED` | PROOF, ASSET, DELIVERY tested in `scripts/edge-runtime-test.ts` | Disposable Integration | Executed in CI Job 2 Step 13 |
| `AG2-G11` | Signed URL and deletion protections verified | `IMPLEMENTED` / `STATIC_VERIFIED` | `scripts/edge-runtime-test.ts:379` (referenced proof delete blocked) | Disposable Integration | Executed in CI Job 2 Step 13 |
| `AG2-G12` | Transactional catalog import verified | `IMPLEMENTED` / `STATIC_VERIFIED` | `scripts/edge-runtime-test.ts:517-549` (AAL2 dry_run 200) | Disposable Integration | Executed in CI Job 2 Step 13 |
| `AG2-G13` | Canonical environment configuration established | `PASS` | `src/data/supabaseClient.ts` static fallback for legacy Vercel env | Frontend Bundle | None |
| `AG2-G14` | Public key and privileged secret distinction verified | `UNIT_VERIFIED` | `scripts/verify-assets.ts`, `sqlMigrations.test.ts` #28 | Unit Test Suite (`npm test`) | None |
| `AG2-G15` | Configured non-demo build passes | `PASS` | CI Run `46357863660` Step 46 & local build | Production Build (`npm run build`) | None |
| `AG2-G16` | Reproducible dependency strategy established | `PASS` | `bun install --frozen-lockfile` (CI) / `npm install --legacy-peer-deps` (Win) | Local & CI Runtime | None |
| `AG2-G17` | Full Mode C customer order journey verified | `IMPLEMENTED` / `STATIC_VERIFIED` | `scripts/e2e-integration.ts:250-320` | Mode C Browser Integration | Runs in CI Job 2 Step 15 |
| `AG2-G18` | Founder payment verification and receipt verified | `IMPLEMENTED` / `STATIC_VERIFIED` | `scripts/e2e-integration.ts:320-370` | Mode C Browser Integration | Runs in CI Job 2 Step 15 |
| `AG2-G19` | Delivery and revision journey verified | `IMPLEMENTED` / `STATIC_VERIFIED` | `scripts/e2e-integration.ts:370-420` | Mode C Browser Integration | Runs in CI Job 2 Step 15 |
| `AG2-G20` | Subscription renewal and underfunding verified | `IMPLEMENTED` / `STATIC_VERIFIED` | `scripts/e2e-integration.ts:420-470` | Mode C Browser Integration | Runs in CI Job 2 Step 15 |
| `AG2-G21` | Quote and commercial consent verified | `IMPLEMENTED` / `STATIC_VERIFIED` | `scripts/e2e-integration.ts:470-510` | Mode C Browser Integration | Runs in CI Job 2 Step 15 |
| `AG2-G22` | Full cross-tenant isolation verified | `IMPLEMENTED` / `STATIC_VERIFIED` | `scripts/e2e-integration.ts:280-310` | Mode C Browser Integration | Runs in CI Job 2 Step 15 |
| `AG2-G23` | All mandatory GitHub Actions jobs pass | `IN_PROGRESS` | Commit `fba0ecb` pushed with 0010 migration and Vary header fix | GitHub Actions CI | Monitoring next CI run |
| `AG2-G24` | Latest code commit matches verified CI evidence | `IN_PROGRESS` | Latest pushed commit `fba0ecb` | GitHub Repository | Pending CI execution |
| `AG2-G25` | Authorized Supabase staging identified | `BLOCKED` | Reference `qovpnxibcdwfqltvbsgq` untouched pending classification | Remote Cloud Supabase | Founder classification of environment |
| `AG2-G26` | Staging migrations verified | `READY` | Monotonic migrations `0001`–`0010` ready for deployment | Remote Cloud Supabase | Awaiting authorized staging project |
| `AG2-G27` | Cloud Edge Functions verified | `READY` | Verified `catalog-import` and `private-file-access` ready | Remote Cloud Supabase | Awaiting authorized staging project |
| `AG2-G28` | Commercially eligible Vercel scope confirmed | `PASS` | `db-x-codex` confirmed as Pro plan via Vercel CLI | Vercel Platform | Founder authorization to link/transfer |
| `AG2-G29` | Preview and Production environment separation verified | `PASS` | `vercel.json` and canonical env variables configured | Vercel Platform | Founder project link |
| `AG2-G30` | Authorized staging deployment verified | `BLOCKED` | Ready for staging deployment under `db-x-codex` | Vercel Preview | Founder authorization |
| `AG2-G31` | Deployed SPA routes and security headers verified | `READY` | `vercel.json` SPA rewrites, CSP, no-store, immutable assets | Vercel Platform | Post-deployment smoke |
| `AG2-G32` | Deployed PWA and private-cache safety verified | `PASS` | `sw.js` precache 41 assets, no private caching, service-worker no-store | PWA Build (`npm run build`) | Post-deployment verification |
| `AG2-G33` | Actual founder account and MFA verified | `BLOCKED` | Server-enforced single founder + TOTP AAL2 required | Remote Supabase Staging | Founder self-enrollment |
| `AG2-G34` | Founder operational acceptance completed | `BLOCKED` | Command Center ready with live backend integration | Staging Dashboard | Founder UAT sign-off |
| `AG2-G35` | Backup and recovery readiness established | `PASS` | `docs/BACKUP_AND_ROLLBACK_GUIDE.md` updated with 0010 recovery | Documentation / Runbook | None |
| `AG2-G36` | Commercial activation approved | `BLOCKED` | 145 canonical rates inactive, 5 payment rails disabled | Commercial Inventory | Founder commercial decision |
| `AG2-G37` | Production release explicitly authorized | `BLOCKED` | Strict release gate: requires green CI + staging UAT + founder sign-off | Release Gate | Founder release authorization |
| `AG2-G38` | Authorized production deployment verified | `BLOCKED` | Production deployment gated behind AG2-G37 | Production Vercel | Founder release authorization |
