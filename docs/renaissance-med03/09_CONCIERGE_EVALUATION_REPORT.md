# Controlled Business Concierge Evaluation (`MED-03`)

**Implementation:** `src/domain/concierge.ts` (`AI_CONCIERGE_LLM_ENABLED = false`)  
**UI Container:** `src/components/concierge/BusinessConcierge.tsx`  
**Automated Verification:** `src/domain/concierge.test.ts` (**`68 / 68` tests passing**)

---

## 1. MED-03 Enhancements Verified
1. **Live Catalog Rate Inspection (`inspectCatalogCommercialState`):** Inspects `catalog` dynamically at query time across all non-archived, non-synthetic rates (`145` total; counts `approvedActiveRates`, `preReleaseCount = 141`, `pilotGateCount = 4`, `supportedModes`). Never reports `DEMO-` or `ARCHIVED` fixtures as approved commercial rates.
2. **Core Rate Option & Add-on Resolution:** Resolves individual rate IDs (`W03-LAUNCHSITE`, `T01-MVP`, `A01-BOT_SETUP`, `S01-AUDIT`, `B01-LOGO`, `D02-PITCH`, `G06-PIXEL`) and add-ons (`AD001`–`AD054`, including managed-plan-family add-ons `AD043`–`AD048`), citing `RATE` / `ADDON` items and emitting exact `/quotes/new?service=...&rate=...` / `&addon=...` URLs.
3. **Tokenizer & Word-Boundary Hardening:** Eliminated false substring triggers (`refrigerated` matching `rate`, `email` matching `ai`, `to` matching `"up to"`) via English pricing word boundaries and explicit short stopwords.
4. **68-Case Test Coverage:** Tests span all 7 departments (`T`, `A`, `W`, `S`, `B`, `D`, `G`), EN/BN queries, Zero Double-Billing (`K01` vs policy), pricing modes & 30-day billing cycles, dynamic rate activation, `DEMO-` & `ARCHIVED` exclusion, prompt injection, private cost refusal, autonomous mutations, and out-of-catalog escalation.
