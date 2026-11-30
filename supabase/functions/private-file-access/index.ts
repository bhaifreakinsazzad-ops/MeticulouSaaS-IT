// Supabase Edge Function: private-file-access
// Issues short-lived (120s) signed URLs from the private 'msit-private' bucket
// after verifying caller JWT, order ownership (or Founder AAL2), and published flag.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

function getCorsHeaders(req: Request): Record<string, string> {
  const configuredOrigin = Deno.env.get('APP_URL') ?? '';
  const reqOrigin = req.headers.get('Origin') ?? '';
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(reqOrigin);
  const allowedOrigin = reqOrigin && (reqOrigin === configuredOrigin || isLocal) ? reqOrigin : configuredOrigin || 'http://localhost:3000';
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Vary': 'Origin',
    'Cache-Control': 'no-store',
  };
}

function parseJwtAal(token: string): string {
  try {
    const payload = JSON.parse(atob(token.split('.')[1] ?? ''));
    return String(payload?.aal ?? 'aal1');
  } catch {
    return 'aal1';
  }
}

Deno.serve(async (req: Request) => {
  const corsHeaders = getCorsHeaders(req);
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

  let body: { order_id?: string; delivery_id?: string };
  try {
    body = (await req.json()) as { order_id?: string; delivery_id?: string };
  } catch {
    return new Response(JSON.stringify({ error: 'VALIDATION: Invalid JSON request body.' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  if (!body.order_id || !body.delivery_id) {
    return new Response(JSON.stringify({ error: 'VALIDATION: order_id and delivery_id are required.' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const serviceClient = createClient(supabaseUrl, serviceRoleKey);
  const [{ data: order }, { data: delivery }, { data: founderRow }] = await Promise.all([
    serviceClient.from('orders').select('id, owner_id, order_code').eq('id', body.order_id).maybeSingle(),
    serviceClient
      .from('delivery_versions')
      .select('id, order_id, file_name, storage_object_key, published')
      .eq('id', body.delivery_id)
      .eq('order_id', body.order_id)
      .maybeSingle(),
    serviceClient.from('founder_roles').select('active').eq('user_id', userData.user.id).eq('active', true).maybeSingle(),
  ]);

  if (!order || !delivery) {
    return new Response(JSON.stringify({ error: 'NOT_FOUND: Deliverable not found.' }), {
      status: 404,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const isFounderAal2 = Boolean(founderRow?.active) && parseJwtAal(jwt) === 'aal2';
  const isOwner = order.owner_id === userData.user.id && delivery.published === true;

  if (!isOwner && !isFounderAal2) {
    return new Response(JSON.stringify({ error: 'FORBIDDEN: Access denied to private deliverable.' }), {
      status: 403,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const objectKey = String(delivery.storage_object_key ?? '');
  if (!objectKey || objectKey.includes('..') || (!objectKey.startsWith('deliveries/') && !objectKey.startsWith('owners/'))) {
    return new Response(JSON.stringify({ error: 'VALIDATION: Invalid deliverable storage key.' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const { data: signed, error: signErr } = await serviceClient.storage
    .from('msit-private')
    .createSignedUrl(objectKey, 120, { download: delivery.file_name });

  if (signErr || !signed?.signedUrl) {
    return new Response(JSON.stringify({ error: signErr?.message ?? 'Failed to issue signed download URL.' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  await serviceClient.from('audit_events').insert({
    actor_id: userData.user.id,
    actor_role: isFounderAal2 ? 'FOUNDER_ADMIN' : 'CUSTOMER',
    action: 'DELIVERY_SIGNED_URL_ISSUED',
    entity_type: 'DELIVERY',
    entity_id: delivery.id,
    summary: `Issued 120s signed download link for ${order.order_code}`,
  });

  return new Response(
    JSON.stringify({
      url: signed.signedUrl,
      fileName: delivery.file_name,
      expires_in_seconds: 120,
    }),
    {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    },
  );
});
