# Security & RLS Verification (`MED-03`)

## 1. Security Boundary Changes (`0018_public_contact_security_boundary.sql`)
- Seals direct `anon` / public reads on `public.content_settings` (preventing exposure of unapproved/draft admin contact metadata).
- Introduces sanitized `published_content_settings` projection maintaining fail-closed public contact state (`public_contact_enabled = false` by default).
- Adds founder-only `rpc_admin_get_content()` gated by `msit_is_founder_aal2()`.
- Wired end-to-end across `src/data/repository.ts`, `src/data/realRepository.ts`, `src/data/mockRepository.ts`, and `src/pages/admin/AdminCatalogAndSettingsPages.tsx`.

## 2. Fail-Closed Client & Build Invariants
- **`VITE_DEMO_MODE=false` verified:** Production build excludes demo credential helpers and blocks fallback demo data (`Fail-Closed Production Auth` verified via Chromium E2E on `:3006`).
- **`verify:assets` passed:** Confirmed zero `service_role` tokens, zero private keys, zero source maps, zero `dev-dist/`, and intact official emblem SHA-256.
- **Privacy & Concierge Guardrails:** Prompt injection (`PROMPT_INJECTION`), internal cost/margin probing (`PRIVATE_DATA`), and autonomous order/payment/rate mutations (`AUTONOMOUS_MUTATION`) are deterministically refused and logged for human escalation without touching financial state.

## 3. Live DB Execution Boundary
- Static SQL checks across migrations `0001`–`0018`, Edge Function JWT/CORS rules, and repository error/RLS paths executed and passed inside `npm test` (`141/141`).
- Multi-connection Postgres concurrency (`npm run test:db:concurrency`) and live Edge HTTP tests (`npm run test:edge`) remain `NOT_RUN` due to absence of Docker/Postgres/Supabase CLI in the container.
