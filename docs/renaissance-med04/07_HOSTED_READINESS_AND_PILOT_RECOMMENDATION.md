> **SUPERSEDED / NOT AUTHORIZED FOR DEPLOYMENT:** This historical proposal contains unverified hosting capacity/cost, incorrect pilot descriptions, outdated migration/storage references and unsupported readiness claims. Do not follow its deployment instructions. Use the corrected [release evidence and approval record](08_FINAL_RELEASE_REPORT.md), repository constitution, deployment runbook and founder launch checklist. Confirm current provider terms and actual hosted state, and reconcile proposed offerings against the official catalog. Vercel Hobby is not an eligible commercial deployment plan under repository governance. No production or staging promotion is authorized by this document.

# Deliverable 07: Hosted Readiness & Pilot Recommendation
**Project:** MeticulouSaaS IT™ — Project Renaissance (Phase IV)  
**Document Ref:** MED-04-DELIV-07  
**Date:** 2026-12-04  
**Authority:** Principal Full-Stack Architect & Infrastructure Lead  
**Classification:** Cloud Infrastructure Architecture & Pilot Deployment Strategy  
**Release Readiness:** HOSTED STAGING READY — ALPHA PILOT CONDITIONAL UPON FOUNDER SIGN-OFF

---

## 1. Executive Summary & Zero-Cost-First Architecture
In accordance with the MeticulouSaaS IT Constitution and MED-04 directives, the platform infrastructure is architected under a **Zero-Cost-First, Manual-First, Founder-Controlled** paradigm. The target hosting topology leverages tier-free and low-cost developer tiers of enterprise-grade cloud providers without incurring fixed operational overhead:
- **Frontend & Edge Delivery:** Vercel Global Edge Network hosting the static Vite React SPA with automated PWA service worker caching.
- **Backend & Database:** Supabase Cloud PostgreSQL with row-level security (RLS), Supabase Auth (PKCE + TOTP MFA AAL2), and Supabase Storage (`msit-private`).
- **Commercial Fulfillment:** Manual-first verification pipeline operated by the Founder Super Admin via the authenticated Founder Console (`/admin`), requiring zero upfront payment gateway subscription fees.

---

## 2. Infrastructure Topology & Capacity Assessment

```
                      +-----------------------------------+
                      |       Client Browser / PWA        |
                      | (Desktop, Tablet, Mobile 360-390) |
                      +-----------------+-----------------+
                                        | HTTPS / TLS 1.3
                                        v
                      +-----------------------------------+
                      |      Vercel Global Edge CDN       |
                      |  - SPA Static Assets (dist/)     |
                      |  - PWA Offline Service Worker     |
                      |  - Strict Security Headers (CSP)  |
                      +-----------------+-----------------+
                                        | API / Supabase Client
                                        v
                      +-----------------------------------+
                      |      Supabase Cloud Platform      |
                      |  - PostgreSQL 15 (RLS Enabled)    |
                      |  - Auth (PKCE + TOTP AAL2)        |
                      |  - Storage (msit-private bucket)  |
                      |  - Edge Functions (Catalog / Auth)|
                      +-----------------------------------+
```

### Free-Tier Capacity vs. Anticipated Pilot Load
| Cloud Resource | Provider Free Tier Limit | Pilot Load (1-6 Months) | Capacity Utilization | Risk Level |
| :--- | :--- | :--- | :---: | :---: |
| **Database Storage** | 500 MB PostgreSQL | ~25 MB (145 catalog items + ~500 pilot records) | 5.0% | NEGLIGIBLE |
| **File Storage** | 1.0 GB S3-compatible | ~150 MB (logos, requirements, attachments) | 15.0% | LOW |
| **Auth Users** | 50,000 MAU | < 100 pilot client & team accounts | 0.2% | NEGLIGIBLE |
| **Edge Function Calls** | 500,000 invocations / mo | < 10,000 invocations / mo | 2.0% | NEGLIGIBLE |
| **Vercel Bandwidth** | 100 GB / month | ~5 GB / month (Gzipped assets + PWA cache) | 5.0% | NEGLIGIBLE |
| **Fixed Monthly Cost** | **$0.00 / month** | **$0.00 / month** | **0.0%** | **ZERO-COST ACHIEVED** |

---

## 3. Staging Deployment Runbook

To promote MeticulouSaaS IT from the verified local build candidate to a live hosted staging environment, execute the following operational steps:

### Step 1: Provision Supabase Staging Project
1. Log into Supabase Dashboard (`https://supabase.com/dashboard`).
2. Create a new organization and project: `msit-staging-bangladesh` (select Singapore `ap-southeast-1` or Mumbai `ap-south-1` for minimal latency to Bangladesh).
3. Under **Database Settings**, capture:
   - `Project URL` (`https://<project-ref>.supabase.co`)
   - `Anon Public Key` (`eyJhbGciOi...`)
   - `Service Role Key` (Store securely in CI secrets; never expose in frontend)

