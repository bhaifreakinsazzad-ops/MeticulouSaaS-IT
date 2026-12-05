import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scanBundleContent } from '../../scripts/verify-assets';
import {
  buildPostUpgradeAssertionSql,
  buildSyntheticBaselineSeedSql,
  discoverMigrations,
  excludeNewerMigrationsTemporarily,
  planUpgradeBaselines,
} from '../../scripts/verify-migration-upgrades';

const MIGRATIONS_DIR = path.resolve('supabase/migrations');
const FUNCTIONS_DIR = path.resolve('supabase/functions');
const SMOKE_SQL_PATH = path.resolve('supabase/tests/rls_and_ledger_smoke.sql');
const CI_WORKFLOW_PATH = path.resolve('.github/workflows/ci.yml');

test('All forward-only SQL migrations exist in strict monotonic sequence from 0001 onward without hardcoded upper ceiling', () => {
  const discovered = discoverMigrations(MIGRATIONS_DIR);
  assert.ok(discovered.length >= 19, `Expected at least 19 baseline migrations, found ${discovered.length}`);

  const baselinePrefixes = [
    '0001_core_identity_and_businesses.sql',
    '0002_catalog_versioning_and_imports.sql',
    '0003_commerce_ledger_and_subscriptions.sql',
    '0004_fulfillment_support_audit_storage.sql',
    '0005_rpc_transactions.sql',
    '0006_commerce_financial_hardening.sql',
    '0007_rls_privileges_and_storage_hardening.sql',
    '0008_atomic_idempotency_pricing_allocations.sql',
    '0009_rls_storage_and_receiver_hardening.sql',
    '0010_security_invoker_views.sql',
    '0011_public_catalog_security_boundary.sql',
    '0012_uni01_qr_binding_and_price_occ.sql',
    '0013_uni02_trusted_qr_and_occ.sql',
    '0014_uni03_strict_qr_and_occ.sql',
    '0015_uni04_trusted_qr_validation.sql',
    '0016_delivery_revision_supersession.sql',
    '0017_public_contact_settings.sql',
    '0018_public_contact_security_boundary.sql',
    '0019_engagement_requirements_and_structured_context.sql',
  ];

  assert.deepEqual(
    discovered.slice(0, baselinePrefixes.length).map((m) => m.fileName),
    baselinePrefixes,
  );
  for (let i = 0; i < discovered.length; i += 1) {
    assert.equal(discovered[i].version, i + 1);
  }
});

test('Migration 0019 persists engagement onboarding requirements, structured commercial context, and cross-tenant isolation RPCs', () => {
  const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, '0019_engagement_requirements_and_structured_context.sql'), 'utf8');
  const requiredTokens = [
    'ADD COLUMN IF NOT EXISTS commercial_context jsonb',
    'CREATE TABLE IF NOT EXISTS public.engagement_requirements',
    'ENABLE ROW LEVEL SECURITY',
    'CREATE POLICY engagement_requirements_owner_or_founder_read ON public.engagement_requirements',
    'CREATE OR REPLACE FUNCTION public.msit_provision_order_requirements',
    'CREATE TRIGGER trg_msit_provision_order_requirements',
    'CREATE OR REPLACE FUNCTION public.rpc_submit_engagement_requirement',
    'CREATE OR REPLACE FUNCTION public.rpc_admin_review_engagement_requirement',
    'msit_is_founder_aal2()',
    'REVOKE ALL ON FUNCTION public.rpc_submit_engagement_requirement',
    'REVOKE ALL ON FUNCTION public.rpc_admin_review_engagement_requirement',
  ];
  for (const token of requiredTokens) {
    assert.ok(sql.includes(token), `Missing expected SQL definition in 0019: ${token}`);
  }
});

