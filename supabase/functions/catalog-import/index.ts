// Supabase Edge Function: catalog-import
// Founder-AAL2-only staging catalog validation and idempotent import endpoint.
// Never activates prices or publishes unapproved rates.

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

interface ImportPayload {
  source_name?: string;
  departments?: Array<{ id: string; sequence: number; name_en: string; name_bn?: string; description_en?: string; description_bn?: string }>;
  services?: Array<{ id: string; department_id: string; name_en: string; name_bn?: string; summary_en?: string; summary_bn?: string; slug: string }>;
  core_rate_options?: Array<Record<string, unknown>>;
  addons?: Array<Record<string, unknown>>;
  solutions?: Array<Record<string, unknown>>;
  managed_plan_tiers?: Array<Record<string, unknown>>;
}

function sanitizeCell(value: unknown): string {
  const s = String(value ?? '').trim();
  return /^[=+\-@]/.test(s) ? `'${s}` : s;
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

  const serviceClient = createClient(supabaseUrl, serviceRoleKey);
  const { data: founderRow } = await serviceClient
    .from('founder_roles')
    .select('user_id, active')
    .eq('user_id', userData.user.id)
    .eq('active', true)
    .maybeSingle();

  if (!founderRow?.active || parseJwtAal(jwt) !== 'aal2') {
    return new Response(JSON.stringify({ error: 'FORBIDDEN: Founder AAL2 MFA verification required.' }), {
      status: 403,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  let body: ImportPayload;
  try {
    body = (await req.json()) as ImportPayload;
  } catch {
    return new Response(JSON.stringify({ error: 'VALIDATION: Malformed JSON body.' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const depts = body.departments ?? [];
  const svcs = body.services ?? [];
  const cores = body.core_rate_options ?? [];
  const addons = body.addons ?? [];
  const sols = body.solutions ?? [];
  const plans = body.managed_plan_tiers ?? [];
  const planFamilies = new Set(plans.map((p) => String(p.parent_id ?? '')));

  const errors: string[] = [];
  if (depts.length !== 7) errors.push(`Expected 7 departments, got ${depts.length}`);
  if (svcs.length !== 39) errors.push(`Expected 39 services, got ${svcs.length}`);
  if (cores.length !== 67) errors.push(`Expected 67 core_rate_options, got ${cores.length}`);
  if (addons.length !== 54) errors.push(`Expected 54 addons, got ${addons.length}`);
  if (sols.length !== 14) errors.push(`Expected 14 solutions, got ${sols.length}`);
  if (plans.length !== 10) errors.push(`Expected 10 managed_plan_tiers, got ${plans.length}`);
  if (planFamilies.size !== 9) errors.push(`Expected 9 plan families, got ${planFamilies.size}`);

  const seenIds = new Set<string>();
  const combined = [
    ...cores.map((r) => ({ ...r, kind: 'CORE' })),
    ...addons.map((r) => ({ ...r, kind: 'ADDON' })),
    ...sols.map((r) => ({ ...r, kind: 'SOLUTION' })),
    ...plans.map((r) => ({ ...r, kind: 'PLAN_TIER' })),
  ];

  for (const row of combined) {
    const id = String((row as Record<string, unknown>).id ?? '');
    if (!id) {
      errors.push('Rate row missing id.');
      continue;
    }
    if (seenIds.has(id)) {
      errors.push(`Duplicate rate id: ${id}`);
    }
    seenIds.add(id);
  }
  if (seenIds.size !== 145) {
    errors.push(`Expected 145 unique rates, got ${seenIds.size}`);
  }

  if (errors.length > 0) {
    return new Response(JSON.stringify({ error: 'VALIDATION_FAILED', details: errors }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const encoder = new TextEncoder();
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(JSON.stringify(body)));
  const checksum = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const { data: batch, error: batchErr } = await serviceClient
    .from('staging_import_batches')
    .insert({
      source_name: sanitizeCell(body.source_name || 'edge-catalog-import'),
      source_checksum: checksum,
      row_count: seenIds.size,
      status: 'STAGED',
      imported_by: userData.user.id,
      summary_json: {
        departments: depts.length,
        services: svcs.length,
        core_rate_options: cores.length,
        addons: addons.length,
        solutions: sols.length,
        managed_plan_tiers: plans.length,
        managed_plan_families: planFamilies.size,
      },
    })
    .select('*')
    .single();

  if (batchErr || !batch) {
    return new Response(JSON.stringify({ error: batchErr?.message ?? 'Failed to record batch.' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  // Upsert sanitized departments & draft rates without activating prices
  await serviceClient.from('departments').upsert(
    depts.map((d) => ({
      id: d.id,
      sequence: d.sequence,
      name_en: sanitizeCell(d.name_en),
      name_bn: sanitizeCell(d.name_bn ?? d.name_en),
      description_en: sanitizeCell(d.description_en ?? ''),
      description_bn: sanitizeCell(d.description_bn ?? ''),
      draft_bn: true,
    })),
    { onConflict: 'id' },
  );

  await serviceClient.from('service_families').upsert(
    svcs.map((s) => ({
      id: s.id,
      department_id: s.department_id,
      name_en: sanitizeCell(s.name_en),
      name_bn: sanitizeCell(s.name_bn ?? s.name_en),
      summary_en: sanitizeCell(s.summary_en ?? ''),
      summary_bn: sanitizeCell(s.summary_bn ?? ''),
      draft_bn: true,
      availability: 'UNAPPROVED',
      publication: 'DRAFT',
      slug: sanitizeCell(s.slug),
    })),
    { onConflict: 'id', ignoreDuplicates: true },
  );

  await serviceClient.from('rate_options').upsert(
    combined.map((r: Record<string, unknown>) => ({
      id: String(r.id),
      parent_id: String(r.parent_id ?? r.id),
      kind: String(r.kind),
      name_en: sanitizeCell(r.name_en),
      name_bn: sanitizeCell(r.name_bn ?? r.name_en),
      mode: String(r.mode ?? 'quote'),
      unit: sanitizeCell(r.unit ?? 'project'),
      unit_bn: sanitizeCell(r.unit_bn ?? 'প্রজেক্ট'),
      quote_basis_qty: Math.max(1, Number(r.quote_basis_qty ?? 1)),
      scope_en: sanitizeCell(r.scope_en ?? ''),
      scope_bn: sanitizeCell(r.scope_bn ?? ''),
      draft_bn: true,
      source_release_status: r.source_release_status === 'PILOT_GATE' ? 'PILOT_GATE' : 'PRE_RELEASE',
      active: false,
      price_minor: null,
      currency: 'BDT',
      price_version: 'source-v1',
      is_recurring: Boolean(r.is_recurring ?? false),
      billing_period: r.billing_period === 'month' ? 'month' : 'one_time',
      included_qty: Math.max(0, Number(r.included_qty ?? 0)),
      alias_of: r.alias_of ? String(r.alias_of) : null,
    })),
    { onConflict: 'id', ignoreDuplicates: true },
  );

  await serviceClient.from('staging_import_batches').update({ status: 'VALIDATED' }).eq('id', batch.id);
  await serviceClient.from('audit_events').insert({
    actor_id: userData.user.id,
    actor_role: 'FOUNDER_ADMIN',
    action: 'CATALOG_STAGING_IMPORT',
    entity_type: 'IMPORT_BATCH',
    entity_id: batch.id,
    summary: `Validated staging import (${seenIds.size} rates, sha256=${checksum.slice(0, 12)})`,
  });

  return new Response(JSON.stringify({ batch_id: batch.id, checksum, unique_rates: seenIds.size, status: 'VALIDATED' }), {
    status: 200,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
});
