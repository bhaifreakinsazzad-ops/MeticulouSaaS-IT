# Founder Daily Operations Guide — MeticulouSaaS IT

This operational manual describes how the single **Founder Super Admin** (`aal2` MFA) runs MeticulouSaaS IT safely day-to-day using the manual-first commercial engine.

---

## 1. Daily Morning Routine (5 Minutes)
1. Sign in at `/login` and confirm TOTP **AAL2 MFA** is active.
2. Open `/admin` (**Founder Command Center**) and review the 4 action queues:
   - **Pending Payment Verifications**: Manual BDT submissions awaiting bank/MFS cross-check.
   - **Open Quote Requests**: Custom/from-rate briefs needing a scoped BDT offer.
   - **Active Orders & Deliveries**: Confirmed orders awaiting work or new delivery versions.
   - **Subscriptions & Entitlements**: Paid cycles awaiting activation and any `UNDERFUNDED_REVIEW` flags.
3. Review the truthful revenue split:
   - **Gross Verified Receipts** = Sum of all `CREDIT_VERIFIED` ledger entries.
   - **Recorded Refunds** = Sum of all `DEBIT_REFUND` ledger entries.
   - **Net Verified Receipts** = `Gross - Refunds` (never conflated with pending/unverified claims).

---

## 2. Verifying or Rejecting Manual BDT Payments (`/admin/payments`)
1. Open your real bKash / Nagad / Rocket / Upay / Pathao Pay merchant statement outside the app.
2. Match **exact TrxID / Reference** AND **exact BDT amount received** against the customer's submission.
3. If a receipt proof image/PDF was attached, click **Download Proof** (issues a 120-second signed URL logged to `audit_events`).
4. **To Approve (Verify)**:
   - Enter the **exact BDT amount actually received** (even if it differs from what the customer claimed).
   - Add an internal verification note, check the confirmation box, and click **Verify & Issue Receipt**.
   - The database automatically locks `(method_id, reference_normalized)` permanently in `verified_payment_references`, writes an immutable `CREDIT_VERIFIED` ledger entry, issues a single numbered receipt, and transitions the order to `CONFIRMED` once `balance_due_minor = 0` (or keeps it `AWAITING_PAYMENT` if partial).
5. **To Reject**:
   - Click **Reject** and enter a clear reason (e.g., `"TrxID not found in merchant statement"`). The customer receives an in-app notification and can submit a corrected reference.

---

## 3. Recording Partial or Full Refunds (`/admin/payments`)
1. Process the actual BDT refund in your payment provider first and note the external refund reference (e.g., `RF-2026-001`).
2. In `/admin/payments`, locate the `VERIFIED` or `PARTIALLY_REFUNDED` payment row.
3. Enter the **refund amount** (up to remaining un-refunded verified amount), reason, and external refund reference, tick the confirmation box, and submit.
4. What happens automatically:
   - Appends a `DEBIT_REFUND` entry to `verified_ledger_entries` and records a `refund_records` row.
   - Moves payment to `PARTIALLY_REFUNDED` (or `REFUNDED` when fully refunded).
   - **Never unlocks** the original TrxID in `verified_payment_references` (blocks replay fraud).
   - Recomputes `orders.balance_due_minor`; if balance due returns on a `CONFIRMED` order, moves it to `AWAITING_PAYMENT` without auto-cancelling.
   - If the refunded order funded a subscription billing cycle:
     - Any unactivated `PAID_READY` cycle reverts to `PENDING_PAYMENT`.
     - Any already-`ACTIVE` subscription is flagged **`UNDERFUNDED_REVIEW`** for your explicit decision.

---

## 4. Reconciling `UNDERFUNDED_REVIEW` Subscriptions (`/admin/subscriptions`)
Whenever a partial/full refund creates a shortfall on an active `FIXED_30_DAYS` subscription:
1. Open `/admin/subscriptions` and filter/locate rows flagged **`UNDERFUNDED_REVIEW`**.
2. Choose one explicit founder action (every action requires a reason and is written to `audit_events`):
   - **Approve Exception (`APPROVE_EXCEPTION`)**: Keep service active during a grace period while the customer settles the balance.
   - **Suspend Access (`SUSPEND_ACCESS`)**: Pause entitlement until the balance is repaid.
   - **Cancel Subscription (`CANCEL_SUBSCRIPTION`)**: Permanently terminate the subscription (terminal; cannot be reactivated).
   - **Restore Active (`RESTORE_ACTIVE`)**: Return a suspended/exception subscription to `ACTIVE` after shortfall settlement.

---

## 5. Fulfilling Orders & Publishing Deliveries (`/admin/orders`, `/admin/deliveries`)
1. Confirm the order has `balance_due_minor = 0` (`CONFIRMED`) before starting paid fulfillment.
2. Move order state `CONFIRMED -> IN_PROGRESS` with a brief status note.
3. Upload the deliverable file (ZIP/PDF/PNG/JPG/WEBP — never SVG/HTML/executables) to private storage and publish the delivery version (`v1.0`, `v1.1`, etc.).
   - Republishing automatically marks prior pending delivery versions as **`superseded`** so customers can only approve or request revisions on the active version.
   - Customer revisions are strictly bounded by `revision_allowance` (`1` included by default).

---

## 6. Managing Quotes (`/admin/orders`)
1. For `from`-rate or custom-scope quote requests, review the customer brief and issue a BDT offer (`offer_version` increments automatically on re-offer; expiry defaults to 7 days).
2. Customers must explicitly check the policy acceptance checkbox matching the active `policy_version` and current `offer_version` to convert the quote into a payable order.

---

## 7. Updating Prices & Rotating Payment Receivers Safely
- **Prices (`/admin/prices`)**: Browse all 4 kinds (`CORE`, `ADDON`, `SOLUTION`, `PLAN_TIER`). Draft prices are loaded securely via `adminListCatalogDrafts()`, preserving draft rates for Founder inspection and editing while keeping them strictly sealed from guests and public contexts. Every update generates a unique monotonic `price_version` (`rate_version_seq`) so stale customer carts are prompted to refresh before checkout.
- **Payment Receivers (`/admin/settings`)**:
  - The approved 5 manual rails (`bKash`, `Nagad`, `upay`, `Rocket`, and `Pathao Pay Bangla QR`) enforce provider-appropriate validation (11-digit BD mobile wallet / structured merchant code for MFS, or uploaded `payment-qr/` image).
  - Receiver QR uploads accept PNG only (max 5 MB) and require bounded backend decoding, immutable digest registration, collision-resistant keys and explicit method binding. Proof uploads use a separate validator.
  - Every change appends an immutable snapshot to `payment_method_secret_history` and logs to `audit_events`.
  - Customers only see full receiver instructions on their own unpaid orders via `rpc_get_order_payment_instructions(order_id)`.

---

## 8. Support Tickets & Audit Trail (`/admin/orders`, `/admin/audit`)
- Reply to customer support tickets directly from the Founder Support Inbox (customers receive an in-app notification).
- Review `/admin/audit` weekly to verify all financial, catalog, delivery, subscription, and receiver mutations match your authorized actions.
