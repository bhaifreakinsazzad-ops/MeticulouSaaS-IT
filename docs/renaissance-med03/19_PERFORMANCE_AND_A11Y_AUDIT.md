# Performance & Accessibility Audit (`MED-03`)

## 1. Automated Chromium Paint & Accessibility Telemetry (`e2e-verify.ts`)
| Build Mode | First Contentful Paint (`FCP`) | `DOMContentLoaded` | `Load` | Missing `img[alt]` | Landmarks (`main#main-content`, `nav`, `h1`) | Focusables |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| Production (`VITE_DEMO_MODE=false`) | `896ms` | `206ms` | `206ms` | `0` | Present | `78` |
| Demo (`VITE_DEMO_MODE=true`) | `1336ms` | `651ms` | `654ms` | `0` | Present | `79` |

## 2. Production Bundle Modularity (`VITE_DEMO_MODE=false npm run build`)
- Built cleanly in `903ms` with route-level code splitting across marketplace, customer workspace, founder admin, motion, and 3D orbital chunks (`dist/sw.js` precaching `45` entries).
- Accessibility attributes verified: semantic `<main id="main-content">`, `<nav>`, `<h1>` landmarks, keyboard-focusable controls (`>= 78`), non-zero ARIA labels on theme/concierge/filter controls, and `0` missing `alt` attributes.
