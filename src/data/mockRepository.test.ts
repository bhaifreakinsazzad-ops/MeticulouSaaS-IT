import test from 'node:test';
import assert from 'node:assert/strict';
import { MockRepository } from './mockRepository';
import { realRepository } from './realRepository';

test('realRepository fails closed with NOT_CONFIGURED', async () => {
  const res = await realRepository.listCatalog();
  assert.equal(res.data, null);
  assert.equal(res.error?.code, 'NOT_CONFIGURED');
});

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

  // Customer cannot access admin
  const custAdminBlocked = await repo.adminListQueues();
  assert.equal(custAdminBlocked.error?.code, 'FORBIDDEN');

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

  // Submit manual payment (underpayment flagged)
  const payRes = await repo.submitPayment({
    order_id: orderId,
    method_id: 'bkash',
    reference_raw: 'test-ref-4099',
    submitted_amount_minor: 149900,
    idempotency_key: 'idem-4099',
  });
  assert.equal(payRes.error, null);
  assert.equal(payRes.data!.status, 'SUBMITTED');
  assert.equal(payRes.data!.reference_normalized, 'TEST-REF-4099');

  // Verify no receipt yet before admin approval
  const beforeDetail = await repo.getOrder(orderId);
  assert.equal(beforeDetail.data!.receipts.length, 0);

  // Customer 2 cannot read Customer 1 order
  await repo.demoSignIn('CUSTOMER_SECOND');
  const crossRead = await repo.getOrder(orderId);
  assert.equal(crossRead.error?.code, 'FORBIDDEN');

  // Founder Admin verifies payment once -> 1 receipt, order CONFIRMED
  await repo.demoSignIn('FOUNDER_ADMIN');
  const verify1 = await repo.adminApproveDemoPayment(payRes.data!.id, 'Verified on demo ledger');
  assert.equal(verify1.error, null);
  assert.equal(verify1.data!.order.state, 'CONFIRMED');
  assert.equal(verify1.data!.receipt.watermark, 'DEMO_NON_LEGAL_RECEIPT');

  // Second verification attempt blocked
  const verify2 = await repo.adminApproveDemoPayment(payRes.data!.id, 'Duplicate click');
  assert.equal(verify2.error?.code, 'CONFLICT');

  // Customer 1 sees receipt and notification
  await repo.demoSignIn('CUSTOMER');
  const afterDetail = await repo.getOrder(orderId);
  assert.equal(afterDetail.data!.receipts.length, 1);
  const notifs = await repo.listNotifications();
  assert.ok(notifs.data!.some((n) => n.target_route.includes(orderId)));
});

test('MockRepository blocks checkout & payment submission when offline', async () => {
  const repo = new MockRepository(() => false);
  await repo.demoSignIn('CUSTOMER');
  const offlineOrder = await repo.createOrder({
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
