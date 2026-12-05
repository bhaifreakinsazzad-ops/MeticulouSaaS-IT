# Responsive Viewport QA (`MED-03`)

## Viewport Matrix Results (Headless Chromium via `playwright-cli`)

| Viewport | Route(s) Tested | Horizontal Overflow (`scrollWidth - innerWidth`) | Outcome |
| :--- | :--- | :---: | :--- |
| `320 x 568` (Ultra-Small Mobile) | `/`, `/services` | `0px` | PASS |
| `360 x 800` (Mobile) | `/`, `/services`, `/quotes/new?service=W03&rate=W03-LAUNCHSITE` | `0px` | PASS |
| `390 x 844` (Mobile) | `/` | `0px` | PASS |
| `768 x 1024` (Tablet) | `/` | `0px` | PASS |
| `1440 x 900` (Desktop Dark & Light) | `/`, `/services`, `/services/w03-...`, `/solutions`, `/plans`, `/search`, `/quotes/new`, `/app/*`, `/admin/*` | `0px` | PASS |

All tested breakpoints verified `0px` horizontal overflow across both `en` and `bn` locales, and clean stacking of filter drawers, commerce cards, sidebar shells, and floating Concierge controls.
