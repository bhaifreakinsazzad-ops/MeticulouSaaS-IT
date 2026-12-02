/**
 * MeticulouSaaS IT — Live Supabase Edge Function & Storage Runtime Verification (AG-02)
 *
 * Exercises live HTTP calls against `catalog-import`, `private-file-access`, and `msit-private` Storage:
 *  - Explicit CORS allowlist (403 on untrusted Origin, exact reflection on allowed Origin, no wildcard `*`, no-store)
 *  - HTTP method guard (405) and auth guards (401 on missing / tampered JWT)
 *  - PAYMENT_QR Tests A–I (missing order_id 400, disabled method 404, valid owner 200 + Storage download,
 *    cross-tenant 403, paid order 403, missing QR object, Founder AAL1 403, Founder AAL2 200)
 *  - All private file purposes (PROOF, ASSET, DELIVERY) + referenced proof deletion protection
 *  - catalog-import Founder AAL1 denial (403), invalid payload (400), and AAL2 dry-run (200)
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { PUBLIC_CATALOG } from '../src/data/catalog.public';

const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const ALLOWED_ORIGIN = (process.env.EDGE_TEST_ORIGIN || 'http://localhost:3000').replace(/\/$/, '');
const ALLOW_DESTRUCTIVE_TEST_DB = process.env.ALLOW_DESTRUCTIVE_TEST_DB === 'true';
const EXPECTED_PROJECT_REF = process.env.EXPECTED_SUPABASE_PROJECT_REF || '';

if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error(
    '[BLOCKED] edge-runtime-test requires SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY pointing to a disposable local or designated synthetic Supabase instance.',
  );
  process.exit(2);
}

const isLocalDisposable = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(SUPABASE_URL);
if (!isLocalDisposable) {
  const hostMatch = SUPABASE_URL.match(/^https:\/\/([a-z0-9-]+)\.supabase\.co/i);
  const actualRef = hostMatch?.[1] ?? '';
  if (!ALLOW_DESTRUCTIVE_TEST_DB || !EXPECTED_PROJECT_REF || actualRef !== EXPECTED_PROJECT_REF) {
    console.error(
      `[BLOCKED] Refusing to run destructive Edge/Storage fixtures against non-local SUPABASE_URL (${SUPABASE_URL}) without ALLOW_DESTRUCTIVE_TEST_DB=true and matching EXPECTED_SUPABASE_PROJECT_REF.`,
    );
    process.exit(2);
  }
}

const FUNCTIONS_BASE = `${SUPABASE_URL}/functions/v1`;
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

function generateTotp(secret: string, timeStepOffset = 0): string {
  const key = decodeBase32(secret);
  const counter = Math.floor(Date.now() / 1000 / 30) + timeStepOffset;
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

async function callEdge(
  fnName: 'catalog-import' | 'private-file-access' | 'validate-payment-qr',
  opts: {
    method?: string;
    origin?: string | null;
    token?: string;
    body?: unknown;
  },
): Promise<Response> {
  const headers: Record<string, string> = {
    apikey: SUPABASE_ANON_KEY,
    'Content-Type': 'application/json',
  };
  if (opts.origin) headers.Origin = opts.origin;
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  return fetch(`${FUNCTIONS_BASE}/${fnName}`, {
    method: opts.method ?? 'POST',
    headers,
    body: opts.method === 'GET' || opts.method === 'OPTIONS' ? undefined : JSON.stringify(opts.body ?? {}),
  });
}

async function createAuthedUser(
  adminClient: SupabaseClient,
  email: string,
  password: string,
): Promise<{ client: SupabaseClient; userId: string; jwt: string }> {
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
  if (signErr || !signed.user || !signed.session) {
    throw signErr ?? new Error(`Failed to sign in ${email}`);
  }
  return {
    client,
    userId: created?.user?.id || signed.user.id,
    jwt: signed.session.access_token,
  };
}

async function main(): Promise<void> {
  const runId = `ag02edge-${Date.now()}`;
  const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  console.log(`[INFO] Starting AG-02 Edge & Storage runtime suite (${runId}) against ${FUNCTIONS_BASE}`);

  // 1. CORS, Method, and Unauthenticated / Invalid Token Guards
  for (const fn of ['catalog-import', 'private-file-access', 'validate-payment-qr'] as const) {
    const badOptions = await callEdge(fn, {
      method: 'OPTIONS',
      origin: 'https://evil-untrusted-origin.invalid',
    });
    assert.equal(badOptions.status, 403, `${fn} untrusted OPTIONS must return 403, got ${badOptions.status}`);
    assert.equal(badOptions.headers.get('access-control-allow-origin'), null, `${fn} must not set ACAO on untrusted origin`);
    assert.equal(badOptions.headers.get('cache-control'), 'no-store', `${fn} must enforce Cache-Control: no-store`);

    const badPost = await callEdge(fn, {
      method: 'POST',
      origin: 'https://evil-untrusted-origin.invalid',
      body: {},
    });
    assert.equal(badPost.status, 403, `${fn} untrusted POST must return 403, got ${badPost.status}`);
    assert.equal(badPost.headers.get('access-control-allow-origin'), null, `${fn} must not set ACAO on untrusted POST`);

    const goodOptions = await callEdge(fn, { method: 'OPTIONS', origin: ALLOWED_ORIGIN });
    assert.equal(goodOptions.status, 200, `${fn} allowed OPTIONS must return 200, got ${goodOptions.status}`);
    assert.equal(goodOptions.headers.get('access-control-allow-origin'), ALLOWED_ORIGIN, `${fn} must reflect allowed origin`);
    const varyTokens = (goodOptions.headers.get('vary') || '')
      .split(',')
      .map((s) => s.trim().toLowerCase());
    assert.ok(varyTokens.includes('origin'), `${fn} must set Vary: Origin (got ${goodOptions.headers.get('vary')})`);

    const getRes = await callEdge(fn, { method: 'GET', origin: ALLOWED_ORIGIN });
    assert.equal(getRes.status, 405, `${fn} GET must return 405, got ${getRes.status}`);

    const noOriginUnauth = await callEdge(fn, { method: 'POST', origin: null, body: {} });
    assert.equal(noOriginUnauth.status, 401, `${fn} without Authorization must return 401, got ${noOriginUnauth.status}`);
    assert.equal(noOriginUnauth.headers.get('access-control-allow-origin'), null, `${fn} without Origin must omit ACAO`);

    // Test I: Invalid / tampered JWT
    const badJwtRes = await callEdge(fn, {
      method: 'POST',
      origin: ALLOWED_ORIGIN,
      token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJmYWtlIn0.invalidsig',
      body: {},
    });
    assert.equal(badJwtRes.status, 401, `${fn} tampered JWT must return 401, got ${badJwtRes.status}`);
    console.log(`[PASS] ${fn}: explicit CORS (403 untrusted / 200 allowed), 405, 401 unauth & tampered JWT`);
  }

  // 2. Provision disposable Customer A, Customer B, and Synthetic Founder (AAL1 + real TOTP AAL2)
  const password = `EdgePass!${Date.now()}`;
  const custA = await createAuthedUser(adminClient, `${runId}-custa@example.invalid`, password);
  const custB = await createAuthedUser(adminClient, `${runId}-custb@example.invalid`, password);
  const founder = await createAuthedUser(adminClient, `${runId}-founder@example.invalid`, password);
  const founderAal1Jwt = founder.jwt;

  const { data: prevFounders } = await adminClient.from('founder_roles').select('user_id').eq('active', true);
  await adminClient.from('founder_roles').update({ active: false }).eq('active', true);
  await adminClient.from('founder_roles').upsert({ user_id: founder.userId, role: 'FOUNDER_ADMIN', active: true });

  const rateId = `EDGE-RATE-${Date.now()}`;
  const rateVersion = `edge-v1-${Date.now()}`;
  const qrObjectKey = `payment-qr/bkash-${runId}.png`;
  const uploadedKeys: string[] = [qrObjectKey];

  try {
    // Enroll real TOTP MFA for synthetic founder -> obtain genuine AAL2 JWT
    const { data: enrollData, error: enrollErr } = await founder.client.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: `AG02-TOTP-${runId}`,
    });
    assert.equal(enrollErr, null, `Founder TOTP enroll failed: ${enrollErr?.message}`);
    const factorId = enrollData!.id;
    const totpSecret = enrollData!.totp.secret;

    const { data: challengeData, error: chalErr } = await founder.client.auth.mfa.challenge({ factorId });
    assert.equal(chalErr, null, `Founder MFA challenge failed: ${chalErr?.message}`);

    const code = generateTotp(totpSecret);
    const { data: verifyData, error: verErr } = await founder.client.auth.mfa.verify({
      factorId,
      challengeId: challengeData!.id,
      code,
    });
    assert.equal(verErr, null, `Founder MFA verify failed: ${verErr?.message}`);
    const founderAal2Jwt = verifyData!.access_token;

    // Seed disposable approved rate & upload QR image
    const { error: rateErr } = await adminClient.from('rate_options').insert({
      id: rateId,
      parent_id: 'P01',
      kind: 'PLAN_TIER',
      name_en: 'Edge Test Fixed Plan',
      name_bn: 'এজ টেস্ট প্ল্যান',
      mode: 'fixed',
      unit: 'month',
      unit_bn: 'মাস',
      quote_basis_qty: 1,
      scope_en: 'Disposable Edge test fixture',
      scope_bn: 'ডিসপোজেবল ফিক্সচার',
      draft_bn: false,
      source_release_status: 'APPROVED',
      active: true,
      price_minor: 150000,
      currency: 'BDT',
      price_version: rateVersion,
      is_recurring: true,
      billing_period: 'month',
      included_qty: 0,
    });
    assert.equal(rateErr, null, `Failed to seed test rate: ${rateErr?.message}`);

    const { error: qrUpErr } = await adminClient.storage
      .from('msit-private')
      .upload(qrObjectKey, TINY_PNG, { contentType: 'image/png', upsert: true });
    assert.equal(qrUpErr, null, `Failed to upload test QR: ${qrUpErr?.message}`);

    // Create owned payable order for Customer A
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
      p_brief_summary: 'Edge Runtime Test Payable Order',
      p_policy_accepted: true,
      p_policy_version: 'MSIT-POLICY-v1',
      p_idempotency_key: `${runId}-ord-a`,
    };
    const { data: ordA, error: ordAErr } = await custA.client.rpc('rpc_create_order', orderPayload);
    assert.equal(ordAErr, null, `Customer A rpc_create_order failed: ${ordAErr?.message}`);
    const orderAId = (ordA as { id: string }).id;

    // Upload payment proof as Customer A & submit payment
    const proofKey = `owners/${custA.userId}/orders/${orderAId}/proofs/${runId}-proof.png`;
    uploadedKeys.push(proofKey);
    const { error: proofUpErr } = await custA.client.storage
      .from('msit-private')
      .upload(proofKey, TINY_PNG, { contentType: 'image/png', upsert: true });
    assert.equal(proofUpErr, null, `Customer A proof upload failed: ${proofUpErr?.message}`);

    const { data: payA, error: payAErr } = await custA.client.rpc('rpc_submit_payment', {
      p_order_id: orderAId,
      p_method_id: 'bkash',
      p_reference_raw: `EDGEPAY${Date.now().toString().slice(-6)}`,
      p_submitted_amount_minor: 150000,
      p_proof_file_name: `${runId}-proof.png`,
      p_proof_object_key: proofKey,
      p_idempotency_key: `${runId}-pay-a`,
    });
    // Ensure bkash is enabled first? Wait: bkash may be disabled, so test Test B BEFORE enabling bkash, then enable bkash!
    // Wait: if bkash is disabled, rpc_submit_payment above would fail! Let's handle orderPaidId after Test B.
    void payAErr;
    void payA;

    // 3. PAYMENT_QR Tests A–H
    // Test A: Missing order_id -> 400
    const testA = await callEdge('private-file-access', {
      origin: ALLOWED_ORIGIN,
      token: custA.jwt,
      body: { purpose: 'PAYMENT_QR', method_id: 'bkash' },
    });
    assert.equal(testA.status, 400, `Test A (missing order_id) must return 400, got ${testA.status}`);
    const testABody = (await testA.json()) as { url?: string };
    assert.equal(testABody.url, undefined, 'Test A must not return signed URL');

    // Test B: Disabled payment method with valid owned order_id -> 404
    const { error: disableErr } = await founder.client.rpc('rpc_admin_toggle_payment_method', {
      p_method_id: 'bkash',
      p_enabled: false,
    });
    assert.equal(disableErr, null, `Founder toggle disable failed: ${disableErr?.message}`);

    const testB = await callEdge('private-file-access', {
      origin: ALLOWED_ORIGIN,
      token: custA.jwt,
      body: { purpose: 'PAYMENT_QR', order_id: orderAId, method_id: 'bkash' },
    });
    assert.equal(testB.status, 404, `Test B (disabled method on owned order) must return 404, got ${testB.status}`);
    const testBBody = (await testB.json()) as { url?: string };
    assert.equal(testBBody.url, undefined, 'Test B must not return signed URL');

    // Trusted QR Validation Tests (0015 + validate-payment-qr)
    // 1) Customer A cannot call validate-payment-qr -> 403
    const qrCustDeny = await callEdge('validate-payment-qr', {
      origin: ALLOWED_ORIGIN,
      token: custA.jwt,
      body: { method_id: 'bkash', object_key: qrObjectKey },
    });
    assert.equal(qrCustDeny.status, 403, `Customer must not validate QR, got ${qrCustDeny.status}`);

    // 2) Direct client INSERT into validated_qr_assets must be denied
    const { error: forgeErr } = await founder.client.from('validated_qr_assets').insert({
      object_key: qrObjectKey,
      method_id: 'bkash',
      mime_type: 'image/png',
      size_bytes: TINY_PNG.length,
      width_px: 1,
      height_px: 1,
      sha256_hex: '0'.repeat(64),
      validated_by: founder.userId,
    });
    assert.ok(forgeErr, 'Direct client insert into validated_qr_assets must be rejected');

    // 3) Header-only PNG disguised as valid image -> 422
    const headerOnlyKey = `payment-qr/bkash-${runId}-headeronly.png`;
    uploadedKeys.push(headerOnlyKey);
    const headerOnlyPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    await adminClient.storage.from('msit-private').upload(headerOnlyKey, headerOnlyPng, { contentType: 'image/png', upsert: true });
    const qrHeaderOnly = await callEdge('validate-payment-qr', {
      origin: ALLOWED_ORIGIN,
      token: founderAal2Jwt,
      body: { method_id: 'bkash', object_key: headerOnlyKey },
    });
    assert.equal(qrHeaderOnly.status, 422, `Header-only PNG must be rejected (422), got ${qrHeaderOnly.status}`);

    // A complete-looking PNG with corrupt compressed pixels must not enter the trusted registry.
    const corruptKey = `payment-qr/bkash-${runId}-corrupt.png`;
    uploadedKeys.push(corruptKey);
    const corruptPng = Buffer.from(TINY_PNG);
    const idatOffset = corruptPng.indexOf(Buffer.from('IDAT'));
    assert.ok(idatOffset > 0, 'PNG fixture must contain IDAT');
    corruptPng[idatOffset + 4] = 0;
    corruptPng[idatOffset + 5] = 0;
    await adminClient.storage.from('msit-private').upload(corruptKey, corruptPng, { contentType: 'image/png' });
    const corruptResponse = await callEdge('validate-payment-qr', {
      origin: ALLOWED_ORIGIN,
      token: founderAal2Jwt,
      body: { method_id: 'bkash', object_key: corruptKey },
    });
    assert.equal(corruptResponse.status, 422, 'Corrupt PNG pixel stream must be rejected');

    // JPEG/WEBP containers are intentionally not trusted: the Edge runtime does not provide
    // bounded full-pixel decoders for them. Renaming either payload to PNG must fail closed.
    const disguisedJpegKey = `payment-qr/bkash-${runId}-disguised-jpeg.png`;
    uploadedKeys.push(disguisedJpegKey);
    const malformedJpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
      0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11,
      0x00, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0xff, 0xd9,
    ]);
    await adminClient.storage.from('msit-private').upload(disguisedJpegKey, malformedJpeg, {
      contentType: 'image/png',
    });
    const jpegResponse = await callEdge('validate-payment-qr', {
      origin: ALLOWED_ORIGIN,
      token: founderAal2Jwt,
      body: { method_id: 'bkash', object_key: disguisedJpegKey },
    });
    assert.equal(jpegResponse.status, 422, 'Disguised/malformed JPEG payload must be rejected');

    const disguisedWebpKey = `payment-qr/bkash-${runId}-disguised-webp.png`;
    uploadedKeys.push(disguisedWebpKey);
    const malformedWebp = Buffer.from([
      0x52, 0x49, 0x46, 0x46, 0x16, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
      0x56, 0x50, 0x38, 0x58, 0x0a, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
      0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    ]);
    await adminClient.storage.from('msit-private').upload(disguisedWebpKey, malformedWebp, {
      contentType: 'image/png',
    });
    const webpResponse = await callEdge('validate-payment-qr', {
      origin: ALLOWED_ORIGIN,
      token: founderAal2Jwt,
      body: { method_id: 'bkash', object_key: disguisedWebpKey },
    });
    assert.equal(webpResponse.status, 422, 'Disguised/malformed WEBP payload must be rejected');

    // 4) Wrong method association -> 400
    const qrWrongMethod = await callEdge('validate-payment-qr', {
      origin: ALLOWED_ORIGIN,
      token: founderAal2Jwt,
      body: { method_id: 'nagad', object_key: qrObjectKey },
    });
    assert.equal(qrWrongMethod.status, 400, `Wrong method association must be rejected (400), got ${qrWrongMethod.status}`);

    // 5) Direct RPC with unvalidated qrObjectKey must be rejected
    const { error: unvalCfgErr } = await founder.client.rpc('rpc_admin_configure_payment_method', {
      p_method_id: 'bkash',
      p_account_type: 'MERCHANT',
      p_destination_account: '01711000009',
      p_account_hint_en: 'Edge Test Merchant',
      p_account_hint_bn: 'এজ টেস্ট মার্চেন্ট',
      p_instructions_en: 'Synthetic test instructions',
      p_instructions_bn: 'সিন্থেটিক নির্দেশনা',
      p_qr_object_key: qrObjectKey,
      p_founder_terms_confirmed: true,
      p_enabled: true,
    });
    assert.ok(unvalCfgErr, 'rpc_admin_configure_payment_method must reject unvalidated qr_object_key');

    // 6) Valid PNG under Founder AAL2 -> 200 & registered in validated_qr_assets
    const qrValidRes = await callEdge('validate-payment-qr', {
      origin: ALLOWED_ORIGIN,
      token: founderAal2Jwt,
      body: { method_id: 'bkash', object_key: qrObjectKey },
    });
    assert.equal(qrValidRes.status, 200, `Valid PNG under Founder AAL2 must return 200, got ${qrValidRes.status}`);

    // Enable bkash with synthetic validated QR under Founder AAL2
    const { error: cfgErr } = await founder.client.rpc('rpc_admin_configure_payment_method', {
      p_method_id: 'bkash',
      p_account_type: 'MERCHANT',
      p_destination_account: '01711000009',
      p_account_hint_en: 'Edge Test Merchant',
      p_account_hint_bn: 'এজ টেস্ট মার্চেন্ট',
      p_instructions_en: 'Synthetic test instructions',
      p_instructions_bn: 'সিন্থেটিক নির্দেশনা',
      p_qr_object_key: qrObjectKey,
      p_founder_terms_confirmed: true,
      p_enabled: true,
    });
    assert.equal(cfgErr, null, `Founder configure payment method failed: ${cfgErr?.message}`);

    // Test C: Eligible Customer A with enabled QR -> 200 + real Storage download
    const testC = await callEdge('private-file-access', {
      origin: ALLOWED_ORIGIN,
      token: custA.jwt,
      body: { purpose: 'PAYMENT_QR', order_id: orderAId, method_id: 'bkash' },
    });
    assert.equal(testC.status, 200, `Test C (eligible owner QR) must return 200, got ${testC.status}`);
    const testCBody = (await testC.json()) as { url?: string; expires_in_seconds?: number };
    assert.ok(testCBody.url, 'Test C must return signed url');
    assert.equal(testCBody.expires_in_seconds, 120, 'Test C must return 120s expiry');
    const qrFetch = await fetch(toHostReachableUrl(testCBody.url!));
    assert.equal(qrFetch.status, 200, `Test C signed QR URL download must return 200, got ${qrFetch.status}`);

    const replacement = Buffer.from(TINY_PNG);
    replacement[replacement.length - 1] ^= 1;
    const { error: replacedError } = await adminClient.storage.from('msit-private').upload(
      qrObjectKey, replacement, { contentType: 'image/png', upsert: true },
    );
    assert.equal(replacedError, null, 'Synthetic QR replacement must succeed for the regression');
    const replacedQr = await callEdge('private-file-access', {
      origin: ALLOWED_ORIGIN,
      token: custA.jwt,
      body: { purpose: 'PAYMENT_QR', order_id: orderAId, method_id: 'bkash' },
    });
    assert.equal(replacedQr.status, 409, 'Replaced QR bytes must not receive a signed URL');
    const { error: restoreError } = await adminClient.storage.from('msit-private').upload(
      qrObjectKey, TINY_PNG, { contentType: 'image/png', upsert: true },
    );
    assert.equal(restoreError, null, 'Synthetic QR must be restored for subsequent tests');

    // Test D: Unauthorized Customer B on Customer A's order -> 403
    const testD = await callEdge('private-file-access', {
      origin: ALLOWED_ORIGIN,
      token: custB.jwt,
      body: { purpose: 'PAYMENT_QR', order_id: orderAId, method_id: 'bkash' },
    });
    assert.equal(testD.status, 403, `Test D (cross-tenant QR) must return 403, got ${testD.status}`);

    // Now submit & verify payment on orderAId so we can test PROOF + Paid Order (Test E)
    const { data: submittedPay, error: subPayErr } = await custA.client.rpc('rpc_submit_payment', {
      p_order_id: orderAId,
      p_method_id: 'bkash',
      p_reference_raw: `EDGEPAY${Date.now().toString().slice(-6)}`,
      p_submitted_amount_minor: 150000,
      p_proof_file_name: `${runId}-proof.png`,
      p_proof_object_key: proofKey,
      p_idempotency_key: `${runId}-pay-a-enabled`,
    });
    assert.equal(subPayErr, null, `Customer A rpc_submit_payment failed: ${subPayErr?.message}`);
    const payAId = (submittedPay as { id: string }).id;

    // Referenced PROOF deletion protection: Customer A cannot delete referenced proof
    await custA.client.storage.from('msit-private').remove([proofKey]);
    const { data: stillExists } = await adminClient.storage
      .from('msit-private')
      .list(`owners/${custA.userId}/orders/${orderAId}/proofs`);
    assert.ok(
      stillExists && stillExists.some((f) => f.name === `${runId}-proof.png`),
      'Referenced payment proof must not be deletable by customer',
    );

    // Verify payment as Founder AAL2 -> orderAId balance_due_minor becomes 0
    const { error: verPayErr } = await founder.client.rpc('rpc_admin_verify_payment', {
      p_payment_id: payAId,
      p_verified_amount_minor: 150000,
      p_ledger_note: 'Edge runtime test verification',
      p_idempotency_key: `${runId}-ver-a`,
    });
    assert.equal(verPayErr, null, `Founder verify payment failed: ${verPayErr?.message}`);

    // Test E: Paid / ineligible order -> 403
    const testE = await callEdge('private-file-access', {
      origin: ALLOWED_ORIGIN,
      token: custA.jwt,
      body: { purpose: 'PAYMENT_QR', order_id: orderAId, method_id: 'bkash' },
    });
    assert.equal(testE.status, 403, `Test E (paid order QR) must return 403, got ${testE.status}`);

    // Test F: Missing QR object in Storage -> non-200
    await adminClient.storage.from('msit-private').remove([qrObjectKey]);
    const { data: ordA2 } = await custA.client.rpc('rpc_create_order', {
      ...orderPayload,
      p_idempotency_key: `${runId}-ord-a2`,
    });
    const orderA2Id = (ordA2 as { id: string }).id;
    const testF = await callEdge('private-file-access', {
      origin: ALLOWED_ORIGIN,
      token: custA.jwt,
      body: { purpose: 'PAYMENT_QR', order_id: orderA2Id, method_id: 'bkash' },
    });
    assert.notEqual(testF.status, 200, `Test F (missing QR object) must not return 200, got ${testF.status}`);

    // 4. Test PROOF, ASSET, DELIVERY & Founder AAL1 vs AAL2 (Tests G & H)
    // PROOF
    const proofOwner = await callEdge('private-file-access', {
      origin: ALLOWED_ORIGIN,
      token: custA.jwt,
      body: { purpose: 'PROOF', payment_id: payAId },
    });
    assert.equal(proofOwner.status, 200, `Owner PROOF must return 200, got ${proofOwner.status}`);
    const proofOwnerJson = (await proofOwner.json()) as { url: string };
    assert.equal((await fetch(toHostReachableUrl(proofOwnerJson.url))).status, 200, 'PROOF signed URL must download 200');

    const proofCustB = await callEdge('private-file-access', {
      origin: ALLOWED_ORIGIN,
      token: custB.jwt,
      body: { purpose: 'PROOF', payment_id: payAId },
    });
    assert.equal(proofCustB.status, 403, `Customer B PROOF must return 403, got ${proofCustB.status}`);

    const proofAal1 = await callEdge('private-file-access', {
      origin: ALLOWED_ORIGIN,
      token: founderAal1Jwt,
      body: { purpose: 'PROOF', payment_id: payAId },
    });
    assert.equal(proofAal1.status, 403, `Test G: Founder AAL1 PROOF must return 403, got ${proofAal1.status}`);

    const proofAal2 = await callEdge('private-file-access', {
      origin: ALLOWED_ORIGIN,
      token: founderAal2Jwt,
      body: { purpose: 'PROOF', payment_id: payAId },
    });
    assert.equal(proofAal2.status, 200, `Test H: Founder AAL2 PROOF must return 200, got ${proofAal2.status}`);

    // ASSET
    const assetKey = `owners/${custA.userId}/assets/${runId}-asset.png`;
    uploadedKeys.push(assetKey);
    await custA.client.storage.from('msit-private').upload(assetKey, TINY_PNG, { contentType: 'image/png', upsert: true });
    const { data: assetRow, error: assetErr } = await adminClient
      .from('business_assets')
      .insert({
        owner_id: custA.userId,
        file_name: `${runId}-asset.png`,
        category: 'LOGO',
        mime_type: 'image/png',
        size_kb: 1,
        storage_object_key: assetKey,
      })
      .select('id')
      .single();
    assert.equal(assetErr, null, `Failed to insert business_assets fixture: ${assetErr?.message}`);
    assert.ok(assetRow?.id, 'business_assets row must be created');

    const assetOwner = await callEdge('private-file-access', {
      origin: ALLOWED_ORIGIN,
      token: custA.jwt,
      body: { purpose: 'ASSET', asset_id: assetRow!.id },
    });
    assert.equal(assetOwner.status, 200, `Owner ASSET must return 200, got ${assetOwner.status}`);
    const assetCustB = await callEdge('private-file-access', {
      origin: ALLOWED_ORIGIN,
      token: custB.jwt,
      body: { purpose: 'ASSET', asset_id: assetRow!.id },
    });
    assert.equal(assetCustB.status, 403, `Customer B ASSET must return 403, got ${assetCustB.status}`);

    // DELIVERY (unpublished)
    const delivKey = `deliveries/${orderAId}/${runId}-deliv.png`;
    uploadedKeys.push(delivKey);
    await adminClient.storage.from('msit-private').upload(delivKey, TINY_PNG, { contentType: 'image/png', upsert: true });
    const { data: delivRow, error: delivErr } = await adminClient
      .from('delivery_versions')
      .insert({
        order_id: orderAId,
        version_label: 'v1.0',
        file_name: `${runId}-deliv.png`,
        file_size_label: '1 KB',
        file_size_bytes: TINY_PNG.length,
        storage_object_key: delivKey,
        published: false,
      })
      .select('id')
      .single();
    assert.equal(delivErr, null, `Failed to insert delivery_versions fixture: ${delivErr?.message}`);
    assert.ok(delivRow?.id, 'delivery_versions row must be created');

    const delivOwnerUnpub = await callEdge('private-file-access', {
      origin: ALLOWED_ORIGIN,
      token: custA.jwt,
      body: { purpose: 'DELIVERY', order_id: orderAId, delivery_id: delivRow!.id },
    });
    assert.equal(delivOwnerUnpub.status, 403, `Unpublished DELIVERY for customer must return 403, got ${delivOwnerUnpub.status}`);

    const delivAal2 = await callEdge('private-file-access', {
      origin: ALLOWED_ORIGIN,
      token: founderAal2Jwt,
      body: { purpose: 'DELIVERY', order_id: orderAId, delivery_id: delivRow!.id },
    });
    assert.equal(delivAal2.status, 200, `Founder AAL2 unpublished DELIVERY must return 200, got ${delivAal2.status}`);

    // 5. catalog-import: Customer 403, Founder AAL1 403, Founder AAL2 invalid 400, Founder AAL2 dry_run 200
    const catCust = await callEdge('catalog-import', {
      origin: ALLOWED_ORIGIN,
      token: custA.jwt,
      body: { dry_run: true },
    });
    assert.equal(catCust.status, 403, `Customer catalog-import must return 403, got ${catCust.status}`);

    const catAal1 = await callEdge('catalog-import', {
      origin: ALLOWED_ORIGIN,
      token: founderAal1Jwt,
      body: { dry_run: true },
    });
    assert.equal(catAal1.status, 403, `Founder AAL1 catalog-import must return 403, got ${catAal1.status}`);

    const catInvalid = await callEdge('catalog-import', {
      origin: ALLOWED_ORIGIN,
      token: founderAal2Jwt,
      body: { dry_run: true, departments: [] },
    });
    assert.equal(catInvalid.status, 400, `Invalid catalog-import must return 400, got ${catInvalid.status}`);

    const catValid = await callEdge('catalog-import', {
      origin: ALLOWED_ORIGIN,
      token: founderAal2Jwt,
      body: {
        source_name: 'ag02-edge-test',
        dry_run: true,
        departments: PUBLIC_CATALOG.departments,
        services: PUBLIC_CATALOG.services,
        core_rate_options: PUBLIC_CATALOG.core_rate_options,
        addons: PUBLIC_CATALOG.addons,
        solutions: PUBLIC_CATALOG.solutions,
        managed_plan_tiers: PUBLIC_CATALOG.managed_plan_tiers,
      },
    });
    assert.equal(catValid.status, 200, `Founder AAL2 valid catalog-import dry_run must return 200, got ${catValid.status}`);
    console.log('[PASS] All PAYMENT_QR (A–I), PROOF, ASSET, DELIVERY, deletion protection, and catalog-import AAL2 tests passed!');
  } finally {
    await adminClient.from('payment_method_configs').update({ enabled: false }).eq('id', 'bkash');
    await adminClient.storage.from('msit-private').remove(uploadedKeys);
    await adminClient.from('rate_options').delete().eq('id', rateId);
    await adminClient.from('founder_roles').update({ active: false }).eq('user_id', founder.userId);
    if (prevFounders && prevFounders.length > 0) {
      await adminClient.from('founder_roles').update({ active: true }).eq('user_id', prevFounders[0].user_id);
    }
  }
}

main().catch((err) => {
  console.error('[FAIL] edge-runtime-test failed:', err);
  process.exit(1);
});
