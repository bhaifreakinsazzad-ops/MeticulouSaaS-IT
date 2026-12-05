import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PUBLIC_CATALOG } from '../data/catalog.public';
import { recommendCanonicalSolutions, type FinderObjective } from './solutionFinder';

const ALL_OBJECTIVES: FinderObjective[] = [
  'LAUNCH_PRESENCE',
  'SCALE_COMMERCE',
  'AUTOMATE_AI',
  'BRAND_CREATIVE',
  'GROWTH_MARKETING',
  'STRATEGY_INTEL',
  'DOCS_PITCH',
];

test('recommendCanonicalSolutions covers all 7 departments without exposing private prices or archived services', () => {
  for (const objective of ALL_OBJECTIVES) {
    const res = recommendCanonicalSolutions(PUBLIC_CATALOG, {
      objective,
      engagementMode: 'EITHER',
      complexity: 'STANDARD',
    });
    assert.ok(res.services.length >= 1, `Expected services for ${objective}`);
    assert.ok(res.services.every((s) => s.publication !== 'ARCHIVED'));
    assert.equal(res.solutions.every((sol) => sol.price_minor === null && sol.active === false), true);
    assert.equal(res.addons.every((ad) => ad.price_minor === null && ad.active === false), true);
    assert.equal(res.plans.every((p) => p.price_minor === null && p.active === false), true);
  }
});

test('recommendCanonicalSolutions separates ONE_TIME vs MANAGED engagement modes cleanly', () => {
  const oneTime = recommendCanonicalSolutions(PUBLIC_CATALOG, {
    objective: 'LAUNCH_PRESENCE',
    engagementMode: 'ONE_TIME',
    complexity: 'STARTER',
  });
  assert.equal(oneTime.plans.length, 0);
  assert.ok(oneTime.services.length <= 2);

  const managed = recommendCanonicalSolutions(PUBLIC_CATALOG, {
    objective: 'SCALE_COMMERCE',
    engagementMode: 'MANAGED',
    complexity: 'STANDARD',
  });
  assert.equal(managed.solutions.length, 0);
  assert.ok(managed.plans.length >= 1);
  assert.ok(managed.plans.every((p) => p.parent_id.startsWith('P0')));
});

test('recommendCanonicalSolutions excludes ARCHIVED services and handles null catalog safely', () => {
  const withArchived = {
    ...PUBLIC_CATALOG,
    services: PUBLIC_CATALOG.services.map((s) =>
      s.department_id === 'S' ? { ...s, publication: 'ARCHIVED' as const } : s,
    ),
  };
  const res = recommendCanonicalSolutions(withArchived, {
    objective: 'STRATEGY_INTEL',
    engagementMode: 'ONE_TIME',
    complexity: 'STARTER',
  });
  assert.ok(res.services.every((s) => s.publication !== 'ARCHIVED'));

  const emptyRes = recommendCanonicalSolutions(null, {
    objective: 'AUTOMATE_AI',
    engagementMode: 'MANAGED',
    complexity: 'ENTERPRISE',
  });
  assert.deepEqual(emptyRes.services, []);
  assert.equal(emptyRes.recommendQuoteFallback, true);
});

test('SolutionFinder component uses canonical /quotes/new route and never /quote/new', () => {
  const src = fs.readFileSync(path.resolve('src/components/discovery/SolutionFinder.tsx'), 'utf8');
  assert.ok(src.includes('/quotes/new'));
  assert.ok(src.includes('data-testid="solution-finder-quote-cta"'));
  assert.equal(src.includes('"/quote/new"'), false);
  assert.equal(src.includes("'/quote/new'"), false);
});

test('AppLink forwards data-testid and standard anchor attributes to <a>', () => {
  const routerSrc = fs.readFileSync(path.resolve('src/router.tsx'), 'utf8');
  assert.ok(routerSrc.includes('...rest'), 'AppLink must accept ...rest props');
  assert.ok(routerSrc.includes('<a\n      {...rest}') || routerSrc.includes('{...rest}'), 'AppLink must spread {...rest} onto <a>');
});

test('QuoteNewPage preserves guest briefNotes, scopeTrack, and scopeFocus across authentication redirect', () => {
  const quoteSrc = fs.readFileSync(path.resolve('src/pages/commerce/QuoteNewPage.tsx'), 'utf8');
  assert.ok(quoteSrc.includes('GUEST_QUOTE_DRAFT_KEY'));
  assert.ok(quoteSrc.includes('initialDraft?.scopeTrack'));
  assert.ok(quoteSrc.includes('initialDraft?.scopeFocus'));
  assert.ok(quoteSrc.includes('GUEST_DRAFT_TTL_MS'));
  assert.ok(quoteSrc.includes('data-testid="quote-brief-form"'));
});


test('growth objective recommends canonical G services before strategy fallbacks', () => {
  const res = recommendCanonicalSolutions(PUBLIC_CATALOG, {
    objective: 'GROWTH_MARKETING', engagementMode: 'ONE_TIME', complexity: 'STANDARD',
  });
  assert.deepEqual(res.services.map(s => s.id), ['G01', 'G02', 'G03']);
  assert.ok(res.services.every(s => s.department_id === 'G'));
});

