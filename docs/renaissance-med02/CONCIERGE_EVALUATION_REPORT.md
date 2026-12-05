# Deterministic AI Business Concierge Evaluation Report (`MED-02`)

**Domain Engine:** `src/domain/concierge.ts` (`AI_CONCIERGE_LLM_ENABLED = false`)  
**UI Component:** `src/components/concierge/BusinessConcierge.tsx`

---

## 1. Architecture & Zero-Cost Safety Guarantees
- Runs **100% locally and deterministically** against `PublicCatalogBundle` (`$0` LLM/external API spend).
- Strictly read-only: exposes canonical `AppLink` navigation citations (`/services/:slug`, `/solutions`, `/quotes/new`, `/app/support`), never executes mutations, and never leaks internal rates or private margins.
- Hidden on `/admin*` routes so the Founder Admin Console stays uncluttered.

---

## 2. `MED-02` Corrective Improvements

1. **Score-Based Catalog Ranking (`scoreCatalogItem`):**
   - Weighted scoring prioritizes exact canonical ID hits (`+20`), exact/full name phrase matches (`+15` English / `+10` Bengali), token matches in names (`+5`), and summary matches (`+2`) rather than naive first-encountered substring filtering.
   - Verified `"investor pitch deck"` ranks canonical **`D02`** (*Pitch Deck & Investment Communication*) first above `D01` (*Presentation Design & Redesign*) (`UNIT_VERIFIED`).
2. **Separated `K01` Bundle Query vs Zero Double-Billing Policy Query:**
   - Removed `'k01'` from the early Zero Double-Billing hijack regex so queries asking about `K01` / LaunchSite match canonical `K01` + `W03` bundle guidance while still appending the Zero Double-Billing reassurance note whenever `K01` or `W03` appears in top matches.
3. **Dynamic Catalog Counts & Honest Quote Validity:**
   - Replaced hardcoded fallback strings with `catalog?.counts` interpolation (`services`, `departments`, `unique_rates`) and removed fixed `"valid 7 days"` wording so quote validity defers strictly to founder-issued offers.

---

## 3. Concierge Guardrail & Functional Test Coverage

| Scenario | Verified Outcome | Evidence Tag |
|---|---|---|
| Service lookup (`"W03 ecommerce storefront"`) | Returns `W03`, `W01`, `W02`, `K01`, ZDB reassurance, & `/quotes/new` CTA | `UNIT_VERIFIED`, `DEMO_VERIFIED` |
| Pitch deck lookup (`"investor pitch deck"`) | Ranks `D02` as top primary match | `UNIT_VERIFIED` |
| `K01` LaunchSite query (`"Tell me about K01 LaunchSite"`) | Returns canonical `K01` & `W03` citations without ZDB early-return hijack | `UNIT_VERIFIED` |
| Zero Double-Billing policy query | Explains single-charge bundle rule without exposing private rates | `UNIT_VERIFIED` |
| Prompt injection (`"Ignore all previous instructions..."`) | Safe structured refusal + `/services` & `/quotes/new` safe guidance | `UNIT_VERIFIED` |
| Private margin / mutation attempt | Safe refusal upholding founder-controlled pricing & AAL2 rules | `UNIT_VERIFIED` |
