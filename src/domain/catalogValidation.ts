import type { CatalogSummary } from './types';

export interface CatalogAuditReport {
  valid: boolean;
  errors: string[];
  counts: {
    departments: number;
    services: number;
    core_rate_options: number;
    addons: number;
    solutions: number;
    managed_plan_tiers: number;
    managed_plan_families: number;
    unique_rates: number;
    active_source_rates: number;
    non_null_source_prices: number;
  };
}

export function validatePublicCatalog(catalog: CatalogSummary): CatalogAuditReport {
  const errors: string[] = [];

  const deptIds = new Set(catalog.departments.map((d) => d.id));
  const serviceIds = new Set(catalog.services.map((s) => s.id));
  const planFamilyIds = new Set(catalog.plan_family_ids);
  const allRateIds = new Set<string>();

  for (const svc of catalog.services) {
    if (!deptIds.has(svc.department_id)) {
      errors.push(`Service ${svc.id} references unknown department ${svc.department_id}`);
    }
  }

  let activeSourceRates = 0;
  let nonNullSourcePrices = 0;

  const trackRate = (id: string, active: boolean, priceMinor: number | null) => {
    if (allRateIds.has(id)) {
      errors.push(`Duplicate rate ID detected: ${id}`);
    }
    allRateIds.add(id);
    if (active) activeSourceRates++;
    if (priceMinor !== null) nonNullSourcePrices++;
  };

  for (const core of catalog.core_rate_options) {
    if (!serviceIds.has(core.parent_id)) {
      errors.push(`Core rate ${core.id} references unknown parent service ${core.parent_id}`);
    }
    trackRate(core.id, core.active, core.price_minor);
  }

  const validAddonParents = new Set([...serviceIds, ...planFamilyIds]);
  for (const addon of catalog.addons) {
    for (const parentId of addon.compatible_parent_ids) {
      if (!validAddonParents.has(parentId)) {
        errors.push(`Addon ${addon.id} references unknown compatible parent ${parentId}`);
      }
    }
    trackRate(addon.id, addon.active, addon.price_minor);
  }

  for (const sol of catalog.solutions) {
    trackRate(sol.id, sol.active, sol.price_minor);
  }

  for (const plan of catalog.managed_plan_tiers) {
    if (!planFamilyIds.has(plan.parent_id)) {
      errors.push(`Plan tier ${plan.id} references unknown plan family ${plan.parent_id}`);
    }
    trackRate(plan.id, plan.active, plan.price_minor);
  }

  const counts = {
    departments: catalog.departments.length,
    services: catalog.services.length,
    core_rate_options: catalog.core_rate_options.length,
    addons: catalog.addons.length,
    solutions: catalog.solutions.length,
    managed_plan_tiers: catalog.managed_plan_tiers.length,
    managed_plan_families: catalog.plan_family_ids.length,
    unique_rates: allRateIds.size,
    active_source_rates: activeSourceRates,
    non_null_source_prices: nonNullSourcePrices,
  };

  if (counts.departments !== 7) errors.push(`Expected 7 departments, got ${counts.departments}`);
  if (counts.services !== 39) errors.push(`Expected 39 services, got ${counts.services}`);
  if (counts.core_rate_options !== 67) errors.push(`Expected 67 core rate options, got ${counts.core_rate_options}`);
  if (counts.addons !== 54) errors.push(`Expected 54 addons, got ${counts.addons}`);
  if (counts.solutions !== 14) errors.push(`Expected 14 solutions, got ${counts.solutions}`);
  if (counts.managed_plan_tiers !== 10) errors.push(`Expected 10 managed plan tiers, got ${counts.managed_plan_tiers}`);
  if (counts.managed_plan_families !== 9) errors.push(`Expected 9 managed plan families, got ${counts.managed_plan_families}`);
  if (counts.unique_rates !== 145) errors.push(`Expected 145 unique rates, got ${counts.unique_rates}`);
  if (activeSourceRates !== 0) errors.push(`Source rates must remain inactive (0 active), found ${activeSourceRates}`);
  if (nonNullSourcePrices !== 0) errors.push(`Source rates must have null price_minor, found ${nonNullSourcePrices}`);

  return {
    valid: errors.length === 0,
    errors,
    counts,
  };
}
