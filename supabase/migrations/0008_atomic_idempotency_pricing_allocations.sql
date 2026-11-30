-- 0008_atomic_idempotency_pricing_allocations.sql
-- Forward-only C7 financial, concurrency & subscription integrity migration:
-- 1. Atomic transaction-scoped advisory-lock idempotency (C7-001) across all 8 critical mutating RPCs.
-- 2. Consistent row-lock ordering across ALL payment RPCs including rpc_admin_reject_payment (C7-002).
-- 3. Pricing snapshot locking (FOR SHARE), bidirectional alias detection, two-package overlap detection,
--    package+addon overlap detection, add-on count limits & safe-integer overflow bounds (C7-003, C7-004).
-- 4. Historical verified payment reference collision audit table & non-silent backfill (C7-005).
-- 5. Subscription monetary cycle allocations, refund underfunding reconciliation, entitlement_status
--    separation & founder reconciliation RPC (C7-006).
-- 6. Explicit policy consent validation for subscription renewals (C7-007).

-- ============================================================================
-- 1. ATOMIC TRANSACTION-SCOPED IDEMPOTENCY HELPERS (C7-001)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.msit_acquire_idempotency(
  p_actor_id uuid,
  p_operation text,
  p_idempotency_key text,
  p_payload_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_clean_key text := NULLIF(trim(COALESCE(p_idempotency_key, '')), '');
  v_idem public.idempotency_records%ROWTYPE;
BEGIN
  IF v_clean_key IS NULL THEN
    RETURN NULL;
  END IF;
  IF char_length(v_clean_key) > 160 THEN
    RAISE EXCEPTION 'VALIDATION: Idempotency key exceeds maximum length of 160 characters.';
  END IF;

  -- Serialize concurrent callers sharing (actor_id, operation, key) until this transaction commits or rolls back.
  -- If this transaction rolls back on error, the lock releases automatically and no stale record is left behind.
  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_actor_id::text || '|' || p_operation || '|' || v_clean_key, 0)
  );

  SELECT * INTO v_idem
  FROM public.idempotency_records
  WHERE actor_id = p_actor_id
    AND operation = p_operation
    AND idempotency_key = v_clean_key
  FOR UPDATE;

  IF FOUND THEN
    IF v_idem.payload_hash <> p_payload_hash THEN
      RAISE EXCEPTION 'CONFLICT: Idempotency key already used with a different payload for %.', p_operation;
    END IF;
    RETURN v_idem.response_json;
  END IF;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.msit_store_idempotency(
  p_actor_id uuid,
  p_operation text,
  p_idempotency_key text,
  p_payload_hash text,
  p_response jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_clean_key text := NULLIF(trim(COALESCE(p_idempotency_key, '')), '');
BEGIN
  IF v_clean_key IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.idempotency_records (actor_id, operation, idempotency_key, payload_hash, response_json)
  VALUES (p_actor_id, p_operation, v_clean_key, p_payload_hash, p_response)
  ON CONFLICT (actor_id, operation, idempotency_key) DO NOTHING;
END;
$$;

-- ============================================================================
-- 2. HISTORICAL VERIFIED REFERENCE COLLISION AUDIT TABLE (C7-005)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.migration_conflict_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  migration_name text NOT NULL,
  conflict_type text NOT NULL,
  entity_key text NOT NULL,
  details_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  detected_at_utc timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_migration_conflict_report_key
  ON public.migration_conflict_reports (migration_name, conflict_type, entity_key);

ALTER TABLE public.migration_conflict_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS migration_conflicts_founder_only ON public.migration_conflict_reports;
CREATE POLICY migration_conflicts_founder_only ON public.migration_conflict_reports
  FOR SELECT TO authenticated
  USING (public.msit_is_founder_aal2());

-- Detect and report any historical normalized reference collisions across verified/refunded payments
-- rather than silently discarding them on upgrade.
INSERT INTO public.migration_conflict_reports (migration_name, conflict_type, entity_key, details_json)
SELECT
  '0008_atomic_idempotency_pricing_allocations',
  'VERIFIED_PAYMENT_REFERENCE_COLLISION',
  sub.method_id || ':' || sub.norm_ref,
  jsonb_build_object(
    'method_id', sub.method_id,
    'reference_normalized', sub.norm_ref,
    'payment_ids', sub.payment_ids,
    'order_ids', sub.order_ids,
    'collision_count', sub.cnt
  )
FROM (
  SELECT
    ps.method_id,
    public.msit_normalize_payment_reference(ps.reference_raw, ps.method_id) AS norm_ref,
    jsonb_agg(ps.id ORDER BY COALESCE(ps.reviewed_at_utc, ps.submitted_at_utc) ASC) AS payment_ids,
    jsonb_agg(ps.order_id ORDER BY COALESCE(ps.reviewed_at_utc, ps.submitted_at_utc) ASC) AS order_ids,
    count(*) AS cnt
  FROM public.payment_submissions ps
  WHERE ps.status IN ('VERIFIED', 'PARTIALLY_REFUNDED', 'REFUNDED')
    AND ps.verified_amount_minor IS NOT NULL
  GROUP BY ps.method_id, public.msit_normalize_payment_reference(ps.reference_raw, ps.method_id)
  HAVING count(*) > 1
) sub
ON CONFLICT (migration_name, conflict_type, entity_key) DO NOTHING;

-- Backfill earliest verified/partially-refunded/refunded payment per normalized ref if missing
INSERT INTO public.verified_payment_references (method_id, reference_normalized, payment_id, order_id, verified_at_utc)
SELECT DISTINCT ON (ps.method_id, public.msit_normalize_payment_reference(ps.reference_raw, ps.method_id))
  ps.method_id,
  public.msit_normalize_payment_reference(ps.reference_raw, ps.method_id),
  ps.id,
  ps.order_id,
  COALESCE(ps.reviewed_at_utc, ps.submitted_at_utc)
FROM public.payment_submissions ps
WHERE ps.status IN ('VERIFIED', 'PARTIALLY_REFUNDED', 'REFUNDED')
  AND ps.verified_amount_minor IS NOT NULL
ORDER BY
  ps.method_id,
  public.msit_normalize_payment_reference(ps.reference_raw, ps.method_id),
  COALESCE(ps.reviewed_at_utc, ps.submitted_at_utc) ASC
ON CONFLICT (method_id, reference_normalized) DO NOTHING;

-- ============================================================================
-- 3. SUBSCRIPTION MONETARY ALLOCATIONS & ENTITLEMENT RECONCILIATION (C7-006)
-- ============================================================================

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS entitlement_status text NOT NULL DEFAULT 'PENDING'
    CHECK (entitlement_status IN ('PENDING', 'ACTIVE', 'UNDERFUNDED_REVIEW', 'SUSPENDED', 'EXCEPTION_APPROVED', 'CANCELLED')),
  ADD COLUMN IF NOT EXISTS entitlement_note text NOT NULL DEFAULT '';

-- Backfill entitlement_status cleanly for any pre-existing subscriptions
UPDATE public.subscriptions
SET entitlement_status = CASE
  WHEN status = 'ACTIVE' THEN 'ACTIVE'
  WHEN status = 'CANCELLED' THEN 'CANCELLED'
  WHEN status = 'EXPIRED' THEN 'SUSPENDED'
  ELSE 'PENDING'
END
WHERE entitlement_status = 'PENDING' AND status <> 'PENDING';

CREATE TABLE IF NOT EXISTS public.subscription_cycle_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id uuid NOT NULL REFERENCES public.subscription_billing_cycles(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  payment_id uuid NOT NULL REFERENCES public.payment_submissions(id) ON DELETE RESTRICT,
  allocated_minor bigint NOT NULL CHECK (allocated_minor > 0),
  created_at_utc timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sub_cycle_alloc_cycle ON public.subscription_cycle_allocations(cycle_id);
CREATE INDEX IF NOT EXISTS idx_sub_cycle_alloc_order ON public.subscription_cycle_allocations(order_id);
CREATE INDEX IF NOT EXISTS idx_sub_cycle_alloc_payment ON public.subscription_cycle_allocations(payment_id);

ALTER TABLE public.subscription_cycle_allocations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sub_cycle_alloc_owner_or_founder_read ON public.subscription_cycle_allocations;
CREATE POLICY sub_cycle_alloc_owner_or_founder_read ON public.subscription_cycle_allocations
  FOR SELECT TO authenticated
  USING (
    public.msit_is_founder_aal2()
    OR EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = subscription_cycle_allocations.order_id AND o.owner_id = auth.uid()
    )
  );

-- Update subscription hydration helper to expose entitlement_status, entitlement_note, and funded totals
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
    'entitlement_status', s.entitlement_status,
    'entitlement_note', s.entitlement_note,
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
      SELECT jsonb_agg(
        to_jsonb(c) || jsonb_build_object(
          'allocated_minor', COALESCE((
            SELECT SUM(a.allocated_minor)::bigint
            FROM public.subscription_cycle_allocations a
            WHERE a.cycle_id = c.id
          ), 0)
        )
        ORDER BY c.cycle_number ASC
      )
      FROM public.subscription_billing_cycles c
      WHERE c.subscription_id = s.id
    ), '[]'::jsonb)
  )
  FROM public.subscriptions s
  WHERE s.id = p_subscription_id;
