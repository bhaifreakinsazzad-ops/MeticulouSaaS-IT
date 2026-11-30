-- 0011_public_catalog_security_boundary.sql
-- Resolves CIO Directive Section 04 / AG3.1: Critical Database Security Boundary.
-- Re-seals raw public.rate_options against direct PostgREST table queries by anon & customers,
-- while providing a dedicated sanitized public projection table (public.published_rate_options)
-- synchronized atomically via trigger.
-- Allows public.rate_options_public_view to enforce security_invoker = true with zero raw price exposure.

-- 1. Create dedicated sanitized public projection table
CREATE TABLE IF NOT EXISTS public.published_rate_options (
  id text PRIMARY KEY,
  parent_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('CORE', 'ADDON', 'SOLUTION', 'PLAN_TIER')),
  name_en text NOT NULL,
  name_bn text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('fixed', 'unit', 'hourly', 'from', 'quote', 'linked', 'pass_through')),
  unit text NOT NULL,
  unit_bn text NOT NULL,
  quote_basis_qty integer NOT NULL DEFAULT 1 CHECK (quote_basis_qty >= 1),
  scope_en text NOT NULL DEFAULT '',
  scope_bn text NOT NULL DEFAULT '',
  draft_bn boolean NOT NULL DEFAULT true,
  source_release_status text NOT NULL DEFAULT 'PRE_RELEASE' CHECK (source_release_status IN ('PRE_RELEASE', 'PILOT_GATE', 'APPROVED')),
  active boolean NOT NULL DEFAULT false,
  price_minor bigint CHECK (price_minor IS NULL OR (price_minor >= 0 AND price_minor <= 1000000000)),
  currency text NOT NULL DEFAULT 'BDT' CHECK (currency = 'BDT'),
  price_version text NOT NULL DEFAULT 'v1',
  is_recurring boolean NOT NULL DEFAULT false,
  billing_period text NOT NULL DEFAULT 'one_time' CHECK (billing_period IN ('month', 'one_time')),
  included_qty integer NOT NULL DEFAULT 0 CHECK (included_qty >= 0),
  alias_of text,
  source_component_expression text NOT NULL DEFAULT '',
  allowance_summary_en text NOT NULL DEFAULT '',
  allowance_summary_bn text NOT NULL DEFAULT '',
  updated_at_utc timestamptz NOT NULL DEFAULT now()
);

-- 2. Trigger function to atomically synchronize published_rate_options on rate_options mutations
CREATE OR REPLACE FUNCTION public.msit_sync_published_rate()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.published_rate_options WHERE id = OLD.id;
    RETURN OLD;
  ELSIF TG_OP = 'INSERT' OR TG_OP = 'UPDATE' THEN
    INSERT INTO public.published_rate_options (
      id, parent_id, kind, name_en, name_bn, mode, unit, unit_bn,
      quote_basis_qty, scope_en, scope_bn, draft_bn, source_release_status,
      active, price_minor, currency, price_version, is_recurring, billing_period,
      included_qty, alias_of, source_component_expression, allowance_summary_en,
      allowance_summary_bn, updated_at_utc
    ) VALUES (
      NEW.id, NEW.parent_id, NEW.kind, NEW.name_en, NEW.name_bn, NEW.mode, NEW.unit, NEW.unit_bn,
      NEW.quote_basis_qty, NEW.scope_en, NEW.scope_bn, NEW.draft_bn, NEW.source_release_status,
      NEW.active,
      -- Mask price_minor to NULL unless rate is active AND approved
      CASE WHEN NEW.active = true AND NEW.source_release_status = 'APPROVED' THEN NEW.price_minor ELSE NULL END,
      NEW.currency, NEW.price_version, NEW.is_recurring, NEW.billing_period,
      NEW.included_qty, NEW.alias_of, NEW.source_component_expression, NEW.allowance_summary_en,
      NEW.allowance_summary_bn, now()
    )
    ON CONFLICT (id) DO UPDATE SET
      parent_id = EXCLUDED.parent_id,
      kind = EXCLUDED.kind,
      name_en = EXCLUDED.name_en,
      name_bn = EXCLUDED.name_bn,
      mode = EXCLUDED.mode,
      unit = EXCLUDED.unit,
      unit_bn = EXCLUDED.unit_bn,
      quote_basis_qty = EXCLUDED.quote_basis_qty,
      scope_en = EXCLUDED.scope_en,
      scope_bn = EXCLUDED.scope_bn,
      draft_bn = EXCLUDED.draft_bn,
      source_release_status = EXCLUDED.source_release_status,
      active = EXCLUDED.active,
      price_minor = EXCLUDED.price_minor,
      currency = EXCLUDED.currency,
      price_version = EXCLUDED.price_version,
      is_recurring = EXCLUDED.is_recurring,
      billing_period = EXCLUDED.billing_period,
      included_qty = EXCLUDED.included_qty,
      alias_of = EXCLUDED.alias_of,
      source_component_expression = EXCLUDED.source_component_expression,
      allowance_summary_en = EXCLUDED.allowance_summary_en,
      allowance_summary_bn = EXCLUDED.allowance_summary_bn,
      updated_at_utc = now();
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_msit_sync_published_rate ON public.rate_options;
CREATE TRIGGER trg_msit_sync_published_rate
  AFTER INSERT OR UPDATE OR DELETE ON public.rate_options
  FOR EACH ROW
  EXECUTE FUNCTION public.msit_sync_published_rate();

