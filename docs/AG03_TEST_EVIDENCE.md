# AG03 Test Evidence & Verification Log — MeticulouSaaS IT

**Work Order:** AG-03  
**Directive:** Official CIO Master Execution Directive V7.0  
**Test Suite:** Unit, Domain, Pricing, Catalog, Migrations, Static Analysis, Build  
**Date:** 2026-11-30  
**Status:** ALL TESTS PASSING (29/29)  

---

## 1. Domain & Migration Test Execution (`npm test`)

**Command:** `npm test`  
**Runner:** Node.js native test runner via `npx tsx --test`  
**Files Executed:**
1. `src/domain/pricing.test.ts`
2. `src/domain/catalog.test.ts`
3. `src/domain/sqlMigrations.test.ts`
4. `src/data/mockRepository.test.ts`
5. `src/data/realRepository.test.ts`

```tap
TAP version 13
# Subtest: MockRepository enforces guest -> customer -> payment -> founder verify -> single receipt & cross-account isolation
ok 1 - MockRepository enforces guest -> customer -> payment -> founder verify -> single receipt & cross-account isolation
# Subtest: MockRepository enforces quote consent/versioning, paid subscription renewal cycles, superseded deliveries, monotonic price versions, and payment receiver gate
ok 2 - MockRepository enforces quote consent/versioning, paid subscription renewal cycles, superseded deliveries, monotonic price versions, and payment receiver gate
# Subtest: RealRepository exposes sanitized public catalog when backend env vars are absent and never loads synthetic demo prices
ok 3 - RealRepository exposes sanitized public catalog when backend env vars are absent and never loads synthetic demo prices
# Subtest: RealRepository fails closed with NOT_CONFIGURED across auth, workspace, commerce, and admin methods without Supabase env
ok 4 - RealRepository fails closed with NOT_CONFIGURED across auth, workspace, commerce, and admin methods without Supabase env
# Subtest: RealRepository reports truthful auth capabilities when Supabase & OAuth env flags are unset
ok 5 - RealRepository reports truthful auth capabilities when Supabase & OAuth env flags are unset
# Subtest: PUBLIC_CATALOG matches exact 7/39/67/54/14/10/9 counts and keeps all source rates inactive with null prices
ok 6 - PUBLIC_CATALOG matches exact 7/39/67/54/14/10/9 counts and keeps all source rates inactive with null prices
# Subtest: computeBillableQty deducts included allowance and clamps at 0
ok 7 - computeBillableQty deducts included allowance and clamps at 0
# Subtest: applyDiscountMinor enforces 0-100 bounds and integer rounding
ok 8 - applyDiscountMinor enforces 0-100 bounds and integer rounding
# Subtest: formatBDTMinor formats English and Bengali locales properly
ok 9 - formatBDTMinor formats English and Bengali locales properly
# Subtest: calculateCartPricing handles approved fixed + compatible addon + recurring separation
ok 10 - calculateCartPricing handles approved fixed + compatible addon + recurring separation
# Subtest: calculateCartPricing rejects incompatible addon, unapproved source rate, and from-mode instant checkout
ok 11 - calculateCartPricing rejects incompatible addon, unapproved source rate, and from-mode instant checkout
# Subtest: calculateCartPricing detects stale price snapshot and K01 + W03-LAUNCHSITE conflict
ok 12 - calculateCartPricing detects stale price snapshot and K01 + W03-LAUNCHSITE conflict
# Subtest: state machines allow only valid transitions and normalize references
ok 13 - state machines allow only valid transitions and normalize references
# Subtest: calculateAuthoritativePricing rejects tampered discounts, taxes, external costs, parent mismatch, and duplicate lines
ok 14 - calculateAuthoritativePricing rejects tampered discounts, taxes, external costs, parent mismatch, and duplicate lines
# Subtest: calculateAuthoritativePricing detects stale add-on snapshots and zero-payable included-only qty
ok 15 - calculateAuthoritativePricing detects stale add-on snapshots and zero-payable included-only qty
# Subtest: decimal BDT parser, redirect sanitizer, and private upload validator reject unsafe inputs
ok 16 - decimal BDT parser, redirect sanitizer, and private upload validator reject unsafe inputs
# Subtest: C6 hardening: method-aware normalization, ledger reconciliation, cart max limit, and solution-component overlap
ok 17 - C6 hardening: method-aware normalization, ledger reconciliation, cart max limit, and solution-component overlap
# Subtest: C7 shared commercial vectors: bidirectional aliases, two-package overlap, package-addon overlap, recurring split, and overflow cap
ok 18 - C7 shared commercial vectors: bidirectional aliases, two-package overlap, package-addon overlap, recurring split, and overflow cap
# Subtest: C7 boundary caps enforce MAX_ADDONS_PER_ITEM and MAX_TOTAL_LINES
ok 19 - C7 boundary caps enforce MAX_ADDONS_PER_ITEM and MAX_TOTAL_LINES
# Subtest: All forward-only SQL migrations 0001 through 0011 exist in monotonic sequence
ok 20 - All forward-only SQL migrations 0001 through 0011 exist in monotonic sequence
# Subtest: Migration 0010 configures security_invoker on public views to resolve Supabase linter 0010_security_definer_view
ok 21 - Migration 0010 configures security_invoker on public views to resolve Supabase linter 0010_security_definer_view
# Subtest: Migration 0011 restores public catalog security boundary, resealing raw rate_options and maintaining published_rate_options projection table
ok 22 - Migration 0011 restores public catalog security boundary, resealing raw rate_options and maintaining published_rate_options projection table
# Subtest: Migration 0006 implements scoped idempotency, permanent reference lock, partial refunds, quote consent, renewal cycles, and monotonic rate versions
ok 23 - Migration 0006 implements scoped idempotency, permanent reference lock, partial refunds, quote consent, renewal cycles, and monotonic rate versions
# Subtest: Migration 0007 closes direct draft rate_options leak, enforces append-only immutability, and revokes PUBLIC/anon RPC privileges
ok 24 - Migration 0007 closes direct draft rate_options leak, enforces append-only immutability, and revokes PUBLIC/anon RPC privileges
# Subtest: Migration 0008 implements atomic advisory-lock idempotency, lock ordering, pricing FOR SHARE locking, bidirectional alias/package overlap, collision reporting, cycle allocations, and entitlement reconciliation
ok 25 - Migration 0008 implements atomic advisory-lock idempotency, lock ordering, pricing FOR SHARE locking, bidirectional alias/package overlap, collision reporting, cycle allocations, and entitlement reconciliation
# Subtest: Migration 0009 splits anon/founder RLS cleanly, blocks deleting referenced storage objects, verifies storage object existence, and enforces payment receiver validation + secret history
ok 26 - Migration 0009 splits anon/founder RLS cleanly, blocks deleting referenced storage objects, verifies storage object existence, and enforces payment receiver validation + secret history
# Subtest: SQL smoke suite enforces disposable DB guard, never runs unguarded direct UPDATE on rate_options under authenticated, and verifies C7 regressions
ok 27 - SQL smoke suite enforces disposable DB guard, never runs unguarded direct UPDATE on rate_options under authenticated, and verifies C7 regressions
# Subtest: Edge Functions implement base64url JWT parsing, fail-closed CORS allowlist, semantic 400/403 status mapping, and no wildcard CORS
ok 28 - Edge Functions implement base64url JWT parsing, fail-closed CORS allowlist, semantic 400/403 status mapping, and no wildcard CORS
# Subtest: Bundle scanner rejects service_role, session, and unrecognized JWTs while allowing configured anon key
ok 29 - Bundle scanner rejects service_role, session, and unrecognized JWTs while allowing configured anon key
1..29
# tests 29
# suites 0
# pass 29
# fail 0
# cancelled 0
# skipped 0
# todo 0
```