$$;

-- Helper to check net available funds for subscription cycles linked to an order
CREATE OR REPLACE FUNCTION public.msit_order_recurring_available_minor(p_order_id uuid)
RETURNS bigint
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_ord public.orders%ROWTYPE;
  v_net_paid bigint;
BEGIN
  SELECT * INTO v_ord FROM public.orders WHERE id = p_order_id;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  SELECT COALESCE(
    SUM(CASE WHEN entry_type = 'CREDIT_VERIFIED' THEN amount_minor ELSE -amount_minor END), 0
  )::bigint INTO v_net_paid
  FROM public.verified_ledger_entries
  WHERE order_id = p_order_id;

  -- On mixed one-time + recurring orders, one-time obligations must be covered alongside recurring cycles.
  RETURN GREATEST(0, GREATEST(0, v_net_paid) - COALESCE(v_ord.one_time_total_minor, 0));
END;
$$;

-- ============================================================================
-- 4. HARDENED rpc_create_order (C7-001, C7-003, C7-004)
--    - Atomic advisory-lock idempotency
--    - FOR SHARE lock on selected rate_options in deterministic id order
--    - Bidirectional alias detection (alias before canonical, canonical before alias, two aliases)
--    - Two-package component overlap & package+addon overlap detection
--    - Max add-on count per line & cumulative JS-safe-integer overflow bounds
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
  v_cached jsonb;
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
  v_total_line_count integer := 0;
  v_seen_rates text[] := ARRAY[]::text[];
  v_seen_canonicals text[] := ARRAY[]::text[];
  v_seen_scope_keys text[] := ARRAY[]::text[];
  v_seen_addons text[];
  v_has_launchsite boolean := false;
  v_solution_comp_ids text[] := ARRAY[]::text[];
  v_solution_comp_canonicals text[] := ARRAY[]::text[];
  v_this_sol_comps text[];
  v_comp_id text;
  v_comp_canonical text;
  v_canonical_id text;
  v_requested_rate_ids text[] := ARRAY[]::text[];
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

  v_payload_hash := public.msit_payload_hash(jsonb_build_object(
    'items', p_items,
    'brief_summary', trim(p_brief_summary),
    'policy_accepted', p_policy_accepted,
    'policy_version', p_policy_version
  ));
  v_cached := public.msit_acquire_idempotency(v_uid, 'CREATE_ORDER', p_idempotency_key, v_payload_hash);
  IF v_cached IS NOT NULL THEN
    RETURN v_cached;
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

  -- Collect all referenced rate & add-on IDs and lock them FOR SHARE in deterministic order
  -- so concurrent founder rate updates cannot tear a checkout snapshot mid-calculation.
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    IF (v_item ->> 'rate_id') IS NOT NULL THEN
      v_requested_rate_ids := array_append(v_requested_rate_ids, v_item ->> 'rate_id');
    END IF;
    IF v_item ? 'addons' AND jsonb_typeof(v_item -> 'addons') = 'array' THEN
      IF jsonb_array_length(v_item -> 'addons') > 25 THEN
        RAISE EXCEPTION 'VALIDATION: Item % exceeds maximum limit of 25 add-ons.', COALESCE(v_item ->> 'rate_id', 'unknown');
      END IF;
      FOR v_addon IN SELECT * FROM jsonb_array_elements(v_item -> 'addons')
      LOOP
        IF (v_addon ->> 'addon_id') IS NOT NULL THEN
          v_requested_rate_ids := array_append(v_requested_rate_ids, v_addon ->> 'addon_id');
        END IF;
      END LOOP;
    END IF;
  END LOOP;

  IF array_length(v_requested_rate_ids, 1) > 0 THEN
    PERFORM 1
    FROM public.rate_options
    WHERE id = ANY(v_requested_rate_ids)
    ORDER BY id ASC
    FOR SHARE;
  END IF;

  -- Pass 1: collect solution component rate IDs and detect overlapping signature solutions
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    IF (v_item ->> 'rate_id') IS NOT NULL THEN
      SELECT array_agg(sc.component_rate_id) INTO v_this_sol_comps
      FROM public.solution_components sc
      WHERE sc.solution_id = (v_item ->> 'rate_id');

      IF v_this_sol_comps IS NOT NULL THEN
        FOREACH v_comp_id IN ARRAY v_this_sol_comps
        LOOP
          SELECT COALESCE(ro.alias_of, ro.id) INTO v_comp_canonical
          FROM public.rate_options ro WHERE ro.id = v_comp_id;
          v_comp_canonical := COALESCE(v_comp_canonical, v_comp_id);

          IF v_comp_id = ANY(v_solution_comp_ids) OR v_comp_canonical = ANY(v_solution_comp_canonicals) THEN
            RAISE EXCEPTION 'CONFLICT: Selected signature solutions overlap on component %.', v_comp_id;
          END IF;

          v_solution_comp_ids := array_append(v_solution_comp_ids, v_comp_id);
          v_solution_comp_canonicals := array_append(v_solution_comp_canonicals, v_comp_canonical);
        END LOOP;
      END IF;
    END IF;
  END LOOP;

  -- Pass 2: validate every item & add-on strictly against server catalog
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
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

    -- Bidirectional alias exclusivity & K01 <-> W03-LAUNCHSITE guard
    IF v_rate.id IN ('K01', 'W03-LAUNCHSITE') OR COALESCE(v_rate.alias_of, '') IN ('K01', 'W03-LAUNCHSITE') THEN
      IF v_has_launchsite THEN
        RAISE EXCEPTION 'CONFLICT: K01 (LaunchSite) and W03-LAUNCHSITE cannot be billed together.';
      END IF;
      v_has_launchsite := true;
    END IF;

    v_canonical_id := COALESCE(NULLIF(trim(COALESCE(v_rate.alias_of, '')), ''), v_rate.id);
    IF v_canonical_id = ANY(v_seen_canonicals) THEN
      RAISE EXCEPTION 'CONFLICT: Rate % duplicates canonical scope % already present in cart.', v_rate.id, v_canonical_id;
    END IF;
    v_seen_canonicals := array_append(v_seen_canonicals, v_canonical_id);

    -- Package-component overlap (works for both canonical and alias component IDs)
    IF v_rate.kind <> 'SOLUTION' AND (v_rate.id = ANY(v_solution_comp_ids) OR v_canonical_id = ANY(v_solution_comp_canonicals)) THEN
      RAISE EXCEPTION 'CONFLICT: Rate % is already included inside a selected signature solution.', v_rate.id;
    END IF;

    IF NULLIF(trim(COALESCE(v_item ->> 'scope_key', '')), '') IS NOT NULL THEN
      IF trim(v_item ->> 'scope_key') = ANY(v_seen_scope_keys) THEN
        RAISE EXCEPTION 'CONFLICT: Duplicate scope key % cannot be billed twice.', trim(v_item ->> 'scope_key');
      END IF;
      v_seen_scope_keys := array_append(v_seen_scope_keys, trim(v_item ->> 'scope_key'));
    END IF;

    IF v_rate.parent_id <> COALESCE(v_item ->> 'parent_id', '') THEN
      RAISE EXCEPTION 'VALIDATION: Parent mismatch for rate %.', v_rate.id;
    END IF;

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
      IF v_monthly_total > v_safe_max_minor - v_line_total THEN
        RAISE EXCEPTION 'VALIDATION: Cumulative recurring total exceeds safe commercial limit.';
      END IF;
      v_monthly_total := v_monthly_total + v_line_total;
    ELSE
      IF v_one_time_total > v_safe_max_minor - v_line_total THEN
        RAISE EXCEPTION 'VALIDATION: Cumulative one-time total exceeds safe commercial limit.';
      END IF;
      v_one_time_total := v_one_time_total + v_line_total;
    END IF;

    v_total_line_count := v_total_line_count + 1;
    IF v_total_line_count > 100 THEN
      RAISE EXCEPTION 'VALIDATION: Order exceeds maximum of 100 total commercial lines.';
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

    -- Strictly validate compatible add-ons server-side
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

        -- Package + included add-on overlap guard
        IF v_addon_row.id = ANY(v_solution_comp_ids)
           OR COALESCE(NULLIF(trim(COALESCE(v_addon_row.alias_of, '')), ''), v_addon_row.id) = ANY(v_solution_comp_canonicals) THEN
          RAISE EXCEPTION 'CONFLICT: Add-on % is already included inside a selected signature solution.', v_addon_row.id;
        END IF;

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
          IF v_monthly_total > v_safe_max_minor - v_line_total THEN
            RAISE EXCEPTION 'VALIDATION: Cumulative recurring total exceeds safe commercial limit.';
          END IF;
          v_monthly_total := v_monthly_total + v_line_total;
        ELSE
          IF v_one_time_total > v_safe_max_minor - v_line_total THEN
            RAISE EXCEPTION 'VALIDATION: Cumulative one-time total exceeds safe commercial limit.';
          END IF;
          v_one_time_total := v_one_time_total + v_line_total;
        END IF;

        v_total_line_count := v_total_line_count + 1;
        IF v_total_line_count > 100 THEN
          RAISE EXCEPTION 'VALIDATION: Order exceeds maximum of 100 total commercial lines.';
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

  IF v_one_time_total > v_safe_max_minor - v_monthly_total THEN
    RAISE EXCEPTION 'VALIDATION: Total payable exceeds safe commercial limit.';
  END IF;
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
  PERFORM public.msit_store_idempotency(v_uid, 'CREATE_ORDER', p_idempotency_key, v_payload_hash, v_response);
  RETURN v_response;
