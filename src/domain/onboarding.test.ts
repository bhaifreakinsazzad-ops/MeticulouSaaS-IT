import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveWorkspaceOnboarding, provisionRequirementsForOrder } from './onboarding';
import type {
  BusinessProfileRecord,
  EngagementRequirementRecord,
  OrderRecord,
  PricedLineBreakdown,
  QuoteRecord,
  UserSession,
} from './types';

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

function makeLine(rate_id: string, name_en: string): PricedLineBreakdown {
  return {
    rate_id,
    name_en,
    mode: 'fixed',
    unit: 'project',
    requested_qty: 1,
    included_qty: 0,
    billable_qty: 1,
    unit_price_minor: 500000,
    discount_minor: 0,
    service_amount_minor: 500000,
    external_cost_minor: 0,
    tax_minor: 0,
    line_total_minor: 500000,
    is_recurring: false,
    instant_checkout_eligible: true,
    requires_quote: false,
    price_version: 'v1',
    stale_price_detected: false,
    warnings: [],
  };
}

function makeOrder(state: OrderRecord['state'], overrides?: Partial<OrderRecord>): OrderRecord {
  return {
    id: `ord-${state}`,
    order_code: `ORD-${state}`,
    owner_id: 'usr-1',
    business_name: 'Dhaka Craft & Spice',
    state,
    one_time_total_minor: 500000,
    recurring_monthly_total_minor: 0,
    brief_summary: 'Launch storefront baseline setup with verified scope',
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

test('deriveWorkspaceOnboarding prioritizes AWAITING_PAYMENT over profile/assets and distinguishes partial deposit', () => {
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

  const partialRes = deriveWorkspaceOnboarding({
    session: BASE_SESSION,
    profile: COMPLETE_PROFILE,
    productsCount: 1,
    assetsCount: 1,
    orders: [
      makeOrder('AWAITING_PAYMENT', {
        verified_paid_minor: 200000,
        balance_due_minor: 300000,
      }),
    ],
    quotes: [],
    subscriptions: [],
    supportThreads: [],
  });
  assert.match(partialRes.nextAction.title_en, /remaining balance/i);
  assert.match(partialRes.checklist.find((c) => c.id === 'payment_verification')?.detail_en ?? '', /Deposit verified/i);
});

test('deriveWorkspaceOnboarding scopes asset & SKU requirements by department and ignores CANCELLED orders', () => {
  // Strategy audit (S01) should NOT mark brand_materials ACTION_REQUIRED for missing SKUs or logos
  const auditRes = deriveWorkspaceOnboarding({
    session: BASE_SESSION,
    profile: COMPLETE_PROFILE,
    productsCount: 0,
    assetsCount: 0,
    orders: [
      makeOrder('IN_PROGRESS', {
        brief_summary: 'Operational audit and strategy roadmap review',
        lines: [makeLine('S01-AUDIT', 'Business Strategy & Operations Audit')],
      }),
    ],
    quotes: [],
    subscriptions: [],
    supportThreads: [],
  });
  assert.equal(auditRes.checklist.find((c) => c.id === 'brand_materials')?.status, 'OPTIONAL');
  assert.equal(auditRes.nextAction.id, 'track_execution');

  // E-commerce Storefront (W03) active order with 0 products MUST mark brand_materials ACTION_REQUIRED
  const storefrontRes = deriveWorkspaceOnboarding({
    session: BASE_SESSION,
    profile: COMPLETE_PROFILE,
    productsCount: 0,
    assetsCount: 1,
    orders: [
      makeOrder('IN_PROGRESS', {
        lines: [makeLine('W03-LAUNCHSITE', 'LaunchSite E-Commerce Storefront')],
      }),
    ],
    quotes: [],
    subscriptions: [],
    supportThreads: [],
  });
  assert.equal(storefrontRes.checklist.find((c) => c.id === 'brand_materials')?.status, 'ACTION_REQUIRED');
  assert.equal(storefrontRes.nextAction.id, 'upload_assets');
  assert.equal(storefrontRes.nextAction.target_route, '/app/products');

  // Cancelled-only orders must not unlock execution or count as active scope completion
  const cancelledOnly = deriveWorkspaceOnboarding({
    session: BASE_SESSION,
    profile: COMPLETE_PROFILE,
    productsCount: 0,
    assetsCount: 0,
    orders: [makeOrder('CANCELLED')],
    quotes: [],
    subscriptions: [],
    supportThreads: [],
  });
  assert.equal(cancelledOnly.checklist.find((c) => c.id === 'scope_order')?.status, 'ACTION_REQUIRED');
  assert.equal(cancelledOnly.checklist.find((c) => c.id === 'brand_materials')?.status, 'OPTIONAL');
  assert.equal(cancelledOnly.nextAction.id, 'start_first_quote');
});

test('deriveWorkspaceOnboarding prioritizes active OFFERED quote and handles REVISION_REQUESTED', () => {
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

  const revisionRes = deriveWorkspaceOnboarding({
    session: BASE_SESSION,
    profile: COMPLETE_PROFILE,
    productsCount: 2,
    assetsCount: 1,
    orders: [makeOrder('REVISION_REQUESTED')],
    quotes: [],
    subscriptions: [],
    supportThreads: [],
  });
  assert.equal(revisionRes.checklist.find((c) => c.id === 'delivery_acceptance')?.status, 'WAITING_FOR_REVIEW');
  assert.match(revisionRes.checklist.find((c) => c.id === 'delivery_acceptance')?.detail_en ?? '', /Revision feedback submitted/i);
});

test('deriveWorkspaceOnboarding highlights CLIENT_REVIEW delivery inspection and marks completed readiness without percentages', () => {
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

test('deriveWorkspaceOnboarding treats W04 booking forms as brand-asset scope (not SKU storefront) and isolates unpaid orders from historical completed orders', () => {
  const w04Res = deriveWorkspaceOnboarding({
    session: BASE_SESSION,
    profile: COMPLETE_PROFILE,
    productsCount: 0,
    assetsCount: 1,
    orders: [
      makeOrder('IN_PROGRESS', {
        id: 'ord-w04',
        order_code: 'ORD-W04',
        brief_summary: 'Appointment booking form and CRM webhook workflow',
        lines: [makeLine('W04-BOOKING', 'Booking Forms & Lead Capture Systems')],
      }),
    ],
    quotes: [],
    subscriptions: [],
    supportThreads: [],
  });
  assert.equal(w04Res.checklist.find((c) => c.id === 'brand_materials')?.status, 'COMPLETED');
  assert.equal(w04Res.readyForExecution, true);
  assert.equal(w04Res.engagements[0]?.ready_for_execution, true);

  // Completed historical order MUST NOT poison a new AWAITING_PAYMENT order
  const multiOrder = deriveWorkspaceOnboarding({
    session: BASE_SESSION,
    profile: COMPLETE_PROFILE,
    productsCount: 2,
    assetsCount: 1,
    orders: [
      makeOrder('COMPLETED', { id: 'ord-old', order_code: 'ORD-OLD' }),
      makeOrder('AWAITING_PAYMENT', { id: 'ord-new', order_code: 'ORD-NEW' }),
    ],
    quotes: [],
    subscriptions: [],
    supportThreads: [],
  });
  assert.equal(multiOrder.readyForExecution, false);
  assert.equal(multiOrder.nextAction.id, 'submit_payment');
  assert.equal(multiOrder.checklist.find((c) => c.id === 'payment_verification')?.status, 'ACTION_REQUIRED');
  assert.equal(multiOrder.engagements.find((e) => e.id === 'ord-old')?.ready_for_execution, true);
  assert.equal(multiOrder.engagements.find((e) => e.id === 'ord-new')?.ready_for_execution, false);
});

test('deriveWorkspaceOnboarding handles expired quotes and fails closed on partial failedSections', () => {
  const expiredQuote: QuoteRecord = {
    id: 'q-exp',
    quote_code: 'QTE-EXP',
    owner_id: 'usr-1',
    business_name: 'Dhaka Craft & Spice',
    state: 'EXPIRED',
    items: [],
    brief_notes: 'Expired custom portal request',
    offered_amount_minor: 500000,
    expires_at_utc: new Date(Date.now() - 86_400_000).toISOString(),
    created_at_utc: new Date().toISOString(),
    is_demo: true,
  };

  const expRes = deriveWorkspaceOnboarding({
    session: BASE_SESSION,
    profile: COMPLETE_PROFILE,
    productsCount: 1,
    assetsCount: 1,
    orders: [],
    quotes: [expiredQuote],
    subscriptions: [],
    supportThreads: [],
  });
  assert.equal(expRes.readyForExecution, false);
  assert.equal(expRes.checklist.find((c) => c.id === 'scope_order')?.status, 'ACTION_REQUIRED');

  const partialRes = deriveWorkspaceOnboarding({
    session: BASE_SESSION,
    profile: COMPLETE_PROFILE,
    productsCount: 1,
    assetsCount: 1,
    orders: [makeOrder('COMPLETED')],
    quotes: [],
    subscriptions: [],
    supportThreads: [],
    failedSections: ['orders', 'quotes'],
  });
  assert.equal(partialRes.readyForExecution, false);
  assert.equal(partialRes.nextAction.id, 'resolve_partial_load');
  assert.equal(partialRes.checklist.find((c) => c.id === 'payment_verification')?.status, 'BLOCKED');
});

function makePersistedReq(overrides: Partial<EngagementRequirementRecord>): EngagementRequirementRecord {
  return {
    id: 'req-1',
    owner_id: 'usr-1',
    order_id: 'ord-req',
    quote_id: null,
    requirement_key: 'STOREFRONT_LAUNCH_BRIEF',
    category: 'GOAL_BRIEF',
    title_en: 'Domain & Fulfillment Notes',
    title_bn: 'ডোমেইন ও ডেলিভারি নির্দেশনা',
    guidance_en: 'Confirm domain preferences.',
    guidance_bn: 'ডোমেইন পছন্দ উল্লেখ করুন।',
    required: true,
    status: 'REQUIRED',
    linked_asset_id: null,
    linked_product_ids: [],
    submission_note: '',
    review_note: '',
    submitted_at_utc: null,
    reviewed_at_utc: null,
    reviewed_by: null,
    created_at_utc: '2026-01-01T00:00:00.000Z',
    updated_at_utc: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

test('deriveWorkspaceOnboarding evaluates persisted engagement requirements for REJECTED, REVIEW_PENDING, and APPROVED states', () => {
  const rejectedOrder = makeOrder('IN_PROGRESS', {
    id: 'ord-req',
    order_code: 'ORD-REQ-1',
    lines: [makeLine('W03-LAUNCHSITE', 'LaunchSite E-Commerce Storefront')],
    requirements: [makePersistedReq({ status: 'REJECTED', review_note: 'Need HTTPS custom domain name' })],
  });
  const rejectedRes = deriveWorkspaceOnboarding({
    session: BASE_SESSION,
    profile: COMPLETE_PROFILE,
    productsCount: 2,
    assetsCount: 1,
    orders: [rejectedOrder],
    quotes: [],
    subscriptions: [],
    supportThreads: [],
  });
  assert.equal(rejectedRes.readyForExecution, false);
  assert.equal(rejectedRes.checklist.find((c) => c.id === 'brand_materials')?.status, 'ACTION_REQUIRED');
  assert.equal(rejectedRes.nextAction.id, 'upload_assets');
  assert.equal(rejectedRes.nextAction.target_route, '/app/orders/ord-req');

  const pendingOrder = makeOrder('IN_PROGRESS', {
    id: 'ord-req',
    order_code: 'ORD-REQ-1',
    lines: [makeLine('W03-LAUNCHSITE', 'LaunchSite E-Commerce Storefront')],
    requirements: [makePersistedReq({ status: 'REVIEW_PENDING', submission_note: 'Submitted shop.example.com' })],
  });
  const pendingRes = deriveWorkspaceOnboarding({
    session: BASE_SESSION,
    profile: COMPLETE_PROFILE,
    productsCount: 2,
    assetsCount: 1,
    orders: [pendingOrder],
    quotes: [],
    subscriptions: [],
    supportThreads: [],
  });
  assert.equal(pendingRes.readyForExecution, false);
  assert.equal(pendingRes.checklist.find((c) => c.id === 'brand_materials')?.status, 'WAITING_FOR_REVIEW');
  assert.equal(pendingRes.engagements[0]?.ready_for_execution, false);

  const approvedOrder = makeOrder('IN_PROGRESS', {
    id: 'ord-req',
    order_code: 'ORD-REQ-1',
    lines: [makeLine('W03-LAUNCHSITE', 'LaunchSite E-Commerce Storefront')],
    requirements: [makePersistedReq({ status: 'APPROVED', submission_note: 'Verified domain' })],
  });
  const approvedRes = deriveWorkspaceOnboarding({
    session: BASE_SESSION,
    profile: COMPLETE_PROFILE,
    productsCount: 2,
    assetsCount: 1,
    orders: [approvedOrder],
    quotes: [],
    subscriptions: [],
    supportThreads: [],
  });
  assert.equal(approvedRes.readyForExecution, true);
  assert.equal(approvedRes.checklist.find((c) => c.id === 'brand_materials')?.status, 'COMPLETED');
});

test('provisionRequirementsForOrder aligns deterministic categories with 0019 SQL service branches', () => {
  const now = '2026-01-01T00:00:00.000Z';
  const w03 = provisionRequirementsForOrder(
    makeOrder('AWAITING_PAYMENT', { lines: [makeLine('W03-LAUNCHSITE', 'LaunchSite Storefront')] }),
    true,
    now,
  );
  assert.deepEqual(
    w03.map((r) => r.requirement_key),
    ['BUSINESS_PROFILE', 'STOREFRONT_BRAND_LOGO', 'STOREFRONT_CATALOG_SKUS', 'STOREFRONT_LAUNCH_BRIEF'],
  );
  assert.equal(w03[0].status, 'APPROVED');

  const w04 = provisionRequirementsForOrder(
    makeOrder('AWAITING_PAYMENT', {
      brief_summary: 'Booking portal with calendar intake workflow',
      lines: [makeLine('W04-BOOKING', 'Booking Forms')],
    }),
    false,
    now,
  );
  assert.deepEqual(w04.map((r) => r.requirement_key), ['BUSINESS_PROFILE', 'WEB_BRAND_ASSETS', 'WEB_COPY_GOAL_BRIEF']);

  const brand = provisionRequirementsForOrder(
    makeOrder('AWAITING_PAYMENT', {
      brief_summary: 'Logo identity system and brand typography guide',
      lines: [makeLine('B01-LOGO', 'Brand Logo System')],
    }),
    true,
    now,
  );
  assert.deepEqual(brand.map((r) => r.requirement_key), ['BUSINESS_PROFILE', 'CREATIVE_SOURCE_ASSETS', 'CREATIVE_COPY_OUTLINE']);

  const growth = provisionRequirementsForOrder(
    makeOrder('AWAITING_PAYMENT', {
      brief_summary: 'Technical search optimization and analytics setup',
      lines: [makeLine('G01-SEO', 'Search Growth Foundation')],
    }),
    true,
    now,
  );
  assert.deepEqual(growth.map((r) => r.requirement_key), ['BUSINESS_PROFILE', 'GROWTH_TRACKING_ACCESS']);

  const generic = provisionRequirementsForOrder(
    makeOrder('AWAITING_PAYMENT', {
      brief_summary: 'Bespoke multi-tenant SaaS engineering sprint',
      lines: [makeLine('T01-MVP', 'Custom SaaS MVP')],
    }),
    true,
    now,
  );
  assert.deepEqual(generic.map((r) => r.requirement_key), ['BUSINESS_PROFILE', 'SCOPE_REQUIREMENTS_BRIEF', 'OPTIONAL_SUPPORTING_FILES']);
});

test('provisionRequirementsForOrder maps K02 cleanly without storefront SKUs and computes true unions for composite solutions K03/K04', () => {
  const now = '2026-01-01T00:00:00.000Z';

  // Even if brief_summary mentions "commerce", K02 expands to B01/D03/D04/D05 only and MUST NOT require SKUs
  const k02 = provisionRequirementsForOrder(
    makeOrder('AWAITING_PAYMENT', {
      brief_summary: 'Founder identity kit and commerce company pitch deck',
      lines: [makeLine('K02', 'Founder Identity & Pitch Pack')],
    }),
    true,
    now,
  );
  assert.deepEqual(
    k02.map((r) => r.requirement_key),
    ['BUSINESS_PROFILE', 'CREATIVE_SOURCE_ASSETS', 'CREATIVE_COPY_OUTLINE'],
  );

  // K03 combines W01-BUSINESS + B01-LOGO + G01-TRIPLE -> union of Web + Creative + Growth
  const k03 = provisionRequirementsForOrder(
    makeOrder('AWAITING_PAYMENT', {
      brief_summary: 'Business launchpad setup',
      lines: [makeLine('K03', 'Business Launchpad Pro')],
    }),
    true,
    now,
  );
  assert.deepEqual(
    k03.map((r) => r.requirement_key),
    [
      'BUSINESS_PROFILE',
      'WEB_BRAND_ASSETS',
      'WEB_COPY_GOAL_BRIEF',
      'CREATIVE_SOURCE_ASSETS',
      'CREATIVE_COPY_OUTLINE',
      'GROWTH_TRACKING_ACCESS',
    ],
  );

  // K04 accepted quote with QT-* order line expands via quoteItems -> Storefront + Creative + Growth
  const k04FromQuote = provisionRequirementsForOrder(
    makeOrder('AWAITING_PAYMENT', {
      brief_summary: 'Accepted custom offer',
      lines: [makeLine('QT-2026-0001', 'Accepted Quote')],
    }),
    true,
    now,
    [
      {
        item_id: 'i1',
        rate_id: 'K04',
        parent_id: 'SOLUTIONS',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'v1',
        snapshot_unit_price_minor: 500000,
      },
    ],
  );
  assert.deepEqual(
    k04FromQuote.map((r) => r.requirement_key),
    [
      'BUSINESS_PROFILE',
      'STOREFRONT_BRAND_LOGO',
      'STOREFRONT_CATALOG_SKUS',
      'STOREFRONT_LAUNCH_BRIEF',
      'CREATIVE_SOURCE_ASSETS',
      'CREATIVE_COPY_OUTLINE',
      'GROWTH_TRACKING_ACCESS',
    ],
  );
});



test('real orders fail closed when project requirements are absent, unpaid or awaiting profile review', () => {
  const base = makeOrder('CONFIRMED', {
    id: 'ord-req', is_demo: false,
    lines: [makeLine('W03-LAUNCHSITE', 'LaunchSite Storefront')],
  });
  const assess = (order: OrderRecord) => deriveWorkspaceOnboarding({
    session: BASE_SESSION, profile: COMPLETE_PROFILE,
    productsCount: 30, assetsCount: 25, orders: [order],
    quotes: [], subscriptions: [], supportThreads: [],
  });
  for (const requirements of [undefined, []]) {
    const missing = assess({ ...base, requirements });
    assert.equal(missing.engagements[0]?.ready_for_execution, false);
    assert.equal(missing.readyForExecution, false);
  }
  const approved = makePersistedReq({ status: 'APPROVED' });
  assert.equal(assess({ ...base, requirements: [approved] }).readyForExecution, true);
  assert.equal(assess({ ...base, balance_due_minor: 100, requirements: [approved] }).readyForExecution, false);
  const profileReview = makePersistedReq({
    id: 'req-profile', requirement_key: 'BUSINESS_PROFILE',
    category: 'PROFILE', status: 'REVIEW_PENDING',
  });
  assert.equal(assess({ ...base, requirements: [approved, profileReview] }).readyForExecution, false);
});
