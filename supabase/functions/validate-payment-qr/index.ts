// Supabase Edge Function: validate-payment-qr
// Server-side trusted QR image validator & immutable asset registrar.
// Verifies Founder AAL2 + active founder_roles, downloads actual bytes from msit-private,
// structurally validates PNG/JPEG/WEBP chunks & dimensions (rejecting header-only or malformed files),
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
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  width: number;
  height: number;
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

function readUint16BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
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

function validateJpeg(bytes: Uint8Array): ValidatedImageMeta | null {
  if (bytes.length < 16 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  let width = 0;
  let height = 0;
  let hasSof = false;
  let hasSos = false;
  let hasEoi = false;

  while (offset + 1 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.length) break;
    const marker = bytes[offset];
    offset += 1;

    if (marker === 0xd9) {
      hasEoi = true;
      break;
    }
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      continue;
    }
    if (offset + 2 > bytes.length) return null;
    const segLen = readUint16BE(bytes, offset);
    if (segLen < 2 || offset + segLen > bytes.length) return null;

    if (
      marker === 0xc0 || marker === 0xc1 || marker === 0xc2 || marker === 0xc3 ||
      marker === 0xc5 || marker === 0xc6 || marker === 0xc7 || marker === 0xc9 ||
      marker === 0xca || marker === 0xcb || marker === 0xcd || marker === 0xce || marker === 0xcf
    ) {
      if (segLen < 7) return null;
      height = readUint16BE(bytes, offset + 3);
      width = readUint16BE(bytes, offset + 5);
      hasSof = true;
    }

    if (marker === 0xda) {
      hasSos = true;
      // Scan entropy-coded segment for EOI (FF D9)
      for (let i = offset + segLen; i + 1 < bytes.length; i++) {
        if (bytes[i] === 0xff && bytes[i + 1] === 0xd9) {
          hasEoi = true;
          break;
        }
      }
      break;
    }
    offset += segLen;
  }

  if (!hasSof || !hasSos || !hasEoi) return null;
  if (width <= 0 || height <= 0 || width > MAX_DIMENSION_PX || height > MAX_DIMENSION_PX) return null;
  return { mimeType: 'image/jpeg', width, height };
}

function validateWebp(bytes: Uint8Array): ValidatedImageMeta | null {
  if (bytes.length < 30) return null;
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const webp = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (riff !== 'RIFF' || webp !== 'WEBP') return null;

  const riffSize = readUint32LE(bytes, 4);
  if (riffSize < 12 || riffSize + 8 > bytes.length) return null;

  const chunkType = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
  const chunkSize = readUint32LE(bytes, 16);
  if (chunkSize === 0 || 20 + chunkSize > bytes.length) return null;

  let width = 0;
  let height = 0;
  if (chunkType === 'VP8 ' && chunkSize >= 10 && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
    width = (bytes[26] | (bytes[27] << 8)) & 0x3fff;
    height = (bytes[28] | (bytes[29] << 8)) & 0x3fff;
  } else if (chunkType === 'VP8L' && chunkSize >= 5 && bytes[20] === 0x2f) {
    const bits = readUint32LE(bytes, 21);
    width = (bits & 0x3fff) + 1;
    height = ((bits >> 14) & 0x3fff) + 1;
  } else if (chunkType === 'VP8X' && chunkSize >= 10) {
    width = (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)) + 1;
    height = (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)) + 1;
  } else {
    return null;
  }

  if (width <= 0 || height <= 0 || width > MAX_DIMENSION_PX || height > MAX_DIMENSION_PX) return null;
  return { mimeType: 'image/webp', width, height };
}

async function validateImageBytes(bytes: Uint8Array): Promise<ValidatedImageMeta | null> {
  if (bytes[0] === 0x89) return validatePng(bytes);
  return validateJpeg(bytes) ?? validateWebp(bytes);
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
    !/\.(png|jpg|jpeg|webp)$/i.test(objectKey)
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
      JSON.stringify({ error: 'VALIDATION: Uploaded file is not a complete valid PNG, JPEG, or WEBP image.' }),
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
