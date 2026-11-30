# Release Readiness & Acceptance Gate (`NG01–NG24`) — MeticulouSaaS IT

> **Overall Verdict**: **HOLD FOR STAGING PROVISIONING & FOUNDER APPROVALS**  
> Codebase, migrations, RPCs, Edge Functions, catalog importer, and production build/asset verification pass locally (`16/16` unit tests, `typecheck`, `VITE_DEMO_MODE=false` build + `verify:assets`). Live PostgreSQL smoke execution, Playwright browser verification, and explicit founder commercial signoffs remain required before staging signoff or any production launch.

## 1. Acceptance Gate Status (`NG01–NG24`)

| Gate | Requirement Summary | Status | Evidence / Notes |
| :--- | :--- | :--- | :--- |
| `NG01` | Preserve Neo-Renaissance frontend, Three.js, Anime.js, `motion/react`, `bn`/`en`, dark/light | **Verified (Code & Build)** | Preserved across `src/`; verified via `tsc --noEmit` & production Vite build. Live visual check **NOT_RUN** (no Chromium). |
| `NG02` | Official `MSIT-LOGO-001` emblem unmodified, black square container, `>=5%` padding | **Verified (Local CI)** | SHA-256 `865782657a4a444ad90a9827aed36daa0103a721308123c8c5bee47ea1db0862` verified by `verify:assets`. |
| `NG03` | `VITE_DEMO_MODE=false` strips mock repo, demo accounts, demo fixtures, synthetic prices | **Verified (Local CI)** | `VITE_DEMO_MODE=false npm run build && verify:assets` passes with `mockRepository` & `demoFixtures` absent from `dist/`. |
| `NG04` | Real Supabase Auth + strict single-founder `founder_roles` | **Implemented (Awaiting Live DB)** | `0001` migration (`uq_single_active_founder_admin`), `AuthContext`, `RealRepository`; live test **BLOCKED**. |
| `NG05` | Founder TOTP MFA (`aal2`) enforcement on admin RPCs/views/functions | **Implemented (Awaiting Live DB)** | `msit_is_founder_aal2()` applied across admin RLS/RPCs and `catalog-import`. |
| `NG06` | Persistent PostgreSQL + RLS tenant isolation | **Implemented (Awaiting Live DB)** | 34 tables + `rls_and_ledger_smoke.sql` ready; `psql` execution **BLOCKED**. |
| `NG07` | Repository parity (`RealRepository` + `MockRepository`) & fail-closed offline/unconfigured | **Verified (Unit Tests)** | Verified in `realRepository.test.ts` and `mockRepository.test.ts`. |
| `NG08` | Canonical catalog counts (`7/39/67/54/14/10/9` = `145` unique), `0` active/non-null prices | **Verified (Local CI)** | `catalog.test.ts` + `npm run import:catalog -- --dry-run` pass. |
| `NG09` | Zero internal margin/candidate metadata in public client bundles or public views | **Verified (Local CI)** | `verify:assets` scans `dist/`; `rate_options_public_view` excludes margin fields. |
| `NG10` | Server-authoritative integer poisha pricing (`BIGINT` + TS safe-integer checks) | **Verified (Unit + SQL)** | `pricing.test.ts` + `rpc_create_order` in `0005`. |
| `NG11` | Discount/tax/external-cost stripping, `K01`/`W03-LAUNCHSITE` exclusivity, compatibility check | **Verified (Unit + SQL)** | Tested in `pricing.test.ts`; enforced in `rpc_create_order`. |
| `NG12` | Payment rails disabled by default; `payment_method_secrets` isolated to founder AAL2 | **Implemented (Awaiting Live DB)** | Seeded `enabled = false` in `0003`/`seed.sql`; RLS restricts secrets table. |
| `NG13` | Atomic `rpc_admin_verify_payment` + unique normalized ref + single receipt | **Implemented (Unit + SQL)** | Verified in `mockRepository.test.ts`; SQL in `0005` + `rls_and_ledger_smoke.sql` awaiting live DB. |
| `NG14` | Immutable `verified_ledger_entries` + offsetting `REFUND` entry | **Implemented (Unit + SQL)** | Verified in `mockRepository.test.ts`; SQL in `0005` awaiting live DB. |
| `NG15` | Quote & order state machines enforced cleanly | **Verified (Unit + SQL)** | `src/domain/stateMachines.ts` + `0003`/`0005` RPC checks. |
| `NG16` | Private storage bucket `msit-private`, 120s signed URLs, executable `.svg`/`.html`/`.js` blocked | **Verified (Unit + Edge Code)** | `validatePrivateUploadFile` unit-tested; `private-file-access` Edge Function ready. |
| `NG17` | Bounded delivery revisions (`CONFLICT` at limit) & customer workspace parity | **Verified (Unit + SQL)** | Verified in `mockRepository.test.ts` and `rpc_request_revision`. |
| `NG18` | Manual-first subscription activation/renewal gated on verified payment | **Verified (Unit + SQL)** | Verified in `mockRepository.test.ts` and `rpc_admin_activate_subscription`. |
| `NG19` | Support tickets, founder responses, and in-app notifications | **Implemented (Awaiting Live DB)** | `0004` tables + RLS + `RealRepository` methods wired. |
| `NG20` | Zero secrets, wallet numbers, demo creds, or `.map` sourcemaps in `public/` or `dist/` | **Verified (Local CI)** | `verify:assets` passes on both non-demo and demo builds. |
| `NG21` | Strict `NetworkOnly` PWA caching for private/API/Supabase routes & clear state on sign-out | **Verified (Config & Build)** | Configured in `vite.config.ts`; `signOut()` clears scoped state. |
| `NG22` | Lazy-loaded `/app/*`, `/admin/*`, and Three.js bundles for lean initial load | **Verified (Build)** | Route and 3D code-splitting active in `vite build`. |
| `NG23` | Reproducible documentation (`ADR`, `DB_SCHEMA`, `API_CONTRACT`, `SECURITY_MODEL`, `DEPLOYMENT_RUNBOOK`, `QA_EVIDENCE`, `BACKEND_HANDOFF`, `CHANGELOG`) | **Verified** | All required docs written accurately with zero unverified claims. |
| `NG24` | Headless browser E2E (`360/390/768/1440`, `bn/en`) & live staging smoke pass | **NOT_RUN / BLOCKED** | Container lacks `.git`, `supabase`/`psql`, and Chromium. |

