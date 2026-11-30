# AG-01 Execution Plan — MeticulouSaaS IT

- **Work Order:** AG-01 (Master Directive V5.0)
- **Starting Remote Commit (`origin/main`):** `a6bdc58ed0dd362604d81066c4110f67f9bb48c5` (ahead of CIO-reviewed `4bd1b932f7ca1caf5b0d48c3093b866ee114ff39`)
- **Integration Branch:** `feat/ag01-local-integration-deployment`

## Checkpoints
1. **AG0 — Local & Git Takeover:** Initialize Git in `MeticulouSaaS-IT-main`, reconcile with `origin/main` while preserving `.vercel/` and `.env.local`, branch `feat/ag01-local-integration-deployment`.
2. **AG1 — Knowledge Transfer & Asset Audit:** Verify emblem SHA-256 (`86578265...`) and audit C7 docs, migrations `0001–0009`, and CI workflow.
3. **AG2 — CI Failure Recovery:** Restore executable regression coverage in `supabase/tests/rls_and_ledger_smoke.sql` (`anon` RLS, `insufficient_privilege`, `payment_method_secret_history`, `DUPLICATE_REFERENCE`, `PARTIALLY_REFUNDED`, `UNDERFUNDED_REVIEW`, `rpc_admin_reconcile_subscription_entitlement`) and fix static `import.meta.env` reading in `src/data/supabaseClient.ts`.
4. **AG3–AG7 — Integration & CI Hardening:** Harden `scripts/db-concurrency-test.ts` (disposable-DB guard, `payment_method_configs` & `destination_instructions_*` schema fixes) and replace fixed `sleep` calls in `.github/workflows/ci.yml` with readiness loops.
5. **AG8 — Browser, Responsive, Localization & PWA Verification:** Verify `VITE_DEMO_MODE=false` production preview in Chromium across `1440x900` and `390x844`, dark/light theme, `bn`/`en` toggle, `/services`, `/login`, `/checkout`, and `/manifest.webmanifest`.
6. **AG9–AG10 — Vercel & GitHub CI:** Add `vercel.json` (SPA rewrites, cache headers, strict CSP/security headers), inspect Vercel team/plan commercial eligibility, push `feat/ag01-local-integration-deployment`, and verify live GitHub Actions CI.
7. **AG11 — Handover Documentation:** Author `AGENTS.md`, `.env.example`, `.gitignore`, and `docs/AG01_*` + operational guides.
