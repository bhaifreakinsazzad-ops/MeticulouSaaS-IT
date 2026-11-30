// Supabase Edge Function: private-file-access
// Issues short-lived (120s) signed URLs from the private 'msit-private' bucket
// after strictly verifying caller JWT, object purpose, tenant/order ownership (or Founder AAL2),
// path safety, and publication/eligibility state.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

function buildAllowedOrigins(): Set<string> {
  const rawList = [
    Deno.env.get('ALLOWED_ORIGINS') ?? '',
    Deno.env.get('APP_URL') ?? '',
  ]
    .join(',')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter((s) => s.length > 0 && s !== '*' && /^https?:\/\/[^/\s]+$/i.test(s));
  return new Set(rawList);
}

function evaluateCors(req: Request): { allowed: boolean; headers: Record<string, string> } {
  const baseHeaders: Record<string, string> = {
    'Vary': 'Origin',
    'Cache-Control': 'no-store',
  };
  const reqOriginRaw = req.headers.get('Origin');
  if (!reqOriginRaw) {
    return { allowed: true, headers: baseHeaders };
  }
  const reqOrigin = reqOriginRaw.trim().replace(/\/+$/, '');
  const allowlist = buildAllowedOrigins();
  const allowLocal = Deno.env.get('ALLOW_LOCAL_ORIGINS') === 'true';
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(reqOrigin);
  if (allowlist.has(reqOrigin) || (allowLocal && isLocal)) {
    return {
      allowed: true,
      headers: {
        ...baseHeaders,
        'Access-Control-Allow-Origin': reqOrigin,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      },
    };
  }
  return { allowed: false, headers: baseHeaders };
}

function decodeBase64Url(segment: string): string {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
  return atob(padded);
}

function parseJwtAal(token: string): string {
  try {
    const parts = token.split('.');
    if (parts.length < 2) return 'aal1';
    const payload = JSON.parse(decodeBase64Url(parts[1] ?? ''));
    return String(payload?.aal ?? 'aal1');
  } catch {
    return 'aal1';
  }
}

const BLOCKED_EXT_RE = /\.(svg|html|htm|js|mjs|cjs|exe|sh|bat|php)$/i;

function isSafeKey(key: string, expectedPrefix: string): boolean {
  if (!key || key.includes('..') || key.includes('\\') || key.includes('\0')) return false;
  if (BLOCKED_EXT_RE.test(key)) return false;
  return key.startsWith(expectedPrefix);
}

interface PrivateFileRequest {
  purpose?: 'DELIVERY' | 'PROOF' | 'ASSET' | 'PAYMENT_QR';
  order_id?: string;
  delivery_id?: string;
  payment_id?: string;
  asset_id?: string;
  method_id?: string;
}

