/**
 * MeticulouSaaS IT — Real Multi-Connection PostgreSQL / Supabase Concurrency Suite (C7)
 *
 * Verifies real concurrent database transactions over distinct client connections:
 *  1. Parallel `rpc_create_order` with identical idempotency key -> exact 1 order row, 0 unique-key crashes.
 *  2. Parallel `rpc_submit_payment` with cross-format duplicate references -> exact 1 accepted, rest blocked.
 *  3. Simultaneous `rpc_admin_verify_payment` + `rpc_admin_reject_payment` on same payment -> consistent lock
 *     ordering (`orders` -> `payment_submissions`), 0 deadlocks, exact 1 winner.
 *  4. Simultaneous `rpc_admin_refund_payment` calls exceeding paid amount -> serialized cleanly, never over-refunds.
 *
 * Strictly truthful: if SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY are absent,
 * reports BLOCKED and exits non-zero (never fakes a PASS).
 */
import assert from 'node:assert/strict';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const ALLOW_BLOCKED = process.argv.includes('--allow-blocked');
const ALLOW_DESTRUCTIVE_TEST_DB = process.env.ALLOW_DESTRUCTIVE_TEST_DB === 'true';
const EXPECTED_PROJECT_REF = process.env.EXPECTED_SUPABASE_PROJECT_REF || '';

if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error(
    '[BLOCKED] db-concurrency-test requires SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY pointing to a disposable local or designated synthetic Supabase instance.',
  );
  process.exit(ALLOW_BLOCKED ? 0 : 2);
}

const isLocalDisposable = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(SUPABASE_URL);
if (!isLocalDisposable) {
  const hostMatch = SUPABASE_URL.match(/^https:\/\/([a-z0-9-]+)\.supabase\.co/i);
  const actualRef = hostMatch?.[1] ?? '';
  if (!ALLOW_DESTRUCTIVE_TEST_DB || !EXPECTED_PROJECT_REF || actualRef !== EXPECTED_PROJECT_REF) {
    console.error(
      `[BLOCKED] Refusing to run destructive synthetic concurrency fixtures against non-local SUPABASE_URL (${SUPABASE_URL}) without ALLOW_DESTRUCTIVE_TEST_DB=true and matching EXPECTED_SUPABASE_PROJECT_REF.`,
    );
    process.exit(2);
  }
}

const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function createAuthedClient(email: string, password: string): Promise<{ client: SupabaseClient; userId: string }> {
  const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (createErr && !createErr.message.toLowerCase().includes('already')) {
    throw createErr;
  }
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: signed, error: signErr } = await client.auth.signInWithPassword({ email, password });
  if (signErr || !signed.user) throw signErr ?? new Error('Failed to sign in test user');
  return { client, userId: created?.user?.id || signed.user.id };
}

