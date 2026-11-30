import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDiscountMinor,
  calculateCartPricing,
  computeBillableQty,
  formatBDTMinor,
  type CatalogLookup,
} from './pricing';
import {
  canTransitionOrder,
  canTransitionPayment,
  canTransitionQuote,
  canTransitionSubscription,
  evaluateAmountMismatch,
  normalizePaymentReference,
} from './stateMachines';
import type { AddonDTO, RateOptionDTO } from './types';

function makeLookup(): CatalogLookup {
  const rates: RateOptionDTO[] = [
    {
      id: 'DEMO-LAUNCHSITE',
      parent_id: 'W03',
      name_en: 'Demo LaunchSite Storefront',
      name_bn: 'ডেমো লঞ্চসাইট',
      mode: 'fixed',
      unit: 'site',
      unit_bn: 'সাইট',
      quote_basis_qty: 1,
      scope_en: 'Demo approved fixed fixture',
      scope_bn: 'ডেমো ফিক্সচার',
      draftBn: true,
      source_release_status: 'DEMO_APPROVED_FIXTURE',
      active: true,
      price_minor: 149900,
      currency: 'BDT',
      price_version: 'demo-v1',
      included_qty: 0,
      alias_of: 'W03-LAUNCHSITE',
    },
    {
      id: 'W03-LAUNCHSITE',
      parent_id: 'W03',
      name_en: 'LaunchSite mini storefront',
      name_bn: 'লঞ্চসাইট',
      mode: 'fixed',
      unit: 'site',
      unit_bn: 'সাইট',
      quote_basis_qty: 1,
      scope_en: 'Pilot gate source item',
      scope_bn: 'পাইলট গেট',
      draftBn: true,
      source_release_status: 'PILOT_GATE',
      active: false,
      price_minor: null,
      currency: 'BDT',
      price_version: 'source-v1',
    },
    {
      id: 'K01',
      parent_id: 'K01',
      name_en: 'LaunchSite',
      name_bn: 'লঞ্চসাইট',
      mode: 'fixed',
      unit: 'package',
      unit_bn: 'প্যাকেজ',
      quote_basis_qty: 1,
      scope_en: 'Identical to W03-LAUNCHSITE',
      scope_bn: 'W03-LAUNCHSITE এর অনুরূপ',
      draftBn: true,
      source_release_status: 'PILOT_GATE',
      active: false,
      price_minor: null,
      currency: 'BDT',
      price_version: 'source-v1',
    },
    {
      id: 'DEMO-SLIDES',
      parent_id: 'D01',
      name_en: 'Demo Slide Design',
      name_bn: 'ডেমো স্লাইড',
      mode: 'unit',
      unit: 'slide',
      unit_bn: 'স্লাইড',
      quote_basis_qty: 8,
      scope_en: 'Demo unit fixture with 2 included',
      scope_bn: 'ডেমো স্লাইড',
      draftBn: true,
      source_release_status: 'DEMO_SYNTHETIC',
      active: true,
      price_minor: 25000, // 250 BDT/slide
      currency: 'BDT',
      price_version: 'demo-v1',
      included_qty: 2,
    },
    {
      id: 'DEMO-FROM-MVP',
      parent_id: 'T01',
      name_en: 'Demo MVP From Rate',
      name_bn: 'ডেমো এমভিপি',
      mode: 'from',
      unit: 'milestone',
      unit_bn: 'মাইলস্টোন',
      quote_basis_qty: 1,
      scope_en: 'From rate requires quote',
      scope_bn: 'কোটেশন প্রয়োজন',
      draftBn: true,
      source_release_status: 'DEMO_SYNTHETIC',
      active: true,
      price_minor: 5000000,
      currency: 'BDT',
      price_version: 'demo-v1',
    },
    {
      id: 'DEMO-HOST-MONTHLY',
      parent_id: 'P06',
      name_en: 'Demo Monthly Hosting',
      name_bn: 'ডেমো মাসিক হোস্টিং',
      mode: 'fixed',
      unit: 'month',
      unit_bn: 'মাস',
      quote_basis_qty: 1,
      scope_en: 'Recurring monthly',
      scope_bn: 'মাসিক হোস্টিং',
      draftBn: true,
      source_release_status: 'DEMO_APPROVED_FIXTURE',
      active: true,
      price_minor: 9900,
      currency: 'BDT',
      price_version: 'demo-v1',
      is_recurring: true,
      billing_period: 'month',
    },
  ];

  const addons: AddonDTO[] = [
    {
      id: 'DEMO-AD004',
      parent_id: 'AD004',
      name_en: 'Demo Additional Page',
      name_bn: 'ডেমো অতিরিক্ত পাতা',
      mode: 'unit',
      unit: 'page',
      unit_bn: 'পাতা',
      quote_basis_qty: 1,
      scope_en: 'Compatible with W01, W02, W03',
      scope_bn: 'অতিরিক্ত পাতা',
      draftBn: true,
      source_release_status: 'DEMO_SYNTHETIC',
      active: true,
      price_minor: 50000,
      currency: 'BDT',
      price_version: 'demo-v1',
      compatible_parent_ids: ['W01', 'W02', 'W03'],
    },
    {
      id: 'DEMO-AD012',
      parent_id: 'AD012',
      name_en: 'Demo Additional Dashboard',
      name_bn: 'ডেমো ড্যাশবোর্ড',
      mode: 'unit',
      unit: 'dashboard',
      unit_bn: 'ড্যাশবোর্ড',
      quote_basis_qty: 1,
      scope_en: 'Compatible ONLY with T05',
      scope_bn: 'শুধুমাত্র T05 এর জন্য',
      draftBn: true,
      source_release_status: 'DEMO_SYNTHETIC',
      active: true,
      price_minor: 150000,
      currency: 'BDT',
      price_version: 'demo-v1',
      compatible_parent_ids: ['T05'],
    },
  ];

  return {
    ratesById: new Map(rates.map((r) => [r.id, r])),
    addonsById: new Map(addons.map((a) => [a.id, a])),
  };
}

