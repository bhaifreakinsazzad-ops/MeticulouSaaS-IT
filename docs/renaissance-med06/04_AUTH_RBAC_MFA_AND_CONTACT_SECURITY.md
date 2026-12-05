# MED-06 · 04 — Auth, RBAC, MFA & Contact Security

**Release Classification:** `FRONTEND VERIFIED — BACKEND INTEGRATION PENDING`

---

## 1. Role Separation & Fail-Closed Admin Boundaries
- **Public Navigation & Footer (`TopNav.tsx`, `Footer.tsx`):** `/admin` navigation controls and utility links are rendered strictly when `session?.role === 'FOUNDER_ADMIN'`. Unauthenticated and customer sessions do not see admin console entry points in header utilities, mobile drawer, or footer.
- **Route & E2E Enforcement:** Verified in Chromium (`scripts/e2e-verify.ts`) that an authenticated `CUSTOMER` navigating directly to `/admin` is blocked from Founder dashboard metrics and operational queues.
- **Founder AAL2 Rate Governance (`src/pages/admin/adminGovernance.ts`, `AdminPricesPage`):** Verified by unit tests (`§18.5`) that non-founder accounts, unverified AAL1 sessions, and backend failures lock draft rate editing fail-closed without falling back to public rates.
- **Production Auth Fail-Closed Check:** Confirmed `VITE_DEMO_MODE=false` with unset Supabase credentials fails closed on `/login` (`NOT_CONFIGURED`) without synthetic demo login fallback.

---

## 2. Contact Channel Security (`published_content_settings`)
- **Resolved Public Leak:** Removed hardcoded fallback `meticulousaas@gmail.com` from `src/components/ui/Footer.tsx` and unconditional `orgSchema.email` injection from `src/domain/seo.ts`.
- **Fail-Closed Projection Rules:** `Footer.tsx`, `HomePage.tsx`, and `resolveRouteSeo()` now publish direct contact email, HTTPS WhatsApp link (`https://...`), and operating hours **only** when `contentSettings?.public_contact_enabled === true` AND verified by `public.published_content_settings`. When disabled, customers are routed exclusively to `/quotes/new` and `/app/support`.
- **Static Policy Tests (`src/domain/contactAccessPolicy.test.ts` & `src/domain/seo.test.ts`):** Verify fail-closed contact projection, sanitization of non-HTTPS WhatsApp URLs, and absence of unapproved schema email emission.

---

## 3. Pending Hosted Security Verification
- Run `npm run test:contact` (`scripts/contact-access-test.ts`) against hosted/local Supabase PostgREST + RPC endpoints.
- Redeploy `validate-payment-qr`, `private-file-access`, and `catalog-import` Edge Functions with strict allowlisted `ALLOWED_ORIGINS=https://app-meticulousaas.nonspot.shop` and `ALLOW_LOCAL_ORIGINS=false`, then verify via `npm run test:edge`.
