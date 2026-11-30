# AG03 Hosted Infrastructure Report — MeticulouSaaS IT

**Work Order:** AG-03  
**Directive:** Official CIO Master Execution Directive V7.0 — Sections 16 & 21  
**Audit Target:** Supabase Cloud Staging & Vercel Hosting  
**Date:** 2026-11-30  
**Classification:** STAGING AUDITED — FOUNDER COMMERCIAL AUTHORIZATION REQUIRED  

---

## 1. Supabase Cloud Staging Project

### 1.1 Project Metadata
- **Project Reference:** `qovpnxibcdwfqltvbsgq`
- **Hosted API Endpoint:** `https://qovpnxibcdwfqltvbsgq.supabase.co`
- **Local Reference Configuration:** Documented in `.env.local`
- **Storage Buckets Required:** `msit-private` (Private, 50MB file size limit)
- **Edge Functions Deployed/Required:** `catalog-import`, `private-file-access`

### 1.2 Migration Status & Safety Invariant
- **Authoritative Migrations:** Monotonic sequence `0001` through `0011`.
- **CRITICAL INVARIANT:** As mandated by AGENTS.md, **NEVER** run `supabase db reset`, `rls_and_ledger_smoke.sql`, or `db-concurrency-test.ts` against remote hosted databases.
- **Hosted Migration Procedure:**
  To apply the forward-only migrations to the live staging database without data loss:
  ```bash
  # 1. Founder provides Supabase access token or DB password:
  supabase login
  # 2. Link local CLI to remote staging project:
  supabase link --project-ref qovpnxibcdwfqltvbsgq
  # 3. Push forward-only migrations 0001 through 0011:
  supabase db push
  ```

---

## 2. Vercel Hosting & Team Plan Audit

### 2.1 Current Team & Project State
The local CLI authenticated under account `whole9yards` reveals two teams:
1. `w9h-engineering` — Plan: **Hobby** (Personal / Non-Commercial)
2. `db-x-codex` — Plan: **Pro** (Commercial Team Plan)

Currently, the project `meticulousaas` is deployed under the `w9h-engineering` Hobby team:
- **Production URL:** `https://meticulousaas.vercel.app`
- **Latest Preview Deployment:** `https://meticulousaas-fwnngisnf-w9h-engineering.vercel.app` (Branch: `feat/ag03-complete-mvp-release`)

### 2.2 Commercial Compliance Analysis
- **Vercel Terms of Service:** Section 2.3 prohibits using Hobby plan accounts for commercial activities, SaaS agencies, or processing payments for digital goods/services.
- **Commercial Eligibility:** MeticulouSaaS IT is an enterprise SaaS agency and digital solutions platform. Operating on a Hobby plan creates compliance risk.
- **Recommendation:** Transfer the `meticulousaas` project or deploy a production instance under the **Pro** team `db-x-codex`.

### 2.3 Founder Production Migration Runbook (Zero-Cost / Pro Promotion)
To migrate `meticulousaas` to the Pro team `db-x-codex` upon founder authorization:
```bash
# Option A: Link project under Pro team
vercel link --scope db-x-codex --project meticulousaas-prod

# Option B: Set production environment variables
vercel env add VITE_SUPABASE_URL production --scope db-x-codex
vercel env add VITE_SUPABASE_ANON_KEY production --scope db-x-codex
vercel env add VITE_DEMO_MODE production --scope db-x-codex # Value: false

# Option C: Promote production build
vercel --prod --scope db-x-codex
```

---

## 3. Environment Variable Configuration Matrix

| Variable | Staging / Preview | Production | Purpose / Visibility |
|---|---|---|---|
| `VITE_SUPABASE_URL` | `https://qovpnxibcdwfqltvbsgq.supabase.co` | `https://<prod-ref>.supabase.co` | Public client endpoint |
| `VITE_SUPABASE_ANON_KEY` | Public Anon JWT | Public Anon JWT | Client PostgREST access |
| `VITE_DEMO_MODE` | `false` (or `true` for demo QA) | `false` (Strictly false) | Fail-closed commercial mode |
| `SUPABASE_SERVICE_ROLE_KEY` | Stored in Supabase Vault / Edge Secrets | Stored in Supabase Vault / Edge Secrets | **NEVER expose to Vercel/Vite** |
