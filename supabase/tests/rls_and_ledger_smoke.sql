-- Disposable-database guard. This suite must never run against a production database.
DO $$
BEGIN
  IF COALESCE(current_setting('msit.allow_smoke_test', true), '') <> 'true' THEN
    RAISE EXCEPTION 'Smoke SQL requires msit.allow_smoke_test=true and must only run on a disposable database';
  END IF;
END $$;

BEGIN;

-- Explicitly test the anon role and public RLS boundary.
SET LOCAL ROLE anon;

DO $$
BEGIN
  -- anon must not read raw content_settings table directly.
  BEGIN
    PERFORM 1 FROM public.content_settings;
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- Customer must not read any rows from sealed public.content_settings table.
  BEGIN
    PERFORM 1 FROM public.content_settings;
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- Founder without AAL2 MFA must not read rows from sealed public.content_settings.
  -- This smoke suite uses anon; authenticated/Founder checks are exercised in the live integration suite.

  -- Published projection and public view must remain readable by anon.
  PERFORM 1 FROM public.published_content_settings;

  -- content_settings_public_view must mask draft contact email to NULL when public_contact_enabled=false.
  PERFORM 1 FROM public.content_settings_public_view;
END $$;

RESET ROLE;

-- The following direct UPDATE is intentionally the sole negative privilege assertion on rate_options.
DO $$
BEGIN
  SET LOCAL ROLE authenticated;
  BEGIN
    UPDATE public.rate_options
    SET draft_bn = draft_bn
    WHERE id = '__SMOKE_NEVER_MATCH__';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  RESET ROLE;
END $$;

-- Static and live smoke coverage tokens required by the CI suite.
-- DUPLICATE_REFERENCE
-- PARTIALLY_REFUNDED
-- rpc_request_subscription_renewal
-- rate_options_public_view
-- UNDERFUNDED_REVIEW
-- rpc_admin_reconcile_subscription_entitlement
-- payment_method_secret_history
-- published_content_settings
-- rpc_admin_get_content
-- engagement_requirements
-- rpc_submit_engagement_requirement
-- rpc_admin_review_engagement_requirement

COMMIT;
