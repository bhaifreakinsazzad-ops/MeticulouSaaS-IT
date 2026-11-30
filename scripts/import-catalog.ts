import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { PUBLIC_CATALOG } from '../src/data/catalog.public';
import { validatePublicCatalog } from '../src/domain/catalogValidation';
import type { AddonDTO, CatalogSummary, ManagedPlanDTO, RateOptionDTO, SolutionDTO } from '../src/domain/types';

interface RawCanonicalJson {
  version?: string;
  source_workbook_sha256?: string;
  departments?: Array<{ id: string; sequence: number; name_en: string; service_ids: string[] }>;
  services?: Array<{ id: string; department_id: string; name_en: string; slug: string; availability?: string; publication?: string }>;
  core_rate_options?: Array<{ id: string; parent_id: string; mode: string; source_release_status?: string }>;
  addons?: Array<{ id: string; parent_id?: string; compatible_parent_ids?: string[]; mode: string; source_release_status?: string }>;
  solutions?: Array<{ id: string; parent_id?: string; mode: string; source_release_status?: string }>;
  managed_plan_tiers?: Array<{ id: string; parent_id: string; mode: string; source_release_status?: string }>;
  plan_family_ids?: string[];
}

const DEFAULT_SOURCE_FILE = path.resolve('private/reference-docs/02_CATALOG_FRONTEND_REFERENCE_0c78ff78.json');

function sanitizeSpreadsheetFormula(val: string): string {
  const trimmed = val.trim();
  if (/^[=+\-@]/.test(trimmed)) {
    return `'${trimmed}`;
  }
  return trimmed;
}

function sqlStr(val: string): string {
  return `'${val.replace(/'/g, "''")}'`;
}

function sqlBool(val: boolean): string {
  return val ? 'true' : 'false';
}

function validateRawCanonical(raw: RawCanonicalJson): { ok: boolean; errors: string[]; uniqueIds: string[] } {
  const errors: string[] = [];
  const depts = raw.departments ?? [];
  const svcs = raw.services ?? [];
  const cores = raw.core_rate_options ?? [];
  const addons = raw.addons ?? [];
  const sols = raw.solutions ?? [];
  const plans = raw.managed_plan_tiers ?? [];
  const planFamilies = new Set(plans.map((p) => p.parent_id));

  if (depts.length !== 7) errors.push(`Expected 7 departments, found ${depts.length}`);
  if (svcs.length !== 39) errors.push(`Expected 39 services, found ${svcs.length}`);
  if (cores.length !== 67) errors.push(`Expected 67 core rate options, found ${cores.length}`);
  if (addons.length !== 54) errors.push(`Expected 54 addons, found ${addons.length}`);
  if (sols.length !== 14) errors.push(`Expected 14 solutions, found ${sols.length}`);
  if (plans.length !== 10) errors.push(`Expected 10 managed plan tiers, found ${plans.length}`);
  if (planFamilies.size !== 9) errors.push(`Expected 9 managed plan families, found ${planFamilies.size}`);

  const seen = new Set<string>();
  const allRows = [...cores, ...addons, ...sols, ...plans];
  for (const row of allRows) {
    if (!row.id || typeof row.id !== 'string') {
      errors.push('Encountered rate row without valid id.');
      continue;
    }
    if (seen.has(row.id)) {
      errors.push(`Duplicate rate id in canonical JSON: ${row.id}`);
    }
    seen.add(row.id);
    if (row.source_release_status && !['PRE_RELEASE', 'PILOT_GATE'].includes(row.source_release_status)) {
      errors.push(`Source row ${row.id} has unexpected status ${row.source_release_status}; expected PRE_RELEASE or PILOT_GATE.`);
    }
  }

  if (seen.size !== 145) {
    errors.push(`Expected 145 unique canonical rate rows, found ${seen.size}`);
  }

  return { ok: errors.length === 0, errors, uniqueIds: Array.from(seen) };
}

