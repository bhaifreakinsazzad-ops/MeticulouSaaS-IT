# Customer Journey & Self-Service Onboarding Specification (`MED-02`)

## 1. End-to-End Autonomous Customer Journey

```text
[1. Public Discovery] ──► / (Hero + SolutionFinder + Featured Solutions)
        │               ├──► /services?status=&mode=&sort= (URL-filtered Catalog + 3-way Comparison)
        │               └──► /solutions (Signature Bundles linking canonical /quotes/new?service=&solution=)
        ▼
[2. Configuration]    ──► /services/:slug (Core Rates, Compatible Add-ons, ZDB Bundle Notice)
        │               ├──► Direct eligible rate → Cart → /checkout (AWAITING_PAYMENT order)
        │               └──► Quote/Pre-release rate → /quotes/new?service=&solution=&rate=
        ▼
[3. Auth Continuity]  ──► /login?redirect=... ◄──► /register?redirect=...
        │               └── Guest cart & `GUEST_QUOTE_DRAFT_KEY` (30-min TTL) preserved until submit/clear
        ▼
[4. Payment & Proof]  ──► /checkout/:orderId/payment (Manual receiver rules, TrxID + private proof upload)
        │               └── Order awaits founder AAL2 verification in /admin/payments
        ▼
[5. Client Business OS] ► /app (WorkspaceOverview: Next Required Action + Honest Status Checklist)
                        └──► /app/orders/:id (Published deliverable download, Accept Completion or Request Revision)
```

---

## 2. Deterministic Onboarding & Readiness Engine (`src/domain/onboarding.ts`)

### Inputs & Scope Rules
- Evaluates `session`, `businessProfile`, `brandAssets`, `products`, `orders`, `payments`, `subscriptions`, `deliveries`, and `supportThreads`.
- **Cancelled Order Exclusion:** Orders in `CANCELLED` state are excluded from brief, deposit, delivery, and commercial-scope evaluation so stale cancelled quotes never falsely drive onboarding steps.
- **Department / Rate-Track Scoping:**
  - `brandRequirementsScope` & `catalogRequirementsScope` distinguish `REQUIRED` vs `OPTIONAL` based on active orders' rate/department codes (`W03` E-commerce / catalog commerce requires product/SKU inputs; pure strategy/advisory/audit engagements such as `S01` or documentation `D*` mark SKU inputs `OPTIONAL` unless no structured codes exist and text specifies a storefront).
- **Partial-Deposit Awareness:**
  - Orders with partial verified receipts keep `payment_status` as `PARTIALLY_PAID` / open balance surfaced cleanly without marking financial readiness settled until full verified settlement or delivery gate conditions are met.

### Honest Status Model (Zero Fake Percentages)
Every checklist step renders an explicit state badge rather than a speculative progress bar percentage:
- `COMPLETED`
- `ACTION_REQUIRED`
- `WAITING_FOR_REVIEW`
- `BLOCKED`
- `OPTIONAL`

The hero readiness block elevates one **`nextAction`** (`NextActionRecommendation`) paired with optional **`secondaryActions`** (such as unread support replies or pending asset uploads) and **`perEngagement`** summaries per active order.

---

## 3. Workspace Session Isolation & Failure Recovery
Across `WorkspaceOverview.tsx`, `CustomerOrders.tsx`, `BusinessAssetsProducts.tsx`, `WorkspaceOpsPages.tsx`, and `OrderDetail.tsx`:
- Account/session switches clear cached prior-customer state immediately before fetching new data.
- Async sequence guards (`requestSeqRef`) discard out-of-order responses from unmounted or superseded user sessions.
- Failed repository fetches render `<ErrorView action={<button onClick={retry}>Retry</button>} />` cleanly without silent blank panels.
