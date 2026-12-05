# Project Renaissance (`MED-01`) — Architecture & Capabilities Reference

## 1. Layered System Boundary
- **Layer A — Experience & Discovery Layer:** React 19 SPA (`vite-plugin-pwa`, Tailwind v4, Obsidian Dark & Ivory Light themes, full `bn`/`en` parity) covering `/`, `/services`, `/services/:slug`, `/solutions`, `/plans`, `/search`, `/preview/launchsite`.
- **Layer B — Domain Intelligence & Guardrails (`src/domain/`):**
  - `pricing.ts` & `validation.ts`: Integer BDT minor (`poisha`) math, Zero Double-Billing add-on compatibility & alias exclusion (`W03` <-> `K01`), input sanitization, OCC snapshot price checks.
  - `solutionFinder.ts`: Deterministic 7-department diagnostic recommender supporting optional budget band & timeline fit notes without changing canonical precedence.
  - `onboarding.ts`: State-derived `deriveWorkspaceOnboarding` generating single prioritized Next Action CTA + 6-item workspace readiness checklist using factual status labels (never synthetic percentages).
  - `concierge.ts`: Strictly read-only `answerConciergeQuery` (`AI_CONCIERGE_LLM_ENABLED = false`) with regex security guards (`PROMPT_INJECTION`, `PRIVATE_DATA`, `AUTONOMOUS_MUTATION`) and exact catalog routing.
  - `seo.ts`: Runtime route metadata, canonical link, `robots` directive (`noindex, nofollow` on `/app/*`, `/admin/*`, `/checkout/*`, `/cart`, `/quotes/*`, `/login`, `/register`, `/reset`, `/auth/*`), and Schema.org JSON-LD (`Organization`, `ProfessionalService`, `FAQPage`, `Service`).
- **Layer C — Privacy-Safe Measurement (`src/domain/analytics.ts`):**
  - North Star Metric: **Self-Service Paid Client Onboarding Rate** (`confirmed_paid_orders_with_complete_onboarding / total_qualified_quote_or_checkout_starts`).
  - Core KPIs: Discovery-to-Configuration, Quote Brief Completion, Offered Quote Acceptance, Verified Manual Payment, Workspace Onboarding Readiness, and First-Cycle Delivery Acceptance rates.
  - Wired across all 19 canonical event names with zero PII (`email`, `phone`, `brief`, `reference_raw`, `token`, URLs scrubbed) and external provider network calls disabled (`ANALYTICS_EXTERNAL_PROVIDERS_ENABLED = false`).
- **Layer D — Repository & Supabase Backend (`src/data/`, `supabase/`):**
  - Mode A/B (`MockRepository` isolated behind `VITE_DEMO_MODE`) vs Mode C (`RealRepository` backed by Supabase Auth PKCE + `aal2` Founder MFA, PostgreSQL RLS `0001`–`0016`, `SECURITY DEFINER` RPCs, and Edge Functions `catalog-import` / `private-file-access`).