test('Migration 0018 seals direct public.content_settings reads via published_content_settings projection and adds rpc_admin_get_content', () => {
  const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, '0018_public_contact_security_boundary.sql'), 'utf8');
  const requiredTokens = [
    'CREATE TABLE IF NOT EXISTS public.published_content_settings',
    'CREATE OR REPLACE FUNCTION public.msit_sync_published_content_settings()',
    'CREATE TRIGGER trg_msit_sync_published_content_settings',
    'CREATE OR REPLACE VIEW public.content_settings_public_view',
    'WITH (security_invoker = true)',
    'CREATE POLICY published_content_settings_public_read ON public.published_content_settings',
    'DROP POLICY IF EXISTS content_settings_public_read ON public.content_settings',
    'CREATE POLICY content_settings_founder_only_read ON public.content_settings',
    'REVOKE SELECT ON public.content_settings FROM anon',
    'CREATE OR REPLACE FUNCTION public.rpc_admin_get_content()',
    'REVOKE ALL ON FUNCTION public.rpc_admin_get_content() FROM PUBLIC, anon;',
    'FROM public.content_settings cs',
  ];
  for (const token of requiredTokens) {
    assert.ok(sql.includes(token), `Missing expected SQL security definition in 0018: ${token}`);
  }
});

test('Migration 0017 adds fail-closed governed public contact metadata and HTTPS WhatsApp validation', () => {
  const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, '0017_public_contact_settings.sql'), 'utf8');
  assert.ok(sql.includes('public_contact_enabled boolean NOT NULL DEFAULT false'));
  assert.ok(sql.includes('CASE WHEN cs.public_contact_enabled THEN cs.public_contact_whatsapp_url ELSE NULL END'));
  assert.ok(sql.includes('WITH (security_invoker = true)'));
  assert.ok(sql.includes('msit_is_founder_aal2()'));
  assert.ok(sql.includes('REVOKE ALL ON FUNCTION public.rpc_admin_save_content(jsonb) FROM PUBLIC, anon;'));
});

test('Migration 0016 supersedes both pending and revision-requested delivery versions', () => {
  const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, '0016_delivery_revision_supersession.sql'), 'utf8');
  assert.ok(sql.includes("customer_status IN ('PENDING_REVIEW', 'REVISION_REQUESTED')"));
  assert.ok(sql.includes('BEFORE INSERT ON public.delivery_versions'));
  assert.ok(sql.includes('REVOKE ALL ON FUNCTION public.msit_supersede_prior_delivery_versions() FROM PUBLIC, anon, authenticated;'));
});

test('Migration 0015 and validate-payment-qr Edge Function enforce trusted backend QR asset registration', () => {
  const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, '0015_uni04_trusted_qr_validation.sql'), 'utf8');
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.validated_qr_assets'));
  assert.ok(sql.includes('REVOKE ALL ON public.validated_qr_assets FROM anon, authenticated;'));
  assert.ok(sql.includes('has not passed trusted backend validation'));
  assert.ok(sql.includes('v_qr_size <> v_validated.size_bytes'));

  const fn = fs.readFileSync(path.join(FUNCTIONS_DIR, 'validate-payment-qr/index.ts'), 'utf8');
  assert.ok(fn.includes("callerAal !== 'aal2'"));
  assert.ok(fn.includes('validatePng'));
  assert.equal(fn.includes('validateJpeg'), false);
  assert.equal(fn.includes('validateWebp'), false);
  assert.ok(fn.includes('DecompressionStream'));
  assert.ok(fn.includes('!/\\.png$/i.test(objectKey)'));
  assert.ok(fn.includes("from('validated_qr_assets').insert"));
});

test('Migration 0014 enforces fail-closed QR storage metadata and mandatory expected_price_version OCC', () => {
  const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, '0014_uni03_strict_qr_and_occ.sql'), 'utf8');
  assert.ok(sql.includes("IF v_qr_mime NOT IN ('image/png', 'image/jpeg', 'image/webp')"));
  assert.ok(sql.includes("IF v_qr_size <= 0 OR v_qr_size > 5242880"));
  assert.ok(sql.includes("VALIDATION: expected_price_version is required for founder rate updates."));
  assert.equal(sql.includes("GREATEST(v_qr_size, 1)"), false);
});

test('Migration 0013 validates real storage.objects QR metadata and advances price_version on draft_bn', () => {
  const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, '0013_uni02_trusted_qr_and_occ.sql'), 'utf8');
  assert.ok(sql.includes("FROM storage.objects so"));
  assert.ok(sql.includes("Stored Payment QR MIME type"));
  assert.ok(sql.includes("exceeds 5 MB limit"));
  assert.ok(sql.includes("v_rate.draft_bn IS DISTINCT FROM p_draft_bn"));
});

