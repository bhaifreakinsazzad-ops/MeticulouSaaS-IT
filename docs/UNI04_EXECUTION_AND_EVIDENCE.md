# UNI-04 Execution & Verification Evidence — MeticulouSaaS IT

> Historical UNI-04 evidence. Hosted deployment status is reconciled in `RELEASE_READINESS.md`; R17 replaces structural JPEG/WEBP trust with PNG-only bounded decoding in candidate source.

## 1. Mode C CI Failure Recovery (Sprint 01)
- **Previous Failing CI Run:** `46425018675` (job `141869800630` on `main` @ `b35b149`).
- **Root Cause:** `AppLink` in `src/router.tsx` only destructured `{ to, className, children, ariaLabel, onClick }` and dropped `...rest` HTML attributes, stripping `data-testid="solution-finder-quote-cta"` from the rendered `<a>` element on `HomePage`. Consequently, `scripts/e2e-integration.ts` (`runModeC()`) timed out after 8000ms waiting for `[data-testid="solution-finder-quote-cta"]`.
- **Fix Applied:**
  - `src/router.tsx`: Updated `AppLink` (`AppLinkProps`) to accept and forward `...rest` (`React.AnchorHTMLAttributes<HTMLAnchorElement>`) to `<a>`.
  - `scripts/e2e-integration.ts`: Added diagnostic capture (`mode-c-finder-cta-failure.png` + URL/DOM/bodyPreview) on Finder CTA timeout, strengthened `/admin` denial + `founder_roles` REST query assertions, and enforced `cacheAudit.supported === true` for PWA Cache Storage verification.
  - `src/domain/solutionFinder.test.ts`: Added regression tests verifying `AppLink` forwards `...rest` and `SolutionFinder` renders `data-testid="solution-finder-quote-cta"` with canonical `/quotes/new`.

## 2. Trusted Backend QR Validation & Security Closure (Sprint 02)
- **Migration `0015_uni04_trusted_qr_validation.sql`:**
  - Created `public.validated_qr_assets` (RLS enabled, `SELECT` restricted to `msit_is_founder_aal2()`, `REVOKE ALL` from `anon, authenticated` for `INSERT`/`UPDATE`/`DELETE`).
  - Updated `public.rpc_admin_configure_payment_method` to require that any non-null `p_qr_object_key` exists in `public.validated_qr_assets` for the exact `p_method_id` and matches stored `storage.objects` size, preventing unvalidated uploads or manual-path bypasses.
- **Edge Function `supabase/functions/validate-payment-qr/index.ts`:**
  - Enforces strict CORS, `POST` only, `Cache-Control: no-store`, valid JWT, `aal === 'aal2'`, and active `founder_roles` membership.
  - Downloads actual bytes from `msit-private` via `service_role`, verifies non-zero size (`<= 5 MB`), performs structural PNG/JPEG/WEBP chunk and dimension validation (`1..4096px`, rejecting header-only or truncated files), computes SHA-256 hex digest, and inserts into `public.validated_qr_assets`.
- **Frontend (`src/data/realRepository.ts`):** `adminUploadPaymentQr()` invokes `validate-payment-qr` immediately after upload and deletes the uploaded object if server-side validation rejects it.
- **Live Edge Runtime Tests (`scripts/edge-runtime-test.ts`):** Verified `validate-payment-qr` denies customers (`403`), rejects header-only PNG (`422`), rejects wrong method association (`400`), rejects direct client `INSERT` into `validated_qr_assets`, rejects unvalidated `rpc_admin_configure_payment_method`, and accepts valid PNG under Founder AAL2 (`200`).

## 3. Guest Quote Draft Continuity (Sprint 03)
- **`src/pages/commerce/QuoteNewPage.tsx`:**
  - Rendered `data-testid="quote-brief-form"` for guests as well as authenticated users (with `"Sign in to Submit Quote"` CTA for guests).
  - Persisted and restored `briefNotes`, `scopeTrack`, and `scopeFocus` in `sessionStorage` (`msit_guest_quote_draft_v1`) with a 30-minute TTL (`GUEST_DRAFT_TTL_MS`), clearing on submission or explicit draft reset.

## 4. Verification Results
- **Local Verification (`f2fa9b5`):**
  - `npm run typecheck`: PASS (`0` errors).
  - `npm test`: PASS (`45/45` tests across 8 test suites, `0` skipped).
  - `npm run import:catalog -- --dry-run`: PASS (`145` unique baseline records, `0` active, `0` non-null prices).
  - `VITE_DEMO_MODE=false npm run build`: PASS.
  - `npm run verify:assets`: PASS (emblem SHA-256 `865782657a4a444ad90a9827aed36daa0103a721308123c8c5bee47ea1db0862`, `0` leaks in `dist/`).
- **Remote GitHub Actions CI (`f2fa9b5`, Run `46430988044`):**
  - URL: https://github.com/bhaifreakinsazzad-ops/MeticulouSaaS-IT/actions/runs/46430988044
  - `verify` (`141890390721`): **SUCCESS**
  - `db-integration` (`141890593690`): **SUCCESS** (`0001–0015` fresh + upgrade migrations, seed idempotency, RLS/ledger smoke, concurrency, live Edge Functions including `validate-payment-qr`, and Mode C E2E)
  - `browser-e2e` (`141890593779`): **SUCCESS**

## 5. Hosted Infrastructure & Historical Credential Inspection
- **Supabase (`qovpnxibcdwfqltvbsgq`, `production`):**
  - `npx supabase migration list --linked`: `0001`–`0014` synchronized; `npx supabase db push --dry-run --remote` confirms `0015_uni04_trusted_qr_validation.sql` is pending.
  - `npx supabase functions list --project-ref qovpnxibcdwfqltvbsgq`: `catalog-import` (v3, ACTIVE) and `private-file-access` (v5, ACTIVE); `validate-payment-qr` awaiting authorized deploy.
- **Vercel:**
  - `meticulousaas` currently resides under `w9h-engineering` (`hobby` plan). Commercial-eligible team `db-x-codex` (`pro` plan) is accessible on the same account.
  - `npx vercel env ls --scope w9h-engineering` confirms `VITE_SUPABASE_SERVICE_ROLE_KEY` and `VITE_SUPABASE_JWT_SECRET` are absent from Production, Preview, and Development.
  - Historical third-party build-log retention status remains `UNKNOWN_ACCESS_LIMITED` unless audited/rotated by the account owner.
