-- Disposable-database smoke suite. This file is only runnable when explicitly opted in.
-- CI sets msit.allow_smoke_test via a database setting immediately before execution.
DO $$
BEGIN
  IF coalesce(current_setting('msit.allow_smoke_test', true), 'false') <> 'true' THEN
    RAISE EXCEPTION 'Disposable database opt-in required: set msit.allow_smoke_test = true';
  END IF;
END $$;

BEGIN;

-- 1. Schema & C7 object existence assertions
DO $$
BEGIN
  IF to_regclass('public.migration_conflict_reports') IS NULL THEN
    RAISE EXCEPTION 'missing migration_conflict_reports';
  END IF;
  IF to_regclass('public.subscription_cycle_allocations') IS NULL THEN
    RAISE EXCEPTION 'missing subscription_cycle_allocations';
  END IF;
  IF to_regclass('public.payment_method_secret_history') IS NULL THEN
    RAISE EXCEPTION 'missing payment_method_secret_history';
  END IF;
  IF to_regclass('public.verified_payment_references') IS NULL THEN
    RAISE EXCEPTION 'missing verified_payment_references';
  END IF;
  IF to_regprocedure('public.rpc_admin_reconcile_subscription_entitlement(uuid, text, text)') IS NULL THEN
    RAISE EXCEPTION 'missing rpc_admin_reconcile_subscription_entitlement(uuid, text, text)';
  END IF;
  IF to_regprocedure('public.msit_normalize_payment_reference(text, text)') IS NULL THEN
    RAISE EXCEPTION 'missing msit_normalize_payment_reference';
  END IF;
END $$;

-- 2. Explicit anon RLS read verification (C7-008: split anon vs founder policies)
SET LOCAL ROLE anon;

DO $$
DECLARE
  v_cnt integer;
  v_denied boolean := false;
BEGIN
  SELECT count(*) INTO v_cnt FROM public.rate_options_public_view;
  IF v_cnt < 1 THEN
    RAISE EXCEPTION 'anon must be able to read sanitized rate_options_public_view';
  END IF;

  SELECT count(*) INTO v_cnt FROM public.service_families;
  SELECT count(*) INTO v_cnt FROM public.policy_versions;

  BEGIN
    PERFORM count(*) FROM public.payment_method_secrets;
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'anon must not read payment_method_secrets';
  END IF;

  v_denied := false;
  BEGIN
    PERFORM count(*) FROM public.rate_options;
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'anon must not read raw rate_options table directly (must read rate_options_public_view)';
  END IF;
END $$;

RESET ROLE;

-- 3. Synthetic disposable auth.users & single-founder fixture setup (rolled back at end)
DO $$
DECLARE
  v_founder_id uuid := '00000000-0000-0000-0000-000000000101';
  v_customer_id uuid := '00000000-0000-0000-0000-000000000102';
  v_policy_ver text;
