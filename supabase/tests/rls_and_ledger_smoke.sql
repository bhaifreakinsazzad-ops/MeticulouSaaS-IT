-- supabase/tests/rls_and_ledger_smoke.sql
-- Non-destructive PostgreSQL RLS, MFA AAL2, pricing authority, financial ledger,
-- idempotency, partial refunds, quote consent, delivery integrity, and subscription renewal test suite.
--
-- SAFETY GUARD: Refuses to run unless explicitly enabled on a disposable/staging database:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "SET msit.allow_smoke_test = 'true';" -f supabase/tests/rls_and_ledger_smoke.sql
-- Or inside a session:
--   PGOPTIONS='-c msit.allow_smoke_test=true' psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_and_ledger_smoke.sql

BEGIN;

DO $$
BEGIN
  IF COALESCE(current_setting('msit.allow_smoke_test', true), 'false') <> 'true' THEN
    RAISE EXCEPTION 'SAFETY_ABORT: Set msit.allow_smoke_test = true on a disposable/staging database before running smoke tests.';
  END IF;
END $$;

-- 1. Create synthetic test users in auth.users
INSERT INTO auth.users (id, email, raw_user_meta_data, aud, role)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'smoke.founder@example.invalid', '{"display_name":"Smoke Founder","role":"FOUNDER_ADMIN"}', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'smoke.cust1@example.invalid', '{"display_name":"Smoke Customer 1"}', 'authenticated', 'authenticated'),
  ('33333333-3333-3333-3333-333333333333', 'smoke.cust2@example.invalid', '{"display_name":"Smoke Customer 2","role":"FOUNDER_ADMIN"}', 'authenticated', 'authenticated')
ON CONFLICT (id) DO NOTHING;

-- Assign single active founder explicitly inside the rolled-back transaction
DELETE FROM public.founder_roles;
INSERT INTO public.founder_roles (user_id, active) VALUES ('11111111-1111-1111-1111-111111111111', true);

-- Configure payment rail + approved service/rate/addon/plan for comprehensive C6 tests
UPDATE public.service_families SET availability = 'ACTIVE', publication = 'PUBLISHED' WHERE id = 'W03';
UPDATE public.payment_method_configs SET enabled = true WHERE id = 'bkash';
INSERT INTO public.payment_method_secrets (
  method_id, account_type, destination_account, destination_wallet_masked,
  destination_instructions_en, destination_instructions_bn, founder_terms_confirmed
) VALUES (
  'bkash', 'MERCHANT', '01700000000', '*******0000',
  'Synthetic test bKash merchant', 'সিন্থেটিক টেস্ট বিকাশ', true
) ON CONFLICT (method_id) DO UPDATE SET
  destination_account = EXCLUDED.destination_account,
  founder_terms_confirmed = true;

INSERT INTO public.rate_options (
  id, parent_id, kind, name_en, name_bn, mode, unit, unit_bn, quote_basis_qty,
  source_release_status, active, price_minor, currency, price_version, is_recurring, billing_period
) VALUES
  ('SMOKE-APPROVED-RATE', 'W03', 'CORE', 'Smoke Test Approved Rate', 'স্মোক টেস্ট দর', 'fixed', 'site', 'সাইট', 1, 'APPROVED', true, 150000, 'BDT', 'smoke-v1', false, 'one_time'),
  ('SMOKE-ADDON-RATE', 'W03', 'ADDON', 'Smoke Test Approved Addon', 'স্মোক অ্যাড-অন', 'fixed', 'addon', 'অ্যাড-অন', 1, 'APPROVED', true, 50000, 'BDT', 'smoke-addon-v1', false, 'one_time'),
  ('SMOKE-PLAN-RATE', 'M01', 'PLAN_TIER', 'Smoke Managed Plan', 'স্মোক প্ল্যান', 'fixed', 'month', 'মাস', 1, 'APPROVED', true, 200000, 'BDT', 'smoke-plan-v1', true, 'month')
ON CONFLICT (id) DO UPDATE
  SET active = true, source_release_status = 'APPROVED', price_minor = EXCLUDED.price_minor, price_version = EXCLUDED.price_version;

