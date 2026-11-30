# AG04 Test Evidence & Verification Log — MeticulouSaaS IT

**Work Order:** AG-04  
**Directive:** Official CIO Master Execution Directive V8.0  
**Test Scope:** Unit, Domain, Pricing, Catalog, Migrations, Static Analysis, Smoke Tests, Build  
**Evaluation Date:** 2026-11-30  
**Current Test Suite Status:** ALL TESTS PASSING (29/29)  

---

## 1. Unit & Domain Test Execution (`npm test`)

**Command:** `npm test`  
**Runner:** Node.js native test runner via `npx tsx --test`  
**Execution Environment:** Windows Local Workstation + CI Ubuntu Runner  
**Outcome:** 29 Passed, 0 Failed, 0 Skipped  

### Test Breakdown by Subtest:
1. `MockRepository enforces guest -> customer -> payment -> founder verify -> single receipt & cross-account isolation` — **PASS** (12.5ms)
2. `MockRepository enforces quote consent/versioning, paid subscription renewal cycles, superseded deliveries, monotonic price versions, and payment receiver gate` — **PASS** (18.2ms)
   - *AG-04 Verified:* PAYMENT_QR rejects `.pdf`, `.svg`, and executables; accepts `.png`, `.jpg`, `.webp`.
   - *AG-04 Verified:* Non-founder customer cannot list draft rates (returns `FORBIDDEN`).
   - *AG-04 Verified:* Founder lists draft rates (`adminListCatalogDrafts()`) with exact draft `price_minor`.
3. `RealRepository exposes sanitized public catalog when backend env vars are absent and never loads synthetic demo prices` — **PASS** (9.1ms)
4. `RealRepository fails closed with NOT_CONFIGURED across auth, workspace, commerce, and admin methods without Supabase env` — **PASS** (3.3ms)
   - *AG-04 Verified:* `adminListCatalogDrafts` and `adminUploadPaymentReceiverQr` fail closed.
5. `RealRepository reports truthful auth capabilities when Supabase & OAuth env flags are unset` — **PASS** (0.3ms)
6. `PUBLIC_CATALOG matches exact 7/39/67/54/14/10/9 counts and keeps all source rates inactive with null prices` — **PASS** (1.9ms)
7. `computeBillableQty deducts included allowance and clamps at 0` — **PASS** (2.6ms)
8. `applyDiscountMinor enforces 0-100 bounds and integer rounding` — **PASS** (0.5ms)
9. `formatBDTMinor formats English and Bengali locales properly` — **PASS** (30.6ms)
10. `calculateCartPricing handles approved fixed + compatible addon + recurring separation` — **PASS** (1.8ms)
11. `calculateCartPricing rejects incompatible addon, unapproved source rate, and from-mode instant checkout` — **PASS** (0.6ms)
12. `calculateCartPricing detects stale price snapshot and K01 + W03-LAUNCHSITE conflict` — **PASS** (3.1ms)
13. `state machines allow only valid transitions and normalize references` — **PASS** (1.4ms)
14. `calculateAuthoritativePricing rejects tampered discounts, taxes, external costs, parent mismatch, and duplicate lines` — **PASS** (1.0ms)
15. `calculateAuthoritativePricing detects stale add-on snapshots and zero-payable included-only qty` — **PASS** (0.7ms)
16. `decimal BDT parser, redirect sanitizer, and private upload validator reject unsafe inputs` — **PASS** (1.4ms)
17. `C6 hardening: method-aware normalization, ledger reconciliation, cart max limit, and solution-component overlap` — **PASS** (0.9ms)
18. `C7 shared commercial vectors: bidirectional aliases, two-package overlap, package-addon overlap, recurring split, and overflow cap` — **PASS** (1.0ms)
19. `C7 boundary caps enforce MAX_ADDONS_PER_ITEM and MAX_TOTAL_LINES` — **PASS** (1.8ms)
20. `All forward-only SQL migrations 0001 through 0011 exist in monotonic sequence` — **PASS** (2.4ms)
21. `Migration 0010 configures security_invoker on public views to resolve Supabase linter 0010_security_definer_view` — **PASS** (0.7ms)
22. `Migration 0011 restores public catalog security boundary, resealing raw rate_options and maintaining published_rate_options projection table` — **PASS** (0.4ms)
23. `Migration 0006 implements scoped idempotency, permanent reference lock, partial refunds, quote consent, renewal cycles, and monotonic rate versions` — **PASS** (1.1ms)
24. `Migration 0007 closes direct draft rate_options leak, enforces append-only immutability, and revokes PUBLIC/anon RPC privileges` — **PASS** (0.4ms)
25. `Migration 0008 implements atomic advisory-lock idempotency, lock ordering, pricing FOR SHARE locking, bidirectional alias/package overlap, collision reporting, cycle allocations, and entitlement reconciliation` — **PASS** (1.9ms)
26. `Migration 0009 splits anon/founder RLS cleanly, blocks deleting referenced storage objects, verifies storage object existence, and enforces payment receiver validation + secret history` — **PASS** (0.9ms)
27. `SQL smoke suite enforces disposable DB guard, never runs unguarded direct UPDATE on rate_options under authenticated, and verifies C7 regressions` — **PASS** (0.7ms)
28. `Edge Functions implement base64url JWT parsing, fail-closed CORS allowlist, semantic 400/403 status mapping, and no wildcard CORS` — **PASS** (0.9ms)
29. `Bundle scanner rejects service_role, session, and unrecognized JWTs while allowing configured anon key` — **PASS** (1.5ms)

