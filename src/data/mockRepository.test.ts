import test from 'node:test';
import assert from 'node:assert/strict';
import { MockRepository } from './mockRepository';

test('MockRepository enforces guest -> customer -> payment -> founder verify -> single receipt & cross-account isolation', async () => {
  const repo = new MockRepository(() => true);

  // Guest cannot access admin or create order
  const adminBlocked = await repo.adminListQueues();
  assert.equal(adminBlocked.error?.code, 'FORBIDDEN');

  const guestOrderBlocked = await repo.createOrder({
    items: [
      {
        item_id: '1',
        rate_id: 'DEMO-APPROVED-LAUNCHSITE',
        parent_id: 'W03',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'demo-fixture-v1',
        snapshot_unit_price_minor: 149900,
      },
    ],
    brief_summary: 'Guest attempt',
    policy_accepted: true,
    policy_version: 'MSIT-POLICY-DEMO-v1',
  });
  assert.equal(guestOrderBlocked.error?.code, 'UNAUTHENTICATED');

  // Sign in as Customer 1
  await repo.demoSignIn('CUSTOMER');

  // Customer cannot access admin or mutate rates
  const custAdminBlocked = await repo.adminListQueues();
  assert.equal(custAdminBlocked.error?.code, 'FORBIDDEN');
  const custRateBlocked = await repo.adminUpdateRateDraft({
    rate_id: 'W03-LAUNCHSITE',
    price_minor: 100,
    active: true,
    source_release_status: 'APPROVED',
  });
  assert.equal(custRateBlocked.error?.code, 'FORBIDDEN');

  // Customer creates order using test-only approved LaunchSite fixture
  const orderRes = await repo.createOrder({
    items: [
      {
        item_id: '1',
        rate_id: 'DEMO-APPROVED-LAUNCHSITE',
        parent_id: 'W03',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'demo-fixture-v1',
        snapshot_unit_price_minor: 149900,
      },
    ],
    brief_summary: 'LaunchSite test order',
    policy_accepted: true,
    policy_version: 'MSIT-POLICY-DEMO-v1',
    idempotency_key: 'ord-idem-1',
  });
  assert.equal(orderRes.error, null);
  const orderId = orderRes.data!.id;
  assert.equal(orderRes.data!.state, 'AWAITING_PAYMENT');

  // Idempotency replay returns identical order; payload mismatch returns CONFLICT (CIO-003)
  const orderReplay = await repo.createOrder({
    items: [
      {
        item_id: '1',
        rate_id: 'DEMO-APPROVED-LAUNCHSITE',
        parent_id: 'W03',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'demo-fixture-v1',
        snapshot_unit_price_minor: 149900,
      },
    ],
    brief_summary: 'LaunchSite test order',
    policy_accepted: true,
    policy_version: 'MSIT-POLICY-DEMO-v1',
    idempotency_key: 'ord-idem-1',
  });
  assert.equal(orderReplay.error, null);
  assert.equal(orderReplay.data!.id, orderId);

  const orderConflict = await repo.createOrder({
    items: [
      {
        item_id: '1',
        rate_id: 'DEMO-APPROVED-LAUNCHSITE',
        parent_id: 'W03',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'demo-fixture-v1',
        snapshot_unit_price_minor: 149900,
      },
    ],
    brief_summary: 'DIFFERENT BRIEF SAME KEY',
    policy_accepted: true,
    policy_version: 'MSIT-POLICY-DEMO-v1',
    idempotency_key: 'ord-idem-1',
  });
  assert.equal(orderConflict.error?.code, 'CONFLICT');

  // Submit manual partial payment (underpayment flagged) — MFS method strips hyphens/spaces (CIO-004)
  const pay1 = await repo.submitPayment({
    order_id: orderId,
    method_id: 'bkash',
    reference_raw: 'test-ref-4099',
    submitted_amount_minor: 100000,
    idempotency_key: 'idem-4099',
  });
  assert.equal(pay1.error, null);
  assert.equal(pay1.data!.status, 'SUBMITTED');
  assert.equal(pay1.data!.amount_mismatch_warning, true);
  assert.equal(pay1.data!.mismatch_type, 'UNDERPAYMENT');
  assert.equal(pay1.data!.reference_normalized, 'TESTREF4099');

  // Verify no receipt yet before admin approval
  const beforeDetail = await repo.getOrder(orderId);
  assert.equal(beforeDetail.data!.receipts.length, 0);

  // Customer 2 cannot read Customer 1 order
  await repo.demoSignIn('CUSTOMER_SECOND');
  const crossRead = await repo.getOrder(orderId);
  assert.equal(crossRead.error?.code, 'FORBIDDEN');

  // Founder Admin verifies partial payment -> balance remains 49900, order stays AWAITING_PAYMENT
  await repo.demoSignIn('FOUNDER_ADMIN');
  const verifyPartial = await repo.adminApprovePayment(pay1.data!.id, 100000, 'Verified partial payment 1', 'verify-idem-1');
  assert.equal(verifyPartial.error, null);
  assert.equal(verifyPartial.data!.order.state, 'AWAITING_PAYMENT');
  assert.equal(verifyPartial.data!.order.balance_due_minor, 49900);
  assert.equal(verifyPartial.data!.receipt.watermark, 'DEMO_NON_LEGAL_RECEIPT');

  // Unpaid order cannot be manually forced to CONFIRMED or COMPLETED (CIO-009)
  const unpaidConfirm = await repo.adminUpdateOrderState(orderId, 'CONFIRMED', 'Attempt premature confirm');
  assert.equal(unpaidConfirm.error?.code, 'INVALID_TRANSITION');

  // Second verification attempt with different key blocked (CONFLICT), same key replays cleanly
  const verifyReplay = await repo.adminApprovePayment(pay1.data!.id, 100000, 'Verified partial payment 1', 'verify-idem-1');
  assert.equal(verifyReplay.error, null);
  assert.equal(verifyReplay.data!.receipt.id, verifyPartial.data!.receipt.id);

  const verifyDuplicate = await repo.adminApprovePayment(pay1.data!.id, 100000, 'Duplicate click', 'verify-idem-2');
  assert.equal(verifyDuplicate.error?.code, 'CONFLICT');

  // Customer 1 pays remaining balance -> cross-format duplicate reference rejected (CIO-004)
  await repo.demoSignIn('CUSTOMER');
  const dupRef = await repo.submitPayment({
    order_id: orderId,
    method_id: 'bkash',
    reference_raw: '  TEST REF 4099 ',
    submitted_amount_minor: 49900,
    idempotency_key: 'idem-dup-ref',
  });
  assert.equal(dupRef.error?.code, 'DUPLICATE_REFERENCE');

  // Valid second reference completes payment
  const pay2 = await repo.submitPayment({
    order_id: orderId,
    method_id: 'bkash',
    reference_raw: 'test-ref-4100',
    submitted_amount_minor: 49900,
    idempotency_key: 'idem-4100',
  });
  assert.equal(pay2.error, null);

  await repo.demoSignIn('FOUNDER_ADMIN');
  const verifyFinal = await repo.adminApprovePayment(pay2.data!.id, 49900, 'Verified final balance');
  assert.equal(verifyFinal.error, null);
  assert.equal(verifyFinal.data!.order.state, 'CONFIRMED');
  assert.equal(verifyFinal.data!.order.balance_due_minor, 0);

  // Partial refund transitions payment to PARTIALLY_REFUNDED without auto-cancelling order (CIO-005)
  const partialRefund = await repo.adminRefundPayment(pay2.data!.id, 20000, 'Partial adjustment', 'RF-100', 'refund-idem-1');
  assert.equal(partialRefund.error, null);
  assert.equal(partialRefund.data!.payment.status, 'PARTIALLY_REFUNDED');
  assert.equal(partialRefund.data!.payment.refunded_amount_minor, 20000);
  assert.equal(partialRefund.data!.order.balance_due_minor, 20000);
  assert.equal(partialRefund.data!.order.refunded_total_minor, 20000);
  assert.equal(partialRefund.data!.order.state, 'AWAITING_PAYMENT');

  // Over-refund exceeding remaining refundable amount is rejected
  const overRefund = await repo.adminRefundPayment(pay2.data!.id, 30000, 'Too much');
  assert.equal(overRefund.error?.code, 'VALIDATION');

  // Remaining refund brings payment to REFUNDED
  const finalRefund = await repo.adminRefundPayment(pay2.data!.id, 29900, 'Remainder refund', 'RF-101');
  assert.equal(finalRefund.error, null);
  assert.equal(finalRefund.data!.payment.status, 'REFUNDED');
  assert.equal(finalRefund.data!.order.balance_due_minor, 49900);

  // CIO-004: Refunded verified reference remains permanently locked against reuse!
  await repo.demoSignIn('CUSTOMER');
  const reuseAfterRefund = await repo.submitPayment({
    order_id: orderId,
    method_id: 'bkash',
    reference_raw: 'TEST REF 4100',
    submitted_amount_minor: 49900,
    idempotency_key: 'idem-reuse-after-refund',
  });
  assert.equal(reuseAfterRefund.error?.code, 'DUPLICATE_REFERENCE');

  // Truthful metrics separate gross verified receipts, recorded refunds, and net verified receipts
  await repo.demoSignIn('FOUNDER_ADMIN');
  const queues = await repo.adminListQueues();
  assert.equal(queues.error, null);
  assert.ok(queues.data!.metrics.verified_revenue_minor >= 149900);
  assert.ok(queues.data!.metrics.refunded_total_minor >= 49900);
  assert.equal(
    queues.data!.metrics.net_verified_revenue_minor,
    queues.data!.metrics.verified_revenue_minor - queues.data!.metrics.refunded_total_minor,
  );

  // Customer 1 sees notifications
  await repo.demoSignIn('CUSTOMER');
  const notifs = await repo.listNotifications();
  assert.ok(notifs.data!.some((n) => n.target_route.includes(orderId)));
});