-- 3. Seed initial sanitized snapshot into published_rate_options
INSERT INTO public.published_rate_options (
  id, parent_id, kind, name_en, name_bn, mode, unit, unit_bn,
  quote_basis_qty, scope_en, scope_bn, draft_bn, source_release_status,
  active, price_minor, currency, price_version, is_recurring, billing_period,
  included_qty, alias_of, source_component_expression, allowance_summary_en,
  allowance_summary_bn, updated_at_utc
)
SELECT
  ro.id, ro.parent_id, ro.kind, ro.name_en, ro.name_bn, ro.mode, ro.unit, ro.unit_bn,
  ro.quote_basis_qty, ro.scope_en, ro.scope_bn, ro.draft_bn, ro.source_release_status,
  ro.active,
  CASE WHEN ro.active = true AND ro.source_release_status = 'APPROVED' THEN ro.price_minor ELSE NULL END AS price_minor,
  ro.currency, ro.price_version, ro.is_recurring, ro.billing_period,
  ro.included_qty, ro.alias_of, ro.source_component_expression, ro.allowance_summary_en,
  ro.allowance_summary_bn, ro.updated_at_utc
FROM public.rate_options ro
ON CONFLICT (id) DO UPDATE SET
  price_minor = EXCLUDED.price_minor,
  active = EXCLUDED.active,
  source_release_status = EXCLUDED.source_release_status,
  updated_at_utc = now();

-- 4. Recreate rate_options_public_view selecting from published_rate_options with security_invoker = true
CREATE OR REPLACE VIEW public.rate_options_public_view
WITH (security_invoker = true)
AS
SELECT
  pro.id,
  pro.parent_id,
  pro.kind,
  pro.name_en,
  pro.name_bn,
  pro.mode,
  pro.unit,
  pro.unit_bn,
  pro.quote_basis_qty,
  pro.scope_en,
  pro.scope_bn,
  pro.draft_bn,
  pro.source_release_status,
  pro.active,
  pro.price_minor,
  pro.currency,
  pro.price_version,
  pro.is_recurring,
  pro.billing_period,
  pro.included_qty,
  pro.alias_of,
  pro.source_component_expression,
  pro.allowance_summary_en,
  pro.allowance_summary_bn
FROM public.published_rate_options pro;

-- 5. Enable RLS and grants on published_rate_options
ALTER TABLE public.published_rate_options ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS published_rates_public_read ON public.published_rate_options;
CREATE POLICY published_rates_public_read ON public.published_rate_options
  FOR SELECT TO anon, authenticated
  USING (true);

REVOKE ALL ON public.published_rate_options FROM PUBLIC;
REVOKE INSERT, UPDATE, DELETE ON public.published_rate_options FROM anon, authenticated;
GRANT SELECT ON public.published_rate_options TO anon, authenticated;

REVOKE ALL ON public.rate_options_public_view FROM PUBLIC;
GRANT SELECT ON public.rate_options_public_view TO anon, authenticated;

-- 6. CRITICAL SECURITY RESEAL (CIO Directive Section 04 / AG3.1):
-- Raw rate_options table is strictly sealed from anon and non-founder callers.
DROP POLICY IF EXISTS rate_options_public_read ON public.rate_options;
DROP POLICY IF EXISTS rate_options_founder_only_read ON public.rate_options;
CREATE POLICY rate_options_founder_only_read ON public.rate_options
  FOR SELECT TO authenticated
  USING (public.msit_is_founder_aal2());

REVOKE SELECT ON public.rate_options FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.rate_options FROM anon, authenticated;
