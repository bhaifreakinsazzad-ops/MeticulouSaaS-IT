// Supabase Edge Function: validate-payment-qr
// Server-side trusted QR image validator & immutable asset registrar.
// Verifies Founder AAL2 + active founder_roles, downloads actual bytes from msit-private,
// performs bounded PNG decompression and dimension validation (rejecting header-only or malformed files),
// computes SHA-256 digest, and registers the asset in public.validated_qr_assets.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const ALLOWED_METHODS = new Set(['bkash', 'nagad', 'upay', 'rocket', 'pathao_pay_qr']);
const MAX_QR_BYTES = 5 * 1024 * 1024;
const MAX_DIMENSION_PX = 4096;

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

interface ValidatedImageMeta {
  mimeType: 'image/png';
  width: number;
  height: number;
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

async function validatePng(bytes: Uint8Array): Promise<ValidatedImageMeta | null> {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 33) return null;
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== sig[i]) return null;
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let hasIhdr = false;
  let hasIdat = false;
  let hasIend = false;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idat: Uint8Array[] = [];

  while (offset + 12 <= bytes.length) {
    const chunkLen = readUint32BE(bytes, offset);
    const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
    const dataStart = offset + 8;
    const nextOffset = dataStart + chunkLen + 4;
    if (chunkLen > bytes.length || nextOffset > bytes.length) return null;

    if (type === 'IHDR') {
      if (hasIhdr || chunkLen !== 13) return null;
      width = readUint32BE(bytes, dataStart);
      height = readUint32BE(bytes, dataStart + 4);
      bitDepth = bytes[dataStart + 8];
      colorType = bytes[dataStart + 9];
      interlace = bytes[dataStart + 12];
      hasIhdr = true;
    } else if (type === 'IDAT') {
      if (!hasIhdr || chunkLen === 0) return null;
      hasIdat = true;
      idat.push(bytes.subarray(dataStart, dataStart + chunkLen));
    } else if (type === 'IEND') {
      if (chunkLen !== 0) return null;
      hasIend = true;
      break;
    }
    offset = nextOffset;
  }

  if (!hasIhdr || !hasIdat || !hasIend || interlace !== 0) return null;
  if (width <= 0 || height <= 0 || width > MAX_DIMENSION_PX || height > MAX_DIMENSION_PX) return null;
  const channels = new Map([[0, 1], [2, 3], [3, 1], [4, 2], [6, 4]]).get(colorType);
  if (!channels || ![1, 2, 4, 8, 16].includes(bitDepth)) return null;
  const expected = (Math.ceil(width * channels * bitDepth / 8) + 1) * height;
  if (expected > 64 * 1024 * 1024) return null;
  const compressed = new Uint8Array(idat.reduce((sum, part) => sum + part.length, 0));
  let position = 0;
  for (const part of idat) {
    compressed.set(part, position);
    position += part.length;
  }
  try {
    const reader = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
    let decoded = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      decoded += value.length;
      if (decoded > expected) {
        await reader.cancel();
        return null;
      }
    }
    if (decoded !== expected) return null;
  } catch {
    return null;
  }
  return { mimeType: 'image/png', width, height };
}

async function validateImageBytes(bytes: Uint8Array): Promise<ValidatedImageMeta | null> {
  return validatePng(bytes);
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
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
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const authHeader = req.headers.get('Authorization') ?? '';
  if (!supabaseUrl || !serviceKey || !authHeader.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ error: 'UNAUTHORIZED' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const jwt = authHeader.slice('Bearer '.length);
  const adminClient = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userRes, error: userErr } = await adminClient.auth.getUser(jwt);
  if (userErr || !userRes?.user) {
    return new Response(JSON.stringify({ error: 'UNAUTHORIZED: Invalid token.' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const callerId = userRes.user.id;
  const callerAal = parseJwtAal(jwt);
  const { data: founderRow } = await adminClient
    .from('founder_roles')
    .select('active')
    .eq('user_id', callerId)
    .maybeSingle();

  if (!founderRow?.active || callerAal !== 'aal2') {
    return new Response(JSON.stringify({ error: 'FORBIDDEN: Founder AAL2 MFA required.' }), {
      status: 403,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  let body: { method_id?: string; object_key?: string };
  try {
    body = (await req.json()) as { method_id?: string; object_key?: string };
  } catch {
    return new Response(JSON.stringify({ error: 'VALIDATION: Invalid JSON body.' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const methodId = String(body.method_id ?? '').trim();
  const objectKey = String(body.object_key ?? '').trim();

  if (!ALLOWED_METHODS.has(methodId)) {
    return new Response(JSON.stringify({ error: 'VALIDATION: Unsupported payment method.' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  if (
    !objectKey ||
    objectKey.includes('..') ||
    objectKey.includes('\\') ||
    (!objectKey.startsWith(`payment-qr/${methodId}-`) && !objectKey.startsWith(`payment-qr/${methodId}/`)) ||
    !/\.png$/i.test(objectKey)
  ) {
    return new Response(JSON.stringify({ error: 'VALIDATION: Invalid payment QR object key.' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const { data: blob, error: dlErr } = await adminClient.storage.from('msit-private').download(objectKey);
  if (dlErr || !blob) {
    return new Response(JSON.stringify({ error: 'NOT_FOUND: Payment QR object not found in private storage.' }), {
      status: 404,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_QR_BYTES) {
    return new Response(JSON.stringify({ error: 'VALIDATION: Payment QR byte size must be between 1 byte and 5 MB.' }), {
      status: 422,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const meta = await validateImageBytes(bytes);
  if (!meta) {
    return new Response(
      JSON.stringify({ error: 'VALIDATION: Uploaded file is not a complete valid PNG image.' }),
      { status: 422, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }

  const digest = await sha256Hex(bytes);
  const { error: regErr } = await adminClient.from('validated_qr_assets').insert({
    object_key: objectKey,
    method_id: methodId,
    bucket_id: 'msit-private',
    mime_type: meta.mimeType,
    size_bytes: bytes.length,
    width_px: meta.width,
    height_px: meta.height,
    sha256_hex: digest,
    validated_by: callerId,
  });

  if (regErr) {
    return new Response(JSON.stringify({ error: `VALIDATION: Could not register QR asset (${regErr.message}).` }), {
      status: 409,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  return new Response(
    JSON.stringify({
      validated: true,
      object_key: objectKey,
      method_id: methodId,
      mime_type: meta.mimeType,
      size_bytes: bytes.length,
      width_px: meta.width,
      height_px: meta.height,
      sha256_hex: digest,
    }),
    { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
  );
});
