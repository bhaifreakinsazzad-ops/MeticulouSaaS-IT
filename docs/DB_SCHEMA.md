# Database Schema & Transactional Contract (`supabase/migrations/`)

## Migration Inventory
1. `0001_core_identity_and_businesses.sql`
2. `0002_catalog_versioning_and_imports.sql`
3. `0003_commerce_ledger_and_subscriptions.sql`
4. `0004_fulfillment_support_audit_storage.sql`
5. `0005_rpc_transactions.sql`

## Logical Entity Summary (34 RLS-Enabled Tables + 3 Views)

### Identity & Workspace (`0001`)
- `public.profiles` (`user_id PK -> auth.users`, `display_name`) — auto-created on signup via `msit_handle_new_user` trigger.
- `public.founder_roles` (`user_id PK`, `active`, partial unique index `uq_single_active_founder_admin ON (active) WHERE active = true`) — enforces at most **one** active `FOUNDER_ADMIN`.
- `public.businesses` (`id uuid PK`, `owner_id uuid UNIQUE`, branding fields) — enforces 1 business per tenant.
- `public.business_products` (`id uuid PK`, `owner_id`, `price_minor bigint CHECK >= 0`, `currency = 'BDT'`).
- `public.business_assets` (`id uuid PK`, `owner_id`, `category`, `storage_object_key`, `upload_status`).

### Catalog & Pricing Governance (`0002`)
- `public.departments` (`id PK`, `sequence UNIQUE`, `name_en`, `name_bn`, `draft_bn`).
- `public.service_families` (`id PK`, `department_id FK`, `availability`, `publication`, `slug UNIQUE`).
- `public.rate_options` (`id PK`, `parent_id`, `kind`, `mode`, `price_minor bigint`, `active`, `source_release_status`, `price_version`, `included_qty`, `alias_of`) — check constraint `chk_active_requires_approved_price` prevents activating a rate with `NULL` price or non-`APPROVED` status.
- `public.rate_candidate_prices` — founder-AAL2-only internal candidate prices & margin notes.
- `public.addon_compatibility` (`(addon_id, parent_service_id) PK`), `public.solution_components` (`(solution_id, component_rate_id, scope_key) PK`), `public.rate_versions` (`UNIQUE (rate_id, price_version)`).
- `public.staging_import_batches`, `public.staging_import_rows`, `public.catalog_publication_events`.
- **Safe Public View**: `public.rate_options_public_view` masks `price_minor` to `NULL` whenever `active = false` or `source_release_status <> 'APPROVED'`.

### Commerce, Ledger, Receipts & Subscriptions (`0003`)
- `public.policy_versions` (`uq_single_active_policy`), `public.content_settings` (`id = 1 CHECK`), `public.content_settings_public_view`.
- `public.payment_method_configs` (`bkash`, `nagad`, `upay`, `rocket`, `pathao_pay_qr`, all `enabled = false` initially) + `public.payment_method_secrets` (founder AAL2 only) + `public.payment_methods_authorized_view` (authenticated only).
- `public.quotes`, `public.orders` (`idempotency_key UNIQUE`, `total_payable_minor > 0`), `public.order_lines`, `public.order_events`.
- `public.payment_submissions` (`idempotency_key UNIQUE`, `uq_verified_payment_reference ON (method_id, reference_normalized) WHERE status = 'VERIFIED'`).
- `public.verified_ledger_entries` (append-only `CREDIT_VERIFIED` / `DEBIT_REFUND`), `public.receipts` (`payment_id UNIQUE`, `receipt_number UNIQUE`).
- `public.subscriptions` (`linked_order_id FK`), `public.renewal_requests`.

### Fulfillment, Support, Notifications & Storage (`0004`)
- `public.delivery_versions`, `public.file_objects`, `public.support_threads`, `public.support_messages`.
- `public.notifications` (`uq_notifications_dedup ON (recipient_id, event_id, type)`).
- `public.audit_events` (append-only audit trail, readable only by `msit_is_founder_aal2()`).
- Private storage bucket `msit-private` (`public = false`, `26214400` bytes limit, strict non-SVG/non-HTML MIME allowlist).

## Rollback & Safe Reset Guidance
- **Non-destructive forward migrations**: Roll forward with explicit `ALTER`/`CREATE OR REPLACE` migrations in shared/staging environments.
- **Isolated local reset**: `supabase db reset` followed by `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/seed.sql` (never run against staging/production with real customer records).
- **Backup before schema changes**: `pg_dump --format=custom --no-owner "$DATABASE_URL" > backup_$(date -u +%Y%m%dT%H%M%SZ).dump`.
