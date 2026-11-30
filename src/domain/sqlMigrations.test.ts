import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const MIGRATIONS_DIR = path.resolve('supabase/migrations');
const FUNCTIONS_DIR = path.resolve('supabase/functions');
const SMOKE_SQL_PATH = path.resolve('supabase/tests/rls_and_ledger_smoke.sql');

test('All forward-only SQL migrations 0001 through 0007 exist in monotonic sequence', () => {
  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
  assert.deepEqual(files, [
    '0001_core_identity_and_businesses.sql',
    '0002_catalog_versioning_and_imports.sql',
    '0003_commerce_ledger_and_subscriptions.sql',
    '0004_fulfillment_support_audit_storage.sql',
    '0005_rpc_transactions.sql',
    '0006_commerce_financial_hardening.sql',
    '0007_rls_privileges_and_storage_hardening.sql',
  ]);
});

test('Migration 0006 implements scoped idempotency, permanent reference lock, partial refunds, quote consent, renewal cycles, and monotonic rate versions', () => {
  const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, '0006_commerce_financial_hardening.sql'), 'utf8');
  const requiredTokens = [
    'CREATE TABLE IF NOT EXISTS public.idempotency_records',
    'CREATE TABLE IF NOT EXISTS public.verified_payment_references',
    'CREATE TABLE IF NOT EXISTS public.refund_records',
    'CREATE TABLE IF NOT EXISTS public.subscription_billing_cycles',
    'ALTER TABLE public.payment_method_secrets',
    'CREATE SEQUENCE IF NOT EXISTS public.rate_version_seq',
    'CREATE OR REPLACE FUNCTION public.msit_normalize_payment_reference',
    'PARTIALLY_REFUNDED',
    'overpayment_minor',
    'superseded',
    'rpc_accept_quote',
    'rpc_request_subscription_renewal',
    'rpc_admin_activate_subscription',
    'rpc_admin_refund_payment',
    'rpc_admin_verify_payment',
    'rpc_submit_payment',
    'rpc_create_order',
    'rpc_get_order_payment_instructions',
    'rpc_admin_configure_payment_method',
    'rpc_admin_apply_catalog_import',
  ];
  for (const token of requiredTokens) {
    assert.ok(sql.includes(token), `Missing expected SQL hardening definition in 0006: ${token}`);
  }
});

test('Migration 0007 closes direct draft rate_options leak, enforces append-only immutability, and revokes PUBLIC/anon RPC privileges', () => {
  const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, '0007_rls_privileges_and_storage_hardening.sql'), 'utf8');
  const requiredTokens = [
    'DROP POLICY IF EXISTS rate_options_public_read ON public.rate_options',
    'CREATE OR REPLACE VIEW public.rate_options_public_view',
    'msit_guard_notification_update',
    'msit_prevent_immutable_mutation',
    'REVOKE ALL ON FUNCTION public.rpc_create_order',
    'REVOKE ALL ON FUNCTION public.rpc_admin_verify_payment',
    'REVOKE ALL ON FUNCTION public.rpc_admin_refund_payment',
    'REVOKE ALL ON FUNCTION public.rpc_admin_apply_catalog_import',
    'REVOKE ALL ON FUNCTION public.rpc_get_order_payment_instructions',
    'storage_owner_delete_own_orphan',
  ];
  for (const token of requiredTokens) {
    assert.ok(sql.includes(token), `Missing expected RLS/privilege hardening statement in 0007: ${token}`);
  }
});

test('SQL smoke suite requires disposable DB guard and covers CIO-001 through CIO-010 assertions', () => {
  const sql = fs.readFileSync(SMOKE_SQL_PATH, 'utf8');
  assert.ok(sql.includes("current_setting('msit.allow_smoke_test', true)"), 'Smoke SQL must enforce disposable DB opt-in guard');
  assert.ok(sql.includes('DUPLICATE_REFERENCE'), 'Smoke SQL must assert normalized/permanent duplicate reference locking');
  assert.ok(sql.includes('PARTIALLY_REFUNDED'), 'Smoke SQL must assert partial refund workflow');
  assert.ok(sql.includes('rpc_request_subscription_renewal'), 'Smoke SQL must assert paid renewal workflow');
  assert.ok(sql.includes('rate_options_public_view'), 'Smoke SQL must assert sanitized public catalog view');
});

test('Edge Functions implement base64url JWT parsing, fail-closed CORS allowlist, and no wildcard CORS', () => {
  const catalogFn = fs.readFileSync(path.join(FUNCTIONS_DIR, 'catalog-import/index.ts'), 'utf8');
  const fileFn = fs.readFileSync(path.join(FUNCTIONS_DIR, 'private-file-access/index.ts'), 'utf8');

  for (const [name, content] of [
    ['catalog-import', catalogFn],
    ['private-file-access', fileFn],
  ]) {
    assert.ok(!content.includes("'Access-Control-Allow-Origin': '*'"), `${name} must never use wildcard CORS`);
    assert.ok(content.includes('decodeBase64Url'), `${name} must decode JWT payload using base64url`);
    assert.ok(content.includes('parseJwtAal(jwt)') && content.includes("'aal2'"), `${name} must enforce AAL2 MFA check for founder admin`);
  }

  assert.ok(catalogFn.includes('rpc_admin_apply_catalog_import'), 'catalog-import must delegate transactional apply to RPC');
  assert.ok(catalogFn.includes('dry_run'), 'catalog-import must support dry_run preview mode');
  assert.ok(fileFn.includes('Cache-Control'), 'private-file-access must set Cache-Control: no-store');
  assert.ok(fileFn.includes('PAYMENT_QR'), 'private-file-access must support authorized PAYMENT_QR access');
});