test('computeBillableQty deducts included allowance and clamps at 0', () => {
  assert.equal(computeBillableQty(10, 2), 8);
  assert.equal(computeBillableQty(2, 5), 0);
  assert.throws(() => computeBillableQty(-1, 0), /INVALID_QUANTITY/);
});

test('applyDiscountMinor enforces 0-100 bounds and integer rounding', () => {
  const res = applyDiscountMinor(100000, 10);
  assert.equal(res.discountMinor, 10000);
  assert.equal(res.serviceAmountMinor, 90000);
  assert.throws(() => applyDiscountMinor(10000, 105), /INVALID_DISCOUNT_BOUNDS/);
  assert.throws(() => applyDiscountMinor(10000, -5), /INVALID_DISCOUNT_BOUNDS/);
});

test('formatBDTMinor formats English and Bengali locales properly', () => {
  assert.equal(formatBDTMinor(149900, 'en'), 'BDT 1,499');
  assert.equal(formatBDTMinor(149900, 'bn'), '৳১,৪৯৯');
  assert.equal(formatBDTMinor(null, 'en'), 'Pending approval');
  assert.equal(formatBDTMinor(null, 'bn'), 'দর অনুমোদনাধীন');
});

test('calculateCartPricing handles approved fixed + compatible addon + recurring separation', () => {
  const lookup = makeLookup();
  const result = calculateCartPricing(
    [
      {
        item_id: '1',
        rate_id: 'DEMO-LAUNCHSITE',
        parent_id: 'W03',
        requested_qty: 1,
        addons: [{ addon_id: 'DEMO-AD004', requested_qty: 2 }],
        snapshot_price_version: 'demo-v1',
        snapshot_unit_price_minor: 149900,
        external_cost_minor: 10000,
        tax_minor: 5000,
      },
      {
        item_id: '2',
        rate_id: 'DEMO-HOST-MONTHLY',
        parent_id: 'P06',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'demo-v1',
        snapshot_unit_price_minor: 9900,
      },
    ],
    lookup,
  );

  assert.equal(result.errors.length, 0);
  assert.equal(result.can_instant_checkout, true);
  // 149900 + 10000 + 5000 + (2 * 50000) = 264900
  assert.equal(result.one_time_total_minor, 264900);
  assert.equal(result.recurring_monthly_total_minor, 9900);
  assert.equal(result.external_costs_total_minor, 10000);
  assert.equal(result.tax_total_minor, 5000);
});

