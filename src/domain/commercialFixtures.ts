/**
 * MeticulouSaaS IT — Shared Commercial Pricing & Conflict Test Fixtures (C7)
 * Used across TypeScript domain unit tests and SQL parity checks so that
 * frontend preview calculations and PostgreSQL authoritative RPC rules agree
 * on every pricing mode, alias pair, package overlap, and overflow boundary.
 */
import type { AddonDTO, CartItemInput, RateOptionDTO, SolutionDTO } from './types';
import type { CatalogLookup } from './pricing';

export interface CommercialPricingTestVector {
  id: string;
  description: string;
  items: CartItemInput[];
  expected: {
    can_instant_checkout: boolean;
    requires_quote?: boolean;
    one_time_total_minor?: number;
    recurring_monthly_total_minor?: number;
    error_code?: string;
    error_substring?: string;
  };
}

export function buildSharedCommercialLookup(): CatalogLookup {
  const rates: RateOptionDTO[] = [
    {
      id: 'FIX-FIXED-A',
      parent_id: 'W03',
      name_en: 'Approved Fixed LaunchSite',
      name_bn: 'অনুমোদিত লঞ্চসাইট',
      mode: 'fixed',
      unit: 'site',
      unit_bn: 'সাইট',
      quote_basis_qty: 1,
      scope_en: 'Canonical fixed rate fixture',
      scope_bn: 'ফিক্সড ফিক্সচার',
      draftBn: false,
      source_release_status: 'APPROVED',
      active: true,
      price_minor: 149900,
      currency: 'BDT',
      price_version: 'fix-v1',
      included_qty: 0,
    },
    {
      id: 'FIX-FIXED-ALIAS-1',
      parent_id: 'K01',
      name_en: 'Alias 1 of LaunchSite',
      name_bn: 'অ্যালায়াস ১',
      mode: 'fixed',
      unit: 'package',
      unit_bn: 'প্যাকেজ',
      quote_basis_qty: 1,
      scope_en: 'Direct alias of FIX-FIXED-A',
      scope_bn: 'অ্যালায়াস ১',
      draftBn: false,
      source_release_status: 'APPROVED',
      active: true,
      price_minor: 149900,
      currency: 'BDT',
      price_version: 'fix-v1',
      alias_of: 'FIX-FIXED-A',
    },
    {
      id: 'FIX-FIXED-ALIAS-2',
      parent_id: 'K01',
      name_en: 'Alias 2 of LaunchSite',
      name_bn: 'অ্যালায়াস ২',
      mode: 'fixed',
      unit: 'package',
      unit_bn: 'প্যাকেজ',
      quote_basis_qty: 1,
      scope_en: 'Second alias pointing to same canonical FIX-FIXED-A',
      scope_bn: 'অ্যালায়াস ২',
      draftBn: false,
      source_release_status: 'APPROVED',
      active: true,
      price_minor: 149900,
      currency: 'BDT',
      price_version: 'fix-v1',
      alias_of: 'FIX-FIXED-A',
    },
    {
      id: 'FIX-UNIT-SLIDES',
      parent_id: 'D01',
      name_en: 'Unit Slide Rate (2 Included)',
      name_bn: 'ইউনিট স্লাইড',
      mode: 'unit',
      unit: 'slide',
      unit_bn: 'স্লাইড',
      quote_basis_qty: 8,
      scope_en: 'Unit pricing with included_qty=2',
      scope_bn: 'ইউনিট স্লাইড',
      draftBn: false,
      source_release_status: 'APPROVED',
      active: true,
      price_minor: 25000,
      currency: 'BDT',
      price_version: 'fix-v1',
      included_qty: 2,
    },
    {
      id: 'FIX-HOURLY-DEV',
      parent_id: 'T01',
      name_en: 'Hourly Architecture Advisory',
      name_bn: 'ঘণ্টাভিত্তিক পরামর্শ',
      mode: 'hourly',
      unit: 'hour',
      unit_bn: 'ঘণ্টা',
      quote_basis_qty: 4,
      scope_en: 'Hourly engineering rate',
      scope_bn: 'ঘণ্টাভিত্তিক',
      draftBn: false,
      source_release_status: 'APPROVED',
      active: true,
      price_minor: 150000,
      currency: 'BDT',
      price_version: 'fix-v1',
      included_qty: 0,
    },
    {
      id: 'FIX-RECURRING-HOST',
      parent_id: 'P06',
      name_en: 'Managed Monthly Hosting',
      name_bn: 'মাসিক হোস্টিং',
      mode: 'fixed',
      unit: 'month',
      unit_bn: 'মাস',
      quote_basis_qty: 1,
      scope_en: 'Recurring monthly plan',
      scope_bn: 'মাসিক হোস্টিং',
      draftBn: false,
      source_release_status: 'APPROVED',
      active: true,
      price_minor: 9900,
      currency: 'BDT',
      price_version: 'fix-v1',
      is_recurring: true,
      billing_period: 'month',
    },
    {
      id: 'FIX-CUSTOM-QUOTE',
      parent_id: 'T02',
      name_en: 'Enterprise From-Rate Build',
      name_bn: 'কাস্টম এন্টারপ্রাইজ',
      mode: 'from',
      unit: 'project',
      unit_bn: 'প্রকল্প',
      quote_basis_qty: 1,
      scope_en: 'Custom quote only',
      scope_bn: 'কাস্টম কোটেশন',
      draftBn: false,
      source_release_status: 'APPROVED',
      active: true,
      price_minor: 5000000,
      currency: 'BDT',
      price_version: 'fix-v1',
    },
    {
      id: 'FIX-UNAPPROVED',
      parent_id: 'W01',
      name_en: 'Pre-Release Unapproved Rate',
      name_bn: 'অননুমোদিত দর',
      mode: 'fixed',
      unit: 'site',
      unit_bn: 'সাইট',
      quote_basis_qty: 1,
      scope_en: 'Pre-release record',
      scope_bn: 'প্রাক-প্রকাশ',
      draftBn: false,
      source_release_status: 'PRE_RELEASE',
      active: false,
      price_minor: null,
      currency: 'BDT',
      price_version: 'source-v1',
    },
    {
      id: 'FIX-HUGE-RATE',
      parent_id: 'T05',
      name_en: 'High Value Rate for Overflow Boundary',
      name_bn: 'উচ্চ মূল্য ফিক্সচার',
      mode: 'unit',
      unit: 'cluster',
      unit_bn: 'ক্লাস্টার',
      quote_basis_qty: 1,
      scope_en: 'Overflow guard fixture',
      scope_bn: 'ওভারফ্লো গার্ড',
      draftBn: false,
      source_release_status: 'APPROVED',
      active: true,
      price_minor: 20_000_000_000, // 200M BDT per unit
      currency: 'BDT',
      price_version: 'fix-v1',
    },
  ];

  const addons: AddonDTO[] = [
    {
      id: 'FIX-ADDON-PAGE',
      parent_id: 'AD004',
      name_en: 'Extra Page Add-on',
      name_bn: 'অতিরিক্ত পাতা',
      mode: 'unit',
      unit: 'page',
      unit_bn: 'পাতা',
      quote_basis_qty: 1,
      scope_en: 'Compatible with W03, K01, K02, D01',
      scope_bn: 'অতিরিক্ত পাতা',
      draftBn: false,
      source_release_status: 'APPROVED',
      active: true,
      price_minor: 50000,
      currency: 'BDT',
      price_version: 'fix-v1',
      compatible_parent_ids: ['W03', 'K01', 'K02', 'D01'],
    },
  ];

  const solutions: SolutionDTO[] = [
    {
      id: 'FIX-SOL-ALPHA',
      parent_id: 'K02',
      name_en: 'Solution Bundle Alpha',
      name_bn: 'বান্ডেল আলফা',
      mode: 'fixed',
      unit: 'package',
      unit_bn: 'প্যাকেজ',
      quote_basis_qty: 1,
      scope_en: 'Includes FIX-UNIT-SLIDES and FIX-ADDON-PAGE',
      scope_bn: 'আলফা বান্ডেল',
      draftBn: false,
      source_release_status: 'APPROVED',
      active: true,
      price_minor: 450000,
      currency: 'BDT',
      price_version: 'fix-v1',
      component_rate_ids: ['FIX-UNIT-SLIDES', 'FIX-ADDON-PAGE'],
      scope_keys: ['slides', 'extra-page'],
      source_component_expression: 'FIX-UNIT-SLIDES + FIX-ADDON-PAGE',
    },
    {
      id: 'FIX-SOL-BETA',
      parent_id: 'K03',
      name_en: 'Solution Bundle Beta',
      name_bn: 'বান্ডেল বিটা',
      mode: 'fixed',
      unit: 'package',
      unit_bn: 'প্যাকেজ',
      quote_basis_qty: 1,
      scope_en: 'Also includes FIX-UNIT-SLIDES (overlaps Alpha)',
      scope_bn: 'বিটা বান্ডেল',
      draftBn: false,
      source_release_status: 'APPROVED',
      active: true,
      price_minor: 520000,
      currency: 'BDT',
      price_version: 'fix-v1',
      component_rate_ids: ['FIX-UNIT-SLIDES'],
      scope_keys: ['slides'],
      source_component_expression: 'FIX-UNIT-SLIDES',
    },
  ];

  const ratesById = new Map<string, RateOptionDTO>([
    ...rates.map((r) => [r.id, r] as [string, RateOptionDTO]),
    ...solutions.map((s) => [s.id, s] as [string, RateOptionDTO]),
  ]);

  return {
    ratesById,
    addonsById: new Map(addons.map((a) => [a.id, a])),
    solutionsById: new Map(solutions.map((s) => [s.id, s])),
  };
}

