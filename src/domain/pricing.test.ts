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
import { canSubmitQuoteRequest, validateQrImageMagicBytes } from './validation';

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

import { calculateAuthoritativePricing } from './pricing';
import {
  formatMinorToDecimalInput,
  parseDecimalBDTToMinor,
  sanitizeRedirectPath,
  validatePrivateUploadFile,
} from './validation';

test('calculateAuthoritativePricing rejects tampered discounts, taxes, external costs, parent mismatch, and duplicate lines', () => {
  const lookup = makeLookup();

  // Client attempts discount_percent=99 or tax/external overrides
  const tampered = calculateAuthoritativePricing(
    [
      {
        item_id: '1',
        rate_id: 'DEMO-LAUNCHSITE',
        parent_id: 'W03',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'demo-v1',
        snapshot_unit_price_minor: 149900,
        discount_percent: 99,
      },
    ],
    lookup,
  );
  assert.equal(tampered.can_instant_checkout, false);
  assert.ok(tampered.errors.some((e) => e.code === 'VALIDATION'));

  // Parent mismatch attempt
  const parentTampered = calculateAuthoritativePricing(
    [
      {
        item_id: '1',
        rate_id: 'DEMO-LAUNCHSITE',
        parent_id: 'T01',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'demo-v1',
        snapshot_unit_price_minor: 149900,
      },
    ],
    lookup,
  );
  assert.equal(parentTampered.can_instant_checkout, false);
  assert.ok(parentTampered.errors.some((e) => e.code === 'VALIDATION'));

  // Duplicate rate lines & duplicate addons
  const duplicateLines = calculateAuthoritativePricing(
    [
      {
        item_id: '1',
        rate_id: 'DEMO-LAUNCHSITE',
        parent_id: 'W03',
        requested_qty: 1,
        addons: [
          { addon_id: 'DEMO-AD004', requested_qty: 1 },
          { addon_id: 'DEMO-AD004', requested_qty: 2 },
        ],
        snapshot_price_version: 'demo-v1',
        snapshot_unit_price_minor: 149900,
      },
      {
        item_id: '2',
        rate_id: 'DEMO-LAUNCHSITE',
        parent_id: 'W03',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'demo-v1',
        snapshot_unit_price_minor: 149900,
      },
    ],
    lookup,
  );
  assert.equal(duplicateLines.can_instant_checkout, false);
  assert.ok(duplicateLines.errors.filter((e) => e.code === 'CONFLICT').length >= 2);
});

test('calculateAuthoritativePricing detects stale add-on snapshots and zero-payable included-only qty', () => {
  const lookup = makeLookup();

  const staleAddon = calculateAuthoritativePricing(
    [
      {
        item_id: '1',
        rate_id: 'DEMO-LAUNCHSITE',
        parent_id: 'W03',
        requested_qty: 1,
        addons: [
          {
            addon_id: 'DEMO-AD004',
            requested_qty: 1,
            snapshot_price_version: 'stale-v0',
            snapshot_unit_price_minor: 100,
          },
        ],
        snapshot_price_version: 'demo-v1',
        snapshot_unit_price_minor: 149900,
      },
    ],
    lookup,
  );
  assert.equal(staleAddon.has_stale_prices, true);
  assert.equal(staleAddon.can_instant_checkout, false);

  // DEMO-SLIDES includes 2 slides free -> requested_qty=2 means 0 payable -> blocked from instant checkout
  const zeroPayable = calculateAuthoritativePricing(
    [
      {
        item_id: '1',
        rate_id: 'DEMO-SLIDES',
        parent_id: 'D01',
        requested_qty: 2,
        addons: [],
        snapshot_price_version: 'demo-v1',
        snapshot_unit_price_minor: 25000,
      },
    ],
    lookup,
  );
  assert.equal(zeroPayable.grand_initial_payable_minor, 0);
  assert.equal(zeroPayable.can_instant_checkout, false);
  assert.ok(zeroPayable.errors.some((e) => e.code === 'VALIDATION'));
});

