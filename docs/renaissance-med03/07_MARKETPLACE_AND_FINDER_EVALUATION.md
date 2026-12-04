# Marketplace & Solution Finder Evaluation (`MED-03`)

## 1. Service Marketplace (`/services` — `src/pages/public/ServicesPage.tsx`)
- **Trusted Filter Parsing:** Wired to `parseMarketplaceFilters`, synchronizing `dept`, `status`, `mode`, `sort`, and `q` query strings cleanly.
- **Complete Status Filter Parity:** Both desktop and mobile filter drawers expose `ALL | ACTIVE | PRE_RELEASE | PILOT_GATE`.
- **Archived Service Exclusion:** Services with `publication === 'ARCHIVED'` are consistently excluded across filter, count, and department views.
- **Bilingual Search & Child-Rate Discovery (`BILINGUAL_SEARCH_SYNONYMS`):** Supports Bangla and English synonyms (e.g., ই-কমার্স, ওয়েবসাইট, চ্যাটবট, এসইও, পিচ ডেক) alongside child `core_rate_options` name/ID matching and relevance-ranked sorting.

## 2. Solution Finder (`src/domain/solutionFinder.ts`, `SolutionFinder.tsx`)
- Preserves canonical department rankings (`GROWTH` -> `G*`, `DOCS` -> `D*`, etc.) and excludes archived services.
- Updated `LEAN` / `GROWTH` budget fit notes to emphasize explicitly that canonical catalog source rates remain `price_minor = null` pending founder quote/approval (zero fabricated BDT sums) and added `FLEXIBLE` timeline note.
- Connects selected recommendation directly to `/quotes/new` via `buildQuoteContextUrl(..., '/quotes/new')`.
