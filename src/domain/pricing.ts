import type {
  AddonDTO,
  ApiError,
  CartCalculationResult,
  CartItemInput,
  Locale,
  PricedLineBreakdown,
  RateOptionDTO,
  SolutionDTO,
} from './types';

export const MAX_CART_ITEMS = 25;
export const MAX_ADDONS_PER_ITEM = 25;
export const MAX_TOTAL_LINES = 100;
export const SAFE_COMMERCIAL_MAX_MINOR = 100_000_000_000;

const BENGALI_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBengaliDigits(value: string): string {
  return value.replace(/\d/g, (d) => BENGALI_DIGITS[Number(d)] ?? d);
}

/**
 * Formats integer poisha (minor units) into BDT string.
 * 1 BDT = 100 poisha. Never rounds poisha away.
 */
export function formatBDTMinor(minorUnits: number | null, locale: Locale): string {
  if (minorUnits === null || !Number.isFinite(minorUnits)) {
    return locale === 'bn' ? 'দর অনুমোদনাধীন' : 'Pending approval';
  }
  const cleanMinor = Math.trunc(minorUnits);
  const major = cleanMinor / 100;
  const hasFraction = Math.abs(cleanMinor % 100) !== 0;
  const formatted = major.toLocaleString('en-US', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  });
  if (locale === 'bn') {
    return `৳${toBengaliDigits(formatted)}`;
  }
  return `BDT ${formatted}`;
}

export function formatDhakaTime(isoUtc: string, locale: Locale): string {
  try {
    const date = new Date(isoUtc);
    if (Number.isNaN(date.getTime())) return isoUtc;
    return new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-GB', {
      timeZone: 'Asia/Dhaka',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return isoUtc;
  }
}

export function isInstantCheckoutMode(rate: RateOptionDTO): boolean {
  if (!rate.active || rate.price_minor === null) return false;
  return rate.mode === 'fixed' || rate.mode === 'unit' || rate.mode === 'hourly';
}

export function computeBillableQty(requestedQty: number, includedQty = 0): number {
  if (!Number.isFinite(requestedQty) || requestedQty < 0 || !Number.isInteger(requestedQty)) {
    throw new Error('INVALID_QUANTITY');
  }
  if (!Number.isFinite(includedQty) || includedQty < 0 || !Number.isInteger(includedQty)) {
    throw new Error('INVALID_INCLUDED_QUANTITY');
  }
  return Math.max(0, requestedQty - includedQty);
}

export function applyDiscountMinor(amountMinor: number, discountPercent = 0): { serviceAmountMinor: number; discountMinor: number } {
  if (!Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 100) {
    throw new Error('INVALID_DISCOUNT_BOUNDS');
  }
  const discountMinor = Math.round((amountMinor * discountPercent) / 100);
  return {
    serviceAmountMinor: Math.max(0, amountMinor - discountMinor),
    discountMinor,
  };
}

export interface CatalogLookup {
  ratesById: Map<string, RateOptionDTO>;
  addonsById: Map<string, AddonDTO>;
  solutionsById?: Map<string, SolutionDTO>;
}

export interface PricingOptions {
  /**
   * When true (default in checkout/order creation), strips client-supplied
   * discount_percent, external_cost_minor, tax_minor, parent_id, and scope_key
   * overrides and reconstructs authoritative values strictly from canonical catalog rules.
   */
  authoritative?: boolean;
}

function resolveCanonicalRateId(rate: { id: string; alias_of?: string }): string {
  const alias = rate.alias_of?.trim();
  return alias ? alias : rate.id;
}

/**
 * Pure deterministic cart/quote pricing engine.
 * Enforces parity with PostgreSQL rpc_create_order (migrations 0006 + 0008):
 * - Integer minor units (poisha) with safe integer & commercial cap bounds
 * - Maximum cart item limit (MAX_CART_ITEMS = 25), max add-ons per item (25), max total lines (100)
 * - Unapproved/null prices blocked from instant checkout
 * - from/quote/linked/pass_through require quote
 * - Compatible add-on enforcement derived from canonical rate.parent_id
 * - Duplicate rate line & duplicate add-on per line detection
 * - Bidirectional canonical alias exclusivity (alias->canonical, canonical->alias, two aliases, K01<->W03-LAUNCHSITE)
 * - Signature solution component overlap, two-package overlap & package+addon overlap guard
 * - Scope key duplicate guard
 * - Base + Add-on stale price version & price_minor detection
 */
