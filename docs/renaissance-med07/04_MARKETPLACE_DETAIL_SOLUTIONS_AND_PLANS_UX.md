# MED-07 · 04 — Marketplace, Service Detail, Solutions & Plans UX

**Final Classification:** `FRONTEND VERIFIED — BACKEND INTEGRATION PENDING`

---

## 1. Department & Status Comprehension (`ServicesPage.tsx`)
- Replaced raw internal release enums (`PRE_RELEASE`, `PILOT_GATE`) in customer-facing filter chips and status badges with clear commercial descriptions (`Scope Ready · Quote Available` / `Pilot Approval Required`) while keeping URL filter semantics (`?status=...`) backward-compatible.
- Mobile filter sheet includes active filter count badge, Reset, and Done controls.

---

## 2. Service-Specific Scope Guidance (`src/domain/serviceGuidance.ts` & `ServiceDetailPage.tsx`)
- Authored deterministic, bilingual deliverable and onboarding guidance across all `39` service families and `7` departments (`src/domain/serviceGuidance.test.ts` verifies full `39`-service coverage and strict alignment with `onboarding.ts` / migration `0021`).
- Non-commerce services (e.g., `S01` Security Hardening, `D01` Data Analytics, `K02` Founder Identity & Pitch Pack) explicitly display domain-specific checklists without unrelated product-SKU onboarding prompts.

---

## 3. Deep-Link Highlighting (`SolutionsPlansSearchPages.tsx`)
- **`SolutionsPage` (`/solutions?solution=K02`):** Scrolls smoothly to `#solution-K02`, renders a focused banner (`Highlighted selection: ...`) with a clear-highlight action, and presents a dedicated `K02` scope clarification callout (`K02` includes identity, brand guide, pitch profile, KB, and copy — no store SKU setup).
- **`PlansPage` (`/plans?plan=P01-PRESENCE`):** Highlights the targeted plan tier card, auto-scrolls cleanly, and replaces raw `FIXED_30_DAYS` labels with localized 30-day manual cycle terminology.
- **`SearchPage`:** Links search matches across services, core options, bundled solutions (`?solution=`), and managed plans (`?plan=`).
