export interface QaChecklistItem {
  key: string;
  label_en: string;
  label_bn: string;
}

export const FOUNDER_DELIVERY_QA_ITEMS: readonly QaChecklistItem[] = [
  {
    key: 'scope_matches_purchased_items',
    label_en: 'Delivered scope matches the purchased items and brief only',
    label_bn: 'ডেলিভার করা কাজ ক্রয়কৃত আইটেম ও ব্রিফের সাথে সম্পূর্ণ সামঞ্জস্যপূর্ণ',
  },
  {
    key: 'deliverable_inspected',
    label_en: 'Deliverable file was opened, inspected, and version-labeled accurately',
    label_bn: 'ডেলিভারি ফাইল খুলে যাচাই করা হয়েছে এবং সঠিক ভার্সন লেবেল দেওয়া হয়েছে',
  },
  {
    key: 'no_customer_credentials_collected',
    label_en: 'No customer passwords or unapproved credentials are stored in deliverables',
    label_bn: 'ডেলিভারিতে গ্রাহকের কোনো পাসওয়ার্ড বা অননুমোদিত ক্রেডেনশিয়াল সংরক্ষিত নেই',
  },
  {
    key: 'customer_notes_accurate',
    label_en: 'Customer-facing release notes contain no unsupported claims',
    label_bn: 'গ্রাহকের জন্য লিখিত নোটে কোনো অপ্রমাণিত দাবি নেই',
  },
  {
    key: 'financial_guard_verified',
    label_en: 'Order payment verification and balance eligibility confirmed',
    label_bn: 'অর্ডারের পেমেন্ট যাচাই ও ব্যালেন্স যোগ্যতা নিশ্চিত করা হয়েছে',
  },
] as const;

export type FounderQaCheckState = Record<string, boolean>;

export function createInitialQaState(): FounderQaCheckState {
  const state: FounderQaCheckState = {};
  for (const item of FOUNDER_DELIVERY_QA_ITEMS) {
    state[item.key] = false;
  }
  return state;
}

export function allQaItemsConfirmed(state: FounderQaCheckState): boolean {
  return FOUNDER_DELIVERY_QA_ITEMS.every((item) => state[item.key] === true);
}