export const SHARED_COMMERCIAL_VECTORS: CommercialPricingTestVector[] = [
  {
    id: 'VEC-01-MIXED-VALID',
    description: 'Fixed + unit (with included_qty) + hourly + recurring separation + compatible addon',
    items: [
      {
        item_id: 'i1',
        rate_id: 'FIX-FIXED-A',
        parent_id: 'W03',
        requested_qty: 1,
        addons: [{ addon_id: 'FIX-ADDON-PAGE', requested_qty: 2, snapshot_price_version: 'fix-v1', snapshot_unit_price_minor: 50000 }],
        snapshot_price_version: 'fix-v1',
        snapshot_unit_price_minor: 149900,
      },
      {
        item_id: 'i2',
        rate_id: 'FIX-UNIT-SLIDES',
        parent_id: 'D01',
        requested_qty: 6, // 6 - 2 included = 4 billable * 25000 = 100000
        addons: [],
        snapshot_price_version: 'fix-v1',
        snapshot_unit_price_minor: 25000,
      },
      {
        item_id: 'i3',
        rate_id: 'FIX-HOURLY-DEV',
        parent_id: 'T01',
        requested_qty: 3, // 3 * 150000 = 450000
        addons: [],
        snapshot_price_version: 'fix-v1',
        snapshot_unit_price_minor: 150000,
      },
      {
        item_id: 'i4',
        rate_id: 'FIX-RECURRING-HOST',
        parent_id: 'P06',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'fix-v1',
        snapshot_unit_price_minor: 9900,
      },
    ],
    expected: {
      can_instant_checkout: true,
      // 149900 + 100000 (addon) + 100000 (slides) + 450000 (hourly) = 799900
      one_time_total_minor: 799900,
      recurring_monthly_total_minor: 9900,
    },
  },
  {
    id: 'VEC-02-ALIAS-CANONICAL-FIRST',
    description: 'Bidirectional alias conflict: canonical rate listed BEFORE alias rate',
    items: [
      {
        item_id: 'i1',
        rate_id: 'FIX-FIXED-A',
        parent_id: 'W03',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'fix-v1',
        snapshot_unit_price_minor: 149900,
      },
      {
        item_id: 'i2',
        rate_id: 'FIX-FIXED-ALIAS-1',
        parent_id: 'K01',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'fix-v1',
        snapshot_unit_price_minor: 149900,
      },
    ],
    expected: {
      can_instant_checkout: false,
      error_code: 'CONFLICT',
    },
  },
  {
    id: 'VEC-03-ALIAS-REVERSED',
    description: 'Bidirectional alias conflict: alias rate listed BEFORE canonical rate',
    items: [
      {
        item_id: 'i1',
        rate_id: 'FIX-FIXED-ALIAS-1',
        parent_id: 'K01',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'fix-v1',
        snapshot_unit_price_minor: 149900,
      },
      {
        item_id: 'i2',
        rate_id: 'FIX-FIXED-A',
        parent_id: 'W03',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'fix-v1',
        snapshot_unit_price_minor: 149900,
      },
    ],
    expected: {
      can_instant_checkout: false,
      error_code: 'CONFLICT',
    },
  },
  {
    id: 'VEC-04-TWO-ALIASES-SAME-CANONICAL',
    description: 'Two distinct aliases pointing to the same canonical rate must conflict',
    items: [
      {
        item_id: 'i1',
        rate_id: 'FIX-FIXED-ALIAS-1',
        parent_id: 'K01',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'fix-v1',
        snapshot_unit_price_minor: 149900,
      },
      {
        item_id: 'i2',
        rate_id: 'FIX-FIXED-ALIAS-2',
        parent_id: 'K01',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'fix-v1',
        snapshot_unit_price_minor: 149900,
      },
    ],
    expected: {
      can_instant_checkout: false,
      error_code: 'CONFLICT',
    },
  },
  {
    id: 'VEC-05-TWO-PACKAGES-OVERLAP',
    description: 'Two signature packages sharing component FIX-UNIT-SLIDES must conflict',
    items: [
      {
        item_id: 'i1',
        rate_id: 'FIX-SOL-ALPHA',
        parent_id: 'K02',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'fix-v1',
        snapshot_unit_price_minor: 450000,
      },
      {
        item_id: 'i2',
        rate_id: 'FIX-SOL-BETA',
        parent_id: 'K03',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'fix-v1',
        snapshot_unit_price_minor: 520000,
      },
    ],
    expected: {
      can_instant_checkout: false,
      error_code: 'CONFLICT',
      error_substring: 'overlap on component',
    },
  },
  {
    id: 'VEC-06-PACKAGE-ADDON-OVERLAP',
    description: 'Add-on already included in selected signature solution must conflict',
    items: [
      {
        item_id: 'i1',
        rate_id: 'FIX-SOL-ALPHA',
        parent_id: 'K02',
        requested_qty: 1,
        addons: [{ addon_id: 'FIX-ADDON-PAGE', requested_qty: 1, snapshot_price_version: 'fix-v1', snapshot_unit_price_minor: 50000 }],
        snapshot_price_version: 'fix-v1',
        snapshot_unit_price_minor: 450000,
      },
    ],
    expected: {
      can_instant_checkout: false,
      error_code: 'CONFLICT',
      error_substring: 'already included',
    },
  },
  {
    id: 'VEC-07-SAME-ADDON-DISTINCT-PARENTS',
    description: 'Same compatible addon attached to two distinct non-overlapping parents is allowed',
    items: [
      {
        item_id: 'i1',
        rate_id: 'FIX-FIXED-A',
        parent_id: 'W03',
        requested_qty: 1,
        addons: [{ addon_id: 'FIX-ADDON-PAGE', requested_qty: 1, snapshot_price_version: 'fix-v1', snapshot_unit_price_minor: 50000 }],
        snapshot_price_version: 'fix-v1',
        snapshot_unit_price_minor: 149900,
      },
      {
        item_id: 'i2',
        rate_id: 'FIX-UNIT-SLIDES',
        parent_id: 'D01',
        requested_qty: 4, // 2 billable * 25000 = 50000
        addons: [{ addon_id: 'FIX-ADDON-PAGE', requested_qty: 1, snapshot_price_version: 'fix-v1', snapshot_unit_price_minor: 50000 }],
        snapshot_price_version: 'fix-v1',
        snapshot_unit_price_minor: 25000,
      },
    ],
    expected: {
      can_instant_checkout: true,
      one_time_total_minor: 299900, // 149900 + 50000 + 50000 + 50000
      recurring_monthly_total_minor: 0,
    },
  },
  {
    id: 'VEC-08-CUSTOM-QUOTE-ONLY',
    description: 'Custom-mode rate forces quote workflow instead of instant checkout',
    items: [
      {
        item_id: 'i1',
        rate_id: 'FIX-CUSTOM-QUOTE',
        parent_id: 'T02',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'fix-v1',
        snapshot_unit_price_minor: 5000000,
      },
    ],
    expected: {
      can_instant_checkout: false,
      requires_quote: true,
    },
  },
  {
    id: 'VEC-09-UNAPPROVED-RATE',
    description: 'Unapproved PRE_RELEASE rate with null price is rejected',
    items: [
      {
        item_id: 'i1',
        rate_id: 'FIX-UNAPPROVED',
        parent_id: 'W01',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'source-v1',
        snapshot_unit_price_minor: null,
      },
    ],
    expected: {
      can_instant_checkout: false,
      error_code: 'RATE_NOT_APPROVED',
    },
  },
  {
    id: 'VEC-10-SAFE-COMMERCIAL-OVERFLOW',
    description: 'Cumulative payable exceeding SAFE_COMMERCIAL_MAX_MINOR is blocked',
    items: [
      {
        item_id: 'i1',
        rate_id: 'FIX-HUGE-RATE',
        parent_id: 'T05',
        requested_qty: 6, // 6 * 20B = 120B > 100B cap
        addons: [],
        snapshot_price_version: 'fix-v1',
        snapshot_unit_price_minor: 20_000_000_000,
      },
    ],
    expected: {
      can_instant_checkout: false,
      error_code: 'VALIDATION',
      error_substring: 'safe commercial limit',
    },
  },
];
