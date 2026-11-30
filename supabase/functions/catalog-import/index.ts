// Supabase Edge Function: catalog-import
// Founder-AAL2-only staging catalog validation, diff preview (dry_run), and transactional import.
// Never activates prices or publishes unapproved rates.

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

interface ImportPayload {
  source_name?: string;
  dry_run?: boolean;
  allow_expansion?: boolean;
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

  const serviceClient = createClient(supabaseUrl, serviceRoleKey);
  const { data: founderRow, error: founderErr } = await serviceClient
    .from('founder_roles')
    .select('user_id, active')
    .eq('user_id', userData.user.id)
    .eq('active', true)
    .maybeSingle();

  if (founderErr || !founderRow?.active || parseJwtAal(jwt) !== 'aal2') {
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

  const dryRun = body.dry_run !== false; // default to safe dry_run=true unless explicitly false
  const allowExpansion = Boolean(body.allow_expansion);
  const depts = body.departments ?? [];
  const svcs = body.services ?? [];
  const cores = body.core_rate_options ?? [];
  const addons = body.addons ?? [];
  const sols = body.solutions ?? [];
  const plans = body.managed_plan_tiers ?? [];
  const planFamilies = new Set(plans.map((p) => String(p.parent_id ?? '')));

  const errors: string[] = [];
  if (depts.length < 7) errors.push(`Expected at least 7 baseline departments, got ${depts.length}`);
  if (svcs.length < 39) errors.push(`Expected at least 39 baseline services, got ${svcs.length}`);
  if (cores.length < 67) errors.push(`Expected at least 67 baseline core_rate_options, got ${cores.length}`);
  if (addons.length < 54) errors.push(`Expected at least 54 baseline addons, got ${addons.length}`);
  if (sols.length < 14) errors.push(`Expected at least 14 baseline solutions, got ${sols.length}`);
  if (plans.length < 10) errors.push(`Expected at least 10 baseline managed_plan_tiers, got ${plans.length}`);
  if (planFamilies.size < 9) errors.push(`Expected at least 9 baseline plan families, got ${planFamilies.size}`);

  if (!allowExpansion) {
    if (depts.length !== 7) errors.push(`Baseline mode expects 7 departments (set allow_expansion=true to add more).`);
    if (svcs.length !== 39) errors.push(`Baseline mode expects 39 services (set allow_expansion=true to add more).`);
  }

  const deptIdSet = new Set<string>();
  for (const d of depts) {
    if (!d.id) errors.push('Department missing id.');
    else if (deptIdSet.has(d.id)) errors.push(`Duplicate department id: ${d.id}`);
    else deptIdSet.add(d.id);
  }

  const svcIdSet = new Set<string>();
  for (const s of svcs) {
    if (!s.id) errors.push('Service missing id.');
    else if (svcIdSet.has(s.id)) errors.push(`Duplicate service id: ${s.id}`);
    else svcIdSet.add(s.id);
    if (!deptIdSet.has(s.department_id)) {
      errors.push(`Service ${s.id} references unknown department ${s.department_id}`);
    }
  }

  const combined = [
    ...cores.map((r) => ({ ...r, kind: 'CORE' })),
    ...addons.map((r) => ({ ...r, kind: 'ADDON' })),
    ...sols.map((r) => ({ ...r, kind: 'SOLUTION' })),
    ...plans.map((r) => ({ ...r, kind: 'PLAN_TIER' })),
  ];

  const seenIds = new Set<string>();
  const compatRows: Array<{ addon_id: string; parent_service_id: string }> = [];
  const solutionCompRows: Array<{ solution_id: string; component_rate_id: string; scope_key: string }> = [];

  for (const row of combined) {
    const r = row as Record<string, unknown>;
    const id = String(r.id ?? '');
    if (!id) {
      errors.push('Rate row missing id.');
      continue;
    }
    if (seenIds.has(id)) {
      errors.push(`Duplicate rate id: ${id}`);
    }
    seenIds.add(id);

    if (r.active === true || (r.price_minor !== undefined && r.price_minor !== null)) {
      errors.push(`Import cannot auto-activate or supply price_minor for rate ${id}`);
    }
    if (r.kind === 'CORE' && !svcIdSet.has(String(r.parent_id ?? ''))) {
      errors.push(`Core rate ${id} references unknown parent service ${String(r.parent_id ?? '')}`);
    }
    if (r.kind === 'ADDON' && Array.isArray(r.compatible_parent_ids)) {
      for (const pid of r.compatible_parent_ids) {
        const parentId = String(pid ?? '').trim();
        if (!parentId) continue;
        compatRows.push({ addon_id: id, parent_service_id: parentId });
      }
    }
    if (r.kind === 'SOLUTION' && Array.isArray(r.component_rate_ids)) {
      const scopes = Array.isArray(r.scope_keys) ? r.scope_keys : [];
      for (let i = 0; i < r.component_rate_ids.length; i += 1) {
        const cid = String(r.component_rate_ids[i] ?? '').trim();
        if (!cid) continue;
        solutionCompRows.push({
          solution_id: id,
          component_rate_id: cid,
          scope_key: String(scopes[i] ?? ''),
        });
      }
    }
  }

  if (seenIds.size < 145) {
    errors.push(`Expected at least 145 unique baseline rates, got ${seenIds.size}`);
  } else if (!allowExpansion && seenIds.size !== 145) {
    errors.push(`Baseline mode expects 145 unique rates, got ${seenIds.size} (set allow_expansion=true for founder additions).`);
  }

  if (errors.length > 0) {
    return new Response(JSON.stringify({ error: 'VALIDATION_FAILED', details: errors }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const sanitizedPayload = {
    departments: depts.map((d) => ({
      id: sanitizeCell(d.id),
      sequence: Number(d.sequence),
      name_en: sanitizeCell(d.name_en),
      name_bn: sanitizeCell(d.name_bn ?? d.name_en),
      description_en: sanitizeCell(d.description_en ?? ''),
      description_bn: sanitizeCell(d.description_bn ?? ''),
      draft_bn: true,
    })),
    services: svcs.map((s) => ({
      id: sanitizeCell(s.id),
      department_id: sanitizeCell(s.department_id),
      name_en: sanitizeCell(s.name_en),
      name_bn: sanitizeCell(s.name_bn ?? s.name_en),
      summary_en: sanitizeCell(s.summary_en ?? ''),
      summary_bn: sanitizeCell(s.summary_bn ?? ''),
      draft_bn: true,
      availability: 'UNAPPROVED',
      publication: 'DRAFT',
      slug: sanitizeCell(s.slug),
    })),
    rates: combined.map((row) => {
      const r = row as Record<string, unknown>;
      return {
        id: sanitizeCell(r.id),
        parent_id: sanitizeCell(r.parent_id ?? r.id),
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
        is_recurring: Boolean(r.is_recurring ?? false),
        billing_period: r.billing_period === 'month' ? 'month' : 'one_time',
        included_qty: Math.max(0, Number(r.included_qty ?? 0)),
        alias_of: r.alias_of ? sanitizeCell(r.alias_of) : null,
        source_component_expression: sanitizeCell(r.source_component_expression ?? ''),
        allowance_summary_en: sanitizeCell(r.allowance_summary_en ?? ''),
        allowance_summary_bn: sanitizeCell(r.allowance_summary_bn ?? ''),
      };
    }),
    addon_compatibility: compatRows,
    solution_components: solutionCompRows,
  };

  const encoder = new TextEncoder();
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(JSON.stringify(sanitizedPayload)));
  const checksum = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  // Execute transactional database validation, diff staging, and (when dry_run=false) atomic apply
  // using callerClient so PostgreSQL msit_is_founder_aal2() verifies the caller's AAL2 JWT directly.
  const { data: rpcData, error: rpcErr } = await callerClient.rpc('rpc_admin_apply_catalog_import', {
    p_payload: sanitizedPayload,
    p_source_name: sanitizeCell(body.source_name || 'edge-catalog-import'),
    p_checksum: checksum,
    p_dry_run: dryRun,
    p_allow_expansion: allowExpansion,
    p_actor_id: userData.user.id,
  });

  if (rpcErr || !rpcData) {
    const msg = rpcErr?.message ?? 'Transactional catalog import failed.';
    const status = msg.includes('FORBIDDEN:') ? 403 : msg.includes('VALIDATION:') ? 400 : 500;
    return new Response(
      JSON.stringify({
        error: status === 400 ? 'VALIDATION_FAILED' : status === 403 ? 'FORBIDDEN' : 'IMPORT_TRANSACTION_FAILED',
        message: msg,
        checksum,
      }),
      {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    );
  }

  return new Response(
    JSON.stringify({
      ...rpcData,
      checksum,
    }),
    {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    },
  );
});
