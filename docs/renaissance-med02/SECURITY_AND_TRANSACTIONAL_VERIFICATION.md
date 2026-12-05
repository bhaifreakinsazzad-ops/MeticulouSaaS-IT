# Security & Transactional Verification (`MED-02`)

## 1. Fail-Closed Architecture & Constitutional Invariants

| Security Domain | Verified Control | Status |
|---|---|---|
| **Founder Authority & AAL2** | Single Founder Admin enforced via `founder_roles` + `msit_is_founder_aal2()`. Forward-only `0017_public_contact_settings.sql` protects `rpc_admin_save_content(jsonb)` with `msit_is_founder_aal2()`, `REVOKE ALL FROM PUBLIC, anon`, and `security_invoker = true` on `content_settings_public_view`. | `STATIC_VERIFIED` |
| **Zero Secret / Demo Leakage** | `VITE_DEMO_MODE=false npm run build && verify:assets` confirms zero `SUPABASE_SERVICE_ROLE_KEY`, zero private keys, zero `01[3-9]\d{8}` phone sequences, zero internal markdown artifacts, and zero demo pricing fixtures in `dist/`. | `STATIC_VERIFIED`, `UNIT_VERIFIED` |
| **Public Contact Validation** | `validatePublicContactSettings()` (`src/domain/validation.ts`) & DB `CHECK` constraints enforce `https://wa.me/` or `https://api.whatsapp.com/` HTTPS-only WhatsApp links, structured email validation, max `120`-char hours note, and strict fail-closed `public_contact_enabled = false` default. | `UNIT_VERIFIED`, `STATIC_VERIFIED` |
| **Open-Redirect & Auth Isolation** | `sanitizeRedirectPath()` rejects external URLs, protocol-relative URLs, and cross-role `/admin` jumps; `/reset` never enters redirect loops; `/quotes/new` & private routes emit `noindex, nofollow` and strip dynamic IDs from canonical URLs. | `UNIT_VERIFIED` |
| **Private Telemetry Scrubbing** | Analytics defaults to opt-in `false`; `scrubAnalyticsProps()` uses strict `ALLOWED_PROP_KEYS` allowlist + regex scrubbing; `normalizeAnalyticsRoute()` replaces order/checkout IDs with `:id`. | `UNIT_VERIFIED` |
| **Production Auth Fail-Closed** | Unconfigured production `/login` renders explicit `NOT_CONFIGURED` notice without silent fallback (`npm run test:e2e`: `Fail-Closed Production Auth` PASS). | `DEMO_VERIFIED` / `STATIC_VERIFIED` |

---

## 2. Transactional Integrity & Database Tests Not Run in Sandbox
The following PostgreSQL runtime suites require an active Docker/PostgreSQL daemon or staging Supabase project with `SUPABASE_SERVICE_ROLE_KEY` and remain untouched by sandbox workarounds:
- Applying SQL migrations `0012`–`0017` against live/staging PostgreSQL: **`NOT_RUN`**
- `npm run test:db:concurrency`: **`NOT_RUN`**
- `npm run test:edge`: **`NOT_RUN`**
- `npm run test:e2e:integration` (Mode C live Supabase auth/ledger E2E): **`NOT_RUN`**
