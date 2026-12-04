import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANALYTICS_EXTERNAL_PROVIDERS_ENABLED,
  ALLOWED_PROP_KEYS,
  CANONICAL_CONVERSION_EVENTS,
  MAX_DEDUP_REGISTRY_SIZE,
  clearRecordedAnalyticsEvents,
  getAnalyticsConsent,
  getRecordedAnalyticsEvents,
  normalizeAnalyticsRoute,
  resetConsentAndClearData,
  sanitizeAnalyticsFlowKey,
  scrubAnalyticsProps,
  setAnalyticsConsent,
  trackConversionEvent,
} from './analytics';

test('analytics defines all 19 canonical conversion events with external providers disabled and opt-in default false', () => {
  resetConsentAndClearData();
  assert.equal(ANALYTICS_EXTERNAL_PROVIDERS_ENABLED, false);
  assert.equal(CANONICAL_CONVERSION_EVENTS.length, 19);
  assert.equal(new Set(CANONICAL_CONVERSION_EVENTS).size, 19);
  assert.equal(getAnalyticsConsent(), false);
  assert.equal(trackConversionEvent('service_viewed', { flowKey: 'W03' }), null);
});

test('scrubAnalyticsProps enforces strict allowlist, strips commercial document codes, and redacts PII', () => {
  assert.equal(ALLOWED_PROP_KEYS.has('quote_code'), false);
  assert.equal(ALLOWED_PROP_KEYS.has('order_code'), false);
  assert.equal(ALLOWED_PROP_KEYS.has('receipt_number'), false);

  const clean = scrubAnalyticsProps({
    service_id: 'W03',
    addon_count: 2,
    email: 'leak@example.com',
    phone_number: '+8801711000000',
    reference_raw: 'TRX999111',
    brief_notes: 'Confidential customer brief',
    token: 'secret-token-value',
    notes_field: 'Contact 01711223344 or https://private.example.com',
    custom_email_val: 'person@domain.com',
    long_val: 'x'.repeat(120),
    safe_str: 'founder@test.com',
    action: 'founder@test.com',
    quote_code: 'MSIT-Q-2026-001',
    order_code: 'MSIT-1001',
    receipt_number: 'MSIT-REC-99',
    source: 'Contact 01711223344 or https://private.example.com',
  });

  assert.equal(clean.service_id, 'W03');
  assert.equal(clean.addon_count, 2);
  assert.equal('email' in clean, false);
  assert.equal('phone_number' in clean, false);
  assert.equal('reference_raw' in clean, false);
  assert.equal('brief_notes' in clean, false);
  assert.equal('token' in clean, false);
  assert.equal('custom_email_val' in clean, false);
  assert.equal('safe_str' in clean, false);
  assert.equal('long_val' in clean, false);
  assert.equal('notes_field' in clean, false);
  assert.equal('quote_code' in clean, false);
  assert.equal('order_code' in clean, false);
  assert.equal('receipt_number' in clean, false);
  assert.equal(clean.action, '[REDACTED_PII]');
  assert.equal(clean.source, '[REDACTED_PII]');
});

test('trackConversionEvent normalizes dynamic routes, enforces flow deduplication and registry bounds, and clears on reset', () => {
  resetConsentAndClearData();
  setAnalyticsConsent(true);

  const first = trackConversionEvent('service_viewed', {
    route: '/services/w03-e-commerce-digital-storefront',
    locale: 'en',
    flowKey: 'W03',
    dedupWindowMs: 5000,
    props: { service_id: 'W03' },
  });
  const duplicate = trackConversionEvent('service_viewed', {
    route: '/services/w03-e-commerce-digital-storefront',
    locale: 'en',
    flowKey: 'W03',
    dedupWindowMs: 5000,
    props: { service_id: 'W03' },
  });

  assert.ok(first);
  assert.equal(duplicate, null);
  assert.equal(getRecordedAnalyticsEvents().length, 1);

  const dynamicOrderEvt = trackConversionEvent('delivery_accepted', {
    route: '/app/orders/ord-secret-123?tab=files',
    flowKey: '550e8400-e29b-41d4-a716-446655440000',
    props: { order_code: 'MSIT-1001', quote_code: 'MSIT-Q-1', receipt_number: 'MSIT-REC-1' },
  });
  assert.equal(dynamicOrderEvt?.route, '/app/orders/:id');
  assert.equal(dynamicOrderEvt?.flow_key, ':uuid');
  assert.deepEqual(dynamicOrderEvt?.props, {});
  assert.equal(normalizeAnalyticsRoute('/checkout/ord-999'), '/checkout/:id');
  assert.equal(normalizeAnalyticsRoute('/app/quotes/q-999'), '/app/quotes/:id');
  assert.equal(normalizeAnalyticsRoute('/app/support/tkt-999'), '/app/support/:id');
  assert.equal(normalizeAnalyticsRoute('/app/notifications/ntf-999'), '/app/notifications/:id');
  assert.equal(normalizeAnalyticsRoute('/admin/users/usr-999'), '/admin/users/:id');
  assert.equal(normalizeAnalyticsRoute('/admin/support/tkt-999'), '/admin/support/:id');
  assert.equal(sanitizeAnalyticsFlowKey('MSIT-Q-2026-009'), undefined);

  // Unknown runtime events are dropped cleanly
  const unknown = trackConversionEvent('non_existent_event' as unknown as 'service_viewed');
  assert.equal(unknown, null);

  // Stress dedup registry beyond MAX_DEDUP_REGISTRY_SIZE to ensure bounded operation
  for (let i = 0; i < MAX_DEDUP_REGISTRY_SIZE + 50; i++) {
    trackConversionEvent('service_viewed', { flowKey: `svc-${i}`, props: { service_id: 'W03' } });
  }
  assert.ok(getRecordedAnalyticsEvents().length <= 200);

  resetConsentAndClearData();
  assert.equal(getAnalyticsConsent(), false);
  assert.equal(getRecordedAnalyticsEvents().length, 0);
  const suppressed = trackConversionEvent('quote_started', { flowKey: 'q1' });
  assert.equal(suppressed, null);
  clearRecordedAnalyticsEvents();
});
