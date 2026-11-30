import type { OrderState, PaymentState, QuoteState, SubscriptionState } from './types';

const ORDER_TRANSITIONS: Record<OrderState, OrderState[]> = {
  DRAFT: ['AWAITING_PAYMENT', 'CANCELLED'],
  AWAITING_PAYMENT: ['PAYMENT_REVIEW', 'CANCELLED'],
  PAYMENT_REVIEW: ['CONFIRMED', 'AWAITING_PAYMENT', 'CANCELLED'],
  CONFIRMED: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['CLIENT_REVIEW', 'CANCELLED'],
  CLIENT_REVIEW: ['REVISION_REQUESTED', 'COMPLETED'],
  REVISION_REQUESTED: ['IN_PROGRESS'],
  COMPLETED: [],
  CANCELLED: [],
};

const PAYMENT_TRANSITIONS: Record<PaymentState, PaymentState[]> = {
  SUBMITTED: ['UNDER_REVIEW', 'VERIFIED', 'REJECTED'],
  UNDER_REVIEW: ['VERIFIED', 'REJECTED'],
  VERIFIED: ['REFUNDED'],
  REJECTED: [],
  REFUNDED: [],
};

const QUOTE_TRANSITIONS: Record<QuoteState, QuoteState[]> = {
  REQUESTED: ['OFFERED', 'EXPIRED'],
  OFFERED: ['ACCEPTED', 'EXPIRED'],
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

export function normalizePaymentReference(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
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
