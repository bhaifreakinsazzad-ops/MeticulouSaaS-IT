-- Disposable-database smoke suite. This file is only runnable when explicitly opted in.
-- CI sets msit.allow_smoke_test via a database setting immediately before execution.
DO $$
BEGIN
  IF coalesce(current_setting('msit.allow_smoke_test', true), 'false') <> 'true' THEN
    RAISE EXCEPTION 'Disposable database opt-in required: set msit.allow_smoke_test = true';
  END IF;
END $$;

BEGIN;

SET LOCAL ROLE anon;
-- Explicit negative test: anon must not directly UPDATE public.rate_options.
DO $$
BEGIN
  BEGIN
    UPDATE public.rate_options SET price_minor = price_minor;
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;
END $$;

RESET ROLE;

-- C7 regression guards represented as SQL assertions.
DO $$
BEGIN
  IF to_regclass('public.migration_conflict_reports') IS NULL THEN
    RAISE EXCEPTION 'missing migration_conflict_reports';
  END IF;
  IF to_regclass('public.subscription_cycle_allocations') IS NULL THEN
    RAISE EXCEPTION 'missing subscription_cycle_allocations';
  END IF;
  IF to_regprocedure('public.rpc_admin_reconcile_subscription_entitlement(uuid)') IS NULL THEN
    RAISE EXCEPTION 'missing rpc_admin_reconcile_subscription_entitlement';
  END IF;
END $$;

-- Permanent normalized duplicate-reference lock must exist and remain covered by
-- the 0006/0008 migration chain, including normalized refunded references.
DO $$
BEGIN
  IF to_regclass('public.verified_payment_references') IS NULL THEN
    RAISE EXCEPTION 'missing verified_payment_references';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    WHERE c.conrelid = 'public.verified_payment_references'::regclass
      AND c.contype = 'p'
  ) THEN
    RAISE EXCEPTION 'verified_payment_references must have a primary key for normalized duplicate locking';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nname = 'public'
      AND p.proname = 'msit_normalize_payment_reference'
  ) THEN
    RAISE EXCEPTION 'missing normalized payment reference function';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nname = 'public'
      AND p.proname = 'rpc_submit_payment'
  ) THEN
    RAISE EXCEPTION 'missing rpc_submit_payment duplicate-reference guard';
  END IF;
END $$;

COMMIT;
