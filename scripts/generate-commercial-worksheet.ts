import fs from 'node:fs';
import path from 'node:path';
import { PUBLIC_CATALOG } from '../src/data/catalog.public';
import type { RateOptionDTO } from '../src/domain/types';

const target = path.resolve('docs/COMMERCIAL_APPROVAL_WORKSHEET.csv');

function csv(value: string | number | boolean | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

const groups: Array<[string, RateOptionDTO[]]> = [
  ['CORE_RATE', PUBLIC_CATALOG.core_rate_options],
  ['ADDON', PUBLIC_CATALOG.addons],
  ['SOLUTION', PUBLIC_CATALOG.solutions],
  ['MANAGED_PLAN', PUBLIC_CATALOG.managed_plan_tiers],
];

const header = [
  'category',
  'item_id',
  'parent_id',
  'name_en',
  'name_bn',
  'source_release_status',
  'pricing_mode',
  'unit',
  'existing_candidate_amount_bdt',
  'proposed_public_amount_bdt',
  'recurring_interval',
  'tax_handling',
  'scope_summary_en',
  'compatible_addon_ids',
  'delivery_requirement',
  'subscription_classification',
  'approval_state',
  'founder_notes',
  'public_activation_state',
];

const rows = groups.flatMap(([category, records]) =>
  records.map((record) => {
    const compatibleAddons = PUBLIC_CATALOG.addons
      .filter((addon) =>
        addon.id !== record.id &&
        (addon.parent_id === record.parent_id ||
          addon.compatible_parent_ids.includes(record.id) ||
          addon.compatible_parent_ids.includes(record.parent_id)),
      )
      .map((addon) => addon.id)
      .join(';');
    return [
    category,
    record.id,
    record.parent_id,
    record.name_en,
    record.name_bn,
    record.source_release_status,
    record.mode,
    record.unit,
    '',
    '',
    record.is_recurring ? record.billing_period ?? 'month' : 'one_time',
    'FOUNDER_DECISION_PENDING',
    record.scope_en,
    compatibleAddons,
    'FOUNDER_SCOPE_DECISION_PENDING',
    record.is_recurring ? 'MANAGED_RECURRING_NO_AUTODEBIT' : 'ONE_TIME',
    'PENDING_FOUNDER_APPROVAL',
    '',
    'DISABLED',
    ];
  }),
);

if (rows.length !== 145 || new Set(rows.map((row) => row[1])).size !== 145) {
  throw new Error(`Commercial worksheet must contain 145 unique rate rows; found ${rows.length}.`);
}

fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, `${[header, ...rows].map((row) => row.map(csv).join(',')).join('\n')}\n`, 'utf8');
console.log(`[PASS] Generated private commercial approval worksheet with ${rows.length} disabled records.`);