test('Migration 0012 enforces method-scoped QR binding and optimistic concurrency control on rate drafts', () => {
  const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, '0012_uni01_qr_binding_and_price_occ.sql'), 'utf8');
  const requiredTokens = [
    'FORBIDDEN: Payment QR object key must be scoped to payment method',
    'FORBIDDEN: Payment QR object is already bound to another payment method.',
    'p_expected_price_version text DEFAULT NULL',
    'CONFLICT: Rate draft',
    'REVOKE ALL ON FUNCTION public.rpc_admin_upsert_rate_draft(text, bigint, boolean, text, text, text, boolean, text) FROM PUBLIC, anon;',
  ];
  for (const token of requiredTokens) {
    assert.ok(sql.includes(token), `Missing expected SQL hardening definition in 0012: ${token}`);
  }
});

test('Migration 0010 configures security_invoker on public views to resolve Supabase linter 0010_security_definer_view', () => {
  const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, '0010_security_invoker_views.sql'), 'utf8');
  const requiredTokens = [
    'ALTER VIEW public.content_settings_public_view SET (security_invoker = true)',
    'ALTER VIEW public.payment_methods_authorized_view SET (security_invoker = true)',
    'ALTER VIEW public.rate_options_public_view SET (security_invoker = true)',
    'CREATE POLICY rate_options_public_read ON public.rate_options',
  ];
  for (const token of requiredTokens) {
    assert.ok(sql.includes(token), `Missing expected SQL hardening definition in 0010: ${token}`);
  }
});

test('Migration 0011 restores public catalog security boundary, resealing raw rate_options and maintaining published_rate_options projection table', () => {
  const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, '0011_public_catalog_security_boundary.sql'), 'utf8');
  const requiredTokens = [
    'CREATE TABLE IF NOT EXISTS public.published_rate_options',
    'CREATE OR REPLACE FUNCTION public.msit_sync_published_rate()',
    'CREATE TRIGGER trg_msit_sync_published_rate',
    'CREATE OR REPLACE VIEW public.rate_options_public_view',
    'WITH (security_invoker = true)',
    'CREATE POLICY published_rates_public_read ON public.published_rate_options',
    'DROP POLICY IF EXISTS rate_options_public_read ON public.rate_options',
    'CREATE POLICY rate_options_founder_only_read ON public.rate_options',
    'REVOKE SELECT ON public.rate_options FROM anon',
  ];
  for (const token of requiredTokens) {
    assert.ok(sql.includes(token), `Missing expected SQL security definition in 0011: ${token}`);
  }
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

test('Migration 0008 implements atomic advisory-lock idempotency, lock ordering, pricing FOR SHARE locking, bidirectional alias/package overlap, collision reporting, cycle allocations, and entitlement reconciliation', () => {
  const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, '0008_atomic_idempotency_pricing_allocations.sql'), 'utf8');
  const requiredTokens = [
    'pg_advisory_xact_lock',
    'msit_acquire_idempotency',
    'msit_store_idempotency',
    'CREATE TABLE IF NOT EXISTS public.migration_conflict_reports',
    'CREATE TABLE IF NOT EXISTS public.subscription_cycle_allocations',
    'entitlement_status',
    'UNDERFUNDED_REVIEW',
    'FOR SHARE',
    'v_seen_canonicals',
    'v_this_sol_comps',
    'rpc_admin_reject_payment',
    'rpc_admin_reconcile_subscription_entitlement',
    'p_policy_accepted boolean DEFAULT false',
    'REVOKE ALL ON FUNCTION public.rpc_admin_reconcile_subscription_entitlement',
  ];
  for (const token of requiredTokens) {
    assert.ok(sql.includes(token), `Missing expected C7 SQL definition in 0008: ${token}`);
  }
});