END;
$$;

-- ============================================================================
-- 5. ATOMIC IDEMPOTENT QUOTE ACCEPTANCE (C7-001)
-- ============================================================================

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
  v_cached jsonb;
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

  v_payload_hash := public.msit_payload_hash(jsonb_build_object(
    'quote_id', p_quote_id,
    'policy_accepted', p_policy_accepted,
    'policy_version', p_policy_version,
    'expected_offer_version', p_expected_offer_version,
    'expected_amount_minor', p_expected_amount_minor
  ));
  v_cached := public.msit_acquire_idempotency(v_uid, 'ACCEPT_QUOTE', p_idempotency_key, v_payload_hash);
  IF v_cached IS NOT NULL THEN
    RETURN v_cached;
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
  PERFORM public.msit_store_idempotency(v_uid, 'ACCEPT_QUOTE', p_idempotency_key, v_payload_hash, v_response);
  RETURN v_response;
END;
$$;

-- ============================================================================
-- 6. ATOMIC IDEMPOTENT PAYMENT SUBMISSION, VERIFICATION, REJECTION & REFUND
--    (C7-001, C7-002, C7-006)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.rpc_admin_reject_payment(
  p_payment_id uuid,
  p_reason text,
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
  v_cached jsonb;
  v_order_id uuid;
  v_ord public.orders%ROWTYPE;
  v_pay public.payment_submissions%ROWTYPE;
  v_response jsonb;
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;
  IF char_length(trim(COALESCE(p_reason, ''))) < 5 THEN RAISE EXCEPTION 'VALIDATION: Rejection reason required (min 5 chars).'; END IF;

  v_payload_hash := public.msit_payload_hash(jsonb_build_object(
    'payment_id', p_payment_id,
    'reason', trim(p_reason)
  ));
  v_cached := public.msit_acquire_idempotency(v_uid, 'ADMIN_REJECT_PAYMENT', p_idempotency_key, v_payload_hash);
  IF v_cached IS NOT NULL THEN
    RETURN v_cached;
  END IF;

  -- Consistent lock ordering across ALL payment RPCs: orders FIRST, then payment_submissions!
  SELECT order_id INTO v_order_id FROM public.payment_submissions WHERE id = p_payment_id;
  IF v_order_id IS NULL THEN RAISE EXCEPTION 'NOT_FOUND: Payment not found.'; END IF;

  SELECT * INTO v_ord FROM public.orders WHERE id = v_order_id FOR UPDATE;
  SELECT * INTO v_pay FROM public.payment_submissions WHERE id = p_payment_id FOR UPDATE;

  IF v_pay.status NOT IN ('SUBMITTED', 'UNDER_REVIEW') THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Payment already %.', v_pay.status;
  END IF;

  UPDATE public.payment_submissions
  SET status = 'REJECTED', reviewed_at_utc = now(), review_note = trim(p_reason), review_actor_id = v_uid
  WHERE id = p_payment_id
  RETURNING * INTO v_pay;

  IF v_ord.verified_paid_minor = 0 AND v_ord.state = 'PAYMENT_REVIEW' THEN
    UPDATE public.orders SET state = 'AWAITING_PAYMENT', updated_at_utc = now() WHERE id = v_ord.id;
    INSERT INTO public.order_events (order_id, from_state, to_state, actor_role, reason)
    VALUES (v_ord.id, v_ord.state, 'AWAITING_PAYMENT', 'FOUNDER_ADMIN', 'Payment rejected: ' || trim(p_reason));
  END IF;

  INSERT INTO public.notifications (
    recipient_id, event_id, type, title_en, title_bn, body_en, body_bn, target_route
  ) VALUES (
    v_ord.owner_id, 'pay-rejected-' || v_pay.id::text, 'PAYMENT',
    'Payment Rejected — ' || v_ord.order_code, 'পেমেন্ট প্রত্যাখ্যাত — ' || v_ord.order_code,
    trim(p_reason), trim(p_reason), '/checkout/' || v_ord.id::text
  ) ON CONFLICT (recipient_id, event_id, type) DO NOTHING;

  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (v_uid, 'FOUNDER_ADMIN', 'PAYMENT_REJECTED', 'PAYMENT', v_pay.id::text, trim(p_reason));

  v_response := jsonb_build_object('payment', to_jsonb(v_pay), 'order', public.msit_hydrate_order_json(v_ord.id));
  PERFORM public.msit_store_idempotency(v_uid, 'ADMIN_REJECT_PAYMENT', p_idempotency_key, v_payload_hash, v_response);
  RETURN v_response;
END;
$$;

-- Drop legacy 2-arg signature so all callers route to consistent lock-ordered 3-arg version
DROP FUNCTION IF EXISTS public.rpc_admin_reject_payment(uuid, text);

-- Upgrade rpc_admin_verify_payment with atomic idempotency + subscription_cycle_allocations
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
  v_cached jsonb;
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
  v_cycle_id uuid;
  v_cycle_rec public.subscription_billing_cycles%ROWTYPE;
  v_existing_alloc bigint;
  v_needed bigint;
  v_recurring_avail bigint;
  v_total_allocated bigint;
  v_alloc_now bigint;
  v_response jsonb;
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;
  IF char_length(trim(COALESCE(p_ledger_note, ''))) < 5 THEN
    RAISE EXCEPTION 'VALIDATION: Explicit ledger verification note required (min 5 chars).';
  END IF;
  IF p_verified_amount_minor IS NULL OR p_verified_amount_minor <= 0 THEN
    RAISE EXCEPTION 'VALIDATION: Verified amount must be positive.';
  END IF;

  v_payload_hash := public.msit_payload_hash(jsonb_build_object(
    'payment_id', p_payment_id,
    'verified_amount_minor', p_verified_amount_minor,
    'ledger_note', trim(p_ledger_note)
  ));
  v_cached := public.msit_acquire_idempotency(v_uid, 'ADMIN_VERIFY_PAYMENT', p_idempotency_key, v_payload_hash);
  IF v_cached IS NOT NULL THEN
    RETURN v_cached;
  END IF;

  -- Consistent lock ordering: orders FIRST, then payment_submissions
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

  -- Provision initial subscriptions & cycles for recurring lines when fully funded (multi-plan & mixed-order safe)
  IF v_new_due = 0 THEN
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
              owner_id, plan_id, plan_name_en, plan_name_bn, status, entitlement_status, monthly_amount_minor,
              allowance_summary_en, allowance_summary_bn, linked_order_id, renewal_requested, billing_policy, is_demo
            ) VALUES (
              v_ord.owner_id,
              v_line ->> 'rate_id',
              COALESCE(v_plan.name_en, v_line ->> 'name_en'),
              COALESCE(v_plan.name_bn, v_line ->> 'name_en'),
              'PENDING',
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
              v_ord.id, v_pay.id, false, 'PENDING_PAYMENT'
            )
            RETURNING id INTO v_cycle_id;
          END IF;
        END IF;
      END LOOP;
    END IF;

    -- Allocate available verified recurring funds across all linked PENDING_PAYMENT cycles deterministically
    v_recurring_avail := public.msit_order_recurring_available_minor(v_ord.id);
    SELECT COALESCE(SUM(allocated_minor), 0)::bigint INTO v_total_allocated
    FROM public.subscription_cycle_allocations
    WHERE order_id = v_ord.id;

    v_recurring_avail := GREATEST(0, v_recurring_avail - v_total_allocated);

    FOR v_cycle_rec IN
      SELECT * FROM public.subscription_billing_cycles
      WHERE linked_order_id = v_ord.id AND status = 'PENDING_PAYMENT'
      ORDER BY cycle_number ASC, created_at_utc ASC
      FOR UPDATE
    LOOP
      SELECT COALESCE(SUM(allocated_minor), 0)::bigint INTO v_existing_alloc
      FROM public.subscription_cycle_allocations
      WHERE cycle_id = v_cycle_rec.id;

      v_needed := GREATEST(0, v_cycle_rec.amount_minor - v_existing_alloc);
      IF v_needed > 0 AND v_recurring_avail >= v_needed THEN
        v_alloc_now := v_needed;
        INSERT INTO public.subscription_cycle_allocations (cycle_id, order_id, payment_id, allocated_minor)
        VALUES (v_cycle_rec.id, v_ord.id, v_pay.id, v_alloc_now);
        v_recurring_avail := v_recurring_avail - v_alloc_now;
        v_existing_alloc := v_existing_alloc + v_alloc_now;
      END IF;

      IF v_existing_alloc >= v_cycle_rec.amount_minor THEN
        UPDATE public.subscription_billing_cycles
        SET status = 'PAID_READY',
            allocated_payment_id = COALESCE(allocated_payment_id, v_pay.id)
        WHERE id = v_cycle_rec.id;
      END IF;
    END LOOP;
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
  PERFORM public.msit_store_idempotency(v_uid, 'ADMIN_VERIFY_PAYMENT', p_idempotency_key, v_payload_hash, v_response);
  RETURN v_response;