---

## 2. Static TypeScript Analysis (`npm run typecheck`)

**Command:** `npm run typecheck`  
**Compiler:** `tsc --noEmit`  
**Output:** Clean (0 errors, exit code 0).

---

## 3. Canonical Catalog Verification (`npm run import:catalog -- --dry-run`)

**Command:** `npm run import:catalog -- --dry-run`  
**Result:**
- Departments: **7**
- Services: **39**
- Core rate options: **67**
- Addons: **54**
- Signature solutions: **14**
- Managed plan tiers: **10**
- Managed plan families: **9**
- Total unique rates: **145** (141 PRE_RELEASE, 4 PILOT_GATE)
- Active source rates: **0**
- Non-null source prices: **0**
- Status: `[PASS] Catalog importer dry-run completed safely (zero database mutations executed).`

---

## 4. Production Build & Asset Verification (`verify:assets`)

**Command:** `$env:VITE_DEMO_MODE="false"; npm run build; npm run verify:assets`  
**Build Time:** 999ms  
**PWA Precache:** 41 entries generated (`sw.js`, `workbox-e5929aca.js`)  
**Scanner Results:**
- Official emblem SHA-256: `865782657a4a444ad90a9827aed36daa0103a721308123c8c5bee47ea1db0862` — **MATCH**
- Repository root free of `dev-dist/`: **VERIFIED**
- `dist/` scanned for internal docs, secrets, sourcemaps, demo isolation: **VERIFIED CLEAN (0 LEAKS)**

---

## 5. Mode C Transactional E2E Verification (`scripts/e2e-integration.ts`)

- Hardened script with explicit assertions on every critical RPC outcome.
- Complete paid subscription renewal workflow: initial cycle 1 activation, separate renewal order generation, payment verification, cycle 2 activation (+30 days period extension), duplicate activation rejection, and partial refund `UNDERFUNDED_REVIEW` reconciliation.

---

## 6. GitHub Actions CI Verification

**Verified Run:** [46383091115](https://github.com/bhaifreakinsazzad-ops/MeticulouSaaS-IT/actions/runs/46383091115)  
**Commit:** `7149802a2a0ea776a57606bf966fd37cb632c61d`  
**Overall Status:** `completed` / `success`  
**Jobs:**
1. `Typecheck, Unit Tests, Catalog Dry-Run & Fail-Closed Build` — **PASSED** (1m 12s)
2. `Disposable PostgreSQL Fresh + Upgrade Migrations, Smoke, Concurrency & Edge Runtime` — **PASSED** (2m 14s)
   - Live upgrade path (0001–0005 -> 0006–0011): **PASSED**
   - Reset to fresh 0001–0011 install: **PASSED**
   - Repeated `seed.sql` idempotency: **PASSED**
   - Multi-role RLS, anon, storage, receiver & ledger smoke assertions: **PASSED**
   - Multi-connection PostgreSQL concurrency test suite: **PASSED**
   - Live Edge Functions (`catalog-import` & `private-file-access`): **PASSED**
   - Mode C real transactional browser & backend E2E suite: **PASSED**
3. `Real Browser E2E, Performance, Accessibility, Responsive Layout & PWA Verification` — **PASSED** (1m 35s)
