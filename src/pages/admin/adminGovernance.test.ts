import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  canSwitchEditingMethod,
  groupFounderDraftsByCategory,
  hasFounderRateAccess,
  isMethodScopedAsyncResultCurrent,
  resolveFounderRateDraftState,
} from './adminGovernance';
import type { RateOptionDTO, UserSession } from '../../domain/types';
import { PUBLIC_CATALOG } from '../../data/catalog.public';
import { MockRepository } from '../../data/mockRepository';

const FOUNDER_AAL2: UserSession = {
  user_id: 'founder-1',
  email: 'founder@meticulousaas.test',
  display_name: 'Founder',
  role: 'FOUNDER_ADMIN',
  is_demo_account: false,
  mfa_verified: true,
  aal: 'aal2',
};

const FOUNDER_AAL1: UserSession = {
  user_id: 'founder-1',
  email: 'founder@meticulousaas.test',
  display_name: 'Founder',
  role: 'FOUNDER_ADMIN',
  is_demo_account: false,
  mfa_verified: false,
  aal: 'aal1',
};

const CUSTOMER_SESSION: UserSession = {
  user_id: 'cust-1',
  email: 'cust@meticulousaas.test',
  display_name: 'Customer',
  role: 'CUSTOMER',
  is_demo_account: false,
};

const SAMPLE_DRAFT: RateOptionDTO = {
  id: 'W03-LAUNCHSITE',
  parent_id: 'W03',
  name_en: 'LaunchSite',
  name_bn: 'লঞ্চসাইট',
  mode: 'fixed',
  unit: 'site',
  unit_bn: 'সাইট',
  quote_basis_qty: 1,
  scope_en: 'Scope EN',
  scope_bn: 'Scope BN',
  draftBn: false,
  source_release_status: 'PRE_RELEASE',
  active: false,
  price_minor: 149900,
  currency: 'BDT',
  price_version: 'draft-v2',
};

test('§18.5 fail-closed founder rate draft governance blocks non-founder, unverified AAL1, and backend failures without public fallback', () => {
  assert.equal(hasFounderRateAccess(null, false), false);
  assert.equal(hasFounderRateAccess(CUSTOMER_SESSION, false), false);
  assert.equal(hasFounderRateAccess(CUSTOMER_SESSION, true), false);
  assert.equal(hasFounderRateAccess(FOUNDER_AAL1, false), false);
  assert.equal(hasFounderRateAccess(FOUNDER_AAL2, false), true);
  assert.equal(hasFounderRateAccess(FOUNDER_AAL1, true), true);

  // Even if someone passes data while session is CUSTOMER or AAL1, resolveFounderRateDraftState stays fail-closed
  const customerBlocked = resolveFounderRateDraftState(CUSTOMER_SESSION, false, {
    data: [SAMPLE_DRAFT],
    error: null,
    request_id: 'r1',
  });
  assert.equal(customerBlocked.locked, true);
  assert.deepEqual(customerBlocked.drafts, []);
  assert.equal(customerBlocked.error?.code, 'FORBIDDEN');

  const aal1Blocked = resolveFounderRateDraftState(FOUNDER_AAL1, false, {
    data: [SAMPLE_DRAFT],
    error: null,
    request_id: 'r2',
  });
  assert.equal(aal1Blocked.locked, true);
  assert.deepEqual(aal1Blocked.drafts, []);
  assert.equal(aal1Blocked.error?.code, 'FORBIDDEN');

  // Backend error locks draft governance instead of falling back to PUBLIC_CATALOG
  const errorBlocked = resolveFounderRateDraftState(FOUNDER_AAL2, false, {
    data: null,
    error: { code: 'NOT_CONFIGURED', message: 'RLS denied' },
    request_id: 'r3',
  });
  assert.equal(errorBlocked.locked, true);
  assert.deepEqual(errorBlocked.drafts, []);
  assert.equal(errorBlocked.error?.code, 'NOT_CONFIGURED');

  // Authorized founder receives draft rows
  const unlocked = resolveFounderRateDraftState(FOUNDER_AAL2, false, {
    data: [SAMPLE_DRAFT],
    error: null,
    request_id: 'r4',
  });
  assert.equal(unlocked.locked, false);
  assert.equal(unlocked.error, null);
  assert.equal(unlocked.drafts.length, 1);
  assert.equal(unlocked.drafts[0].price_minor, 149900);

  // Grouping keeps canonical 145 records cleanly categorized without synthetic demo leaks
  // and routes unknown rate IDs to unknown[] instead of silently misclassifying as core
  const grouped = groupFounderDraftsByCategory(
    [
      ...PUBLIC_CATALOG.core_rate_options,
      ...PUBLIC_CATALOG.addons,
      ...PUBLIC_CATALOG.solutions,
      ...PUBLIC_CATALOG.managed_plan_tiers,
      { ...SAMPLE_DRAFT, id: 'DEMO-APPROVED-LAUNCHSITE', is_demo_synthetic: true },
      { ...SAMPLE_DRAFT, id: 'UNMAPPED-CUSTOM-RATE' },
    ],
    PUBLIC_CATALOG,
  );
  assert.equal(grouped.core.length, PUBLIC_CATALOG.core_rate_options.length);
  assert.equal(grouped.addons.length, PUBLIC_CATALOG.addons.length);
  assert.equal(grouped.solutions.length, PUBLIC_CATALOG.solutions.length);
  assert.equal(grouped.plans.length, PUBLIC_CATALOG.managed_plan_tiers.length);
  assert.equal(grouped.unknown.length, 1);
  assert.equal(grouped.unknown[0].id, 'UNMAPPED-CUSTOM-RATE');
});