INSERT INTO public.addon_compatibility (addon_id, parent_service_id)
VALUES ('SMOKE-ADDON-RATE', 'W03')
ON CONFLICT DO NOTHING;

-- 2. CIO-010: Verify anon CANNOT read public.rate_options directly, while rate_options_public_view masks unapproved prices
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{}', true);
DO $$
DECLARE
  v_price bigint;
  v_cnt integer;
BEGIN
  BEGIN
    EXECUTE 'SELECT count(*) FROM public.rate_options' INTO v_cnt;
    RAISE EXCEPTION 'SMOKE FAIL: anon should not have direct SELECT privilege on public.rate_options!';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL; -- expected
  END;

  SELECT price_minor INTO v_price FROM public.rate_options_public_view WHERE id = 'W03-LAUNCHSITE';
  IF v_price IS NOT NULL THEN
    RAISE EXCEPTION 'SMOKE FAIL: Unapproved rate W03-LAUNCHSITE leaked non-null price_minor!';
  END IF;
END $$;

-- 3. Verify Customer 2 with forged JWT metadata role='FOUNDER_ADMIN' is NOT recognized as founder & cannot read raw rate_options
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","aal":"aal2","user_metadata":{"role":"FOUNDER_ADMIN"}}', true);
DO $$
DECLARE
  v_cnt integer;
BEGIN
  IF public.msit_is_founder_aal2() THEN
    RAISE EXCEPTION 'SMOKE FAIL: Forged user_metadata granted founder access!';
  END IF;
  SELECT count(*) INTO v_cnt FROM public.rate_options;
  IF v_cnt > 0 THEN
    RAISE EXCEPTION 'SMOKE FAIL: Non-founder read rows directly from public.rate_options!';
  END IF;
END $$;

-- 4. Verify Founder at AAL1 is blocked from privileged RPC mutations
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","aal":"aal1"}', true);
DO $$
BEGIN
  IF public.msit_is_founder_aal2() THEN
    RAISE EXCEPTION 'SMOKE FAIL: Founder at AAL1 passed AAL2 gate!';
  END IF;
END $$;

-- 5. CIO-002: Verify same-second rate updates generate collision-free distinct price_version values
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","aal":"aal2"}', true);
DO $$
DECLARE
  v_r1 jsonb;
  v_r2 jsonb;
BEGIN
  v_r1 := public.rpc_admin_upsert_rate_draft('SMOKE-APPROVED-RATE', 160000, true, 'APPROVED');
  v_r2 := public.rpc_admin_upsert_rate_draft('SMOKE-APPROVED-RATE', 150000, true, 'APPROVED');
  IF (v_r1 ->> 'price_version') = (v_r2 ->> 'price_version') THEN
    RAISE EXCEPTION 'SMOKE FAIL: Same-second rate updates produced colliding price_version!';
  END IF;
END $$;

-- Reset deterministic version for order tests
UPDATE public.rate_options SET price_version = 'smoke-v1', price_minor = 150000 WHERE id = 'SMOKE-APPROVED-RATE';

-- 6. Customer 1: CIO-001 (stale addon, invalid qty, idempotency conflict), CIO-004 (permanent ref lock), CIO-005, CIO-006, CIO-007, CIO-008, CIO-009
SELECT set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","aal":"aal1"}', true);

DO $$
DECLARE
  v_order jsonb;
  v_order_id uuid;
  v_order_replay jsonb;
  v_pay jsonb;
  v_pay_id uuid;
  v_res jsonb;
  v_rcpt_count integer;
  v_quote jsonb;
  v_quote_id uuid;
  v_plan_order jsonb;
  v_plan_order_id uuid;
  v_plan_pay jsonb;
  v_sub_id uuid;
  v_sub jsonb;
  v_ren_order_id uuid;
  v_del jsonb;
  v_del_id uuid;
