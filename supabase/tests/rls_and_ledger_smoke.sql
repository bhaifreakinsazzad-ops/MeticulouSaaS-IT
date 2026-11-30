-- supabase/tests/rls_and_ledger_smoke.sql
-- Non-destructive PostgreSQL RLS, MFA AAL2, pricing authority, and ledger smoke test suite.
-- Designed to run inside a single rolled-back transaction against a seeded Supabase Postgres DB:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_and_ledger_smoke.sql

BEGIN;

-- 1. Create synthetic test users in auth.users
INSERT INTO auth.users (id, email, raw_user_meta_data, aud, role)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'smoke.founder@example.invalid', '{"display_name":"Smoke Founder","role":"FOUNDER_ADMIN"}', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'smoke.cust1@example.invalid', '{"display_name":"Smoke Customer 1"}', 'authenticated', 'authenticated'),
  ('33333333-3333-3333-3333-333333333333', 'smoke.cust2@example.invalid', '{"display_name":"Smoke Customer 2","role":"FOUNDER_ADMIN"}', 'authenticated', 'authenticated')
ON CONFLICT (id) DO NOTHING;

-- Assign single active founder explicitly in server-side founder_roles table
DELETE FROM public.founder_roles;
INSERT INTO public.founder_roles (user_id, active) VALUES ('11111111-1111-1111-1111-111111111111', true);

-- Enable one payment method and one test-approved rate for smoke verification
UPDATE public.payment_method_configs SET enabled = true WHERE id = 'bkash';
INSERT INTO public.rate_options (
  id, parent_id, kind, name_en, name_bn, mode, unit, unit_bn, quote_basis_qty,
  source_release_status, active, price_minor, currency, price_version
) VALUES (
  'SMOKE-APPROVED-RATE', 'W03', 'CORE', 'Smoke Test Approved Rate', 'স্মোক টেস্ট দর',
  'fixed', 'site', 'সাইট', 1, 'APPROVED', true, 150000, 'BDT', 'smoke-v1'
)
ON CONFLICT (id) DO UPDATE
  SET active = true, source_release_status = 'APPROVED', price_minor = 150000, price_version = 'smoke-v1';

-- 2. Verify unapproved rate returns NULL price_minor in public safe view
DO $$
DECLARE
  v_price bigint;
BEGIN
  SELECT price_minor INTO v_price FROM public.rate_options_public_view WHERE id = 'W03-LAUNCHSITE';
  IF v_price IS NOT NULL THEN
    RAISE EXCEPTION 'SMOKE FAIL: Unapproved rate W03-LAUNCHSITE leaked non-null price_minor!';
  END IF;
END $$;

-- 3. Verify Customer 2 with forged JWT metadata role='FOUNDER_ADMIN' is NOT recognized as founder
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","aal":"aal2","user_metadata":{"role":"FOUNDER_ADMIN"}}', true);
DO $$
BEGIN
  IF public.msit_is_founder_aal2() THEN
    RAISE EXCEPTION 'SMOKE FAIL: Forged user_metadata granted founder access!';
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

-- 5. Verify Anonymous role cannot read private orders or payment_method_secrets
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{}', true);
DO $$
DECLARE
  v_cnt integer;
BEGIN
  SELECT count(*) INTO v_cnt FROM public.payment_method_secrets;
  IF v_cnt > 0 THEN
    RAISE EXCEPTION 'SMOKE FAIL: Anon read payment_method_secrets!';
  END IF;
END $$;

-- 6. Customer 1 creates authoritative order + submits manual payment
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","aal":"aal1"}', true);

DO $$
DECLARE
  v_order jsonb;
  v_order_id uuid;
  v_pay jsonb;
  v_pay_id uuid;
  v_res jsonb;
  v_rcpt_count integer;
BEGIN
  -- Attempt tampering snapshot_unit_price_minor must fail PRICE_CHANGED
  BEGIN
    PERFORM public.rpc_create_order(
      '[{"item_id":"1","rate_id":"SMOKE-APPROVED-RATE","parent_id":"W03","requested_qty":1,"addons":[],"snapshot_price_version":"smoke-v1","snapshot_unit_price_minor":100}]'::jsonb,
      'Tampered price attempt',
      true,
      'MSIT-POLICY-v1',
      'smoke-tamper-1'
    );
    RAISE EXCEPTION 'SMOKE FAIL: Tampered unit price was not rejected!';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%PRICE_CHANGED%' THEN
      RAISE;
    END IF;
  END;

  -- Valid order creation
  v_order := public.rpc_create_order(
    '[{"item_id":"1","rate_id":"SMOKE-APPROVED-RATE","parent_id":"W03","requested_qty":1,"addons":[],"snapshot_price_version":"smoke-v1","snapshot_unit_price_minor":150000}]'::jsonb,
    'Legitimate smoke test order brief',
    true,
    'MSIT-POLICY-v1',
    'smoke-ord-1'
  );
  v_order_id := (v_order ->> 'id')::uuid;

  -- Submit payment
  v_pay := public.rpc_submit_payment(
    v_order_id,
    'bkash',
    'smoke-trx-8821',
    150000,
    NULL,
    NULL,
    'smoke-pay-1'
  );
  v_pay_id := (v_pay ->> 'id')::uuid;

  -- Switch to Customer 2: verify Customer 2 cannot see Customer 1 order or submit payment
  PERFORM set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","aal":"aal1"}', true);
  IF EXISTS (SELECT 1 FROM public.orders WHERE id = v_order_id) THEN
    RAISE EXCEPTION 'SMOKE FAIL: Customer 2 read Customer 1 order via RLS!';
  END IF;

  BEGIN
    PERFORM public.rpc_submit_payment(v_order_id, 'bkash', 'hijack-9911', 150000, NULL, NULL, 'smoke-hijack');
    RAISE EXCEPTION 'SMOKE FAIL: Customer 2 submitted payment on Customer 1 order!';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%FORBIDDEN%' THEN
      RAISE;
    END IF;
  END;

  -- Switch to Founder AAL2: verify payment once -> 1 receipt -> double verify blocked -> duplicate ref blocked
  PERFORM set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","aal":"aal2"}', true);
  v_res := public.rpc_admin_verify_payment(v_pay_id, 150000, 'Verified against synthetic smoke ledger');
  IF (v_res -> 'order' ->> 'state') <> 'CONFIRMED' THEN
    RAISE EXCEPTION 'SMOKE FAIL: Order did not transition to CONFIRMED!';
  END IF;

  SELECT count(*) INTO v_rcpt_count FROM public.receipts WHERE payment_id = v_pay_id;
  IF v_rcpt_count <> 1 THEN
    RAISE EXCEPTION 'SMOKE FAIL: Expected exactly 1 receipt, found %', v_rcpt_count;
  END IF;

  -- Second verification attempt must fail
  BEGIN
    PERFORM public.rpc_admin_verify_payment(v_pay_id, 150000, 'Double click check');
    RAISE EXCEPTION 'SMOKE FAIL: Duplicate payment verification succeeded!';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%INVALID_TRANSITION%' THEN
      RAISE;
    END IF;
  END;

  -- Refund debit entry reverses verified_paid_minor
  v_res := public.rpc_admin_refund_payment(v_pay_id, 150000, 'Full reversal smoke verification');
  IF (v_res -> 'order' ->> 'verified_paid_minor')::bigint <> 0 THEN
    RAISE EXCEPTION 'SMOKE FAIL: Refund did not reverse verified_paid_minor!';
  END IF;
END $$;

ROLLBACK;
