import test from 'node:test';
import assert from 'node:assert/strict';
import { PUBLIC_CATALOG } from '../data/catalog.public';
import { recommendCanonicalSolutions } from './solutionFinder';

test('recommendCanonicalSolutions returns canonical services without exposing private prices', () => {
  const res = recommendCanonicalSolutions(PUBLIC_CATALOG, {
    objective: 'LAUNCH_PRESENCE',
    engagementMode: 'ONE_TIME',
    complexity: 'STARTER',
  });
  assert.ok(res.services.length >= 1 && res.services.length <= 2);
  assert.ok(res.services.every((s) => s.department_id === 'W' || s.department_id === 'T'));
  assert.equal(res.plans.length, 0);
  assert.equal(res.solutions.every((sol) => sol.price_minor === null && sol.active === false), true);
  assert.equal(res.addons.every((ad) => ad.price_minor === null && ad.active === false), true);
});

test('recommendCanonicalSolutions handles null catalog safely with quote fallback', () => {
  const res = recommendCanonicalSolutions(null, {
    objective: 'AUTOMATE_AI',
    engagementMode: 'MANAGED',
    complexity: 'ENTERPRISE',
  });
  assert.deepEqual(res.services, []);
  assert.equal(res.recommendQuoteFallback, true);
});

test('recommendCanonicalSolutions recommends quote fallback for ENTERPRISE complexity', () => {
  const res = recommendCanonicalSolutions(PUBLIC_CATALOG, {
    objective: 'DOCS_PITCH',
    engagementMode: 'EITHER',
    complexity: 'ENTERPRISE',
  });
  assert.ok(res.services.length > 0);
  assert.equal(res.recommendQuoteFallback, true);
});
