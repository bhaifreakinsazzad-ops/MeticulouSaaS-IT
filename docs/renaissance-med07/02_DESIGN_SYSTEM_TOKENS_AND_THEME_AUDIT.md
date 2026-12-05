# MED-07 · 02 — Design System, Tokens & Theme Audit

**Final Classification:** `FRONTEND VERIFIED — BACKEND INTEGRATION PENDING`

---

## 1. Dual-Theme Token Architecture (`src/index.css`)
- **Ivory Light (`:root`):** High-contrast obsidian ink (`#101114`) on warm ivory surfaces (`#F6F2E8`, `#FFFDF8`, `#ECE5D5`) with WCAG AA semantic variables (`--semantic-emerald: #15803D`, `--semantic-amber: #9A5B06`, `--semantic-rose: #BE123C`, `--semantic-blue: #1D4ED8`, `--accent-gold: #8A6520`, `--accent-primary: #1E4ED0`).
- **Obsidian Dark (`.dark`):** Luminous ivory ink (`#F6F2E8`) on obsidian surfaces (`#0D0F13`, `#15181F`, `#1B1F28`) with luminous AA semantic variables (`--semantic-emerald: #34D399`, `--semantic-amber: #FBBF24`, `--semantic-rose: #FB7185`, `--semantic-blue: #60A5FA`, `--accent-gold: #D4B26E`).

---

## 2. Token Cleanup & Contrast Remediation
Eliminated hardcoded hex colors and dark-only Tailwind utilities across interactive UI surfaces:
- `src/App.tsx`: `GuestCartMergePrompt` migrated from `#C6A66D` / `#2459E0` to `var(--border-gold)`, `var(--semantic-amber-bg)`, `var(--accent-primary)`.
- `src/components/ui/PWAInstallButton.tsx` & `src/components/discovery/SolutionFinder.tsx`: migrated `#FFFDF8`, `#17191E`, `#434752`, `#D7D9E0`, `#C6A66D`, `#2459E0` to semantic tokens.
- `src/pages/admin/AdminCatalogAndSettingsPages.tsx` & `AdminOperationsPages.tsx`: replaced `text-emerald-400`, `text-amber-200`, `text-amber-100/90`, `border-amber-500/40`, `bg-amber-500/10`, `#C6A66D`, `#2459E0` with semantic CSS custom properties so Founder Console remains readable in Ivory Light mode.
- `src/components/ui/ConfirmDialog.tsx`, `OfflineBanner.tsx`, and `PaymentSubmissionPage.tsx`: migrated danger/warning confirm buttons, offline status banner, and Pathao QR box to CSS tokens.
- `src/components/brand/OfficialLogoTile.tsx`: intentionally preserves `#000000` tile backdrop matching the unmodified official black emblem (`86578265...db0862`).
