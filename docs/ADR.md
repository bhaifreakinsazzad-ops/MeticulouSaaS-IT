# Architecture Decision Records (ADR) — MeticulouSaaS IT

## ADR-001: Repository Boundary & Compile-Time Demo Isolation
- **Decision**: Route all data queries and mutations through `IRepository` (`src/data/repository.ts`), dynamically importing `MockRepository` inside `AppContext.tsx` ONLY when `IS_DEMO_ENABLED` statically evaluates true (`VITE_DEMO_MODE === 'true'` or `DEV && VITE_DEMO_MODE !== 'false'`). Production builds (`VITE_DEMO_MODE=false`) always bind `RealRepository` and dead-code-eliminate `mockRepository.ts` and `demoFixtures.ts` from `dist/`.
- **Rationale**: Eliminates demo accounts, synthetic money, and test fixtures from production bundles (`NG03`, `NG20`).

## ADR-002: Static Hosting + Supabase PostgreSQL/Auth/Storage/Edge Functions (Zero New Paid Infra)
- **Decision**: Pair the existing Vite React SPA on static hosting with Supabase PostgreSQL (RLS + `SECURITY DEFINER` transactional RPCs), Supabase Auth (Email/Password + TOTP MFA `aal2`), private Storage bucket (`msit-private`), and two focused Deno Edge Functions (`catalog-import`, `private-file-access`).
- **Rationale**: Preserves zero-cost-first infrastructure (`BE-01A`), avoids running separate Node microservices, enforces financial atomicity inside Postgres transactions, and keeps `SERVICE_ROLE_KEY` exclusively server-side.

## ADR-003: Sanitized Public Catalog & Server-Authoritative Integer Poisha Pricing
- **Decision**: Keep `src/data/catalog.public.ts` strictly free of internal sheet/row/margin/candidate metadata, preserving `7` departments, `39` services, `67` core rates, `54` add-ons, `14` solutions, and `10` tiers across `9` plan families (`145` unique rows; `141` `PRE_RELEASE`, `4` `PILOT_GATE`), all `active: false` and `price_minor: null`. All money uses integer poisha (`BIGINT` in SQL, safe integer validation + decimal `parseDecimalBDTToMinor` in TS). Authoritative checkout strips client-supplied discounts, external costs, and taxes and validates `price_version`, `parent_id`, `addon_compatibility`, and `K01`/`W03-LAUNCHSITE` alias exclusivity server-side inside `rpc_create_order`.
- **Rationale**: Prevents floating-point drift, client price tampering, and candidate margin leaks (`NG08–NG11`).

## ADR-004: Unmodified Emblem & Separated Motion Layers
- **Decision**: Keep `MSIT-LOGO-001` unmodified at `/public/brand/MeticulousSaaS__Infinity_Globe_Emblem_86578265.png` (`SHA-256: 865782657a4a444ad90a9827aed36daa0103a721308123c8c5bee47ea1db0862`) inside `#000000` square containers with `>= 5%` padding. Keep Three.js lazy-loaded with `IntersectionObserver` pausing and reduced-motion SVG fallback; reserve Anime.js v4 for brand/SVG reveals and `motion/react` for layout transitions. Lazy-load `/app/*` and `/admin/*` pages via `React.lazy`.
- **Rationale**: Preserves visual craft and brand compliance while shrinking initial public bundle size (`NG02`, `NG22`).

## ADR-005: Strict No-Private-Cache PWA & SPA Routing Boundary
- **Decision**: Precache only public app shell assets via `vite-plugin-pwa`; enforce `NetworkOnly` runtime caching for `/api/`, `/app`, `/admin`, `/checkout`, `/cart`, `/auth`, `https://*.supabase.co`, `/rest/v1/`, `/auth/v1/`, `/storage/v1/`, `/functions/v1/`, and `/private/`; clear local scoped state on sign-out and block offline order/payment/upload mutations.
- **Rationale**: Prevents stale cross-tenant financial/delivery caching across account switches and ensures reliable offline degradation (`NG21`).

## ADR-006: Manual-First Payment Ledger & Founder AAL2 Verification
- **Decision**: Disable all 5 payment rails (`bkash`, `nagad`, `upay`, `rocket`, `pathao_pay_qr`) by default (`enabled = false`); isolate private receiver details in `payment_method_secrets` (founder AAL2 only). Payment verification (`rpc_admin_verify_payment`) requires `msit_is_founder_aal2()`, locks payment & order `FOR UPDATE`, enforces `(method_id, reference_normalized)` uniqueness on `VERIFIED` entries, records immutable `verified_ledger_entries`, and issues at most one `receipts` row (`VERIFIED_PAYMENT_RECEIPT` in production vs `DEMO_NON_LEGAL_RECEIPT` in demo).
- **Rationale**: Guarantees idempotency, prevents double-spending or premature receipt issuance, and enforces manual accounting rigor (`NG13–NG15`).
