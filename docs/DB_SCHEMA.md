# Database Schema & Transactional Contract (`supabase/migrations/`)

## Migration Inventory (Strictly Forward-Only)
1. `0001_core_identity_and_businesses.sql`
2. `0002_catalog_versioning_and_imports.sql`
3. `0003_commerce_ledger_and_subscriptions.sql`
4. `0004_fulfillment_support_audit_storage.sql`
5. `0005_rpc_transactions.sql`
6. `0006_commerce_financial_hardening.sql` *(C6)*
7. `0007_rls_privileges_and_storage_hardening.sql` *(C6)*

## Logical Entity Summary (38 RLS-Enabled Tables + 3 Public/Authorized Views)

### Identity & Workspace (`0001`)
- `public.profiles`, `public.founder_roles` (`uq_single_active_founder_admin`), `public.businesses` (`owner_id UNIQUE`), `public.business_products`, `public.business_assets`.

### Catalog & Pricing Governance (`0002`, hardened in `0006` & `0007`)
- `public.departments`, `public.service_families`, `public.rate_options` (`chk_active_requires_approved_price`), `public.rate_candidate_prices`, `public.addon_compatibility`, `public.solution_components`, `public.rate_versions`, `public.staging_import_batches`, `public.staging_import_rows`, `public.catalog_publication_events`.
- **Monotonic Price Versioning (`0006`)**: `public.rate_version_seq` guarantees collision-free `price_version` strings even within the same millisecond.
- **Sealed Draft Pricing (`0007`)**: Direct `SELECT` on `public.rate_options` is restricted strictly to `msit_is_founder_aal2()`. Public and customer queries read `public.rate_options_public_view` (`security_invoker = false`), which masks `price_minor` to `NULL` unless `active = true AND source_release_status = 'APPROVED'`.

### Commerce, Ledger, Refunds & Subscriptions (`0003`, hardened in `0006`)
- `public.policy_versions`, `public.content_settings`, `public.content_settings_public_view`.
- `public.payment_method_configs` (all 5 rails disabled by default) + `public.payment_method_secrets` (extended in `0006` with `account_type`, `destination_account`, `qr_object_key`, `founder_terms_confirmed`, `founder_confirmed_at_utc`).
- `public.idempotency_records` *(C6)*: Actor+operation-scoped idempotency ledger with `payload_sha256` conflict detection.
- `public.verified_payment_references` *(C6)*: Append-only permanent lock on `(method_id, reference_normalized)` normalized via `msit_normalize_payment_reference(raw, method_id)` — never cleared on refund.
- `public.quotes` (extended with `offer_version`, `accepted_snapshot_json`, `policy_version`, `policy_accepted_at_utc`, `accepted_order_id`).
- `public.orders` (extended with `overpayment_minor`, `refunded_total_minor`), `public.order_lines`, `public.order_events`.
- `public.payment_submissions` (supports `SUBMITTED`, `UNDER_REVIEW`, `VERIFIED`, `PARTIALLY_REFUNDED`, `REJECTED`, `REFUNDED`, plus `verified_amount_minor`, `refunded_amount_minor`).
- `public.refund_records` *(C6)*: Detailed partial/full refund log referencing `payment_submissions` and optional external `refund_reference`.
- `public.verified_ledger_entries` (append-only `CREDIT_VERIFIED` / `DEBIT_REFUND`), `public.receipts`.
- `public.subscriptions` (`billing_policy = 'FIXED_30_DAYS'`) + `public.subscription_billing_cycles` *(C6)* (1-to-1 `linked_order_id` cycle tracking `PENDING_PAYMENT -> PAID_READY -> ACTIVE -> COMPLETED | CANCELLED`) + `public.renewal_requests`.

### Fulfillment, Support, Notifications, Audit & Storage (`0004`, hardened in `0006` & `0007`)
- `public.delivery_versions` (extended with `superseded boolean NOT NULL DEFAULT false`), `public.file_objects` (supports `PAYMENT_QR`), `public.support_threads`, `public.support_messages`.
- `public.notifications` (column-level `GRANT UPDATE (read_at_utc)` + `trg_msit_guard_notification_update` trigger).
- `public.audit_events` (founder AAL2 read-only).
- **Immutability Triggers (`0007`)**: `msit_prevent_immutable_mutation()` blocks `UPDATE`/`DELETE` on `verified_ledger_entries`, `receipts`, `audit_events`, `verified_payment_references`, and `rate_versions`.
- **Private Storage (`msit-private`)**: `storage_owner_insert`, `storage_owner_or_founder_read`, and `storage_owner_delete_own_orphan` (prevents deleting submitted payment proofs or published deliveries).

## Hardened Transactional RPC Catalog (`0006` & `0007` least-privilege grants)
All `SECURITY DEFINER` RPCs explicitly revoke `PUBLIC`/`anon` privileges and grant `EXECUTE` only to `authenticated`:
`rpc_create_order`, `rpc_admin_offer_quote`, `rpc_accept_quote`, `rpc_submit_payment`, `rpc_admin_verify_payment`, `rpc_admin_refund_payment`, `rpc_admin_update_order_state`, `rpc_admin_publish_delivery`, `rpc_submit_delivery_feedback`, `rpc_request_subscription_renewal`, `rpc_admin_activate_subscription`, `rpc_admin_upsert_rate_draft`, `rpc_admin_configure_payment_method`, `rpc_admin_toggle_payment_method`, `rpc_get_order_payment_instructions`, `rpc_admin_apply_catalog_import`.

## Rollback & Safe Reset Guidance
- Never modify applied migrations `0001`–`0007`; always author a new forward-only `0008_*.sql` migration.
- Disposable staging/local smoke testing requires explicit opt-in:
  `psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -c "SET msit.allow_smoke_test = 'true';" -f supabase/tests/rls_and_ledger_smoke.sql`