### Step 2: Apply Monotonic Database Migrations (`0001` through `0019`)
In the Supabase SQL Editor or via Supabase CLI (`supabase db push`):
```bash
# Verify migrations locally first
npx tsx scripts/verify-migration-upgrades.ts --plan-only

# Apply in strict sequential order:
# 0001_core_schema.sql
# ...
# 0018_customer_workspace_and_audit_triggers.sql
# 0019_engagement_requirements_and_structured_context.sql
```
Verify that all 19 migrations execute successfully with zero errors and that the `_sql_migrations` table records all 19 timestamps.

### Step 3: Configure Private Storage Bucket (`msit-private`)
1. In Supabase Dashboard -> **Storage**, create bucket: `msit-private`.
2. Toggle **Public Bucket: OFF** (private bucket).
3. Apply storage RLS policies from migration `0011_storage_security.sql`:
   - Authenticated clients may only upload to `customer-assets/{user_id}/*`.
   - Authenticated clients may only read files with metadata matching their `user_id`.
   - Founder Super Admin (`msit_is_founder_aal2()`) has full read access to all customer requirements.

### Step 4: Configure Vercel Staging Environment
1. Import repository `bhaifreakinsazzad-ops/MeticulouSaaS-IT` to Vercel.
2. Configure Environment Variables for the Staging environment:
   ```ini
   VITE_SUPABASE_URL="https://<project-ref>.supabase.co"
   VITE_SUPABASE_ANON_KEY="<supabase-anon-key>"
   VITE_DEMO_MODE="false"
   ```
3. Set Build Command: `npm run build`.
4. Deploy and verify that the staging URL loads with the verified official emblem (`86578265...`), all canonical prices rendering `"Price upon consultation"`, and the commercial checkout gate active.

---

## 4. Staged Alpha Pilot Recommendation

### Pilot Scope & Commercial Boundaries
Following founder authorization, the recommended initial rollout should adhere strictly to a **Staged Alpha Pilot**:
- **Target Audience:** 3 to 5 hand-selected commercial clients in Bangladesh (e.g., local retail, professional services, tech startups).
- **Authorized Pilot Catalog Services (4 `PILOT_GATE` items only):**
  1. `w01-starter`: W01 Starter Web Presence (Single-page responsive presence).
  2. `w03-pro`: W03 Bilingual Business Portal (Full Bangla/English multi-page portal).
  3. `s01-workflow-starter`: S01 Workflow Automation Starter (5-stage webhook automation).
  4. `s02-api-basic`: S02 Basic API Integration Engine (Microservice bridge).
- **Excluded from Pilot:** All 141 `PRE_RELEASE` services, custom enterprise ERP builds, and automated billing subscriptions.

### Manual-First Commercial Fulfillment Workflow
During the Alpha Pilot, zero automated credit card or gateway billing rails are enabled. Financial settlements follow the proven manual-first protocol:
1. **Client Consultation & Quote:** Client configures service on portal; submits inquiry with structured commercial context.
2. **Founder Commercial Review:** Founder reviews business scale and requirements in `/admin/quote-desk`; issues custom quote with explicit BDT minor-poisha terms.
3. **Manual BDT Settlement:** Client remits payment via direct bKash Merchant, Nagad, or Bank Wire; submits transaction ID and screenshot in customer portal.
4. **Founder Payment Verification:** Founder verifies bank statement / bKash ledger; manually flags order as `PAID_CONFIRMED` in Founder Console.
5. **Requirement Submission & Kickoff:** Client uploads brand assets and requirements in `/portal/orders/:id`; founder reviews and marks `APPROVED`.

---

## 5. Pre-Pilot Verification Gate Checklist
Before onboarding the first external commercial pilot customer, the Founder and Engineering team must sign off on the following 10 checkpoints:

- [ ] **Gate 01:** Supabase staging database initialized with migrations `0001`–`0019`.
- [ ] **Gate 02:** RLS smoke test executed confirming unauthenticated users cannot read private orders or storage files.
- [ ] **Gate 03:** Founder Super Admin account created with TOTP authenticator enrolled (`aal2` verified).
- [ ] **Gate 04:** `VITE_DEMO_MODE=false` deployed and confirmed in staging (no demo credentials visible).
- [ ] **Gate 05:** Canonical catalog verified in staging (`145` rates, `141 PRE_RELEASE`, `4 PILOT_GATE`, all prices null).
- [ ] **Gate 06:** Public contact form verified with test submission received in admin inbox.
- [ ] **Gate 07:** Storage bucket `msit-private` tested with test file upload and download link verification.
- [ ] **Gate 08:** PWA install banner verified on Android (Chrome) and iOS (Safari Add to Home Screen).
- [ ] **Gate 09:** Founder Commercial Approval Worksheet (`COMMERCIAL_APPROVAL_WORKSHEET.csv`) signed by Founder for the 4 pilot services.
- [ ] **Gate 10:** Dedicated customer support contact (email & WhatsApp) verified and displayed in footer.

**Hosted Readiness Verdict:** **STAGING INFRASTRUCTURE READY. ALPHA PILOT ARCHITECTURE VALIDATED UNDER ZERO-COST CONSTRAINTS.**