test('§18.6 method-scoped async guard rejects stale QR uploads after method switches, cancellations, or overlapping completions', () => {
  // Exact match succeeds
  assert.equal(isMethodScopedAsyncResultCurrent('pathao_pay_qr', 3, 'pathao_pay_qr', 3), true);

  // User switched from pathao_pay_qr to bkash before upload finished -> stale rejection
  assert.equal(isMethodScopedAsyncResultCurrent('bkash', 4, 'pathao_pay_qr', 3), false);

  // Same method re-opened or cancelled -> sequence bumped -> stale rejection
  assert.equal(isMethodScopedAsyncResultCurrent('pathao_pay_qr', 4, 'pathao_pay_qr', 3), false);
  assert.equal(isMethodScopedAsyncResultCurrent(null, 4, 'pathao_pay_qr', 3), false);

  // Switching methods is blocked while an upload or save is actively in flight
  assert.equal(canSwitchEditingMethod(false, false), true);
  assert.equal(canSwitchEditingMethod(true, false), false);
  assert.equal(canSwitchEditingMethod(false, true), false);
});

test('UNI-06: AdminCatalogAndSettingsPages wires fail-closed governance, canonical repo methods, and OCC rejects stale version', async () => {
  const src = fs.readFileSync(
    path.resolve('src/pages/admin/AdminCatalogAndSettingsPages.tsx'),
    'utf8',
  );
  assert.match(src, /resolveFounderRateDraftState/);
  assert.match(src, /groupFounderDraftsByCategory/);
  assert.match(src, /isMethodScopedAsyncResultCurrent/);
  assert.match(src, /repo\.adminListRateDrafts\(/);
  assert.match(src, /repo\.adminUploadPaymentQr\(/);
  assert.equal(src.includes('draftRateMap.get(r.id) ?? r'), false, 'Unsafe public fallback must not exist in AdminPricesPage');
  assert.equal(src.includes('adminListCatalogDrafts'), false);
  assert.equal(src.includes('adminUploadPaymentReceiverQr'), false);

  const repo = new MockRepository();
  await repo.demoSignIn('FOUNDER_ADMIN');
  const drafts = await repo.adminListRateDrafts();
  assert.ok(drafts.data && drafts.data.length > 0);
  const first = drafts.data[0];

  const staleRes = await repo.adminUpdateRateDraft({
    rate_id: first.id,
    price_minor: 500000,
    active: false,
    source_release_status: 'PRE_RELEASE',
    expected_price_version: 'v0-stale-version',
  });
  assert.equal(staleRes.data, null);
  assert.equal(staleRes.error?.code, 'CONFLICT');
});
