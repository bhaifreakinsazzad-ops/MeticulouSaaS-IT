import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANALYTICS_EXTERNAL_PROVIDERS_ENABLED,
  CANONICAL_CONVERSION_EVENTS,
  clearRecordedAnalyticsEvents,
  getAnalyticsConsent,
  getRecordedAnalyticsEvents,
  normalizeAnalyticsRoute,
  resetConsentAndClearData,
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

test('scrubAnalyticsProps enforces strict allowlist and redacts PII, BD phones, URLs, and long text in allowlisted keys', () => {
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
    quote_code: 'x'.repeat(120),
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
  assert.equal(clean.action, '[REDACTED_PII]');
  assert.equal(clean.quote_code, '[REDACTED_LONG_TEXT]');
  assert.equal(clean.source, '[REDACTED_PII]');
});

test('trackConversionEvent normalizes dynamic route IDs, enforces flow deduplication, and clears data on consent reset', () => {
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
    props: { order_code: 'MSIT-1001' },
  });
  assert.equal(dynamicOrderEvt?.route, '/app/orders/:id');
  assert.equal(dynamicOrderEvt?.flow_key, ':uuid');
  assert.equal(normalizeAnalyticsRoute('/checkout/ord-999'), '/checkout/:id');

  resetConsentAndClearData();
  assert.equal(getAnalyticsConsent(), false);
  assert.equal(getRecordedAnalyticsEvents().length, 0);
  const suppressed = trackConversionEvent('quote_started', { flowKey: 'q1' });
  assert.equal(suppressed, null);
  clearRecordedAnalyticsEvents();
});
