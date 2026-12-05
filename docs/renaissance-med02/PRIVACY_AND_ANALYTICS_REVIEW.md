# Privacy & Conversion Analytics Review (`MED-02`)

**Module:** `src/domain/analytics.ts`  
**UI Control:** `Footer.tsx` (`data-testid="analytics-consent-toggle"`)  
**External Providers Flag:** `ANALYTICS_EXTERNAL_PROVIDERS_ENABLED = false` (`$0` spend, zero third-party telemetry scripts)

---

## 1. Opt-In Default & Consent Controls

| Setting / Function | `MED-01` State | `MED-02` Hardened State | Verification |
|---|---|---|---|
| **Default Consent (`getAnalyticsConsent`)** | Returned `true` when storage key unset | Fails closed to **`false` (opt-in required)** until user explicitly activates `Session Analytics` in Footer or calls `setAnalyticsConsent(true)`. | `UNIT_VERIFIED`, `DEMO_VERIFIED` |
| **Opt-Out & Wipe (`resetConsentAndClearData`)** | Toggled flag off without wiping stored session buffer | Sets consent to `'0'`, empties in-memory `sessionEvents` array, and removes stored consent/event keys cleanly. | `UNIT_VERIFIED` |
| **SSR / Restricted Storage Guard** | Basic window guard | Wrapped `localStorage` access safely so privacy-restricted iframes or SSR unit tests never throw. | `UNIT_VERIFIED` |

---

## 2. Strict Property Allowlist, Route Normalization & Flow Hygiene

- **Allowlisted Prop Keys (`ALLOWED_PROP_KEYS`):** Replaces blocklist-only filtering with an explicit allowlist of non-PII architectural attributes (`objective`, `engagement_mode`, `complexity`, `matched_services`, `primary_service_id`, `quote_fallback`, `service_id`, `rate_id`, `solution_id`, `method_id`, `locale`, `category`, `step`, `item_count`, `action`, `auth_mode`, `template_dept`, `event_count`), plus regex redaction for emails, `Bearer` tokens, BD phone sequences, query tokens, and TrxID strings.
- **Dynamic Route Normalization (`normalizeAnalyticsRoute`):** Strips dynamic query params, hash fragments, UUIDs, and record IDs before writing `route` (e.g., `/app/orders/ord-123` → `/app/orders/:id`, `/checkout/ord-123/payment` → `/checkout/:id/payment`, `/app/orders?tab=all` → `/app/orders`).
- **Flow Key Sanitization (`sanitizeAnalyticsFlowKey`):** Scrubs sensitive email/token/phone substrings from deduplication `flowKey` identifiers.

---

## 3. Canonical Funnel Events (`19`) & Cohort KPI Clarity

All `19` canonical events (`CANONICAL_CONVERSION_EVENTS`) remain supported across Discovery, Configuration, Quote, Auth, Payment, and Onboarding flows, deduplicated per session (`${event}:${flowKey}:${locale}`).

Updated **`CORE_KPIS`** explicitly specify cohort denominators so analytics consumers never misread aggregate shares:
- `quote_to_order_conversion`: denominator = `total quote requests submitted in cohort period (quote_submitted)`.
- `delivery_acceptance_rate`: denominator = `deliveries inspected or responded to in cohort period (delivery_inspected + delivery_approved + revision_requested)`.