test('calculateCartPricing rejects incompatible addon, unapproved source rate, and from-mode instant checkout', () => {
  const lookup = makeLookup();
  const result = calculateCartPricing(
    [
      {
        item_id: '1',
        rate_id: 'DEMO-LAUNCHSITE',
        parent_id: 'W03',
        requested_qty: 1,
        addons: [{ addon_id: 'DEMO-AD012', requested_qty: 1 }], // T05 only!
        snapshot_price_version: 'demo-v1',
        snapshot_unit_price_minor: 149900,
      },
      {
        item_id: '2',
        rate_id: 'W03-LAUNCHSITE', // unapproved source row
        parent_id: 'W03',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'source-v1',
        snapshot_unit_price_minor: null,
      },
      {
        item_id: '3',
        rate_id: 'DEMO-FROM-MVP',
        parent_id: 'T01',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'demo-v1',
        snapshot_unit_price_minor: 5000000,
      },
    ],
    lookup,
  );

  assert.equal(result.can_instant_checkout, false);
  assert.equal(result.requires_quote, true);
  assert.ok(result.errors.some((e) => e.code === 'INCOMPATIBLE_ADDON'));
  assert.ok(result.errors.some((e) => e.code === 'RATE_NOT_APPROVED'));
  assert.ok(result.errors.some((e) => e.code === 'CONFLICT')); // K01/W03-LAUNCHSITE alias check
});

test('calculateCartPricing detects stale price snapshot and K01 + W03-LAUNCHSITE conflict', () => {
  const lookup = makeLookup();
  const staleRes = calculateCartPricing(
    [
      {
        item_id: '1',
        rate_id: 'DEMO-LAUNCHSITE',
        parent_id: 'W03',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'demo-v0', // stale!
        snapshot_unit_price_minor: 99900,
      },
    ],
    lookup,
  );
  assert.equal(staleRes.has_stale_prices, true);
  assert.equal(staleRes.can_instant_checkout, false);
  assert.ok(staleRes.errors.some((e) => e.code === 'PRICE_CHANGED'));

  const aliasRes = calculateCartPricing(
    [
      {
        item_id: '1',
        rate_id: 'W03-LAUNCHSITE',
        parent_id: 'W03',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'source-v1',
        snapshot_unit_price_minor: null,
      },
      {
        item_id: '2',
        rate_id: 'K01',
        parent_id: 'K01',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'source-v1',
        snapshot_unit_price_minor: null,
      },
    ],
    lookup,
  );
  assert.ok(aliasRes.errors.some((e) => e.code === 'CONFLICT'));
});

test('state machines allow only valid transitions and normalize references', () => {
  assert.equal(canTransitionOrder('AWAITING_PAYMENT', 'PAYMENT_REVIEW'), true);
  assert.equal(canTransitionOrder('AWAITING_PAYMENT', 'COMPLETED'), false);
  assert.equal(canTransitionPayment('SUBMITTED', 'VERIFIED'), true);
  assert.equal(canTransitionPayment('VERIFIED', 'VERIFIED'), false);
  assert.equal(canTransitionQuote('OFFERED', 'ACCEPTED'), true);
  assert.equal(canTransitionQuote('EXPIRED', 'ACCEPTED'), false);
  assert.equal(canTransitionSubscription('PENDING', 'ACTIVE'), true);
  assert.equal(canTransitionSubscription('CANCELLED', 'ACTIVE'), false);

  assert.equal(normalizePaymentReference(' bkash-ref 9021 '), 'BKASH-REF9021');
  assert.deepEqual(evaluateAmountMismatch(100000, 149900), {
    hasMismatch: true,
    mismatchType: 'UNDERPAYMENT',
  });
  assert.deepEqual(evaluateAmountMismatch(149900, 149900), {
    hasMismatch: false,
    mismatchType: 'EXACT',
  });
});
