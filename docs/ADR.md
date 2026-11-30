# Architecture Decision Records (ADR) — MeticulouSaaS IT Frontend

## ADR-001: Repository Boundary & Fail-Closed Production Default
- **Decision**: Route all data mutations and queries through `IRepository` (`src/data/repository.ts`), selecting `MockRepository` only when `import.meta.env.DEV || import.meta.env.VITE_DEMO_MODE === 'true'`. Otherwise select `RealRepository`, which returns `NOT_CONFIGURED`.
- **Rationale**: Prevents accidental launch of synthetic pricing or unauthenticated demo queues in production builds (`FE10`).

## ADR-002: Sanitized Public Catalog & Integer Poisha Pricing
- **Decision**: Generated `src/data/catalog.public.ts` stripping internal sheet/row/formula metadata, keeping all 145 source rate rows `active: false` and `price_minor: null`. All BDT amounts use integer poisha (`1 BDT = 100 poisha`) inside pure functions (`src/domain/pricing.ts`).
- **Rationale**: Guarantees `AC01–AC06` and prevents floating-point rounding drift or source-book leaks into client bundles.

## ADR-003: Unmodified Emblem & Motion Layer Separation
- **Decision**: Keep `MSIT-LOGO-001` strictly unmodified inside `#000000` square with `>= 5%` internal padding (`OfficialLogoTile.tsx`). Keep Three.js lazy-loaded with software-GL throttling, `IntersectionObserver` pausing, and no CSS `backdrop-filter` over the WebGL canvas; reserve Anime.js v4 for SVG path/brand reveals and `motion/react` for UI layout transitions.
- **Rationale**: Protects brand integrity and ensures crisp 60fps/smooth rendering across hardware and SwiftShader environments.

## ADR-004: Static-Only PWA Caching
- **Decision**: Precache only app shell assets; set Workbox `NetworkOnly` for `/api/`, `/app`, `/admin`, `/checkout`, `/cart`, `/auth`, and `/assets/aistudio/`, and clear session/private caches on sign-out.
- **Rationale**: Guarantees `FE07`/`AC16` tenant isolation and prevents stale private/financial data across account switches.
