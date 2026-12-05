/**
 * MeticulouSaaS IT — Live PostgREST & RPC Contact Access-Control Verification Suite
 *
 * Verifies CONTACT security boundary policies (`0017`, `0018`, `0019`) against a live
 * Supabase PostgREST + Auth stack across all 4 authorization roles:
 *   1. Anonymous (`anon`)
 *   2. Authenticated Customer (`CUSTOMER`)
 *   3. Founder without MFA (`FOUNDER_ADMIN` at `aal1`)
 *   4. Founder with verified TOTP MFA (`FOUNDER_ADMIN` at `aal2`)
 *
 * Covers:
 *   - Projection reads on `published_content_settings` & `content_settings_public_view`
 *   - Draft contact masking (`NULL` email/WhatsApp/hours) when `public_contact_enabled = false`
 *   - Unmasked Founder `aal2` reads via raw `content_settings` & `rpc_admin_get_content`
 *   - Fail-closed denial of `content_settings`, `rpc_admin_get_content`, and `rpc_admin_save_content`
 *     for `anon`, `CUSTOMER`, and `Founder aal1`
 *   - Input validation (`VALIDATION`) inside `rpc_admin_save_content`
 *   - Atomic toggle propagation (`public_contact_enabled = true` <-> `false`) to `published_content_settings`
 *   - Direct PostgREST `POST` / `PATCH` / `DELETE` tamper denial on `published_content_settings` and
 *     `content_settings` across ALL 4 roles (including `Founder aal2`)
 *   - Direct RPC call denial on internal trigger `msit_sync_published_content_settings` across ALL 4 roles
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const ALLOW_BLOCKED = process.argv.includes('--allow-blocked');
const ALLOW_DESTRUCTIVE_TEST_DB = process.env.ALLOW_DESTRUCTIVE_TEST_DB === 'true';
const EXPECTED_PROJECT_REF = process.env.EXPECTED_SUPABASE_PROJECT_REF || '';

if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error(
    '[BLOCKED] contact-access-test requires SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY pointing to a disposable local or designated synthetic Supabase instance.',
  );
  process.exit(ALLOW_BLOCKED ? 0 : 2);
}

const isLocalDisposable = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(SUPABASE_URL);
if (!isLocalDisposable) {
  const hostMatch = SUPABASE_URL.match(/^https:\/\/([a-z0-9-]+)\.supabase\.co/i);
  const actualRef = hostMatch?.[1] ?? '';
  if (!ALLOW_DESTRUCTIVE_TEST_DB || !EXPECTED_PROJECT_REF || actualRef !== EXPECTED_PROJECT_REF) {
    console.error(
      `[BLOCKED] Refusing to run destructive contact access fixtures against non-local SUPABASE_URL (${SUPABASE_URL}) without ALLOW_DESTRUCTIVE_TEST_DB=true and matching EXPECTED_SUPABASE_PROJECT_REF.`,
    );
    process.exit(2);
  }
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

interface HttpResult {
  status: number;
  body: unknown;
  rawText: string;
}

async function postgrestRequest(
  pathAndQuery: string,
  opts: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    jwt?: string | null;
    body?: unknown;
    prefer?: string;
  } = {},
): Promise<HttpResult> {
  const headers: Record<string, string> = {
    apikey: SUPABASE_ANON_KEY,
    Accept: 'application/json',
  };
  if (opts.jwt) {
    headers.Authorization = `Bearer ${opts.jwt}`;
  }
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (opts.prefer) {
    headers.Prefer = opts.prefer;
  }

  const res = await fetch(`${SUPABASE_URL}/rest/v1/${pathAndQuery}`, {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const rawText = await res.text();
  let body: unknown = null;
  if (rawText.trim()) {
    try {
      body = JSON.parse(rawText);
    } catch {
      body = rawText;
    }
  }
  return { status: res.status, body, rawText };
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

function asArrayOfRecords(body: unknown, label: string): Array<Record<string, unknown>> {
  assert.ok(Array.isArray(body), `${label}: expected JSON array from PostgREST, got ${JSON.stringify(body)}`);
  return body as Array<Record<string, unknown>>;
}

async function main(): Promise<void> {
  const runId = `contact-${Date.now()}`;
  const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  console.log(`[INFO] Starting live CONTACT access-control verification (${runId}) against ${SUPABASE_URL}`);

  const password = `ContactPass!${Date.now()}`;
  const custA = await createAuthedUser(adminClient, `${runId}-customer@example.invalid`, password);
  const founder = await createAuthedUser(adminClient, `${runId}-founder@example.invalid`, password);
  const founderAal1Jwt = founder.jwt;

  const { data: prevFounders } = await adminClient.from('founder_roles').select('user_id').eq('active', true);
  const { data: initialContent, error: initialContentErr } = await adminClient
    .from('content_settings')
    .select('*')
    .eq('id', 1)
    .single();
  assert.equal(initialContentErr, null, `Failed to snapshot initial content_settings: ${initialContentErr?.message}`);

  await adminClient.from('founder_roles').update({ active: false }).eq('active', true);
  await adminClient.from('founder_roles').upsert({ user_id: founder.userId, role: 'FOUNDER_ADMIN', active: true });

  const anonClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const draftEmail = `ops-${runId}@example.invalid`;
  const draftWhatsapp = 'https://wa.me/8801700000999';
  const draftHours = 'Sat–Thu 10:00–19:00 BST';

  try {
    // Enroll & verify TOTP MFA on synthetic founder -> obtain genuine AAL2 JWT
    const { data: enrollData, error: enrollErr } = await founder.client.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: `CONTACT-TOTP-${runId}`,
    });
    assert.equal(enrollErr, null, `Founder TOTP enroll failed: ${enrollErr?.message}`);

    const { data: challengeData, error: chalErr } = await founder.client.auth.mfa.challenge({
      factorId: enrollData!.id,
    });
    assert.equal(chalErr, null, `Founder MFA challenge failed: ${chalErr?.message}`);

    const { data: verifyData, error: verErr } = await founder.client.auth.mfa.verify({
      factorId: enrollData!.id,
      challengeId: challengeData!.id,
      code: generateTotp(enrollData!.totp.secret),
    });
    assert.equal(verErr, null, `Founder MFA verify failed: ${verErr?.message}`);
    const founderAal2Jwt = verifyData!.access_token;

    // Seed disabled public contact with non-null Founder draft channels via rpc_admin_save_content (AAL2)
    const seedRes = await founder.client.rpc('rpc_admin_save_content', {
      p_settings: {
        hero_headline_bn: initialContent.hero_headline_bn,
        hero_headline_en: initialContent.hero_headline_en,
        launchsite_preview_enabled: initialContent.launchsite_preview_enabled,
        public_contact_enabled: false,
        public_contact_email: draftEmail,
        public_contact_whatsapp_url: draftWhatsapp,
        public_contact_hours: draftHours,
      },
    });
    assert.equal(seedRes.error, null, `Founder AAL2 rpc_admin_save_content seed failed: ${seedRes.error?.message}`);
    const seededRecord = seedRes.data as Record<string, unknown>;
    assert.equal(seededRecord.public_contact_enabled, false);
    assert.equal(seededRecord.public_contact_email, draftEmail);
    assert.equal(seededRecord.public_contact_whatsapp_url, draftWhatsapp);
    assert.equal(seededRecord.public_contact_hours, draftHours);

    const roleMatrix: Array<{
      name: 'anon' | 'CUSTOMER' | 'founderAal1' | 'founderAal2';
      jwt: string | null;
      expectAdminAccess: boolean;
    }> = [
      { name: 'anon', jwt: null, expectAdminAccess: false },
      { name: 'CUSTOMER', jwt: custA.jwt, expectAdminAccess: false },
      { name: 'founderAal1', jwt: founderAal1Jwt, expectAdminAccess: false },
      { name: 'founderAal2', jwt: founderAal2Jwt, expectAdminAccess: true },
    ];

    // 1. Disabled-contact state: masked projections across all 4 roles, unmasked raw/RPC ONLY for Founder AAL2
    for (const actor of roleMatrix) {
      const pubTableRes = await postgrestRequest('published_content_settings?select=*', { jwt: actor.jwt });
      assert.equal(pubTableRes.status, 200, `${actor.name} GET published_content_settings expected 200, got ${pubTableRes.status}`);
      const pubRows = asArrayOfRecords(pubTableRes.body, `${actor.name} published_content_settings`);
      assert.equal(pubRows.length, 1, `${actor.name} published_content_settings expected 1 row`);
      assert.equal(pubRows[0].public_contact_enabled, false);
      assert.equal(pubRows[0].public_contact_email, null, `${actor.name} leaked draft email via published_content_settings`);
      assert.equal(pubRows[0].public_contact_whatsapp_url, null, `${actor.name} leaked WhatsApp via published_content_settings`);
      assert.equal(pubRows[0].public_contact_hours, null, `${actor.name} leaked hours via published_content_settings`);

      const pubViewRes = await postgrestRequest('content_settings_public_view?select=*', { jwt: actor.jwt });
      assert.equal(pubViewRes.status, 200, `${actor.name} GET content_settings_public_view expected 200, got ${pubViewRes.status}`);
      const viewRows = asArrayOfRecords(pubViewRes.body, `${actor.name} content_settings_public_view`);
      assert.equal(viewRows.length, 1);
      assert.equal(viewRows[0].public_contact_enabled, false);
      assert.equal(viewRows[0].public_contact_email, null);
      assert.equal(viewRows[0].public_contact_whatsapp_url, null);
      assert.equal(viewRows[0].public_contact_hours, null);

      const rawTableRes = await postgrestRequest('content_settings?select=*', { jwt: actor.jwt });
      const getRpcRes = await postgrestRequest('rpc/rpc_admin_get_content', {
        method: 'POST',
        jwt: actor.jwt,
        body: {},
      });
      const saveRpcRes = await postgrestRequest('rpc/rpc_admin_save_content', {
        method: 'POST',
        jwt: actor.jwt,
        body: {
          p_settings: {
            public_contact_enabled: true,
            public_contact_email: 'tampered-escalate@example.invalid',
          },
        },
      });

      if (!actor.expectAdminAccess) {
        if (actor.name === 'anon') {
          assert.ok(
            rawTableRes.status === 401 || rawTableRes.status === 403,
            `anon raw content_settings SELECT must be denied (401/403), got ${rawTableRes.status}`,
          );
        } else {
          assert.equal(rawTableRes.status, 200);
          const rawRows = asArrayOfRecords(rawTableRes.body, `${actor.name} raw content_settings`);
          assert.equal(
            rawRows.length,
            0,
            `${actor.name} must read 0 rows from raw content_settings, got ${rawRows.length}`,
          );
        }
        assert.ok(
          getRpcRes.status >= 400,
          `${actor.name} rpc_admin_get_content must be denied, got HTTP ${getRpcRes.status}`,
        );
        assert.ok(
          saveRpcRes.status >= 400,
          `${actor.name} rpc_admin_save_content must be denied, got HTTP ${saveRpcRes.status}`,
        );
      } else {
        assert.equal(rawTableRes.status, 200, `Founder AAL2 raw content_settings expected 200, got ${rawTableRes.status}`);
        const rawRows = asArrayOfRecords(rawTableRes.body, 'founderAal2 raw content_settings');
        assert.equal(rawRows.length, 1);
        assert.equal(rawRows[0].public_contact_email, draftEmail);

        assert.equal(getRpcRes.status, 200, `Founder AAL2 rpc_admin_get_content expected 200, got ${getRpcRes.status}`);
        const rpcData = getRpcRes.body as Record<string, unknown>;
        assert.equal(rpcData.public_contact_enabled, false);
        assert.equal(rpcData.public_contact_email, draftEmail);
        assert.equal(rpcData.public_contact_whatsapp_url, draftWhatsapp);
        assert.equal(rpcData.public_contact_hours, draftHours);
      }
    }

    // 2. Founder AAL2 validation checks on rpc_admin_save_content (invalid email, http:// WhatsApp, >120-char hours)
    const invalidCases = [
      {
        label: 'invalid email',
        payload: { public_contact_email: 'not-an-email' },
      },
      {
        label: 'non-HTTPS WhatsApp URL',
        payload: { public_contact_whatsapp_url: 'http://wa.me/8801700000999' },
      },
      {
        label: 'arbitrary domain WhatsApp URL',
        payload: { public_contact_whatsapp_url: 'https://evil.invalid/8801700000999' },
      },
      {
        label: '>120 char operating hours',
        payload: { public_contact_hours: 'H'.repeat(121) },
      },
    ];

    for (const c of invalidCases) {
      const badSave = await postgrestRequest('rpc/rpc_admin_save_content', {
        method: 'POST',
        jwt: founderAal2Jwt,
        body: { p_settings: c.payload },
      });
      assert.ok(
        badSave.status >= 400 && badSave.rawText.includes('VALIDATION'),
        `Founder AAL2 invalid ${c.label} must fail with VALIDATION, got HTTP ${badSave.status}: ${badSave.rawText}`,
      );
    }

    // 3. Re-seed clean disabled draft, enable public_contact_enabled=true, verify propagation across all 4 roles, then disable
    const enableRes = await founder.client.rpc('rpc_admin_save_content', {
      p_settings: {
        public_contact_enabled: true,
        public_contact_email: draftEmail,
        public_contact_whatsapp_url: draftWhatsapp,
        public_contact_hours: draftHours,
      },
    });
    assert.equal(enableRes.error, null, `Founder AAL2 enable contact failed: ${enableRes.error?.message}`);

    const { data: anonViewEnabled, error: anonViewErr } = await anonClient
      .from('content_settings_public_view')
      .select('*')
      .limit(1)
      .single();
    assert.equal(anonViewErr, null, `anon client content_settings_public_view failed: ${anonViewErr?.message}`);
    assert.equal(anonViewEnabled.public_contact_enabled, true);
    assert.equal(anonViewEnabled.public_contact_email, draftEmail);
    assert.equal(anonViewEnabled.public_contact_whatsapp_url, draftWhatsapp);
    assert.equal(anonViewEnabled.public_contact_hours, draftHours);

    for (const actor of roleMatrix) {
      const pubRes = await postgrestRequest('published_content_settings?select=*', { jwt: actor.jwt });
      assert.equal(pubRes.status, 200);
      const rows = asArrayOfRecords(pubRes.body, `${actor.name} enabled published_content_settings`);
      assert.equal(rows[0].public_contact_enabled, true);
      assert.equal(rows[0].public_contact_email, draftEmail);
      assert.equal(rows[0].public_contact_whatsapp_url, draftWhatsapp);
      assert.equal(rows[0].public_contact_hours, draftHours);
    }

    // Toggle back to false without wiping fields -> projection must immediately mask back to NULL while Founder keeps drafts
    const disableRes = await founder.client.rpc('rpc_admin_save_content', {
      p_settings: { public_contact_enabled: false },
    });
    assert.equal(disableRes.error, null);
    assert.equal((disableRes.data as Record<string, unknown>).public_contact_email, draftEmail);

    const postDisableCust = await postgrestRequest('published_content_settings?select=*', { jwt: custA.jwt });
    assert.equal(postDisableCust.status, 200);
    const disabledRows = asArrayOfRecords(postDisableCust.body, 'CUSTOMER disabled published_content_settings');
    assert.equal(disabledRows[0].public_contact_enabled, false);
    assert.equal(disabledRows[0].public_contact_email, null);
    assert.equal(disabledRows[0].public_contact_whatsapp_url, null);
    assert.equal(disabledRows[0].public_contact_hours, null);

    // 4. Direct PostgREST DML tamper denial on published_content_settings & content_settings + trigger RPC denial across ALL 4 roles
    for (const actor of roleMatrix) {
      const postProj = await postgrestRequest('published_content_settings', {
        method: 'POST',
        jwt: actor.jwt,
        body: {
          id: 1,
          hero_headline_bn: 'Tampered',
          hero_headline_en: 'Tampered',
          universal_policy_version: initialContent.universal_policy_version,
        },
      });
      assert.ok(postProj.status >= 400, `${actor.name} direct POST published_content_settings must fail, got ${postProj.status}`);

      const patchProj = await postgrestRequest('published_content_settings?id=eq.1', {
        method: 'PATCH',
        jwt: actor.jwt,
        body: { public_contact_enabled: true, public_contact_email: 'tampered@example.invalid' },
      });
      assert.ok(patchProj.status >= 400, `${actor.name} direct PATCH published_content_settings must fail, got ${patchProj.status}`);

      const deleteProj = await postgrestRequest('published_content_settings?id=eq.1', {
        method: 'DELETE',
        jwt: actor.jwt,
      });
      assert.ok(deleteProj.status >= 400, `${actor.name} direct DELETE published_content_settings must fail, got ${deleteProj.status}`);

      const patchRaw = await postgrestRequest('content_settings?id=eq.1', {
        method: 'PATCH',
        jwt: actor.jwt,
        body: { public_contact_enabled: true },
      });
      assert.ok(patchRaw.status >= 400, `${actor.name} direct PATCH content_settings must fail, got ${patchRaw.status}`);

      const deleteRaw = await postgrestRequest('content_settings?id=eq.1', {
        method: 'DELETE',
        jwt: actor.jwt,
      });
      assert.ok(deleteRaw.status >= 400, `${actor.name} direct DELETE content_settings must fail, got ${deleteRaw.status}`);

      const syncRpc = await postgrestRequest('rpc/msit_sync_published_content_settings', {
        method: 'POST',
        jwt: actor.jwt,
        body: {},
      });
      assert.ok(
        syncRpc.status >= 400,
        `${actor.name} direct RPC call to internal trigger msit_sync_published_content_settings must be denied, got ${syncRpc.status}`,
      );
    }

    console.log('[PASS] CONTACT access-control suite passed across anon, CUSTOMER, Founder AAL1, and Founder AAL2.');
  } finally {
    await adminClient
      .from('content_settings')
      .update({
        hero_headline_bn: initialContent.hero_headline_bn,
        hero_headline_en: initialContent.hero_headline_en,
        featured_solution_ids: initialContent.featured_solution_ids,
        launchsite_preview_enabled: initialContent.launchsite_preview_enabled,
        universal_policy_version: initialContent.universal_policy_version,
        public_contact_enabled: initialContent.public_contact_enabled,
        public_contact_email: initialContent.public_contact_email,
        public_contact_whatsapp_url: initialContent.public_contact_whatsapp_url,
        public_contact_hours: initialContent.public_contact_hours,
      })
      .eq('id', 1);

    await adminClient.from('founder_roles').update({ active: false }).eq('user_id', founder.userId);
    for (const prev of prevFounders ?? []) {
      await adminClient.from('founder_roles').update({ active: true }).eq('user_id', (prev as { user_id: string }).user_id);
    }
  }
}

main().catch((err) => {
  console.error('[FAIL] contact-access-test:', err);
  process.exit(1);
});
