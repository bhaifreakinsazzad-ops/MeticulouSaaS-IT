# AG04 Hosted Infrastructure Report — MeticulouSaaS IT

> Historical AG-04 snapshot. Current hosting evidence and options are in `RELEASE_READINESS.md` and `R17_COMMERCIAL_DECISION_PACKAGE.md`. No transfer is authorized.

**Work Order:** AG-04  
**Directive:** Official CIO Master Execution Directive V8.0 — Sections 10 & 11  
**Audit Target:** Supabase Cloud Staging & Vercel Commercial Hosting  
**Evaluation Date:** 2026-11-30  
**Current Classification:** STAGING AUDITED — FOUNDER COMMERCIAL AUTHORIZATION REQUIRED  

---

## 1. Supabase Cloud Staging Project

### 1.1 Project Metadata & Current Access State
- **Project Reference:** `qovpnxibcdwfqltvbsgq`
- **Hosted API Endpoint:** `https://qovpnxibcdwfqltvbsgq.supabase.co`
- **Current CLI Access State:** Local CLI lacks stored `SUPABASE_ACCESS_TOKEN`. Direct unattended remote database mutation without credentials is blocked by design.
- **Safety Boundary:** In accordance with Directive V8.0 Section 10.1 and AGENTS.md, the agent does NOT request database passwords, MFA codes, or access tokens in chat. The founder executes remote migration push directly via the authorized Supabase CLI or management console.

### 1.2 Migration Status & Execution Procedure
- **Authoritative Migrations:** Monotonic forward-only sequence `0001` through `0011`.
  - `0001_core_identity_and_businesses.sql`
  - `0002_catalog_structure.sql`
  - `0003_commerce_lifecycle.sql`
  - `0004_rls_policies_hardening.sql`
  - `0005_rpc_workflows.sql`
  - `0006_commerce_financial_hardening.sql`
  - `0007_seal_rate_options_and_lock_rpcs.sql`
  - `0008_atomic_idempotency_pricing_allocations.sql`
  - `0009_rls_storage_and_receiver_hardening.sql`
  - `0010_security_invoker_views.sql`
  - `0011_public_catalog_security_boundary.sql`
- **Founder Remote Push Command:**
  ```powershell
  supabase login
  supabase link --project-ref qovpnxibcdwfqltvbsgq
  supabase db push
  ```
- **Safety Rule:** NEVER run `supabase db reset`, `rls_and_ledger_smoke.sql`, or `npm run test:db:concurrency` against the remote hosted database.

### 1.3 Storage & Edge Functions Checklist
- **Private Storage Bucket:** `msit-private` (public = false, 50MB max file size limit).
  - Paths: `payment-qr/`, `payment-proofs/{orderId}/`, `deliveries/{orderId}/`, `business-assets/{ownerId}/`.
- **Edge Functions to Deploy:**
  ```powershell
  supabase functions deploy catalog-import
  supabase functions deploy private-file-access
  ```

---

## 2. Vercel Hosting & Commercial Plan Audit

### 2.1 Team & Plan Findings
Inspection via `vercel teams ls` reveals:
1. `w9h-engineering` — Plan: **Hobby** (Personal / Non-Commercial)
2. `db-x-codex` — Plan: **Pro** (Commercial Team Plan)

### 2.2 Commercial Compliance Analysis
- **Vercel Terms of Service:** Commercial SaaS operations, payment collections, or business platforms on Hobby plan accounts violate Vercel Terms of Service (Section 2.3).
- **Current Deployment:** Project `meticulousaas` is deployed on the Hobby team `w9h-engineering`:
  - Production URL: `https://meticulousaas.vercel.app` (Commit `c867138`)
  - Latest Preview URL: `https://meticulousaas-fwnngisnf-w9h-engineering.vercel.app` (Commit `ec12a49`)
- **Remediation Options:**
  - **Option A (Recommended):** Transfer `meticulousaas` project to the Pro team `db-x-codex` in the Vercel Dashboard (`Settings -> Transfer Project`).
  - **Option B:** Create a production project `meticulousaas-prod` under `db-x-codex` and link the GitHub repository `bhaifreakinsazzad-ops/MeticulouSaaS-IT`.
  - **Option C:** Upgrade team `w9h-engineering` to Pro plan.

### 2.3 Custom Domain & Routing
- Configured Alias: `app-meticulousaas.nonspot.shop`
- Redirect & Routing Rules: Verified in `vercel.json` for SPA HTML fallback, static asset caching, and security headers.
