import type { ResultEnvelope } from '../domain/types';
import type { IRepository } from './repository';

function failNotConfigured<T>(): Promise<ResultEnvelope<T>> {
  return Promise.resolve({
    data: null,
    error: {
      code: 'NOT_CONFIGURED',
      message: 'Production backend adapter is not configured. Enable demo preview mode or connect backend services.',
      messageBn: 'প্রোডাকশন ব্যাকএন্ড সংযুক্ত নয়। অনুগ্রহ করে ডেমো প্রিভিউ মোড ব্যবহার করুন অথবা ব্যাকএন্ড সংযোগ করুন।',
    },
    request_id: `req_unconfigured_${Date.now()}`,
  });
}

/**
 * Fail-closed production stub.
 * Guarantees production build never silently falls back to mock data.
 */
export const realRepository: IRepository = {
  mode: 'PRODUCTION_REAL',
  listCatalog: () => failNotConfigured(),
  listDemoRates: () => failNotConfigured(),
  getServiceBySlug: () => failNotConfigured(),
  searchCatalog: () => failNotConfigured(),
  getSession: () => failNotConfigured(),
  demoSignIn: () => failNotConfigured(),
  signOut: () => failNotConfigured(),
  getBusinessProfile: () => failNotConfigured(),
  updateBusinessProfile: () => failNotConfigured(),
  listProducts: () => failNotConfigured(),
  saveProduct: () => failNotConfigured(),
  deleteProduct: () => failNotConfigured(),
  listAssets: () => failNotConfigured(),
  saveAssetMetadata: () => failNotConfigured(),
  calculatePreview: () => failNotConfigured(),
  listPaymentMethods: () => failNotConfigured(),
  requestQuote: () => failNotConfigured(),
  listQuotes: () => failNotConfigured(),
  acceptQuote: () => failNotConfigured(),
  createOrder: () => failNotConfigured(),
  submitPayment: () => failNotConfigured(),
  listOrders: () => failNotConfigured(),
  getOrder: () => failNotConfigured(),
  submitDeliveryFeedback: () => failNotConfigured(),
  requestDownloadUrl: () => failNotConfigured(),
  listSubscriptions: () => failNotConfigured(),
  requestSubscriptionRenewal: () => failNotConfigured(),
  listNotifications: () => failNotConfigured(),
  markNotificationRead: () => failNotConfigured(),
  listSupportThreads: () => failNotConfigured(),
  createSupportThread: () => failNotConfigured(),
  replySupportThread: () => failNotConfigured(),
  getContentSettings: () => failNotConfigured(),
  adminListQueues: () => failNotConfigured(),
  adminApproveDemoPayment: () => failNotConfigured(),
  adminRejectDemoPayment: () => failNotConfigured(),
  adminUpdateOrderState: () => failNotConfigured(),
  adminPublishDemoDelivery: () => failNotConfigured(),
  adminActivateDemoPlan: () => failNotConfigured(),
  adminSaveContent: () => failNotConfigured(),
  adminTogglePaymentMethod: () => failNotConfigured(),
  adminReplySupportThread: () => failNotConfigured(),
  adminOfferQuote: () => failNotConfigured(),
};