test('decimal BDT parser, redirect sanitizer, and private upload validator reject unsafe inputs', () => {
  assert.equal(formatMinorToDecimalInput(149950), '1499.50');
  assert.deepEqual(parseDecimalBDTToMinor('1499.50'), { ok: true, minor: 149950 });
  assert.equal(parseDecimalBDTToMinor('-10').ok, false);
  assert.equal(parseDecimalBDTToMinor('12.345').ok, false);
  assert.equal(parseDecimalBDTToMinor('0').ok, false);

  // Open redirects & traversal blocked; customer blocked from /admin
  assert.equal(sanitizeRedirectPath('https://evil.example/phish', 'CUSTOMER'), '/app');
  assert.equal(sanitizeRedirectPath('//evil.example', 'CUSTOMER'), '/app');
  assert.equal(sanitizeRedirectPath('/app/../admin', 'CUSTOMER'), '/app');
  assert.equal(sanitizeRedirectPath('/admin/payments', 'CUSTOMER'), '/app');
  assert.equal(sanitizeRedirectPath('/admin/payments', 'FOUNDER_ADMIN'), '/admin/payments');
  assert.equal(sanitizeRedirectPath('/checkout?step=1', 'CUSTOMER'), '/checkout?step=1');

  // Executable & markup files blocked; valid raster & PDF accepted
  assert.equal(validatePrivateUploadFile({ name: 'xss.svg', size: 1024, type: 'image/svg+xml' }, 'PROOF').ok, false);
  assert.equal(validatePrivateUploadFile({ name: 'payload.html', size: 1024, type: 'text/html' }, 'ASSET').ok, false);
  assert.equal(validatePrivateUploadFile({ name: 'toolarge.png', size: 50 * 1024 * 1024, type: 'image/png' }, 'PROOF').ok, false);
  assert.equal(validatePrivateUploadFile({ name: 'receipt.png', size: 2048, type: 'image/png' }, 'PROOF').ok, true);
  assert.equal(validatePrivateUploadFile({ name: 'receiver.png', size: 2048, type: 'image/png' }, 'PAYMENT_QR').ok, true);
  assert.equal(validatePrivateUploadFile({ name: 'receiver.jpg', size: 2048, type: 'image/jpeg' }, 'PAYMENT_QR').ok, false);
  assert.equal(validatePrivateUploadFile({ name: 'receiver.webp', size: 2048, type: 'image/webp' }, 'PAYMENT_QR').ok, false);
  assert.equal(validatePrivateUploadFile({ name: 'bundle.zip', size: 4096, type: 'application/zip' }, 'DELIVERY').ok, true);
});

import { MAX_CART_ITEMS } from './pricing';
import { reconcileLedgerTotals } from './stateMachines';
import type { SolutionDTO } from './types';

