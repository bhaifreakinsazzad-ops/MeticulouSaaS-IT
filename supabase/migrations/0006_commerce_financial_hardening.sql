-- 0006_commerce_financial_hardening.sql
-- Forward-only C6 hardening migration:
-- Addresses CIO-001 (server-authoritative checkout parity & strict validation),
-- CIO-002 (collision-free monotonic price versioning),
-- CIO-003 (scoped idempotency with payload fingerprinting & consistent lock ordering),
-- CIO-004 (permanent verified payment reference registry & method-aware normalization),
-- CIO-005 (payment verification & order state transition payment guards + overpayment tracking),
-- CIO-006 (partial & full refund accounting separated from operational cancellation),
-- CIO-007 (quote offer versioning, explicit policy consent, order_lines persistence & clean expiry),
-- CIO-008 (subscription billing cycles preventing infinite renewal reuse & CANCELLED reactivation),
-- CIO-009 (delivery state guards, storage path validation, superseding & unpaid completion guard),
-- CIO-011 (transactional catalog import RPC with diff reporting & approved-price preservation),
-- CIO-012 (founder payment receiver secret configuration & authorized buyer payment instructions RPC).

-- ============================================================================
-- 1. IDEMPOTENCY STORE & PAYLOAD FINGERPRINTING (CIO-003)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.idempotency_records (
  actor_id uuid NOT NULL,
  operation text NOT NULL,
  idempotency_key text NOT NULL,
  payload_hash text NOT NULL,
  response_json jsonb NOT NULL,
  created_at_utc timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (actor_id, operation, idempotency_key)
);

