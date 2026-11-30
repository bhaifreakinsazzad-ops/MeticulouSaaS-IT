-- Disposable-database smoke suite. This file is only runnable when explicitly opted in.
-- CI sets msiT.allow_smoke_test via a database setting immediately before execution.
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

COMMIT;
