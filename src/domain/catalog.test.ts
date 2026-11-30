import test from 'node:test';
import assert from 'node:assert/strict';
import { PUBLIC_CATALOG } from '../data/catalog.public';
import { validatePublicCatalog } from './catalogValidation';

test('PUBLIC_CATALOG matches exact 7/39/67/54/14/10/9 counts and keeps all source rates inactive with null prices', () => {
  const report = validatePublicCatalog(PUBLIC_CATALOG);
  assert.equal(report.valid, true, `Catalog audit errors: ${report.errors.join('; ')}`);
  assert.equal(report.counts.departments, 7);
  assert.equal(report.counts.services, 39);
  assert.equal(report.counts.core_rate_options, 67);
  assert.equal(report.counts.addons, 54);
  assert.equal(report.counts.solutions, 14);
  assert.equal(report.counts.managed_plan_tiers, 10);
  assert.equal(report.counts.managed_plan_families, 9);
  assert.equal(report.counts.unique_rates, 145);
  assert.equal(report.counts.active_source_rates, 0);
  assert.equal(report.counts.non_null_source_prices, 0);
});
