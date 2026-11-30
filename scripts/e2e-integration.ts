/**
 * MeticulouSaaS IT — Mode C Real Transactional Integration E2E Suite (AG-02)
 *
 * STRICT FAIL-CLOSED INTEGRATION GUARD:
 *  - Requires a live Supabase-backed build running with `VITE_DEMO_MODE=false`.
 *  - NEVER falls back to MockRepository or demo credentials.
 *  - Executes real browser UI flows (playwright-cli + Chromium) AND full customer/founder
 *    transactional journeys (order, proof upload, payment, AAL1/AAL2 TOTP MFA, receipt,
 *    delivery/revision, subscription renewal/refund/reconciliation, quote, cross-tenant isolation).
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const BASE_URL = (process.env.BASE_URL || '').replace(/\/$/, '');
const SUPABASE_URL = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const ALLOW_DESTRUCTIVE_TEST_DB = process.env.ALLOW_DESTRUCTIVE_TEST_DB === 'true';
const EXPECTED_PROJECT_REF = process.env.EXPECTED_SUPABASE_PROJECT_REF || '';

if (!BASE_URL || !SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error(
    '[BLOCKED] Mode C integration E2E requires BASE_URL, SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY (with VITE_DEMO_MODE=false). Refusing to fall back to MockRepository.',
  );
  process.exit(2);
}

const isLocalDisposable = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(SUPABASE_URL);
if (!isLocalDisposable) {
  const hostMatch = SUPABASE_URL.match(/^https:\/\/([a-z0-9-]+)\.supabase\.co/i);
  const actualRef = hostMatch?.[1] ?? '';
  if (!ALLOW_DESTRUCTIVE_TEST_DB || !EXPECTED_PROJECT_REF || actualRef !== EXPECTED_PROJECT_REF) {
    console.error(
      `[BLOCKED] Refusing to run Mode C synthetic fixtures against non-local SUPABASE_URL (${SUPABASE_URL}) without ALLOW_DESTRUCTIVE_TEST_DB=true and matching EXPECTED_SUPABASE_PROJECT_REF.`,
    );
    process.exit(2);
  }
}

const SESSION = `msit-mode-c-${process.pid}`;
const ARTIFACT_DIR = path.resolve('.playwright-cli/mode-c');
fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

function decodeBase32(secret: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = '';
  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    if (idx >= 0) bits += idx.toString(2).padStart(5, '0');
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  return Buffer.from(bytes);
}

function generateTotp(secret: string): string {
  const key = decodeBase32(secret);
  const counter = Math.floor(Date.now() / 1000 / 30);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    (((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff)) %
    1_000_000;
  return String(code).padStart(6, '0');
}

function pw(...args: string[]): string {
  return execFileSync('playwright-cli', [`-s=${SESSION}`, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function evalJson<T>(expr: string): T {
  const raw = pw('eval', `JSON.stringify((() => { ${expr} })())`);
  const match = raw.match(/### Result\s*\n([\s\S]*?)(?:\n### |\s*$)/);
  const payload = match ? match[1].trim() : raw.trim();
  const parsedOnce = JSON.parse(payload);
  return typeof parsedOnce === 'string' ? (JSON.parse(parsedOnce) as T) : (parsedOnce as T);
}

async function waitFor<T>(fn: () => T | null | false, timeoutMs = 10000, label = 'condition'): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = fn();
    if (res) return res;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for ${label}`);
}

async function createAuthedUser(
  adminClient: SupabaseClient,
  email: string,
  password: string,
): Promise<{ client: SupabaseClient; userId: string }> {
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
  if (signErr || !signed.user) throw signErr ?? new Error(`Failed to sign in ${email}`);
  return { client, userId: created?.user?.id || signed.user.id };
}

async function runModeC(): Promise<void> {
  const runId = `ag02e2e-${Date.now()}`;
  const password = `ModeCPass!${Date.now()}`;
  const custAEmail = `${runId}-custa@example.invalid`;
  const custBEmail = `${runId}-custb@example.invalid`;
  const founderEmail = `${runId}-founder@example.invalid`;

  const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const custA = await createAuthedUser(adminClient, custAEmail, password);
  const custB = await createAuthedUser(adminClient, custBEmail, password);
  const founder = await createAuthedUser(adminClient, founderEmail, password);

  const { data: prevFounders } = await adminClient.from('founder_roles').select('user_id').eq('active', true);
  await adminClient.from('founder_roles').update({ active: false }).eq('active', true);
  await adminClient.from('founder_roles').upsert({ user_id: founder.userId, role: 'FOUNDER_ADMIN', active: true });

  const fixedRateId = `E2E-FIX-${Date.now()}`;
  const fixedRateVer = `e2e-fix-v1-${Date.now()}`;
  const subRateId = `E2E-SUB-${Date.now()}`;
  const subRateVer = `e2e-sub-v1-${Date.now()}`;
  const uploadedKeys: string[] = [];

  try {
    // Seed disposable approved fixed & subscription rates + enabled bkash
    await adminClient.from('rate_options').insert([
      {
        id: fixedRateId,
        parent_id: 'T01',
        kind: 'PLAN_TIER',
        name_en: 'Mode C Fixed Service',
        name_bn: 'মোড সি ফিক্সড সেবা',
        mode: 'fixed',
        unit: 'project',
        unit_bn: 'প্রজেক্ট',
        quote_basis_qty: 1,
        scope_en: 'Mode C E2E fixed scope',
        scope_bn: 'মোড সি স্কোপ',
        draft_bn: false,
        source_release_status: 'APPROVED',
        active: true,
        price_minor: 100000,
        currency: 'BDT',
        price_version: fixedRateVer,
        is_recurring: false,
        billing_period: 'one_time',
        included_qty: 0,
      },
      {
        id: subRateId,
        parent_id: 'P01',
        kind: 'PLAN_TIER',
        name_en: 'Mode C Recurring Plan',
        name_bn: 'মোড সি সাবস্ক্রিপশন',
        mode: 'fixed',
        unit: 'month',
        unit_bn: 'মাস',
        quote_basis_qty: 1,
        scope_en: 'Mode C E2E subscription scope',
        scope_bn: 'মোড সি সাবস্ক্রিপশন স্কোপ',
        draft_bn: false,
        source_release_status: 'APPROVED',
        active: true,
        price_minor: 500000,
        currency: 'BDT',
        price_version: subRateVer,
        is_recurring: true,
        billing_period: 'month',
        included_qty: 0,
      },
    ]);

    await adminClient.from('payment_method_secrets').upsert({
      method_id: 'bkash',
      account_type: 'MERCHANT',
      destination_account: '01711000003',
      destination_wallet_masked: '*******0003',
      destination_instructions_en: 'Mode C synthetic bKash receiver',
      destination_instructions_bn: 'মোড সি সিন্থেটিক বিকাশ',
      founder_terms_confirmed: true,
      founder_confirmed_at_utc: new Date().toISOString(),
    });
    await adminClient.from('payment_method_configs').update({ enabled: true }).eq('id', 'bkash');

    // 1. Customer A creates order, uploads proof, submits payment
    const { data: ordData, error: ordErr } = await custA.client.rpc('rpc_create_order', {
      p_items: [
        {
          item_id: '1',
          rate_id: fixedRateId,
          parent_id: 'T01',
          requested_qty: 1,
          addons: [],
          snapshot_price_version: fixedRateVer,
          snapshot_unit_price_minor: 100000,
        },
      ],
      p_brief_summary: 'Mode C transactional order',
      p_policy_accepted: true,
      p_policy_version: 'MSIT-POLICY-v1',
      p_idempotency_key: `${runId}-ord-1`,
    });
    assert.equal(ordErr, null, `Customer A rpc_create_order failed: ${ordErr?.message}`);
    const orderId = (ordData as { id: string; order_code: string }).id;
    const orderCode = (ordData as { id: string; order_code: string }).order_code;

    const proofKey = `owners/${custA.userId}/orders/${orderId}/proofs/${runId}-proof.png`;
    uploadedKeys.push(proofKey);
    const { error: upErr } = await custA.client.storage
      .from('msit-private')
      .upload(proofKey, TINY_PNG, { contentType: 'image/png', upsert: true });
    assert.equal(upErr, null, `Proof upload failed: ${upErr?.message}`);

    const trxRef = `MODEC${Date.now().toString().slice(-6)}`;
    const { data: payData, error: payErr } = await custA.client.rpc('rpc_submit_payment', {
      p_order_id: orderId,
      p_method_id: 'bkash',
      p_reference_raw: trxRef,
      p_submitted_amount_minor: 100000,
      p_proof_file_name: `${runId}-proof.png`,
      p_proof_object_key: proofKey,
      p_idempotency_key: `${runId}-pay-1`,
    });
    assert.equal(payErr, null, `Customer A rpc_submit_payment failed: ${payErr?.message}`);
    const payId = (payData as { id: string }).id;

    // 2. Founder AAL1 blocked -> enroll real TOTP -> AAL2 verifies payment -> 1 receipt
    const { error: aal1Err } = await founder.client.rpc('rpc_admin_verify_payment', {
      p_payment_id: payId,
      p_verified_amount_minor: 100000,
      p_ledger_note: 'Should fail under AAL1',
      p_idempotency_key: `${runId}-ver-aal1`,
    });
    assert.ok(aal1Err && aal1Err.message.includes('FORBIDDEN'), 'Founder AAL1 must be blocked from verifying payment');

    const { data: enrollData, error: enrollErr } = await founder.client.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: `ModeC-TOTP-${runId}`,
    });
    assert.equal(enrollErr, null, `Founder TOTP enroll failed: ${enrollErr?.message}`);
    const { data: chalData } = await founder.client.auth.mfa.challenge({ factorId: enrollData!.id });
    const { error: verMfaErr } = await founder.client.auth.mfa.verify({
      factorId: enrollData!.id,
      challengeId: chalData!.id,
      code: generateTotp(enrollData!.totp.secret),
    });
    assert.equal(verMfaErr, null, `Founder MFA verify failed: ${verMfaErr?.message}`);

    const { data: verData, error: verErr } = await founder.client.rpc('rpc_admin_verify_payment', {
      p_payment_id: payId,
      p_verified_amount_minor: 100000,
      p_ledger_note: 'Mode C verified payment',
      p_idempotency_key: `${runId}-ver-aal2`,
    });
    assert.equal(verErr, null, `Founder AAL2 verify payment failed: ${verErr?.message}`);
    assert.ok((verData as { receipt?: { receipt_number?: string } }).receipt?.receipt_number, 'Receipt must be issued');

    // 3. Delivery v1 -> Customer revision request -> Delivery v2 (v1 superseded) -> Customer approve -> COMPLETED
    const deliv1Key = `deliveries/${orderId}/${runId}-v1.png`;
    const deliv2Key = `deliveries/${orderId}/${runId}-v2.png`;
    uploadedKeys.push(deliv1Key, deliv2Key);
    await adminClient.storage.from('msit-private').upload(deliv1Key, TINY_PNG, { contentType: 'image/png', upsert: true });
    await adminClient.storage.from('msit-private').upload(deliv2Key, TINY_PNG, { contentType: 'image/png', upsert: true });

    const { data: d1, error: d1Err } = await founder.client.rpc('rpc_admin_publish_delivery', {
      p_order_id: orderId,
      p_version_label: 'v1.0',
      p_file_name: `${runId}-v1.png`,
      p_file_size_bytes: TINY_PNG.length,
      p_storage_object_key: deliv1Key,
      p_notes: 'Initial delivery v1',
      p_idempotency_key: `${runId}-deliv-1`,
    });
    assert.equal(d1Err, null, `Publish delivery v1 failed: ${d1Err?.message}`);
    const deliv1Id = (d1 as { id: string }).id;

    const { error: revErr } = await custA.client.rpc('rpc_submit_delivery_feedback', {
      p_order_id: orderId,
      p_delivery_id: deliv1Id,
      p_decision: 'REVISION_REQUESTED',
      p_feedback: 'Please adjust header spacing',
    });
    assert.equal(revErr, null, `Customer revision request failed: ${revErr?.message}`);

    const { data: d2, error: d2Err } = await founder.client.rpc('rpc_admin_publish_delivery', {
      p_order_id: orderId,
      p_version_label: 'v2.0',
      p_file_name: `${runId}-v2.png`,
      p_file_size_bytes: TINY_PNG.length,
      p_storage_object_key: deliv2Key,
      p_notes: 'Corrected delivery v2',
      p_idempotency_key: `${runId}-deliv-2`,
    });
    assert.equal(d2Err, null, `Publish delivery v2 failed: ${d2Err?.message}`);
    const deliv2Id = (d2 as { id: string }).id;

    const { error: appErr } = await custA.client.rpc('rpc_submit_delivery_feedback', {
      p_order_id: orderId,
      p_delivery_id: deliv2Id,
      p_decision: 'APPROVED',
      p_feedback: 'Approved final delivery',
    });
    assert.equal(appErr, null, `Customer delivery approval failed: ${appErr?.message}`);

    // 4. Subscription purchase -> verify -> activate -> renewal -> partial refund -> UNDERFUNDED_REVIEW -> reconcile
    const { data: subOrd } = await custA.client.rpc('rpc_create_order', {
      p_items: [
        {
          item_id: '1',
          rate_id: subRateId,
          parent_id: 'P01',
          requested_qty: 1,
          addons: [],
          snapshot_price_version: subRateVer,
          snapshot_unit_price_minor: 500000,
        },
      ],
      p_brief_summary: 'Mode C subscription order',
      p_policy_accepted: true,
      p_policy_version: 'MSIT-POLICY-v1',
      p_idempotency_key: `${runId}-sub-ord`,
    });
    const subOrderId = (subOrd as { id: string }).id;
    const { data: subPay } = await custA.client.rpc('rpc_submit_payment', {
      p_order_id: subOrderId,
      p_method_id: 'bkash',
      p_reference_raw: `MODESUB${Date.now().toString().slice(-6)}`,
      p_submitted_amount_minor: 500000,
      p_proof_file_name: null,
      p_proof_object_key: null,
      p_idempotency_key: `${runId}-sub-pay`,
    });
    const subPayId = (subPay as { id: string }).id;
    const { error: subVerErr } = await founder.client.rpc('rpc_admin_verify_payment', {
      p_payment_id: subPayId,
      p_verified_amount_minor: 500000,
      p_ledger_note: 'Mode C subscription payment verified',
      p_idempotency_key: `${runId}-sub-ver`,
    });
    assert.equal(subVerErr, null, `Subscription initial payment verification failed: ${subVerErr?.message}`);

    const { data: subRow } = await adminClient.from('subscriptions').select('id, period_end_utc').eq('linked_order_id', subOrderId).single();
    assert.ok(subRow, 'Subscription record must exist for linked order');

    const { error: act1Err } = await founder.client.rpc('rpc_admin_activate_subscription', {
      p_subscription_id: subRow!.id,
      p_idempotency_key: `${runId}-sub-act`,
    });
    assert.equal(act1Err, null, `Initial subscription activation failed: ${act1Err?.message}`);

    // Cycle 1: Capture initial period start/end and assert exact FIXED_30_DAYS duration
    const FIXED_30_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
    const { data: subAfterAct1 } = await adminClient.from('subscriptions').select('status, period_start_utc, period_end_utc').eq('id', subRow!.id).single();
    assert.equal(subAfterAct1!.status, 'ACTIVE');
    const periodStart1 = new Date(subAfterAct1!.period_start_utc).getTime();
    const periodEnd1 = new Date(subAfterAct1!.period_end_utc).getTime();
    assert.equal(periodEnd1 - periodStart1, FIXED_30_DAYS_MS, `Cycle 1 duration must equal exact FIXED_30_DAYS (${FIXED_30_DAYS_MS}ms)`);

    // Customer requests renewal -> distinct renewal order created
    const { error: renErr } = await custA.client.rpc('rpc_request_subscription_renewal', {
      p_subscription_id: subRow!.id,
      p_policy_accepted: true,
      p_policy_version: 'MSIT-POLICY-v1',
      p_idempotency_key: `${runId}-sub-ren`,
    });
    assert.equal(renErr, null, `Subscription renewal request failed: ${renErr?.message}`);

    const { data: renReq } = await adminClient
      .from('renewal_requests')
      .select('renewal_order_id, status')
      .eq('subscription_id', subRow!.id)
      .eq('status', 'PENDING')
      .single();
    assert.ok(renReq?.renewal_order_id, 'Pending renewal request with distinct renewal_order_id must exist');

    // Pay distinct renewal order & verify
    const { data: renPay, error: renPayErr } = await custA.client.rpc('rpc_submit_payment', {
      p_order_id: renReq!.renewal_order_id,
      p_method_id: 'bkash',
      p_reference_raw: `MODEREN${Date.now().toString().slice(-6)}`,
      p_submitted_amount_minor: 500000,
      p_proof_file_name: null,
      p_proof_object_key: null,
      p_idempotency_key: `${runId}-ren-pay`,
    });
    assert.equal(renPayErr, null, `Renewal payment submission failed: ${renPayErr?.message}`);
    const renPayId = (renPay as { id: string }).id;

    const { error: renVerErr } = await founder.client.rpc('rpc_admin_verify_payment', {
      p_payment_id: renPayId,
      p_verified_amount_minor: 500000,
      p_ledger_note: 'Mode C subscription renewal payment verified',
      p_idempotency_key: `${runId}-ren-ver`,
    });
    assert.equal(renVerErr, null, `Renewal payment verification failed: ${renVerErr?.message}`);

    // Activate cycle #2 & verify period end extended by 30 days
    const { error: act2Err } = await founder.client.rpc('rpc_admin_activate_subscription', {
      p_subscription_id: subRow!.id,
      p_idempotency_key: `${runId}-sub-act-2`,
    });
    assert.equal(act2Err, null, `Cycle 2 activation failed: ${act2Err?.message}`);

    const { data: subAfterAct2 } = await adminClient.from('subscriptions').select('status, period_start_utc, period_end_utc').eq('id', subRow!.id).single();
    assert.equal(subAfterAct2!.status, 'ACTIVE');
    const periodEnd2 = new Date(subAfterAct2!.period_end_utc).getTime();
    assert.equal(periodEnd2 - periodEnd1, FIXED_30_DAYS_MS, `Cycle 2 period end (${periodEnd2}) must extend cycle 1 (${periodEnd1}) by exact FIXED_30_DAYS`);

    // Duplicate activation without fresh payment is rejected
    const { error: dupActErr } = await founder.client.rpc('rpc_admin_activate_subscription', {
      p_subscription_id: subRow!.id,
      p_idempotency_key: `${runId}-sub-act-dup`,
    });
    assert.ok(dupActErr, 'Duplicate activation without fresh payment must be rejected');

    // Partial refund on renewal order triggers UNDERFUNDED_REVIEW
    const { error: refErr } = await founder.client.rpc('rpc_admin_refund_payment', {
      p_payment_id: renPayId,
      p_refund_amount_minor: 200000,
      p_reason: 'Mode C partial refund test on renewal',
      p_refund_reference: `REF-${runId}`,
      p_idempotency_key: `${runId}-sub-ref`,
    });
    assert.equal(refErr, null, `Partial refund failed: ${refErr?.message}`);

    const { data: underfunded } = await adminClient
      .from('subscriptions')
      .select('entitlement_status')
      .eq('id', subRow!.id)
      .single();
    assert.equal(underfunded!.entitlement_status, 'UNDERFUNDED_REVIEW');

    const { error: recErr } = await founder.client.rpc('rpc_admin_reconcile_subscription_entitlement', {
      p_subscription_id: subRow!.id,
      p_action: 'APPROVE_EXCEPTION',
      p_reason: 'Mode C founder exception',
    });
    assert.equal(recErr, null, `Entitlement reconciliation failed: ${recErr?.message}`);

    // 5. Quote journey & Cross-tenant isolation (Customer B)
    const { data: qData } = await custA.client.rpc('rpc_request_quote', {
      p_items: [{ rate_id: fixedRateId, requested_qty: 1 }],
      p_brief_notes: 'Mode C quote request',
    });
    const quoteId = (qData as { id: string }).id;
    const { error: offerErr } = await founder.client.rpc('rpc_admin_offer_quote', {
      p_quote_id: quoteId,
      p_offered_amount_minor: 250000,
      p_offer_notes: 'Mode C bounded quote offer',
      p_expiry_days: 14,
    });
    assert.equal(offerErr, null, `Founder offer quote failed: ${offerErr?.message}`);
    const { error: qAccErr } = await custA.client.rpc('rpc_accept_quote', {
      p_quote_id: quoteId,
      p_policy_accepted: true,
      p_policy_version: 'MSIT-POLICY-v1',
      p_idempotency_key: `${runId}-quote-acc`,
    });
    assert.equal(qAccErr, null, `Quote acceptance failed: ${qAccErr?.message}`);

    const { data: custBOrders } = await custB.client.from('orders').select('id').eq('id', orderId);
    assert.equal(custBOrders?.length ?? 0, 0, 'Customer B must not see Customer A orders');

    // 6. Real Browser Verification (VITE_DEMO_MODE=false)
    pw('open', `${BASE_URL}/`);
    pw('resize', '1440', '900');

    const bootCheck = await waitFor(() => {
      const res = evalJson<{ hasBrand: boolean; hasDemoLeak: boolean; overflowPx: number }>(`
        const txt = document.body.innerText;
        return {
          hasBrand: txt.includes('MeticulouSaaS IT'),
          hasDemoLeak: txt.includes('CUSTOMER #1') || txt.includes('DEMO_NON_LEGAL_RECEIPT'),
          overflowPx: document.documentElement.scrollWidth - window.innerWidth,
        };
      `);
      return res.hasBrand ? res : null;
    }, 10000, 'Mode C landing page');
    assert.equal(bootCheck.hasDemoLeak, false, 'Demo fixtures leaked into Mode C VITE_DEMO_MODE=false build');
    assert.ok(bootCheck.overflowPx <= 1, `Horizontal overflow on Mode C home: ${bootCheck.overflowPx}px`);
    pw('screenshot', `--filename=${path.join(ARTIFACT_DIR, 'mode-c-home.png')}`);

    // Verify Solution Finder -> canonical /quotes/new continuity via scoped CTA click
    let finderQuotePath: { href: string | null };
    try {
      finderQuotePath = await waitFor(() => {
        return evalJson<{ href: string | null }>(`
          const link = document.querySelector('[data-testid="solution-finder-quote-cta"]');
          if (!link) return null;
          const href = link.getAttribute('href') || '';
          return href.startsWith('/quotes/new') ? { href } : null;
        `);
      }, 8000, 'Solution Finder /quotes/new CTA');
    } catch (err) {
      const diag = evalJson<Record<string, unknown>>(`
        return {
          url: window.location.href,
          hasBrand: document.body.innerText.includes('MeticulouSaaS IT'),
          hasSolutionFinder: Boolean(document.querySelector('[data-testid="solution-finder"]')),
          hasQuoteCta: Boolean(document.querySelector('[data-testid="solution-finder-quote-cta"]')),
          loadingVisible: document.body.innerText.includes('Loading'),
          bodyPreview: document.body.innerText.slice(0, 600),
        };
      `);
      try {
        pw('screenshot', `--filename=${path.join(ARTIFACT_DIR, 'mode-c-finder-cta-failure.png')}`);
      } catch {
        // ignore screenshot failure
      }
      throw new Error(`${err instanceof Error ? err.message : String(err)}\nDiagnostics: ${JSON.stringify(diag)}`);
    }
    assert.ok(finderQuotePath.href && finderQuotePath.href.startsWith('/quotes/new?objective='), `Unexpected finder quote href: ${finderQuotePath.href}`);
    evalJson(`
      const link = document.querySelector('[data-testid="solution-finder-quote-cta"]');
      link.click();
      return true;
    `);
    await waitFor(() => {
      const p = evalJson<{ path: string }>('return { path: window.location.pathname };').path;
      return p === '/quotes/new' ? p : null;
    }, 8000, 'Navigation to /quotes/new from Solution Finder CTA click');

    pw('goto', `${BASE_URL}/login`);
    const loginForm = await waitFor(() => {
      const res = evalJson<{ hasDemoBtn: boolean; hasEmailInput: boolean }>(`
        const txt = document.body.innerText;
        return {
          hasDemoBtn: txt.includes('CUSTOMER #1') || txt.includes('FOUNDER_ADMIN'),
          hasEmailInput: Boolean(document.querySelector('input[type="email"]')),
        };
      `);
      return res.hasEmailInput ? res : null;
    }, 10000, 'Mode C /login form');
    assert.equal(loginForm.hasDemoBtn, false, 'Mode C /login must not render Demo quick-login buttons');

    evalJson(`
      const emailEl = document.querySelector('input[type="email"]');
      const passEl = document.querySelector('input[type="password"]');
      const form = emailEl?.closest('form');
      const setVal = (el, val) => {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
        setter?.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      setVal(emailEl, ${JSON.stringify(custAEmail)});
      setVal(passEl, ${JSON.stringify(password)});
      form?.requestSubmit();
      return true;
    `);

    await waitFor(() => {
      const url = evalJson<{ path: string }>('return { path: window.location.pathname };').path;
      return url.startsWith('/app') ? url : null;
    }, 12000, 'Customer A redirect to /app after login');

    pw('goto', `${BASE_URL}/app/orders`);
    await waitFor(() => {
      const txt = evalJson<{ txt: string }>('return { txt: document.body.innerText };').txt;
      return txt.includes(orderCode) ? txt : null;
    }, 10000, `Customer A real order ${orderCode} rendered on /app/orders`);
    pw('screenshot', `--filename=${path.join(ARTIFACT_DIR, 'mode-c-customer-orders.png')}`);

    // Verify OrderDetail structured brief & scope card
    pw('goto', `${BASE_URL}/app/orders/${orderId}`);
    await waitFor(() => {
      const txt = evalJson<{ txt: string }>('return { txt: document.body.innerText };').txt;
      return txt.includes(orderCode) && (txt.includes('Project Brief & Purchased Scope') || txt.includes('প্রজেক্ট ব্রিফ ও স্কোপ'))
        ? txt
        : null;
    }, 10000, `Customer A order detail ${orderCode} structured brief card`);

    // Verify authenticated Finder -> Quote Desk UI submission via real button click & DB assertion
    const uniqueUiBrief = `Mode C browser UI structured quote ${runId}`;
    const { data: preQuotes } = await adminClient
      .from('quotes')
      .select('id')
      .eq('owner_id', custA.userId)
      .ilike('brief_notes', `%${uniqueUiBrief}%`);
    assert.equal((preQuotes ?? []).length, 0, 'Unique UI brief must not pre-exist before submission');

    pw('goto', `${BASE_URL}${finderQuotePath.href}`);
    await waitFor(() => {
      const hasBrief = evalJson<{ ok: boolean }>(`
        const ta = document.querySelector('#quote-brief');
        const txt = document.body.innerText;
        return { ok: Boolean(ta) && (txt.includes('Discovery Context:') || txt.includes('ডিসকভারি প্রসঙ্গ:')) };
      `);
      return hasBrief.ok ? true : null;
    }, 10000, 'Authenticated /quotes/new discovery context');
    evalJson(`
      const ta = document.querySelector('#quote-brief');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
      setter?.call(ta, ${JSON.stringify(uniqueUiBrief)});
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      ta.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    `);
    const submitBtnCheck = await waitFor(() => {
      return evalJson<{ ready: boolean }>(`
        const btn = document.querySelector('form button[type="submit"]');
        return btn && !btn.disabled ? { ready: true } : null;
      `);
    }, 5000, 'Enabled quote submit button for empty-cart brief');
    assert.equal(submitBtnCheck.ready, true, 'Submit button must be enabled when brief >= 5 chars');
    evalJson(`
      const btn = document.querySelector('form button[type="submit"]');
      btn.click();
      return true;
    `);
    await waitFor(() => {
      const txt = evalJson<{ txt: string }>('return { txt: document.body.innerText };').txt;
      return txt.includes(uniqueUiBrief) ? txt : null;
    }, 10000, 'Submitted unique UI quote rendered in /quotes/new');

    const { data: persistedUiQuotes, error: uiQtErr } = await adminClient
      .from('quotes')
      .select('id, owner_id, state, brief_notes')
      .eq('owner_id', custA.userId)
      .ilike('brief_notes', `%${uniqueUiBrief}%`);
    assert.equal(uiQtErr, null);
    assert.equal((persistedUiQuotes ?? []).length, 1, 'Expected exactly 1 new persisted quote from UI');
    assert.equal(persistedUiQuotes![0].state, 'REQUESTED');
    assert.ok(persistedUiQuotes![0].brief_notes.includes('Objective:'), 'Persisted brief must retain Finder objective');

    // Verify PWA Cache Storage asynchronously without caching private Supabase API/Storage responses
    evalJson(`
      window.__msitCacheAudit = { done: false, supported: 'caches' in window, leakedKeys: [], error: null };
      if (!('caches' in window)) {
        window.__msitCacheAudit.done = true;
        return true;
      }
      (async () => {
        try {
          const names = await caches.keys();
          const leaked = [];
          for (const name of names) {
            const cache = await caches.open(name);
            const reqs = await cache.keys();
            for (const r of reqs) {
              if (r.url.includes('/rest/v1/') || r.url.includes('/auth/v1/') || r.url.includes('msit-private') || r.url.includes('payment-qr')) {
                leaked.push(r.url);
              }
            }
          }
          window.__msitCacheAudit = { done: true, supported: true, leakedKeys: leaked, error: null };
        } catch (err) {
          window.__msitCacheAudit = { done: true, supported: true, leakedKeys: [], error: String(err) };
        }
      })();
      return true;
    `);
    const cacheAudit = await waitFor(() => {
      const state = evalJson<{ done: boolean; supported: boolean; leakedKeys: string[]; error: string | null }>(
        'return window.__msitCacheAudit || { done: false, supported: false, leakedKeys: [], error: null };',
      );
      return state.done ? state : null;
    }, 8000, 'Async PWA Cache Storage audit');
    assert.equal(cacheAudit.supported, true, 'PWA Cache Storage API must be supported in verification browser');
    assert.equal(cacheAudit.error, null, `PWA cache audit threw error: ${cacheAudit.error}`);
    assert.deepEqual(cacheAudit.leakedKeys, [], 'PWA Cache Storage must never cache private Supabase API or Storage URLs');

    pw('goto', `${BASE_URL}/admin`);
    const adminBlocked = await waitFor(() => {
      return evalJson<{ blocked: boolean; path: string }>(`
        const txt = document.body.innerText;
        const deniedText =
          txt.includes('Founder Access Required') ||
          txt.includes('Access Denied') ||
          txt.includes('Sign in') ||
          txt.includes('ফাউন্ডার') ||
          txt.includes('লগইন');
        const noFounderData =
          !txt.includes('Gross Verified Receipts') &&
          !txt.includes('Pending Payments') &&
          !txt.includes('Catalog Governance');
        return deniedText && noFounderData ? { blocked: true, path: window.location.pathname } : null;
      `);
    }, 8000, 'Customer A blocked from /admin');
    assert.equal(adminBlocked.blocked, true);

    const { data: custAFounderRoles, error: founderRoleQueryErr } = await custA.client
      .from('founder_roles')
      .select('user_id, active');
    assert.equal(
      (custAFounderRoles ?? []).length,
      0,
      `Customer A must not read founder_roles (err=${founderRoleQueryErr?.message ?? 'none'})`,
    );

    // Complete enrollment through the same account screen available to the founder.
    // Use only the disposable account. Keep its one-time setup material out of logs and screenshots.
    pw('goto', `${BASE_URL}/app/security`);
    await waitFor(() => evalJson<boolean>(`
      const form = document.querySelector('[data-testid="authenticator-form"]');
      if (!form) return false;
      form.requestSubmit();
      return true;
    `), 10000, 'Authenticator enrollment form');
    const setupKey = await waitFor(() => evalJson<string | null>(
      'return document.querySelector("[data-testid=authenticator-form] code")?.textContent || null;'
    ), 10000, 'Disposable authenticator enrollment');
    const otp = generateTotp(setupKey);
    evalJson(`
      const input = document.querySelector('input[autocomplete="one-time-code"]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(otp)});
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    `);
    evalJson('document.querySelector("[data-testid=authenticator-form]").requestSubmit(); return true;');
    await waitFor(() => evalJson<boolean>('return Boolean(document.querySelector("[data-testid=authenticator-verified]"));'),
      10000, 'Verified account session');

    // Browser founder acceptance uses the same disposable founder whose RPCs were checked above.
    pw('goto', `${BASE_URL}/app/security`);
    evalJson(`
      const button = [...document.querySelectorAll('button')].find(el => /Sign Out|সাইন আউট/i.test(el.textContent || ''));
      button?.click();
      return Boolean(button);
    `);
    await waitFor(() => evalJson<boolean>('return !document.body.innerText.includes("Two-step verification is complete");'),
      10000, 'Customer sign-out');
    pw('goto', `${BASE_URL}/login`);
    await waitFor(() => evalJson<boolean>('return Boolean(document.querySelector("input[type=email]"));'),
      10000, 'Founder login form');
    evalJson(`
      const setValue = (el, value) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const email = document.querySelector('input[type=email]');
      const password = document.querySelector('input[type=password]');
      setValue(email, ${JSON.stringify(founderEmail)});
      setValue(password, ${JSON.stringify(password)});
      email.closest('form').requestSubmit();
      return true;
    `);
    await waitFor(() => evalJson<boolean>('return window.location.pathname === "/admin";'),
      10000, 'Founder login redirect');
    assert.equal(evalJson<boolean>('return !document.body.innerText.includes("Gross Verified Receipts");'), true,
      'Founder AAL1 browser must not expose admin queues');
    pw('goto', `${BASE_URL}/app/security`);
    await waitFor(() => evalJson<boolean>('return Boolean(document.querySelector("[data-testid=authenticator-form]"));'),
      10000, 'Founder authenticator form');
    evalJson('document.querySelector("[data-testid=authenticator-form]").requestSubmit(); return true;');
    await waitFor(() => evalJson<boolean>('return Boolean(document.querySelector("input[autocomplete=one-time-code]"));'),
      10000, 'Founder existing factor');
    evalJson(`
      const input = document.querySelector('input[autocomplete=one-time-code]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(generateTotp(enrollData!.totp.secret))});
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.closest('form').requestSubmit();
      return true;
    `);
    await waitFor(() => evalJson<boolean>('return Boolean(document.querySelector("[data-testid=authenticator-verified]"));'),
      10000, 'Founder browser AAL2');
    pw('goto', `${BASE_URL}/admin`);
    try {
      await waitFor(() => evalJson<boolean>(
        'return document.body.innerText.includes("Gross Verified Receipts") || document.body.innerText.includes("মোট যাচাইকৃত প্রাপ্তি");',
      ),
        10000, 'Founder Command Center after AAL2');
    } catch (error) {
      const state = evalJson<{ path: string; text: string }>(
        'return { path: location.pathname, text: document.querySelector("main")?.innerText.slice(0, 450) || "" };',
      );
      throw new Error(`${String(error)}; founder UI ${JSON.stringify(state)}`);
    }
    console.log('[PASS] Founder browser login, AAL1 restriction, existing factor AAL2 and Command Center access.');

    const consoleErrorsRaw = pw('console', 'error');
    const errorLines = consoleErrorsRaw
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith('###') && !l.includes('Total messages') && !l.includes('Returning 0'));
    assert.equal(errorLines.length, 0, `Unexpected console errors in Mode C integration run:\n${errorLines.join('\n')}`);
    console.log(`[PASS] Mode C full transactional browser + backend E2E passed (order=${orderCode}).`);
  } finally {
    try {
      pw('close');
    } catch {
      // ignore
    }
    await adminClient.from('payment_method_configs').update({ enabled: false }).eq('id', 'bkash');
    if (uploadedKeys.length > 0) {
      await adminClient.storage.from('msit-private').remove(uploadedKeys);
    }
    await adminClient.from('rate_options').delete().in('id', [fixedRateId, subRateId]);
    await adminClient.from('founder_roles').update({ active: false }).eq('user_id', founder.userId);
    if (prevFounders && prevFounders.length > 0) {
      await adminClient.from('founder_roles').update({ active: true }).eq('user_id', prevFounders[0].user_id);
    }
  }
}

runModeC().catch((err) => {
  console.error('[FAIL] Mode C integration E2E failed:', err);
  process.exit(1);
});
