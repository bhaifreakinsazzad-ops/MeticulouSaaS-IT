# Analytics & Privacy Review (`MED-03`)

**Module:** `/src/domain/analytics.ts`  
**Unit Verification:** `/src/domain/analytics.test.ts`

---

## 1. Privacy Hardening Delivered (`MED03-A08`)
1. **Document Identifier Scrubbing:** Removed `quote_code`, `order_code`, and `receipt_number` from `ALLOWED_PROP_KEYS` and stripped them across all UI callers (`AdminOperationsPages.tsx`, `CheckoutPage.tsx`, `OrderDetail.tsx`, `ServiceDetailPage.tsx`, `QuoteNewPage.tsx`).
2. **Strict Event Allowlist:** Unrecognized runtime event names are rejected rather than queued into browser telemetry state.
3. **Dynamic Route & ID Normalization:** Paths such as `/app/orders/<uuid>`, `/app/quotes/<id>`, `/checkout/<id>`, and `/admin/.../<id>` plus raw UUIDs and `MSIT-*` identifiers are scrubbed before storage.
4. **Bounded Memory Footprint:** `dedupRegistry` is pruned via `MAX_DEDUP_REGISTRY_SIZE = 500` to prevent unbounded memory growth during long single-page sessions.
5. **Opt-In Governance Preserved:** Session analytics remains disabled by default until explicit visitor consent.
