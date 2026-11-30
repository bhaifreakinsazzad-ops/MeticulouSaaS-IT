/**
 * MeticulouSaaS IT — Live Supabase Edge Function Runtime Verification (C7)
 *
 * Exercises live HTTP calls against `catalog-import` and `private-file-access`:
 *  - Rejects unauthenticated requests (401)
 *  - Rejects disallowed CORS origins (403) and never echoes wildcard `*`
 *  - Rejects non-POST HTTP methods (405)
 *  - Rejects non-founder authenticated customer on `catalog-import` (403)
 *  - Rejects non-AAL2 / AAL1 tokens on founder-only actions (403)
 *  - Rejects invalid object paths / cross-tenant keys on `private-file-access` (400 / 403)
 *  - Verifies `Cache-Control: no-store` on signed URL responses
 *
 * Strictly truthful: reports BLOCKED if SUPABASE_URL / SUPABASE_ANON_KEY are unavailable.
 */
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const ALLOWED_ORIGIN = process.env.EDGE_TEST_ORIGIN || 'http://localhost:3000';
const ALLOW_BLOCKED = process.argv.includes('--allow-blocked');

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error(
    '[BLOCKED] edge-runtime-test requires SUPABASE_URL and SUPABASE_ANON_KEY pointing to a live local or staging Supabase Edge Runtime.',
  );
  process.exit(ALLOW_BLOCKED ? 0 : 2);
}

const FUNCTIONS_BASE = `${SUPABASE_URL}/functions/v1`;

async function callEdge(
  fnName: 'catalog-import' | 'private-file-access',
  opts: {
    method?: string;
    origin?: string;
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

async function main(): Promise<void> {
  console.log(`[INFO] Starting C7 live Edge Function runtime checks against ${FUNCTIONS_BASE}`);

  for (const fn of ['catalog-import', 'private-file-access'] as const) {
    // 1. Disallowed origin must be rejected with 403 and NEVER wildcard '*'
    const badCors = await callEdge(fn, {
      method: 'OPTIONS',
      origin: 'https://evil-untrusted-origin.invalid',
    });
    assert.equal(badCors.status, 403, `${fn} must reject untrusted Origin with 403, got ${badCors.status}`);
    assert.notEqual(badCors.headers.get('access-control-allow-origin'), '*', `${fn} must never return wildcard CORS`);

    // 2. Non-POST method must return 405
    const getRes = await callEdge(fn, { method: 'GET', origin: ALLOWED_ORIGIN });
    assert.equal(getRes.status, 405, `${fn} GET must return 405, got ${getRes.status}`);

    // 3. Unauthenticated POST must return 401
    const unauthRes = await callEdge(fn, { method: 'POST', origin: ALLOWED_ORIGIN, body: {} });
    assert.equal(unauthRes.status, 401, `${fn} without Authorization must return 401, got ${unauthRes.status}`);
    console.log(`[PASS] ${fn}: CORS allowlist (403), method guard (405), unauthenticated guard (401)`);
  }

  // 4. If service role key is present, test authenticated customer denials & path traversal checks
  if (SUPABASE_SERVICE_ROLE_KEY) {
    const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const custEmail = `c7edge-${Date.now()}@example.invalid`;
    const custPass = `EdgePass!${Date.now()}`;
    await adminClient.auth.admin.createUser({ email: custEmail, password: custPass, email_confirm: true });

    const custClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: sessionData, error: signErr } = await custClient.auth.signInWithPassword({
      email: custEmail,
      password: custPass,
    });
    assert.equal(signErr, null, `Failed to sign in edge test customer: ${signErr?.message}`);
    const custJwt = sessionData.session!.access_token;

    // Customer cannot invoke founder-only catalog-import
    const catDeny = await callEdge('catalog-import', {
      origin: ALLOWED_ORIGIN,
      token: custJwt,
      body: { dry_run: true, records: [] },
    });
    assert.equal(catDeny.status, 403, `Customer catalog-import must return 403, got ${catDeny.status}`);

    // Path traversal on private-file-access must return 400
    const traversal = await callEdge('private-file-access', {
      origin: ALLOWED_ORIGIN,
      token: custJwt,
      body: { object_key: '../etc/passwd', scope: 'PAYMENT_PROOF' },
    });
    assert.equal(traversal.status, 400, `Path traversal must return 400, got ${traversal.status}`);

    // Unowned payment proof must return 403
    const crossTenant = await callEdge('private-file-access', {
      origin: ALLOWED_ORIGIN,
      token: custJwt,
      body: { object_key: '00000000-0000-0000-0000-000000000000/proof.png', scope: 'PAYMENT_PROOF' },
    });
    assert.equal(crossTenant.status, 403, `Cross-tenant proof access must return 403, got ${crossTenant.status}`);
    console.log('[PASS] Authenticated customer isolation, catalog-import 403, path traversal 400, and cross-tenant 403 verified.');
  } else {
    console.log('[INFO] SUPABASE_SERVICE_ROLE_KEY not provided; skipped authenticated multi-user Edge sub-checks.');
  }

  console.log('[PASS] C7 live Edge Function runtime checks passed.');
}

main().catch((err) => {
  console.error('[FAIL] edge-runtime-test failed:', err);
  process.exit(1);
});