test('C6 hardening: method-aware normalization, ledger reconciliation, cart max limit, and solution-component overlap', () => {
  // Method-aware normalization strips hyphens/spaces for MFS rails while preserving hyphens for QR/bank
  assert.equal(normalizePaymentReference(' bkash-ref 9021 ', 'bkash'), 'BKASHREF9021');
  assert.equal(normalizePaymentReference('BKASH REF 9021', 'bkash'), 'BKASHREF9021');
  assert.equal(normalizePaymentReference('qr-ref 9021', 'pathao_pay_qr'), 'QR-REF9021');

  // Partial refund + overpayment ledger reconciliation
  const rec = reconcileLedgerTotals(
    [
      { entry_type: 'CREDIT_VERIFIED', amount_minor: 200000 },
      { entry_type: 'DEBIT_REFUND', amount_minor: 30000 },
    ],
    150000,
  );
  assert.equal(rec.grossVerifiedMinor, 200000);
  assert.equal(rec.refundedTotalMinor, 30000);
  assert.equal(rec.netVerifiedPaidMinor, 170000);
  assert.equal(rec.balanceDueMinor, 0);
  assert.equal(rec.overpaymentMinor, 20000);

  const recShort = reconcileLedgerTotals(
    [
      { entry_type: 'CREDIT_VERIFIED', amount_minor: 150000 },
      { entry_type: 'DEBIT_REFUND', amount_minor: 60000 },
    ],
    150000,
  );
  assert.equal(recShort.netVerifiedPaidMinor, 90000);
  assert.equal(recShort.balanceDueMinor, 60000);
  assert.equal(recShort.overpaymentMinor, 0);

  // Solution-component overlap detection
  const lookup = makeLookup();
  const demoSolution: SolutionDTO = {
    id: 'DEMO-SOL-BUNDLE',
    parent_id: 'K02',
    name_en: 'Demo Bundle',
    name_bn: 'ডেমো বান্ডেল',
    mode: 'fixed',
    unit: 'package',
    unit_bn: 'প্যাকেজ',
    quote_basis_qty: 1,
    scope_en: 'Includes DEMO-SLIDES',
    scope_bn: 'ডেমো স্লাইড অন্তর্ভুক্ত',
    draftBn: true,
    source_release_status: 'DEMO_SYNTHETIC',
    active: true,
    price_minor: 500000,
    currency: 'BDT',
    price_version: 'demo-v1',
    component_rate_ids: ['DEMO-SLIDES'],
    scope_keys: ['slides'],
    source_component_expression: 'DEMO-SLIDES',
  };
  lookup.ratesById.set(demoSolution.id, demoSolution);
  lookup.solutionsById = new Map([[demoSolution.id, demoSolution]]);

  const overlapRes = calculateAuthoritativePricing(
    [
      {
        item_id: '1',
        rate_id: 'DEMO-SOL-BUNDLE',
        parent_id: 'K02',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'demo-v1',
        snapshot_unit_price_minor: 500000,
      },
      {
        item_id: '2',
        rate_id: 'DEMO-SLIDES',
        parent_id: 'D01',
        requested_qty: 4,
        addons: [],
        snapshot_price_version: 'demo-v1',
        snapshot_unit_price_minor: 25000,
      },
    ],
    lookup,
  );
  assert.equal(overlapRes.can_instant_checkout, false);
  assert.ok(overlapRes.errors.some((e) => e.code === 'CONFLICT' && e.message.includes('signature solution')));

  // Max cart items guard
  const tooMany = Array.from({ length: MAX_CART_ITEMS + 1 }, (_, idx) => ({
    item_id: `item-${idx}`,
    rate_id: 'DEMO-LAUNCHSITE',
    parent_id: 'W03',
    requested_qty: 1,
    addons: [],
    snapshot_price_version: 'demo-v1',
    snapshot_unit_price_minor: 149900,
  }));
  const maxRes = calculateAuthoritativePricing(tooMany, lookup);
  assert.equal(maxRes.can_instant_checkout, false);
  assert.ok(maxRes.errors.some((e) => e.code === 'VALIDATION' && e.message.includes(`${MAX_CART_ITEMS}`)));
});

import { MAX_ADDONS_PER_ITEM, MAX_TOTAL_LINES } from './pricing';
import { buildSharedCommercialLookup, SHARED_COMMERCIAL_VECTORS } from './commercialFixtures';

test('C7 shared commercial vectors: bidirectional aliases, two-package overlap, package-addon overlap, recurring split, and overflow cap', () => {
  const lookup = buildSharedCommercialLookup();
  for (const vec of SHARED_COMMERCIAL_VECTORS) {
    const res = calculateAuthoritativePricing(vec.items, lookup);
    assert.equal(
      res.can_instant_checkout,
      vec.expected.can_instant_checkout,
      `[${vec.id}] ${vec.description} — expected can_instant_checkout=${vec.expected.can_instant_checkout}, got ${res.can_instant_checkout} (errors: ${JSON.stringify(res.errors)})`,
    );
    if (vec.expected.requires_quote !== undefined) {
      assert.equal(res.requires_quote, vec.expected.requires_quote, `[${vec.id}] requires_quote mismatch`);
    }
    if (vec.expected.one_time_total_minor !== undefined) {
      assert.equal(res.one_time_total_minor, vec.expected.one_time_total_minor, `[${vec.id}] one_time_total_minor mismatch`);
    }
    if (vec.expected.recurring_monthly_total_minor !== undefined) {
      assert.equal(
        res.recurring_monthly_total_minor,
        vec.expected.recurring_monthly_total_minor,
        `[${vec.id}] recurring_monthly_total_minor mismatch`,
      );
    }
    if (vec.expected.error_code) {
      assert.ok(
        res.errors.some(
          (e) =>
            e.code === vec.expected.error_code &&
            (!vec.expected.error_substring || e.message.toLowerCase().includes(vec.expected.error_substring.toLowerCase())),
        ),
        `[${vec.id}] expected error code=${vec.expected.error_code} substring=${vec.expected.error_substring ?? '*'}, got ${JSON.stringify(res.errors)}`,
      );
    }
  }
});

