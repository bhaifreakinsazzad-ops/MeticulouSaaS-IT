# `MED-01` & `MED-02` Requirements Closure Matrix (`MED-03`)

| Directive Area | Prior Status (`MED-01` / `MED-02`) | Final Closure in `MED-03` | Verification Proof |
| :--- | :--- | :--- | :--- |
| Public contact table exposure | Table-level settings risk | Closed via `0018` `published_content_settings` projection + `rpc_admin_get_content` | `sqlMigrations.test.ts` + `realRepository.test.ts` |
| Multi-engagement onboarding accuracy | Cross-order conflation risk | Scoped onboarding completeness per active engagement & department | `onboarding.ts` + `onboarding.test.ts` |
| Auth redirect & draft conflicts | `v1` draft without TTL/owner/conflict UI | Upgraded to `v2` (`updatedAt` TTL, `ownerId`, `contextSignature` prompt) | `QuoteNewPage.tsx` + `solutionFinder.test.ts` |
| Untrusted URL query context | Partial manual params across links | Centralized validated parser & builder (`parseTrustedQuoteContext`, `buildQuoteContextUrl`) | `commercialContext.ts` + `commercialContext.test.ts` (`ROUTE-01`..`07`) |
| Marketplace filter/search parity | Missing `ACTIVE` option / uneven mobile parity | Desktop+mobile `ALL/ACTIVE/PRE_RELEASE/PILOT_GATE`, archived exclusion, BN/EN synonyms | `ServicesPage.tsx` + Playwright `0px` overflow |
| Concierge depth & live awareness | Basic service/solution matching | Live approved/pending inspection, `core_rate_options` + `addons` matching, `68` tests | `concierge.ts` + `concierge.test.ts` |
| Analytics PII/ID leakage | Doc codes in allowlist / unbounded dedup set | Removed doc codes, reject unknown events, normalize IDs/routes, cap dedup at `500` | `analytics.ts` + `analytics.test.ts` |
| Deployment environment separation | Mixed preview & production instructions | Split into Sections `4A`, `4B`, `4C` in runbook | `docs/DEPLOYMENT_RUNBOOK.md` |
