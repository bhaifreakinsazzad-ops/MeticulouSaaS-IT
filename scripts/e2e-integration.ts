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

function toHostReachableUrl(signedUrl: string): string {
  if (!isLocalDisposable) return signedUrl;
  const parsed = new URL(signedUrl);
  const base = new URL(SUPABASE_URL);
  parsed.protocol = base.protocol;
  parsed.host = base.host;
  return parsed.toString();
}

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

function generateTotp(secret: string, counterOffset = 0): string {
  const key = decodeBase32(secret);
  const counter = Math.floor(Date.now() / 1000 / 30) + counterOffset;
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

function browserFill(selector: string, value: string): void {
  const result = evalJson<{ ok: boolean; reason?: string }>(`
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el || !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
      return { ok: false, reason: 'missing input' };
    }
    if (el.disabled || el.getClientRects().length === 0) return { ok: false, reason: 'input is not actionable' };
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return { ok: true };
  `);
  assert.equal(result.ok, true, `Could not fill visible control ${selector}: ${result.reason ?? 'unknown'}`);
}

function browserClick(selector: string): void {
  const result = evalJson<{ ok: boolean; reason?: string }>(`
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!(el instanceof HTMLElement)) return { ok: false, reason: 'missing element' };
    if (el.getClientRects().length === 0) return { ok: false, reason: 'element is not visible' };
    if ('disabled' in el && el.disabled) return { ok: false, reason: 'element is disabled' };
    el.click();
    return { ok: true };
  `);
  assert.equal(result.ok, true, `Could not click visible control ${selector}: ${result.reason ?? 'unknown'}`);
}

function browserCheck(selector: string): void {
  const result = evalJson<{ ok: boolean; reason?: string }>(`
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!(el instanceof HTMLInputElement) || el.type !== 'checkbox') return { ok: false, reason: 'missing checkbox' };
    if (el.disabled || el.getClientRects().length === 0) return { ok: false, reason: 'checkbox is not actionable' };
    if (!el.checked) el.click();
    return { ok: el.checked };
  `);
  assert.equal(result.ok, true, `Could not check visible control ${selector}: ${result.reason ?? 'unknown'}`);
}

function browserSelect(selector: string, value: string): void {
  const result = evalJson<{ ok: boolean; reason?: string }>(`
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!(el instanceof HTMLSelectElement)) return { ok: false, reason: 'missing select' };
    if (el.disabled || el.getClientRects().length === 0) return { ok: false, reason: 'select is not actionable' };
    el.value = ${JSON.stringify(value)};
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return { ok: el.value === ${JSON.stringify(value)} };
  `);
  assert.equal(result.ok, true, `Could not select visible control ${selector}: ${result.reason ?? 'unknown'}`);
}

function browserUpload(selector: string, fileName: string, mimeType: string, bytes: Buffer): void {
  const result = evalJson<{ ok: boolean; reason?: string }>(`
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!(el instanceof HTMLInputElement) || el.type !== 'file') return { ok: false, reason: 'missing file input' };
    if (el.disabled || el.getClientRects().length === 0) return { ok: false, reason: 'file input is not actionable' };
    const raw = atob(${JSON.stringify(bytes.toString('base64'))});
    const payload = Uint8Array.from(raw, c => c.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([payload], ${JSON.stringify(fileName)}, { type: ${JSON.stringify(mimeType)} }));
    Object.defineProperty(el, 'files', { configurable: true, value: transfer.files });
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return { ok: el.files?.length === 1 };
  `);
  assert.equal(result.ok, true, `Could not attach file through ${selector}: ${result.reason ?? 'unknown'}`);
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

async function browserLogin(email: string, password: string, expectedPath: '/app' | '/admin'): Promise<void> {
  pw('goto', `${BASE_URL}/login`);
  await waitFor(
    () => evalJson<boolean>('return Boolean(document.querySelector("input[type=email]"));') ? true : null,
    10000,
    `Login form for ${expectedPath}`,
  );
  browserFill('input[type=email]', email);
  browserFill('input[type=password]', password);
  browserClick('form button[type=submit]');
  await waitFor(
    () => evalJson<boolean>(`return location.pathname === ${JSON.stringify(expectedPath)};`) ? true : null,
    12000,
    `Login redirect to ${expectedPath}`,
  );
}

async function browserSignOut(): Promise<void> {
  pw('goto', `${BASE_URL}/app/security`);
  await waitFor(() => {
    const clicked = evalJson<boolean>(`
      const button = [...document.querySelectorAll('button')].find(el => /Sign Out|সাইন আউট/i.test(el.textContent || ''));
      if (!button || button.getClientRects().length === 0) return false;
      button.click();
      return true;
    `);
    return clicked ? true : null;
  }, 10000, 'Visible account sign-out control');
  await waitFor(
    () => evalJson<boolean>('return !document.body.innerText.includes("Two-step verification is complete");') ? true : null,
    10000,
    'Signed-out browser session',
  );
}

async function browserElevateFounder(secret: string): Promise<void> {
  pw('goto', `${BASE_URL}/app/security`);
  await waitFor(
    () => evalJson<boolean>('return Boolean(document.querySelector("[data-testid=authenticator-form]"));') ? true : null,
    10000,
    'Founder authenticator form',
  );
  browserClick('[data-testid="authenticator-form"] button[type="submit"]');
  await waitFor(
    () => evalJson<boolean>('return Boolean(document.querySelector("input[autocomplete=one-time-code]"));') ? true : null,
    10000,
    'Founder existing factor',
  );
  browserFill('input[autocomplete=one-time-code]', generateTotp(secret));
  browserClick('[data-testid="authenticator-form"] button[type="submit"]');
  await waitFor(
    () => evalJson<boolean>('return Boolean(document.querySelector("[data-testid=authenticator-verified]"));') ? true : null,
    10000,
    'Founder browser AAL2',
  );
}

async function browserFounderVerifyPayment(paymentId: string, amountMajor: string, note: string): Promise<void> {
  pw('goto', `${BASE_URL}/admin/payments`);
  await waitFor(
    () => evalJson<boolean>(`return Boolean(document.querySelector('[data-testid="admin-payment-${paymentId}"]'));`)
      ? true
      : null,
    10000,
    `Founder payment card ${paymentId}`,
  );
  browserFill(`[data-testid="verify-note-${paymentId}"]`, note);
  browserFill(`[data-testid="verify-amount-${paymentId}"]`, amountMajor);
  browserCheck(`[data-testid="verify-confirm-${paymentId}"]`);
  browserClick(`[data-testid="verify-payment-${paymentId}"]`);
  await waitFor(
    () => evalJson<boolean>('return Boolean(document.querySelector(\'[role="dialog"] button[type="submit"]\'));')
      ? true
      : null,
    5000,
    'Visible payment confirmation dialog',
  );
  browserClick('[role="dialog"] button[type="submit"]');
  await waitFor(
    () => evalJson<boolean>(`return document.body.innerText.includes('Verified payment ${paymentId}');`)
      ? true
      : null,
    12000,
    `Founder verification result ${paymentId}`,
  );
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

  const { data: serviceBefore, error: serviceBeforeErr } = await adminClient
    .from('service_families')
    .select('availability, publication, draft_bn, slug')
    .eq('id', 'T01')
    .single();
  assert.equal(serviceBeforeErr, null, `Could not read disposable service fixture: ${serviceBeforeErr?.message}`);
  assert.ok(serviceBefore?.slug, 'T01 service fixture must have a public slug');
  const { error: servicePublishErr } = await adminClient
    .from('service_families')
    .update({ availability: 'ACTIVE', publication: 'PUBLISHED', draft_bn: false })
    .eq('id', 'T01');
  assert.equal(servicePublishErr, null, `Could not publish disposable service fixture: ${servicePublishErr?.message}`);
  const serviceSlug = String(serviceBefore!.slug);

  const fixedRateId = `E2E-FIX-${Date.now()}`;
  const fixedRateVer = `e2e-fix-v1-${Date.now()}`;
  const subRateId = `E2E-SUB-${Date.now()}`;
  const subRateVer = `e2e-sub-v1-${Date.now()}`;
  const uploadedKeys: string[] = [];
  let uiOrderId = '';
  let uiOrderCode = '';
  let uiPaymentId = '';

  try {
    // Seed disposable approved fixed & subscription rates + enabled bkash
    const { error: disposableRateErr } = await adminClient.from('rate_options').insert([
      {
        id: fixedRateId,
        parent_id: 'T01',
        kind: 'CORE',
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
    assert.equal(disposableRateErr, null, `Could not seed disposable approved rates: ${disposableRateErr?.message}`);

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

    const { error: contactAal1Err } = await founder.client.rpc('rpc_admin_get_content');
    assert.ok(contactAal1Err, 'Founder AAL1 must not read unpublished contact settings');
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

    // Real PostgREST authorization checks on the disposable stack (not merely static SQL).
    const { data: contactBefore, error: contactBeforeErr } = await founder.client.rpc('rpc_admin_get_content');
    assert.equal(contactBeforeErr, null);
    assert.ok(contactBefore);
    const contactMarker = 'med04-contact@example.invalid';
    const guestClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
    try {
      const { error: saveDraftError } = await founder.client.rpc('rpc_admin_save_content', { p_settings: { public_contact_enabled: false, public_contact_email: contactMarker } });
      assert.equal(saveDraftError, null);
      for (const viewer of [guestClient, custA.client, custB.client]) {
        const { data: privateRows, error: denied } = await viewer.from('content_settings').select('public_contact_email');
        assert.ok(denied || !privateRows?.length, 'Unpublished administrative content accessible');
        const { data: publicRows, error: publicError } = await viewer.from('content_settings_public_view').select('public_contact_email,public_contact_enabled').single();
        assert.equal(publicError, null);
        assert.equal(publicRows?.public_contact_email, null);
        assert.equal(publicRows?.public_contact_enabled, false);
        const { error: privateRpcError } = await viewer.rpc('rpc_admin_get_content');
        assert.ok(privateRpcError, 'Unprivileged viewer invoked founder content RPC');
      }
      const { data: draftRead, error: draftReadError } = await founder.client.rpc('rpc_admin_get_content');
      assert.equal(draftReadError, null);
      assert.equal(draftRead?.public_contact_email, contactMarker);
      const { error: publishError } = await founder.client.rpc('rpc_admin_save_content', { p_settings: { public_contact_enabled: true } });
      assert.equal(publishError, null);
      const { data: published, error: publishedError } = await guestClient.from('content_settings_public_view').select('public_contact_email').single();
      assert.equal(publishedError, null);
      assert.equal(published?.public_contact_email, contactMarker);
      const { error: disableError } = await founder.client.rpc('rpc_admin_save_content', { p_settings: { public_contact_enabled: false } });
      assert.equal(disableError, null);
      const { data: hidden, error: hiddenError } = await guestClient.from('published_content_settings').select('public_contact_email').single();
      assert.equal(hiddenError, null);
      assert.equal(hidden?.public_contact_email, null);
    } finally {
      const { error: restoreError } = await founder.client.rpc('rpc_admin_save_content', { p_settings: {
        public_contact_enabled: contactBefore.public_contact_enabled,
        public_contact_email: contactBefore.public_contact_email,
        public_contact_whatsapp_url: contactBefore.public_contact_whatsapp_url,
        public_contact_hours: contactBefore.public_contact_hours,
      } });
      assert.equal(restoreError, null, 'Failed to restore disposable content settings');
    }
    const { data: ownedRequirements, error: reqReadError } = await custA.client.from('engagement_requirements').select('id,status').eq('order_id', orderId);
    assert.equal(reqReadError, null);
    assert.ok(ownedRequirements?.length, 'Order must have persisted requirements');
    const reqId = ownedRequirements![0].id;
    const { data: foreignRequirements, error: foreignReadError } = await custB.client.from('engagement_requirements').select('id').eq('order_id', orderId);
    assert.equal(foreignReadError, null);
    assert.equal(foreignRequirements?.length, 0);
    const { error: forbiddenSubmission } = await custB.client.rpc('rpc_submit_engagement_requirement', { p_requirement_id: reqId, p_submission_note: 'Synthetic unauthorized submission' });
    assert.ok(forbiddenSubmission, 'Different customer must not submit another customer requirement');
    const { data: submittedRequirement, error: reqSubmitError } = await custA.client.rpc('rpc_submit_engagement_requirement', { p_requirement_id: reqId, p_submission_note: 'Synthetic project input for founder review' });
    assert.equal(reqSubmitError, null);
    assert.ok(['REVIEW_PENDING','SUBMITTED'].includes(submittedRequirement?.status));
    const { error: forbiddenReview } = await custA.client.rpc('rpc_admin_review_engagement_requirement', { p_requirement_id: reqId, p_decision: 'APPROVED' });
    assert.ok(forbiddenReview, 'Customer must not approve own requirement');
    const { error: approvedRequirementError } = await founder.client.rpc('rpc_admin_review_engagement_requirement', { p_requirement_id: reqId, p_decision: 'APPROVED', p_review_note: 'Synthetic verified input' });
    assert.equal(approvedRequirementError, null);
    const { data: approvedRequirement, error: approvedReadError } = await custA.client.from('engagement_requirements').select('status').eq('id', reqId).single();
    assert.equal(approvedReadError, null);
    assert.equal(approvedRequirement?.status, 'APPROVED');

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
    assert.ok(finderQuotePath.href, 'Missing finder quote href');
    const finderQuoteUrl = new URL(finderQuotePath.href, BASE_URL);
    assert.equal(finderQuoteUrl.pathname, '/quotes/new');
    assert.equal(finderQuoteUrl.origin, new URL(BASE_URL).origin);
    assert.equal(finderQuoteUrl.searchParams.get('objective'), 'LAUNCH_PRESENCE');
    assert.equal(finderQuoteUrl.searchParams.get('mode'), 'EITHER');
    assert.equal(finderQuoteUrl.searchParams.get('complexity'), 'STANDARD');
    evalJson(`
      const link = document.querySelector('[data-testid="solution-finder-quote-cta"]');
      link.click();
      return true;
    `);
    await waitFor(() => {
      const p = evalJson<{ path: string }>('return { path: window.location.pathname };').path;
      return p === '/quotes/new' ? p : null;
    }, 8000, 'Navigation to /quotes/new from Solution Finder CTA click');
    // Visiting a quote route without entering customer content must not create
    // a guest draft from the generated service focus.
    await waitFor(() => evalJson<boolean>(`
      return Boolean(document.querySelector('[data-testid="quote-commercial-context"]') &&
        document.querySelector('#quote-brief'));
    `) ? true : null, 10000, 'Guest quote desk initialized');
    assert.equal(evalJson<boolean>(`
      const raw = sessionStorage.getItem('msit_guest_quote_draft_v2');
      return Boolean(raw);
    `), false, 'Passive quote discovery must not persist a phantom customer draft');

    // Complete a real guest discovery -> cart -> authentication-continuity -> checkout -> proof submission.
    pw('goto', `${BASE_URL}/services/${serviceSlug}`);
    await waitFor(() => {
      return evalJson<boolean>(`
        return Boolean(document.querySelector(${JSON.stringify(`[data-testid="service-rate-${fixedRateId}"]`)}));
      `);
    }, 10000, 'Synthetic approved service in visible storefront');
    browserClick(`[data-testid="service-rate-${fixedRateId}"]`);
    await waitFor(() => {
      const state = evalJson<{ selected: boolean; addReady: boolean }>(`
        const rate = document.querySelector(${JSON.stringify(`[data-testid="service-rate-${fixedRateId}"]`)});
        const add = document.querySelector('[data-testid="service-add-to-cart"]');
        return {
          selected: rate?.getAttribute('aria-pressed') === 'true',
          addReady: Boolean(add) && !add.disabled,
        };
      `);
      return state.selected && state.addReady ? state : null;
    }, 10000, 'Synthetic approved service in visible storefront');
    browserFill('[data-testid="service-quantity"]', '2');
    browserClick('[data-testid="service-add-to-cart"]');
    await waitFor(() => {
      const state = evalJson<{ guest: string | null; visible: boolean }>(`
        return {
          guest: localStorage.getItem('msit_guest_cart_v1'),
          visible: document.body.innerText.includes(${JSON.stringify(fixedRateId)}),
        };
      `);
      return state.visible && state.guest?.includes(fixedRateId) ? true : null;
    }, 5000, 'Visible and persisted guest add-to-cart confirmation');
    pw('goto', `${BASE_URL}/checkout`);
    await waitFor(
      () => evalJson<boolean>('return Boolean(document.querySelector(\'a[href^="/login?redirect=/checkout"]\'));')
        ? true
        : null,
      8000,
      'Guest checkout authentication boundary',
    );
    browserClick('a[href^="/login?redirect=/checkout"]');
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

    browserFill('input[type="email"]', custAEmail);
    browserFill('input[type="password"]', password);
    browserClick('form button[type="submit"]');

    await waitFor(() => {
      const url = evalJson<{ path: string }>('return { path: window.location.pathname };').path;
      return url === '/checkout' ? url : null;
    }, 12000, 'Customer A returns to checkout with guest cart');
    const guestContinuity = await waitFor(() => {
      const state = evalJson<{ guest: string | null; account: string | null }>(`
        return {
          guest: localStorage.getItem('msit_guest_cart_v1'),
          account: localStorage.getItem(${JSON.stringify(`msit_cart_v1:${custA.userId}`)}),
        };
      `);
      return state.account?.includes(fixedRateId) ? state : null;
    }, 10000, 'Guest cart reconciliation into the authenticated account cart');
    assert.ok(!guestContinuity.guest || guestContinuity.guest === '[]', 'Guest cart must be consumed after authentication');

    const uiBrief = `Visible checkout ${runId}`;
    await waitFor(
      () => evalJson<boolean>('return Boolean(document.querySelector(\'[data-testid="checkout-form"]\'));') ? true : null,
      10000,
      'Visible checkout form',
    );
    browserFill('#checkout-brief', uiBrief);
    browserCheck('[data-testid="checkout-form"] input[type="checkbox"]');
    pw('screenshot', `--filename=${path.join(ARTIFACT_DIR, 'mode-c-checkout.png')}`);
    browserClick('[data-testid="checkout-submit"]');
    uiOrderId = await waitFor(() => {
      const route = evalJson<{ path: string }>('return { path: location.pathname };').path;
      const match = route.match(/^\/checkout\/([0-9a-f-]{36})$/i);
      return match?.[1] ?? null;
    }, 12000, 'UI order checkout route');
    const { data: uiOrders, error: uiOrderErr } = await adminClient
      .from('orders')
      .select('id, order_code, owner_id, total_payable_minor, policy_version, brief_summary')
      .eq('id', uiOrderId)
      .eq('owner_id', custA.userId);
    assert.equal(uiOrderErr, null);
    assert.equal(uiOrders?.length, 1, 'Visible checkout must persist exactly one owned order');
    assert.equal(uiOrders![0].total_payable_minor, 200000, 'Visible quantity 2 must persist integer poisha total');
    assert.equal(uiOrders![0].brief_summary, uiBrief);
    uiOrderCode = uiOrders![0].order_code;

    const uiReference = `UI${Date.now().toString().slice(-8)}`;
    await waitFor(
      () => evalJson<boolean>('return Boolean(document.querySelector(\'[data-testid="payment-submission-form"]\'));') ? true : null,
      10000,
      'Visible payment submission form',
    );
    browserFill('#pay-ref', uiReference);
    browserFill('#pay-amount', '2000.00');
    browserUpload('#pay-proof', `${runId}-ui-proof.png`, 'image/png', TINY_PNG);
    browserClick('[data-testid="payment-submit"]');
    await waitFor(
      () => evalJson<boolean>('return document.body.innerText.includes("submitted") || document.body.innerText.includes("জমা");')
        ? true
        : null,
      12000,
      'Visible payment submission confirmation',
    );
    const { data: uiPayments, error: uiPaymentErr } = await adminClient
      .from('payment_submissions')
      .select('id, order_id, owner_id, status, submitted_amount_minor, proof_object_key')
      .eq('order_id', uiOrderId)
      .eq('reference_normalized', uiReference.toUpperCase());
    assert.equal(uiPaymentErr, null);
    assert.equal(uiPayments?.length, 1, 'Visible payment form must persist exactly one payment');
    assert.equal(uiPayments![0].owner_id, custA.userId);
    assert.equal(uiPayments![0].submitted_amount_minor, 200000);
    assert.ok(uiPayments![0].proof_object_key, 'Visible payment form must persist the private proof object');
    uiPaymentId = uiPayments![0].id;
    uploadedKeys.push(String(uiPayments![0].proof_object_key));

    pw('goto', `${BASE_URL}/app/orders`);
    await waitFor(() => {
      const txt = evalJson<{ txt: string }>('return { txt: document.body.innerText };').txt;
      return txt.includes(orderCode) && txt.includes(uiOrderCode) ? txt : null;
    }, 10000, `Customer A API and visible orders rendered on /app/orders`);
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
        const ctx = document.querySelector('[data-testid="quote-commercial-context"]');
        return { ok: Boolean(ta && ctx && ctx.getAttribute('data-objective') === 'LAUNCH_PRESENCE') };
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
    assert.equal(evalJson<boolean>(`
      return Boolean(document.querySelector('[data-testid="quote-draft-conflict"]'));
    `), false, 'Passive guest discovery must not require draft adoption after login');
    const submitBtnCheck = await waitFor(() => {
      return evalJson<{ ready: boolean }>(`
        const btn = document.querySelector('[data-testid="quote-submit-btn"]');
        return btn && !btn.disabled ? { ready: true } : null;
      `);
    }, 5000, 'Enabled quote submit button for empty-cart brief');
    assert.equal(submitBtnCheck.ready, true, 'Submit button must be enabled when brief >= 5 chars');
    evalJson(`
      const btn = document.querySelector('[data-testid="quote-submit-btn"]');
      btn.click();
      return true;
    `);
    await waitFor(() => {
      const txt = evalJson<{ txt: string }>('return { txt: document.body.innerText };').txt;
      return txt.includes(uniqueUiBrief) ? txt : null;
    }, 10000, 'Submitted unique UI quote rendered in /quotes/new');

    const { data: persistedUiQuotes, error: uiQtErr } = await adminClient
      .from('quotes')
      .select('id, quote_code, owner_id, state, brief_notes, commercial_context')
      .eq('owner_id', custA.userId)
      .ilike('brief_notes', `%${uniqueUiBrief}%`);
    assert.equal(uiQtErr, null);
    assert.equal((persistedUiQuotes ?? []).length, 1, 'Expected exactly 1 new persisted quote from UI');
    assert.equal(persistedUiQuotes![0].state, 'REQUESTED');
    assert.ok(persistedUiQuotes![0].brief_notes.includes('Objective:'), 'Persisted brief must retain Finder objective');
    assert.equal(persistedUiQuotes![0].commercial_context?.objective, 'LAUNCH_PRESENCE', 'Persisted structured quote context must retain Finder objective');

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
    await waitFor(
      () => evalJson<boolean>('return Boolean(document.querySelector(\'[data-testid="authenticator-form"] button[type="submit"]\'));')
        ? true
        : null,
      10000,
      'Authenticator enrollment form',
    );
    browserClick('[data-testid="authenticator-form"] button[type="submit"]');
    const setupKey = await waitFor(() => evalJson<string | null>(
      'return document.querySelector("[data-testid=authenticator-form] code")?.textContent || null;'
    ), 10000, 'Disposable authenticator enrollment');
    browserFill('input[autocomplete="one-time-code"]', '000000');
    browserClick('[data-testid="authenticator-form"] button[type="submit"]');
    await waitFor(
      () => evalJson<boolean>('return Boolean(document.querySelector(\'[data-testid="authenticator-form"] [role="alert"]\'));')
        ? true
        : null,
      10000,
      'Invalid authenticator code rejection',
    );
    browserFill('input[autocomplete="one-time-code"]', generateTotp(setupKey, -2));
    browserClick('[data-testid="authenticator-form"] button[type="submit"]');
    await waitFor(
      () => evalJson<boolean>('return Boolean(document.querySelector(\'[data-testid="authenticator-form"] [role="alert"]\'));')
        ? true
        : null,
      10000,
      'Expired authenticator code rejection',
    );
    browserFill('input[autocomplete="one-time-code"]', generateTotp(setupKey));
    browserClick('[data-testid="authenticator-form"] button[type="submit"]');
    await waitFor(() => evalJson<boolean>('return Boolean(document.querySelector("[data-testid=authenticator-verified]"));'),
      10000, 'Verified account session');

    // Browser founder acceptance uses the same disposable founder whose RPCs were checked above.
    pw('goto', `${BASE_URL}/app/security`);
    const signOutClicked = evalJson<boolean>(`
      const button = [...document.querySelectorAll('button')].find(el => /Sign Out|সাইন আউট/i.test(el.textContent || ''));
      if (!button || button.getClientRects().length === 0) return false;
      button.click();
      return true;
    `);
    assert.equal(signOutClicked, true, 'Visible account sign-out control must be actionable');
    await waitFor(() => evalJson<boolean>('return !document.body.innerText.includes("Two-step verification is complete");'),
      10000, 'Customer sign-out');
    pw('goto', `${BASE_URL}/login`);
    await waitFor(() => evalJson<boolean>('return Boolean(document.querySelector("input[type=email]"));'),
      10000, 'Founder login form');
    browserFill('input[type=email]', founderEmail);
    browserFill('input[type=password]', password);
    browserClick('form button[type=submit]');
    await waitFor(() => evalJson<boolean>('return window.location.pathname === "/admin";'),
      10000, 'Founder login redirect');
    assert.equal(evalJson<boolean>('return !document.body.innerText.includes("Gross Verified Receipts");'), true,
      'Founder AAL1 browser must not expose admin queues');
    pw('goto', `${BASE_URL}/app/security`);
    await waitFor(() => evalJson<boolean>('return Boolean(document.querySelector("[data-testid=authenticator-form]"));'),
      10000, 'Founder authenticator form');
    browserClick('[data-testid="authenticator-form"] button[type="submit"]');
    await waitFor(() => evalJson<boolean>('return Boolean(document.querySelector("input[autocomplete=one-time-code]"));'),
      10000, 'Founder existing factor');
    browserFill('input[autocomplete=one-time-code]', generateTotp(enrollData!.totp.secret));
    browserClick('[data-testid="authenticator-form"] button[type="submit"]');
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

    // Founder inspects the private proof and initiates the payment mutation from visible controls.
    pw('goto', `${BASE_URL}/admin/payments`);
    await waitFor(
      () => evalJson<boolean>(`return Boolean(document.querySelector('[data-testid="admin-payment-${uiPaymentId}"]'));`)
        ? true
        : null,
      10000,
      'UI payment in Founder review queue',
    );
    browserClick(`[data-testid="inspect-payment-proof-${uiPaymentId}"]`);
    await waitFor(
      () => evalJson<boolean>('return Boolean(document.querySelector(\'[data-testid="payment-proof-open"]\'));')
        ? true
        : null,
      10000,
      'Founder private proof signed-link feedback',
    );
    const signedProofUrl = evalJson<string>(
      'return document.querySelector(\'[data-testid="payment-proof-open"]\')?.href || "";',
    );
    assert.ok(signedProofUrl, 'Founder visible proof control must expose a short-lived signed URL');
    const signedProofResponse = await fetch(toHostReachableUrl(signedProofUrl));
    assert.equal(signedProofResponse.status, 200, 'Founder-issued payment proof URL must download successfully');
    assert.deepEqual(Buffer.from(await signedProofResponse.arrayBuffer()), TINY_PNG);
    pw('screenshot', `--filename=${path.join(ARTIFACT_DIR, 'mode-c-founder-proof-review.png')}`);
    browserFill(`[data-testid="verify-note-${uiPaymentId}"]`, 'Visible founder ledger verification');
    browserFill(`[data-testid="verify-amount-${uiPaymentId}"]`, '2000.00');
    browserCheck(`[data-testid="verify-confirm-${uiPaymentId}"]`);
    browserClick(`[data-testid="verify-payment-${uiPaymentId}"]`);
    await waitFor(
      () => evalJson<boolean>('return Boolean(document.querySelector(\'[role="dialog"] button[type="submit"]\'));')
        ? true
        : null,
      5000,
      'Visible payment confirmation dialog',
    );
    browserClick('[role="dialog"] button[type="submit"]');
    await waitFor(
      () => evalJson<boolean>(`return document.body.innerText.includes('Verified payment ${uiPaymentId}');`)
        ? true
        : null,
      12000,
      'Founder visible payment verification result',
    );
    const { data: verifiedUiPayment, error: verifiedUiPaymentErr } = await adminClient
      .from('payment_submissions')
      .select('status, verified_amount_minor, review_actor_id')
      .eq('id', uiPaymentId)
      .single();
    assert.equal(verifiedUiPaymentErr, null);
    assert.equal(verifiedUiPayment!.status, 'VERIFIED');
    assert.equal(verifiedUiPayment!.verified_amount_minor, 200000);
    assert.equal(verifiedUiPayment!.review_actor_id, founder.userId);
    const { data: uiReceipts } = await adminClient.from('receipts').select('id').eq('order_id', uiOrderId);
    assert.equal(uiReceipts?.length, 1, 'Visible founder verification must issue exactly one receipt');

    // Begin fulfillment and publish v1 through the Founder Center.
    pw('goto', `${BASE_URL}/admin/orders`);
    await waitFor(
      () => evalJson<boolean>(`return Boolean(document.querySelector('[data-testid="admin-order-${uiOrderId}"]'));`)
        ? true
        : null,
      10000,
      'Visible founder order card',
    );
    const transitionSelector = `[data-testid="transition-order-${uiOrderId}-IN_PROGRESS"]`;
    await waitFor(
      () => evalJson<boolean>(`return Boolean(document.querySelector('${transitionSelector}'));`) ? true : null,
      5000,
      'Begin fulfillment control',
    );
    browserClick(transitionSelector);
    await waitFor(
      () => evalJson<boolean>(`return !document.querySelector('${transitionSelector}');`) ? true : null,
      10000,
      'Visible order fulfillment transition',
    );
    pw('goto', `${BASE_URL}/admin/deliveries`);
    await waitFor(
      () => evalJson<boolean>('return Boolean(document.querySelector(\'[data-testid="delivery-publish-form"]\'));')
        ? true
        : null,
      10000,
      'Founder delivery publication form',
    );
    browserSelect('[data-testid="delivery-order-select"]', uiOrderId);
    browserFill('[data-testid="delivery-version-input"]', 'ui-v1.0');
    browserFill('[data-testid="delivery-notes-input"]', 'Visible delivery QA v1');
    browserUpload('[data-testid="delivery-file-input"]', `${runId}-ui-v1.png`, 'image/png', TINY_PNG);
    const qaChecked = evalJson<{ count: number; checked: number }>(`
      const checks = [...document.querySelectorAll('[data-testid^="delivery-qa-"]')];
      for (const item of checks) if (!item.checked) item.click();
      return { count: checks.length, checked: checks.filter(item => item.checked).length };
    `);
    assert.ok(qaChecked.count > 0 && qaChecked.checked === qaChecked.count, 'Every visible delivery QA item must be checked');
    browserCheck('[data-testid="delivery-publish-confirm"]');
    browserClick('[data-testid="delivery-publish-submit"]');
    await waitFor(
      () => evalJson<boolean>('return Boolean(document.querySelector(\'[role="dialog"] button[type="submit"]\'));')
        ? true
        : null,
      5000,
      'Visible delivery publication confirmation',
    );
    browserClick('[role="dialog"] button[type="submit"]');
    await waitFor(
      () => evalJson<boolean>(`return document.body.innerText.includes('Published ui-v1.0') && document.body.innerText.includes('${uiOrderId}');`)
        ? true
        : null,
      15000,
      'Visible v1 delivery publication result',
    );
    const { data: uiDeliveryV1, error: uiDeliveryV1Err } = await adminClient
      .from('delivery_versions')
      .select('id, order_id, version_label, published, storage_object_key')
      .eq('order_id', uiOrderId)
      .eq('version_label', 'ui-v1.0')
      .single();
    assert.equal(uiDeliveryV1Err, null);
    assert.equal(uiDeliveryV1!.published, true);
    uploadedKeys.push(String(uiDeliveryV1!.storage_object_key));
    pw('screenshot', `--filename=${path.join(ARTIFACT_DIR, 'mode-c-founder-delivery.png')}`);

    // Customer downloads v1 and requests a revision through the visible order detail.
    await browserSignOut();
    await browserLogin(custAEmail, password, '/app');
    pw('goto', `${BASE_URL}/app/orders/${uiOrderId}`);
    await waitFor(
      () => evalJson<boolean>(`return Boolean(document.querySelector('[data-testid="customer-delivery-${uiDeliveryV1!.id}"]'));`)
        ? true
        : null,
      10000,
      'Customer visible v1 delivery',
    );
    browserClick(`[data-testid="download-delivery-${uiDeliveryV1!.id}"]`);
    const deliverySignedUrl = await waitFor(() => {
      const href = evalJson<string | null>(`
        return document.querySelector(${JSON.stringify(`[data-testid="delivery-signed-download-${uiDeliveryV1!.id}"]`)})?.href ?? null;
      `);
      return href || null;
    }, 10000, 'Customer signed delivery access');
    const deliveryDownload = await fetch(toHostReachableUrl(deliverySignedUrl));
    assert.equal(deliveryDownload.status, 200, 'Customer signed delivery URL must download successfully');
    assert.deepEqual(Buffer.from(await deliveryDownload.arrayBuffer()), TINY_PNG, 'Signed delivery bytes must match the published file');
    browserFill(`[data-testid="delivery-feedback-${uiDeliveryV1!.id}"]`, 'Visible revision request');
    browserClick(`[data-testid="revise-delivery-${uiDeliveryV1!.id}"]`);
    await waitFor(
      () => evalJson<boolean>(`return !document.querySelector('[data-testid="revise-delivery-${uiDeliveryV1!.id}"]');`)
        ? true
        : null,
      10000,
      'Customer visible revision mutation',
    );
    const { data: uiRevisionOrder } = await adminClient
      .from('orders')
      .select('state, revisions_used')
      .eq('id', uiOrderId)
      .single();
    assert.equal(uiRevisionOrder!.state, 'REVISION_REQUESTED');
    assert.equal(uiRevisionOrder!.revisions_used, 1);

    // Founder returns with fresh AAL1, elevates again, and publishes the corrected version.
    await browserSignOut();
    await browserLogin(founderEmail, password, '/admin');
    assert.equal(
      evalJson<boolean>('return !document.body.innerText.includes("Gross Verified Receipts");'),
      true,
      'Fresh founder login must return to AAL1 restrictions',
    );
    await browserElevateFounder(enrollData!.totp.secret);
    pw('goto', `${BASE_URL}/admin/deliveries`);
    await waitFor(
      () => evalJson<boolean>('return Boolean(document.querySelector(\'[data-testid="delivery-publish-form"]\'));')
        ? true
        : null,
      10000,
      'Corrected delivery publication form',
    );
    browserSelect('[data-testid="delivery-order-select"]', uiOrderId);
    browserFill('[data-testid="delivery-version-input"]', 'ui-v2.0');
    browserFill('[data-testid="delivery-notes-input"]', 'Visible corrected delivery v2');
    browserUpload('[data-testid="delivery-file-input"]', `${runId}-ui-v2.png`, 'image/png', TINY_PNG);
    const qaV2 = evalJson<{ count: number; checked: number }>(`
      const checks = [...document.querySelectorAll('[data-testid^="delivery-qa-"]')];
      for (const item of checks) if (!item.checked) item.click();
      return { count: checks.length, checked: checks.filter(item => item.checked).length };
    `);
    assert.ok(qaV2.count > 0 && qaV2.checked === qaV2.count);
    browserCheck('[data-testid="delivery-publish-confirm"]');
    browserClick('[data-testid="delivery-publish-submit"]');
    await waitFor(
      () => evalJson<boolean>('return Boolean(document.querySelector(\'[role="dialog"] button[type="submit"]\'));')
        ? true
        : null,
      5000,
      'Corrected delivery confirmation',
    );
    browserClick('[role="dialog"] button[type="submit"]');
    await waitFor(
      () => evalJson<boolean>('return document.body.innerText.includes("Published ui-v2.0");') ? true : null,
      15000,
      'Visible v2 delivery publication result',
    );
    const { data: uiDeliveryV2, error: uiDeliveryV2Err } = await adminClient
      .from('delivery_versions')
      .select('id, published, storage_object_key')
      .eq('order_id', uiOrderId)
      .eq('version_label', 'ui-v2.0')
      .single();
    assert.equal(uiDeliveryV2Err, null);
    uploadedKeys.push(String(uiDeliveryV2!.storage_object_key));

    // Customer approves the corrected version from the visible review control.
    await browserSignOut();
    await browserLogin(custAEmail, password, '/app');
    pw('goto', `${BASE_URL}/app/orders/${uiOrderId}`);
    await waitFor(
      () => evalJson<boolean>(`return Boolean(document.querySelector('[data-testid="approve-delivery-${uiDeliveryV2!.id}"]'));`)
        ? true
        : null,
      10000,
      'Customer corrected delivery approval control',
    );
    browserFill(`[data-testid="delivery-feedback-${uiDeliveryV2!.id}"]`, 'Visible final approval');
    browserClick(`[data-testid="approve-delivery-${uiDeliveryV2!.id}"]`);
    await waitFor(
      () => evalJson<boolean>('return Boolean(document.querySelector(\'[role="dialog"] button[type="submit"]\'));')
        ? true
        : null,
      5000,
      'Customer delivery approval confirmation',
    );
    browserClick('[role="dialog"] button[type="submit"]');
    await waitFor(
      () => evalJson<boolean>(`return !document.querySelector('[data-testid="approve-delivery-${uiDeliveryV2!.id}"]');`)
        ? true
        : null,
      10000,
      'Customer visible final approval mutation',
    );
    const { data: uiCompletedOrder } = await adminClient.from('orders').select('state').eq('id', uiOrderId).single();
    assert.equal(uiCompletedOrder!.state, 'COMPLETED');
    const { data: uiVersions, error: uiVersionsErr } = await adminClient
      .from('delivery_versions')
      .select('version_label, superseded, customer_status')
      .eq('order_id', uiOrderId)
      .order('published_at_utc');
    assert.equal(uiVersionsErr, null, `Could not verify visible delivery versions: ${uiVersionsErr?.message}`);
    assert.equal(uiVersions?.length, 2);
    const verifiedV1 = uiVersions!.find((version) => version.version_label === 'ui-v1.0');
    const verifiedV2 = uiVersions!.find((version) => version.version_label === 'ui-v2.0');
    assert.equal(verifiedV1?.superseded, true);
    assert.equal(verifiedV2?.customer_status, 'APPROVED');

    // Customer support creation, founder reply, quote offer, and customer acceptance remain fully UI initiated.
    const supportSubject = `Visible support ${runId}`;
    pw('goto', `${BASE_URL}/app/support`);
    await waitFor(
      () => evalJson<boolean>('return Boolean(document.querySelector(\'[data-testid="support-create-form"]\'));')
        ? true
        : null,
      10000,
      'Customer support form',
    );
    browserFill('[data-testid="support-create-form"] input[type="text"]', supportSubject);
    browserFill('[data-testid="support-create-form"] textarea', 'Visible support workflow question');
    browserClick('[data-testid="support-create-form"] button[type="submit"]');
    await waitFor(
      () => evalJson<boolean>(`return document.body.innerText.includes('${supportSubject}');`) ? true : null,
      10000,
      'Visible support thread creation',
    );
    const { data: supportThreads, error: supportErr } = await adminClient
      .from('support_threads')
      .select('id, owner_id, status')
      .eq('owner_id', custA.userId)
      .eq('subject', supportSubject);
    assert.equal(supportErr, null);
    assert.equal(supportThreads?.length, 1);
    const supportThreadId = supportThreads![0].id;

    await browserSignOut();
    await browserLogin(founderEmail, password, '/admin');
    await browserElevateFounder(enrollData!.totp.secret);
    pw('goto', `${BASE_URL}/admin/orders`);
    const uiQuoteId = String(persistedUiQuotes![0].id);
    const uiQuoteCode = String(persistedUiQuotes![0].quote_code);
    await waitFor(
      () => evalJson<boolean>(`return Boolean(document.querySelector('[data-testid="admin-quote-${uiQuoteId}"]'));`)
        ? true
        : null,
      10000,
      'Founder visible quote request',
    );
    browserFill(`input[aria-label="Offer amount BDT for ${uiQuoteCode}"]`, '2500.00');
    browserFill(`input[aria-label="Expiry days for ${uiQuoteCode}"]`, '14');
    browserClick(`[data-testid="send-quote-offer-${uiQuoteId}"]`);
    await waitFor(
      () => evalJson<boolean>(`return !document.querySelector('[data-testid="send-quote-offer-${uiQuoteId}"]');`)
        ? true
        : null,
      10000,
      'Founder visible quote offer mutation',
    );
    await waitFor(
      () => evalJson<boolean>(`return Boolean(document.querySelector('[data-testid="admin-support-${supportThreadId}"]'));`)
        ? true
        : null,
      10000,
      'Founder support inbox thread',
    );
    browserFill(`[data-testid="admin-support-reply-${supportThreadId}"]`, 'Visible founder support reply');
    browserClick(`[data-testid="admin-support-send-${supportThreadId}"]`);
    await waitFor(
      () => evalJson<boolean>('return document.body.innerText.includes("Visible founder support reply");') ? true : null,
      10000,
      'Founder visible support reply mutation',
    );

    await browserSignOut();
    await browserLogin(custAEmail, password, '/app');
    pw('goto', `${BASE_URL}/quotes/new`);
    await waitFor(
      () => evalJson<boolean>(`return Boolean(document.querySelector('[data-testid="accept-quote-${uiQuoteId}"]'));`)
        ? true
        : null,
      10000,
      'Customer visible quote acceptance control',
    );
    browserCheck(`[data-testid="quote-consent-${uiQuoteId}"]`);
    browserClick(`[data-testid="accept-quote-${uiQuoteId}"]`);
    const acceptedQuoteOrderId = await waitFor(() => {
      const route = evalJson<{ path: string }>('return { path: location.pathname };').path;
      const match = route.match(/^\/checkout\/([0-9a-f-]{36})$/i);
      return match?.[1] ?? null;
    }, 12000, 'Accepted quote payable order route');
    const { data: acceptedQuote, error: acceptedQuoteErr } = await adminClient
      .from('quotes')
      .select('state, accepted_order_id, policy_version')
      .eq('id', uiQuoteId)
      .single();
    assert.equal(acceptedQuoteErr, null);
    assert.equal(acceptedQuote!.state, 'ACCEPTED');
    assert.equal(acceptedQuote!.accepted_order_id, acceptedQuoteOrderId);
    const { data: acceptedOrders } = await adminClient
      .from('orders')
      .select('id, owner_id, total_payable_minor')
      .eq('id', acceptedQuoteOrderId);
    assert.equal(acceptedOrders?.length, 1, 'Quote acceptance must create exactly one payable order');
    assert.equal(acceptedOrders![0].owner_id, custA.userId);
    assert.equal(acceptedOrders![0].total_payable_minor, 250000);
    pw('goto', `${BASE_URL}/app/support`);
    await waitFor(
      () => evalJson<boolean>('return document.body.innerText.includes("Visible founder support reply");') ? true : null,
      10000,
      'Customer sees founder support reply',
    );

    // Managed plan purchase, two paid cycles, partial refund, and reconciliation use visible controls.
    pw('goto', `${BASE_URL}/plans`);
    await waitFor(
      () => evalJson<boolean>(`return Boolean(document.querySelector('[data-testid="add-plan-${subRateId}"]'));`)
        ? true
        : null,
      10000,
      'Approved managed plan card',
    );
    browserClick(`[data-testid="add-plan-${subRateId}"]`);
    await waitFor(
      () => evalJson<boolean>('return location.pathname === "/cart";') ? true : null,
      8000,
      'Managed plan cart',
    );
    pw('goto', `${BASE_URL}/checkout`);
    await waitFor(
      () => evalJson<boolean>('return Boolean(document.querySelector(\'[data-testid="checkout-form"]\'));') ? true : null,
      10000,
      'Managed plan checkout form',
    );
    browserFill('#checkout-brief', `Visible managed plan ${runId}`);
    browserCheck('[data-testid="checkout-form"] input[type="checkbox"]');
    browserClick('[data-testid="checkout-submit"]');
    const uiSubOrderId = await waitFor(() => {
      const match = evalJson<{ path: string }>('return { path: location.pathname };').path.match(/^\/checkout\/([0-9a-f-]{36})$/i);
      return match?.[1] ?? null;
    }, 12000, 'Managed plan payment route');
    const initialSubRef = `UISUB${Date.now().toString().slice(-7)}`;
    await waitFor(
      () => evalJson<boolean>('return Boolean(document.querySelector(\'[data-testid="payment-submission-form"]\'));') ? true : null,
      10000,
      'Managed plan payment form',
    );
    browserFill('#pay-ref', initialSubRef);
    browserFill('#pay-amount', '5000.00');
    browserClick('[data-testid="payment-submit"]');
    await waitFor(
      () => evalJson<boolean>('return document.body.innerText.includes("Payment proof submitted") || document.body.innerText.includes("পর্যালোচনার জন্য");')
        ? true
        : null,
      12000,
      'Managed plan payment submission',
    );
    const { data: uiSubPayments } = await adminClient
      .from('payment_submissions')
      .select('id')
      .eq('order_id', uiSubOrderId)
      .eq('reference_normalized', initialSubRef.toUpperCase());
    assert.equal(uiSubPayments?.length, 1);
    const uiSubPaymentId = uiSubPayments![0].id;

    await browserSignOut();
    await browserLogin(founderEmail, password, '/admin');
    await browserElevateFounder(enrollData!.totp.secret);
    await browserFounderVerifyPayment(uiSubPaymentId, '5000.00', 'Visible managed plan payment');
    const { data: uiSubscription, error: uiSubscriptionErr } = await adminClient
      .from('subscriptions')
      .select('id, status')
      .eq('linked_order_id', uiSubOrderId)
      .single();
    assert.equal(uiSubscriptionErr, null);
    const uiSubscriptionId = uiSubscription!.id;
    pw('goto', `${BASE_URL}/admin/subscriptions`);
    await waitFor(
      () => evalJson<boolean>(`return Boolean(document.querySelector('[data-testid="activate-subscription-${uiSubscriptionId}"]'));`)
        ? true
        : null,
      10000,
      'Initial subscription activation control',
    );
    browserCheck(`[data-testid="activate-subscription-consent-${uiSubscriptionId}"]`);
    browserClick(`[data-testid="activate-subscription-${uiSubscriptionId}"]`);
    await waitFor(
      () => evalJson<boolean>(`return !document.querySelector('[data-testid="activate-subscription-${uiSubscriptionId}"]');`)
        ? true
        : null,
      12000,
      'Initial visible subscription activation',
    );
    const { data: cycleOne } = await adminClient
      .from('subscriptions')
      .select('status, period_start_utc, period_end_utc')
      .eq('id', uiSubscriptionId)
      .single();
    assert.equal(cycleOne!.status, 'ACTIVE');
    assert.equal(
      new Date(cycleOne!.period_end_utc).getTime() - new Date(cycleOne!.period_start_utc).getTime(),
      30 * 24 * 60 * 60 * 1000,
    );

    await browserSignOut();
    await browserLogin(custAEmail, password, '/app');
    pw('goto', `${BASE_URL}/app/subscriptions`);
    await waitFor(
      () => evalJson<boolean>(`return Boolean(document.querySelector('[data-testid="request-renewal-${uiSubscriptionId}"]'));`)
        ? true
        : null,
      10000,
      'Customer renewal control',
    );
    browserCheck(`[data-testid="renewal-consent-${uiSubscriptionId}"]`);
    browserClick(`[data-testid="request-renewal-${uiSubscriptionId}"]`);
    await waitFor(
      () => evalJson<boolean>(`return !document.querySelector('[data-testid="request-renewal-${uiSubscriptionId}"]');`)
        ? true
        : null,
      10000,
      'Visible renewal order creation',
    );
    const { data: uiRenewal } = await adminClient
      .from('renewal_requests')
      .select('renewal_order_id, status')
      .eq('subscription_id', uiSubscriptionId)
      .eq('status', 'PENDING')
      .single();
    assert.ok(uiRenewal?.renewal_order_id);
    pw('goto', `${BASE_URL}/checkout/${uiRenewal!.renewal_order_id}`);
    const renewalRef = `UIREN${Date.now().toString().slice(-7)}`;
    await waitFor(
      () => evalJson<boolean>('return Boolean(document.querySelector(\'[data-testid="payment-submission-form"]\'));') ? true : null,
      10000,
      'Renewal payment form',
    );
    browserFill('#pay-ref', renewalRef);
    browserFill('#pay-amount', '5000.00');
    browserClick('[data-testid="payment-submit"]');
    await waitFor(
      () => evalJson<boolean>('return document.body.innerText.includes("Payment proof submitted") || document.body.innerText.includes("পর্যালোচনার জন্য");')
        ? true
        : null,
      12000,
      'Visible renewal payment submission',
    );
    const { data: uiRenewalPayments } = await adminClient
      .from('payment_submissions')
      .select('id')
      .eq('order_id', uiRenewal!.renewal_order_id)
      .eq('reference_normalized', renewalRef.toUpperCase());
    assert.equal(uiRenewalPayments?.length, 1);
    const uiRenewalPaymentId = uiRenewalPayments![0].id;

    await browserSignOut();
    await browserLogin(founderEmail, password, '/admin');
    await browserElevateFounder(enrollData!.totp.secret);
    await browserFounderVerifyPayment(uiRenewalPaymentId, '5000.00', 'Visible paid renewal verification');
    pw('goto', `${BASE_URL}/admin/subscriptions`);
    await waitFor(
      () => evalJson<boolean>(`return Boolean(document.querySelector('[data-testid="activate-subscription-${uiSubscriptionId}"]'));`)
        ? true
        : null,
      10000,
      'Second-cycle activation control',
    );
    browserCheck(`[data-testid="activate-subscription-consent-${uiSubscriptionId}"]`);
    browserClick(`[data-testid="activate-subscription-${uiSubscriptionId}"]`);
    await waitFor(
      () => evalJson<boolean>(`return !document.querySelector('[data-testid="activate-subscription-${uiSubscriptionId}"]');`)
        ? true
        : null,
      12000,
      'Visible second-cycle activation',
    );
    const { data: uiCycles } = await adminClient
      .from('subscription_billing_cycles')
      .select('cycle_number, status, period_start_utc, period_end_utc')
      .eq('subscription_id', uiSubscriptionId)
      .order('cycle_number');
    assert.equal(uiCycles?.length, 2);
    assert.equal(uiCycles![1].cycle_number, 2);
    assert.equal(
      new Date(uiCycles![1].period_end_utc).getTime() - new Date(uiCycles![1].period_start_utc).getTime(),
      30 * 24 * 60 * 60 * 1000,
    );

    pw('goto', `${BASE_URL}/admin/payments`);
    await waitFor(
      () => evalJson<boolean>(`return Boolean(document.querySelector('[data-testid="refund-payment-${uiRenewalPaymentId}"]'));`)
        ? true
        : null,
      10000,
      'Renewal refund control',
    );
    browserFill(`[data-testid="refund-amount-${uiRenewalPaymentId}"]`, '1000.00');
    browserFill(`[data-testid="refund-reference-${uiRenewalPaymentId}"]`, `UIREF-${runId}`);
    browserFill(`[data-testid="refund-reason-${uiRenewalPaymentId}"]`, 'Visible partial refund regression');
    browserCheck(`[data-testid="refund-confirm-${uiRenewalPaymentId}"]`);
    browserClick(`[data-testid="refund-payment-${uiRenewalPaymentId}"]`);
    await waitFor(
      () => evalJson<boolean>('return Boolean(document.querySelector(\'[role="dialog"] button[type="submit"]\'));') ? true : null,
      5000,
      'Partial refund confirmation',
    );
    browserClick('[role="dialog"] button[type="submit"]');
    await waitFor(
      () => evalJson<boolean>(`return document.body.innerText.includes('Recorded refund') && document.body.innerText.includes('${uiRenewalPaymentId}');`)
        ? true
        : null,
      12000,
      'Visible partial refund result',
    );
    pw('goto', `${BASE_URL}/admin/subscriptions`);
    await waitFor(
      () => evalJson<boolean>(`return Boolean(document.querySelector('[data-testid="reconcile-approve-${uiSubscriptionId}"]'));`)
        ? true
        : null,
      10000,
      'Underfunded entitlement reconciliation',
    );
    browserFill(`[data-testid="reconcile-reason-${uiSubscriptionId}"]`, 'Visible founder reconciliation');
    browserClick(`[data-testid="reconcile-approve-${uiSubscriptionId}"]`);
    await waitFor(
      () => evalJson<boolean>('return Boolean(document.querySelector(\'[role="dialog"] button[type="submit"]\'));') ? true : null,
      5000,
      'Entitlement reconciliation confirmation',
    );
    browserClick('[role="dialog"] button[type="submit"]');
    await waitFor(
      () => evalJson<boolean>(`return !document.querySelector('[data-testid="reconcile-approve-${uiSubscriptionId}"]');`)
        ? true
        : null,
      12000,
      'Visible entitlement reconciliation result',
    );
    const { data: reconciledSub } = await adminClient
      .from('subscriptions')
      .select('entitlement_status')
      .eq('id', uiSubscriptionId)
      .single();
    assert.notEqual(reconciledSub!.entitlement_status, 'UNDERFUNDED_REVIEW');
    pw('screenshot', `--filename=${path.join(ARTIFACT_DIR, 'mode-c-subscription-reconciled.png')}`);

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
    if (serviceBefore) {
      await adminClient
        .from('service_families')
        .update({
          availability: serviceBefore.availability,
          publication: serviceBefore.publication,
          draft_bn: serviceBefore.draft_bn,
        })
        .eq('id', 'T01');
    }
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