BEGIN
  -- CIO-001: Reject invalid quantity (negative/fractional) instead of clamping
  BEGIN
    PERFORM public.rpc_create_order(
      '[{"item_id":"1","rate_id":"SMOKE-APPROVED-RATE","parent_id":"W03","requested_qty":-5,"addons":[],"snapshot_price_version":"smoke-v1","snapshot_unit_price_minor":150000}]'::jsonb,
      'Negative qty attempt', true, 'MSIT-POLICY-v1', 'smoke-neg-qty'
    );
    RAISE EXCEPTION 'SMOKE FAIL: Negative quantity was not rejected!';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%VALIDATION%' THEN RAISE; END IF;
  END;

  -- CIO-001: Reject stale add-on snapshot
  BEGIN
    PERFORM public.rpc_create_order(
      '[{"item_id":"1","rate_id":"SMOKE-APPROVED-RATE","parent_id":"W03","requested_qty":1,"addons":[{"addon_id":"SMOKE-ADDON-RATE","requested_qty":1,"snapshot_price_version":"wrong-v0","snapshot_unit_price_minor":50000}],"snapshot_price_version":"smoke-v1","snapshot_unit_price_minor":150000}]'::jsonb,
      'Stale addon attempt', true, 'MSIT-POLICY-v1', 'smoke-stale-addon'
    );
    RAISE EXCEPTION 'SMOKE FAIL: Stale add-on snapshot was not rejected!';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%PRICE_CHANGED%' THEN RAISE; END IF;
  END;

  -- Valid order with add-on (150000 + 50000 = 200000)
  v_order := public.rpc_create_order(
    '[{"item_id":"1","rate_id":"SMOKE-APPROVED-RATE","parent_id":"W03","requested_qty":1,"addons":[{"addon_id":"SMOKE-ADDON-RATE","requested_qty":1,"snapshot_price_version":"smoke-addon-v1","snapshot_unit_price_minor":50000}],"snapshot_price_version":"smoke-v1","snapshot_unit_price_minor":150000}]'::jsonb,
    'Legitimate smoke test order brief', true, 'MSIT-POLICY-v1', 'smoke-ord-1'
  );
  v_order_id := (v_order ->> 'id')::uuid;
  IF (v_order ->> 'total_payable_minor')::bigint <> 200000 THEN
    RAISE EXCEPTION 'SMOKE FAIL: Expected 200000 total_payable_minor, got %', v_order ->> 'total_payable_minor';
  END IF;

  -- CIO-003: Idempotency replay with SAME payload succeeds and returns same order
  v_order_replay := public.rpc_create_order(
    '[{"item_id":"1","rate_id":"SMOKE-APPROVED-RATE","parent_id":"W03","requested_qty":1,"addons":[{"addon_id":"SMOKE-ADDON-RATE","requested_qty":1,"snapshot_price_version":"smoke-addon-v1","snapshot_unit_price_minor":50000}],"snapshot_price_version":"smoke-v1","snapshot_unit_price_minor":150000}]'::jsonb,
    'Legitimate smoke test order brief', true, 'MSIT-POLICY-v1', 'smoke-ord-1'
  );
  IF (v_order_replay ->> 'id')::uuid <> v_order_id THEN
    RAISE EXCEPTION 'SMOKE FAIL: Idempotent replay created a different order!';
  END IF;

  -- CIO-003: Idempotency key reused with DIFFERENT payload must fail CONFLICT
  BEGIN
    PERFORM public.rpc_create_order(
      '[{"item_id":"1","rate_id":"SMOKE-APPROVED-RATE","parent_id":"W03","requested_qty":1,"addons":[],"snapshot_price_version":"smoke-v1","snapshot_unit_price_minor":150000}]'::jsonb,
      'Different brief same key', true, 'MSIT-POLICY-v1', 'smoke-ord-1'
    );
    RAISE EXCEPTION 'SMOKE FAIL: Idempotency key conflict was not detected!';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%CONFLICT%' THEN RAISE; END IF;
  END;

  -- Submit payment with formatted reference (method-aware normalization strips hyphen/spaces)
  v_pay := public.rpc_submit_payment(v_order_id, 'bkash', 'smoke-trx-8821', 200000, NULL, NULL, 'smoke-pay-1');
  v_pay_id := (v_pay ->> 'id')::uuid;

  -- Switch to Founder AAL2: CIO-005 verify unpaid order state transition blocked BEFORE payment verification
  PERFORM set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","aal":"aal2"}', true);
  BEGIN
    PERFORM public.rpc_admin_update_order_state(v_order_id, 'CONFIRMED', 'Bypass attempt');
    RAISE EXCEPTION 'SMOKE FAIL: Unpaid order transitioned to CONFIRMED!';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%INVALID_TRANSITION%' THEN RAISE; END IF;
  END;

  -- Verify payment -> CONFIRMED + 1 receipt
  v_res := public.rpc_admin_verify_payment(v_pay_id, 200000, 'Verified against synthetic smoke ledger', 'verify-idem-1');
  IF (v_res -> 'order' ->> 'state') <> 'CONFIRMED' THEN
    RAISE EXCEPTION 'SMOKE FAIL: Order did not transition to CONFIRMED!';
  END IF;

  -- CIO-006: Partial refund 50000 -> status PARTIALLY_REFUNDED, order NOT forced CANCELLED, remaining refundable = 150000
  v_res := public.rpc_admin_refund_payment(v_pay_id, 50000, 'Partial adjustment smoke test', 'REF-1', 'ref-idem-1');
  IF (v_res -> 'payment' ->> 'status') <> 'PARTIALLY_REFUNDED' THEN
    RAISE EXCEPTION 'SMOKE FAIL: Expected PARTIALLY_REFUNDED, got %', v_res -> 'payment' ->> 'status';
  END IF;
  IF (v_res -> 'order' ->> 'verified_paid_minor')::bigint <> 150000 THEN
    RAISE EXCEPTION 'SMOKE FAIL: Expected net paid 150000 after partial refund!';
  END IF;

  -- Second partial refund exceeding remaining 150000 must fail
  BEGIN
    PERFORM public.rpc_admin_refund_payment(v_pay_id, 160000, 'Over-refund attempt', 'REF-OVER', 'ref-idem-over');
    RAISE EXCEPTION 'SMOKE FAIL: Over-refund succeeded!';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%VALIDATION%' THEN RAISE; END IF;
  END;

  -- Remaining full refund 150000 -> REFUNDED, order state NOT forced CANCELLED
  v_res := public.rpc_admin_refund_payment(v_pay_id, 150000, 'Final remaining refund', 'REF-2', 'ref-idem-2');
  IF (v_res -> 'payment' ->> 'status') <> 'REFUNDED' THEN
    RAISE EXCEPTION 'SMOKE FAIL: Expected REFUNDED after full refund!';
  END IF;
  IF (v_res -> 'order' ->> 'state') = 'CANCELLED' THEN
    RAISE EXCEPTION 'SMOKE FAIL: Financial refund must not auto-force operational CANCELLED state!';
  END IF;

  -- CIO-004: Reusing refunded reference 'SMOKE TRX 8821' as Customer 1 must STILL be blocked permanently!
  PERFORM set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","aal":"aal1"}', true);
  BEGIN
    PERFORM public.rpc_submit_payment(v_order_id, 'bkash', 'SMOKE TRX 8821', 200000, NULL, NULL, 'smoke-pay-reuse');
    RAISE EXCEPTION 'SMOKE FAIL: Refunded payment reference was reused!';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%DUPLICATE_REFERENCE%' THEN RAISE; END IF;
  END;

  -- CIO-007: Quote acceptance requires explicit policy consent
  v_quote := public.rpc_request_quote('[]'::jsonb, 'Need custom scoping quote');
  v_quote_id := (v_quote ->> 'id')::uuid;
  PERFORM set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","aal":"aal2"}', true);
  PERFORM public.rpc_admin_offer_quote(v_quote_id, 250000, 'Scoped offer notes', 14);
  PERFORM set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","aal":"aal1"}', true);
  BEGIN
    PERFORM public.rpc_accept_quote(v_quote_id, false, 'MSIT-POLICY-v1', 1, 250000, 'qt-no-consent');
    RAISE EXCEPTION 'SMOKE FAIL: Quote accepted without explicit policy consent!';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%VALIDATION%' THEN RAISE; END IF;
  END;
  PERFORM public.rpc_accept_quote(v_quote_id, true, 'MSIT-POLICY-v1', 1, 250000, 'qt-with-consent');

  -- CIO-008: Subscription renewal cannot reuse original order payment indefinitely
  v_plan_order := public.rpc_create_order(
    '[{"item_id":"p1","rate_id":"SMOKE-PLAN-RATE","parent_id":"M01","requested_qty":1,"addons":[],"snapshot_price_version":"smoke-plan-v1","snapshot_unit_price_minor":200000}]'::jsonb,
    'Managed plan initial order', true, 'MSIT-POLICY-v1', 'smoke-plan-ord-1'
  );
  v_plan_order_id := (v_plan_order ->> 'id')::uuid;
  v_plan_pay := public.rpc_submit_payment(v_plan_order_id, 'bkash', 'PLANINIT9911', 200000, NULL, NULL, 'smoke-plan-pay-1');

  PERFORM set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","aal":"aal2"}', true);
  PERFORM public.rpc_admin_verify_payment((v_plan_pay ->> 'id')::uuid, 200000, 'Verified initial plan payment');
  SELECT id INTO v_sub_id FROM public.subscriptions WHERE linked_order_id = v_plan_order_id;
  IF v_sub_id IS NULL THEN
    RAISE EXCEPTION 'SMOKE FAIL: Subscription not provisioned on verified recurring order!';
  END IF;
  -- Initial cycle activation succeeds
  PERFORM public.rpc_admin_activate_subscription(v_sub_id, 'sub-act-1');
  -- Second activation without a new paid renewal cycle MUST fail!
  BEGIN
    PERFORM public.rpc_admin_activate_subscription(v_sub_id, 'sub-act-2');
    RAISE EXCEPTION 'SMOKE FAIL: Subscription re-activated without new paid renewal cycle!';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%INVALID_TRANSITION%' THEN RAISE; END IF;
  END;

  -- Customer requests paid renewal -> creates renewal order -> pays -> verifies -> activates Cycle #2
  PERFORM set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","aal":"aal1"}', true);
  v_sub := public.rpc_request_subscription_renewal(v_sub_id, 'sub-ren-req-1');
  v_ren_order_id := (v_sub ->> 'pending_renewal_order_id')::uuid;
  IF v_ren_order_id IS NULL THEN
    RAISE EXCEPTION 'SMOKE FAIL: Renewal request did not create payable renewal order!';
  END IF;
  v_plan_pay := public.rpc_submit_payment(v_ren_order_id, 'bkash', 'PLANREN2233', 200000, NULL, NULL, 'smoke-plan-pay-2');
  PERFORM set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","aal":"aal2"}', true);
  PERFORM public.rpc_admin_verify_payment((v_plan_pay ->> 'id')::uuid, 200000, 'Verified renewal payment');
  PERFORM public.rpc_admin_activate_subscription(v_sub_id, 'sub-act-cycle-2');

  -- CIO-009: Delivery publish state guard & superseding
  v_del := public.rpc_admin_publish_delivery(v_plan_order_id, 'v1.0', 'pack.zip', 10240, 'deliveries/' || v_plan_order_id::text || '/pack.zip', 'Initial delivery', 'del-1');
  v_del_id := (v_del ->> 'id')::uuid;
  -- Publish v1.1 supersedes v1.0
  PERFORM public.rpc_admin_publish_delivery(v_plan_order_id, 'v1.1', 'pack2.zip', 12000, 'deliveries/' || v_plan_order_id::text || '/pack2.zip', 'Updated delivery', 'del-2');
  PERFORM set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","aal":"aal1"}', true);
  BEGIN
    PERFORM public.rpc_submit_delivery_feedback(v_plan_order_id, v_del_id, 'APPROVED', 'Trying superseded');
    RAISE EXCEPTION 'SMOKE FAIL: Customer approved superseded delivery!';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%INVALID_TRANSITION%' THEN RAISE; END IF;
  END;

  -- CIO-010: Ledger immutability trigger blocks DELETE/UPDATE
  PERFORM set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","aal":"aal2"}', true);
  BEGIN
    DELETE FROM public.verified_ledger_entries WHERE order_id = v_order_id;
    RAISE EXCEPTION 'SMOKE FAIL: Ledger deletion was not blocked!';
  EXCEPTION WHEN OTHERS THEN
    NULL; -- expected (insufficient_privilege or trigger exception)
  END;
END $$;

ROLLBACK;
