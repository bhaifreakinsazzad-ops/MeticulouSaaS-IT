import test from 'node:test';
import assert from 'node:assert/strict';
import { PUBLIC_CATALOG } from '../data/catalog.public';
import { hasQuoteDraftEdits } from './validation';
import {
  buildContextSignature,
  buildOrderCommercialContext,
  buildQuoteContextUrl,
  parseMarketplaceFilters,
  parseTrustedQuoteContext,
  toStructuredCommercialContext,
} from './commercialContext';

test('ROUTE-01: valid service, rate, and compatible addon resolve strictly against canonical catalog', () => {
  const compatibleAddon = PUBLIC_CATALOG.addons.find((a) => a.compatible_parent_ids.includes('W03'));
  assert.ok(compatibleAddon, 'Expected at least one addon compatible with W03');

  const ctx = parseTrustedQuoteContext(
    `?service=W03&rate=W03-LAUNCHSITE&addon=${encodeURIComponent(compatibleAddon.id)}&objective=LAUNCH_PRESENCE&complexity=STANDARD`,
    PUBLIC_CATALOG,
  );

  assert.equal(ctx.service?.id, 'W03');
  assert.equal(ctx.rate?.id, 'W03-LAUNCHSITE');
  assert.equal(ctx.departmentId, 'W');
  assert.equal(ctx.addons.map((a) => a.id).includes(compatibleAddon.id), true);
  assert.equal(ctx.ignoredParams.length, 0);
  assert.equal(ctx.scopeTrack, 'ENGINEERING');
  assert.ok(ctx.canonicalScopeFocus.includes('W03'));
  assert.ok(ctx.canonicalScopeFocus.includes('W03-LAUNCHSITE'));
});

test('ROUTE-02: untrusted, fabricated, and XSS-like query params are stripped without injection', () => {
  const xssPayload = encodeURIComponent('<script>alert(1)</script>');
  const ctx = parseTrustedQuoteContext(
    `?service=${xssPayload}&rate=NONEXISTENT-99&addon=FAKE-AD,SQLI&solution=SOL-EVIL&plan=PLAN-999&dept=ZZ&objective=HACK&mode=AUTO_CHARGE&complexity=GODMODE&budget=UNLIMITED&timeline=YESTERDAY`,
    PUBLIC_CATALOG,
  );

  assert.equal(ctx.service, null);
  assert.equal(ctx.rate, null);
  assert.equal(ctx.addons.length, 0);
  assert.equal(ctx.solution, null);
  assert.equal(ctx.plan, null);
  assert.equal(ctx.objective, '');
  assert.equal(ctx.mode, '');
  assert.equal(ctx.complexity, '');
  assert.equal(ctx.budget, '');
  assert.equal(ctx.timeline, '');
  assert.equal(ctx.departmentId, 'T');
  assert.equal(ctx.canonicalScopeFocus, '');
  assert.equal(ctx.hasExplicitSelection, false);
  assert.equal(ctx.canonicalScopeFocus.includes('script'), false);
  assert.ok(ctx.ignoredParams.includes('service'));
  assert.ok(ctx.ignoredParams.includes('rate'));
  assert.ok(ctx.ignoredParams.includes('addon'));
  assert.ok(ctx.ignoredParams.includes('solution'));
  assert.ok(ctx.ignoredParams.includes('plan'));
  assert.ok(ctx.ignoredParams.includes('dept'));
});

