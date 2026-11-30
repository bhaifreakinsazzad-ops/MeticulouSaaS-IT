-- 0002_catalog_versioning_and_imports.sql
-- Canonical catalog taxonomy, draft/approved pricing governance, public safe view,
-- private candidate price isolation, and staging import audit tables.

CREATE TABLE IF NOT EXISTS public.departments (
  id text PRIMARY KEY,
  sequence integer NOT NULL UNIQUE,
  name_en text NOT NULL,
  name_bn text NOT NULL,
  description_en text NOT NULL DEFAULT '',
  description_bn text NOT NULL DEFAULT '',
  draft_bn boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS public.service_families (
  id text PRIMARY KEY,
  department_id text NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  name_en text NOT NULL,
  name_bn text NOT NULL,
  summary_en text NOT NULL DEFAULT '',
  summary_bn text NOT NULL DEFAULT '',
  draft_bn boolean NOT NULL DEFAULT true,
  availability text NOT NULL DEFAULT 'UNAPPROVED' CHECK (availability IN ('UNAPPROVED', 'PILOT_GATE', 'ACTIVE')),
  publication text NOT NULL DEFAULT 'DRAFT' CHECK (publication IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
  slug text NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS public.rate_options (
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
  updated_at_utc timestamptz NOT NULL DEFAULT now(),
  -- Guard: active rates must have a valid price_minor and APPROVED status
  CONSTRAINT chk_active_requires_approved_price CHECK (
    active = false OR (price_minor IS NOT NULL AND source_release_status = 'APPROVED')
  )
);

-- Private founder-only candidate pricing & internal margin notes (never exposed publicly)
CREATE TABLE IF NOT EXISTS public.rate_candidate_prices (
  rate_id text PRIMARY KEY REFERENCES public.rate_options(id) ON DELETE CASCADE,
  internal_candidate_minor bigint CHECK (internal_candidate_minor IS NULL OR internal_candidate_minor >= 0),
  internal_cost_minor bigint CHECK (internal_cost_minor IS NULL OR internal_cost_minor >= 0),
  margin_notes text NOT NULL DEFAULT '',
  founder_review_notes text NOT NULL DEFAULT '',
  updated_at_utc timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.addon_compatibility (
  addon_id text NOT NULL REFERENCES public.rate_options(id) ON DELETE CASCADE,
  parent_service_id text NOT NULL,
  PRIMARY KEY (addon_id, parent_service_id)
);

CREATE TABLE IF NOT EXISTS public.solution_components (
  solution_id text NOT NULL REFERENCES public.rate_options(id) ON DELETE CASCADE,
  component_rate_id text NOT NULL,
  scope_key text NOT NULL DEFAULT '',
  PRIMARY KEY (solution_id, component_rate_id, scope_key)
);

CREATE TABLE IF NOT EXISTS public.rate_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rate_id text NOT NULL REFERENCES public.rate_options(id) ON DELETE CASCADE,
  price_version text NOT NULL,
  price_minor bigint,
  active boolean NOT NULL,
  source_release_status text NOT NULL,
  actor_id uuid REFERENCES auth.users(id),
  created_at_utc timestamptz NOT NULL DEFAULT now(),
  UNIQUE (rate_id, price_version)
);

CREATE TABLE IF NOT EXISTS public.staging_import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_name text NOT NULL,
  source_checksum text NOT NULL,
  row_count integer NOT NULL CHECK (row_count >= 0),
  status text NOT NULL CHECK (status IN ('STAGED', 'VALIDATED', 'PUBLISHED', 'FAILED')),
  imported_by uuid REFERENCES auth.users(id),
  summary_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at_utc timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.staging_import_rows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES public.staging_import_batches(id) ON DELETE CASCADE,
  row_id text NOT NULL,
  entity_type text NOT NULL,
  payload_hash text NOT NULL,
  diff_status text NOT NULL CHECK (diff_status IN ('NEW', 'UNCHANGED', 'MODIFIED', 'REJECTED')),
  error_message text
);

CREATE TABLE IF NOT EXISTS public.catalog_publication_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES auth.users(id),
  summary text NOT NULL,
  created_at_utc timestamptz NOT NULL DEFAULT now()
);

-- Public Safe View: exposes only approved public prices (NULL price_minor if unapproved/inactive)
CREATE OR REPLACE VIEW public.rate_options_public_view AS
SELECT
  ro.id,
  ro.parent_id,
  ro.kind,
  ro.name_en,
  ro.name_bn,
  ro.mode,
  ro.unit,
  ro.unit_bn,
  ro.quote_basis_qty,
  ro.scope_en,
  ro.scope_bn,
  ro.draft_bn,
  ro.source_release_status,
  ro.active,
  CASE
    WHEN ro.active = true AND ro.source_release_status = 'APPROVED' THEN ro.price_minor
    ELSE NULL
  END AS price_minor,
  ro.currency,
  ro.price_version,
  ro.is_recurring,
  ro.billing_period,
  ro.included_qty,
  ro.alias_of,
  ro.source_component_expression,
  ro.allowance_summary_en,
  ro.allowance_summary_bn
FROM public.rate_options ro;