export function calculateCartPricing(
  items: CartItemInput[],
  lookup: CatalogLookup,
  options: PricingOptions = {},
): CartCalculationResult {
  const authoritative = options.authoritative ?? false;
  const lines: PricedLineBreakdown[] = [];
  const errors: ApiError[] = [];
  const seenScopeKeys = new Set<string>();
  const seenRateIds = new Set<string>();
  const seenCanonicalIds = new Set<string>();
  const includedSolutionComponentIds = new Set<string>();
  const includedSolutionCanonicalIds = new Set<string>();
  let hasLaunchSite = false;

  let oneTimeTotalMinor = 0;
  let recurringMonthlyTotalMinor = 0;
  let externalCostsTotalMinor = 0;
  let taxTotalMinor = 0;
  let canInstantCheckout = items.length > 0;
  let requiresQuote = false;
  let hasStalePrices = false;

  if (items.length > MAX_CART_ITEMS) {
    errors.push({
      code: 'VALIDATION',
      message: `Cart cannot exceed ${MAX_CART_ITEMS} items.`,
      messageBn: `কার্টে সর্বোচ্চ ${MAX_CART_ITEMS}টি আইটেম যোগ করা যাবে।`,
    });
    canInstantCheckout = false;
  }

  const requestedTotalLines = items.reduce((sum, item) => sum + 1 + item.addons.length, 0);
  if (requestedTotalLines > MAX_TOTAL_LINES) {
    errors.push({
      code: 'VALIDATION',
      message: `Order exceeds maximum of ${MAX_TOTAL_LINES} total commercial lines.`,
      messageBn: `অর্ডারে সর্বোচ্চ ${MAX_TOTAL_LINES}টি লাইন অনুমোদিত।`,
    });
    canInstantCheckout = false;
  }

  // Collect component rate IDs from selected signature solutions and detect overlapping packages
  if (lookup.solutionsById) {
    for (const item of items) {
      const sol = lookup.solutionsById.get(item.rate_id);
      if (sol) {
        for (const compId of sol.component_rate_ids) {
          const compRate = lookup.ratesById.get(compId) ?? lookup.addonsById.get(compId);
          const compCanonical = compRate ? resolveCanonicalRateId(compRate) : compId;
          if (includedSolutionComponentIds.has(compId) || includedSolutionCanonicalIds.has(compCanonical)) {
            errors.push({
              code: 'CONFLICT',
              message: `Selected signature solutions overlap on component ${compId}.`,
              messageBn: `নির্বাচিত সিগনেচার সলিউশনগুলোতে ${compId} উপাদানটি পুনরায় অন্তর্ভুক্ত রয়েছে।`,
            });
            canInstantCheckout = false;
          }
          includedSolutionComponentIds.add(compId);
          includedSolutionCanonicalIds.add(compCanonical);
        }
      }
    }
  }

  for (const item of items) {
    const rate = lookup.ratesById.get(item.rate_id);
    if (!rate) {
      errors.push({
        code: 'NOT_FOUND',
        message: `Rate ${item.rate_id} does not exist in catalog.`,
        messageBn: `রেট ${item.rate_id} ক্যাটালগে পাওয়া যায়নি।`,
      });
      canInstantCheckout = false;
      continue;
    }

    const canonicalId = resolveCanonicalRateId(rate);

    if (
      !lookup.solutionsById?.has(rate.id) &&
      (includedSolutionComponentIds.has(rate.id) || includedSolutionCanonicalIds.has(canonicalId))
    ) {
      errors.push({
        code: 'CONFLICT',
        message: `Rate ${rate.id} is already included inside a selected signature solution and cannot be billed twice.`,
        messageBn: `${rate.id} ইতিমধ্যেই নির্বাচিত সিগনেচার সলিউশনের অন্তর্ভুক্ত — দুবার বিল করা যাবে না।`,
      });
      canInstantCheckout = false;
    }

    if (
      !Number.isFinite(item.requested_qty) ||
      !Number.isInteger(item.requested_qty) ||
      item.requested_qty <= 0 ||
      item.requested_qty > 10000
    ) {
      errors.push({
        code: 'VALIDATION',
        message: `Invalid quantity (${item.requested_qty}) for ${rate.id}. Must be an integer between 1 and 10,000.`,
        messageBn: `${rate.id}-এর জন্য পরিমাণ (${item.requested_qty}) সঠিক নয়। ১ থেকে ১০,০০০-এর মধ্যে পূর্ণসংখ্যা হতে হবে।`,
      });
      canInstantCheckout = false;
      continue;
    }

    if (seenRateIds.has(rate.id)) {
      errors.push({
        code: 'CONFLICT',
        message: `Duplicate rate line "${rate.id}" detected. Adjust quantity instead of duplicating the item.`,
        messageBn: `একই রেট "${rate.id}" একাধিকবার যোগ করা হয়েছে। অনুগ্রহ করে পরিমাণ পরিবর্তন করুন।`,
      });
      canInstantCheckout = false;
    }
    seenRateIds.add(rate.id);

    // Reject forged parent_id mismatch
    const canonicalParentId = rate.parent_id;
    if (item.parent_id && item.parent_id !== canonicalParentId) {
      errors.push({
        code: 'VALIDATION',
        message: `Parent mismatch for ${rate.id}: expected ${canonicalParentId}, got ${item.parent_id}.`,
        messageBn: `${rate.id}-এর মূল সেবা কোড সঠিক নয়।`,
      });
      canInstantCheckout = false;
    }

    // Bidirectional K01 <-> W03-LAUNCHSITE & canonical alias exclusivity guard
    const isLaunchSite =
      rate.id === 'W03-LAUNCHSITE' ||
      rate.id === 'K01' ||
      rate.alias_of === 'W03-LAUNCHSITE' ||
      rate.alias_of === 'K01';
    if (isLaunchSite) {
      if (hasLaunchSite) {
        errors.push({
          code: 'CONFLICT',
          message: 'K01 (LaunchSite) and W03-LAUNCHSITE are identical and cannot be charged twice.',
          messageBn: 'K01 (LaunchSite) এবং W03-LAUNCHSITE একই প্যাকেজ — দুবার চার্জ করা যাবে না।',
        });
        canInstantCheckout = false;
      }
      hasLaunchSite = true;
    }

    if (seenCanonicalIds.has(canonicalId)) {
      errors.push({
        code: 'CONFLICT',
        message: `Rate ${rate.id} duplicates canonical scope ${canonicalId} already in cart.`,
        messageBn: `${rate.id} ইতিমধ্যেই কার্টে থাকা মূল স্কোপ ${canonicalId}-এর প্রতিলিপি।`,
      });
      canInstantCheckout = false;
    }
    seenCanonicalIds.add(canonicalId);

    if (item.scope_key) {
      if (seenScopeKeys.has(item.scope_key)) {
        errors.push({
          code: 'CONFLICT',
          message: `Duplicate scope key "${item.scope_key}" detected; included scope cannot be billed twice.`,
          messageBn: `একই স্কোপ "${item.scope_key}" দুবার যোগ করা হয়েছে; অন্তর্ভুক্ত সেবা পুনরায় বিল করা যাবে না।`,
        });
        canInstantCheckout = false;
      }
      seenScopeKeys.add(item.scope_key);
    }

    // In authoritative mode, reject/ignore any client-supplied discount, external cost, or tax overrides
    const discountPct = authoritative ? 0 : (item.discount_percent ?? 0);
    if (!Number.isFinite(discountPct) || discountPct < 0 || discountPct > 100) {
      errors.push({
        code: 'VALIDATION',
        message: `Discount percent (${discountPct}) must be between 0 and 100.`,
        messageBn: `ছাড়ের হার (${discountPct}%) অবশ্যই ০ থেকে ১০০-এর মধ্যে হতে হবে।`,
      });
      canInstantCheckout = false;
      continue;
    }

    const rawExternal = authoritative ? 0 : (item.external_cost_minor ?? 0);
    const rawTax = authoritative ? 0 : (item.tax_minor ?? 0);
    if (rawExternal < 0 || rawTax < 0 || !Number.isFinite(rawExternal) || !Number.isFinite(rawTax)) {
      errors.push({
        code: 'VALIDATION',
        message: 'External cost and tax cannot be negative or non-finite.',
        messageBn: 'বাহ্যিক খরচ বা কর ঋণাত্মক হতে পারবে না।',
      });
      canInstantCheckout = false;
      continue;
    }

    if (authoritative && ((item.discount_percent ?? 0) > 0 || (item.external_cost_minor ?? 0) > 0 || (item.tax_minor ?? 0) > 0)) {
      errors.push({
        code: 'VALIDATION',
        message: 'Client-supplied discount, tax, or external cost overrides are not accepted for authoritative checkout.',
        messageBn: 'ক্লায়েন্ট-প্রদত্ত ছাড় বা কর পরিবর্তন অনুমোদিত নয়।',
      });
      canInstantCheckout = false;
      continue;
    }

    const includedQty = rate.included_qty ?? 0;
    const billableQty = computeBillableQty(item.requested_qty, includedQty);
    const externalCostMinor = Math.round(rawExternal);
    const taxMinor = Math.round(rawTax);

    const stalePrice =
      item.snapshot_price_version !== rate.price_version ||
      item.snapshot_unit_price_minor !== rate.price_minor;
    if (stalePrice) {
      hasStalePrices = true;
      errors.push({
        code: 'PRICE_CHANGED',
        message: `Price or version changed for ${rate.id} since added to cart. Refresh snapshot before checkout.`,
        messageBn: `কার্টে যোগ করার পর ${rate.id}-এর দর বা সংস্করণ পরিবর্তিত হয়েছে। চেকআউটের আগে রিফ্রেশ করুন।`,
      });
    }

    const instantEligible = isInstantCheckoutMode(rate);
    const lineRequiresQuote =
      !instantEligible ||
      rate.mode === 'from' ||
      rate.mode === 'quote' ||
      rate.mode === 'linked' ||
      rate.mode === 'pass_through';

    if (!rate.active || rate.price_minor === null) {
      errors.push({
        code: 'RATE_NOT_APPROVED',
        message: `Rate ${rate.id} is ${rate.source_release_status} and not approved for instant checkout. Request a quote instead.`,
        messageBn: `${rate.id} রেটটি ${rate.source_release_status} অবস্থায় রয়েছে এবং তাৎক্ষণিক পেমেন্টের জন্য অনুমোদিত নয়। কোটেশন অনুরোধ করুন।`,
      });
      canInstantCheckout = false;
      requiresQuote = true;
    } else if (lineRequiresQuote) {
      canInstantCheckout = false;
      requiresQuote = true;
    }

    const warnings: string[] = [];
    if (rate.mode === 'from') {
      warnings.push('Starting estimate only ("from" rate); requires scoped quote approval.');
    } else if (rate.mode === 'quote' || rate.mode === 'pass_through' || rate.mode === 'linked') {
      warnings.push(`Pricing mode "${rate.mode}" requires confirmed quote before payment.`);
    }

    let serviceAmountMinor: number | null = null;
    let discountMinor = 0;
    let lineTotalMinor: number | null = null;

    if (rate.price_minor !== null) {
      if (!Number.isSafeInteger(rate.price_minor) || rate.price_minor < 0) {
        errors.push({
          code: 'VALIDATION',
          message: `Invalid rate price_minor for ${rate.id}.`,
        });
        canInstantCheckout = false;
        continue;
      }
      const grossMinor = rate.price_minor * billableQty;
      if (!Number.isSafeInteger(grossMinor)) {
        errors.push({
          code: 'VALIDATION',
          message: `Price calculation overflow for ${rate.id}.`,
        });
        canInstantCheckout = false;
        continue;
      }
      const discounted = applyDiscountMinor(grossMinor, discountPct);
      serviceAmountMinor = discounted.serviceAmountMinor;
      discountMinor = discounted.discountMinor;
      lineTotalMinor = serviceAmountMinor + externalCostMinor + taxMinor;

      externalCostsTotalMinor += externalCostMinor;
      taxTotalMinor += taxMinor;

      if (rate.is_recurring || rate.billing_period === 'month') {
        recurringMonthlyTotalMinor += lineTotalMinor;
      } else {
        oneTimeTotalMinor += lineTotalMinor;
      }
    }

    lines.push({
      rate_id: rate.id,
      name_en: rate.name_en,
      mode: rate.mode,
      unit: rate.unit,
      requested_qty: item.requested_qty,
      included_qty: includedQty,
      billable_qty: billableQty,
      unit_price_minor: rate.price_minor,
      discount_minor: discountMinor,
      service_amount_minor: serviceAmountMinor,
      external_cost_minor: externalCostMinor,
      tax_minor: taxMinor,
      line_total_minor: lineTotalMinor,
      is_recurring: Boolean(rate.is_recurring || rate.billing_period === 'month'),
      instant_checkout_eligible: instantEligible && !lineRequiresQuote && !stalePrice,
      requires_quote: lineRequiresQuote,
      price_version: rate.price_version,
      stale_price_detected: stalePrice,
      warnings,
    });

    // Validate add-ons for canonical parent compatibility + duplication + package overlap + staleness
    if (item.addons.length > MAX_ADDONS_PER_ITEM) {
      errors.push({
        code: 'VALIDATION',
        message: `Item ${rate.id} exceeds maximum limit of ${MAX_ADDONS_PER_ITEM} add-ons.`,
        messageBn: `${rate.id} আইটেমে সর্বোচ্চ ${MAX_ADDONS_PER_ITEM}টি অ্যাড-অন যোগ করা যাবে।`,
      });
      canInstantCheckout = false;
    }

    const seenAddonsOnLine = new Set<string>();
    for (const addonSel of item.addons) {
      const addon = lookup.addonsById.get(addonSel.addon_id);
      if (!addon) {
        errors.push({
          code: 'NOT_FOUND',
          message: `Add-on ${addonSel.addon_id} not found.`,
          messageBn: `অ্যাড-অন ${addonSel.addon_id} পাওয়া যায়নি।`,
        });
        canInstantCheckout = false;
        continue;
      }

      if (seenAddonsOnLine.has(addon.id)) {
        errors.push({
          code: 'CONFLICT',
          message: `Duplicate add-on ${addon.id} on item ${rate.id}.`,
          messageBn: `একই অ্যাড-অন ${addon.id} দুবার যোগ করা হয়েছে।`,
        });
        canInstantCheckout = false;
        continue;
      }
      seenAddonsOnLine.add(addon.id);

      const addonCanonical = resolveCanonicalRateId(addon);
      if (includedSolutionComponentIds.has(addon.id) || includedSolutionCanonicalIds.has(addonCanonical)) {
        errors.push({
          code: 'CONFLICT',
          message: `Add-on ${addon.id} is already included inside a selected signature solution.`,
          messageBn: `অ্যাড-অন ${addon.id} ইতিমধ্যেই নির্বাচিত সিগনেচার সলিউশনের অন্তর্ভুক্ত।`,
        });
        canInstantCheckout = false;
        continue;
      }

      if (!addon.compatible_parent_ids.includes(canonicalParentId)) {
        errors.push({
          code: 'INCOMPATIBLE_ADDON',
          message: `Add-on ${addon.id} (${addon.name_en}) is not compatible with service ${canonicalParentId}.`,
          messageBn: `অ্যাড-অন ${addon.id} (${addon.name_en}) সেবা ${canonicalParentId}-এর সাথে সামঞ্জস্যপূর্ণ নয়।`,
        });
        canInstantCheckout = false;
        continue;
      }

      if (
        !Number.isFinite(addonSel.requested_qty) ||
        !Number.isInteger(addonSel.requested_qty) ||
        addonSel.requested_qty <= 0 ||
        addonSel.requested_qty > 1000
      ) {
        errors.push({
          code: 'VALIDATION',
          message: `Invalid add-on quantity for ${addon.id}.`,
          messageBn: `${addon.id}-এর জন্য পরিমাণ সঠিক নয়।`,
        });
        canInstantCheckout = false;
        continue;
      }

      const addonStale =
        (addonSel.snapshot_price_version !== undefined && addonSel.snapshot_price_version !== addon.price_version) ||
        (addonSel.snapshot_unit_price_minor !== undefined && addonSel.snapshot_unit_price_minor !== addon.price_minor);
      if (addonStale) {
        hasStalePrices = true;
        errors.push({
          code: 'PRICE_CHANGED',
          message: `Add-on ${addon.id} price/version changed since added to cart. Refresh snapshot before checkout.`,
          messageBn: `অ্যাড-অন ${addon.id}-এর দর পরিবর্তিত হয়েছে। অনুগ্রহ করে রিফ্রেশ করুন।`,
        });
      }

      const addonBillable = computeBillableQty(addonSel.requested_qty, addon.included_qty ?? 0);
      const addonInstant = isInstantCheckoutMode(addon);
      const addonRequiresQuote =
        !addonInstant ||
        addon.mode === 'from' ||
        addon.mode === 'quote' ||
        addon.mode === 'linked' ||
        addon.mode === 'pass_through';

      if (!addon.active || addon.price_minor === null || addonRequiresQuote) {
        canInstantCheckout = false;
        requiresQuote = true;
      }

      const addonTotalMinor = addon.price_minor !== null ? addon.price_minor * addonBillable : null;
      if (addonTotalMinor !== null) {
        if (!Number.isSafeInteger(addonTotalMinor) || addonTotalMinor > SAFE_COMMERCIAL_MAX_MINOR) {
          errors.push({ code: 'VALIDATION', message: `Add-on calculation overflow for ${addon.id}.` });
          canInstantCheckout = false;
          continue;
        }
        if (addon.is_recurring || addon.billing_period === 'month') {
          recurringMonthlyTotalMinor += addonTotalMinor;
        } else {
          oneTimeTotalMinor += addonTotalMinor;
        }
      }

      lines.push({
        rate_id: addon.id,
        name_en: `+ ${addon.name_en}`,
        mode: addon.mode,
        unit: addon.unit,
        requested_qty: addonSel.requested_qty,
        included_qty: addon.included_qty ?? 0,
        billable_qty: addonBillable,
        unit_price_minor: addon.price_minor,
        discount_minor: 0,
        service_amount_minor: addonTotalMinor,
        external_cost_minor: 0,
        tax_minor: 0,
        line_total_minor: addonTotalMinor,
        is_recurring: Boolean(addon.is_recurring || addon.billing_period === 'month'),
        instant_checkout_eligible: addonInstant && !addonRequiresQuote && !addonStale,
        requires_quote: addonRequiresQuote,
        price_version: addon.price_version,
        stale_price_detected: addonStale,
        warnings: addonRequiresQuote ? [`Add-on ${addon.id} requires quote confirmation.`] : [],
      });
    }
  }

  if (lines.length > MAX_TOTAL_LINES) {
    canInstantCheckout = false;
    errors.push({
      code: 'VALIDATION',
      message: `Order exceeds maximum of ${MAX_TOTAL_LINES} total commercial lines.`,
      messageBn: `অর্ডারে সর্বোচ্চ ${MAX_TOTAL_LINES}টি লাইন অনুমোদিত।`,
    });
  }

  const grandInitialPayable = oneTimeTotalMinor + recurringMonthlyTotalMinor;
  if (
    !Number.isSafeInteger(oneTimeTotalMinor) ||
    !Number.isSafeInteger(recurringMonthlyTotalMinor) ||
    !Number.isSafeInteger(grandInitialPayable) ||
    oneTimeTotalMinor > SAFE_COMMERCIAL_MAX_MINOR ||
    recurringMonthlyTotalMinor > SAFE_COMMERCIAL_MAX_MINOR ||
    grandInitialPayable > SAFE_COMMERCIAL_MAX_MINOR
  ) {
    canInstantCheckout = false;
    errors.push({
      code: 'VALIDATION',
      message: 'Cumulative order total exceeds safe commercial limit.',
      messageBn: 'মোট অর্ডার মূল্য নিরাপদ বাণিজ্যিক সীমা অতিক্রম করেছে।',
    });
  }

  if (items.length > 0 && grandInitialPayable <= 0 && !requiresQuote) {
    canInstantCheckout = false;
    errors.push({
      code: 'VALIDATION',
      message: 'Zero-payable orders require quote or founder confirmation.',
      messageBn: 'শূন্য টাকার অর্ডারের জন্য ফাউন্ডার অনুমোদন বা কোটেশন প্রয়োজন।',
    });
  }

  if (hasStalePrices || errors.length > 0) {
    canInstantCheckout = false;
  }

  return {
    lines,
    one_time_total_minor: oneTimeTotalMinor,
    recurring_monthly_total_minor: recurringMonthlyTotalMinor,
    external_costs_total_minor: externalCostsTotalMinor,
    tax_total_minor: taxTotalMinor,
    grand_initial_payable_minor: grandInitialPayable,
    can_instant_checkout: canInstantCheckout,
    requires_quote: requiresQuote,
    has_stale_prices: hasStalePrices,
    errors,
  };
}

export function calculateAuthoritativePricing(items: CartItemInput[], lookup: CatalogLookup): CartCalculationResult {
  return calculateCartPricing(items, lookup, { authoritative: true });
}
