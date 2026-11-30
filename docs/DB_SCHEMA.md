# Database Schema & Transactional Contract (`supabase/migrations/`) — AG-04

## Migration Inventory (Strictly Forward-Only)
1. `0001_core_identity_and_businesses.sql`
2. `0002_catalog_versioning_and_imports.sql`
3. `0003_commerce_ledger_and_subscriptions.sql`
4. `0004_fulfillment_support_audit_storage.sql`
5. `0005_rpc_transactions.sql`
6. `0006_commerce_financial_hardening.sql` *(C6)*
7. `0007_rls_privileges_and_storage_hardening.sql` *(C6)*
8. `0008_atomic_idempotency_pricing_allocations.sql` *(C7)*
9. `0009_rls_storage_and_receiver_hardening.sql` *(C7)*
10. `0010_view_security_invoker.sql` *(AG-02)*
11. `0011_published_rate_options_projection.sql` *(AG-03)*
12. `0012_uni01_qr_binding_and_price_occ.sql` *(UNI-01 — method-scoped QR binding & `p_expected_price_version` OCC)*
13. `0013_uni02_trusted_qr_and_occ.sql` *(UNI-02 — real `storage.objects` MIME/size validation & `draft_bn` OCC)*
14. `0014_uni03_strict_qr_and_occ.sql` *(UNI-03 — fail-closed QR metadata & mandatory `expected_price_version` OCC)*

## Logical Entity Summary (41 RLS-Enabled Tables + 3 Public/Authorized Views)

### Identity & Workspace (`0001`)
- `public.profiles`, `public.founder_roles` (`uq_single_active_founder_admin`), `public.businesses` (`owner_id UNIQUE`), `public.business_products`, `public.business_assets`.

### Catalog & Pricing Governance (`0002`, hardened in `0006`, `0007`, `0008`, `0009`)
- `public.departments`, `public.service_families`, `public.rate_options` (`chk_active_requires_approved_price`), `public.rate_candidate_prices`, `public.addon_compatibility`, `public.solution_components`, `public.rate_versions`, `public.staging_import_batches`, `public.staging_import_rows`, `public.catalog_publication_events`.
- **Monotonic Price Versioning (`0006`)**: `public.rate_version_seq` guarantees collision-free `price_version` strings even within the same millisecond.
- **Sealed Draft Pricing (`0007`)**: Direct `SELECT` on `public.rate_options` is restricted strictly to `msit_is_founder_aal2()`. Public and customer queries read `public.rate_options_public_view` (`security_invoker = false`), masking `price_minor` to `NULL` unless `active = true AND source_release_status = 'APPROVED'`.
- **Clean `anon` vs Founder RLS Split (`0009`)**: `services_public_read` and `policy_versions_public_read` target `anon, authenticated` without calling revoked `msit_is_founder_aal2()`; founder visibility for unpublished/archived rows lives in dedicated `services_founder_read_all` and `policy_versions_founder_read_all` (`TO authenticated`).
- **Pricing Snapshot Row Locking & Complete Overlap Guards (`0008`)**: `rpc_create_order` locks selected `rate_options` in deterministic ID order using `FOR SHARE`, resolves canonical IDs bidirectionally (`COALESCE(alias_of, id)`), blocks two overlapping signature solutions and package+addon overlaps, and caps carts at `25` items, `25` add-ons/item, `100` total lines, and `SAFE_COMMERCIAL_MAX_MINOR` (`100_000_000_000` minor units).

