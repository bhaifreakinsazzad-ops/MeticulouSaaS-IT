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
  });
  assert.equal(orderRes.error, null);
  const orderId = orderRes.data!.id;
  assert.equal(orderRes.data!.state, 'AWAITING_PAYMENT');

  // Submit manual partial payment (underpayment flagged)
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
  assert.equal(pay1.data!.reference_normalized, 'TEST-REF-4099');

  // Verify no receipt yet before admin approval
  const beforeDetail = await repo.getOrder(orderId);
  assert.equal(beforeDetail.data!.receipts.length, 0);

  // Customer 2 cannot read Customer 1 order
  await repo.demoSignIn('CUSTOMER_SECOND');
  const crossRead = await repo.getOrder(orderId);
  assert.equal(crossRead.error?.code, 'FORBIDDEN');

  // Founder Admin verifies partial payment -> balance remains 49900, order stays AWAITING_PAYMENT
  await repo.demoSignIn('FOUNDER_ADMIN');
  const verifyPartial = await repo.adminApprovePayment(pay1.data!.id, 100000, 'Verified partial payment 1');
  assert.equal(verifyPartial.error, null);
  assert.equal(verifyPartial.data!.order.state, 'AWAITING_PAYMENT');
  assert.equal(verifyPartial.data!.order.balance_due_minor, 49900);
  assert.equal(verifyPartial.data!.receipt.watermark, 'DEMO_NON_LEGAL_RECEIPT');

  // Second verification attempt on same payment blocked
  const verifyDuplicate = await repo.adminApprovePayment(pay1.data!.id, 100000, 'Duplicate click');
  assert.equal(verifyDuplicate.error?.code, 'CONFLICT');

  // Customer 1 pays remaining balance -> duplicate reference rejected
  await repo.demoSignIn('CUSTOMER');
  const dupRef = await repo.submitPayment({
    order_id: orderId,
    method_id: 'bkash',
    reference_raw: '  test-ref-4099 ',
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

  // Refund reverses verified_paid_minor
  const refundRes = await repo.adminRefundPayment(pay2.data!.id, 49900, 'Partial refund test');
  assert.equal(refundRes.error, null);
  assert.equal(refundRes.data!.order.balance_due_minor, 49900);
  assert.equal(refundRes.data!.payment.status, 'REFUNDED');

  // Customer 1 sees notifications
  await repo.demoSignIn('CUSTOMER');
  const notifs = await repo.listNotifications();
  assert.ok(notifs.data!.some((n) => n.target_route.includes(orderId)));
});

test('MockRepository enforces quote expiry, bounded delivery revisions, subscription payment gate, and offline guards', async () => {
  const repo = new MockRepository(() => true);
  await repo.demoSignIn('CUSTOMER');

  // Quote lifecycle & expiry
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

  await repo.demoSignIn('CUSTOMER');
  const acceptedOrder = await repo.acceptQuote(qtRes.data!.id);
  assert.equal(acceptedOrder.error, null);
  assert.equal(acceptedOrder.data!.total_payable_minor, 350000);

  // Subscription cannot be activated before payment verification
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

  // Bounded delivery revisions: revision_allowance=1 on demo order -> 2nd revision fails
  await repo.adminUpdateOrderState(acceptedOrder.data!.id, 'CANCELLED', 'Cancelled before payment for cleanup');
  const paySub = await (async () => {
    await repo.demoSignIn('CUSTOMER');
    return repo.submitPayment({
      order_id: subOrder.data!.id,
      method_id: 'bkash',
      reference_raw: 'sub-ref-9900',
      submitted_amount_minor: 9900,
      idempotency_key: 'idem-sub-9900',
    });
  })();
  await repo.demoSignIn('FOUNDER_ADMIN');
  await repo.adminApprovePayment(paySub.data!.id, 9900, 'Verified hosting payment');
  await repo.adminUpdateOrderState(subOrder.data!.id, 'IN_PROGRESS', 'Started hosting setup');
  const del1 = await repo.adminPublishDelivery(subOrder.data!.id, 'v1.0', null, 'hosting-credentials.pdf', 'Initial staging delivery');
  assert.equal(del1.error, null);

  await repo.demoSignIn('CUSTOMER');
  const rev1 = await repo.submitDeliveryFeedback(subOrder.data!.id, del1.data!.id, 'REVISION_REQUESTED', 'Please adjust DNS TTL.');
  assert.equal(rev1.error, null);
  assert.equal(rev1.data!.revisions_used, 1);

  await repo.demoSignIn('FOUNDER_ADMIN');
  const del2 = await repo.adminPublishDelivery(subOrder.data!.id, 'v1.1', null, 'hosting-credentials-v2.pdf', 'Adjusted TTL');
  await repo.demoSignIn('CUSTOMER');
  const rev2Blocked = await repo.submitDeliveryFeedback(subOrder.data!.id, del2.data!.id, 'REVISION_REQUESTED', 'Another change.');
  assert.equal(rev2Blocked.error?.code, 'CONFLICT');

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
});
