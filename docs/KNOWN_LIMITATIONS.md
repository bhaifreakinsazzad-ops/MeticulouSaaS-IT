# Known Limitations & Environment Blockers — MeticulouSaaS IT (Work Order AG-04)

This document transparently lists every execution boundary, dependency advisory, and intentional product boundary as of Work Order **AG-04**.

---

## 1. Environment & Operational Boundaries

1. **Remote Cloud Database Migration (`supabase db push`)**  
   - Local workstation lacks persistent cloud login credentials (`SUPABASE_ACCESS_TOKEN`) for the remote Supabase project `qovpnxibcdwfqltvbsgq`.
   - In accordance with security-by-design guidelines, tokens must never be passed through AI chat.
   - **Remediation**: The Founder executes `supabase link --project-ref qovpnxibcdwfqltvbsgq` followed by `supabase db push` using their personal developer token. Migrations 0001 through 0011 are strictly forward-only and fully verified in CI.

2. **Vercel Commercial Plan Migration**  
   - The current preview deployment is running under the Hobby team `w9h-engineering`.
   - Vercel Terms of Service prohibit commercial SaaS monetization on Hobby personal accounts.
   - **Remediation**: Select a commercially eligible host. R17 recommends upgrading the existing `w9h-engineering` project to Vercel Pro when affordable; do not transfer to expired `db-x-codex` without verified billing, access, canary and rollback. See `docs/R17_COMMERCIAL_DECISION_PACKAGE.md`.

3. **Founder Staging UAT & Operational Sign-Off**  
   - Mode C automated integration tests verify synthetic end-to-end flows.
   - However, genuine commercial release requires actual human Founder acceptance: registering a founder account, enrolling TOTP MFA (`aal2`), configuring real payment receivers, and testing mobile responsiveness on physical hardware.
   - **Remediation**: A comprehensive 20-step Founder UAT runbook is documented in `docs/AG04_RELEASE_REPORT.md`.

---

## 2. Dependency Security Audit (`bun audit`, Read-Only)

- Audited frozen `bun.lock`:
  - `0` critical, `0` high vulnerabilities.
  - `2` moderate build-time-only transitive advisories inside `vite-plugin-pwa > workbox-build > glob@11.1.0` (`GHSA-3g3m-2fjr-6pw4`) and `minimatch@10.2.6 / 5.1.9` (`GHSA-g3hv-75wg-m249`).
  - Neither package ships to browser distribution bundles (`dist/`); `bun.lock` is intentionally kept frozen to preserve Vite 8 and Workbox compatibility.

---

## 3. Intentional Product & Commercial Boundaries (Project Constitution)

- **Zero Auto-Activated Prices**: All `145` canonical source rate records remain `active = false`, `price_minor = null` (`141 PRE_RELEASE`, `4 PILOT_GATE`) until explicit founder approval.
- **Strictly Approved Payment Rails**: Exactly 5 approved manual payment rails (`bKash`, `Nagad`, `upay`, `Rocket`, and `Pathao Pay Bangla QR`). Any legacy reference or implication of a generic "Bank" rail is rejected.
- **Dedicated Payment QR Validation**: The R17 candidate restricts receiver QR publication to PNG (max 5 MB) with bounded backend decompression and immutable digest registration. Hosted v2 requires a separately authorized candidate deployment before this narrower behavior is live.
- **Manual-First Operations**: No automated payment gateway webhooks, auto-charging card billing, SMS/email marketing blasts, or autonomous AI fulfillment exist in this MVP. Notifications remain in-app only.
- **Future Multi-Model AI & BYOK**: Reserved for authorized future phases; zero unauthorized LLM/AI API expenditure is active.

---

## 4. Technical Performance & Architecture Notes

- **Optimized Frontend Code Splitting**: Main entry chunk is only `79.52 KB` raw (`14.97 KB` gzip) via lazy-loaded non-landing routes (`src/App.tsx`) and Rolldown vendor chunk splitting (`vite.config.ts`). Heavy 3D assets (`vendor-three`: `559.52 KB` raw / `138.61 KB` gzip) load asynchronously only on the home hero scene.
- **Fail-Closed Production Bundle**: `VITE_DEMO_MODE=false` dead-code-eliminates `mockRepository.ts` and `demoFixtures.ts` from production `dist/`, verified by `scripts/verify-assets.ts`.
