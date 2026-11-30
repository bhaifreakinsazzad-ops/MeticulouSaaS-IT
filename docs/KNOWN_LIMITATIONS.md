# Known Limitations & Environment Blockers — MeticulouSaaS IT (C7)

This document transparently lists every execution boundary, dependency advisory, and intentional product boundary as of Work Order **C7**.

## 1. Execution Environment Blockers (Not Code Defects — Keep Classification at HOLD Until Cleared in CI/Staging)
1. **PostgreSQL (`psql`/`postgres`), Supabase CLI, Docker & Deno Absent in Workspace Container**  
   - Live execution of `supabase start`, `supabase db reset` (`0001`–`0009`), upgrade path `0001–0005 -> 0006–0009`, `rls_and_ledger_smoke.sql`, `scripts/db-concurrency-test.ts`, and `scripts/edge-runtime-test.ts` is **`BLOCKED`** inside this container.
   - **Remediation**: Every one of those steps is authored, statically verified (`26/26` tests), and wired into `.github/workflows/ci.yml` (`db-integration` job) and `docs/FOUNDER_SETUP_GUIDE.md` for immediate execution on GitHub Actions / Staging.
2. **Live Staging Supabase Credentials Absent**  
   - Mode C real integration browser E2E (`scripts/e2e-integration.ts`) strictly requires `VITE_DEMO_MODE=false` + live Supabase staging credentials and refuses to fall back to `MockRepository` (`BLOCKED` until founder provisions Staging).
3. **Git Repository Metadata (`.git`) Absent in Workspace Container**  
   - Branch creation (`feat/c7-live-integration-hardening`), commit diffs against `3d58228df8375f0c7addea8a0d8285af925ae56f`, and pushing to trigger GitHub Actions CI are **`BLOCKED`** inside this container.

## 2. Dependency Security Audit (`bun audit`, Read-Only)
- Executed `bun audit` (`v1.4.4`) against frozen `bun.lock`:
  - `0` critical, `0` high vulnerabilities.
  - `2` moderate **build-time-only** transitive advisories inside `vite-plugin-pwa > workbox-build > glob@11.1.0` (`GHSA-3g3m-2fjr-6pw4`) and `minimatch@10.2.6 / 5.1.9` (`GHSA-g3hv-75wg-m249`).
  - Neither package ships to the browser bundle (`dist/`); `bun.lock` was intentionally kept frozen to avoid breaking Workbox / Vite 8 compatibility. Monitor upstream `vite-plugin-pwa` release for clean patch.

## 3. Intentional Product & Commercial Boundaries (Constitution)
- **Zero Auto-Activated Prices**: All `145` canonical source rate records remain `active = false`, `price_minor = null` (`141 PRE_RELEASE`, `4 PILOT_GATE`) until explicit founder approval.
- **Disabled Payment Rails**: All 5 manual payment channels remain disabled with zero real merchant numbers until configured under Founder AAL2 with explicit terms confirmation and provider-format validation.
- **Manual-First Operations**: No automated payment gateway webhooks, auto-charging card billing, SMS/email marketing blasts, or autonomous AI fulfillment exist in this MVP. Notifications remain in-app only.
- **Future Multi-Model AI & BYOK**: Reserved for authorized future phases; zero unauthorized LLM/AI API expenditure is active.

## 4. Technical & Performance Notes
- **Frontend Code Splitting Improved in C7**: Main entry chunk `dist/assets/index-*.js` was reduced from `1,230 KB` raw (`323 KB` gzip) to **`79.52 KB` raw (`14.97 KB` gzip)** via lazy-loaded non-landing routes (`src/App.tsx`) and Rolldown vendor chunk splitting (`vite.config.ts`). `vendor-three` (`559.52 KB` raw / `138.61 KB` gzip) loads asynchronously only via `HeroOrbitalScene`.
- **Demo Isolation**: `VITE_DEMO_MODE=false` dead-code-eliminates `mockRepository.ts` and `demoFixtures.ts` from production `dist/`, verified by `scripts/verify-assets.ts`.