test('Migration 0009 splits anon/founder RLS cleanly, blocks deleting referenced storage objects, verifies storage object existence, and enforces payment receiver validation + secret history', () => {
  const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, '0009_rls_storage_and_receiver_hardening.sql'), 'utf8');
  const requiredTokens = [
    'CREATE POLICY services_founder_read_all ON public.service_families',
    'CREATE POLICY policy_versions_founder_read_all ON public.policy_versions',
    'CREATE OR REPLACE FUNCTION public.msit_is_storage_object_referenced',
    'CREATE OR REPLACE FUNCTION public.msit_storage_object_exists',
    'NOT public.msit_is_storage_object_referenced(name)',
    'CREATE TABLE IF NOT EXISTS public.payment_method_secret_history',
    'CREATE OR REPLACE FUNCTION public.msit_validate_payment_receiver_format',
    'rpc_admin_publish_delivery',
    'rpc_admin_toggle_payment_method',
    'REVOKE ALL ON TABLE public.payment_method_secret_history FROM PUBLIC, anon',
  ];
  for (const token of requiredTokens) {
    assert.ok(sql.includes(token), `Missing expected C7 SQL definition in 0009: ${token}`);
  }
});

test('SQL smoke suite enforces disposable DB guard, never runs unguarded direct UPDATE on rate_options under authenticated, and verifies C7 regressions', () => {
  const sql = fs.readFileSync(SMOKE_SQL_PATH, 'utf8');
  assert.ok(sql.includes("current_setting('msit.allow_smoke_test', true)"), 'Smoke SQL must enforce disposable DB opt-in guard');
  assert.ok(sql.includes('DUPLICATE_REFERENCE'), 'Smoke SQL must assert normalized/permanent duplicate reference locking');
  assert.ok(sql.includes('PARTIALLY_REFUNDED'), 'Smoke SQL must assert partial refund workflow');
  assert.ok(sql.includes('rpc_request_subscription_renewal'), 'Smoke SQL must assert paid renewal workflow');
  assert.ok(sql.includes('rate_options_public_view'), 'Smoke SQL must assert sanitized public catalog view');
  assert.ok(sql.includes('SET LOCAL ROLE anon'), 'Smoke SQL must explicitly test anon RLS reads');
  assert.ok(sql.includes('UNDERFUNDED_REVIEW'), 'Smoke SQL must test refund-triggered subscription underfunding');
  assert.ok(sql.includes('rpc_admin_reconcile_subscription_entitlement'), 'Smoke SQL must test founder entitlement reconciliation');
  assert.ok(sql.includes('payment_method_secret_history'), 'Smoke SQL must test payment receiver secret history');
  assert.ok(sql.includes('published_content_settings'), 'Smoke SQL must test 0018 published_content_settings boundary');
  assert.ok(sql.includes('rpc_admin_get_content'), 'Smoke SQL must test 0018 Founder AAL2 content read RPC');
  assert.ok(sql.includes('engagement_requirements'), 'Smoke SQL must test 0019 engagement_requirements provisioning');
  assert.ok(sql.includes('rpc_submit_engagement_requirement'), 'Smoke SQL must test 0019 requirement submission & cross-tenant rejection');
  assert.ok(sql.includes('rpc_admin_review_engagement_requirement'), 'Smoke SQL must test 0019 Founder AAL2 requirement review gate');

  // C7.0 regression guard: only ONE direct SQL UPDATE statement on public.rate_options may exist (inside the negative insufficient_privilege test block)
  const updateMatches = sql.match(/^\s*UPDATE\s+public\.rate_options\b/gim) || [];
  assert.equal(
    updateMatches.length,
    1,
    `Smoke SQL must only contain the single negative-test UPDATE public.rate_options statement (found ${updateMatches.length})`,
  );
  assert.ok(
    sql.includes('EXCEPTION WHEN insufficient_privilege THEN'),
    'The sole UPDATE public.rate_options in smoke SQL must assert insufficient_privilege',
  );
  assert.ok(
    !sql.includes('msit_hydrate_subscription_json('),
    'Smoke SQL must not call revoked helper msit_hydrate_subscription_json under ROLE authenticated',
  );
});