test('documentation objective recommends canonical D services before strategy fallbacks', () => {
  const res = recommendCanonicalSolutions(PUBLIC_CATALOG, {
    objective: 'DOCS_PITCH', engagementMode: 'ONE_TIME', complexity: 'STANDARD',
  });
  assert.deepEqual(res.services.map(s => s.id), ['D01', 'D02', 'D03']);
  assert.ok(res.services.every(s => s.department_id === 'D'));
});


test('checkout and auth forms expose a customer return path without removing authentication', () => {
  const checkout = fs.readFileSync(path.resolve('src/pages/commerce/CheckoutPage.tsx'), 'utf8');
  const auth = fs.readFileSync(path.resolve('src/pages/commerce/AuthPages.tsx'), 'utf8');
  assert.ok(checkout.includes('if (!session)'));
  assert.ok(checkout.includes('/register?redirect=%2Fcheckout'));
  assert.ok(auth.includes("sanitizeRedirectPath(rawRedirect, 'CUSTOMER')"));
  assert.ok(auth.includes('/register${customerReturnQuery}'));
  assert.ok(auth.includes('/login${customerReturnQuery}'));
});

test('optional budgetBand and timeline inputs add bilingual fit notes without breaking canonical rankings', () => {
  const baseline = recommendCanonicalSolutions(PUBLIC_CATALOG, {
    objective: 'SCALE_COMMERCE',
    engagementMode: 'ONE_TIME',
    complexity: 'STANDARD',
  });
  const constrained = recommendCanonicalSolutions(PUBLIC_CATALOG, {
    objective: 'SCALE_COMMERCE',
    engagementMode: 'ONE_TIME',
    complexity: 'STANDARD',
    budgetBand: 'CUSTOM',
    timeline: 'URGENT_7D',
  });

  assert.deepEqual(
    constrained.services.map((s) => s.id),
    baseline.services.map((s) => s.id),
  );
  assert.equal(constrained.recommendQuoteFallback, true);
  assert.equal(constrained.fitNotes_en.length, 2);
  assert.equal(constrained.fitNotes_bn.length, 2);
  assert.equal(constrained.fitNotes_en.some((note) => note.includes('accelerate 7-day execution')), false);
  assert.equal(constrained.fitNotes_en.some((note) => note.includes('founder review')), true);

  const leanFlex = recommendCanonicalSolutions(PUBLIC_CATALOG, {
    objective: 'LAUNCH_PRESENCE',
    engagementMode: 'ONE_TIME',
    complexity: 'STARTER',
    budgetBand: 'LEAN',
    timeline: 'FLEXIBLE',
  });
  assert.equal(leanFlex.fitNotes_en.length, 2);
  assert.equal(leanFlex.fitNotes_bn.length, 2);
  assert.equal(/\b(?:5,000|10,000|25,000)\s*BDT/i.test(leanFlex.fitNotes_en.join(' ')), false);
  assert.ok(leanFlex.fitNotes_en[0].includes('pending founder confirmation'));
});

test('recommendCanonicalSolutions excludes solutions referencing any ARCHIVED component service', () => {
  const archivedW03Catalog = {
    ...PUBLIC_CATALOG,
    services: PUBLIC_CATALOG.services.map((s) =>
      s.id === 'W03' ? { ...s, publication: 'ARCHIVED' as const } : s,
    ),
  };
  const res = recommendCanonicalSolutions(archivedW03Catalog, {
    objective: 'SCALE_COMMERCE',
    engagementMode: 'ONE_TIME',
    complexity: 'STARTER',
  });
  assert.equal(res.services.some((s) => s.id === 'W03'), false);
  assert.equal(res.solutions.some((sol) => sol.id === 'K01'), false);
});



test('bundle recommendations exclude missing component rates and add-ons without a compatible included service', () => {
  const valid = PUBLIC_CATALOG.solutions.find(s => s.id === 'K01')!;
  const missing = { ...valid, component_rate_ids: ['W03-LAUNCHSITE', 'UNKNOWN-RATE'] };
  const incompatible = { ...valid, component_rate_ids: ['W03-LAUNCHSITE', 'AD035'] };
  for (const candidate of [missing, incompatible]) {
    const catalog = { ...PUBLIC_CATALOG, solutions: [candidate] };
    const res = recommendCanonicalSolutions(catalog, {
      objective: 'SCALE_COMMERCE', engagementMode: 'ONE_TIME', complexity: 'STANDARD',
    });
    assert.equal(res.solutions.length, 0);
  }
  const eligible = recommendCanonicalSolutions({ ...PUBLIC_CATALOG, solutions: [valid] }, {
    objective: 'SCALE_COMMERCE', engagementMode: 'ONE_TIME', complexity: 'STANDARD',
  });
  assert.equal(eligible.solutions[0]?.id, 'K01');
});
