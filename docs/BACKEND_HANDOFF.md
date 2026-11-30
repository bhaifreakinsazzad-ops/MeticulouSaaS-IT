# Backend Integration Handoff — MeticulouSaaS IT

**Current Status:** `FRONTEND DEMO / BACKEND INTEGRATION PENDING`

## 1. Implementing `RealRepository` (`src/data/realRepository.ts`)
Replace each `NOT_CONFIGURED` method in `RealRepository` with authenticated Supabase / API calls backed by PostgreSQL + RLS:
1. **Authentication & MFA**: Configure Supabase Auth (Email/Password, Google OAuth, and optional phone OTP). Enforce MFA (`aal2`) on `FOUNDER_ADMIN` role before permitting `/admin/*` mutations.
2. **PostgreSQL Schema & RLS**:
   - One business profile per `owner_id` (`UNIQUE (owner_id)`).
   - Isolate `businesses`, `products`, `assets`, `orders`, `quotes`, `payment_submissions`, `receipts`, `subscriptions`, `support_threads`, `notifications` by `owner_id = auth.uid()`.
   - Store all currency amounts as `BIGINT` (`price_minor`, `submitted_amount_minor`, `verified_paid_minor`, `balance_due_minor`).
3. **Server-Side Pricing & Checkout Verification**:
   - Re-run `calculateCartPricing` server-side on quote/order creation; reject stale `price_version`, unapproved rates (`RATE_NOT_APPROVED`), incompatible add-ons (`INCOMPATIBLE_ADDON`), or `K01` + `W03-LAUNCHSITE` duplicates (`CONFLICT`).
4. **Manual Payment & Receipt Issuance**:
   - Store encrypted/private wallet receiver configurations exclusively on the server/admin config.
   - Normalize `reference_raw` -> `reference_normalized`, detect duplicates and under/overpayment mismatches, and issue a single `ReceiptRecord` atomically inside a DB transaction only upon founder approval (`PAYMENT_REVIEW -> CONFIRMED`).
5. **Private Delivery Storage**:
   - Upload deliverable archives to a private object bucket and return short-lived signed URLs from `requestDownloadUrl` after verifying ownership.

## 2. Acceptance Matrix (`AC01–AC20` & `FE01–FE10`)

| ID | Criterion | Frontend Status | Notes |
| --- | --- | --- | --- |
| AC01–AC02 | 7 depts, 39 families, 67 core, 54 add-ons, 14 solutions, 10 tiers (`145` unique rates), all inactive/`null` | Implemented & Tested | Verified by `src/domain/catalog.test.ts` |
| AC03–AC04 | Integer poisha math, `billable_qty`, compatibility check, `K01`/`W03-LAUNCHSITE` deduplication | Implemented & Tested | Verified by `src/domain/pricing.test.ts` |
| AC05 | Unapproved & `from`/`quote`/`linked`/`pass_through` blocked from instant checkout | Implemented & Tested | Verified in `pricing.ts` & Service configurator |
| AC06 | Stale `price_version` detection & refresh | Implemented & Tested | `CartPage` + `refreshCartSnapshots` |
| AC07–AC12 | Checkout brief + policy consent, manual payment submission, mismatch/duplicate flags, founder approve/reject, single receipt | Demo Implemented | Verified by `mockRepository.test.ts`; awaits backend DB/ledger |
| AC13–AC15 | Delivery publishing, revision allowance guard, manual subscription activation | Demo Implemented | Awaits private signed URLs & cron/reminder backend |
| AC16–AC20 | Tenant isolation, fail-closed `NOT_CONFIGURED` prod stub, audit trail, zero leaked source rows | Implemented & Tested | Verified by `mockRepository.test.ts` & `dist/` scan |
| FE01–FE04 | Bilingual `bn`/`en`, responsive desktop & mobile, 39 service configurators, LaunchSite preview | Implemented & Verified | Verified in Playwright desktop + mobile |
| FE05–FE07 | Cart persistence, checkout sign-in redirect, installable PWA + offline safety + logout cache clear | Implemented & Verified | Configured in `vite.config.ts` & `AppContext.tsx` |
| FE08–FE10 | Unmodified `MSIT-LOGO-001`, honest non-live notices, fail-closed production mode (`VITE_DEMO_MODE`) | Implemented & Verified | Verified via SHA-256 & production build check |