BEGIN
  INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  VALUES
    (v_founder_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'smoke-founder@example.invalid', 'smoke-encrypted-pw', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
    (v_customer_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'smoke-customer@example.invalid', 'smoke-encrypted-pw', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now())
  ON CONFLICT (id) DO NOTHING;

  UPDATE public.founder_roles SET active = false WHERE active = true AND user_id <> v_founder_id;
  INSERT INTO public.founder_roles (user_id, role, active)
  VALUES (v_founder_id, 'FOUNDER_ADMIN', true)
  ON CONFLICT (user_id) DO UPDATE SET active = true;

  SELECT universal_policy_version INTO v_policy_ver FROM public.content_settings WHERE id = 1;
  PERFORM set_config('msit.smoke_policy_ver', COALESCE(v_policy_ver, 'MSIT-POLICY-v1'), true);
END $$;

-- 3b. Multi-role raw rate privacy verification: Customer, Founder AAL1 vs Founder AAL2
SET LOCAL ROLE authenticated;
-- Customer (v_customer_id): must see 0 rows from raw rate_options
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000102","role":"authenticated","aal":"aal1"}', true);
DO $$
DECLARE
  v_cnt integer;
BEGIN
  SELECT count(*) INTO v_cnt FROM public.rate_options;
  IF v_cnt > 0 THEN
    RAISE EXCEPTION 'Customer must not read any rows from sealed public.rate_options table (got %)', v_cnt;
  END IF;
END $$;

-- Founder AAL1 (without AAL2 MFA): must see 0 rows from raw rate_options
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000101","role":"authenticated","aal":"aal1"}', true);
DO $$
DECLARE
  v_cnt integer;
BEGIN
  SELECT count(*) INTO v_cnt FROM public.rate_options;
  IF v_cnt > 0 THEN
    RAISE EXCEPTION 'Founder without AAL2 MFA must not read rows from sealed public.rate_options (got %)', v_cnt;
  END IF;
END $$;

-- 4. Founder AAL2: negative direct UPDATE test + receiver secret history + rate approval
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000101","role":"authenticated","aal":"aal2"}', true);

DO $$
DECLARE
  v_cnt integer;
BEGIN
  SELECT count(*) INTO v_cnt FROM public.rate_options;
  IF v_cnt < 1 THEN
    RAISE EXCEPTION 'Founder with AAL2 MFA must be able to read rows from public.rate_options';
  END IF;
END $$;

-- Sole direct UPDATE public.rate_options statement in smoke SQL: must fail with insufficient_privilege
DO $$
DECLARE
  v_blocked boolean := false;
BEGIN
  BEGIN
    UPDATE public.rate_options SET price_minor = price_minor;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Direct UPDATE on public.rate_options must raise insufficient_privilege under authenticated';
  END IF;
END $$;

DO $$
DECLARE
  v_rate_json jsonb;
  v_hist_cnt integer;
BEGIN
  PERFORM public.rpc_admin_configure_payment_method(
    'bkash',
    'MERCHANT',
    '01711000001',
    'Smoke Merchant',
    'স্মোক মার্চেন্ট',
    'Send BDT to 01711000001',
    '01711000001 নম্বরে পাঠান',
    NULL,
    true,
    true
  );

  SELECT count(*) INTO v_hist_cnt
  FROM public.payment_method_secret_history
  WHERE method_id = 'bkash' AND enabled = true;
  IF v_hist_cnt < 1 THEN
    RAISE EXCEPTION 'payment_method_secret_history must record receiver configuration changes';
  END IF;

  DECLARE v_cur_ver text; v_occ_blocked boolean := false;
  BEGIN
    SELECT price_version INTO v_cur_ver FROM public.rate_options WHERE id = 'P01-PRESENCE';
    BEGIN
      PERFORM public.rpc_admin_upsert_rate_draft('P01-PRESENCE', 500000, true, 'APPROVED', NULL, NULL, NULL, NULL);
    EXCEPTION WHEN OTHERS THEN
      v_occ_blocked := true;
    END;
    IF NOT v_occ_blocked THEN
      RAISE EXCEPTION 'rpc_admin_upsert_rate_draft must reject missing expected_price_version';
    END IF;
    v_rate_json := public.rpc_admin_upsert_rate_draft('P01-PRESENCE', 500000, true, 'APPROVED', NULL, NULL, NULL, v_cur_ver);
  END;
  PERFORM set_config('msit.smoke_rate_ver', v_rate_json ->> 'price_version', true);
END $$;

-- 5. Customer: create subscription order + submit payment
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000102","role":"authenticated","aal":"aal1"}', true);

DO $$
DECLARE
  v_order jsonb;
  v_pay jsonb;
BEGIN
  v_order := public.rpc_create_order(
    jsonb_build_array(jsonb_build_object(
      'item_id', '1',
      'rate_id', 'P01-PRESENCE',
      'parent_id', 'P01',
      'requested_qty', 1,
      'addons', '[]'::jsonb,
      'snapshot_price_version', current_setting('msit.smoke_rate_ver'),
      'snapshot_unit_price_minor', 500000
    )),
    'Smoke subscription order',
    true,
    current_setting('msit.smoke_policy_ver'),
    'smoke-order-1'
  );
  PERFORM set_config('msit.smoke_order_id', v_order ->> 'id', true);

  v_pay := public.rpc_submit_payment(
    (v_order ->> 'id')::uuid,
    'bkash',
    'SMOKE-TRX-9988',
    500000,
    NULL,
    NULL,
    'smoke-pay-1'
  );
  PERFORM set_config('msit.smoke_pay_id', v_pay ->> 'id', true);
END $$;

-- 6. Founder AAL2: verify payment -> activate subscription
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000101","role":"authenticated","aal":"aal2"}', true);

DO $$
DECLARE
  v_sub_id uuid;
  v_entitlement text;
BEGIN
  PERFORM public.rpc_admin_verify_payment(
    current_setting('msit.smoke_pay_id')::uuid,
    500000,
    'Smoke verified subscription payment',
    'smoke-verify-1'
  );

  SELECT id INTO v_sub_id
  FROM public.subscriptions
  WHERE linked_order_id = current_setting('msit.smoke_order_id')::uuid;
  IF v_sub_id IS NULL THEN
    RAISE EXCEPTION 'Verified subscription order must provision a subscription row';
  END IF;
  PERFORM set_config('msit.smoke_sub_id', v_sub_id::text, true);

  PERFORM public.rpc_admin_activate_subscription(v_sub_id, 'smoke-activate-1');

  SELECT entitlement_status INTO v_entitlement
  FROM public.subscriptions
  WHERE id = v_sub_id;
  IF v_entitlement <> 'ACTIVE' THEN
    RAISE EXCEPTION 'Activated subscription must have entitlement_status = ACTIVE, got %', v_entitlement;
  END IF;
END $$;

-- 7. Customer: request paid renewal + verify permanent normalized DUPLICATE_REFERENCE lock
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000102","role":"authenticated","aal":"aal1"}', true);

DO $$
DECLARE
  v_ren_sub jsonb;
  v_ren_order_id uuid;
  v_dup_blocked boolean := false;
BEGIN
  v_ren_sub := public.rpc_request_subscription_renewal(
    current_setting('msit.smoke_sub_id')::uuid,
    true,
    current_setting('msit.smoke_policy_ver'),
    'smoke-renewal-1'
  );

  SELECT renewal_order_id INTO v_ren_order_id
  FROM public.renewal_requests
  WHERE subscription_id = current_setting('msit.smoke_sub_id')::uuid
    AND status = 'PENDING';
  IF v_ren_order_id IS NULL THEN
    RAISE EXCEPTION 'rpc_request_subscription_renewal must create a pending renewal order';
  END IF;

  BEGIN
    PERFORM public.rpc_submit_payment(
      v_ren_order_id,
      'bkash',
      '  smoke trx 9988  ',
      500000,
      NULL,
      NULL,
      'smoke-dup-pay-1'
    );
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%DUPLICATE_REFERENCE%' THEN
      v_dup_blocked := true;
    ELSE
      RAISE;
    END IF;
  END;

  IF NOT v_dup_blocked THEN
    RAISE EXCEPTION 'Normalized duplicate reference must be blocked by DUPLICATE_REFERENCE';
  END IF;
END $$;

-- 8. Founder AAL2: partial refund triggers UNDERFUNDED_REVIEW -> founder reconciliation
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000101","role":"authenticated","aal":"aal2"}', true);

DO $$
DECLARE
  v_refund jsonb;
  v_pay_status text;
  v_entitlement text;
  v_reconciled jsonb;
BEGIN
  v_refund := public.rpc_admin_refund_payment(
    current_setting('msit.smoke_pay_id')::uuid,
    200000,
    'Smoke partial refund triggers underfunded review',
    'REF-SMOKE-1',
    'smoke-refund-1'
  );

  SELECT status INTO v_pay_status
  FROM public.payment_submissions
  WHERE id = current_setting('msit.smoke_pay_id')::uuid;
  IF v_pay_status <> 'PARTIALLY_REFUNDED' THEN
    RAISE EXCEPTION 'Partial refund must set payment status to PARTIALLY_REFUNDED, got %', v_pay_status;
  END IF;

  SELECT entitlement_status INTO v_entitlement
  FROM public.subscriptions
  WHERE id = current_setting('msit.smoke_sub_id')::uuid;
  IF v_entitlement <> 'UNDERFUNDED_REVIEW' THEN
    RAISE EXCEPTION 'Partial refund on subscription order must set entitlement_status to UNDERFUNDED_REVIEW, got %', v_entitlement;
  END IF;

  v_reconciled := public.rpc_admin_reconcile_subscription_entitlement(
    current_setting('msit.smoke_sub_id')::uuid,
    'APPROVE_EXCEPTION',
    'Founder approved smoke underfunded exception'
  );
  IF (v_reconciled ->> 'entitlement_status') <> 'EXCEPTION_APPROVED' THEN
    RAISE EXCEPTION 'Founder entitlement reconciliation must set EXCEPTION_APPROVED, got %', (v_reconciled ->> 'entitlement_status');
  END IF;
END $$;

RESET ROLE;
ROLLBACK;