-- Replace global unique constraints with per-owner uniqueness to prevent cross-tenant key DoS
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_idempotency_key_key;
CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_owner_idempotency
  ON public.orders (owner_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.payment_submissions DROP CONSTRAINT IF EXISTS payment_submissions_idempotency_key_key;
CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_owner_idempotency
  ON public.payment_submissions (owner_id, idempotency_key);

CREATE OR REPLACE FUNCTION public.msit_payload_hash(p_payload jsonb)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT encode(extensions.digest(COALESCE(p_payload, '{}'::jsonb)::text, 'sha256'), 'hex');
$$;

-- Fallback if pgcrypto lives in public schema instead of extensions schema
DO $$
BEGIN
  PERFORM public.msit_payload_hash('{"ok":true}'::jsonb);
EXCEPTION WHEN undefined_function THEN
  CREATE OR REPLACE FUNCTION public.msit_payload_hash(p_payload jsonb)
  RETURNS text
  LANGUAGE sql
  IMMUTABLE
  AS $fn$
    SELECT encode(digest(COALESCE(p_payload, '{}'::jsonb)::text, 'sha256'), 'hex');
  $fn$;
END;
$$;

-- ============================================================================
-- 2. PERMANENT VERIFIED PAYMENT REFERENCE REGISTRY & NORMALIZATION (CIO-004)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.msit_normalize_payment_reference(
  p_raw text,
  p_method_id text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_trimmed text := upper(trim(COALESCE(p_raw, '')));
BEGIN
  -- MFS rails (bKash, Nagad, Upay, Rocket) use pure alphanumeric transaction IDs;
  -- strip all spaces, dashes, and separators so variants cannot bypass deduplication.
  IF p_method_id IN ('bkash', 'nagad', 'upay', 'rocket') THEN
    RETURN regexp_replace(v_trimmed, '[^A-Z0-9]', '', 'g');
  END IF;
  -- QR/Bank reference codes preserve canonical hyphens after stripping whitespace/punctuation.
  RETURN regexp_replace(v_trimmed, '[^A-Z0-9-]', '', 'g');
END;
$$;

CREATE TABLE IF NOT EXISTS public.verified_payment_references (
  method_id text NOT NULL REFERENCES public.payment_method_configs(id),
  reference_normalized text NOT NULL,
  payment_id uuid NOT NULL REFERENCES public.payment_submissions(id) ON DELETE RESTRICT,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  verified_at_utc timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (method_id, reference_normalized)
);

-- Backfill any historically verified or refunded payments so refunded refs remain permanently locked
INSERT INTO public.verified_payment_references (method_id, reference_normalized, payment_id, order_id, verified_at_utc)
SELECT
  ps.method_id,
  public.msit_normalize_payment_reference(ps.reference_raw, ps.method_id),
  ps.id,
  ps.order_id,
  COALESCE(ps.reviewed_at_utc, ps.submitted_at_utc)
FROM public.payment_submissions ps
WHERE ps.status IN ('VERIFIED', 'REFUNDED')
  AND ps.verified_amount_minor IS NOT NULL
ON CONFLICT (method_id, reference_normalized) DO NOTHING;

-- ============================================================================
-- 3. PARTIAL REFUND ACCOUNTING & OVERPAYMENT TRACKING (CIO-005, CIO-006)
-- ============================================================================

ALTER TABLE public.payment_submissions
  DROP CONSTRAINT IF EXISTS payment_submissions_status_check;

ALTER TABLE public.payment_submissions
  ADD CONSTRAINT payment_submissions_status_check
  CHECK (status IN ('SUBMITTED', 'UNDER_REVIEW', 'VERIFIED', 'PARTIALLY_REFUNDED', 'REJECTED', 'REFUNDED'));

ALTER TABLE public.payment_submissions
  ADD COLUMN IF NOT EXISTS refunded_amount_minor bigint NOT NULL DEFAULT 0 CHECK (refunded_amount_minor >= 0);

ALTER TABLE public.payment_submissions
  DROP CONSTRAINT IF EXISTS chk_refunded_lte_verified;

ALTER TABLE public.payment_submissions
  ADD CONSTRAINT chk_refunded_lte_verified
  CHECK (verified_amount_minor IS NULL OR refunded_amount_minor <= verified_amount_minor);

CREATE TABLE IF NOT EXISTS public.refund_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES public.payment_submissions(id) ON DELETE RESTRICT,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  refund_reference text NOT NULL DEFAULT '',
  reason text NOT NULL,
  actor_id uuid NOT NULL REFERENCES auth.users(id),
  idempotency_key text,
  created_at_utc timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_refund_records_payment ON public.refund_records(payment_id);
CREATE INDEX IF NOT EXISTS idx_refund_records_order ON public.refund_records(order_id);

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS overpayment_minor bigint NOT NULL DEFAULT 0 CHECK (overpayment_minor >= 0);

ALTER TABLE public.delivery_versions
  ADD COLUMN IF NOT EXISTS superseded boolean NOT NULL DEFAULT false;

-- ============================================================================
-- 4. MONOTONIC PRICE VERSIONING (CIO-002)
-- ============================================================================

CREATE SEQUENCE IF NOT EXISTS public.rate_version_seq START WITH 1000 INCREMENT BY 1;

ALTER TABLE public.rate_versions
  ADD COLUMN IF NOT EXISTS included_qty integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS billing_period text NOT NULL DEFAULT 'one_time',
  ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'fixed',
  ADD COLUMN IF NOT EXISTS scope_en text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS scope_bn text NOT NULL DEFAULT '';

-- ============================================================================
-- 5. QUOTE OFFER VERSIONING & POLICY CONSENT (CIO-007)
-- ============================================================================

ALTER TABLE public.quotes
  ADD COLUMN IF NOT EXISTS offer_version integer NOT NULL DEFAULT 1 CHECK (offer_version >= 1),
  ADD COLUMN IF NOT EXISTS accepted_snapshot_json jsonb,
  ADD COLUMN IF NOT EXISTS policy_version text,
  ADD COLUMN IF NOT EXISTS policy_accepted_at_utc timestamptz,
  ADD COLUMN IF NOT EXISTS accepted_order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL;

-- ============================================================================
-- 6. SUBSCRIPTION BILLING CYCLES & RENEWAL CONTROLS (CIO-008)
-- ============================================================================

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS billing_policy text NOT NULL DEFAULT 'FIXED_30_DAYS';

CREATE TABLE IF NOT EXISTS public.subscription_billing_cycles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES public.subscriptions(id) ON DELETE CASCADE,
  cycle_number integer NOT NULL CHECK (cycle_number >= 1),
  cycle_type text NOT NULL CHECK (cycle_type IN ('INITIAL', 'RENEWAL')),
  billing_basis text NOT NULL DEFAULT 'FIXED_30_DAYS',
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  linked_order_id uuid REFERENCES public.orders(id) ON DELETE RESTRICT,
  allocated_payment_id uuid REFERENCES public.payment_submissions(id) ON DELETE RESTRICT,
  is_free_intro boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'PENDING_PAYMENT' CHECK (
    status IN ('PENDING_PAYMENT', 'PAID_READY', 'ACTIVE', 'COMPLETED', 'CANCELLED')
  ),
  period_start_utc timestamptz,
  period_end_utc timestamptz,
  activated_by uuid REFERENCES auth.users(id),
  activated_at_utc timestamptz,
  created_at_utc timestamptz NOT NULL DEFAULT now(),
  UNIQUE (subscription_id, cycle_number)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_subscription_cycle_order
  ON public.subscription_billing_cycles (subscription_id, linked_order_id)
  WHERE linked_order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_sub_cycles_subscription ON public.subscription_billing_cycles(subscription_id);
CREATE INDEX IF NOT EXISTS idx_sub_cycles_order ON public.subscription_billing_cycles(linked_order_id);

ALTER TABLE public.renewal_requests
  ADD COLUMN IF NOT EXISTS renewal_order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cycle_id uuid REFERENCES public.subscription_billing_cycles(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_pending_renewal_per_subscription
  ON public.renewal_requests (subscription_id)
  WHERE status = 'PENDING';

-- ============================================================================
-- 7. PAYMENT METHOD SECRETS & RECEIVER GOVERNANCE (CIO-012)
-- ============================================================================

ALTER TABLE public.payment_method_secrets
  ADD COLUMN IF NOT EXISTS account_type text NOT NULL DEFAULT 'MERCHANT'
    CHECK (account_type IN ('MERCHANT', 'PERSONAL', 'PAYMENT_GATEWAY_QR', 'BANK')),
  ADD COLUMN IF NOT EXISTS destination_account text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS qr_object_key text,
  ADD COLUMN IF NOT EXISTS founder_terms_confirmed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS founder_confirmed_at_utc timestamptz;

-- Allow PAYMENT_QR in file_objects purpose
ALTER TABLE public.file_objects DROP CONSTRAINT IF EXISTS file_objects_purpose_check;
ALTER TABLE public.file_objects
  ADD CONSTRAINT file_objects_purpose_check
  CHECK (purpose IN ('PROOF', 'ASSET', 'DELIVERY', 'PAYMENT_QR'));

-- ============================================================================
-- 8. UPDATED HYDRATION HELPERS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.msit_hydrate_order_json(p_order_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT jsonb_build_object(
    'id', o.id,
    'order_code', o.order_code,
    'owner_id', o.owner_id,
    'business_name', o.business_name,
    'state', o.state,
    'lines', o.lines,
    'one_time_total_minor', o.one_time_total_minor,
    'recurring_monthly_total_minor', o.recurring_monthly_total_minor,
    'total_payable_minor', o.total_payable_minor,
    'verified_paid_minor', o.verified_paid_minor,
    'balance_due_minor', o.balance_due_minor,
    'overpayment_minor', o.overpayment_minor,
    'refunded_total_minor', COALESCE((
      SELECT SUM(le.amount_minor)::bigint
      FROM public.verified_ledger_entries le
      WHERE le.order_id = o.id AND le.entry_type = 'DEBIT_REFUND'
    ), 0),
    'policy_version', o.policy_version,
    'policy_accepted_at_utc', o.policy_accepted_at_utc,
    'brief_summary', o.brief_summary,
    'is_demo', o.is_demo,
    'revision_allowance', o.revision_allowance,
    'revisions_used', o.revisions_used,
    'created_at_utc', o.created_at_utc,
    'updated_at_utc', o.updated_at_utc,
    'events', COALESCE((
      SELECT jsonb_agg(to_jsonb(e) ORDER BY e.created_at_utc ASC)
      FROM public.order_events e WHERE e.order_id = o.id
    ), '[]'::jsonb),
    'deliveries', COALESCE((
      SELECT jsonb_agg(to_jsonb(d) ORDER BY d.published_at_utc ASC NULLS LAST)
      FROM public.delivery_versions d WHERE d.order_id = o.id
    ), '[]'::jsonb)
  )
  FROM public.orders o
  WHERE o.id = p_order_id;
$$;

CREATE OR REPLACE FUNCTION public.msit_hydrate_subscription_json(p_subscription_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT jsonb_build_object(
    'id', s.id,
    'owner_id', s.owner_id,
    'plan_id', s.plan_id,
    'plan_name_en', s.plan_name_en,
    'plan_name_bn', s.plan_name_bn,
    'status', s.status,
    'monthly_amount_minor', s.monthly_amount_minor,
    'period_start_utc', s.period_start_utc,
    'period_end_utc', s.period_end_utc,
    'allowance_summary_en', s.allowance_summary_en,
    'allowance_summary_bn', s.allowance_summary_bn,
    'linked_order_id', s.linked_order_id,
    'renewal_requested', s.renewal_requested,
    'billing_policy', s.billing_policy,
    'is_demo', s.is_demo,
    'pending_renewal_order_id', (
      SELECT rr.renewal_order_id
      FROM public.renewal_requests rr
      WHERE rr.subscription_id = s.id AND rr.status = 'PENDING'
      LIMIT 1
    ),
    'cycles', COALESCE((
      SELECT jsonb_agg(to_jsonb(c) ORDER BY c.cycle_number ASC)
      FROM public.subscription_billing_cycles c
      WHERE c.subscription_id = s.id
    ), '[]'::jsonb)
  )
  FROM public.subscriptions s
  WHERE s.id = p_subscription_id;
$$;

-- ============================================================================
-- 9. HARDENED RPC: rpc_create_order (CIO-001, CIO-003)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.rpc_create_order(
  p_items jsonb,
  p_brief_summary text,
  p_policy_accepted boolean,
  p_policy_version text,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_payload_hash text;
  v_idem public.idempotency_records%ROWTYPE;
  v_active_policy text;
  v_biz_name text;
  v_item jsonb;
  v_rate public.rate_options%ROWTYPE;
  v_svc public.service_families%ROWTYPE;
  v_addon jsonb;
  v_addon_row public.rate_options%ROWTYPE;
  v_qty_text text;
  v_qty integer;
  v_billable integer;
  v_unit_minor bigint;
  v_line_total bigint;
  v_one_time_total bigint := 0;
  v_monthly_total bigint := 0;
  v_lines jsonb := '[]'::jsonb;
  v_seen_rates text[] := ARRAY[]::text[];
  v_seen_aliases text[] := ARRAY[]::text[];
  v_seen_scope_keys text[] := ARRAY[]::text[];
  v_seen_addons text[];
  v_has_launchsite boolean := false;
  v_solution_comp_ids text[] := ARRAY[]::text[];
  v_comp_id text;
  v_order_id uuid;
  v_order_code text;
  v_total_payable bigint;
  v_response jsonb;
  v_safe_max_minor constant bigint := 100000000000;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED: Sign in required.';
  END IF;
  IF p_policy_accepted IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'VALIDATION: Policy acceptance is required.';
  END IF;
  IF char_length(trim(COALESCE(p_brief_summary, ''))) < 5 THEN
    RAISE EXCEPTION 'VALIDATION: Project brief must be at least 5 characters.';
  END IF;

  -- Scoped idempotency check with payload fingerprint validation
  IF p_idempotency_key IS NOT NULL AND char_length(trim(p_idempotency_key)) > 0 THEN
    v_payload_hash := public.msit_payload_hash(jsonb_build_object(
      'items', p_items,
      'brief_summary', trim(p_brief_summary),
      'policy_accepted', p_policy_accepted,
      'policy_version', p_policy_version
    ));
    SELECT * INTO v_idem
    FROM public.idempotency_records
    WHERE actor_id = v_uid AND operation = 'CREATE_ORDER' AND idempotency_key = trim(p_idempotency_key);
    IF FOUND THEN
      IF v_idem.payload_hash <> v_payload_hash THEN
        RAISE EXCEPTION 'CONFLICT: Idempotency key already used with a different order payload.';
      END IF;
      RETURN v_idem.response_json;
    END IF;
  END IF;

  SELECT universal_policy_version INTO v_active_policy FROM public.content_settings WHERE id = 1;
  IF v_active_policy IS NULL OR p_policy_version IS DISTINCT FROM v_active_policy THEN
    RAISE EXCEPTION 'PRICE_CHANGED: Active policy version mismatch.';
  END IF;

  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'VALIDATION: Cart cannot be empty.';
  END IF;
  IF jsonb_array_length(p_items) > 25 THEN
    RAISE EXCEPTION 'VALIDATION: Cart exceeds maximum limit of 25 items.';
  END IF;

  v_biz_name := public.msit_ensure_business(v_uid);

  -- Pass 1: collect solution component rate IDs for overlap checking
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    IF (v_item ->> 'rate_id') IS NOT NULL THEN
      SELECT array_agg(sc.component_rate_id) INTO v_seen_addons
      FROM public.solution_components sc
      WHERE sc.solution_id = (v_item ->> 'rate_id');
      IF v_seen_addons IS NOT NULL THEN
        v_solution_comp_ids := v_solution_comp_ids || v_seen_addons;
      END IF;
    END IF;
  END LOOP;

  -- Pass 2: validate every item & add-on strictly against server catalog
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    -- Reject client-supplied pricing override tampering
    IF COALESCE((v_item ->> 'discount_percent')::numeric, 0) <> 0
       OR COALESCE((v_item ->> 'external_cost_minor')::numeric, 0) <> 0
       OR COALESCE((v_item ->> 'tax_minor')::numeric, 0) <> 0 THEN
      RAISE EXCEPTION 'VALIDATION: Client-supplied discount, tax, or external cost overrides are not allowed.';
    END IF;

    SELECT * INTO v_rate FROM public.rate_options WHERE id = (v_item ->> 'rate_id');
    IF NOT FOUND THEN
      RAISE EXCEPTION 'NOT_FOUND: Rate % does not exist.', COALESCE(v_item ->> 'rate_id', 'unknown');
    END IF;
    IF v_rate.kind = 'ADDON' THEN
      RAISE EXCEPTION 'VALIDATION: Add-on % must be attached to a compatible parent service.', v_rate.id;
    END IF;

    IF v_rate.id = ANY(v_seen_rates) THEN
      RAISE EXCEPTION 'CONFLICT: Duplicate rate_id % in cart.', v_rate.id;
    END IF;
    v_seen_rates := array_append(v_seen_rates, v_rate.id);

    -- Check alias exclusivity & K01 <-> W03-LAUNCHSITE
    IF v_rate.id IN ('K01', 'W03-LAUNCHSITE') OR COALESCE(v_rate.alias_of, '') IN ('K01', 'W03-LAUNCHSITE') THEN
      IF v_has_launchsite THEN
        RAISE EXCEPTION 'CONFLICT: K01 (LaunchSite) and W03-LAUNCHSITE cannot be billed together.';
      END IF;
      v_has_launchsite := true;
    END IF;
    IF v_rate.alias_of IS NOT NULL AND (v_rate.alias_of = ANY(v_seen_rates) OR v_rate.alias_of = ANY(v_seen_aliases)) THEN
      RAISE EXCEPTION 'CONFLICT: Rate % duplicates alias %.', v_rate.id, v_rate.alias_of;
    END IF;
    IF v_rate.alias_of IS NOT NULL THEN
      v_seen_aliases := array_append(v_seen_aliases, v_rate.alias_of);
    END IF;

    -- Check package-component overlap
    IF v_rate.kind <> 'SOLUTION' AND v_rate.id = ANY(v_solution_comp_ids) THEN
      RAISE EXCEPTION 'CONFLICT: Rate % is already included inside a selected signature solution.', v_rate.id;
    END IF;

    -- Scope key duplicate guard
    IF NULLIF(trim(COALESCE(v_item ->> 'scope_key', '')), '') IS NOT NULL THEN
      IF trim(v_item ->> 'scope_key') = ANY(v_seen_scope_keys) THEN
        RAISE EXCEPTION 'CONFLICT: Duplicate scope key % cannot be billed twice.', trim(v_item ->> 'scope_key');
      END IF;
      v_seen_scope_keys := array_append(v_seen_scope_keys, trim(v_item ->> 'scope_key'));
    END IF;

    IF v_rate.parent_id <> COALESCE(v_item ->> 'parent_id', '') THEN
      RAISE EXCEPTION 'VALIDATION: Parent mismatch for rate %.', v_rate.id;
    END IF;

    -- Validate parent service family availability & publication for CORE services
    IF v_rate.kind = 'CORE' THEN
      SELECT * INTO v_svc FROM public.service_families WHERE id = v_rate.parent_id;
      IF NOT FOUND OR v_svc.availability <> 'ACTIVE' OR v_svc.publication <> 'PUBLISHED' THEN
        RAISE EXCEPTION 'RATE_NOT_APPROVED: Parent service % is not active and published for checkout.', v_rate.parent_id;
      END IF;
    END IF;

    IF v_rate.active IS DISTINCT FROM true OR v_rate.source_release_status <> 'APPROVED' OR v_rate.price_minor IS NULL THEN
      RAISE EXCEPTION 'RATE_NOT_APPROVED: Rate % is not approved for instant checkout.', v_rate.id;
    END IF;
    IF v_rate.mode NOT IN ('fixed', 'unit', 'hourly') THEN
      RAISE EXCEPTION 'RATE_NOT_APPROVED: Rate mode % requires quote workflow.', v_rate.mode;
    END IF;
    IF (v_item ->> 'snapshot_price_version') IS DISTINCT FROM v_rate.price_version
       OR (v_item ->> 'snapshot_unit_price_minor') IS NULL
       OR (v_item ->> 'snapshot_unit_price_minor') !~ '^\d+$'
       OR (v_item ->> 'snapshot_unit_price_minor')::bigint IS DISTINCT FROM v_rate.price_minor THEN
      RAISE EXCEPTION 'PRICE_CHANGED: Snapshot mismatch for %.', v_rate.id;
    END IF;

    -- Strict integer quantity validation (reject malformed/negative/fractional/out-of-range; never clamp!)
    v_qty_text := v_item ->> 'requested_qty';
    IF v_qty_text IS NULL OR v_qty_text !~ '^[1-9][0-9]*$' THEN
      RAISE EXCEPTION 'VALIDATION: Invalid requested_qty for %; must be a positive integer.', v_rate.id;
    END IF;
    v_qty := v_qty_text::integer;
    IF v_qty < 1 OR v_qty > 10000 THEN
      RAISE EXCEPTION 'VALIDATION: requested_qty for % must be between 1 and 10000.', v_rate.id;
    END IF;

    v_billable := GREATEST(0, v_qty - COALESCE(v_rate.included_qty, 0));
    v_unit_minor := v_rate.price_minor;
    IF v_unit_minor < 0 OR (v_billable > 0 AND v_unit_minor > (v_safe_max_minor / v_billable)) THEN
      RAISE EXCEPTION 'VALIDATION: Price calculation overflow for %.', v_rate.id;
    END IF;
    v_line_total := v_unit_minor * v_billable;

    IF v_rate.is_recurring OR v_rate.billing_period = 'month' THEN
      v_monthly_total := v_monthly_total + v_line_total;
    ELSE
      v_one_time_total := v_one_time_total + v_line_total;
    END IF;

    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'rate_id', v_rate.id,
      'name_en', v_rate.name_en,
      'mode', v_rate.mode,
      'unit', v_rate.unit,
      'requested_qty', v_qty,
      'included_qty', COALESCE(v_rate.included_qty, 0),
      'billable_qty', v_billable,
      'unit_price_minor', v_unit_minor,
      'discount_minor', 0,
      'service_amount_minor', v_line_total,
      'external_cost_minor', 0,
      'tax_minor', 0,
      'line_total_minor', v_line_total,
      'is_recurring', (v_rate.is_recurring OR v_rate.billing_period = 'month'),
      'instant_checkout_eligible', true,
      'requires_quote', false,
      'price_version', v_rate.price_version,
      'stale_price_detected', false,
      'warnings', '[]'::jsonb
    ));

    -- Strictly validate compatible add-ons server-side (snapshot, dedup, mode, qty, recurring)
    v_seen_addons := ARRAY[]::text[];
    IF v_item ? 'addons' AND jsonb_typeof(v_item -> 'addons') = 'array' THEN
      FOR v_addon IN SELECT * FROM jsonb_array_elements(v_item -> 'addons')
      LOOP
        SELECT * INTO v_addon_row FROM public.rate_options WHERE id = (v_addon ->> 'addon_id') AND kind = 'ADDON';
        IF NOT FOUND THEN
          RAISE EXCEPTION 'NOT_FOUND: Add-on % does not exist.', COALESCE(v_addon ->> 'addon_id', 'unknown');
        END IF;
        IF v_addon_row.id = ANY(v_seen_addons) THEN
          RAISE EXCEPTION 'CONFLICT: Duplicate add-on % on item %.', v_addon_row.id, v_rate.id;
        END IF;
        v_seen_addons := array_append(v_seen_addons, v_addon_row.id);

        IF NOT EXISTS (
          SELECT 1 FROM public.addon_compatibility ac
          WHERE ac.addon_id = v_addon_row.id AND ac.parent_service_id = v_rate.parent_id
        ) THEN
          RAISE EXCEPTION 'INCOMPATIBLE_ADDON: Add-on % is incompatible with %.', v_addon_row.id, v_rate.parent_id;
        END IF;

        IF v_addon_row.active IS DISTINCT FROM true OR v_addon_row.source_release_status <> 'APPROVED' OR v_addon_row.price_minor IS NULL THEN
          RAISE EXCEPTION 'RATE_NOT_APPROVED: Add-on % requires quote.', v_addon_row.id;
        END IF;
        IF v_addon_row.mode NOT IN ('fixed', 'unit', 'hourly') THEN
          RAISE EXCEPTION 'RATE_NOT_APPROVED: Add-on mode % requires quote workflow.', v_addon_row.mode;
        END IF;

        -- Strict add-on snapshot validation (reject stale or missing snapshot!)
        IF (v_addon ->> 'snapshot_price_version') IS DISTINCT FROM v_addon_row.price_version
           OR (v_addon ->> 'snapshot_unit_price_minor') IS NULL
           OR (v_addon ->> 'snapshot_unit_price_minor') !~ '^\d+$'
           OR (v_addon ->> 'snapshot_unit_price_minor')::bigint IS DISTINCT FROM v_addon_row.price_minor THEN
          RAISE EXCEPTION 'PRICE_CHANGED: Snapshot mismatch for add-on %.', v_addon_row.id;
        END IF;

        v_qty_text := v_addon ->> 'requested_qty';
        IF v_qty_text IS NULL OR v_qty_text !~ '^[1-9][0-9]*$' THEN
          RAISE EXCEPTION 'VALIDATION: Invalid requested_qty for add-on %.', v_addon_row.id;
        END IF;
        v_qty := v_qty_text::integer;
        IF v_qty < 1 OR v_qty > 1000 THEN
          RAISE EXCEPTION 'VALIDATION: requested_qty for add-on % must be between 1 and 1000.', v_addon_row.id;
        END IF;

        v_billable := GREATEST(0, v_qty - COALESCE(v_addon_row.included_qty, 0));
        IF v_addon_row.price_minor < 0 OR (v_billable > 0 AND v_addon_row.price_minor > (v_safe_max_minor / v_billable)) THEN
          RAISE EXCEPTION 'VALIDATION: Price calculation overflow for add-on %.', v_addon_row.id;
        END IF;
        v_line_total := v_addon_row.price_minor * v_billable;

        IF v_addon_row.is_recurring OR v_addon_row.billing_period = 'month' THEN
          v_monthly_total := v_monthly_total + v_line_total;
        ELSE
          v_one_time_total := v_one_time_total + v_line_total;
        END IF;

        v_lines := v_lines || jsonb_build_array(jsonb_build_object(
          'rate_id', v_addon_row.id,
          'name_en', '+ ' || v_addon_row.name_en,
          'mode', v_addon_row.mode,
          'unit', v_addon_row.unit,
          'requested_qty', v_qty,
          'included_qty', COALESCE(v_addon_row.included_qty, 0),
          'billable_qty', v_billable,
          'unit_price_minor', v_addon_row.price_minor,
          'discount_minor', 0,
          'service_amount_minor', v_line_total,
          'external_cost_minor', 0,
          'tax_minor', 0,
          'line_total_minor', v_line_total,
          'is_recurring', (v_addon_row.is_recurring OR v_addon_row.billing_period = 'month'),
          'instant_checkout_eligible', true,
          'requires_quote', false,
          'price_version', v_addon_row.price_version,
          'stale_price_detected', false,
          'warnings', '[]'::jsonb
        ));
      END LOOP;
    END IF;
  END LOOP;

  v_total_payable := v_one_time_total + v_monthly_total;
  IF v_total_payable <= 0 THEN
    RAISE EXCEPTION 'VALIDATION: Payable order total must exceed zero.';
  END IF;

  v_order_code := 'MSIT-' || to_char(now(), 'YYYY') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO public.orders (
    order_code, owner_id, business_name, state, lines,
    one_time_total_minor, recurring_monthly_total_minor, total_payable_minor,
    verified_paid_minor, balance_due_minor, overpayment_minor, policy_version, policy_accepted_at_utc,
    brief_summary, is_demo, idempotency_key
  )
  VALUES (
    v_order_code, v_uid, v_biz_name, 'AWAITING_PAYMENT', v_lines,
    v_one_time_total, v_monthly_total, v_total_payable,
    0, v_total_payable, 0, p_policy_version, now(),
    trim(p_brief_summary), false, NULLIF(trim(COALESCE(p_idempotency_key, '')), '')
  )
  RETURNING id INTO v_order_id;

  INSERT INTO public.order_lines (
    order_id, rate_id, name_en, mode, unit, requested_qty,
    included_qty, billable_qty, unit_price_minor, line_total_minor, price_version
  )
  SELECT
    v_order_id,
    l ->> 'rate_id',
    l ->> 'name_en',
    l ->> 'mode',
    l ->> 'unit',
    (l ->> 'requested_qty')::integer,
    (l ->> 'included_qty')::integer,
    (l ->> 'billable_qty')::integer,
    (l ->> 'unit_price_minor')::bigint,
    (l ->> 'line_total_minor')::bigint,
    l ->> 'price_version'
  FROM jsonb_array_elements(v_lines) l;

  INSERT INTO public.order_events (order_id, from_state, to_state, actor_role, reason)
  VALUES (v_order_id, NULL, 'AWAITING_PAYMENT', 'CUSTOMER', 'Order created after server price validation and policy consent.');

  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (v_uid, 'CUSTOMER', 'ORDER_CREATED', 'ORDER', v_order_id::text, 'Created order ' || v_order_code);

  v_response := public.msit_hydrate_order_json(v_order_id);

  IF p_idempotency_key IS NOT NULL AND char_length(trim(p_idempotency_key)) > 0 THEN
    INSERT INTO public.idempotency_records (actor_id, operation, idempotency_key, payload_hash, response_json)
    VALUES (v_uid, 'CREATE_ORDER', trim(p_idempotency_key), v_payload_hash, v_response)
    ON CONFLICT (actor_id, operation, idempotency_key) DO NOTHING;
  END IF;

  RETURN v_response;
END;
$$;

-- ============================================================================
-- 10. HARDENED QUOTE OFFER & ACCEPTANCE RPCs (CIO-007)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.rpc_admin_offer_quote(
  p_quote_id uuid,
  p_offered_amount_minor bigint,
  p_offer_notes text,
  p_expiry_days integer DEFAULT 14
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_quote public.quotes%ROWTYPE;
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;
  IF p_offered_amount_minor IS NULL OR p_offered_amount_minor <= 0 THEN
    RAISE EXCEPTION 'VALIDATION: Offered amount must be positive.';
  END IF;

  UPDATE public.quotes
  SET state = 'OFFERED',
      offered_amount_minor = p_offered_amount_minor,
      offer_notes = trim(COALESCE(p_offer_notes, '')),
      offer_version = CASE WHEN state = 'OFFERED' THEN offer_version + 1 ELSE offer_version END,
      expires_at_utc = now() + (GREATEST(1, LEAST(90, COALESCE(p_expiry_days, 14))) || ' days')::interval
  WHERE id = p_quote_id AND state IN ('REQUESTED', 'OFFERED')
  RETURNING * INTO v_quote;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Quote not found or already accepted/expired.';
  END IF;

  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (v_uid, 'FOUNDER_ADMIN', 'QUOTE_OFFERED', 'QUOTE', v_quote.id::text, 'Offered ' || p_offered_amount_minor::text || ' minor (v' || v_quote.offer_version::text || ')');

  RETURN to_jsonb(v_quote);
END;
$$;

-- Remove old 2-arg signature so explicit policy consent can never be bypassed
DROP FUNCTION IF EXISTS public.rpc_accept_quote(uuid, text);

CREATE OR REPLACE FUNCTION public.rpc_accept_quote(
  p_quote_id uuid,
  p_policy_accepted boolean,
  p_policy_version text,
  p_expected_offer_version integer DEFAULT NULL,
  p_expected_amount_minor bigint DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_payload_hash text;
  v_idem public.idempotency_records%ROWTYPE;
  v_quote public.quotes%ROWTYPE;
  v_active_policy text;
  v_order_id uuid;
  v_order_code text;
  v_lines jsonb;
  v_response jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED: Sign in required.'; END IF;
  IF p_policy_accepted IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'VALIDATION: Explicit policy consent is required to accept a quote.';
  END IF;

  IF p_idempotency_key IS NOT NULL AND char_length(trim(p_idempotency_key)) > 0 THEN
    v_payload_hash := public.msit_payload_hash(jsonb_build_object(
      'quote_id', p_quote_id,
      'policy_accepted', p_policy_accepted,
      'policy_version', p_policy_version,
      'expected_offer_version', p_expected_offer_version,
      'expected_amount_minor', p_expected_amount_minor
    ));
    SELECT * INTO v_idem
    FROM public.idempotency_records
    WHERE actor_id = v_uid AND operation = 'ACCEPT_QUOTE' AND idempotency_key = trim(p_idempotency_key);
    IF FOUND THEN
      IF v_idem.payload_hash <> v_payload_hash THEN
        RAISE EXCEPTION 'CONFLICT: Idempotency key already used for a different quote acceptance.';
      END IF;
      RETURN v_idem.response_json;
    END IF;
  END IF;

  SELECT universal_policy_version INTO v_active_policy FROM public.content_settings WHERE id = 1;
  IF v_active_policy IS NULL OR p_policy_version IS DISTINCT FROM v_active_policy THEN
    RAISE EXCEPTION 'PRICE_CHANGED: Active policy version mismatch.';
  END IF;

  SELECT * INTO v_quote FROM public.quotes WHERE id = p_quote_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Quote not found.'; END IF;
  IF v_quote.owner_id <> v_uid THEN RAISE EXCEPTION 'FORBIDDEN: Cannot accept another tenant quote.'; END IF;
  IF v_quote.state <> 'OFFERED' OR v_quote.offered_amount_minor IS NULL THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Quote is not in OFFERED state.';
  END IF;

  -- Clean expiry enforcement: never rely on a rolled-back UPDATE
  IF v_quote.expires_at_utc <= now() THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Quote offer expired on %.', v_quote.expires_at_utc;
  END IF;

  IF p_expected_offer_version IS NOT NULL AND p_expected_offer_version <> v_quote.offer_version THEN
    RAISE EXCEPTION 'PRICE_CHANGED: Quote offer version changed; refresh before accepting.';
  END IF;
  IF p_expected_amount_minor IS NOT NULL AND p_expected_amount_minor <> v_quote.offered_amount_minor THEN
    RAISE EXCEPTION 'PRICE_CHANGED: Quote offered amount changed; refresh before accepting.';
  END IF;

  v_order_code := 'MSIT-' || to_char(now(), 'YYYY') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  v_lines := jsonb_build_array(jsonb_build_object(
    'rate_id', v_quote.quote_code,
    'name_en', 'Accepted Custom Quote (v' || v_quote.offer_version::text || ')',
    'mode', 'quote',
    'unit', 'project',
    'requested_qty', 1,
    'included_qty', 0,
    'billable_qty', 1,
    'unit_price_minor', v_quote.offered_amount_minor,
    'discount_minor', 0,
    'service_amount_minor', v_quote.offered_amount_minor,
    'external_cost_minor', 0,
    'tax_minor', 0,
    'line_total_minor', v_quote.offered_amount_minor,
    'is_recurring', false,
    'instant_checkout_eligible', true,
    'requires_quote', false,
    'price_version', 'quote-v' || v_quote.offer_version::text,
    'stale_price_detected', false,
    'warnings', '[]'::jsonb
  ));

  INSERT INTO public.orders (
    order_code, owner_id, business_name, state, lines,
    one_time_total_minor, recurring_monthly_total_minor, total_payable_minor,
    verified_paid_minor, balance_due_minor, overpayment_minor, policy_version, policy_accepted_at_utc,
    brief_summary, is_demo, idempotency_key
  ) VALUES (
    v_order_code, v_uid, v_quote.business_name, 'AWAITING_PAYMENT', v_lines,
    v_quote.offered_amount_minor, 0, v_quote.offered_amount_minor,
    0, v_quote.offered_amount_minor, 0, p_policy_version, now(),
    v_quote.brief_notes, false, COALESCE(NULLIF(trim(COALESCE(p_idempotency_key, '')), ''), 'qt-' || v_quote.id::text)
  )
  RETURNING id INTO v_order_id;

  -- Persist normalized order_lines rows for quote-derived orders
  INSERT INTO public.order_lines (
    order_id, rate_id, name_en, mode, unit, requested_qty,
    included_qty, billable_qty, unit_price_minor, line_total_minor, price_version
  ) VALUES (
    v_order_id, v_quote.quote_code, 'Accepted Custom Quote (v' || v_quote.offer_version::text || ')',
    'quote', 'project', 1, 0, 1, v_quote.offered_amount_minor, v_quote.offered_amount_minor,
    'quote-v' || v_quote.offer_version::text
  );

  UPDATE public.quotes
  SET state = 'ACCEPTED',
      policy_version = p_policy_version,
      policy_accepted_at_utc = now(),
      accepted_order_id = v_order_id,
      accepted_snapshot_json = jsonb_build_object(
        'offer_version', v_quote.offer_version,
        'offered_amount_minor', v_quote.offered_amount_minor,
        'offer_notes', COALESCE(v_quote.offer_notes, ''),
        'items', v_quote.items,
        'policy_version', p_policy_version,
        'accepted_at_utc', now()
      )
  WHERE id = p_quote_id;

  INSERT INTO public.order_events (order_id, from_state, to_state, actor_role, reason)
  VALUES (v_order_id, NULL, 'AWAITING_PAYMENT', 'CUSTOMER', 'Accepted founder quote ' || v_quote.quote_code || ' (v' || v_quote.offer_version::text || ')');

  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (v_uid, 'CUSTOMER', 'QUOTE_ACCEPTED', 'QUOTE', v_quote.id::text, 'Accepted ' || v_quote.quote_code || ' -> ' || v_order_code);

  v_response := public.msit_hydrate_order_json(v_order_id);

  IF p_idempotency_key IS NOT NULL AND char_length(trim(p_idempotency_key)) > 0 THEN
    INSERT INTO public.idempotency_records (actor_id, operation, idempotency_key, payload_hash, response_json)
    VALUES (v_uid, 'ACCEPT_QUOTE', trim(p_idempotency_key), v_payload_hash, v_response)
    ON CONFLICT (actor_id, operation, idempotency_key) DO NOTHING;
  END IF;

  RETURN v_response;
END;
$$;

-- ============================================================================
-- 11. HARDENED PAYMENT SUBMISSION, VERIFICATION & PARTIAL REFUNDS (CIO-003..006, 013)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.rpc_submit_payment(
  p_order_id uuid,
  p_method_id text,
  p_reference_raw text,
  p_submitted_amount_minor bigint,
  p_proof_file_name text DEFAULT NULL,
  p_proof_object_key text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_payload_hash text;
  v_idem public.idempotency_records%ROWTYPE;
  v_ord public.orders%ROWTYPE;
  v_ref_norm text;
  v_method_enabled boolean;
  v_dup boolean := false;
  v_mismatch boolean := false;
  v_mismatch_type text := 'EXACT';
  v_pay public.payment_submissions%ROWTYPE;
  v_expected_prefix text;
  v_response jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED: Sign in required.'; END IF;

  IF p_idempotency_key IS NOT NULL AND char_length(trim(p_idempotency_key)) > 0 THEN
    v_payload_hash := public.msit_payload_hash(jsonb_build_object(
      'order_id', p_order_id,
      'method_id', p_method_id,
      'reference_raw', trim(COALESCE(p_reference_raw, '')),
      'submitted_amount_minor', p_submitted_amount_minor,
      'proof_object_key', COALESCE(p_proof_object_key, '')
    ));
    SELECT * INTO v_idem
    FROM public.idempotency_records
    WHERE actor_id = v_uid AND operation = 'SUBMIT_PAYMENT' AND idempotency_key = trim(p_idempotency_key);
    IF FOUND THEN
      IF v_idem.payload_hash <> v_payload_hash THEN
        RAISE EXCEPTION 'CONFLICT: Idempotency key already used with different payment details.';
      END IF;
      RETURN v_idem.response_json;
    END IF;
  END IF;

  SELECT * INTO v_ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Order not found.'; END IF;
  IF v_ord.owner_id <> v_uid THEN RAISE EXCEPTION 'FORBIDDEN: Cannot submit payment for another tenant order.'; END IF;
  IF v_ord.state NOT IN ('AWAITING_PAYMENT', 'PAYMENT_REVIEW', 'CONFIRMED') THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Order state % does not accept payments.', v_ord.state;
  END IF;
  IF v_ord.balance_due_minor <= 0 THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Order has no remaining payable balance.';
  END IF;

  SELECT enabled INTO v_method_enabled FROM public.payment_method_configs WHERE id = p_method_id;
  IF COALESCE(v_method_enabled, false) = false THEN
    RAISE EXCEPTION 'VALIDATION: Payment method % is not enabled.', p_method_id;
  END IF;

  v_ref_norm := public.msit_normalize_payment_reference(p_reference_raw, p_method_id);
  IF char_length(v_ref_norm) < 4 THEN
    RAISE EXCEPTION 'VALIDATION: Reference must contain at least 4 valid characters.';
  END IF;
  IF p_submitted_amount_minor IS NULL OR p_submitted_amount_minor <= 0 THEN
    RAISE EXCEPTION 'VALIDATION: Submitted amount must be greater than zero.';
  END IF;

  -- Validate proof object key strictly scoped to caller + order (CIO-013)
  IF p_proof_object_key IS NOT NULL AND char_length(trim(p_proof_object_key)) > 0 THEN
    v_expected_prefix := 'owners/' || v_uid::text || '/orders/' || p_order_id::text || '/proofs/';
    IF position('..' IN p_proof_object_key) > 0
       OR left(p_proof_object_key, char_length(v_expected_prefix)) <> v_expected_prefix THEN
      RAISE EXCEPTION 'FORBIDDEN: Invalid proof storage object path.';
    END IF;
    IF lower(p_proof_object_key) !~ '\.(png|jpg|jpeg|webp|pdf)$' THEN
      RAISE EXCEPTION 'VALIDATION: Proof file extension is not permitted.';
    END IF;
  END IF;

  -- Check permanent verified reference registry (never leaks owner or order ID!)
  IF EXISTS (
    SELECT 1 FROM public.verified_payment_references
    WHERE method_id = p_method_id AND reference_normalized = v_ref_norm
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_REFERENCE: This payment reference has already been used and cannot be reused.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.payment_submissions
    WHERE method_id = p_method_id
      AND reference_normalized = v_ref_norm
      AND status IN ('SUBMITTED', 'UNDER_REVIEW')
  ) INTO v_dup;

  IF p_submitted_amount_minor < v_ord.balance_due_minor THEN
    v_mismatch := true;
    v_mismatch_type := 'UNDERPAYMENT';
  ELSIF p_submitted_amount_minor > v_ord.balance_due_minor THEN
    v_mismatch := true;
    v_mismatch_type := 'OVERPAYMENT';
  END IF;

  INSERT INTO public.payment_submissions (
    order_id, owner_id, method_id, reference_raw, reference_normalized,
    submitted_amount_minor, expected_amount_minor, proof_file_name, proof_object_key,
    status, duplicate_warning, amount_mismatch_warning, mismatch_type, idempotency_key
  ) VALUES (
    p_order_id, v_uid, p_method_id, trim(p_reference_raw), v_ref_norm,
    p_submitted_amount_minor, v_ord.balance_due_minor, p_proof_file_name, p_proof_object_key,
    'SUBMITTED', v_dup, v_mismatch, v_mismatch_type,
    COALESCE(NULLIF(trim(COALESCE(p_idempotency_key, '')), ''), gen_random_uuid()::text)
  )
  RETURNING * INTO v_pay;

  IF p_proof_object_key IS NOT NULL AND char_length(trim(p_proof_object_key)) > 0 THEN
    INSERT INTO public.file_objects (owner_id, purpose, object_key, file_name, mime_type, size_bytes)
    VALUES (
      v_uid, 'PROOF', trim(p_proof_object_key),
      COALESCE(NULLIF(trim(COALESCE(p_proof_file_name, '')), ''), 'proof'),
      CASE WHEN lower(p_proof_object_key) LIKE '%.pdf' THEN 'application/pdf' ELSE 'image/png' END,
      1
    )
    ON CONFLICT (object_key) DO NOTHING;
  END IF;

  IF v_ord.state = 'AWAITING_PAYMENT' THEN
    UPDATE public.orders SET state = 'PAYMENT_REVIEW', updated_at_utc = now() WHERE id = p_order_id;
    INSERT INTO public.order_events (order_id, from_state, to_state, actor_role, reason)
    VALUES (p_order_id, v_ord.state, 'PAYMENT_REVIEW', 'CUSTOMER', 'Submitted manual reference ' || v_ref_norm);
  END IF;

  v_response := to_jsonb(v_pay);

  IF p_idempotency_key IS NOT NULL AND char_length(trim(p_idempotency_key)) > 0 THEN
    INSERT INTO public.idempotency_records (actor_id, operation, idempotency_key, payload_hash, response_json)
    VALUES (v_uid, 'SUBMIT_PAYMENT', trim(p_idempotency_key), v_payload_hash, v_response)
    ON CONFLICT (actor_id, operation, idempotency_key) DO NOTHING;
  END IF;

  RETURN v_response;
END;
$$;

-- Replace verify payment with consistent lock ordering, order state guard, permanent ref lock,
-- overpayment tracking, idempotency, and subscription cycle allocation
DROP FUNCTION IF EXISTS public.rpc_admin_verify_payment(uuid, bigint, text);

CREATE OR REPLACE FUNCTION public.rpc_admin_verify_payment(
  p_payment_id uuid,
  p_verified_amount_minor bigint,
  p_ledger_note text,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_payload_hash text;
  v_idem public.idempotency_records%ROWTYPE;
  v_order_id uuid;
  v_pay public.payment_submissions%ROWTYPE;
  v_ord public.orders%ROWTYPE;
  v_rcpt public.receipts%ROWTYPE;
  v_net_paid bigint;
  v_new_due bigint;
  v_overpay bigint;
  v_next_state text;
  v_line jsonb;
  v_plan public.rate_options%ROWTYPE;
  v_sub_id uuid;
  v_response jsonb;
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;
  IF char_length(trim(COALESCE(p_ledger_note, ''))) < 5 THEN
    RAISE EXCEPTION 'VALIDATION: Explicit ledger verification note required (min 5 chars).';
  END IF;
  IF p_verified_amount_minor IS NULL OR p_verified_amount_minor <= 0 THEN
    RAISE EXCEPTION 'VALIDATION: Verified amount must be positive.';
  END IF;

  IF p_idempotency_key IS NOT NULL AND char_length(trim(p_idempotency_key)) > 0 THEN
    v_payload_hash := public.msit_payload_hash(jsonb_build_object(
      'payment_id', p_payment_id,
      'verified_amount_minor', p_verified_amount_minor,
      'ledger_note', trim(p_ledger_note)
    ));
    SELECT * INTO v_idem
    FROM public.idempotency_records
    WHERE actor_id = v_uid AND operation = 'ADMIN_VERIFY_PAYMENT' AND idempotency_key = trim(p_idempotency_key);
    IF FOUND THEN
      IF v_idem.payload_hash <> v_payload_hash THEN
        RAISE EXCEPTION 'CONFLICT: Idempotency key already used with different verification parameters.';
      END IF;
      RETURN v_idem.response_json;
    END IF;
  END IF;

  -- Consistent lock ordering: lock orders first, then payment_submissions
  SELECT order_id INTO v_order_id FROM public.payment_submissions WHERE id = p_payment_id;
  IF v_order_id IS NULL THEN RAISE EXCEPTION 'NOT_FOUND: Payment submission not found.'; END IF;

  SELECT * INTO v_ord FROM public.orders WHERE id = v_order_id FOR UPDATE;
  SELECT * INTO v_pay FROM public.payment_submissions WHERE id = p_payment_id FOR UPDATE;

  IF v_pay.status NOT IN ('SUBMITTED', 'UNDER_REVIEW') THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Payment already %.', v_pay.status;
  END IF;
  IF v_ord.state IN ('DRAFT', 'CANCELLED', 'COMPLETED') THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Cannot verify payment for order in % state.', v_ord.state;
  END IF;

  -- Permanently claim (method_id, reference_normalized) — survives future refunds!
  BEGIN
    INSERT INTO public.verified_payment_references (method_id, reference_normalized, payment_id, order_id)
    VALUES (v_pay.method_id, v_pay.reference_normalized, v_pay.id, v_ord.id);
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'DUPLICATE_REFERENCE: Payment reference has already been verified and cannot be reused.';
  END;

  UPDATE public.payment_submissions
  SET status = 'VERIFIED',
      verified_amount_minor = p_verified_amount_minor,
      reviewed_at_utc = now(),
      review_note = trim(p_ledger_note),
      review_actor_id = v_uid
  WHERE id = p_payment_id
  RETURNING * INTO v_pay;

  INSERT INTO public.verified_ledger_entries (order_id, payment_id, entry_type, amount_minor, note, actor_id)
  VALUES (v_ord.id, v_pay.id, 'CREDIT_VERIFIED', p_verified_amount_minor, trim(p_ledger_note), v_uid);

  -- Reconcile directly from append-only ledger
  SELECT COALESCE(
    SUM(CASE WHEN entry_type = 'CREDIT_VERIFIED' THEN amount_minor ELSE -amount_minor END), 0
  )::bigint INTO v_net_paid
  FROM public.verified_ledger_entries
  WHERE order_id = v_ord.id;

  v_net_paid := GREATEST(0, v_net_paid);
  v_new_due := GREATEST(0, v_ord.total_payable_minor - v_net_paid);
  v_overpay := GREATEST(0, v_net_paid - v_ord.total_payable_minor);
  v_next_state := CASE
    WHEN v_new_due = 0 AND v_ord.state IN ('AWAITING_PAYMENT', 'PAYMENT_REVIEW') THEN 'CONFIRMED'
    WHEN v_new_due > 0 THEN 'AWAITING_PAYMENT'
    ELSE v_ord.state
  END;

  UPDATE public.orders
  SET verified_paid_minor = v_net_paid,
      balance_due_minor = v_new_due,
      overpayment_minor = v_overpay,
      state = v_next_state,
      updated_at_utc = now()
  WHERE id = v_ord.id;

  INSERT INTO public.order_events (order_id, from_state, to_state, actor_role, reason)
  VALUES (
    v_ord.id,
    v_ord.state,
    v_next_state,
    'FOUNDER_ADMIN',
    'Verified ' || v_pay.reference_normalized
      || CASE WHEN v_overpay > 0 THEN ' (overpayment recorded: ' || v_overpay::text || ' minor)' ELSE '' END
      || ': ' || trim(p_ledger_note)
  );

  INSERT INTO public.receipts (
    receipt_number, order_id, payment_id, owner_id, verified_amount_minor, currency, watermark
  ) VALUES (
    'RCPT-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substring(replace(v_pay.id::text, '-', ''), 1, 6)),
    v_ord.id, v_pay.id, v_ord.owner_id, p_verified_amount_minor, 'BDT', 'VERIFIED_PAYMENT_RECEIPT'
  )
  RETURNING * INTO v_rcpt;

  -- When fully paid, provision initial subscription + PAID_READY cycle OR mark pending renewal cycle PAID_READY
  IF v_new_due = 0 THEN
    -- Mark any pending renewal billing cycle linked to this order as PAID_READY
    UPDATE public.subscription_billing_cycles
    SET status = 'PAID_READY',
        allocated_payment_id = v_pay.id
    WHERE linked_order_id = v_ord.id
      AND status = 'PENDING_PAYMENT';

    -- Provision initial subscription + Cycle #1 for recurring lines (if not already a renewal order)
    IF NOT EXISTS (SELECT 1 FROM public.subscription_billing_cycles WHERE linked_order_id = v_ord.id) THEN
      FOR v_line IN SELECT * FROM jsonb_array_elements(v_ord.lines)
      LOOP
        IF COALESCE((v_line ->> 'is_recurring')::boolean, false) = true THEN
          IF NOT EXISTS (
            SELECT 1 FROM public.subscriptions
            WHERE linked_order_id = v_ord.id AND plan_id = (v_line ->> 'rate_id')
          ) THEN
            SELECT * INTO v_plan FROM public.rate_options WHERE id = (v_line ->> 'rate_id');
            INSERT INTO public.subscriptions (
              owner_id, plan_id, plan_name_en, plan_name_bn, status, monthly_amount_minor,
              allowance_summary_en, allowance_summary_bn, linked_order_id, renewal_requested, billing_policy, is_demo
            ) VALUES (
              v_ord.owner_id,
              v_line ->> 'rate_id',
              COALESCE(v_plan.name_en, v_line ->> 'name_en'),
              COALESCE(v_plan.name_bn, v_line ->> 'name_en'),
              'PENDING',
              GREATEST(1, (v_line ->> 'line_total_minor')::bigint),
              COALESCE(v_plan.allowance_summary_en, ''),
              COALESCE(v_plan.allowance_summary_bn, ''),
              v_ord.id,
              false,
              'FIXED_30_DAYS',
              false
            )
            RETURNING id INTO v_sub_id;

            INSERT INTO public.subscription_billing_cycles (
              subscription_id, cycle_number, cycle_type, billing_basis, amount_minor,
              linked_order_id, allocated_payment_id, is_free_intro, status
            ) VALUES (
              v_sub_id, 1, 'INITIAL', 'FIXED_30_DAYS',
              GREATEST(1, (v_line ->> 'line_total_minor')::bigint),
              v_ord.id, v_pay.id, false, 'PAID_READY'
            );
          END IF;
        END IF;
      END LOOP;
    END IF;
  END IF;

  INSERT INTO public.notifications (
    recipient_id, event_id, type, title_en, title_bn, body_en, body_bn, target_route
  ) VALUES (
    v_ord.owner_id,
    'pay-verified-' || v_pay.id::text,
    'PAYMENT',
    'Payment Verified — ' || v_ord.order_code,
    'পেমেন্ট যাচাই সম্পন্ন — ' || v_ord.order_code,
    'Receipt ' || v_rcpt.receipt_number || ' issued.',
    'রসিদ ' || v_rcpt.receipt_number || ' ইস্যু হয়েছে।',
    '/app/orders/' || v_ord.id::text
  )
  ON CONFLICT (recipient_id, event_id, type) DO NOTHING;

  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (v_uid, 'FOUNDER_ADMIN', 'PAYMENT_VERIFIED', 'PAYMENT', v_pay.id::text, 'Verified ' || v_pay.reference_normalized || ' -> ' || v_rcpt.receipt_number);

  v_response := jsonb_build_object(
    'payment', to_jsonb(v_pay),
    'receipt', to_jsonb(v_rcpt),
    'order', public.msit_hydrate_order_json(v_ord.id)
  );

  IF p_idempotency_key IS NOT NULL AND char_length(trim(p_idempotency_key)) > 0 THEN
    INSERT INTO public.idempotency_records (actor_id, operation, idempotency_key, payload_hash, response_json)
    VALUES (v_uid, 'ADMIN_VERIFY_PAYMENT', trim(p_idempotency_key), v_payload_hash, v_response)
    ON CONFLICT (actor_id, operation, idempotency_key) DO NOTHING;
  END IF;

  RETURN v_response;
END;
$$;

-- Hardened partial & full refund RPC (CIO-006): never releases verified reference, never forces CANCELLED
DROP FUNCTION IF EXISTS public.rpc_admin_refund_payment(uuid, bigint, text);

CREATE OR REPLACE FUNCTION public.rpc_admin_refund_payment(
  p_payment_id uuid,
  p_refund_amount_minor bigint,
  p_reason text,
  p_refund_reference text DEFAULT '',
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_payload_hash text;
  v_idem public.idempotency_records%ROWTYPE;
  v_order_id uuid;
  v_pay public.payment_submissions%ROWTYPE;
  v_ord public.orders%ROWTYPE;
  v_remaining bigint;
  v_new_refunded bigint;
  v_new_status text;
  v_net_paid bigint;
  v_new_due bigint;
  v_overpay bigint;
  v_next_state text;
  v_refund public.refund_records%ROWTYPE;
  v_response jsonb;
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;
  IF char_length(trim(COALESCE(p_reason, ''))) < 5 THEN RAISE EXCEPTION 'VALIDATION: Refund reason required (min 5 chars).'; END IF;

  IF p_idempotency_key IS NOT NULL AND char_length(trim(p_idempotency_key)) > 0 THEN
    v_payload_hash := public.msit_payload_hash(jsonb_build_object(
      'payment_id', p_payment_id,
      'refund_amount_minor', p_refund_amount_minor,
      'reason', trim(p_reason),
      'refund_reference', trim(COALESCE(p_refund_reference, ''))
    ));
    SELECT * INTO v_idem
    FROM public.idempotency_records
    WHERE actor_id = v_uid AND operation = 'ADMIN_REFUND_PAYMENT' AND idempotency_key = trim(p_idempotency_key);
    IF FOUND THEN
      IF v_idem.payload_hash <> v_payload_hash THEN
        RAISE EXCEPTION 'CONFLICT: Idempotency key already used with different refund details.';
      END IF;
      RETURN v_idem.response_json;
    END IF;
  END IF;

  SELECT order_id INTO v_order_id FROM public.payment_submissions WHERE id = p_payment_id;
  IF v_order_id IS NULL THEN RAISE EXCEPTION 'NOT_FOUND: Payment not found.'; END IF;

  -- Consistent lock ordering: orders -> payment_submissions
  SELECT * INTO v_ord FROM public.orders WHERE id = v_order_id FOR UPDATE;
  SELECT * INTO v_pay FROM public.payment_submissions WHERE id = p_payment_id FOR UPDATE;

  IF v_pay.status NOT IN ('VERIFIED', 'PARTIALLY_REFUNDED') THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Only VERIFIED or PARTIALLY_REFUNDED payments can be refunded.';
  END IF;

  v_remaining := COALESCE(v_pay.verified_amount_minor, 0) - COALESCE(v_pay.refunded_amount_minor, 0);
  IF p_refund_amount_minor IS NULL OR p_refund_amount_minor <= 0 OR p_refund_amount_minor > v_remaining THEN
    RAISE EXCEPTION 'VALIDATION: Refund amount must be between 1 and remaining refundable balance (%).', v_remaining;
  END IF;

  v_new_refunded := COALESCE(v_pay.refunded_amount_minor, 0) + p_refund_amount_minor;
  v_new_status := CASE WHEN v_new_refunded >= v_pay.verified_amount_minor THEN 'REFUNDED' ELSE 'PARTIALLY_REFUNDED' END;

  UPDATE public.payment_submissions
  SET status = v_new_status,
      refunded_amount_minor = v_new_refunded,
      reviewed_at_utc = now(),
      review_note = 'REFUND (' || v_new_refunded::text || '/' || v_pay.verified_amount_minor::text || '): ' || trim(p_reason),
      review_actor_id = v_uid
  WHERE id = p_payment_id
  RETURNING * INTO v_pay;

  INSERT INTO public.refund_records (
    payment_id, order_id, amount_minor, refund_reference, reason, actor_id, idempotency_key
  ) VALUES (
    v_pay.id, v_ord.id, p_refund_amount_minor, trim(COALESCE(p_refund_reference, '')),
    trim(p_reason), v_uid, NULLIF(trim(COALESCE(p_idempotency_key, '')), '')
  )
  RETURNING * INTO v_refund;

  INSERT INTO public.verified_ledger_entries (order_id, payment_id, entry_type, amount_minor, note, actor_id)
  VALUES (v_ord.id, v_pay.id, 'DEBIT_REFUND', p_refund_amount_minor, trim(p_reason), v_uid);

  -- Reconcile net paid from append-only ledger
  SELECT COALESCE(
    SUM(CASE WHEN entry_type = 'CREDIT_VERIFIED' THEN amount_minor ELSE -amount_minor END), 0
  )::bigint INTO v_net_paid
  FROM public.verified_ledger_entries
  WHERE order_id = v_ord.id;

  v_net_paid := GREATEST(0, v_net_paid);
  v_new_due := GREATEST(0, v_ord.total_payable_minor - v_net_paid);
  v_overpay := GREATEST(0, v_net_paid - v_ord.total_payable_minor);

  -- Financial refund is explicitly separated from operational cancellation:
  -- Never force orders.state = 'CANCELLED' solely due to a refund!
  v_next_state := CASE
    WHEN v_ord.state = 'CONFIRMED' AND v_new_due > 0 THEN 'AWAITING_PAYMENT'
    ELSE v_ord.state
  END;

  UPDATE public.orders
  SET verified_paid_minor = v_net_paid,
      balance_due_minor = v_new_due,
      overpayment_minor = v_overpay,
      state = v_next_state,
      updated_at_utc = now()
  WHERE id = v_ord.id;

  INSERT INTO public.order_events (order_id, from_state, to_state, actor_role, reason)
  VALUES (v_ord.id, v_ord.state, v_next_state, 'FOUNDER_ADMIN', 'Refund recorded (' || p_refund_amount_minor::text || ' minor): ' || trim(p_reason));

  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (v_uid, 'FOUNDER_ADMIN', 'PAYMENT_REFUNDED', 'PAYMENT', v_pay.id::text, v_new_status || ' amount=' || p_refund_amount_minor::text || ' ' || trim(p_reason));

  v_response := jsonb_build_object(
    'payment', to_jsonb(v_pay),
    'refund', to_jsonb(v_refund),
    'order', public.msit_hydrate_order_json(v_ord.id)
  );

  IF p_idempotency_key IS NOT NULL AND char_length(trim(p_idempotency_key)) > 0 THEN
    INSERT INTO public.idempotency_records (actor_id, operation, idempotency_key, payload_hash, response_json)
    VALUES (v_uid, 'ADMIN_REFUND_PAYMENT', trim(p_idempotency_key), v_payload_hash, v_response)
    ON CONFLICT (actor_id, operation, idempotency_key) DO NOTHING;
  END IF;

  RETURN v_response;
END;
$$;

-- ============================================================================
-- 12. HARDENED ORDER STATE & DELIVERY INTEGRITY RPCs (CIO-005, CIO-009)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.rpc_admin_update_order_state(p_order_id uuid, p_next_state text, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ord public.orders%ROWTYPE;
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;
  SELECT * INTO v_ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Order not found.'; END IF;

  IF NOT (
    (v_ord.state = 'DRAFT' AND p_next_state IN ('AWAITING_PAYMENT', 'CANCELLED')) OR
    (v_ord.state = 'AWAITING_PAYMENT' AND p_next_state IN ('PAYMENT_REVIEW', 'CANCELLED')) OR
    (v_ord.state = 'PAYMENT_REVIEW' AND p_next_state IN ('CONFIRMED', 'AWAITING_PAYMENT', 'CANCELLED')) OR
    (v_ord.state = 'CONFIRMED' AND p_next_state IN ('IN_PROGRESS', 'CANCELLED')) OR
    (v_ord.state = 'IN_PROGRESS' AND p_next_state IN ('CLIENT_REVIEW', 'CANCELLED')) OR
    (v_ord.state = 'CLIENT_REVIEW' AND p_next_state IN ('COMPLETED', 'REVISION_REQUESTED')) OR
    (v_ord.state = 'REVISION_REQUESTED' AND p_next_state IN ('IN_PROGRESS', 'CLIENT_REVIEW'))
  ) THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Transition % -> % not permitted.', v_ord.state, p_next_state;
  END IF;

  -- Payment verification guards (CIO-005): never allow bypassing verified payment
  IF p_next_state = 'CONFIRMED' AND (v_ord.verified_paid_minor <= 0 OR v_ord.balance_due_minor > 0) THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Order cannot move to CONFIRMED without full verified payment.';
  END IF;
  IF p_next_state = 'COMPLETED' AND v_ord.balance_due_minor > 0 THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Order cannot move to COMPLETED while balance_due_minor > 0.';
  END IF;

  UPDATE public.orders SET state = p_next_state, updated_at_utc = now() WHERE id = p_order_id;
  INSERT INTO public.order_events (order_id, from_state, to_state, actor_role, reason)
  VALUES (p_order_id, v_ord.state, p_next_state, 'FOUNDER_ADMIN', trim(COALESCE(p_reason, 'Admin update')));
  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (v_uid, 'FOUNDER_ADMIN', 'ORDER_STATE_CHANGED', 'ORDER', p_order_id::text, v_ord.state || ' -> ' || p_next_state);

  RETURN public.msit_hydrate_order_json(p_order_id);
END;
$$;

DROP FUNCTION IF EXISTS public.rpc_admin_publish_delivery(uuid, text, text, bigint, text, text);

CREATE OR REPLACE FUNCTION public.rpc_admin_publish_delivery(
  p_order_id uuid,
  p_version_label text,
  p_file_name text,
  p_file_size_bytes bigint,
  p_storage_object_key text,
  p_notes text,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_payload_hash text;
  v_idem public.idempotency_records%ROWTYPE;
  v_ord public.orders%ROWTYPE;
  v_del public.delivery_versions%ROWTYPE;
  v_size_label text;
  v_response jsonb;
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;

  IF p_idempotency_key IS NOT NULL AND char_length(trim(p_idempotency_key)) > 0 THEN
    v_payload_hash := public.msit_payload_hash(jsonb_build_object(
      'order_id', p_order_id,
      'version_label', trim(COALESCE(p_version_label, '')),
      'file_name', trim(COALESCE(p_file_name, '')),
      'storage_object_key', trim(COALESCE(p_storage_object_key, ''))
    ));
    SELECT * INTO v_idem
    FROM public.idempotency_records
    WHERE actor_id = v_uid AND operation = 'ADMIN_PUBLISH_DELIVERY' AND idempotency_key = trim(p_idempotency_key);
    IF FOUND THEN
      IF v_idem.payload_hash <> v_payload_hash THEN
        RAISE EXCEPTION 'CONFLICT: Idempotency key already used with different delivery details.';
      END IF;
      RETURN v_idem.response_json;
    END IF;
  END IF;

  SELECT * INTO v_ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Order not found.'; END IF;

  -- Restrict delivery publication strictly to active fulfillment states (CIO-009)
  IF v_ord.state NOT IN ('CONFIRMED', 'IN_PROGRESS', 'REVISION_REQUESTED', 'CLIENT_REVIEW') THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Cannot publish deliverable for order in % state.', v_ord.state;
  END IF;

  IF char_length(trim(COALESCE(p_version_label, ''))) < 1 OR char_length(trim(COALESCE(p_file_name, ''))) < 1 THEN
    RAISE EXCEPTION 'VALIDATION: Delivery version label and file name are required.';
  END IF;
  IF p_file_size_bytes IS NULL OR p_file_size_bytes <= 0 OR p_file_size_bytes > 26214400 THEN
    RAISE EXCEPTION 'VALIDATION: Delivery file size must be between 1 byte and 25 MB.';
  END IF;
  IF p_storage_object_key IS NULL
     OR char_length(trim(p_storage_object_key)) < 5
     OR position('..' IN p_storage_object_key) > 0
     OR left(trim(p_storage_object_key), char_length('deliveries/' || p_order_id::text || '/')) <> ('deliveries/' || p_order_id::text || '/') THEN
    RAISE EXCEPTION 'VALIDATION: Delivery storage_object_key must reside under deliveries/<order_id>/.';
  END IF;
  IF lower(p_storage_object_key) !~ '\.(zip|pdf|png|jpg|jpeg|webp|txt)$' THEN
    RAISE EXCEPTION 'VALIDATION: Delivery file extension is not permitted.';
  END IF;

  -- Supersede any prior PENDING_REVIEW deliverables so customer only reviews the active version
  UPDATE public.delivery_versions
  SET superseded = true
  WHERE order_id = p_order_id
    AND customer_status = 'PENDING_REVIEW'
    AND superseded = false;

  v_size_label := CASE
    WHEN p_file_size_bytes >= 1048576 THEN round((p_file_size_bytes::numeric / 1048576.0), 1)::text || ' MB'
    ELSE GREATEST(1, round((p_file_size_bytes::numeric / 1024.0)))::text || ' KB'
  END;

  INSERT INTO public.delivery_versions (
    order_id, version_label, file_name, file_size_label, file_size_bytes,
    storage_object_key, notes, published, published_at_utc, customer_status, superseded
  ) VALUES (
    p_order_id, trim(p_version_label), trim(p_file_name), v_size_label, p_file_size_bytes,
    trim(p_storage_object_key), trim(COALESCE(p_notes, '')), true, now(), 'PENDING_REVIEW', false
  )
  RETURNING * INTO v_del;

  INSERT INTO public.file_objects (owner_id, purpose, object_key, file_name, mime_type, size_bytes)
  VALUES (
    v_ord.owner_id, 'DELIVERY', trim(p_storage_object_key), trim(p_file_name),
    CASE WHEN lower(p_storage_object_key) LIKE '%.zip' THEN 'application/zip'
         WHEN lower(p_storage_object_key) LIKE '%.pdf' THEN 'application/pdf'
         ELSE 'application/octet-stream' END,
    p_file_size_bytes
  )
  ON CONFLICT (object_key) DO NOTHING;

  UPDATE public.orders SET state = 'CLIENT_REVIEW', updated_at_utc = now() WHERE id = p_order_id;
  INSERT INTO public.order_events (order_id, from_state, to_state, actor_role, reason)
  VALUES (p_order_id, v_ord.state, 'CLIENT_REVIEW', 'FOUNDER_ADMIN', 'Published deliverable ' || trim(p_version_label));

  INSERT INTO public.notifications (
    recipient_id, event_id, type, title_en, title_bn, body_en, body_bn, target_route
  ) VALUES (
    v_ord.owner_id, 'del-' || v_del.id::text, 'DELIVERY',
    'Deliverable Ready — ' || v_ord.order_code, 'ডেলিভারি প্রস্তুত — ' || v_ord.order_code,
    trim(p_version_label) || ' published for review.', trim(p_version_label) || ' রিভিউয়ের জন্য প্রকাশিত হয়েছে।',
    '/app/orders/' || v_ord.id::text
  ) ON CONFLICT (recipient_id, event_id, type) DO NOTHING;

  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (v_uid, 'FOUNDER_ADMIN', 'DELIVERY_PUBLISHED', 'ORDER', p_order_id::text, 'Published ' || trim(p_version_label));

  v_response := to_jsonb(v_del);

  IF p_idempotency_key IS NOT NULL AND char_length(trim(p_idempotency_key)) > 0 THEN
    INSERT INTO public.idempotency_records (actor_id, operation, idempotency_key, payload_hash, response_json)
    VALUES (v_uid, 'ADMIN_PUBLISH_DELIVERY', trim(p_idempotency_key), v_payload_hash, v_response)
    ON CONFLICT (actor_id, operation, idempotency_key) DO NOTHING;
  END IF;

  RETURN v_response;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_submit_delivery_feedback(
  p_order_id uuid,
  p_delivery_id uuid,
  p_decision text,
  p_feedback text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ord public.orders%ROWTYPE;
  v_del public.delivery_versions%ROWTYPE;
  v_next_state text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED: Sign in required.'; END IF;
  IF p_decision NOT IN ('APPROVED', 'REVISION_REQUESTED') THEN
    RAISE EXCEPTION 'VALIDATION: Decision must be APPROVED or REVISION_REQUESTED.';
  END IF;

  SELECT * INTO v_ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Order not found.'; END IF;
  IF v_ord.owner_id <> v_uid THEN RAISE EXCEPTION 'FORBIDDEN: Not owner of order.'; END IF;
  IF v_ord.state <> 'CLIENT_REVIEW' THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Order must be in CLIENT_REVIEW to submit delivery feedback (current: %).', v_ord.state;
  END IF;

  SELECT * INTO v_del FROM public.delivery_versions WHERE id = p_delivery_id AND order_id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Delivery not found.'; END IF;
  IF v_del.published IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Unpublished deliveries cannot be reviewed.';
  END IF;
  IF v_del.superseded = true THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Superseded delivery version cannot be reviewed.';
  END IF;
  IF v_del.customer_status <> 'PENDING_REVIEW' THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Delivery has already been reviewed (%).', v_del.customer_status;
  END IF;

  IF p_decision = 'APPROVED' AND v_ord.balance_due_minor > 0 THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Order cannot be marked COMPLETED while unpaid balance remains.';
  END IF;
  IF p_decision = 'REVISION_REQUESTED' AND v_ord.revisions_used >= v_ord.revision_allowance THEN
    RAISE EXCEPTION 'VALIDATION: Revision allowance exhausted.';
  END IF;

  UPDATE public.delivery_versions
  SET customer_status = p_decision, customer_feedback = trim(COALESCE(p_feedback, ''))
  WHERE id = p_delivery_id;

  v_next_state := CASE WHEN p_decision = 'APPROVED' THEN 'COMPLETED' ELSE 'REVISION_REQUESTED' END;
  UPDATE public.orders
  SET state = v_next_state,
      revisions_used = CASE WHEN p_decision = 'REVISION_REQUESTED' THEN revisions_used + 1 ELSE revisions_used END,
      updated_at_utc = now()
  WHERE id = p_order_id;

  INSERT INTO public.order_events (order_id, from_state, to_state, actor_role, reason)
  VALUES (p_order_id, v_ord.state, v_next_state, 'CUSTOMER', trim(COALESCE(NULLIF(trim(COALESCE(p_feedback, '')), ''), p_decision)));

  RETURN public.msit_hydrate_order_json(p_order_id);
END;
$$;

-- ============================================================================
-- 13. HARDENED SUBSCRIPTION RENEWAL & ACTIVATION RPCs (CIO-008)
-- ============================================================================

DROP FUNCTION IF EXISTS public.rpc_request_subscription_renewal(uuid);

CREATE OR REPLACE FUNCTION public.rpc_request_subscription_renewal(
  p_subscription_id uuid,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_payload_hash text;
  v_idem public.idempotency_records%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
  v_biz text;
  v_policy text;
  v_next_cycle integer;
  v_order_code text;
  v_order_id uuid;
  v_cycle_id uuid;
  v_lines jsonb;
  v_response jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED: Sign in required.'; END IF;

  IF p_idempotency_key IS NOT NULL AND char_length(trim(p_idempotency_key)) > 0 THEN
    v_payload_hash := public.msit_payload_hash(jsonb_build_object('subscription_id', p_subscription_id));
    SELECT * INTO v_idem
    FROM public.idempotency_records
    WHERE actor_id = v_uid AND operation = 'REQUEST_SUB_RENEWAL' AND idempotency_key = trim(p_idempotency_key);
    IF FOUND THEN
      IF v_idem.payload_hash <> v_payload_hash THEN
        RAISE EXCEPTION 'CONFLICT: Idempotency key mismatch for renewal request.';
      END IF;
      RETURN v_idem.response_json;
    END IF;
  END IF;

  SELECT * INTO v_sub FROM public.subscriptions WHERE id = p_subscription_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Subscription not found.'; END IF;
  IF v_sub.owner_id <> v_uid THEN RAISE EXCEPTION 'FORBIDDEN: Not owner.'; END IF;
  IF v_sub.status NOT IN ('ACTIVE', 'EXPIRED') THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Only ACTIVE or EXPIRED subscriptions can request renewal (current: %).', v_sub.status;
  END IF;
  IF EXISTS (SELECT 1 FROM public.renewal_requests WHERE subscription_id = p_subscription_id AND status = 'PENDING') THEN
    RAISE EXCEPTION 'CONFLICT: A pending renewal request already exists for this subscription.';
  END IF;

  v_biz := public.msit_ensure_business(v_uid);
  SELECT universal_policy_version INTO v_policy FROM public.content_settings WHERE id = 1;
  SELECT COALESCE(MAX(cycle_number), 0) + 1 INTO v_next_cycle
  FROM public.subscription_billing_cycles WHERE subscription_id = p_subscription_id;

  -- Generate an explicit payable renewal order so each renewal cycle requires a new verified payment!
  v_order_code := 'MSIT-REN-' || to_char(now(), 'YYYY') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 5));
  v_lines := jsonb_build_array(jsonb_build_object(
    'rate_id', v_sub.plan_id,
    'name_en', v_sub.plan_name_en || ' — Renewal Cycle #' || v_next_cycle::text,
    'mode', 'fixed',
    'unit', 'month',
    'requested_qty', 1,
    'included_qty', 0,
    'billable_qty', 1,
    'unit_price_minor', v_sub.monthly_amount_minor,
    'discount_minor', 0,
    'service_amount_minor', v_sub.monthly_amount_minor,
    'external_cost_minor', 0,
    'tax_minor', 0,
    'line_total_minor', v_sub.monthly_amount_minor,
    'is_recurring', true,
    'instant_checkout_eligible', true,
    'requires_quote', false,
    'price_version', 'renewal-cycle-' || v_next_cycle::text,
    'stale_price_detected', false,
    'warnings', '[]'::jsonb
  ));

  INSERT INTO public.orders (
    order_code, owner_id, business_name, state, lines,
    one_time_total_minor, recurring_monthly_total_minor, total_payable_minor,
    verified_paid_minor, balance_due_minor, overpayment_minor, policy_version, policy_accepted_at_utc,
    brief_summary, is_demo
  ) VALUES (
    v_order_code, v_uid, v_biz, 'AWAITING_PAYMENT', v_lines,
    0, v_sub.monthly_amount_minor, v_sub.monthly_amount_minor,
    0, v_sub.monthly_amount_minor, 0, COALESCE(v_policy, 'MSIT-POLICY-v1'), now(),
    'Manual 30-day renewal for ' || v_sub.plan_name_en || ' (Cycle #' || v_next_cycle::text || ')', false
  )
  RETURNING id INTO v_order_id;

  INSERT INTO public.order_lines (
    order_id, rate_id, name_en, mode, unit, requested_qty,
    included_qty, billable_qty, unit_price_minor, line_total_minor, price_version
  ) VALUES (
    v_order_id, v_sub.plan_id, v_sub.plan_name_en || ' — Renewal Cycle #' || v_next_cycle::text,
    'fixed', 'month', 1, 0, 1, v_sub.monthly_amount_minor, v_sub.monthly_amount_minor,
    'renewal-cycle-' || v_next_cycle::text
  );

  INSERT INTO public.order_events (order_id, from_state, to_state, actor_role, reason)
  VALUES (v_order_id, NULL, 'AWAITING_PAYMENT', 'CUSTOMER', 'Renewal order created for subscription cycle #' || v_next_cycle::text);

  INSERT INTO public.subscription_billing_cycles (
    subscription_id, cycle_number, cycle_type, billing_basis, amount_minor,
    linked_order_id, is_free_intro, status
  ) VALUES (
    p_subscription_id, v_next_cycle, 'RENEWAL', v_sub.billing_policy, v_sub.monthly_amount_minor,
    v_order_id, false, 'PENDING_PAYMENT'
  )
  RETURNING id INTO v_cycle_id;

  INSERT INTO public.renewal_requests (subscription_id, owner_id, status, renewal_order_id, cycle_id)
  VALUES (p_subscription_id, v_uid, 'PENDING', v_order_id, v_cycle_id);

  UPDATE public.subscriptions SET renewal_requested = true WHERE id = p_subscription_id;

  v_response := public.msit_hydrate_subscription_json(p_subscription_id);

  IF p_idempotency_key IS NOT NULL AND char_length(trim(p_idempotency_key)) > 0 THEN
    INSERT INTO public.idempotency_records (actor_id, operation, idempotency_key, payload_hash, response_json)
    VALUES (v_uid, 'REQUEST_SUB_RENEWAL', trim(p_idempotency_key), v_payload_hash, v_response)
    ON CONFLICT (actor_id, operation, idempotency_key) DO NOTHING;
  END IF;

  RETURN v_response;
END;
$$;

DROP FUNCTION IF EXISTS public.rpc_admin_activate_subscription(uuid);

CREATE OR REPLACE FUNCTION public.rpc_admin_activate_subscription(
  p_subscription_id uuid,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_payload_hash text;
  v_idem public.idempotency_records%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
  v_cycle public.subscription_billing_cycles%ROWTYPE;
  v_ord public.orders%ROWTYPE;
  v_start timestamptz;
  v_end timestamptz;
  v_response jsonb;
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;

  IF p_idempotency_key IS NOT NULL AND char_length(trim(p_idempotency_key)) > 0 THEN
    v_payload_hash := public.msit_payload_hash(jsonb_build_object('subscription_id', p_subscription_id));
    SELECT * INTO v_idem
    FROM public.idempotency_records
    WHERE actor_id = v_uid AND operation = 'ADMIN_ACTIVATE_SUB' AND idempotency_key = trim(p_idempotency_key);
    IF FOUND THEN
      IF v_idem.payload_hash <> v_payload_hash THEN
        RAISE EXCEPTION 'CONFLICT: Idempotency key mismatch for subscription activation.';
      END IF;
      RETURN v_idem.response_json;
    END IF;
  END IF;

  SELECT * INTO v_sub FROM public.subscriptions WHERE id = p_subscription_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Subscription not found.'; END IF;
  IF v_sub.status = 'CANCELLED' THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Cancelled subscriptions cannot be reactivated; create a new subscription order.';
  END IF;

  -- Locate the next unactivated PAID_READY billing cycle
  SELECT * INTO v_cycle
  FROM public.subscription_billing_cycles
  WHERE subscription_id = p_subscription_id AND status = 'PAID_READY'
  ORDER BY cycle_number ASC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    -- Legacy fallback ONLY for initial PENDING subscriptions with a paid linked_order_id that has never been consumed
    IF v_sub.status = 'PENDING' AND v_sub.linked_order_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.subscription_billing_cycles WHERE subscription_id = p_subscription_id AND linked_order_id = v_sub.linked_order_id) THEN
      SELECT * INTO v_ord FROM public.orders WHERE id = v_sub.linked_order_id;
      IF FOUND AND v_ord.verified_paid_minor >= v_sub.monthly_amount_minor AND v_ord.balance_due_minor = 0 THEN
        INSERT INTO public.subscription_billing_cycles (
          subscription_id, cycle_number, cycle_type, billing_basis, amount_minor,
          linked_order_id, is_free_intro, status
        ) VALUES (
          p_subscription_id, 1, 'INITIAL', v_sub.billing_policy, v_sub.monthly_amount_minor,
          v_ord.id, false, 'PAID_READY'
        )
        RETURNING * INTO v_cycle;
      END IF;
    END IF;
  END IF;

  IF v_cycle.id IS NULL THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: No verified paid billing cycle is available for activation or renewal.';
  END IF;

  -- Verify linked order still has net verified payment covering this cycle (not refunded!)
  IF v_cycle.is_free_intro IS DISTINCT FROM true THEN
    IF v_cycle.linked_order_id IS NULL THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: Paid billing cycle requires a linked verified order.';
    END IF;
    SELECT * INTO v_ord FROM public.orders WHERE id = v_cycle.linked_order_id;
    IF NOT FOUND OR v_ord.verified_paid_minor < v_cycle.amount_minor OR v_ord.balance_due_minor > 0 THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: Linked billing cycle order does not have sufficient verified payment.';
    END IF;
  END IF;

  -- Fixed 30-day policy: extend from existing period_end_utc if renewing early, else now()
  v_start := CASE
    WHEN v_sub.status = 'ACTIVE' AND v_sub.period_end_utc IS NOT NULL AND v_sub.period_end_utc > now()
      THEN v_sub.period_end_utc
    ELSE now()
  END;
  v_end := v_start + interval '30 days';

  UPDATE public.subscription_billing_cycles
  SET status = 'COMPLETED'
  WHERE subscription_id = p_subscription_id AND status = 'ACTIVE';

  UPDATE public.subscription_billing_cycles
  SET status = 'ACTIVE',
      period_start_utc = v_start,
      period_end_utc = v_end,
      activated_by = v_uid,
      activated_at_utc = now()
  WHERE id = v_cycle.id;

  UPDATE public.subscriptions
  SET status = 'ACTIVE',
      period_start_utc = COALESCE(period_start_utc, v_start),
      period_end_utc = v_end,
      renewal_requested = false
  WHERE id = p_subscription_id;

  UPDATE public.renewal_requests
  SET status = 'FULFILLED'
  WHERE subscription_id = p_subscription_id AND status = 'PENDING';

  INSERT INTO public.notifications (
    recipient_id, event_id, type, title_en, title_bn, body_en, body_bn, target_route
  ) VALUES (
    v_sub.owner_id,
    'sub-cycle-' || v_cycle.id::text,
    'SUBSCRIPTION',
    'Subscription Activated — ' || v_sub.plan_name_en,
    'সাবস্ক্রিপশন সক্রিয় হয়েছে — ' || v_sub.plan_name_bn,
    'Cycle #' || v_cycle.cycle_number::text || ' active until ' || to_char(v_end AT TIME ZONE 'Asia/Dhaka', 'YYYY-MM-DD') || '.',
    'চক্র #' || v_cycle.cycle_number::text || ' সক্রিয় হয়েছে।',
    '/app/subscriptions'
  ) ON CONFLICT (recipient_id, event_id, type) DO NOTHING;

  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (v_uid, 'FOUNDER_ADMIN', 'SUBSCRIPTION_ACTIVATED', 'SUBSCRIPTION', p_subscription_id::text, 'Activated cycle #' || v_cycle.cycle_number::text || ' (30 days)');

  v_response := public.msit_hydrate_subscription_json(p_subscription_id);

  IF p_idempotency_key IS NOT NULL AND char_length(trim(p_idempotency_key)) > 0 THEN
    INSERT INTO public.idempotency_records (actor_id, operation, idempotency_key, payload_hash, response_json)
    VALUES (v_uid, 'ADMIN_ACTIVATE_SUB', trim(p_idempotency_key), v_payload_hash, v_response)
    ON CONFLICT (actor_id, operation, idempotency_key) DO NOTHING;
  END IF;

  RETURN v_response;
END;
$$;

-- ============================================================================
-- 14. HARDENED RATE VERSIONING, PAYMENT RECEIVER CONFIG & AUTHORIZED BUYER RPC (CIO-002, CIO-012)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.rpc_admin_upsert_rate_draft(
  p_rate_id text,
  p_price_minor bigint,
  p_active boolean,
  p_release_status text,
  p_scope_en text DEFAULT NULL,
  p_scope_bn text DEFAULT NULL,
  p_draft_bn boolean DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rate public.rate_options%ROWTYPE;
  v_changed boolean;
  v_new_ver text;
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;
  SELECT * INTO v_rate FROM public.rate_options WHERE id = p_rate_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Rate % not found.', p_rate_id; END IF;

  IF p_active = true AND (p_price_minor IS NULL OR p_release_status <> 'APPROVED') THEN
    RAISE EXCEPTION 'VALIDATION: Active rate requires non-null price_minor and APPROVED status.';
  END IF;

  v_changed :=
    v_rate.price_minor IS DISTINCT FROM p_price_minor
    OR v_rate.active IS DISTINCT FROM p_active
    OR v_rate.source_release_status IS DISTINCT FROM p_release_status
    OR (p_scope_en IS NOT NULL AND v_rate.scope_en IS DISTINCT FROM p_scope_en)
    OR (p_scope_bn IS NOT NULL AND v_rate.scope_bn IS DISTINCT FROM p_scope_bn);

  -- Collision-free monotonic sequence + random suffix (never collides on same-second edits!)
  v_new_ver := CASE
    WHEN v_changed THEN 'v' || nextval('public.rate_version_seq')::text || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)
    ELSE v_rate.price_version
  END;

  UPDATE public.rate_options
  SET price_minor = p_price_minor,
      active = p_active,
      source_release_status = p_release_status,
      scope_en = COALESCE(p_scope_en, scope_en),
      scope_bn = COALESCE(p_scope_bn, scope_bn),
      draft_bn = COALESCE(p_draft_bn, draft_bn),
      price_version = v_new_ver,
      updated_at_utc = now()
  WHERE id = p_rate_id
  RETURNING * INTO v_rate;

  IF v_changed THEN
    INSERT INTO public.rate_versions (
      rate_id, price_version, price_minor, active, source_release_status,
      included_qty, billing_period, mode, scope_en, scope_bn, actor_id
    )
    VALUES (
      v_rate.id, v_new_ver, v_rate.price_minor, v_rate.active, v_rate.source_release_status,
      v_rate.included_qty, v_rate.billing_period, v_rate.mode, v_rate.scope_en, v_rate.scope_bn, v_uid
    );
  END IF;

  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (v_uid, 'FOUNDER_ADMIN', 'RATE_UPDATED', 'RATE', v_rate.id, v_rate.source_release_status || ' active=' || v_rate.active::text || ' ver=' || v_new_ver);

  RETURN to_jsonb(v_rate);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_configure_payment_method(
  p_method_id text,
  p_account_type text,
  p_destination_account text,
  p_account_hint_en text,
  p_account_hint_bn text,
  p_instructions_en text,
  p_instructions_bn text,
  p_qr_object_key text DEFAULT NULL,
  p_founder_terms_confirmed boolean DEFAULT false,
  p_enabled boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_masked text;
  v_clean_acct text := trim(COALESCE(p_destination_account, ''));
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.payment_method_configs WHERE id = p_method_id) THEN
    RAISE EXCEPTION 'NOT_FOUND: Payment method % not found.', p_method_id;
  END IF;
  IF p_account_type NOT IN ('MERCHANT', 'PERSONAL', 'PAYMENT_GATEWAY_QR', 'BANK') THEN
    RAISE EXCEPTION 'VALIDATION: Invalid payment account type.';
  END IF;
  IF p_enabled = true THEN
    IF p_founder_terms_confirmed IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'VALIDATION: Founder must confirm commercial/provider eligibility terms before enabling a payment rail.';
    END IF;
    IF char_length(v_clean_acct) < 4 THEN
      RAISE EXCEPTION 'VALIDATION: Configure a valid destination wallet/account before enabling a payment rail.';
    END IF;
  END IF;
  IF p_qr_object_key IS NOT NULL AND char_length(trim(p_qr_object_key)) > 0 THEN
    IF position('..' IN p_qr_object_key) > 0 OR left(trim(p_qr_object_key), 11) <> 'payment-qr/' THEN
      RAISE EXCEPTION 'VALIDATION: Payment QR object key must reside under payment-qr/.';
    END IF;
  END IF;

  v_masked := CASE
    WHEN char_length(v_clean_acct) <= 4 THEN v_clean_acct
    ELSE repeat('*', GREATEST(3, char_length(v_clean_acct) - 4)) || right(v_clean_acct, 4)
  END;

  UPDATE public.payment_method_configs
  SET enabled = p_enabled,
      account_hint_en = trim(COALESCE(p_account_hint_en, '')),
      account_hint_bn = trim(COALESCE(p_account_hint_bn, '')),
      is_demo_placeholder = false,
      updated_at_utc = now()
  WHERE id = p_method_id;

  INSERT INTO public.payment_method_secrets (
    method_id, account_type, destination_account, destination_wallet_masked,
    destination_instructions_en, destination_instructions_bn, qr_object_key,
    founder_terms_confirmed, founder_confirmed_at_utc, updated_at_utc
  ) VALUES (
    p_method_id, p_account_type, v_clean_acct, v_masked,
    trim(COALESCE(p_instructions_en, '')), trim(COALESCE(p_instructions_bn, '')),
    NULLIF(trim(COALESCE(p_qr_object_key, '')), ''),
    COALESCE(p_founder_terms_confirmed, false),
    CASE WHEN COALESCE(p_founder_terms_confirmed, false) THEN now() ELSE NULL END,
    now()
  )
  ON CONFLICT (method_id) DO UPDATE SET
    account_type = EXCLUDED.account_type,
    destination_account = EXCLUDED.destination_account,
    destination_wallet_masked = EXCLUDED.destination_wallet_masked,
    destination_instructions_en = EXCLUDED.destination_instructions_en,
    destination_instructions_bn = EXCLUDED.destination_instructions_bn,
    qr_object_key = EXCLUDED.qr_object_key,
    founder_terms_confirmed = EXCLUDED.founder_terms_confirmed,
    founder_confirmed_at_utc = COALESCE(EXCLUDED.founder_confirmed_at_utc, public.payment_method_secrets.founder_confirmed_at_utc),
    updated_at_utc = now();

  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (v_uid, 'FOUNDER_ADMIN', 'PAYMENT_METHOD_CONFIGURED', 'PAYMENT_METHOD', p_method_id, 'enabled=' || p_enabled::text || ' type=' || p_account_type);

  RETURN (
    SELECT jsonb_build_object(
      'id', pmc.id,
      'label_en', pmc.label_en,
      'label_bn', pmc.label_bn,
      'enabled', pmc.enabled,
      'account_hint_en', pmc.account_hint_en,
      'account_hint_bn', pmc.account_hint_bn,
      'is_demo_placeholder', pmc.is_demo_placeholder,
      'account_type', pms.account_type,
      'destination_wallet_masked', pms.destination_wallet_masked,
      'destination_instructions_en', pms.destination_instructions_en,
      'destination_instructions_bn', pms.destination_instructions_bn,
      'qr_object_key', pms.qr_object_key,
      'founder_terms_confirmed', pms.founder_terms_confirmed
    )
    FROM public.payment_method_configs pmc
    LEFT JOIN public.payment_method_secrets pms ON pms.method_id = pmc.id
    WHERE pmc.id = p_method_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_toggle_payment_method(p_method_id text, p_enabled boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_sec public.payment_method_secrets%ROWTYPE;
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.payment_method_configs WHERE id = p_method_id) THEN
    RAISE EXCEPTION 'NOT_FOUND: Payment method % not found.', p_method_id;
  END IF;

  IF p_enabled = true THEN
    SELECT * INTO v_sec FROM public.payment_method_secrets WHERE method_id = p_method_id;
    IF NOT FOUND OR v_sec.founder_terms_confirmed IS DISTINCT FROM true OR char_length(trim(COALESCE(v_sec.destination_account, ''))) < 4 THEN
      RAISE EXCEPTION 'VALIDATION: Configure destination receiver details and confirm commercial terms before enabling %.', p_method_id;
    END IF;
  END IF;

  UPDATE public.payment_method_configs
  SET enabled = p_enabled, updated_at_utc = now()
  WHERE id = p_method_id;

  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (v_uid, 'FOUNDER_ADMIN', 'PAYMENT_METHOD_TOGGLED', 'PAYMENT_METHOD', p_method_id, 'enabled=' || p_enabled::text);

  RETURN (SELECT COALESCE(jsonb_agg(to_jsonb(v) ORDER BY v.id), '[]'::jsonb) FROM public.payment_methods_authorized_view v);
END;
$$;

-- Authorized Buyer Payment Instructions RPC (CIO-012):
-- Exposes destination receiver details ONLY to an authenticated order owner with an eligible unpaid order.
CREATE OR REPLACE FUNCTION public.rpc_get_order_payment_instructions(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ord public.orders%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED: Sign in required.'; END IF;
  SELECT * INTO v_ord FROM public.orders WHERE id = p_order_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Order not found.'; END IF;
  IF v_ord.owner_id <> v_uid AND NOT public.msit_is_founder_aal2() THEN
    RAISE EXCEPTION 'FORBIDDEN: Cannot access payment instructions for another tenant order.';
  END IF;
  IF v_ord.balance_due_minor <= 0 OR v_ord.state NOT IN ('AWAITING_PAYMENT', 'PAYMENT_REVIEW', 'CONFIRMED') THEN
    RETURN '[]'::jsonb;
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', pmc.id,
      'label_en', pmc.label_en,
      'label_bn', pmc.label_bn,
      'account_type', COALESCE(pms.account_type, 'MERCHANT'),
      'destination_account', COALESCE(pms.destination_account, ''),
      'destination_wallet_masked', COALESCE(pms.destination_wallet_masked, ''),
      'instructions_en', COALESCE(NULLIF(pms.destination_instructions_en, ''), pmc.account_hint_en),
      'instructions_bn', COALESCE(NULLIF(pms.destination_instructions_bn, ''), pmc.account_hint_bn),
      'qr_object_key', pms.qr_object_key,
      'order_code', v_ord.order_code,
      'balance_due_minor', v_ord.balance_due_minor
    ) ORDER BY pmc.id)
    FROM public.payment_method_configs pmc
    JOIN public.payment_method_secrets pms ON pms.method_id = pmc.id
    WHERE pmc.enabled = true
      AND pms.founder_terms_confirmed = true
      AND char_length(trim(pms.destination_account)) >= 4
  ), '[]'::jsonb);
END;
$$;

-- ============================================================================
-- 15. TRANSACTIONAL CATALOG IMPORT RPC (CIO-011)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.rpc_admin_apply_catalog_import(
  p_payload jsonb,
  p_source_name text,
  p_checksum text,
  p_dry_run boolean DEFAULT true,
  p_allow_expansion boolean DEFAULT false,
  p_actor_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_actor uuid := COALESCE(auth.uid(), p_actor_id);
  v_batch_id uuid;
  v_depts jsonb := COALESCE(p_payload -> 'departments', '[]'::jsonb);
  v_services jsonb := COALESCE(p_payload -> 'services', '[]'::jsonb);
  v_rates jsonb := COALESCE(p_payload -> 'rates', '[]'::jsonb);
  v_compat jsonb := COALESCE(p_payload -> 'addon_compatibility', '[]'::jsonb);
  v_sol_comps jsonb := COALESCE(p_payload -> 'solution_components', '[]'::jsonb);
  v_elem jsonb;
  v_dept_ids text[] := ARRAY[]::text[];
  v_svc_ids text[] := ARRAY[]::text[];
  v_rate_ids text[] := ARRAY[]::text[];
  v_errors text[] := ARRAY[]::text[];
  v_new_count integer := 0;
  v_mod_count integer := 0;
  v_unchanged_count integer := 0;
  v_existing_hash text;
  v_row_hash text;
  v_diff_status text;
  v_rate_count integer;
BEGIN
  -- Allow either interactive Founder AAL2 or service_role (Edge Function verifies AAL2 before invoking)
  IF current_user <> 'service_role' AND NOT public.msit_is_founder_aal2() THEN
    RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required for catalog import.';
  END IF;

  IF jsonb_typeof(v_depts) <> 'array' OR jsonb_typeof(v_services) <> 'array' OR jsonb_typeof(v_rates) <> 'array' THEN
    RAISE EXCEPTION 'VALIDATION: Catalog import payload must contain departments, services, and rates arrays.';
  END IF;

  v_rate_count := jsonb_array_length(v_rates);
  IF v_rate_count < 145 THEN
    v_errors := array_append(v_errors, 'Catalog contains fewer than canonical 145 baseline rates (' || v_rate_count::text || ').');
  ELSIF v_rate_count > 145 AND p_allow_expansion IS DISTINCT FROM true THEN
    v_errors := array_append(v_errors, 'Catalog exceeds 145 baseline rates (' || v_rate_count::text || '); set allow_expansion=true for founder-approved additions.');
  END IF;

  -- Validate unique department IDs
  FOR v_elem IN SELECT * FROM jsonb_array_elements(v_depts)
  LOOP
    IF (v_elem ->> 'id') IS NULL OR (v_elem ->> 'id') = ANY(v_dept_ids) THEN
      v_errors := array_append(v_errors, 'Duplicate or missing department id: ' || COALESCE(v_elem ->> 'id', 'null'));
    ELSE
      v_dept_ids := array_append(v_dept_ids, v_elem ->> 'id');
    END IF;
  END LOOP;

  -- Validate services & department FK
  FOR v_elem IN SELECT * FROM jsonb_array_elements(v_services)
  LOOP
    IF (v_elem ->> 'id') IS NULL OR (v_elem ->> 'id') = ANY(v_svc_ids) THEN
      v_errors := array_append(v_errors, 'Duplicate or missing service id: ' || COALESCE(v_elem ->> 'id', 'null'));
    ELSE
      v_svc_ids := array_append(v_svc_ids, v_elem ->> 'id');
    END IF;
    IF NOT ((v_elem ->> 'department_id') = ANY(v_dept_ids)) THEN
      v_errors := array_append(v_errors, 'Service ' || COALESCE(v_elem ->> 'id', '?') || ' references unknown department ' || COALESCE(v_elem ->> 'department_id', 'null'));
    END IF;
  END LOOP;

  -- Validate rates: unique IDs, no active/priced auto-activation, valid modes & statuses
  FOR v_elem IN SELECT * FROM jsonb_array_elements(v_rates)
  LOOP
    IF (v_elem ->> 'id') IS NULL OR (v_elem ->> 'id') = ANY(v_rate_ids) THEN
      v_errors := array_append(v_errors, 'Duplicate or missing rate id: ' || COALESCE(v_elem ->> 'id', 'null'));
    ELSE
      v_rate_ids := array_append(v_rate_ids, v_elem ->> 'id');
    END IF;
    IF COALESCE((v_elem ->> 'active')::boolean, false) = true OR (v_elem ->> 'price_minor') IS NOT NULL THEN
      v_errors := array_append(v_errors, 'Import cannot auto-activate or inject prices for rate ' || COALESCE(v_elem ->> 'id', '?'));
    END IF;
    IF (v_elem ->> 'kind') = 'CORE' AND NOT ((v_elem ->> 'parent_id') = ANY(v_svc_ids)) THEN
      v_errors := array_append(v_errors, 'Core rate ' || COALESCE(v_elem ->> 'id', '?') || ' references unknown service ' || COALESCE(v_elem ->> 'parent_id', 'null'));
    END IF;
  END LOOP;

  -- Validate addon compatibility references
  IF jsonb_typeof(v_compat) = 'array' THEN
    FOR v_elem IN SELECT * FROM jsonb_array_elements(v_compat)
    LOOP
      IF NOT ((v_elem ->> 'addon_id') = ANY(v_rate_ids)) THEN
        v_errors := array_append(v_errors, 'Compatibility references unknown addon ' || COALESCE(v_elem ->> 'addon_id', 'null'));
      END IF;
    END LOOP;
  END IF;

  IF array_length(v_errors, 1) > 0 THEN
    INSERT INTO public.staging_import_batches (source_name, source_checksum, row_count, status, imported_by, summary_json)
    VALUES (
      COALESCE(p_source_name, 'unknown'),
      COALESCE(p_checksum, ''),
      v_rate_count,
      'FAILED',
      v_actor,
      jsonb_build_object('dry_run', p_dry_run, 'errors', to_jsonb(v_errors))
    )
    RETURNING id INTO v_batch_id;

    RAISE EXCEPTION 'VALIDATION: Catalog import failed validation (batch %): %', v_batch_id, array_to_string(v_errors, '; ');
  END IF;

  INSERT INTO public.staging_import_batches (source_name, source_checksum, row_count, status, imported_by, summary_json)
  VALUES (
    COALESCE(p_source_name, 'unknown'),
    COALESCE(p_checksum, ''),
    v_rate_count,
    CASE WHEN p_dry_run THEN 'VALIDATED' ELSE 'PUBLISHED' END,
    v_actor,
    '{}'::jsonb
  )
  RETURNING id INTO v_batch_id;

  -- Compute per-rate diff rows in staging_import_rows
  FOR v_elem IN SELECT * FROM jsonb_array_elements(v_rates)
  LOOP
    v_row_hash := public.msit_payload_hash(v_elem);
    SELECT public.msit_payload_hash(jsonb_build_object(
      'id', ro.id, 'parent_id', ro.parent_id, 'kind', ro.kind,
      'name_en', ro.name_en, 'name_bn', ro.name_bn, 'mode', ro.mode,
      'unit', ro.unit, 'unit_bn', ro.unit_bn, 'scope_en', ro.scope_en, 'scope_bn', ro.scope_bn
    )) INTO v_existing_hash
    FROM public.rate_options ro WHERE ro.id = (v_elem ->> 'id');

    IF v_existing_hash IS NULL THEN
      v_diff_status := 'NEW';
      v_new_count := v_new_count + 1;
    ELSIF v_existing_hash = public.msit_payload_hash(jsonb_build_object(
      'id', v_elem ->> 'id', 'parent_id', v_elem ->> 'parent_id', 'kind', v_elem ->> 'kind',
      'name_en', v_elem ->> 'name_en', 'name_bn', v_elem ->> 'name_bn', 'mode', v_elem ->> 'mode',
      'unit', v_elem ->> 'unit', 'unit_bn', v_elem ->> 'unit_bn',
      'scope_en', COALESCE(v_elem ->> 'scope_en', ''), 'scope_bn', COALESCE(v_elem ->> 'scope_bn', '')
    )) THEN
      v_diff_status := 'UNCHANGED';
      v_unchanged_count := v_unchanged_count + 1;
    ELSE
      v_diff_status := 'MODIFIED';
      v_mod_count := v_mod_count + 1;
    END IF;

    INSERT INTO public.staging_import_rows (batch_id, row_id, entity_type, payload_hash, diff_status)
    VALUES (v_batch_id, v_elem ->> 'id', COALESCE(v_elem ->> 'kind', 'RATE'), v_row_hash, v_diff_status);
  END LOOP;

  -- Apply atomically only when p_dry_run = false
  IF p_dry_run IS DISTINCT FROM true THEN
    INSERT INTO public.departments (id, sequence, name_en, name_bn, description_en, description_bn, draft_bn)
    SELECT
      d ->> 'id', (d ->> 'sequence')::integer, d ->> 'name_en', d ->> 'name_bn',
      COALESCE(d ->> 'description_en', ''), COALESCE(d ->> 'description_bn', ''),
      COALESCE((d ->> 'draft_bn')::boolean, true)
    FROM jsonb_array_elements(v_depts) d
    ON CONFLICT (id) DO UPDATE SET
      sequence = EXCLUDED.sequence,
      name_en = EXCLUDED.name_en,
      name_bn = EXCLUDED.name_bn,
      description_en = EXCLUDED.description_en,
      description_bn = EXCLUDED.description_bn;

    INSERT INTO public.service_families (id, department_id, name_en, name_bn, summary_en, summary_bn, draft_bn, availability, publication, slug)
    SELECT
      s ->> 'id', s ->> 'department_id', s ->> 'name_en', s ->> 'name_bn',
      COALESCE(s ->> 'summary_en', ''), COALESCE(s ->> 'summary_bn', ''),
      COALESCE((s ->> 'draft_bn')::boolean, true),
      COALESCE(s ->> 'availability', 'UNAPPROVED'),
      COALESCE(s ->> 'publication', 'DRAFT'),
      s ->> 'slug'
    FROM jsonb_array_elements(v_services) s
    ON CONFLICT (id) DO UPDATE SET
      department_id = EXCLUDED.department_id,
      name_en = EXCLUDED.name_en,
      name_bn = EXCLUDED.name_bn,
      summary_en = EXCLUDED.summary_en,
      summary_bn = EXCLUDED.summary_bn,
      slug = EXCLUDED.slug;
      -- Intentionally preserves existing availability and publication on re-import!

    INSERT INTO public.rate_options (
      id, parent_id, kind, name_en, name_bn, mode, unit, unit_bn, quote_basis_qty,
      scope_en, scope_bn, draft_bn, source_release_status, active, price_minor, currency,
      price_version, is_recurring, billing_period, included_qty, alias_of,
      source_component_expression, allowance_summary_en, allowance_summary_bn
    )
    SELECT
      r ->> 'id', r ->> 'parent_id', r ->> 'kind', r ->> 'name_en', r ->> 'name_bn',
      r ->> 'mode', r ->> 'unit', r ->> 'unit_bn', COALESCE((r ->> 'quote_basis_qty')::integer, 1),
      COALESCE(r ->> 'scope_en', ''), COALESCE(r ->> 'scope_bn', ''),
      COALESCE((r ->> 'draft_bn')::boolean, true),
      COALESCE(r ->> 'source_release_status', 'PRE_RELEASE'),
      false, NULL, 'BDT', 'v1',
      COALESCE((r ->> 'is_recurring')::boolean, false),
      COALESCE(r ->> 'billing_period', 'one_time'),
      COALESCE((r ->> 'included_qty')::integer, 0),
      NULLIF(r ->> 'alias_of', ''),
      COALESCE(r ->> 'source_component_expression', ''),
      COALESCE(r ->> 'allowance_summary_en', ''),
      COALESCE(r ->> 'allowance_summary_bn', '')
    FROM jsonb_array_elements(v_rates) r
    ON CONFLICT (id) DO UPDATE SET
      parent_id = EXCLUDED.parent_id,
      kind = EXCLUDED.kind,
      name_en = EXCLUDED.name_en,
      name_bn = EXCLUDED.name_bn,
      mode = EXCLUDED.mode,
      unit = EXCLUDED.unit,
      unit_bn = EXCLUDED.unit_bn,
      scope_en = EXCLUDED.scope_en,
      scope_bn = EXCLUDED.scope_bn,
      is_recurring = EXCLUDED.is_recurring,
      billing_period = EXCLUDED.billing_period,
      included_qty = EXCLUDED.included_qty,
      alias_of = EXCLUDED.alias_of,
      source_component_expression = EXCLUDED.source_component_expression,
      allowance_summary_en = EXCLUDED.allowance_summary_en,
      allowance_summary_bn = EXCLUDED.allowance_summary_bn,
      updated_at_utc = now();
      -- Intentionally preserves founder-approved active, price_minor, source_release_status, and price_version!

    IF jsonb_typeof(v_compat) = 'array' AND jsonb_array_length(v_compat) > 0 THEN
      INSERT INTO public.addon_compatibility (addon_id, parent_service_id)
      SELECT c ->> 'addon_id', c ->> 'parent_service_id'
      FROM jsonb_array_elements(v_compat) c
      ON CONFLICT DO NOTHING;
    END IF;

    IF jsonb_typeof(v_sol_comps) = 'array' AND jsonb_array_length(v_sol_comps) > 0 THEN
      INSERT INTO public.solution_components (solution_id, component_rate_id, scope_key)
      SELECT sc ->> 'solution_id', sc ->> 'component_rate_id', COALESCE(sc ->> 'scope_key', '')
      FROM jsonb_array_elements(v_sol_comps) sc
      ON CONFLICT DO NOTHING;
    END IF;

    INSERT INTO public.catalog_publication_events (actor_id, summary)
    VALUES (v_actor, 'Applied catalog import batch ' || v_batch_id::text || ' (' || v_new_count::text || ' new, ' || v_mod_count::text || ' modified)');
  END IF;

  UPDATE public.staging_import_batches
  SET summary_json = jsonb_build_object(
    'dry_run', p_dry_run,
    'departments', jsonb_array_length(v_depts),
    'services', jsonb_array_length(v_services),
    'rates', v_rate_count,
    'new_rows', v_new_count,
    'modified_rows', v_mod_count,
    'unchanged_rows', v_unchanged_count
  )
  WHERE id = v_batch_id;

  RETURN jsonb_build_object(
    'batch_id', v_batch_id,
    'status', CASE WHEN p_dry_run THEN 'VALIDATED' ELSE 'PUBLISHED' END,
    'dry_run', p_dry_run,
    'new_rows', v_new_count,
    'modified_rows', v_mod_count,
    'unchanged_rows', v_unchanged_count,
    'total_rates', v_rate_count
  );
END;
$$;