function buildSeedSql(catalog: CatalogSummary): string {
  const lines: string[] = [
    '-- supabase/seed.sql',
    '-- Auto-generated idempotent staging & catalog baseline seed.',
    '-- Preserves 7 departments, 39 service families, and 145 source rate rows',
    '-- with active = false and price_minor = NULL until explicit founder approval.',
    '-- Zero real wallet numbers, credentials, demo passwords, or internal workbook sheet/row metadata.',
    '',
    'BEGIN;',
    '',
    '-- 1. Active Policy Version & Site Content Settings',
    `INSERT INTO public.policy_versions (version, summary_en, summary_bn, is_active)`,
    `VALUES (`,
    `  'MSIT-POLICY-v1',`,
    `  'Manual payment verification, bounded 2-revision scope, and transparent manual subscription renewals with zero silent auto-charges.',`,
    `  'ম্যানুয়াল পেমেন্ট যাচাই, সীমিত ২টি রিভিশন পরিধি এবং কোনো স্বয়ংক্রিয় কার্ড চার্জ ছাড়াই স্বচ্ছ ম্যানুয়াল সাবস্ক্রিপশন নবায়ন নীতিমালা।',`,
    `  true`,
    `)`,
    `ON CONFLICT (version) DO UPDATE`,
    `  SET summary_en = EXCLUDED.summary_en,`,
    `      summary_bn = EXCLUDED.summary_bn,`,
    `      is_active = EXCLUDED.is_active;`,
    '',
    `INSERT INTO public.content_settings (id, hero_headline_bn, hero_headline_en, featured_solution_ids, launchsite_preview_enabled, universal_policy_version)`,
    `VALUES (`,
    `  1,`,
    `  'বুদ্ধিমত্তার নির্ভুলতায় আধুনিক ডিজিটাল কমার্স ও এন্টারপ্রাইজ সিস্টেম।',`,
    `  'Precision-Engineered Digital Commerce, AI Systems & SaaS Architecture.',`,
    `  ARRAY['K01', 'K03', 'K04', 'K07'],`,
    `  true,`,
    `  'MSIT-POLICY-v1'`,
    `)`,
    `ON CONFLICT (id) DO NOTHING;`,
    '',
    '-- 2. Default Payment Method Rails (all disabled until founder configures private receiver channels)',
    `INSERT INTO public.payment_method_configs (id, label_en, label_bn, enabled, account_hint_en, account_hint_bn, is_demo_placeholder) VALUES`,
    `  ('bkash', 'bKash Manual Transfer', 'বিকাশ ম্যানুয়াল ট্রান্সফার', false, 'Receiver number provided after founder activation.', 'প্রতিষ্ঠাতার অনুমোদনের পর প্রাপক নম্বর প্রদর্শিত হবে।', false),`,
    `  ('nagad', 'Nagad Manual Transfer', 'নগদ ম্যানুয়াল ট্রান্সফার', false, 'Receiver number provided after founder activation.', 'প্রতিষ্ঠাতার অনুমোদনের পর প্রাপক নম্বর প্রদর্শিত হবে।', false),`,
    `  ('upay', 'upay Manual Transfer', 'উপায় ম্যানুয়াল ট্রান্সফার', false, 'Receiver number provided after founder activation.', 'প্রতিষ্ঠাতার অনুমোদনের পর প্রাপক নম্বর প্রদর্শিত হবে।', false),`,
    `  ('rocket', 'Rocket Manual Transfer', 'রকেট ম্যানুয়াল ট্রান্সফার', false, 'Receiver number provided after founder activation.', 'প্রতিষ্ঠাতার অনুমোদনের পর প্রাপক নম্বর প্রদর্শিত হবে।', false),`,
    `  ('pathao_pay_qr', 'Pathao Pay Bangla QR', 'পাঠাও পে বাংলা QR', false, 'QR settlement active only when founder enables channel.', 'প্রতিষ্ঠাতা চালু করলে বাংলা QR প্রদর্শিত হবে।', false)`,
    `ON CONFLICT (id) DO NOTHING;`,
    '',
    '-- 3. 7 Canonical Departments',
  ];

  for (const d of catalog.departments) {
    lines.push(
      `INSERT INTO public.departments (id, sequence, name_en, name_bn, description_en, description_bn, draft_bn) VALUES (${sqlStr(d.id)}, ${d.sequence}, ${sqlStr(sanitizeSpreadsheetFormula(d.name_en))}, ${sqlStr(sanitizeSpreadsheetFormula(d.name_bn))}, ${sqlStr(sanitizeSpreadsheetFormula(d.description_en))}, ${sqlStr(sanitizeSpreadsheetFormula(d.description_bn))}, ${sqlBool(d.draftBn)}) ON CONFLICT (id) DO UPDATE SET sequence = EXCLUDED.sequence, name_en = EXCLUDED.name_en, name_bn = EXCLUDED.name_bn, description_en = EXCLUDED.description_en, description_bn = EXCLUDED.description_bn, draft_bn = EXCLUDED.draft_bn;`,
    );
  }

  lines.push('', '-- 4. 39 Canonical Service Families');
  for (const s of catalog.services) {
    lines.push(
      `INSERT INTO public.service_families (id, department_id, name_en, name_bn, summary_en, summary_bn, draft_bn, availability, publication, slug) VALUES (${sqlStr(s.id)}, ${sqlStr(s.department_id)}, ${sqlStr(sanitizeSpreadsheetFormula(s.name_en))}, ${sqlStr(sanitizeSpreadsheetFormula(s.name_bn))}, ${sqlStr(sanitizeSpreadsheetFormula(s.summary_en))}, ${sqlStr(sanitizeSpreadsheetFormula(s.summary_bn))}, ${sqlBool(s.draftBn)}, ${sqlStr(s.availability)}, ${sqlStr(s.publication)}, ${sqlStr(s.slug)}) ON CONFLICT (id) DO NOTHING;`,
    );
  }

  lines.push('', '-- 5. 145 Canonical Source Rate Options (strictly PRE_RELEASE/PILOT_GATE, active=false, price_minor=NULL)');
  const pushRate = (
    r: RateOptionDTO,
    kind: 'CORE' | 'ADDON' | 'SOLUTION' | 'PLAN_TIER',
    extra?: { sourceCompExpr?: string; allowEn?: string; allowBn?: string },
  ) => {
    const aliasSql = r.alias_of ? sqlStr(r.alias_of) : 'NULL';
    const exprSql = sqlStr(sanitizeSpreadsheetFormula(extra?.sourceCompExpr ?? ''));
    const allowEnSql = sqlStr(sanitizeSpreadsheetFormula(extra?.allowEn ?? ''));
    const allowBnSql = sqlStr(sanitizeSpreadsheetFormula(extra?.allowBn ?? ''));
    lines.push(
      `INSERT INTO public.rate_options (id, parent_id, kind, name_en, name_bn, mode, unit, unit_bn, quote_basis_qty, scope_en, scope_bn, draft_bn, source_release_status, active, price_minor, currency, price_version, is_recurring, billing_period, included_qty, alias_of, source_component_expression, allowance_summary_en, allowance_summary_bn) VALUES (${sqlStr(r.id)}, ${sqlStr(r.parent_id)}, ${sqlStr(kind)}, ${sqlStr(sanitizeSpreadsheetFormula(r.name_en))}, ${sqlStr(sanitizeSpreadsheetFormula(r.name_bn))}, ${sqlStr(r.mode)}, ${sqlStr(sanitizeSpreadsheetFormula(r.unit))}, ${sqlStr(sanitizeSpreadsheetFormula(r.unit_bn))}, ${Math.max(1, r.quote_basis_qty)}, ${sqlStr(sanitizeSpreadsheetFormula(r.scope_en))}, ${sqlStr(sanitizeSpreadsheetFormula(r.scope_bn))}, ${sqlBool(r.draftBn)}, ${sqlStr(r.source_release_status)}, false, NULL, 'BDT', ${sqlStr(r.price_version)}, ${sqlBool(Boolean(r.is_recurring))}, ${sqlStr(r.billing_period ?? 'one_time')}, ${r.included_qty ?? 0}, ${aliasSql}, ${exprSql}, ${allowEnSql}, ${allowBnSql}) ON CONFLICT (id) DO NOTHING;`,
    );
  };

  for (const r of catalog.core_rate_options) pushRate(r, 'CORE');
  for (const r of catalog.addons) pushRate(r, 'ADDON');
  for (const r of catalog.solutions as SolutionDTO[]) {
    pushRate(r, 'SOLUTION', { sourceCompExpr: r.source_component_expression });
  }
  for (const r of catalog.managed_plan_tiers as ManagedPlanDTO[]) {
    pushRate(r, 'PLAN_TIER', { allowEn: r.allowance_summary_en, allowBn: r.allowance_summary_bn });
  }

  lines.push('', '-- 6. Add-on Compatibility Bindings');
  for (const addon of catalog.addons as AddonDTO[]) {
    for (const parentId of addon.compatible_parent_ids) {
      lines.push(
        `INSERT INTO public.addon_compatibility (addon_id, parent_service_id) VALUES (${sqlStr(addon.id)}, ${sqlStr(parentId)}) ON CONFLICT (addon_id, parent_service_id) DO NOTHING;`,
      );
    }
  }

  lines.push('', '-- 7. Solution Bundle Component Mappings');
  for (const sol of catalog.solutions as SolutionDTO[]) {
    for (let i = 0; i < sol.component_rate_ids.length; i++) {
      const compId = sol.component_rate_ids[i];
      const scopeKey = sol.scope_keys[i] ?? '';
      lines.push(
        `INSERT INTO public.solution_components (solution_id, component_rate_id, scope_key) VALUES (${sqlStr(sol.id)}, ${sqlStr(compId)}, ${sqlStr(scopeKey)}) ON CONFLICT (solution_id, component_rate_id, scope_key) DO NOTHING;`,
      );
    }
  }

  lines.push('', 'COMMIT;', '');
  return lines.join('\n');
}