END;
$$;

-- Upgrade rpc_admin_refund_payment with atomic idempotency + subscription underfunding reconciliation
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
  v_cached jsonb;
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
  v_recurring_avail bigint;
  v_total_cycle_needed bigint;
  v_cycle_rec public.subscription_billing_cycles%ROWTYPE;
  v_response jsonb;
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;
  IF char_length(trim(COALESCE(p_reason, ''))) < 5 THEN RAISE EXCEPTION 'VALIDATION: Refund reason required (min 5 chars).'; END IF;

  v_payload_hash := public.msit_payload_hash(jsonb_build_object(
    'payment_id', p_payment_id,
    'refund_amount_minor', p_refund_amount_minor,
    'reason', trim(p_reason),
    'refund_reference', trim(COALESCE(p_refund_reference, ''))
  ));
  v_cached := public.msit_acquire_idempotency(v_uid, 'ADMIN_REFUND_PAYMENT', p_idempotency_key, v_payload_hash);
  IF v_cached IS NOT NULL THEN
    RETURN v_cached;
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

  SELECT COALESCE(
    SUM(CASE WHEN entry_type = 'CREDIT_VERIFIED' THEN amount_minor ELSE -amount_minor END), 0
  )::bigint INTO v_net_paid
  FROM public.verified_ledger_entries
  WHERE order_id = v_ord.id;

  v_net_paid := GREATEST(0, v_net_paid);
  v_new_due := GREATEST(0, v_ord.total_payable_minor - v_net_paid);
  v_overpay := GREATEST(0, v_net_paid - v_ord.total_payable_minor);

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

  -- Reconcile any subscription billing cycles linked to this refunded order:
  -- 1. Unactivated PAID_READY cycles revert to PENDING_PAYMENT if net recurring funding falls short.
  -- 2. Already ACTIVE subscriptions are flagged UNDERFUNDED_REVIEW (never silently left funded or auto-revoked without founder action).
  v_recurring_avail := public.msit_order_recurring_available_minor(v_ord.id);
  SELECT COALESCE(SUM(amount_minor), 0)::bigint INTO v_total_cycle_needed
  FROM public.subscription_billing_cycles
  WHERE linked_order_id = v_ord.id
    AND is_free_intro IS DISTINCT FROM true
    AND status IN ('PAID_READY', 'ACTIVE');

  IF v_total_cycle_needed > 0 AND v_recurring_avail < v_total_cycle_needed THEN
    FOR v_cycle_rec IN
      SELECT * FROM public.subscription_billing_cycles
      WHERE linked_order_id = v_ord.id
        AND is_free_intro IS DISTINCT FROM true
        AND status IN ('PAID_READY', 'ACTIVE')
      FOR UPDATE
    LOOP
      IF v_cycle_rec.status = 'PAID_READY' THEN
        UPDATE public.subscription_billing_cycles
        SET status = 'PENDING_PAYMENT'
        WHERE id = v_cycle_rec.id;

        INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
        VALUES (v_uid, 'FOUNDER_ADMIN', 'SUBSCRIPTION_CYCLE_UNFUNDED', 'SUBSCRIPTION', v_cycle_rec.subscription_id::text,
          'Cycle #' || v_cycle_rec.cycle_number::text || ' reverted to PENDING_PAYMENT after refund on ' || v_ord.order_code);
      ELSIF v_cycle_rec.status = 'ACTIVE' THEN
        UPDATE public.subscriptions
        SET entitlement_status = 'UNDERFUNDED_REVIEW',
            entitlement_note = 'Linked order ' || v_ord.order_code || ' became underfunded after refund (' || trim(p_reason) || '). Founder review required.'
        WHERE id = v_cycle_rec.subscription_id;

        INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
        VALUES (v_uid, 'FOUNDER_ADMIN', 'SUBSCRIPTION_UNDERFUNDED_REVIEW', 'SUBSCRIPTION', v_cycle_rec.subscription_id::text,
          'Active subscription flagged UNDERFUNDED_REVIEW after refund on ' || v_ord.order_code);
      END IF;
    END LOOP;
  END IF;

  INSERT INTO public.order_events (order_id, from_state, to_state, actor_role, reason)
  VALUES (v_ord.id, v_ord.state, v_next_state, 'FOUNDER_ADMIN', 'Refund recorded (' || p_refund_amount_minor::text || ' minor): ' || trim(p_reason));

  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (v_uid, 'FOUNDER_ADMIN', 'PAYMENT_REFUNDED', 'PAYMENT', v_pay.id::text, v_new_status || ' amount=' || p_refund_amount_minor::text || ' ' || trim(p_reason));

  v_response := jsonb_build_object(
    'payment', to_jsonb(v_pay),
    'refund', to_jsonb(v_refund),
    'order', public.msit_hydrate_order_json(v_ord.id)
  );
  PERFORM public.msit_store_idempotency(v_uid, 'ADMIN_REFUND_PAYMENT', p_idempotency_key, v_payload_hash, v_response);
  RETURN v_response;