test('Edge Functions implement base64url JWT parsing, fail-closed CORS allowlist, semantic 400/403 status mapping, and no wildcard CORS', () => {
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
  assert.ok(catalogFn.includes("msg.includes('VALIDATION:')"), 'catalog-import must map VALIDATION errors to HTTP 400');
  assert.ok(fileFn.includes('Cache-Control'), 'private-file-access must set Cache-Control: no-store');
  assert.ok(fileFn.includes('PAYMENT_QR'), 'private-file-access must support authorized PAYMENT_QR access');
  assert.ok(fileFn.includes("validated.mime_type !== 'image/png'"), 'private-file-access must reject legacy non-PNG QR assets');
});

function makeSyntheticJwt(payload: Record<string, unknown>): string {
  const hdr = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${hdr}.${body}.syntheticsig123456`;
}

test('Bundle scanner rejects service_role, session, and unrecognized JWTs while allowing configured anon key', () => {
  const configuredAnon = makeSyntheticJwt({ iss: 'supabase', role: 'anon', ref: 'local' });
  const otherAnon = makeSyntheticJwt({ iss: 'supabase', role: 'anon', ref: 'other' });
  const serviceRole = makeSyntheticJwt({ iss: 'supabase', role: 'service_role' });
  const userSession = makeSyntheticJwt({ iss: 'supabase', role: 'authenticated', sub: 'user-123' });

  assert.equal(
    scanBundleContent(`const k="${configuredAnon}"`, 'app.js', { demoMode: false, expectedAnonKey: configuredAnon }).length,
    0,
  );
  assert.ok(
    scanBundleContent(`const k="${otherAnon}"`, 'app.js', { demoMode: false, expectedAnonKey: configuredAnon }).length > 0,
  );
  assert.ok(
    scanBundleContent(`const k="${serviceRole}"`, 'app.js', { demoMode: false, expectedAnonKey: configuredAnon }).length > 0,
  );
  assert.ok(
    scanBundleContent(`const k="${userSession}"`, 'app.js', { demoMode: false, expectedAnonKey: configuredAnon }).length > 0,
  );
  assert.ok(
    scanBundleContent('const s="sb_secret_1234567890abcdef"', 'app.js', { demoMode: false }).length > 0,
  );
});

test('discoverMigrations rejects invalid identifiers, duplicate numbers, and gapped sequences', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'msit-mig-validate-'));
  try {
    const badNameDir = path.join(tmpRoot, 'bad-name');
    fs.mkdirSync(badNameDir);
    fs.writeFileSync(path.join(badNameDir, '0001_init.sql'), '-- ok');
    fs.writeFileSync(path.join(badNameDir, 'invalid-migration.sql'), '-- bad');
    assert.throws(() => discoverMigrations(badNameDir), /Invalid migration filename format/);

    const dupDir = path.join(tmpRoot, 'dup');
    fs.mkdirSync(dupDir);
    fs.writeFileSync(path.join(dupDir, '0001_init.sql'), '-- ok');
    fs.writeFileSync(path.join(dupDir, '0002_first.sql'), '-- ok');
    fs.writeFileSync(path.join(dupDir, '0002_second.sql'), '-- dup');
    assert.throws(() => discoverMigrations(dupDir), /Duplicate migration sequence number: 0002/);

    const gapDir = path.join(tmpRoot, 'gap');
    fs.mkdirSync(gapDir);
    fs.writeFileSync(path.join(gapDir, '0001_init.sql'), '-- ok');
    fs.writeFileSync(path.join(gapDir, '0003_skip.sql'), '-- gap');
    assert.throws(() => discoverMigrations(gapDir), /Non-monotonic or gapped migration sequence/);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('planUpgradeBaselines scales dynamically beyond 0019 and excludeNewerMigrationsTemporarily restores chronologically', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'msit-mig-stash-'));
  try {
    const migDir = path.join(tmpRoot, 'migrations');
    fs.mkdirSync(migDir);
    for (let i = 1; i <= 22; i += 1) {
      const tag = String(i).padStart(4, '0');
      fs.writeFileSync(path.join(migDir, `${tag}_step_${i}.sql`), `-- migration ${tag}`);
    }

    const discovered = discoverMigrations(migDir);
    assert.equal(discovered.length, 22);

    const plans = planUpgradeBaselines(discovered);
    assert.deepEqual(
      plans.map((p) => p.baselineLabel),
      ['0001..0005 -> 0022', '0001..0016 -> 0022', '0001..0017 -> 0022', '0001..0021 -> 0022'],
    );
    const nMinusOnePlan = plans[plans.length - 1];
    assert.equal(nMinusOnePlan.baselineVersion, 21);
    assert.deepEqual(
      nMinusOnePlan.heldBackMigrations.map((m) => m.versionTag),
      ['0022'],
    );

    const plan17 = plans.find((p) => p.baselineVersion === 17)!;
    const stash = excludeNewerMigrationsTemporarily(plan17);
    try {
      const remainingAtBaseline = fs.readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort();
      assert.equal(remainingAtBaseline.length, 17);
      assert.equal(remainingAtBaseline[remainingAtBaseline.length - 1], '0017_step_17.sql');

      const restoredTags: string[] = [];
      let next = stash.restoreOneChronological();
      while (next) {
        restoredTags.push(next.versionTag);
        next = stash.restoreOneChronological();
      }
      assert.deepEqual(restoredTags, ['0018', '0019', '0020', '0021', '0022']);

      const restoredAll = discoverMigrations(migDir);
      assert.equal(restoredAll.length, 22);
    } finally {
      stash.restoreAll();
    }
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Upgrade seed and post-upgrade assertions verify ledger balance, receipts, payment locks, and dynamic schema_migrations', () => {
  const seed5 = buildSyntheticBaselineSeedSql(5);
  assert.ok(seed5.includes('MSIT-UPGRADE-PAID-901'));
  assert.ok(seed5.includes('verified_ledger_entries'));
  assert.ok(seed5.includes('RCPT-UPGRADE-901'));
  assert.equal(seed5.includes('INSERT INTO public.verified_payment_references'), false);

  const seed17 = buildSyntheticBaselineSeedSql(17);
  assert.ok(seed17.includes('INSERT INTO public.verified_payment_references'));
  assert.ok(seed17.includes('draft-contact-before-upgrade@example.invalid'));

  const postSql = buildPostUpgradeAssertionSql(17, ['0001', '0017', '0018', '0019', '0020', '0021']);
  assert.ok(postSql.includes("ARRAY['0001', '0017', '0018', '0019', '0020', '0021']"));
  assert.ok(postSql.includes('verified_paid_minor + balance_due_minor - COALESCE(overpayment_minor, 0) <> total_payable_minor'));
  assert.ok(postSql.includes('verified_ledger_entries'));
  assert.ok(postSql.includes('RCPT-UPGRADE-901'));
  assert.ok(postSql.includes('verified_payment_references'));
  assert.ok(postSql.includes('published_content_settings'));
  assert.ok(postSql.includes('engagement_requirements'));
  assert.ok(postSql.includes('msit_sanitize_commercial_context'));
  assert.equal(/\bEND\s+\$;/.test(postSql), false, 'Upgrade assertion SQL must never use malformed END $; delimiter');
});

test('CI workflow runs version-aware migration upgrade and contact access-control suites without hardcoded upper bounds', () => {
  const ci = fs.readFileSync(CI_WORKFLOW_PATH, 'utf8');
  assert.ok(ci.includes('npm run test:db:upgrades'));
  assert.ok(ci.includes('npm run test:contact'));
  assert.equal(/\b0019\b/.test(ci), false, 'CI workflow must not hardcode migration 0019 as an upper boundary');
});

function assertBalancedDollarQuotes(sql: string, label: string): void {
  const noSingleQuotedStrings = sql.replace(/'(?:''|[^'])*'/g, "''");
  const withoutComments = noSingleQuotedStrings
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*--.*$/gm, '');

  assert.equal(
    /\bEND\s+\$;/.test(withoutComments),
    false,
    `${label} contains malformed END $; terminator (expected END $$;)`,
  );

  const dollarTagMatches = withoutComments.match(/\$\$|\$[A-Za-z_][A-Za-z0-9_]*\$/g) ?? [];
  const counts = new Map<string, number>();
  for (const tag of dollarTagMatches) {
    counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  for (const [tag, count] of counts.entries()) {
    assert.equal(
      count % 2,
      0,
      `${label} has unbalanced PostgreSQL dollar-quote delimiter ${tag} (found ${count} occurrences)`,
    );
  }
}

test('All SQL migration files, SQL tests, and generated upgrade-harness SQL have balanced dollar-quote delimiters', () => {
  const migrations = discoverMigrations(MIGRATIONS_DIR);
  for (const mig of migrations) {
    const sql = fs.readFileSync(mig.fullPath, 'utf8');
    assertBalancedDollarQuotes(sql, mig.fileName);
  }
  assertBalancedDollarQuotes(fs.readFileSync(SMOKE_SQL_PATH, 'utf8'), 'rls_and_ledger_smoke.sql');

  const contactSqlPath = path.resolve('supabase/tests/contact_access_control.sql');
  if (fs.existsSync(contactSqlPath)) {
    assertBalancedDollarQuotes(fs.readFileSync(contactSqlPath, 'utf8'), 'contact_access_control.sql');
  }

  const allTags = migrations.map((m) => m.versionTag);
  for (const baseline of [5, 16, 17, 19, 20]) {
    assertBalancedDollarQuotes(buildSyntheticBaselineSeedSql(baseline), `seed(baseline=${baseline})`);
    assertBalancedDollarQuotes(
      buildPostUpgradeAssertionSql(baseline, allTags),
      `postUpgradeAssertion(baseline=${baseline})`,
    );
  }
});

test('Migration 0021 hardens function search_path, canonicalizes commercial_context validation, and derives order requirements without K02 SKU leaks', () => {
  const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, '0021_canonical_commercial_context_and_k02_requirements.sql'), 'utf8');
  const requiredTokens = [
    'ALTER FUNCTION public.msit_payload_hash(jsonb) SET search_path = public, pg_temp;',
    'ALTER FUNCTION public.msit_guard_notification_update() SET search_path = public, pg_temp;',
    'ALTER FUNCTION public.msit_prevent_immutable_mutation() SET search_path = public, pg_temp;',
    'CREATE OR REPLACE FUNCTION public.msit_sanitize_commercial_context(p_ctx jsonb)',
    'STABLE',
    'SECURITY DEFINER',
    'SET search_path = public, auth, pg_temp',
    'REVOKE ALL ON FUNCTION public.msit_sanitize_commercial_context(jsonb) FROM PUBLIC, anon, authenticated;',
    'CREATE OR REPLACE FUNCTION public.msit_provision_order_requirements(p_order_id uuid)',
    'FROM public.quotes q',
    'FROM public.solution_components sc',
    'CREATE OR REPLACE FUNCTION public.rpc_accept_quote(',
    'PERFORM public.msit_provision_order_requirements(v_order_id);',
    'STOREFRONT_CATALOG_SKUS',
  ];
  for (const token of requiredTokens) {
    assert.ok(sql.includes(token), `Missing expected SQL hardening definition in 0021: ${token}`);
  }
  assert.equal(/K02\|/i.test(sql), false, 'Migration 0021 must never map K02 to storefront SKUs via regex');
});

test('disposable smoke coverage requires executable assertions, not comment-only coverage markers', () => {
  const sql = fs.readFileSync(SMOKE_SQL_PATH, 'utf8');
  const executable = sql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*--.*$/gm, '');
  for (const token of [
    'public.rpc_create_order(', 'public.rpc_submit_payment(', 'public.rpc_admin_verify_payment(',
    'public.rpc_admin_activate_subscription(', 'public.rpc_request_subscription_renewal(',
    'public.rpc_admin_refund_payment(', 'public.rpc_admin_reconcile_subscription_entitlement(',
    'public.rpc_admin_get_content(', 'public.rpc_request_quote(', 'public.rpc_accept_quote(',
    'public.rpc_submit_engagement_requirement(', 'public.rpc_admin_review_engagement_requirement(',
  ]) {
    assert.ok(executable.includes(token), `Missing executable smoke operation: ${token}`);
  }
  assert.ok(executable.includes("SET LOCAL ROLE anon"));
  assert.ok(executable.includes("SET LOCAL ROLE authenticated"));
  assert.ok(executable.includes("RAISE EXCEPTION"));
  assert.ok(executable.trim().endsWith('ROLLBACK;'), 'Synthetic smoke mutations must be rolled back');
});