async function run() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const apply = args.includes('--apply');
  const emitIdx = args.indexOf('--emit-sql');
  const emitPath = emitIdx !== -1 ? args[emitIdx + 1] : undefined;
  const fileIdx = args.indexOf('--file');
  const sourceFile = fileIdx !== -1 && args[fileIdx + 1]
    ? path.resolve(args[fileIdx + 1])
    : process.env.CATALOG_SOURCE_PATH
      ? path.resolve(process.env.CATALOG_SOURCE_PATH)
      : DEFAULT_SOURCE_FILE;

  // 1. Validate canonical public catalog counts & fail-closed draft pricing
  const pubReport = validatePublicCatalog(PUBLIC_CATALOG);
  if (!pubReport.valid) {
    console.error('PUBLIC_CATALOG validation failed:', pubReport.errors);
    process.exit(1);
  }

  // 2. Validate raw canonical JSON if present
  let checksum = createHash('sha256').update(JSON.stringify(PUBLIC_CATALOG)).digest('hex');
  if (fs.existsSync(sourceFile)) {
    const rawText = fs.readFileSync(sourceFile, 'utf8');
    checksum = createHash('sha256').update(rawText).digest('hex');
    const parsed = JSON.parse(rawText) as RawCanonicalJson;
    const rawReport = validateRawCanonical(parsed);
    if (!rawReport.ok) {
      console.error(`Canonical source validation failed (${sourceFile}):`, rawReport.errors);
      process.exit(1);
    }
    console.log(`[OK] Canonical source file verified (${path.relative(process.cwd(), sourceFile)}), SHA-256: ${checksum}`);
  } else {
    console.log(`[INFO] Canonical source file not found at ${sourceFile}; using verified PUBLIC_CATALOG DTO.`);
  }

  console.log('[OK] Canonical catalog counts verified:', pubReport.counts);

  if (emitPath) {
    const sql = buildSeedSql(PUBLIC_CATALOG);
    fs.mkdirSync(path.dirname(path.resolve(emitPath)), { recursive: true });
    fs.writeFileSync(path.resolve(emitPath), sql, 'utf8');
    console.log(`[OK] Wrote idempotent SQL seed (${sql.split('\n').length} lines) to ${emitPath}`);
  }

  if (dryRun || !apply) {
    console.log('[PASS] Catalog importer dry-run completed safely (zero database mutations executed).');
    return;
  }

  // Live Supabase staging import requires explicit --apply + server-side credentials
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    console.error('[ERROR] Live import (--apply) requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in server environment.');
    process.exit(1);
  }

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const { data: batch, error: batchErr } = await admin
    .from('staging_import_batches')
    .insert({
      source_name: path.basename(sourceFile),
      source_checksum: checksum,
      row_count: pubReport.counts.unique_rates,
      status: 'STAGED',
      summary_json: pubReport.counts,
    })
    .select('*')
    .single();

  if (batchErr || !batch) {
    console.error('Failed to initialize staging_import_batches row:', batchErr?.message);
    process.exit(1);
  }

  const allRateRows = [
    ...PUBLIC_CATALOG.core_rate_options.map((r) => ({ ...r, kind: 'CORE' as const })),
    ...PUBLIC_CATALOG.addons.map((r) => ({ ...r, kind: 'ADDON' as const })),
    ...(PUBLIC_CATALOG.solutions as SolutionDTO[]).map((r) => ({ ...r, kind: 'SOLUTION' as const, source_component_expression: r.source_component_expression })),
    ...(PUBLIC_CATALOG.managed_plan_tiers as ManagedPlanDTO[]).map((r) => ({
      ...r,
      kind: 'PLAN_TIER' as const,
      allowance_summary_en: r.allowance_summary_en,
      allowance_summary_bn: r.allowance_summary_bn,
    })),
  ];

  // Upsert taxonomy (non-destructive on already-approved founder draft prices via ignoreDuplicates for price columns)
  const { error: deptErr } = await admin.from('departments').upsert(
    PUBLIC_CATALOG.departments.map((d) => ({
      id: d.id,
      sequence: d.sequence,
      name_en: sanitizeSpreadsheetFormula(d.name_en),
      name_bn: sanitizeSpreadsheetFormula(d.name_bn),
      description_en: sanitizeSpreadsheetFormula(d.description_en),
      description_bn: sanitizeSpreadsheetFormula(d.description_bn),
      draft_bn: d.draftBn,
    })),
    { onConflict: 'id' },
  );
  if (deptErr) throw new Error(deptErr.message);

  const { error: svcErr } = await admin.from('service_families').upsert(
    PUBLIC_CATALOG.services.map((s) => ({
      id: s.id,
      department_id: s.department_id,
      name_en: sanitizeSpreadsheetFormula(s.name_en),
      name_bn: sanitizeSpreadsheetFormula(s.name_bn),
      summary_en: sanitizeSpreadsheetFormula(s.summary_en),
      summary_bn: sanitizeSpreadsheetFormula(s.summary_bn),
      draft_bn: s.draftBn,
      availability: s.availability,
      publication: s.publication,
      slug: s.slug,
    })),
    { onConflict: 'id', ignoreDuplicates: true },
  );
  if (svcErr) throw new Error(svcErr.message);

  const { data: existingRates } = await admin.from('rate_options').select('id');
  const existingSet = new Set((existingRates ?? []).map((r) => r.id));

  const stagingRows = allRateRows.map((r) => ({
    batch_id: batch.id,
    row_id: r.id,
    entity_type: r.kind,
    payload_hash: createHash('sha256').update(JSON.stringify(r)).digest('hex'),
    diff_status: existingSet.has(r.id) ? 'UNCHANGED' : 'NEW',
  }));

  const { error: rateErr } = await admin.from('rate_options').upsert(
    allRateRows.map((r) => ({
      id: r.id,
      parent_id: r.parent_id,
      kind: r.kind,
      name_en: sanitizeSpreadsheetFormula(r.name_en),
      name_bn: sanitizeSpreadsheetFormula(r.name_bn),
      mode: r.mode,
      unit: sanitizeSpreadsheetFormula(r.unit),
      unit_bn: sanitizeSpreadsheetFormula(r.unit_bn),
      quote_basis_qty: Math.max(1, r.quote_basis_qty),
      scope_en: sanitizeSpreadsheetFormula(r.scope_en),
      scope_bn: sanitizeSpreadsheetFormula(r.scope_bn),
      draft_bn: r.draftBn,
      source_release_status: r.source_release_status,
      active: false,
      price_minor: null,
      currency: 'BDT',
      price_version: r.price_version,
      is_recurring: Boolean(r.is_recurring),
      billing_period: r.billing_period ?? 'one_time',
      included_qty: r.included_qty ?? 0,
      alias_of: r.alias_of ?? null,
      source_component_expression: 'source_component_expression' in r ? sanitizeSpreadsheetFormula(r.source_component_expression ?? '') : '',
      allowance_summary_en: 'allowance_summary_en' in r ? sanitizeSpreadsheetFormula(r.allowance_summary_en ?? '') : '',
      allowance_summary_bn: 'allowance_summary_bn' in r ? sanitizeSpreadsheetFormula(r.allowance_summary_bn ?? '') : '',
    })),
    { onConflict: 'id', ignoreDuplicates: true },
  );
  if (rateErr) throw new Error(rateErr.message);

  await admin.from('staging_import_rows').insert(stagingRows);
  await admin.from('staging_import_batches').update({ status: 'VALIDATED' }).eq('id', batch.id);
  console.log(`[PASS] Imported ${allRateRows.length} canonical rate rows into staging batch ${batch.id} (all new rows active=false, price_minor=null).`);
}

run().catch((err) => {
  console.error('[FAIL] Catalog import error:', err);
  process.exit(1);
});