test('MockRepository enforces quote consent/versioning, paid subscription renewal cycles, superseded deliveries, monotonic price versions, and payment receiver gate', async () => {
  const repo = new MockRepository(() => true);
  await repo.demoSignIn('CUSTOMER');

  // Quote lifecycle with mandatory consent & offer_version verification (CIO-006)
  const qtRes = await repo.requestQuote(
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
    ],
    'Custom SaaS quote test brief',
  );
  assert.equal(qtRes.error, null);

  await repo.demoSignIn('FOUNDER_ADMIN');
  const offerRes = await repo.adminOfferQuote(qtRes.data!.id, 350000, 'Approved scoped offer', 7);
  assert.equal(offerRes.error, null);
  assert.equal(offerRes.data!.state, 'OFFERED');
  assert.equal(offerRes.data!.offer_version, 1);

  await repo.demoSignIn('CUSTOMER');
  // Reject without policy consent
  const noConsent = await repo.acceptQuote(qtRes.data!.id, {
    policy_accepted: false,
    policy_version: 'MSIT-POLICY-DEMO-v1',
  });
  assert.equal(noConsent.error?.code, 'VALIDATION');

  // Reject stale offer version
  const staleVersion = await repo.acceptQuote(qtRes.data!.id, {
    policy_accepted: true,
    policy_version: 'MSIT-POLICY-DEMO-v1',
    expected_offer_version: 99,
  });
  assert.equal(staleVersion.error?.code, 'PRICE_CHANGED');

  // Accept with valid consent & version
  const acceptedOrder = await repo.acceptQuote(qtRes.data!.id, {
    policy_accepted: true,
    policy_version: 'MSIT-POLICY-DEMO-v1',
    expected_offer_version: 1,
    expected_amount_minor: 350000,
    idempotency_key: 'qt-accept-1',
  });
  assert.equal(acceptedOrder.error, null);
  assert.equal(acceptedOrder.data!.total_payable_minor, 350000);

  // Subscription cannot be activated before payment verification (CIO-007)
  const subOrder = await repo.createOrder({
    items: [
      {
        item_id: '1',
        rate_id: 'DEMO-APPROVED-P06-HOST',
        parent_id: 'P06',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'demo-fixture-v1',
        snapshot_unit_price_minor: 9900,
      },
    ],
    brief_summary: 'Monthly hosting test order',
    policy_accepted: true,
    policy_version: 'MSIT-POLICY-DEMO-v1',
  });
  assert.equal(subOrder.error, null);

  const subs = await repo.listSubscriptions();
  const linkedSub = subs.data!.find((s) => s.linked_order_id === subOrder.data!.id);
  assert.ok(linkedSub);

  await repo.demoSignIn('FOUNDER_ADMIN');
  const prematureActivate = await repo.adminActivatePlan(linkedSub!.id);
  assert.equal(prematureActivate.error?.code, 'CONFLICT');

  // Pay initial subscription order & verify
  await repo.adminUpdateOrderState(acceptedOrder.data!.id, 'CANCELLED', 'Cancelled before payment for cleanup');
  await repo.demoSignIn('CUSTOMER');
  const paySub = await repo.submitPayment({
    order_id: subOrder.data!.id,
    method_id: 'bkash',
    reference_raw: 'sub-ref-9900',
    submitted_amount_minor: 9900,
    idempotency_key: 'idem-sub-9900',
  });
  await repo.demoSignIn('FOUNDER_ADMIN');
  await repo.adminApprovePayment(paySub.data!.id, 9900, 'Verified hosting payment');

  // Activate cycle #1 cleanly
  const activated1 = await repo.adminActivatePlan(linkedSub!.id);
  assert.equal(activated1.error, null);
  assert.equal(activated1.data!.status, 'ACTIVE');

  // CIO-007: Cannot re-activate/extend infinitely on the already-consumed initial cycle!
  const infiniteReuseBlocked = await repo.adminActivatePlan(linkedSub!.id);
  assert.equal(infiniteReuseBlocked.error?.code, 'CONFLICT');

  // Customer requests renewal -> requires explicit policy consent (C7)
  await repo.demoSignIn('CUSTOMER');
  const renewNoConsent = await repo.requestSubscriptionRenewal(linkedSub!.id, {
    policy_accepted: false,
    policy_version: 'MSIT-POLICY-DEMO-v1',
  });
  assert.equal(renewNoConsent.error?.code, 'VALIDATION');

  const renewReq = await repo.requestSubscriptionRenewal(linkedSub!.id, {
    policy_accepted: true,
    policy_version: 'MSIT-POLICY-DEMO-v1',
    idempotency_key: 'renew-req-idem-1',
  });
  assert.equal(renewReq.error, null);
  assert.ok(renewReq.data!.pending_renewal_order_id);
  const renewalOrderId = renewReq.data!.pending_renewal_order_id!;

  // Founder cannot activate cycle #2 before renewal order payment is verified!
  await repo.demoSignIn('FOUNDER_ADMIN');
  const unpaidRenewalActivate = await repo.adminActivatePlan(linkedSub!.id);
  assert.equal(unpaidRenewalActivate.error?.code, 'CONFLICT');

  // Pay renewal order & verify -> now cycle #2 activation succeeds
  await repo.demoSignIn('CUSTOMER');
  const payRenewal = await repo.submitPayment({
    order_id: renewalOrderId,
    method_id: 'bkash',
    reference_raw: 'sub-renew-9901',
    submitted_amount_minor: 9900,
    idempotency_key: 'idem-renew-9901',
  });
  await repo.demoSignIn('FOUNDER_ADMIN');
  await repo.adminApprovePayment(payRenewal.data!.id, 9900, 'Verified renewal payment');
  const activated2 = await repo.adminActivatePlan(linkedSub!.id);
  assert.equal(activated2.error, null);
  assert.equal(activated2.data!.renewal_requested, false);
  assert.equal(activated2.data!.cycles?.length, 2);

  // Bounded delivery revisions & delivery superseding (CIO-009)
  await repo.adminUpdateOrderState(subOrder.data!.id, 'IN_PROGRESS', 'Started hosting setup');
  const del1 = await repo.adminPublishDelivery(subOrder.data!.id, 'v1.0', null, 'hosting-credentials.pdf', 'Initial staging delivery');
  assert.equal(del1.error, null);
  const del1b = await repo.adminPublishDelivery(subOrder.data!.id, 'v1.0.1', null, 'hosting-credentials-fix.pdf', 'Superseded initial delivery');
  assert.equal(del1b.error, null);

  await repo.demoSignIn('CUSTOMER');
  // Superseded delivery del1 cannot receive feedback
  const supersededBlocked = await repo.submitDeliveryFeedback(subOrder.data!.id, del1.data!.id, 'APPROVED', 'Old version');
  assert.equal(supersededBlocked.error?.code, 'CONFLICT');

  // Active delivery del1b accepts 1st revision; 2nd revision exceeds allowance (1)
  const rev1 = await repo.submitDeliveryFeedback(subOrder.data!.id, del1b.data!.id, 'REVISION_REQUESTED', 'Please adjust DNS TTL.');
  assert.equal(rev1.error, null);
  assert.equal(rev1.data!.revisions_used, 1);

  await repo.demoSignIn('FOUNDER_ADMIN');
  const del2 = await repo.adminPublishDelivery(subOrder.data!.id, 'v1.1', null, 'hosting-credentials-v2.pdf', 'Adjusted TTL');
  const revisedDeliveryOrder = await repo.getOrder(subOrder.data!.id);
  assert.equal(revisedDeliveryOrder.data!.order.deliveries.find((delivery) => delivery.id === del1b.data!.id)?.superseded, true);
  await repo.demoSignIn('CUSTOMER');
  const rev2Blocked = await repo.submitDeliveryFeedback(subOrder.data!.id, del2.data!.id, 'REVISION_REQUESTED', 'Another change.');
  assert.equal(rev2Blocked.error?.code, 'CONFLICT');

  // C7: Partial refund on paid renewal order flags ACTIVE subscription for UNDERFUNDED_REVIEW -> founder reconciles
  await repo.demoSignIn('FOUNDER_ADMIN');
  const subRefund = await repo.adminRefundPayment(payRenewal.data!.id, 4000, 'Partial renewal refund', 'RF-SUB-1');
  assert.equal(subRefund.error, null);
  const queuesAfterRefund = await repo.adminListQueues();
  const underfunded = queuesAfterRefund.data!.subscriptions.find((s) => s.id === linkedSub!.id);
  assert.equal(underfunded?.entitlement_status, 'UNDERFUNDED_REVIEW');

  const excRes = await repo.adminReconcileSubscriptionEntitlement(
    linkedSub!.id,
    'APPROVE_EXCEPTION',
    'Grace period granted while balance is re-settled',
  );
  assert.equal(excRes.error, null);
  assert.equal(excRes.data!.entitlement_status, 'EXCEPTION_APPROVED');

  const cancelSubRes = await repo.adminReconcileSubscriptionEntitlement(
    linkedSub!.id,
    'CANCEL_SUBSCRIPTION',
    'Terminated after refund settlement',
  );
  assert.equal(cancelSubRes.error, null);
  assert.equal(cancelSubRes.data!.status, 'CANCELLED');
  assert.equal(cancelSubRes.data!.entitlement_status, 'CANCELLED');

  const restoreCancelled = await repo.adminReconcileSubscriptionEntitlement(
    linkedSub!.id,
    'RESTORE_ACTIVE',
    'Should not allow restoring cancelled subscription',
  );
  assert.equal(restoreCancelled.error?.code, 'INVALID_TRANSITION');

  // Monotonic price_version generation within same millisecond (CIO-010) & mandatory OCC
  const preDrafts = await repo.adminListRateDrafts();
  const demoDraft = preDrafts.data!.find((r) => r.id === 'DEMO-APPROVED-LAUNCHSITE')!;
  const missingOcc = await repo.adminUpdateRateDraft({
    rate_id: 'DEMO-APPROVED-LAUNCHSITE',
    price_minor: 150000,
    active: true,
    source_release_status: 'APPROVED',
  });
  assert.equal(missingOcc.error?.code, 'VALIDATION');

  const u1 = await repo.adminUpdateRateDraft({
    rate_id: 'DEMO-APPROVED-LAUNCHSITE',
    price_minor: 150000,
    active: true,
    source_release_status: 'APPROVED',
    expected_price_version: demoDraft.price_version,
  });
  const u2 = await repo.adminUpdateRateDraft({
    rate_id: 'DEMO-APPROVED-LAUNCHSITE',
    price_minor: 155000,
    active: true,
    source_release_status: 'APPROVED',
    expected_price_version: u1.data!.price_version,
  });
  assert.equal(u1.error, null);
  assert.equal(u2.error, null);
  assert.notEqual(u1.data!.price_version, u2.data!.price_version);

  // Founder draft catalog listing & isolation (AG4-004)
  const draftsRes = await repo.adminListCatalogDrafts();
  assert.equal(draftsRes.error, null);
  assert.ok(draftsRes.data!.length > 0);
  const foundDraft = draftsRes.data!.find((r) => r.id === 'DEMO-APPROVED-LAUNCHSITE');
  assert.equal(foundDraft?.price_minor, 155000);

  // Customer cannot list draft rates
  await repo.demoSignIn('CUSTOMER');
  const custDrafts = await repo.adminListCatalogDrafts();
  assert.equal(custDrafts.error?.code, 'FORBIDDEN');
  await repo.demoSignIn('FOUNDER_ADMIN');

  // Payment receiver configuration gate & provider format validation (CIO-012 / C7)
  const badReceiver = await repo.adminConfigurePaymentMethod({
    method_id: 'rocket',
    account_type: 'MERCHANT',
    destination_account: '1234',
    account_hint_en: 'Rocket hint',
    account_hint_bn: 'রকেট নির্দেশনা',
    instructions_en: 'Send exact BDT amount.',
    instructions_bn: 'সঠিক টাকা পাঠান।',
    founder_terms_confirmed: true,
    enabled: true,
  });
  assert.equal(badReceiver.error?.code, 'VALIDATION');

  const enableWithoutTerms = await repo.adminConfigurePaymentMethod({
    method_id: 'rocket',
    account_type: 'MERCHANT',
    destination_account: 'DEMO-ROCKET-001',
    account_hint_en: 'Rocket hint',
    account_hint_bn: 'রকেট নির্দেশনা',
    instructions_en: 'Send exact BDT amount.',
    instructions_bn: 'সঠিক টাকা পাঠান।',
    founder_terms_confirmed: false,
    enabled: true,
  });
  assert.equal(enableWithoutTerms.error?.code, 'VALIDATION');

  const enableWithTerms = await repo.adminConfigurePaymentMethod({
    method_id: 'rocket',
    account_type: 'MERCHANT',
    destination_account: 'DEMO-ROCKET-001',
    account_hint_en: 'Rocket hint',
    account_hint_bn: 'রকেট নির্দেশনা',
    instructions_en: 'Send exact BDT amount and submit TrxID.',
    instructions_bn: 'সঠিক টাকা পাঠান এবং TrxID জমা দিন।',
    founder_terms_confirmed: true,
    enabled: true,
  });
  assert.equal(enableWithTerms.error, null);
  assert.equal(enableWithTerms.data!.enabled, true);

  // Admin QR upload & format validation
  const badQrUpload = await repo.adminUploadPaymentReceiverQr('bkash', new File(['bad'], 'exploit.svg', { type: 'image/svg+xml' }));
  assert.equal(badQrUpload.error?.code, 'VALIDATION');

  const pdfQrUpload = await repo.adminUploadPaymentReceiverQr('bkash', new File(['%PDF-1.4'], 'invoice.pdf', { type: 'application/pdf' }));
  assert.equal(pdfQrUpload.error?.code, 'VALIDATION');

  await repo.demoSignIn('CUSTOMER');
  const custQrUpload = await repo.adminUploadPaymentReceiverQr('bkash', new File(['png'], 'cust-qr.png', { type: 'image/png' }));
  assert.equal(custQrUpload.error?.code, 'FORBIDDEN');
  await repo.demoSignIn('FOUNDER_ADMIN');

  const fakePngUpload = await repo.adminUploadPaymentReceiverQr('bkash', new File(['not a real png'], 'fake.png', { type: 'image/png' }));
  assert.equal(fakePngUpload.error?.code, 'VALIDATION');

  const validPngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  const goodQrUpload = await repo.adminUploadPaymentReceiverQr('bkash', new File([validPngBytes], 'bkash-qr.png', { type: 'image/png' }));
  assert.equal(goodQrUpload.error, null);
  assert.ok(goodQrUpload.data!.object_key.startsWith('payment-qr/bkash-'));

  await repo.demoSignIn('CUSTOMER');
  const instructions = await repo.getOrderPaymentInstructions(subOrder.data!.id);
  assert.equal(instructions.error, null);
  assert.ok(instructions.data!.some((i) => i.id === 'rocket' && i.destination_account === 'DEMO-ROCKET-001'));

  // Offline mutation guard
  const offlineRepo = new MockRepository(() => false);
  await offlineRepo.demoSignIn('CUSTOMER');
  const offlineOrder = await offlineRepo.createOrder({
    items: [
      {
        item_id: '1',
        rate_id: 'DEMO-APPROVED-LAUNCHSITE',
        parent_id: 'W03',
        requested_qty: 1,
        addons: [],
        snapshot_price_version: 'demo-fixture-v1',
        snapshot_unit_price_minor: 149900,
      },
    ],
    brief_summary: 'Offline attempt',
    policy_accepted: true,
    policy_version: 'MSIT-POLICY-DEMO-v1',
  });
  assert.equal(offlineOrder.error?.code, 'OFFLINE');

  // §18.5 & §18.6: Founder rate drafts & private payment QR upload safeguards
  await repo.demoSignIn('CUSTOMER');
  const custDraftsBlocked = await repo.adminListRateDrafts();
  assert.equal(custDraftsBlocked.error?.code, 'FORBIDDEN');
  const fakePng = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], 'qr.png', { type: 'image/png' });
  const custQrBlocked = await repo.adminUploadPaymentQr('pathao_pay_qr', fakePng);
  assert.equal(custQrBlocked.error?.code, 'FORBIDDEN');

  await repo.demoSignIn('FOUNDER_ADMIN');
  const founderDrafts = await repo.adminListRateDrafts();
  assert.equal(founderDrafts.error, null);
  assert.ok((founderDrafts.data?.length ?? 0) >= 145);

  const badSvg = new File(['<svg></svg>'], 'evil.svg', { type: 'image/svg+xml' });
  const svgBlocked = await repo.adminUploadPaymentQr('pathao_pay_qr', badSvg);
  assert.equal(svgBlocked.error?.code, 'VALIDATION');

  const validQr = await repo.adminUploadPaymentQr('pathao_pay_qr', fakePng);
  assert.equal(validQr.error, null);
  assert.ok(validQr.data!.object_key.startsWith('payment-qr/pathao_pay_qr-'));

  // Governed public contact metadata validation & fail-closed gating (WP-10)
  const currentContent = await repo.getContentSettings();
  assert.equal(currentContent.data?.public_contact_enabled, false);

  const badWhatsapp = await repo.adminSaveContent({
    ...currentContent.data!,
    public_contact_enabled: true,
    public_contact_whatsapp_url: 'http://evil.example.com/phish',
  });
  assert.equal(badWhatsapp.error?.code, 'VALIDATION');

  const validContactSave = await repo.adminSaveContent({
    ...currentContent.data!,
    public_contact_enabled: false,
    public_contact_email: 'desk@example.com',
    public_contact_whatsapp_url: 'https://wa.me/8801000000000',
    public_contact_hours: 'Sun-Thu 10:00-18:00 Asia/Dhaka',
  });
  assert.equal(validContactSave.error, null);
  assert.equal(validContactSave.data?.public_contact_email, 'desk@example.com');
  assert.equal(validContactSave.data?.public_contact_whatsapp_url, 'https://wa.me/8801000000000');

  const founderDraftContent = await repo.adminGetContentSettings();
  assert.equal(founderDraftContent.error, null);
  assert.equal(founderDraftContent.data?.public_contact_enabled, false);
  assert.equal(founderDraftContent.data?.public_contact_email, 'desk@example.com');
  assert.equal(founderDraftContent.data?.public_contact_whatsapp_url, 'https://wa.me/8801000000000');

  // Even when founder is signed in, public getContentSettings returns masked null draft channels
  const founderPublicProjection = await repo.getContentSettings();
  assert.equal(founderPublicProjection.data?.public_contact_enabled, false);
  assert.equal(founderPublicProjection.data?.public_contact_email, null);
  assert.equal(founderPublicProjection.data?.public_contact_whatsapp_url, null);
  assert.equal(founderPublicProjection.data?.public_contact_hours, null);

  await repo.demoSignIn('CUSTOMER');
  const custAdminContentBlocked = await repo.adminGetContentSettings();
  assert.equal(custAdminContentBlocked.error?.code, 'FORBIDDEN');
  const guestViewDisabled = await repo.getContentSettings();
  assert.equal(guestViewDisabled.data?.public_contact_enabled, false);
  assert.equal(guestViewDisabled.data?.public_contact_email, null);
  assert.equal(guestViewDisabled.data?.public_contact_whatsapp_url, null);
  assert.equal(guestViewDisabled.data?.public_contact_hours, null);
});

