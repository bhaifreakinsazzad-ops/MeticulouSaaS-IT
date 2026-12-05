> **SUPERSEDED / NOT AUTHORIZED FOR DEPLOYMENT:** This historical proposal contains unverified hosting capacity/cost, incorrect pilot descriptions, outdated migration/storage references and unsupported readiness claims. Do not follow its deployment instructions. Use the corrected [release evidence and approval record](08_FINAL_RELEASE_REPORT.md), repository constitution, deployment runbook and founder launch checklist. Confirm current provider terms and actual hosted state, and reconcile proposed offerings against the official catalog. Vercel Hobby is not an eligible commercial deployment plan under repository governance. No production or staging promotion is authorized by this document.

# Deliverable 07: Hosted Readiness & Pilot Recommendation
**Project:** MeticulouSaaS IT™ — Project Renaissance (Phase IV)  
**Document Ref:** MED-04-DELIV-07  
**Date:** 2026-12-04  
**Authority:** MED-04 Engineering Execution  
**Classification:** Cloud Infrastructure Architecture & Pilot Deployment Strategy  
**Release Readiness:** HOSTED STAGING READY — ALPHA PILOT CONDITIONAL UPON CI PASS & FOUNDER SIGN-OFF

---

## 1. Executive Summary & Zero-Cost-First Architecture

MeticulouSaaS IT is designed around a **Zero-Cost-First, Manual-First, Founder-Controlled** deployment model:
- **Frontend & Edge Delivery:** Vercel hosting the static Vite 8 + React 19 SPA with PWA manifest/service worker assets (`dist/`).
- **Backend & Database:** Supabase PostgreSQL (migrations `0001`–`0019`), Supabase Auth (PKCE + TOTP MFA `aal2`), private Storage bucket (`msit-private`), PostgreSQL RPCs (`SECURITY DEFINER`), and Supabase Edge Functions (`catalog-import`, `private-file-access`).
- **Commercial Fulfillment:** Manual BDT settlement verification operated by the single Founder Super Admin via `/admin` (`aal2` MFA enforced), with `0` active catalog prices and `0` payment receivers enabled by default.

---

## 2. Infrastructure Topology & Free-Tier Fit

```text
  [ Client Browser / Installable PWA (BN & EN, Desktop & Mobile) ]
                               | HTTPS / TLS
                               v
  [ Vercel Edge CDN — Vite SPA (VITE_DEMO_MODE=false) ]
                               | Supabase JS Client (Anon Key, PKCE)
                               v
  [ Supabase Cloud ]
   ├── PostgreSQL (Migrations 0001–0019, Fail-Closed RLS, Ledger & RPCs)
   ├── Auth (PKCE + TOTP MFA AAL2 via msit_is_founder_aal2())
   ├── Private Storage (msit-private bucket, signed URL access only)
   └── Edge Functions (catalog-import, private-file-access, allowlisted CORS)
```

- Within expected early pilot volume (<100 accounts, 145 catalog records, <1 GB private uploads), standard Supabase & Vercel developer/free tiers satisfy technical staging evaluation. Production commercial hosting on Vercel requires a commercial-eligible plan per `AGENTS.md`.

---

## 3. Staging Deployment Runbook

1. **Provision Supabase Staging Project:**
   - Select regional cluster near Bangladesh (`ap-southeast-1` Singapore or `ap-south-1` Mumbai).
   - Capture `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` (keep `SERVICE_ROLE_KEY` out of all `VITE_*` variables and frontend bundles).
2. **Apply Monotonic Migrations (`0001`–`0019`):**
   - Apply all SQL files sequentially from `0001_core_identity_and_businesses.sql` through `0018_public_contact_security_boundary.sql` and `0019_engagement_requirements_and_structured_context.sql`.
   - Seed initial baseline safely (`supabase/seed.sql`) and verify `npm run import:catalog -- --dry-run` / staging catalog import maintains `145` items (`0` active, `0` non-null prices).
