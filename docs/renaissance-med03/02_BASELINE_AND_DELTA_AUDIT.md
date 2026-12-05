# Baseline & Delta Audit (`MED-02` -> `MED-03`)

## 1. Preserved Constitutional Baseline
- **Brand & Visual System:** MeticulouSaaS IT™ Sovereign Obsidian Dark + Parchment Ivory Light preserved (`MeticulousSaaS__Infinity_Globe_Emblem_86578265.png` SHA-256 unchanged: `865782657a4a444ad90a9827aed36daa0103a721308123c8c5bee47ea1db0862`).
- **Inventory Counts:** `7` departments, `39` service families, `67` core rate options, `54` add-ons, `14` signature solutions, `10` managed plan tiers across `9` families (`145` unique canonical records, `0` active, `0` non-null prices).
- **Migrations `0001`–`0017`:** Untouched strictly forward-only SQL history; `0018_public_contact_security_boundary.sql` appended cleanly.

## 2. Key Delta Changes in `MED-03`
1. **Database Security Boundary (`0018`):** Sealed direct public reads on raw `public.content_settings` via `published_content_settings` projection table + `rpc_admin_get_content()`.
2. **Engagement-Scoped Onboarding (`onboarding.ts`, `WorkspaceOverview.tsx`):** Replaced naive cross-project totals with active-engagement-scoped milestone evaluations and department-aware SKU completeness.
3. **Trusted Commercial Context (`commercialContext.ts`):** Canonicalized quote and marketplace URL query parameters, dropping unknown/tampered/archived/parent-incompatible IDs before hydration.
4. **Quote Draft Continuity v2 (`QuoteNewPage.tsx`):** Versioned localStorage schema (`msit_guest_quote_draft_v2`) with finite `updatedAt` 30-min TTL, `ownerId` tenant isolation, and interactive conflict resolution (`data-testid="quote-draft-conflict"`).
5. **Concierge Upgrade (`concierge.ts`):** Dynamic inspection of approved active rates vs `PRE_RELEASE`/`PILOT_GATE`, core rate & add-on citation resolution, `DEMO-` synthetic & `ARCHIVED` exclusion, word-boundary pricing/synonym matching, and `68` tests (`concierge.test.ts`).
6. **Analytics Privacy (`analytics.ts`):** Removed `quote_code`, `order_code`, `receipt_number` from allowed properties; dropped unrecognized runtime events; normalized `/orders/:id`, `/quotes/:id`, `/checkout/:id`, UUIDs, and `MSIT-*` codes; bounded `dedupRegistry` at `500` entries.
7. **Deployment Runbook (`docs/DEPLOYMENT_RUNBOOK.md`):** Separated Sections `4A` (Demo Preview), `4B` (Staging Live Supabase), and `4C` (Commercial Hold Production).