Deno.serve(async (req: Request) => {
  const cors = evaluateCors(req);
  const corsHeaders = cors.headers;
  if (!cors.allowed) {
    return new Response(JSON.stringify({ error: 'FORBIDDEN: Origin not allowed.' }), {
      status: 403,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const authHeader = req.headers.get('Authorization') ?? '';

  if (!authHeader.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ error: 'UNAUTHENTICATED: Bearer token required.' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const jwt = authHeader.slice(7);
  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userErr } = await callerClient.auth.getUser(jwt);
  if (userErr || !userData.user) {
    return new Response(JSON.stringify({ error: 'UNAUTHENTICATED: Invalid session.' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  let body: PrivateFileRequest;
  try {
    body = (await req.json()) as PrivateFileRequest;
  } catch {
    return new Response(JSON.stringify({ error: 'VALIDATION: Invalid JSON request body.' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const purpose = body.purpose ?? 'DELIVERY';
  const serviceClient = createClient(supabaseUrl, serviceRoleKey);
  const { data: founderRow } = await serviceClient
    .from('founder_roles')
    .select('active')
    .eq('user_id', userData.user.id)
    .eq('active', true)
    .maybeSingle();

  const isFounderAal2 = Boolean(founderRow?.active) && parseJwtAal(jwt) === 'aal2';

  let objectKey = '';
  let downloadName: string | undefined;
  let entityType = 'FILE';
  let entityId = '';
  let auditSummary = '';

  if (purpose === 'DELIVERY') {
    if (!body.order_id || !body.delivery_id) {
      return new Response(JSON.stringify({ error: 'VALIDATION: order_id and delivery_id are required.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const [{ data: order }, { data: delivery }] = await Promise.all([
      serviceClient.from('orders').select('id, owner_id, order_code').eq('id', body.order_id).maybeSingle(),
      serviceClient
        .from('delivery_versions')
        .select('id, order_id, file_name, storage_object_key, published')
        .eq('id', body.delivery_id)
        .eq('order_id', body.order_id)
        .maybeSingle(),
    ]);
    if (!order || !delivery) {
      return new Response(JSON.stringify({ error: 'NOT_FOUND: Deliverable not found.' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const isOwner = order.owner_id === userData.user.id && delivery.published === true;
    if (!isOwner && !isFounderAal2) {
      return new Response(JSON.stringify({ error: 'FORBIDDEN: Access denied to private deliverable.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    objectKey = String(delivery.storage_object_key ?? '');
    if (!isSafeKey(objectKey, `deliveries/${order.id}/`) && !isSafeKey(objectKey, `owners/${order.owner_id}/`)) {
      return new Response(JSON.stringify({ error: 'VALIDATION: Invalid deliverable storage key.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    downloadName = delivery.file_name;
    entityType = 'DELIVERY';
    entityId = delivery.id;
    auditSummary = `Issued 120s signed delivery link for ${order.order_code}`;
  } else if (purpose === 'PROOF') {
    if (!body.payment_id) {
      return new Response(JSON.stringify({ error: 'VALIDATION: payment_id is required.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const { data: payment } = await serviceClient
      .from('payment_submissions')
      .select('id, order_id, owner_id, proof_file_name, proof_object_key')
      .eq('id', body.payment_id)
      .maybeSingle();
    if (!payment || !payment.proof_object_key) {
      return new Response(JSON.stringify({ error: 'NOT_FOUND: Payment proof not found.' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    if (payment.owner_id !== userData.user.id && !isFounderAal2) {
      return new Response(JSON.stringify({ error: 'FORBIDDEN: Access denied to payment proof.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    objectKey = String(payment.proof_object_key);
    if (!isSafeKey(objectKey, `owners/${payment.owner_id}/orders/${payment.order_id}/proofs/`)) {
      return new Response(JSON.stringify({ error: 'VALIDATION: Invalid payment proof storage path.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    downloadName = payment.proof_file_name ?? 'payment-proof';
    entityType = 'PAYMENT';
    entityId = payment.id;
    auditSummary = `Issued 120s signed payment proof link for payment ${payment.id}`;
  } else if (purpose === 'ASSET') {
    if (!body.asset_id) {
      return new Response(JSON.stringify({ error: 'VALIDATION: asset_id is required.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const { data: asset } = await serviceClient
      .from('business_assets')
      .select('id, owner_id, file_name, storage_object_key')
      .eq('id', body.asset_id)
      .maybeSingle();
    if (!asset || !asset.storage_object_key) {
      return new Response(JSON.stringify({ error: 'NOT_FOUND: Business asset not found.' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    if (asset.owner_id !== userData.user.id && !isFounderAal2) {
      return new Response(JSON.stringify({ error: 'FORBIDDEN: Access denied to business asset.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    objectKey = String(asset.storage_object_key);
    if (!isSafeKey(objectKey, `owners/${asset.owner_id}/assets/`)) {
      return new Response(JSON.stringify({ error: 'VALIDATION: Invalid asset storage path.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    downloadName = asset.file_name;
    entityType = 'ASSET';
    entityId = asset.id;
    auditSummary = `Issued 120s signed asset link for ${asset.file_name}`;
  } else if (purpose === 'PAYMENT_QR') {
    if (!body.order_id || !body.method_id) {
      return new Response(JSON.stringify({ error: 'VALIDATION: order_id and method_id are required for PAYMENT_QR.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const [{ data: order }, { data: cfg }, { data: sec }] = await Promise.all([
      serviceClient.from('orders').select('id, owner_id, state, balance_due_minor').eq('id', body.order_id).maybeSingle(),
      serviceClient.from('payment_method_configs').select('id, enabled').eq('id', body.method_id).maybeSingle(),
      serviceClient
        .from('payment_method_secrets')
        .select('method_id, qr_object_key, founder_terms_confirmed')
        .eq('method_id', body.method_id)
        .maybeSingle(),
    ]);
    if (!order || !cfg?.enabled || !sec?.founder_terms_confirmed || !sec.qr_object_key) {
      return new Response(JSON.stringify({ error: 'NOT_FOUND: Payment QR asset not available.' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const isEligibleOwner =
      order.owner_id === userData.user.id &&
      Number(order.balance_due_minor) > 0 &&
      ['AWAITING_PAYMENT', 'PAYMENT_REVIEW', 'CONFIRMED'].includes(String(order.state));
    if (!isEligibleOwner && !isFounderAal2) {
      return new Response(JSON.stringify({ error: 'FORBIDDEN: Order is not eligible for payment QR access.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    objectKey = String(sec.qr_object_key);
    const isMethodScopedQr =
      isSafeKey(objectKey, `payment-qr/${body.method_id}-`) ||
      isSafeKey(objectKey, `payment-qr/${body.method_id}/`);
    if (!isMethodScopedQr) {
      return new Response(JSON.stringify({ error: 'VALIDATION: Invalid or cross-method payment QR storage path.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const { data: validated } = await serviceClient
      .from('validated_qr_assets')
      .select('method_id, mime_type, sha256_hex, size_bytes')
      .eq('object_key', objectKey)
      .maybeSingle();
    if (
      !validated ||
      validated.method_id !== body.method_id ||
      validated.mime_type !== 'image/png' ||
      !/\.png$/i.test(objectKey)
    ) {
      return new Response(JSON.stringify({ error: 'NOT_FOUND: Validated payment QR is unavailable.' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const { data: qrBlob, error: qrError } = await serviceClient.storage.from('msit-private').download(objectKey);
    if (qrError || !qrBlob || qrBlob.size !== Number(validated.size_bytes)) {
      return new Response(JSON.stringify({ error: 'CONFLICT: Payment QR changed after validation.' }), {
        status: 409,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const digest = await crypto.subtle.digest('SHA-256', await qrBlob.arrayBuffer());
    const actualHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    if (actualHash !== validated.sha256_hex) {
      return new Response(JSON.stringify({ error: 'CONFLICT: Payment QR changed after validation.' }), {
        status: 409,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    entityType = 'PAYMENT_QR';
    entityId = `${body.method_id}:${order.id}`;
    auditSummary = `Issued 120s signed payment QR URL for method ${body.method_id}`;
  } else {
    return new Response(JSON.stringify({ error: 'VALIDATION: Unsupported file access purpose.' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const { data: signed, error: signErr } = await serviceClient.storage
    .from('msit-private')
    .createSignedUrl(objectKey, 120, downloadName ? { download: downloadName } : undefined);

  if (signErr || !signed?.signedUrl) {
    return new Response(JSON.stringify({ error: signErr?.message ?? 'Failed to issue signed download URL.' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  await serviceClient.from('audit_events').insert({
    actor_id: userData.user.id,
    actor_role: isFounderAal2 ? 'FOUNDER_ADMIN' : 'CUSTOMER',
    action: `${purpose}_SIGNED_URL_ISSUED`,
    entity_type: entityType,
    entity_id: entityId,
    summary: auditSummary,
  });

  return new Response(
    JSON.stringify({
      url: signed.signedUrl,
      fileName: downloadName ?? null,
      expires_in_seconds: 120,
    }),
    {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    },
  );
});
