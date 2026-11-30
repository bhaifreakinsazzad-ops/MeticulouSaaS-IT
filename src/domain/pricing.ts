import type {
  AddonDTO,
  ApiError,
  CartCalculationResult,
  CartItemInput,
  Locale,
  PricedLineBreakdown,
  RateOptionDTO,
} from './types';

const BENGALI_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBengaliDigits(value: string): string {
  return value.replace(/\d/g, (d) => BENGALI_DIGITS[Number(d)] ?? d);
}

/**
 * Formats integer poisha (minor units) into BDT string.
 * 1 BDT = 100 poisha. Uses explicit integer rounding.
 */
export function formatBDTMinor(minorUnits: number | null, locale: Locale): string {
  if (minorUnits === null || !Number.isFinite(minorUnits)) {
    return locale === 'bn' ? 'দর অনুমোদনাধীন' : 'Pending approval';
  }
  const major = Math.round(minorUnits) / 100;
  const hasFraction = Math.round(minorUnits) % 100 !== 0;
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
  if (!Number.isFinite(requestedQty) || requestedQty < 0) {
    throw new Error('INVALID_QUANTITY');
  }
  if (!Number.isFinite(includedQty) || includedQty < 0) {
    throw new Error('INVALID_INCLUDED_QUANTITY');
  }
  const cleanReq = Math.floor(requestedQty);
  const cleanInc = Math.floor(includedQty);
  return Math.max(0, cleanReq - cleanInc);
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
}

/**
 * Pure deterministic cart/quote pricing engine.
 * Enforces:
 * - Integer minor units (poisha)
 * - Unapproved/null prices blocked from instant checkout
 * - from/quote/linked/pass_through require quote
 * - Compatible add-on enforcement
 * - K01 <-> W03-LAUNCHSITE alias duplicate guard
 * - Scope key duplicate guard
 * - Stale price version detection
 */
export function calculateCartPricing(items: CartItemInput[], lookup: CatalogLookup): CartCalculationResult {
  const lines: PricedLineBreakdown[] = [];
  const errors: ApiError[] = [];
  const seenScopeKeys = new Set<string>();
  let hasLaunchSiteW03 = false;
  let hasLaunchSiteK01 = false;

  let oneTimeTotalMinor = 0;
  let recurringMonthlyTotalMinor = 0;
  let externalCostsTotalMinor = 0;
  let taxTotalMinor = 0;
  let canInstantCheckout = items.length > 0;
  let requiresQuote = false;
  let hasStalePrices = false;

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

    if (!Number.isFinite(item.requested_qty) || item.requested_qty <= 0 || item.requested_qty > 10000) {
      errors.push({
        code: 'VALIDATION',
        message: `Invalid quantity (${item.requested_qty}) for ${rate.id}. Must be between 1 and 10,000.`,
        messageBn: `${rate.id}-এর জন্য পরিমাণ (${item.requested_qty}) সঠিক নয়। ১ থেকে ১০,০০০-এর মধ্যে হতে হবে।`,
      });
      canInstantCheckout = false;
      continue;
    }

    // K01 and W03-LAUNCHSITE duplicate alias guard
    const isLaunchSiteW03 = rate.id === 'W03-LAUNCHSITE' || rate.alias_of === 'W03-LAUNCHSITE';
    const isLaunchSiteK01 = rate.id === 'K01' || rate.alias_of === 'K01';
    if (isLaunchSiteW03 || isLaunchSiteK01) {
      if (hasLaunchSiteK01 || hasLaunchSiteW03) {
        errors.push({
          code: 'CONFLICT',
          message: 'K01 (LaunchSite) and W03-LAUNCHSITE are identical and cannot be charged twice.',
          messageBn: 'K01 (LaunchSite) এবং W03-LAUNCHSITE একই প্যাকেজ — দুবার চার্জ করা যাবে না।',
        });
        canInstantCheckout = false;
      }
      if (isLaunchSiteW03) hasLaunchSiteW03 = true;
      if (isLaunchSiteK01) hasLaunchSiteK01 = true;
    }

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

    const discountPct = item.discount_percent ?? 0;
    if (!Number.isFinite(discountPct) || discountPct < 0 || discountPct > 100) {
      errors.push({
        code: 'VALIDATION',
        message: `Discount percent (${discountPct}) must be between 0 and 100.`,
        messageBn: `ছাড়ের হার (${discountPct}%) অবশ্যই ০ থেকে ১০০-এর মধ্যে হতে হবে।`,
      });
      canInstantCheckout = false;
      continue;
    }

    const includedQty = rate.included_qty ?? 0;
    const billableQty = computeBillableQty(item.requested_qty, includedQty);
    const externalCostMinor = Math.max(0, Math.round(item.external_cost_minor ?? 0));
    const taxMinor = Math.max(0, Math.round(item.tax_minor ?? 0));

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
      const grossMinor = rate.price_minor * billableQty;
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
      requested_qty: Math.floor(item.requested_qty),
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

    // Validate add-ons for parent compatibility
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

      if (!addon.compatible_parent_ids.includes(item.parent_id)) {
        errors.push({
          code: 'INCOMPATIBLE_ADDON',
          message: `Add-on ${addon.id} (${addon.name_en}) is not compatible with service ${item.parent_id}.`,
          messageBn: `অ্যাড-অন ${addon.id} (${addon.name_en}) সেবা ${item.parent_id}-এর সাথে সামঞ্জস্যপূর্ণ নয়।`,
        });
        canInstantCheckout = false;
        continue;
      }

      if (!Number.isFinite(addonSel.requested_qty) || addonSel.requested_qty <= 0 || addonSel.requested_qty > 1000) {
        errors.push({
          code: 'VALIDATION',
          message: `Invalid add-on quantity for ${addon.id}.`,
          messageBn: `${addon.id}-এর জন্য পরিমাণ সঠিক নয়।`,
        });
        canInstantCheckout = false;
        continue;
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
        requested_qty: Math.floor(addonSel.requested_qty),
        included_qty: addon.included_qty ?? 0,
        billable_qty: addonBillable,
        unit_price_minor: addon.price_minor,
        discount_minor: 0,
        service_amount_minor: addonTotalMinor,
        external_cost_minor: 0,
        tax_minor: 0,
        line_total_minor: addonTotalMinor,
        is_recurring: Boolean(addon.is_recurring || addon.billing_period === 'month'),
        instant_checkout_eligible: addonInstant && !addonRequiresQuote,
        requires_quote: addonRequiresQuote,
        price_version: addon.price_version,
        stale_price_detected: false,
        warnings: addonRequiresQuote ? [`Add-on ${addon.id} requires quote confirmation.`] : [],
      });
    }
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
    grand_initial_payable_minor: oneTimeTotalMinor + recurringMonthlyTotalMinor,
    can_instant_checkout: canInstantCheckout,
    requires_quote: requiresQuote,
    has_stale_prices: hasStalePrices,
    errors,
  };
}