3. **Configure Storage & Edge Functions:**
   - Ensure private bucket `msit-private` exists with public access **OFF** (storage RLS enforced via migrations `0004`, `0007`, `0009`).
   - Deploy `catalog-import` and `private-file-access` with `APP_URL` and `ALLOWED_ORIGINS` strictly restricted to the staging/production origin (no wildcard `*`).
4. **Deploy Frontend Staging (`VITE_DEMO_MODE=false`):**
   - Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_DEMO_MODE=false`.
   - Build via `VITE_DEMO_MODE=false npm run build` and run `npm run verify:assets` prior to publish.
5. **Run Full CI / Staging Verification Suite:**
   - Execute `db-integration` and `browser-e2e` jobs (`.github/workflows/ci.yml`), including `test:db:upgrades`, `rls_and_ledger_smoke.sql`, `test:db:concurrency`, `test:edge`, `test:e2e`, `test:e2e:integration`, and `test:recovery`.

---

## 4. Staged Alpha Pilot Recommendation

When authorized by the Founder after CI & staging verification pass:
- **Recommended Pilot Scope (`4` Canonical `PILOT_GATE` Items Only):**
  1. `W03-LAUNCHSITE` (`W03`) — *LaunchSite mini storefront*
  2. `D01-STATIC_PILOT` (`D01`) — *Template static slide pilot*
  3. `D01-SMOOTH_PILOT` (`D01`) — *Template smooth-motion slide pilot*
  4. `K01` (`K01` Signature Solution) — *LaunchSite*
- **Commercial Hold Note:** All `141` `PRE_RELEASE` items—and the `4` `PILOT_GATE` items themselves—currently carry `price_minor = null` and `active = false`. Pilot acceptance requires explicit Founder pricing entry in `docs/COMMERCIAL_APPROVAL_WORKSHEET.csv` and Founder-authorized activation migration (`0020+`) or console approval.
- **Manual-First Pilot Flow:**
  1. Prospect configures scope or requests consultation via `/services/:slug` or `/quotes/new`.
  2. Founder reviews quote requests & structured `commercial_context` in `/admin/orders`, issuing a scoped BDT quote offer.
  3. Customer accepts quote (with active `policy_version` consent), submits manual payment reference + proof at `/checkout/:id`.
  4. Founder verifies ledger settlement in `/admin/payments` and activates verified receiver accounts in `/admin/settings` only when ready.
  5. Customer uploads assets/SKUs and submits `engagement_requirements` in `/app/orders/:id`; Founder reviews and approves inputs in `/admin/orders` before delivery publication (`/admin/deliveries`).

---

## 5. Pre-Pilot Readiness Gate Checklist

- [ ] **Gate 01:** GitHub Actions CI passes all 3 jobs (`verify`, `db-integration`, `browser-e2e`) including live `0001..0019` migrations and `rls_and_ledger_smoke.sql`.
- [ ] **Gate 02:** Staging Supabase project initialized with `0001`–`0019` and private bucket `msit-private` verified non-public.
- [ ] **Gate 03:** Edge Functions (`catalog-import`, `private-file-access`) deployed with strict origin allowlist (`test:edge` passing).
- [ ] **Gate 04:** Founder Super Admin account created and TOTP MFA (`aal2`) enrolled via `/app/security`.
- [ ] **Gate 05:** `VITE_DEMO_MODE=false` confirmed live with zero demo credentials or synthetic rates exposed (`verify:assets` passing).
- [ ] **Gate 06:** Catalog baseline verified (`145` items, `141 PRE_RELEASE`, `4 PILOT_GATE`, `0` active until Founder approval).
- [ ] **Gate 07:** Founder contact channels configured in `/admin/settings` and confirmed visible through `content_settings_public_view` / footer.
- [ ] **Gate 08:** `docs/COMMERCIAL_APPROVAL_WORKSHEET.csv` reviewed and signed by Founder for any pilot rate activation.
- [ ] **Gate 09:** Verified manual payment receivers & PNG QR proofs configured cleanly in `/admin/settings` (or held `DISABLED` for quote-only consultation phase).
- [ ] **Gate 10:** PWA installation & offline fallback verified on Android Chrome / iOS Safari against live HTTPS staging origin.