---

## 2. Static TypeScript Analysis (`npm run typecheck`)

**Command:** `npm run typecheck`  
**Compiler:** `tsc --noEmit`  
**Output:** Clean (0 errors, exit code 0).

---

## 3. Canonical Catalog Verification (`npm run import:catalog -- --dry-run`)

**Command:** `npm run import:catalog -- --dry-run`  
**Counts Verified:**
- Departments: **7**
- Services: **39**
- Core rate options: **67**
- Addons: **54**
- Signature solutions: **14**
- Managed plan tiers: **10**
- Managed plan families: **9**
- Total unique rates: **145**
- Active source rates: **0** (Pre-release)
- Non-null source prices: **0** (Pre-release)
**Output:** `[PASS] Catalog importer dry-run completed safely (zero database mutations executed).`

---

## 4. Production Build & Asset Verification (`verify:assets`)

**Command:** `$env:VITE_DEMO_MODE="false"; npm run build; npm run verify:assets`  
**Output:**
```
✓ 2202 modules transformed.
dist/index.html                                         2.63 kB │ gzip:   0.98 kB
dist/assets/index-BUnrhNbV.css                         42.08 kB │ gzip:   8.37 kB
dist/assets/index-DVCQpIUc.js                          54.80 kB │ gzip:  12.43 kB
✓ built in 1.09s

PWA v2.0.0
precache  41 entries (3601.60 KiB)
files generated: dist/sw.js, dist/workbox-e5929aca.js

[OK] Official emblem SHA-256 verified: 865782657a4a444ad90a9827aed36daa0103a721308123c8c5bee47ea1db0862
[OK] Repository root free of dev-dist/ build artifacts.
[OK] dist/ scanned for internal documents, secrets, sourcemaps, and demo isolation.
[PASS] verify-assets passed cleanly.
```