test('MockRepository provisions persisted engagement requirements, blocks cross-tenant assets/SKUs, and preserves commercial_context across quote -> order', async () => {
  const repo = new MockRepository(() => true);

  // Customer 2 uploads a private asset
  await repo.demoSignIn('CUSTOMER_SECOND');
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const secondUpload = await repo.uploadBusinessAsset(
    new File([pngBytes], 'other-logo.png', { type: 'image/png' }),
    'LOGO',
  );
  assert.equal(secondUpload.error, null);
  const otherAssetId = secondUpload.data!.id;

  // Customer 1 creates a W03 order with structured commercial_context
  await repo.demoSignIn('CUSTOMER');
  const quoteRes = await repo.requestQuote(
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
    ],
    'Storefront custom launch brief with bilingual catalog.',
    {
      dept: 'W',
      service_id: 'W03',
      rate_id: 'W03-LAUNCHSITE',
      objective: 'LAUNCH_PRESENCE',
      complexity: 'STARTER',
      source_route: '/quotes/new',
    },
  );
  assert.equal(quoteRes.error, null);
  assert.equal(quoteRes.data?.commercial_context?.service_id, 'W03');

  await repo.demoSignIn('FOUNDER_ADMIN');
  await repo.adminOfferQuote(quoteRes.data!.id, 250000, 'Scoped storefront offer', 10);

  await repo.demoSignIn('CUSTOMER');
  const accepted = await repo.acceptQuote(quoteRes.data!.id, {
    policy_accepted: true,
    policy_version: 'MSIT-POLICY-DEMO-v1',
  });
  assert.equal(accepted.error, null);
  const ordId = accepted.data!.id;
  assert.equal(accepted.data?.commercial_context?.service_id, 'W03');
  assert.ok((accepted.data?.requirements?.length ?? 0) >= 3);

  const logoReq = accepted.data!.requirements!.find((r) => r.requirement_key === 'STOREFRONT_BRAND_LOGO')!;
  assert.ok(logoReq);

  // Cross-tenant asset binding MUST fail closed with FORBIDDEN
  const crossBind = await repo.submitEngagementRequirement({
    requirement_id: logoReq.id,
    submission_note: 'Attempting to bind Customer 2 asset ID',
    linked_asset_id: otherAssetId,
  });
  assert.equal(crossBind.error?.code, 'FORBIDDEN');

  // Owner asset + valid note transitions requirement to REVIEW_PENDING
  const ownAsset = await repo.uploadBusinessAsset(
    new File([pngBytes], 'c1-logo.png', { type: 'image/png' }),
    'LOGO',
  );
  assert.equal(ownAsset.error, null);

  const submittedReq = await repo.submitEngagementRequirement({
    requirement_id: logoReq.id,
    submission_note: 'Uploaded primary dark+light brand emblem.',
    linked_asset_id: ownAsset.data!.id,
  });
  assert.equal(submittedReq.error, null);
  assert.equal(submittedReq.data?.status, 'REVIEW_PENDING');
  assert.equal(submittedReq.data?.linked_asset_id, ownAsset.data!.id);

  // Customer cannot self-approve requirement
  const custReviewBlocked = await repo.adminReviewEngagementRequirement({
    requirement_id: logoReq.id,
    decision: 'APPROVED',
    review_note: 'Self-approve attempt',
  });
  assert.equal(custReviewBlocked.error?.code, 'FORBIDDEN');

  // Founder review rejects short rejection note and accepts detailed approval
  await repo.demoSignIn('FOUNDER_ADMIN');
  const shortReject = await repo.adminReviewEngagementRequirement({
    requirement_id: logoReq.id,
    decision: 'REJECTED',
    review_note: 'no',
  });
  assert.equal(shortReject.error?.code, 'VALIDATION');

  const approvedReq = await repo.adminReviewEngagementRequirement({
    requirement_id: logoReq.id,
    decision: 'APPROVED',
    review_note: 'Brand emblem resolution and contrast verified.',
  });
  assert.equal(approvedReq.error, null);
  assert.equal(approvedReq.data?.status, 'APPROVED');

  await repo.demoSignIn('CUSTOMER');
  const notifs = await repo.listNotifications();
  assert.ok(notifs.data?.some((n) => n.target_route === `/app/orders/${ordId}`));
});

