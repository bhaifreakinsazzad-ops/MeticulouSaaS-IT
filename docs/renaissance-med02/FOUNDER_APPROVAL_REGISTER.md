# Founder Approval Register (`MED-02`)

**Launch Classification:** **STAGING-READY CODEBASE — COMMERCIAL LAUNCH ON HOLD**  
**Hold Enforced By:** Canonical source data (`0` active rates, `0` non-null BDT prices), production receiver defaults (`0` enabled), fail-closed public contact (`public_contact_enabled = false`), zero paid SaaS dependencies (`AI_CONCIERGE_LLM_ENABLED = false`, `ANALYTICS_EXTERNAL_PROVIDERS_ENABLED = false`).

---

## 1. Mandatory Founder Decisions Required Before Commercial Activation

| Gate ID | Decision Item | Current Fail-Closed State | Required Founder Action |
|---|---|---|---|
| **GATE-01** | **Public Contact Publication** (`0017_public_contact_settings.sql`) | `public_contact_enabled = false`; email/WhatsApp URL/hours `null` | After deploying migration `0017`, sign into Founder Console (`/admin/content`) with MFA (`aal2`), enter verified email / HTTPS `https://wa.me/...` link / operating hours, and explicitly enable publication. |
| **GATE-02** | **Canonical BDT Pricing & Rate Activation** (`145` items) | `141 PRE_RELEASE`, `4 PILOT_GATE`, `0` active, `0` non-null | Set founder-approved BDT prices (`price_minor`) and activate vetted service rates selectively via `/admin/prices` (or signed catalog import). |
| **GATE-03** | **Manual Payment Receiver Activation** (`bKash`, `Nagad`, `upay`, `Rocket`, `Pathao Pay QR`) | All production receivers unconfigured / disabled | Configure verified account details/QR assets and confirm terms inside `/admin/settings`. |
| **GATE-04** | **Optional Future AI LLM / External Analytics** | Disabled (`$0` spend, strict local deterministic engine + opt-in local buffer) | Keep disabled at launch; activate only with explicit founder budget authorization and updated privacy disclosures. |
| **GATE-05** | **Staging Database, Edge & CI Promotion** | Pending in sandbox (`NOT_RUN` / `BLOCKED`) | Apply migrations `0012`–`0017`, run `test:db:concurrency`, `test:edge`, and `test:e2e:integration` against staging Supabase, verify green GitHub Actions CI, and authorize production deployment (`VITE_DEMO_MODE=false`). |