test('ROUTE-03: archived services and parent-mismatched rate/addon params are rejected cleanly', () => {
  const archivedCatalog = {
    ...PUBLIC_CATALOG,
    services: PUBLIC_CATALOG.services.map((s) =>
      s.id === 'W03' ? { ...s, publication: 'ARCHIVED' as const } : s,
    ),
  };

  const archivedCtx = parseTrustedQuoteContext('?service=W03&rate=W03-LAUNCHSITE', archivedCatalog);
  assert.equal(archivedCtx.service, null);
  assert.equal(archivedCtx.rate, null);
  assert.ok(archivedCtx.ignoredParams.includes('service'));
  assert.ok(archivedCtx.ignoredParams.includes('rate'));

  // Cross-service rate or incompatible add-on for W03 must be dropped
  const incompatibleCtx = parseTrustedQuoteContext(
    '?service=W03&rate=A01-BOT_SETUP&addon=AD001-HOSTING',
    PUBLIC_CATALOG,
  );
  assert.equal(incompatibleCtx.service?.id, 'W03');
  assert.equal(incompatibleCtx.rate, null);
  assert.ok(incompatibleCtx.ignoredParams.includes('rate'));
});

test('ROUTE-04: solution and managed plan links derive canonical department and parent service', () => {
  const solCtx = parseTrustedQuoteContext('?solution=K01', PUBLIC_CATALOG);
  assert.equal(solCtx.solution?.id, 'K01');
  assert.equal(solCtx.service?.id, 'W03');
  assert.equal(solCtx.departmentId, 'W');

  const planCtx = parseTrustedQuoteContext('?plan=P09-CARE', PUBLIC_CATALOG);
  assert.equal(planCtx.plan?.id, 'P09-CARE');
  assert.equal(planCtx.departmentId, 'A');
  assert.equal(planCtx.scopeTrack, 'ENGINEERING');
  assert.ok(planCtx.canonicalScopeFocus.includes('P09-CARE'));
});

test('ROUTE-05: buildQuoteContextUrl and buildContextSignature produce canonical stable parameters', () => {
  const url = buildQuoteContextUrl({
    service: 'W03',
    rate: 'W03-LAUNCHSITE',
    objective: 'LAUNCH_PRESENCE',
    mode: 'ONE_TIME',
    complexity: 'STARTER',
    budget: 'ANY',
    timeline: 'STANDARD_30D',
  });
  assert.equal(url.includes('budget='), false);
  assert.ok(url.startsWith('/quotes/new?'));

  const parsed = parseTrustedQuoteContext(url.split('?')[1] ?? '', PUBLIC_CATALOG);
  assert.equal(parsed.service?.id, 'W03');
  assert.equal(parsed.rate?.id, 'W03-LAUNCHSITE');
  assert.equal(parsed.timeline, 'STANDARD_30D');

  const sigA = buildContextSignature({ service: 'W03', addons: ['B', 'A'] });
  const sigB = buildContextSignature({ service: 'W03', addons: ['A', 'B'] });
  assert.equal(sigA, sigB);
});

test('ROUTE-06: parseMarketplaceFilters validates dept, status, mode, sort, and control chars safely', () => {
  const valid = parseMarketplaceFilters('?dept=A&status=ACTIVE&mode=FIXED_UNIT&sort=NAME&q=%20chatbot%20', PUBLIC_CATALOG);
  assert.equal(valid.dept, 'A');
  assert.equal(valid.status, 'ACTIVE');
  assert.equal(valid.mode, 'FIXED_UNIT');
  assert.equal(valid.sort, 'NAME');
  assert.equal(valid.query, 'chatbot');
  assert.equal(valid.ignoredParams.length, 0);

  const tampered = parseMarketplaceFilters('?dept=FAKE&status=FREE&mode=CRYPTO&sort=DROP_TABLE&q=\u0000hi', PUBLIC_CATALOG);
  assert.equal(tampered.dept, 'ALL');
  assert.equal(tampered.status, 'ALL');
  assert.equal(tampered.mode, 'ALL');
  assert.equal(tampered.sort, 'CANONICAL');
  assert.equal(tampered.query, 'hi');
  assert.deepEqual(tampered.ignoredParams.sort(), ['dept', 'mode', 'sort', 'status']);
});

