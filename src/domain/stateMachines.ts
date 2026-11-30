import type {
  LedgerEntryRecord,
  OrderState,
  PaymentMethodId,
  PaymentState,
  QuoteState,
  SubscriptionState,
} from './types';

const ORDER_TRANSITIONS: Record<OrderState, OrderState[]> = {
  DRAFT: ['AWAITING_PAYMENT', 'CANCELLED'],
  AWAITING_PAYMENT: ['PAYMENT_REVIEW', 'CANCELLED'],
  PAYMENT_REVIEW: ['CONFIRMED', 'AWAITING_PAYMENT', 'CANCELLED'],
  CONFIRMED: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['CLIENT_REVIEW', 'CANCELLED'],
  CLIENT_REVIEW: ['REVISION_REQUESTED', 'COMPLETED'],
  REVISION_REQUESTED: ['IN_PROGRESS', 'CLIENT_REVIEW'],
  COMPLETED: [],
  CANCELLED: [],
};

const PAYMENT_TRANSITIONS: Record<PaymentState, PaymentState[]> = {
  SUBMITTED: ['UNDER_REVIEW', 'VERIFIED', 'REJECTED'],
  UNDER_REVIEW: ['VERIFIED', 'REJECTED'],
  VERIFIED: ['PARTIALLY_REFUNDED', 'REFUNDED'],
  PARTIALLY_REFUNDED: ['PARTIALLY_REFUNDED', 'REFUNDED'],
  REJECTED: [],
  REFUNDED: [],
};

const QUOTE_TRANSITIONS: Record<QuoteState, QuoteState[]> = {
  REQUESTED: ['OFFERED', 'EXPIRED'],
  OFFERED: ['OFFERED', 'ACCEPTED', 'EXPIRED'],
  ACCEPTED: [],
  EXPIRED: [],
};

const SUBSCRIPTION_TRANSITIONS: Record<SubscriptionState, SubscriptionState[]> = {
  PENDING: ['ACTIVE', 'CANCELLED'],
  ACTIVE: ['EXPIRED', 'CANCELLED', 'ACTIVE'],
  EXPIRED: ['ACTIVE', 'CANCELLED'],
  CANCELLED: [],
};

export function canTransitionOrder(from: OrderState, to: OrderState): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

export function getAllowedNextOrderStates(from: OrderState): OrderState[] {
  return ORDER_TRANSITIONS[from];
}

export function canTransitionPayment(from: PaymentState, to: PaymentState): boolean {
  return PAYMENT_TRANSITIONS[from].includes(to);
}

export function canTransitionQuote(from: QuoteState, to: QuoteState): boolean {
  return QUOTE_TRANSITIONS[from].includes(to);
}

export function canTransitionSubscription(from: SubscriptionState, to: SubscriptionState): boolean {
  return SUBSCRIPTION_TRANSITIONS[from].includes(to);
}

/**
 * Method-aware payment reference normalization matching SQL `msit_normalize_payment_reference`.
 * MFS rails (bKash, Nagad, Upay, Rocket) strip spaces, hyphens, and punctuation so formatting
 * variations cannot bypass duplicate detection. QR/Bank references preserve canonical hyphens.
 */
export function normalizePaymentReference(raw: string, methodId?: PaymentMethodId): string {
  const upper = raw.trim().toUpperCase();
  if (methodId && ['bkash', 'nagad', 'upay', 'rocket'].includes(methodId)) {
    return upper.replace(/[^A-Z0-9]/g, '');
  }
  return upper.replace(/[^A-Z0-9-]/g, '');
}

export function evaluateAmountMismatch(submittedMinor: number, expectedMinor: number): {
  hasMismatch: boolean;
  mismatchType: 'UNDERPAYMENT' | 'OVERPAYMENT' | 'EXACT';
} {
  if (submittedMinor < expectedMinor) {
    return { hasMismatch: true, mismatchType: 'UNDERPAYMENT' };
  }
  if (submittedMinor > expectedMinor) {
    return { hasMismatch: true, mismatchType: 'OVERPAYMENT' };
  }
  return { hasMismatch: false, mismatchType: 'EXACT' };
}

/**
 * Deterministic ledger reconciliation matching PostgreSQL append-only verified_ledger_entries.
 */
export function reconcileLedgerTotals(
  entries: Pick<LedgerEntryRecord, 'entry_type' | 'amount_minor'>[],
  totalPayableMinor: number,
): {
  grossVerifiedMinor: number;
  refundedTotalMinor: number;
  netVerifiedPaidMinor: number;
  balanceDueMinor: number;
  overpaymentMinor: number;
} {
  let grossVerifiedMinor = 0;
  let refundedTotalMinor = 0;
  for (const e of entries) {
    if (e.entry_type === 'CREDIT_VERIFIED') {
      grossVerifiedMinor += Math.max(0, Math.trunc(e.amount_minor));
    } else if (e.entry_type === 'DEBIT_REFUND') {
      refundedTotalMinor += Math.max(0, Math.trunc(e.amount_minor));
    }
  }
  const netVerifiedPaidMinor = Math.max(0, grossVerifiedMinor - refundedTotalMinor);
  const balanceDueMinor = Math.max(0, totalPayableMinor - netVerifiedPaidMinor);
  const overpaymentMinor = Math.max(0, netVerifiedPaidMinor - totalPayableMinor);
  return {
    grossVerifiedMinor,
    refundedTotalMinor,
    netVerifiedPaidMinor,
    balanceDueMinor,
    overpaymentMinor,
  };
}