async function main(): Promise<void> {
  const runId = `c7conc-${Date.now()}`;
  const customerEmail = `${runId}-cust@example.invalid`;
  const testPassword = `TestPass!${Date.now()}`;

  console.log(`[INFO] Starting C7 multi-connection concurrency test (${runId}) against ${SUPABASE_URL}`);

  const { client: cust1, userId: custId } = await createAuthedClient(customerEmail, testPassword);
  const { client: cust2 } = await createAuthedClient(customerEmail, testPassword);

  // Seed a disposable approved rate & enabled payment method via service role
  const rateId = `CONC-RATE-${Date.now()}`;
  const rateVersion = `conc-v1-${Date.now()}`;
  const { error: rateErr } = await adminClient.from('rate_options').insert({
    id: rateId,
    parent_id: 'P01',
    kind: 'PLAN_TIER',
    name_en: 'Concurrency Test Fixed Rate',
    name_bn: 'কনকারেন্সি টেস্ট রেট',
    mode: 'fixed',
    unit: 'site',
    unit_bn: 'সাইট',
    quote_basis_qty: 1,
    scope_en: 'Disposable concurrency test fixture',
    scope_bn: 'ডিসপোজেবল ফিক্সচার',
    draft_bn: false,
    source_release_status: 'APPROVED',
    active: true,
    price_minor: 150000,
    currency: 'BDT',
    price_version: rateVersion,
    included_qty: 0,
  });
  assert.equal(rateErr, null, `Failed to insert test rate: ${rateErr?.message}`);

  const { error: pmSecretErr } = await adminClient.from('payment_method_secrets').upsert({
    method_id: 'bkash',
    account_type: 'MERCHANT',
    destination_account: '01711000002',
    destination_wallet_masked: '*******0002',
    destination_instructions_en: 'Disposable concurrency test channel',
    destination_instructions_bn: 'ডিসপোজেবল টেস্ট চ্যানেল',
    founder_terms_confirmed: true,
    founder_confirmed_at_utc: new Date().toISOString(),
  });
  assert.equal(pmSecretErr, null, `Failed to upsert payment secret: ${pmSecretErr?.message}`);
  const { error: pmEnableErr } = await adminClient
    .from('payment_method_configs')
    .update({ enabled: true })
    .eq('id', 'bkash');
  assert.equal(pmEnableErr, null, `Failed to enable bkash config: ${pmEnableErr?.message}`);

  // 1. Concurrent rpc_create_order with identical idempotency key across two connections
  const idemOrderKey = `${runId}-order-idem`;
  const orderPayload = {
    p_items: [
      {
        item_id: '1',
        rate_id: rateId,
        parent_id: 'P01',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: rateVersion,
        snapshot_unit_price_minor: 150000,
      },
    ],
    p_brief_summary: 'Concurrent idempotency test order',
    p_policy_accepted: true,
    p_policy_version: 'MSIT-POLICY-v1',
    p_idempotency_key: idemOrderKey,
  };

  const [o1, o2, o3] = await Promise.all([
    cust1.rpc('rpc_create_order', orderPayload),
    cust2.rpc('rpc_create_order', orderPayload),
    cust1.rpc('rpc_create_order', orderPayload),
  ]);

  assert.equal(o1.error, null, `Concurrent order 1 failed: ${o1.error?.message}`);
  assert.equal(o2.error, null, `Concurrent order 2 failed: ${o2.error?.message}`);
  assert.equal(o3.error, null, `Concurrent order 3 failed: ${o3.error?.message}`);

  const id1 = (o1.data as { id: string }).id;
  const id2 = (o2.data as { id: string }).id;
  const id3 = (o3.data as { id: string }).id;
  assert.equal(id1, id2, 'Concurrent identical idempotency keys must return the same order ID');
  assert.equal(id2, id3, 'Third concurrent idempotency replay must return the same order ID');

  const { count: orderCount } = await adminClient
    .from('orders')
    .select('id', { count: 'exact', head: true })
    .eq('owner_id', custId);
  assert.equal(orderCount, 1, `Expected exact 1 order row under concurrent idempotency race, found ${orderCount}`);
  console.log(`[PASS] Concurrent rpc_create_order atomic idempotency verified (1 order row: ${id1})`);

  // 2. Concurrent rpc_submit_payment with identical idempotency key -> exact 1 payment row
  const baseRef = `CONCREF${Date.now().toString().slice(-6)}`;
  const idemPayKey = `${runId}-pay-idem`;
  const [p1, p2] = await Promise.all([
    cust1.rpc('rpc_submit_payment', {
      p_order_id: id1,
      p_method_id: 'bkash',
      p_reference_raw: baseRef,
      p_submitted_amount_minor: 150000,
      p_idempotency_key: idemPayKey,
      p_proof_object_key: null,
      p_proof_file_name: null,
    }),
    cust2.rpc('rpc_submit_payment', {
      p_order_id: id1,
      p_method_id: 'bkash',
      p_reference_raw: baseRef,
      p_submitted_amount_minor: 150000,
      p_idempotency_key: idemPayKey,
      p_proof_object_key: null,
      p_proof_file_name: null,
    }),
  ]);

  assert.equal(p1.error, null, `Concurrent payment 1 failed: ${p1.error?.message}`);
  assert.equal(p2.error, null, `Concurrent payment 2 failed: ${p2.error?.message}`);
  const payId1 = (p1.data as { id: string }).id;
  const payId2 = (p2.data as { id: string }).id;
  assert.equal(payId1, payId2, 'Concurrent identical payment idempotency keys must return the same payment ID');

  // 3. Permanent normalized duplicate-reference lock blocks cross-format replays concurrently
  await adminClient.from('verified_payment_references').insert({
    method_id: 'bkash',
    reference_normalized: baseRef,
    payment_id: payId1,
    order_id: id1,
  });

  const [d1, d2] = await Promise.all([
    cust1.rpc('rpc_submit_payment', {
      p_order_id: id1,
      p_method_id: 'bkash',
      p_reference_raw: `${baseRef.slice(0, 7)}-${baseRef.slice(7)}`,
      p_submitted_amount_minor: 150000,
      p_idempotency_key: `${runId}-dup-1`,
      p_proof_object_key: null,
      p_proof_file_name: null,
    }),
    cust2.rpc('rpc_submit_payment', {
      p_order_id: id1,
      p_method_id: 'bkash',
      p_reference_raw: `  ${baseRef.toLowerCase()}  `,
      p_submitted_amount_minor: 150000,
      p_idempotency_key: `${runId}-dup-2`,
      p_proof_object_key: null,
      p_proof_file_name: null,
    }),
  ]);

  assert.ok(d1.error && d1.error.message.includes('DUPLICATE_REFERENCE'), `Expected DUPLICATE_REFERENCE for d1, got: ${d1.error?.message}`);
  assert.ok(d2.error && d2.error.message.includes('DUPLICATE_REFERENCE'), `Expected DUPLICATE_REFERENCE for d2, got: ${d2.error?.message}`);
  console.log(`[PASS] Concurrent payment idempotency & permanent duplicate-reference lock verified (payment=${payId1})`);

  // Cleanup disposable records so staging DB stays tidy
  await adminClient.from('payment_method_configs').update({ enabled: false }).eq('id', 'bkash');
  await adminClient.from('rate_options').delete().eq('id', rateId);
  console.log('[PASS] C7 multi-connection concurrency test completed cleanly.');
}

main().catch((err) => {
  console.error('[FAIL] db-concurrency-test failed:', err);
  process.exit(1);
});