test('ROUTE-07: null catalog degrades safely without crashing or leaking raw service strings', () => {
  const ctx = parseTrustedQuoteContext('?service=W03&objective=DOCS_PITCH&complexity=ENTERPRISE', null);
  assert.equal(ctx.service, null);
  assert.equal(ctx.departmentId, 'D');
  assert.equal(ctx.scopeTrack, 'DOCUMENTATION');
  assert.equal(ctx.canonicalScopeFocus, 'DOCS_PITCH (ENTERPRISE)');
});

test('ROUTE-08: toStructuredCommercialContext and buildOrderCommercialContext serialize structured context fields', () => {
  const compatibleAddon = PUBLIC_CATALOG.addons.find((a) => a.compatible_parent_ids.includes('W03'));
  assert.ok(compatibleAddon);

  const parsed = parseTrustedQuoteContext(
    `?service=W03&rate=W03-LAUNCHSITE&addon=${encodeURIComponent(compatibleAddon.id)}&objective=LAUNCH_PRESENCE&complexity=STANDARD`,
    PUBLIC_CATALOG,
  );
  const quoteCtx = toStructuredCommercialContext(parsed, { sourceRoute: '/quotes/new' });
  assert.equal(quoteCtx.dept, 'W');
  assert.equal(quoteCtx.service_id, 'W03');
  assert.equal(quoteCtx.rate_id, 'W03-LAUNCHSITE');
  assert.deepEqual(quoteCtx.addon_ids, [compatibleAddon.id]);
  assert.equal(quoteCtx.objective, 'LAUNCH_PRESENCE');
  assert.equal(quoteCtx.complexity, 'STANDARD');
  assert.equal(quoteCtx.source_route, '/quotes/new');

  const checkoutCtx = buildOrderCommercialContext(
    [
      {
        item_id: '1',
        rate_id: 'W03-LAUNCHSITE',
        parent_id: 'W03',
        requested_qty: 1,
        addons: [{ addon_id: compatibleAddon.id, requested_qty: 1 }],
        snapshot_price_version: 'v1',
        snapshot_unit_price_minor: 149900,
      },
    ],
    PUBLIC_CATALOG,
    '/checkout',
  );
  assert.equal(checkoutCtx.dept, 'W');
  assert.equal(checkoutCtx.service_id, 'W03');
  assert.equal(checkoutCtx.rate_id, 'W03-LAUNCHSITE');
  assert.deepEqual(checkoutCtx.addon_ids, [compatibleAddon.id]);
  assert.equal(checkoutCtx.source_route, '/checkout');
});


test('quote draft persistence ignores generated route defaults but preserves user-entered changes', () => {
  const ctx = parseTrustedQuoteContext('?service=W03&rate=W03-LAUNCHSITE&objective=LAUNCH_PRESENCE&complexity=STANDARD', PUBLIC_CATALOG);
  const defaults = {
    scopeFocus: ctx.canonicalScopeFocus,
    departmentId: ctx.departmentId,
    scopeTrack: ctx.scopeTrack,
  };
  assert.ok(defaults.scopeFocus.length > 0);
  assert.equal(hasQuoteDraftEdits({ ...defaults, briefNotes: '' }, defaults), false);
  assert.equal(hasQuoteDraftEdits({ ...defaults, briefNotes: '   ' }, defaults), false);
  assert.equal(hasQuoteDraftEdits({ ...defaults, briefNotes: 'Customer requirements' }, defaults), true);
  assert.equal(hasQuoteDraftEdits({ ...defaults, briefNotes: '', scopeFocus: 'Custom storefront' }, defaults), true);
  assert.equal(hasQuoteDraftEdits({ ...defaults, briefNotes: '', scopeFocus: '' }, defaults), true);
  assert.equal(hasQuoteDraftEdits({ ...defaults, briefNotes: '', departmentId: 'B' }, defaults), true);
  assert.equal(hasQuoteDraftEdits({ ...defaults, briefNotes: '', scopeTrack: 'CREATIVE' }, defaults), true);
});
