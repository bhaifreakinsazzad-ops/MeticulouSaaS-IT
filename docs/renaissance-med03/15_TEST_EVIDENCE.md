# Test Evidence (`MED-03`)

All commands below were executed against the final codebase (`MED-03`):

| Gate / Command | Result | Exact Empirical Output |
| :--- | :---: | :--- |
| `npm run typecheck` | PASS | `0` TypeScript errors (`tsc --noEmit`) |
| `compile_applet` & `lint_applet` | PASS | Build succeeded + `tsc --noEmit` clean |
| `npm test` | PASS | **`141 / 141` passed (`0` failed)** across domain, pricing, onboarding (`onboarding.test.ts`), commercial context (`commercialContext.test.ts`), concierge (`concierge.test.ts` — `68` tests), analytics (`analytics.test.ts`), solution finder, SQL migration checks (`0001`–`0018`), and repository suites |
| `npm run import:catalog -- --dry-run` | PASS | Verified `7` depts, `39` services, `67` core, `54` add-ons, `14` solutions, `10` plans (`9` families), `145` unique rates, `0` active, `0` non-null (`PUBLIC_CATALOG` DTO fallback logged honestly) |
| `VITE_DEMO_MODE=false npm run build` | PASS | Built in `903ms`; PWA generated `dist/sw.js` & `dist/manifest.webmanifest` |
| `VITE_DEMO_MODE=false npm run verify:assets` | PASS | Emblem SHA-256 verified (`86578265...`); `dev-dist/` absent; zero secret/demo leaks in `dist/` |
| `BASE_URL=http://127.0.0.1:3005 npm run test:e2e` (`VITE_DEMO_MODE=true`) | PASS | **`16 / 16` checks passed**, `0` unexpected console errors |
| `BASE_URL=http://127.0.0.1:3006 npm run test:e2e` (`VITE_DEMO_MODE=false`) | PASS | **`13 / 13` checks passed** (includes `Fail-Closed Production Auth`), `0` unexpected console errors |
| Responsive MED-03 visual audit (`320x568`, `360x800`, `1440x900` dark/light BN/EN) | PASS | `0px` horizontal overflow across all tested screens |
| `npm run test:db:concurrency` / `npm run test:edge` | `NOT_RUN` | No Docker / local PostgreSQL / Supabase CLI / hosted staging secrets in sandbox |