END;
$$;

-- ============================================================================
-- 7. SUBSCRIPTION RENEWAL CONSENT GUARD & FOUNDER ENTITLEMENT RECONCILIATION (C7-006, C7-007)
-- ============================================================================

DROP FUNCTION IF EXISTS public.rpc_request_subscription_renewal(uuid, text);

CREATE OR REPLACE FUNCTION public.rpc_request_subscription_renewal(
  p_subscription_id uuid,
  p_policy_accepted boolean DEFAULT false,
  p_policy_version text DEFAULT NULL,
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
  v_cached jsonb;
  v_sub public.subscriptions%ROWTYPE;
  v_biz text;
  v_active_policy text;
  v_next_cycle integer;
  v_order_code text;
  v_order_id uuid;
  v_cycle_id uuid;
  v_lines jsonb;
  v_response jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED: Sign in required.'; END IF;
  IF p_policy_accepted IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'VALIDATION: Explicit policy consent is required before creating a renewal order.';
  END IF;

  SELECT universal_policy_version INTO v_active_policy FROM public.content_settings WHERE id = 1;
  IF v_active_policy IS NULL OR NULLIF(trim(COALESCE(p_policy_version, '')), '') IS DISTINCT FROM v_active_policy THEN
    RAISE EXCEPTION 'PRICE_CHANGED: Active policy version mismatch for subscription renewal.';
  END IF;

  v_payload_hash := public.msit_payload_hash(jsonb_build_object(
    'subscription_id', p_subscription_id,
    'policy_accepted', p_policy_accepted,
    'policy_version', v_active_policy
  ));
  v_cached := public.msit_acquire_idempotency(v_uid, 'REQUEST_SUB_RENEWAL', p_idempotency_key, v_payload_hash);
  IF v_cached IS NOT NULL THEN
    RETURN v_cached;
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
  SELECT COALESCE(MAX(cycle_number), 0) + 1 INTO v_next_cycle
  FROM public.subscription_billing_cycles WHERE subscription_id = p_subscription_id;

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
    0, v_sub.monthly_amount_minor, 0, v_active_policy, now(),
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
  VALUES (v_order_id, NULL, 'AWAITING_PAYMENT', 'CUSTOMER', 'Renewal order created after explicit policy consent (' || v_active_policy || ') for cycle #' || v_next_cycle::text);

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
  PERFORM public.msit_store_idempotency(v_uid, 'REQUEST_SUB_RENEWAL', p_idempotency_key, v_payload_hash, v_response);
  RETURN v_response;
END;
$$;

-- Upgrade rpc_admin_activate_subscription with atomic idempotency + cycle allocation verification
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
  v_cached jsonb;
  v_sub public.subscriptions%ROWTYPE;
  v_cycle public.subscription_billing_cycles%ROWTYPE;
  v_ord public.orders%ROWTYPE;
  v_recurring_avail bigint;
  v_total_cycle_needed bigint;
  v_start timestamptz;
  v_end timestamptz;
  v_response jsonb;
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;

  v_payload_hash := public.msit_payload_hash(jsonb_build_object('subscription_id', p_subscription_id));
  v_cached := public.msit_acquire_idempotency(v_uid, 'ADMIN_ACTIVATE_SUB', p_idempotency_key, v_payload_hash);
  IF v_cached IS NOT NULL THEN
    RETURN v_cached;
  END IF;

  SELECT * INTO v_sub FROM public.subscriptions WHERE id = p_subscription_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Subscription not found.'; END IF;
  IF v_sub.status = 'CANCELLED' THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Cancelled subscriptions cannot be reactivated; create a new subscription order.';
  END IF;

  SELECT * INTO v_cycle
  FROM public.subscription_billing_cycles
  WHERE subscription_id = p_subscription_id AND status = 'PAID_READY'
  ORDER BY cycle_number ASC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    IF v_sub.status = 'PENDING' AND v_sub.linked_order_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.subscription_billing_cycles WHERE subscription_id = p_subscription_id AND linked_order_id = v_sub.linked_order_id) THEN
      SELECT * INTO v_ord FROM public.orders WHERE id = v_sub.linked_order_id FOR SHARE;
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

  IF v_cycle.is_free_intro IS DISTINCT FROM true THEN
    IF v_cycle.linked_order_id IS NULL THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: Paid billing cycle requires a linked verified order.';
    END IF;
    SELECT * INTO v_ord FROM public.orders WHERE id = v_cycle.linked_order_id FOR SHARE;
    IF NOT FOUND OR v_ord.balance_due_minor > 0 THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: Linked billing cycle order does not have sufficient verified payment.';
    END IF;
    v_recurring_avail := public.msit_order_recurring_available_minor(v_cycle.linked_order_id);
    SELECT COALESCE(SUM(amount_minor), 0)::bigint INTO v_total_cycle_needed
    FROM public.subscription_billing_cycles
    WHERE linked_order_id = v_cycle.linked_order_id
      AND is_free_intro IS DISTINCT FROM true
      AND status IN ('PAID_READY', 'ACTIVE');
    IF v_recurring_avail < v_total_cycle_needed THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: Net verified funds on linked order do not cover all allocated subscription cycles.';
    END IF;
  END IF;

  -- Provisional FIXED_30_DAYS billing policy (explicitly 30 fixed days, never claimed as calendar month)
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
      entitlement_status = 'ACTIVE',
      entitlement_note = '',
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
    'Cycle #' || v_cycle.cycle_number::text || ' active for 30 days until ' || to_char(v_end AT TIME ZONE 'Asia/Dhaka', 'YYYY-MM-DD') || '.',
    'চক্র #' || v_cycle.cycle_number::text || ' ৩০ দিনের জন্য সক্রিয় হয়েছে।',
    '/app/subscriptions'
  ) ON CONFLICT (recipient_id, event_id, type) DO NOTHING;

  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (v_uid, 'FOUNDER_ADMIN', 'SUBSCRIPTION_ACTIVATED', 'SUBSCRIPTION', p_subscription_id::text, 'Activated cycle #' || v_cycle.cycle_number::text || ' (FIXED_30_DAYS)');

  v_response := public.msit_hydrate_subscription_json(p_subscription_id);
  PERFORM public.msit_store_idempotency(v_uid, 'ADMIN_ACTIVATE_SUB', p_idempotency_key, v_payload_hash, v_response);
  RETURN v_response;