test('C7 boundary caps enforce MAX_ADDONS_PER_ITEM and MAX_TOTAL_LINES', () => {
  const lookup = buildSharedCommercialLookup();
  // Create 26 addons on 1 item -> exceeds MAX_ADDONS_PER_ITEM (25)
  const manyAddons = Array.from({ length: MAX_ADDONS_PER_ITEM + 1 }, (_, i) => ({
    addon_id: `FIX-ADDON-${i}`,
    requested_qty: 1,
  }));
  const addonCapRes = calculateAuthoritativePricing(
    [
      {
        item_id: 'i1',
        rate_id: 'FIX-FIXED-A',
        parent_id: 'W03',
        requested_qty: 1,
        addons: manyAddons,
        snapshot_price_version: 'fix-v1',
        snapshot_unit_price_minor: 149900,
      },
    ],
    lookup,
  );
  assert.equal(addonCapRes.can_instant_checkout, false);
  assert.ok(addonCapRes.errors.some((e) => e.code === 'VALIDATION' && e.message.includes(`${MAX_ADDONS_PER_ITEM}`)));

  // 10 items x 10 addons = 110 total lines > MAX_TOTAL_LINES (100)
  const itemsExceedingTotalLines = Array.from({ length: 10 }, (_, idx) => ({
    item_id: `i-${idx}`,
    rate_id: 'FIX-FIXED-A',
    parent_id: 'W03',
    requested_qty: 1,
    addons: Array.from({ length: 10 }, (_, j) => ({ addon_id: `FIX-A-${j}`, requested_qty: 1 })),
    snapshot_price_version: 'fix-v1',
    snapshot_unit_price_minor: 149900,
  }));
  const totalLineRes = calculateAuthoritativePricing(itemsExceedingTotalLines, lookup);
  assert.equal(totalLineRes.can_instant_checkout, false);
  assert.ok(totalLineRes.errors.some((e) => e.code === 'VALIDATION' && e.message.includes(`${MAX_TOTAL_LINES}`)));
});

test('R17: validateQrImageMagicBytes accepts PNG and rejects JPEG/WEBP, empty, malformed, or mismatched MIME', () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
  const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);

  assert.deepEqual(validateQrImageMagicBytes(png, 'image/png'), { ok: true, detectedMime: 'image/png' });
  assert.equal(validateQrImageMagicBytes(jpg, 'image/jpeg').ok, false);
  assert.equal(validateQrImageMagicBytes(webp, 'image/webp').ok, false);
  assert.equal(validateQrImageMagicBytes(new Uint8Array(0), 'image/png').ok, false);
  assert.equal(validateQrImageMagicBytes(new Uint8Array([1, 2, 3, 4]), 'image/png').ok, false);
  assert.equal(validateQrImageMagicBytes(png, 'image/jpeg').ok, false);
});

test('UNI-03: canSubmitQuoteRequest allows empty-cart structured brief >= 5 chars and blocks invalid states', () => {
  assert.equal(canSubmitQuoteRequest({ submitting: false, isOnline: true, cartLength: 0, briefNotes: 'Valid project brief' }), true);
  assert.equal(canSubmitQuoteRequest({ submitting: false, isOnline: true, cartLength: 0, briefNotes: 'abc' }), false);
  assert.equal(canSubmitQuoteRequest({ submitting: false, isOnline: true, cartLength: 1, briefNotes: '' }), true);
  assert.equal(canSubmitQuoteRequest({ submitting: false, isOnline: false, cartLength: 1, briefNotes: 'Valid' }), false);
  assert.equal(canSubmitQuoteRequest({ submitting: true, isOnline: true, cartLength: 1, briefNotes: 'Valid' }), false);
});



