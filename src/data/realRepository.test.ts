import test from 'node:test';
import assert from 'node:assert/strict';
import { realRepository } from './realRepository';

test('RealRepository exposes sanitized public catalog when backend env vars are absent and never loads synthetic demo prices', async () => {
  const cat = await realRepository.listCatalog();
  assert.equal(cat.error, null);
  assert.ok(cat.data);
  assert.equal(cat.data!.counts.departments, 7);
  assert.equal(cat.data!.counts.services, 39);
  assert.equal(cat.data!.counts.unique_rates, 145);
  assert.ok(cat.data!.core_rate_options.every((r) => !r.active && r.price_minor === null));

  const svc = await realRepository.getServiceBySlug('w03-e-commerce-digital-storefront');
  assert.equal(svc.error, null);
  assert.equal(svc.data!.service.id, 'W03');

  const searchRate = await realRepository.searchCatalog('LaunchSite', 'W');
  assert.equal(searchRate.error, null);
  assert.ok(searchRate.data!.core_rates.length >= 1);
  assert.ok(searchRate.data!.solutions.length >= 1);

  const searchSvc = await realRepository.searchCatalog('E-commerce', 'W');
  assert.equal(searchSvc.error, null);
  assert.ok(searchSvc.data!.services.length >= 1);

  const demoRates = await realRepository.listDemoRates();
  assert.equal(demoRates.data, null);
  assert.equal(demoRates.error?.code, 'NOT_CONFIGURED');

  const demoSign = await realRepository.demoSignIn('FOUNDER_ADMIN');
  assert.equal(demoSign.data, null);
  assert.equal(demoSign.error?.code, 'NOT_CONFIGURED');
});

test('RealRepository fails closed with NOT_CONFIGURED across auth, workspace, commerce, and admin methods without Supabase env', async () => {
  const checks = await Promise.all([
    realRepository.getSession(),
    realRepository.signIn('user@example.com', 'secret123'),
    realRepository.register('user@example.com', 'secret123', 'Test User'),
    realRepository.requestPasswordReset('user@example.com'),
    realRepository.getApprovedRates(),
    realRepository.listPaymentMethods(),
    realRepository.getBusinessProfile(),
    realRepository.listOrders(),
    realRepository.listQuotes(),
    realRepository.listSubscriptions(),
    realRepository.listNotifications(),
    realRepository.listSupportThreads(),
    realRepository.getContentSettings(),
    realRepository.createOrder({
      items: [],
      brief_summary: 'Attempt without backend',
      policy_accepted: true,
      policy_version: 'MSIT-POLICY-v1',
    }),
    realRepository.submitPayment({
      order_id: 'ord-1',
      method_id: 'bkash',
      reference_raw: 'TRX1234',
      submitted_amount_minor: 10000,
      idempotency_key: 'k1',
    }),
    realRepository.adminListQueues(),
    realRepository.adminApprovePayment('pay-1', 10000, 'Verify note'),
    realRepository.adminUpdateRateDraft({
      rate_id: 'W03-LAUNCHSITE',
      price_minor: null,
      active: false,
      source_release_status: 'PILOT_GATE',
      expected_price_version: 'v1',
    }),
    realRepository.getOrderPaymentInstructions('ord-1'),
    realRepository.adminListPaymentMethodConfigs(),
    realRepository.adminConfigurePaymentMethod({
      method_id: 'bkash',
      account_type: 'MERCHANT',
      destination_account: 'test',
      account_hint_en: 'hint',
      account_hint_bn: 'নির্দেশনা',
      instructions_en: 'instructions',
      instructions_bn: 'নির্দেশনা',
      founder_terms_confirmed: true,
      enabled: true,
    }),
    realRepository.acceptQuote('qt-1', {
      policy_accepted: true,
      policy_version: 'MSIT-POLICY-v1',
    }),
    realRepository.requestSubscriptionRenewal('sub-1', {
      policy_accepted: true,
      policy_version: 'MSIT-POLICY-v1',
      idempotency_key: 'renew-1',
    }),
    realRepository.adminRejectPayment('pay-1', 'Mismatch', 'rej-1'),
    realRepository.adminReconcileSubscriptionEntitlement('sub-1', 'APPROVE_EXCEPTION', 'Founder grace'),
    realRepository.adminUploadPaymentReceiverQr('bkash', new File(['dummy'], 'qr.png', { type: 'image/png' })),
    realRepository.adminListCatalogDrafts(),
    realRepository.adminGetContentSettings(),
    realRepository.adminSaveContent({
      hero_headline_bn: 'bn',
      hero_headline_en: 'en',
      featured_solution_ids: ['K01'],
      launchsite_preview_enabled: true,
      universal_policy_version: 'v1',
      universal_policy_summary_en: 'en',
      universal_policy_summary_bn: 'bn',
      public_contact_enabled: false,
    }),
    realRepository.submitEngagementRequirement({
      requirement_id: 'req-1',
      submission_note: 'Submitting onboarding input without backend',
    }),
    realRepository.adminReviewEngagementRequirement({
      requirement_id: 'req-1',
      decision: 'APPROVED',
      review_note: 'Approving without backend',
    }),
  ]);

  for (const res of checks) {
    assert.equal(res.data, null);
    assert.ok(res.error);
    assert.ok(['NOT_CONFIGURED', 'FORBIDDEN'].includes(res.error!.code), `Unexpected error code: ${res.error!.code}`);
  }
});

test('RealRepository reports truthful auth capabilities when Supabase & OAuth env flags are unset', () => {
  const caps = realRepository.getAuthCapabilities();
  assert.equal(caps.email_password_enabled, false);
  assert.equal(caps.google_oauth_enabled, false);
  assert.equal(caps.phone_otp_enabled, false);
  assert.equal(caps.mfa_required_for_admin, true);
  assert.equal(caps.backend_configured, false);
});
