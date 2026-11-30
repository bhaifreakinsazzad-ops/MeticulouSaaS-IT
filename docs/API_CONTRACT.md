# Typed API & Repository Contract (`IRepository`)

All endpoints return `ResultEnvelope<T>`:

```ts
export interface ResultEnvelope<T> {
  data: T | null;
  error: ApiError | null;
  request_id: string;
}
```

## Canonical Error Codes
`UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `VALIDATION`, `RATE_NOT_APPROVED`, `PRICE_CHANGED`, `INCOMPATIBLE_ADDON`, `DUPLICATE_REFERENCE`, `INVALID_TRANSITION`, `OFFLINE`, `NOT_CONFIGURED`, `CONFLICT`.

## Core Service Endpoints Mapped to `IRepository`
- **Catalog & Search**: `listCatalog()`, `listDemoRates()`, `getServiceBySlug(slug)`, `searchCatalog(query, deptId?)`
- **Auth**: `getSession()`, `demoSignIn(type)`, `signOut()`
- **Workspace (Tenant-Scoped)**: `getBusinessProfile()`, `updateBusinessProfile()`, `listProducts()`, `saveProduct()`, `deleteProduct()`, `listAssets()`, `saveAssetMetadata()`
- **Commerce**: `calculatePreview(items)`, `listPaymentMethods()`, `requestQuote()`, `listQuotes()`, `acceptQuote(id)`, `createOrder(input)`, `submitPayment(input)`, `listOrders()`, `getOrder(id)`
- **Fulfillment & Support**: `submitDeliveryFeedback()`, `requestDownloadUrl()`, `listSubscriptions()`, `requestSubscriptionRenewal()`, `listNotifications()`, `markNotificationRead()`, `listSupportThreads()`, `createSupportThread()`, `replySupportThread()`
- **Founder Admin (`FOUNDER_ADMIN`)**: `adminListQueues()`, `adminApproveDemoPayment()`, `adminRejectDemoPayment()`, `adminUpdateOrderState()`, `adminPublishDemoDelivery()`, `adminActivateDemoPlan()`, `adminSaveContent()`, `adminTogglePaymentMethod()`, `adminReplySupportThread()`, `adminOfferQuote()`

## State Machines (`src/domain/stateMachines.ts`)
- **Order**: `DRAFT -> AWAITING_PAYMENT -> PAYMENT_REVIEW -> CONFIRMED -> IN_PROGRESS -> CLIENT_REVIEW <-> REVISION_REQUESTED -> COMPLETED` (plus bounded `CANCELLED` transitions). `CLIENT_REVIEW -> COMPLETED` requires zero balance due (`balance_due_minor === 0`).
- **Payment**: `SUBMITTED -> UNDER_REVIEW -> VERIFIED | REJECTED`; `VERIFIED -> REFUNDED`. Double verification blocked with `INVALID_TRANSITION`.
- **Quote**: `REQUESTED -> OFFERED -> ACCEPTED | EXPIRED`.
- **Subscription**: `PENDING -> ACTIVE <-> EXPIRED | CANCELLED`.
