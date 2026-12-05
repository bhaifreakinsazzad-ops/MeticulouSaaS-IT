# MED-07 · 03 — HomePage & SolutionFinder Funnel

**Final Classification:** `FRONTEND VERIFIED — BACKEND INTEGRATION PENDING`

---

## 1. Above-the-Fold & Conversion Funnel (`src/pages/public/HomePage.tsx`)
1. **Hero Clarity & CTA Hierarchy:**
   - Primary CTA (`Find My Solution` / `সঠিক সমাধান খুঁজুন`) targets `/#solution-finder` with hash-scroll preservation (`router.tsx` + `scroll-mt-20` + `reducedMotion` support).
   - Secondary CTA navigates to `/services`, paired with quiet preview access to `/preview/launchsite`.
2. **Interactive 5-Step Business Diagnostic (`src/components/discovery/SolutionFinder.tsx`):**
   - Guides prospective buyers through goal, industry/business stage, service depth, and optional budget & timeline filters (`Refine budget & timeline (optional)` collapsible on mobile so the flow stays concise without hiding form state).
   - Produces deterministic service matches (`39` families), curated solution recommendations (`/solutions?solution=KXX`), and managed retainer recommendations (`/plans?plan=PXX-...`) with prefilled `StructuredCommercialContext` URLs to `/quotes/new`.
3. **Managed Growth Plans Discovery Band:**
   - Added dedicated homepage section highlighting starter/growth recurring retainer families (`/plans?plan=...`) alongside one-time project packages, ensuring buyers understand ongoing operations vs one-time delivery.
4. **Final Conversion & Fail-Closed Contact Section:**
   - Post-FAQ closing CTA routes cleanly to `/quotes/new` and `/services`, exposing verified email/WhatsApp links **only** when `contentSettings?.public_contact_enabled` is explicitly enabled in founder settings.
