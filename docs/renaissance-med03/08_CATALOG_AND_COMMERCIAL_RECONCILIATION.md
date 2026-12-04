# Catalog & Commercial Reconciliation (`MED-03`)

## 1. Canonical Baseline Counts (`npm run import:catalog -- --dry-run`)
| Metric | Verified Count | Constitutional Target | Status |
| :--- | :---: | :---: | :--- |
| Departments | `7` | `7` | MATCH |
| Service Families | `39` | `39` | MATCH |
| Core Rate Options | `67` | `67` | MATCH |
| Compatible Add-ons | `54` | `54` | MATCH |
| Signature Solutions | `14` | `14` | MATCH |
| Managed Plan Families | `9` | `9` | MATCH |
| Managed Plan Tiers | `10` | `10` | MATCH |
| **Unique Canonical Rates** | **`145`** | **`145`** | **MATCH** |
| Active Source Rates | `0` | `0` (`141 PRE_RELEASE`, `4 PILOT_GATE`) | MATCH |
| Non-Null Source Prices | `0` | `0` | MATCH |

## 2. Approval Worksheet Parity
- `docs/COMMERCIAL_APPROVAL_WORKSHEET.csv`: `146` lines (`1` header + `145` item rows), every row marked `PENDING_FOUNDER_APPROVAL` and `DISABLED` with empty proposed prices.
- **External Private Reference Note (`BLOCKED`):** `private/reference-docs/02_CATALOG_FRONTEND_REFERENCE_0c78ff78.json` is not stored in this workspace; `scripts/import-catalog.ts` cleanly fell back to the verified `PUBLIC_CATALOG` DTO (`[INFO] Canonical source file not found... using verified PUBLIC_CATALOG DTO`).
