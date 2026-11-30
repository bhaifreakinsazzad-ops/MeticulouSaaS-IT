# MeticulouSaaS IT — Frontend Application (FE-01)

**Release Status:** `FRONTEND DEMO / BACKEND INTEGRATION PENDING`  
**Tagline:** *Every Digital Need. One Intelligent Solution.* · **Signature:** *Powered by Synthetic Intelligence*

## Overview
Bilingual (`bn` primary + `en` toggle) progressive web application implementing the MeticulouSaaS IT Neo-Renaissance Futurism design system, 7-department / 39-service marketplace, interactive configurator, LaunchSite local brand preview, cart & manual payment demo checkout, isolated customer workspace, and single-founder admin console.

### Motion & 3D Architecture
- **Three.js**: Lazy-loaded orbital light and neural thread hero field (`src/components/motion/HeroOrbitalScene.tsx`) with `RoomEnvironment`, software-WebGL frame pacing, `IntersectionObserver` pausing, reduced-motion SVG fallback, and full WebGL resource disposal.
- **Anime.js v4.5.0**: Unmodified official emblem reveal (`src/components/brand/OfficialLogoTile.tsx`) and SVG stroke choreography (`src/components/motion/AnimeChoreography.tsx`).
- **Motion.dev (`motion/react`)**: Global `MotionConfig reducedMotion="user"` with compositor-only page, card, and step transitions (`src/components/ui/MotionPrimitives.tsx`).

### Commercial & Security Boundaries
- All **145 canonical source rate rows** (`67` core + `54` add-ons + `14` solutions + `10` plans) remain `active: false` and `price_minor: null` (`PRE_RELEASE` / `PILOT_GATE`).
- Zero internal workbook sheet/row metadata (`source_sheet`, `source_row`, candidate prices) is bundled in `dist/`.
- Checkout, customer workspace, and founder console use clearly labeled `DEMO-` synthetic fixtures and `MockRepository` in development or when `VITE_DEMO_MODE=true`. Production builds without `VITE_DEMO_MODE=true` fail closed via `RealRepository` (`NOT_CONFIGURED`).
- Manual payment flows (`bKash`, `Nagad`, `upay`, `Rocket`, `Pathao Pay Bangla QR`) contain zero real wallet numbers, zero PIN/OTP fields, and a non-scannable SVG demo QR placeholder.

## Setup, Commands & Verification

```bash
# Install dependencies
npm install

# Run development server (port 3000)
npm run dev

# Run pure domain & repository unit tests
npx tsx --test src/domain/pricing.test.ts src/domain/catalog.test.ts src/data/mockRepository.test.ts

# Typecheck / lint & production build
npm run lint
npm run build
```

### PWA Notes
- Configured via `vite-plugin-pwa` (`src` static shell precache, `NetworkOnly` for `/api/`, `/app`, `/admin`, `/checkout`, `/cart`, `/auth`, and `/assets/aistudio/*.{md,json,pdf}`).
- Icons (`192x192`, `512x512`, maskable `512x512`, `180x180` apple-touch-icon) are generated proportionally from the unmodified `MSIT-LOGO-001` emblem on `#000000`.

## Further Documentation
- `docs/ADR.md` — Architecture & design decisions
- `docs/API_CONTRACT.md` — Typed `IRepository` contracts, DTOs, error codes, and state machines
- `docs/BACKEND_HANDOFF.md` — Supabase Postgres/Auth/RLS integration guide and `AC01–AC20` / `FE01–FE10` matrix
