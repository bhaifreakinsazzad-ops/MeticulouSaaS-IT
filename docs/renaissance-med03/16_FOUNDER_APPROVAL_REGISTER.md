# Founder Approval Register (`MED-03`)

## Commercial Activation Status: **ON HOLD (Founder Authorization Required)**

| Gate / Asset | Current State | Owner Action Required Before Public Go-Live |
| :--- | :--- | :--- |
| Canonical Catalog Rates (`145` total) | `0` active, `0` non-null BDT prices (`141 PRE_RELEASE`, `4 PILOT_GATE`) | Founder reviews `docs/COMMERCIAL_APPROVAL_WORKSHEET.csv` / Admin Console drafts and sets explicit BDT prices + `APPROVED` release state |
| Manual Payment Receivers | `0` enabled methods | Founder configures & enables bKash / Nagad / upay / Rocket / Pathao Pay QR in `/admin/settings` and uploads verified QR objects |
| Managed Plan Auto-Activation | Disabled pending verified payment | Remains founder-verified (`PAYMENT_REVIEW` -> verified ledger credit -> cycle activation) |
| AI Concierge Paid LLM Flag | `AI_CONCIERGE_LLM_ENABLED = false` (`$0` spend) | Keep disabled or allocate governed API budget explicitly later |
| Public Contact Settings (`0017` / `0018`) | `public_contact_enabled = false` default | Founder explicitly enables curated public contact email/WhatsApp/hours via Admin Console after applying SQL migrations `0001`–`0018` |
| Database Migrations & Edge Deploy | Static SQL verified (`0001`–`0018`) | Apply `0018_public_contact_security_boundary.sql` and run `test:db:concurrency` + `test:edge` against disposable/staging Supabase instance |