### Commerce, Ledger, Concurrency, Refunds & Subscriptions (`0003`, `0006`, `0008`, `0009`)
- `public.policy_versions`, `public.content_settings`, `public.content_settings_public_view`.
- `public.payment_method_configs` (all 5 rails disabled by default) + `public.payment_method_secrets` + immutable `public.payment_method_secret_history` *(C7 `0009`, append-only via `msit_prevent_immutable_mutation`)*.
- `public.idempotency_records` *(C6, upgraded to atomic advisory-lock serialization in C7 `0008` via `msit_acquire_idempotency` using `pg_advisory_xact_lock(hashtextextended(...))` + `SELECT ... FOR UPDATE`)*.
- `public.verified_payment_references` *(C6)* + `public.migration_conflict_reports` *(C7 `0008` — non-silent collision detection table for historical reference normalization backfill)*.
- `public.quotes`, `public.orders` (`overpayment_minor`, `refunded_total_minor`), `public.order_lines`, `public.order_events`.
- `public.payment_submissions` (`SUBMITTED`, `UNDER_REVIEW`, `VERIFIED`, `PARTIALLY_REFUNDED`, `REJECTED`, `REFUNDED`). Consistent lock acquisition order across `rpc_admin_verify_payment`, `rpc_admin_reject_payment`, and `rpc_admin_refund_payment` (`orders` locked BEFORE `payment_submissions` to prevent deadlocks).
- `public.refund_records` *(C6)*, `public.verified_ledger_entries` (append-only `CREDIT_VERIFIED` / `DEBIT_REFUND`), `public.receipts`.
- `public.subscriptions` (`billing_policy = 'FIXED_30_DAYS'`, extended in `0008` with `entitlement_status` `PENDING|ACTIVE|UNDERFUNDED_REVIEW|SUSPENDED|EXCEPTION_APPROVED|CANCELLED` & `entitlement_note`) + `public.subscription_billing_cycles` *(C6)* + `public.subscription_cycle_allocations` *(C7 `0008`)* + `public.renewal_requests`.

### Fulfillment, Support, Notifications, Audit & Storage (`0004`, `0006`, `0007`, `0009`)
- `public.delivery_versions` (`superseded boolean NOT NULL DEFAULT false`), `public.file_objects`, `public.support_threads`, `public.support_messages`, `public.notifications` (column-level `GRANT UPDATE (read_at_utc)` + guard trigger), `public.audit_events`.
- **Immutability Triggers (`0007` + `0009`)**: `msit_prevent_immutable_mutation()` blocks `UPDATE`/`DELETE` on `verified_ledger_entries`, `receipts`, `audit_events`, `verified_payment_references`, `rate_versions`, and `payment_method_secret_history`.
- **Private Storage (`msit-private`) Hardening (`0009`)**:
  - `msit_is_storage_object_referenced(text)` checks `payment_submissions`, `delivery_versions`, `payment_method_secrets`, and `file_objects`.
  - `storage_owner_delete_own_orphan` requires `position('..' IN name) = 0` AND `NOT msit_is_storage_object_referenced(name)`, preventing customers from deleting referenced proofs, deliveries, or QRs while permitting true orphan cleanup.
  - `msit_storage_object_exists(text)` verifies object existence in `storage.objects` before recording `proof_object_key` (`rpc_submit_payment`), `storage_object_key` (`rpc_admin_publish_delivery`), or `qr_object_key` (`rpc_admin_configure_payment_method`).

## Hardened Transactional RPC Catalog (`0006`–`0009` least-privilege grants)
All `SECURITY DEFINER` RPCs revoke `PUBLIC`/`anon` privileges and grant `EXECUTE` strictly to `authenticated`:
`rpc_create_order`, `rpc_admin_offer_quote`, `rpc_accept_quote`, `rpc_submit_payment`, `rpc_admin_verify_payment`, `rpc_admin_reject_payment`, `rpc_admin_refund_payment`, `rpc_admin_update_order_state`, `rpc_admin_publish_delivery`, `rpc_submit_delivery_feedback`, `rpc_request_subscription_renewal`, `rpc_admin_activate_subscription`, `rpc_admin_reconcile_subscription_entitlement`, `rpc_admin_upsert_rate_draft`, `rpc_admin_configure_payment_method`, `rpc_admin_toggle_payment_method`, `rpc_get_order_payment_instructions`, `rpc_admin_apply_catalog_import`.

## Rollback & Safe Reset Guidance
- Never modify applied migrations `0001`–`0011`; always author a new forward-only `0012_*.sql`+ migration.
- Disposable staging/local smoke testing requires explicit opt-in:
  `psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -c "SET msit.allow_smoke_test = 'true';" -f supabase/tests/rls_and_ledger_smoke.sql`
