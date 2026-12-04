import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveWorkspaceOnboarding } from './onboarding';
import type { BusinessProfileRecord, OrderRecord, QuoteRecord, UserSession } from './types';

const BASE_SESSION: UserSession = {
  user_id: 'usr-1',
  email: 'client@example.com',
  display_name: 'Tariq Hasan',
  role: 'CUSTOMER',
  is_demo_account: true,
  aal: 'demo',
};

const COMPLETE_PROFILE: BusinessProfileRecord = {
  id: 'biz-1',
  owner_id: 'usr-1',
  business_name: 'Dhaka Craft & Spice',
  industry: 'Specialty Retail',
  short_description: 'Artisanal food and heritage craft commerce brand.',
  contact_email_placeholder: 'owner@example.com',
  contact_phone_placeholder: '+8801000000000',
  brand_primary_hex: '#2459E0',
  brand_accent_hex: '#C6A66D',
  updated_at_utc: '2026-01-01T00:00:00.000Z',
};

function makeOrder(state: OrderRecord['state'], overrides?: Partial<OrderRecord>): OrderRecord {
  return {
    id: `ord-${state}`,
    order_code: `ORD-${state}`,
    owner_id: 'usr-1',
    business_name: 'Dhaka Craft & Spice',
    state,
    one_time_total_minor: 500000,
    recurring_monthly_total_minor: 0,
    brief_summary: 'Launch storefront baseline',
    total_payable_minor: 500000,
    verified_paid_minor: state === 'AWAITING_PAYMENT' ? 0 : 500000,
    balance_due_minor: state === 'AWAITING_PAYMENT' ? 500000 : 0,
    overpayment_minor: 0,
    refunded_total_minor: 0,
    revision_allowance: 2,
    revisions_used: 0,
    policy_version: 'MSIT-POLICY-v1',
    policy_accepted_at_utc: '2026-01-01T00:00:00.000Z',
    is_demo: true,
    created_at_utc: '2026-01-01T00:00:00.000Z',
    updated_at_utc: '2026-01-01T00:00:00.000Z',
    lines: [],
    deliveries: [],
    events: [],
    ...overrides,
  };
}

test('deriveWorkspaceOnboarding prompts sign-in when unauthenticated', () => {
  const res = deriveWorkspaceOnboarding({
    session: null,
    profile: null,
    productsCount: 0,
    assetsCount: 0,
    orders: [],
    quotes: [],
    subscriptions: [],
    supportThreads: [],
  });
  assert.equal(res.readyForExecution, false);
  assert.equal(res.nextAction.id, 'sign_in');
  assert.equal(res.checklist[0].status, 'ACTION_REQUIRED');
});

test('deriveWorkspaceOnboarding prioritizes AWAITING_PAYMENT over profile/assets', () => {
  const res = deriveWorkspaceOnboarding({
    session: BASE_SESSION,
    profile: null,
    productsCount: 0,
    assetsCount: 0,
    orders: [makeOrder('AWAITING_PAYMENT')],
    quotes: [],
    subscriptions: [],
    supportThreads: [],
  });
  assert.equal(res.nextAction.id, 'submit_payment');
  assert.equal(res.nextAction.target_route, '/checkout/ord-AWAITING_PAYMENT');
  assert.equal(res.checklist.find((c) => c.id === 'payment_verification')?.status, 'ACTION_REQUIRED');
});

test('deriveWorkspaceOnboarding prioritizes active OFFERED quote', () => {
  const offeredQuote: QuoteRecord = {
    id: 'q-1',
    quote_code: 'QTE-901',
    owner_id: 'usr-1',
    business_name: 'Dhaka Craft & Spice',
    state: 'OFFERED',
    items: [],
    brief_notes: 'Need storefront and tracking setup.',
    offered_amount_minor: 1500000,
    expires_at_utc: new Date(Date.now() + 86_400_000).toISOString(),
    created_at_utc: new Date().toISOString(),
    is_demo: true,
  };

  const res = deriveWorkspaceOnboarding({
    session: BASE_SESSION,
    profile: COMPLETE_PROFILE,
    productsCount: 1,
    assetsCount: 1,
    orders: [],
    quotes: [offeredQuote],
    subscriptions: [],
    supportThreads: [],
  });
  assert.equal(res.nextAction.id, 'accept_quote_offer');
  assert.equal(res.nextAction.target_route, '/quotes/new');
});

test('deriveWorkspaceOnboarding highlights CLIENT_REVIEW delivery inspection and marks completed readiness', () => {
  const reviewRes = deriveWorkspaceOnboarding({
    session: BASE_SESSION,
    profile: COMPLETE_PROFILE,
    productsCount: 2,
    assetsCount: 1,
    orders: [makeOrder('CLIENT_REVIEW')],
    quotes: [],
    subscriptions: [],
    supportThreads: [],
  });
  assert.equal(reviewRes.nextAction.id, 'review_delivery');
  assert.equal(reviewRes.nextAction.target_route, '/app/orders/ord-CLIENT_REVIEW');

  const doneRes = deriveWorkspaceOnboarding({
    session: BASE_SESSION,
    profile: COMPLETE_PROFILE,
    productsCount: 2,
    assetsCount: 1,
    orders: [makeOrder('COMPLETED')],
    quotes: [],
    subscriptions: [],
    supportThreads: [],
  });
  assert.equal(doneRes.readyForExecution, true);
  assert.equal(doneRes.nextAction.id, 'ready_next_outcome');

  // Verify zero fabricated percentage claims
  const serialized = JSON.stringify(doneRes);
  assert.equal(serialized.includes('%'), false);
});