END;
$$;

-- Founder-controlled entitlement reconciliation RPC (separates financial refund from access decisions)
CREATE OR REPLACE FUNCTION public.rpc_admin_reconcile_subscription_entitlement(
  p_subscription_id uuid,
  p_action text,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_sub public.subscriptions%ROWTYPE;
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;
  IF char_length(trim(COALESCE(p_reason, ''))) < 5 THEN
    RAISE EXCEPTION 'VALIDATION: Reconciliation reason required (min 5 chars).';
  END IF;
  IF p_action NOT IN ('APPROVE_EXCEPTION', 'SUSPEND_ACCESS', 'CANCEL_SUBSCRIPTION', 'RESTORE_ACTIVE') THEN
    RAISE EXCEPTION 'VALIDATION: Unsupported reconciliation action %.', COALESCE(p_action, 'null');
  END IF;

  SELECT * INTO v_sub FROM public.subscriptions WHERE id = p_subscription_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Subscription not found.'; END IF;

  IF p_action = 'APPROVE_EXCEPTION' THEN
    UPDATE public.subscriptions
    SET entitlement_status = 'EXCEPTION_APPROVED',
        entitlement_note = trim(p_reason)
    WHERE id = p_subscription_id;
  ELSIF p_action = 'SUSPEND_ACCESS' THEN
    UPDATE public.subscriptions
    SET entitlement_status = 'SUSPENDED',
        entitlement_note = trim(p_reason)
    WHERE id = p_subscription_id;
  ELSIF p_action = 'CANCEL_SUBSCRIPTION' THEN
    UPDATE public.subscriptions
    SET status = 'CANCELLED',
        entitlement_status = 'CANCELLED',
        entitlement_note = trim(p_reason),
        renewal_requested = false
    WHERE id = p_subscription_id;

    UPDATE public.subscription_billing_cycles
    SET status = 'CANCELLED'
    WHERE subscription_id = p_subscription_id AND status IN ('PENDING_PAYMENT', 'PAID_READY', 'ACTIVE');

    UPDATE public.renewal_requests
    SET status = 'CANCELLED'
    WHERE subscription_id = p_subscription_id AND status = 'PENDING';
  ELSIF p_action = 'RESTORE_ACTIVE' THEN
    IF v_sub.status = 'CANCELLED' THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: Cancelled subscriptions cannot be restored.';
    END IF;
    UPDATE public.subscriptions
    SET entitlement_status = 'ACTIVE',
        entitlement_note = trim(p_reason)
    WHERE id = p_subscription_id;
  END IF;

  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (v_uid, 'FOUNDER_ADMIN', 'SUBSCRIPTION_ENTITLEMENT_' || p_action, 'SUBSCRIPTION', p_subscription_id::text, trim(p_reason));

  RETURN public.msit_hydrate_subscription_json(p_subscription_id);
END;
$$;

-- ============================================================================
-- 8. LEAST-PRIVILEGE GRANTS FOR 0008 OBJECTS
-- ============================================================================

REVOKE ALL ON TABLE public.migration_conflict_reports FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.migration_conflict_reports FROM authenticated;
GRANT SELECT ON TABLE public.migration_conflict_reports TO authenticated;

REVOKE ALL ON TABLE public.subscription_cycle_allocations FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.subscription_cycle_allocations FROM authenticated;
GRANT SELECT ON TABLE public.subscription_cycle_allocations TO authenticated;

REVOKE ALL ON FUNCTION public.msit_acquire_idempotency(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.msit_store_idempotency(uuid, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.msit_order_recurring_available_minor(uuid) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_admin_reject_payment(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_reject_payment(uuid, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_request_subscription_renewal(uuid, boolean, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_request_subscription_renewal(uuid, boolean, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_admin_reconcile_subscription_entitlement(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_reconcile_subscription_entitlement(uuid, text, text) TO authenticated;