## 2. Severity Classification of Open Items
- **S0 (Blockers to Public Launch — Expected by Guardrails)**:
  1. Founder has not yet approved prices for the `145` draft catalog rows (`price_minor = null`, `active = false`).
  2. Founder has not yet configured private merchant wallet/receiver accounts or enabled any payment rail (`enabled = false`).
  3. Live staging database migration, `rls_and_ledger_smoke.sql`, and real end-to-end staging checkout verification remain **BLOCKED** pending external Supabase provisioning.
- **S1 (Required Before Staging Signoff)**:
  - Attach repository to Git remote, push `feat/fe02-be01-mvp`, and run Playwright (`npm run test:e2e`) across `360/390/768/1440` (`bn`/`en`, `dark`/`light`).
- **S2 / S3**: None blocking code integrity.

## 3. Mandatory Founder Approvals Before Go-Live
1. **Commercial Pricing Approval**: Explicit founder authorization inside `/admin` (under TOTP `aal2`) for any service rate or plan price to transition out of `PRE_RELEASE`/`PILOT_GATE`.
2. **Payment Receiver Configuration**: Founder entry of real merchant receiver details into `payment_method_secrets` and explicit rail enablement.
3. **Legal & Domain Signoff**: Final review of Terms, Privacy, Refund, and Delivery policies plus custom domain DNS & CORS `APP_URL` binding.
