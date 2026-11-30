-- 0005_rpc_transactions.sql
-- Server-authoritative transactional PostgreSQL RPCs with SECURITY DEFINER,
-- pinned search_path, row locks (FOR UPDATE), state machine enforcement, and atomic ledger/receipts.

-- Helper: hydrate full OrderRecord jsonb matching frontend DTO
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

-- Helper: ensure caller has a business profile and return business_name
CREATE OR REPLACE FUNCTION public.msit_ensure_business(p_user_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_name text;
  v_display text;
BEGIN
  SELECT business_name INTO v_name FROM public.businesses WHERE owner_id = p_user_id;
  IF v_name IS NOT NULL THEN
    RETURN v_name;
  END IF;
  SELECT display_name INTO v_display FROM public.profiles WHERE user_id = p_user_id;
  v_name := COALESCE(NULLIF(trim(v_display), ''), 'Customer') || ' Business';
  INSERT INTO public.businesses (owner_id, business_name)
  VALUES (p_user_id, v_name)
  ON CONFLICT (owner_id) DO NOTHING;
  SELECT business_name INTO v_name FROM public.businesses WHERE owner_id = p_user_id;
  RETURN v_name;
END;
$$;

-- 1. Server-Authoritative Instant Order Creation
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
  v_existing_id uuid;
  v_active_policy text;
  v_biz_name text;
  v_item jsonb;
  v_rate public.rate_options%ROWTYPE;
  v_addon jsonb;
  v_addon_row public.rate_options%ROWTYPE;
  v_qty integer;
  v_billable integer;
  v_unit_minor bigint;
  v_line_total bigint;
  v_one_time_total bigint := 0;
  v_monthly_total bigint := 0;
  v_lines jsonb := '[]'::jsonb;
  v_seen_rates text[] := ARRAY[]::text[];
  v_order_id uuid;
  v_order_code text;
  v_total_payable bigint;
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

  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_existing_id FROM public.orders WHERE idempotency_key = p_idempotency_key AND owner_id = v_uid;
    IF v_existing_id IS NOT NULL THEN
      RETURN public.msit_hydrate_order_json(v_existing_id);
    END IF;
  END IF;

  SELECT universal_policy_version INTO v_active_policy FROM public.content_settings WHERE id = 1;
  IF v_active_policy IS NULL OR p_policy_version IS DISTINCT FROM v_active_policy THEN
    RAISE EXCEPTION 'PRICE_CHANGED: Active policy version mismatch.';
  END IF;

  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'VALIDATION: Cart cannot be empty.';
  END IF;

  v_biz_name := public.msit_ensure_business(v_uid);

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    SELECT * INTO v_rate FROM public.rate_options WHERE id = (v_item ->> 'rate_id');
    IF NOT FOUND THEN
      RAISE EXCEPTION 'NOT_FOUND: Rate % does not exist.', (v_item ->> 'rate_id');
    END IF;
    IF v_rate.id = ANY(v_seen_rates) THEN
      RAISE EXCEPTION 'VALIDATION: Duplicate rate_id % in cart.', v_rate.id;
    END IF;
    v_seen_rates := array_append(v_seen_rates, v_rate.id);

    IF v_rate.parent_id <> (v_item ->> 'parent_id') THEN
      RAISE EXCEPTION 'VALIDATION: Parent mismatch for rate %.', v_rate.id;
    END IF;
    IF v_rate.active IS DISTINCT FROM true OR v_rate.source_release_status <> 'APPROVED' OR v_rate.price_minor IS NULL THEN
      RAISE EXCEPTION 'RATE_NOT_APPROVED: Rate % is not approved for instant checkout.', v_rate.id;
    END IF;
    IF v_rate.mode NOT IN ('fixed', 'unit', 'hourly') THEN
      RAISE EXCEPTION 'RATE_NOT_APPROVED: Rate mode % requires quote workflow.', v_rate.mode;
    END IF;
    IF (v_item ->> 'snapshot_price_version') IS DISTINCT FROM v_rate.price_version
       OR NULLIF(v_item ->> 'snapshot_unit_price_minor', '')::bigint IS DISTINCT FROM v_rate.price_minor THEN
      RAISE EXCEPTION 'PRICE_CHANGED: Snapshot mismatch for %.', v_rate.id;
    END IF;

    v_qty := GREATEST(1, LEAST(10000, COALESCE((v_item ->> 'requested_qty')::integer, 1)));
    v_billable := GREATEST(0, v_qty - COALESCE(v_rate.included_qty, 0));
    v_unit_minor := v_rate.price_minor;
    v_line_total := v_unit_minor * v_billable;

    IF v_rate.is_recurring THEN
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
      'is_recurring', v_rate.is_recurring,
      'instant_checkout_eligible', true,
      'requires_quote', false,
      'price_version', v_rate.price_version,
      'stale_price_detected', false,
      'warnings', '[]'::jsonb
    ));

    -- Validate compatible add-ons server-side
    IF jsonb_typeof(v_item -> 'addons') = 'array' THEN
      FOR v_addon IN SELECT * FROM jsonb_array_elements(v_item -> 'addons')
      LOOP
        SELECT * INTO v_addon_row FROM public.rate_options WHERE id = (v_addon ->> 'addon_id') AND kind = 'ADDON';
        IF NOT FOUND THEN
          RAISE EXCEPTION 'NOT_FOUND: Add-on % does not exist.', (v_addon ->> 'addon_id');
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
        v_qty := GREATEST(1, LEAST(10000, COALESCE((v_addon ->> 'requested_qty')::integer, 1)));
        v_billable := GREATEST(0, v_qty - COALESCE(v_addon_row.included_qty, 0));
        v_line_total := v_addon_row.price_minor * v_billable;
        v_one_time_total := v_one_time_total + v_line_total;
        v_lines := v_lines || jsonb_build_array(jsonb_build_object(
          'rate_id', v_addon_row.id,
          'name_en', v_addon_row.name_en,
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
          'is_recurring', false,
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
    verified_paid_minor, balance_due_minor, policy_version, policy_accepted_at_utc,
    brief_summary, is_demo, idempotency_key
  )
  VALUES (
    v_order_code, v_uid, v_biz_name, 'AWAITING_PAYMENT', v_lines,
    v_one_time_total, v_monthly_total, v_total_payable,
    0, v_total_payable, p_policy_version, now(),
    trim(p_brief_summary), false, p_idempotency_key
  )
  RETURNING id INTO v_order_id;

  -- Persist normalized order_lines rows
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

  RETURN public.msit_hydrate_order_json(v_order_id);
END;
$$;

-- 2. Request Quote
CREATE OR REPLACE FUNCTION public.rpc_request_quote(p_items jsonb, p_brief_notes text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_biz text;
  v_quote public.quotes%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED: Sign in required.'; END IF;
  IF char_length(trim(COALESCE(p_brief_notes, ''))) < 5 THEN
    RAISE EXCEPTION 'VALIDATION: Quote brief must be at least 5 characters.';
  END IF;
  v_biz := public.msit_ensure_business(v_uid);
  INSERT INTO public.quotes (quote_code, owner_id, business_name, state, items, brief_notes, expires_at_utc, is_demo)
  VALUES (
    'QT-' || to_char(now(), 'YYYY') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 5)),
    v_uid, v_biz, 'REQUESTED', COALESCE(p_items, '[]'::jsonb), trim(p_brief_notes), now() + interval '14 days', false
  )
  RETURNING * INTO v_quote;
  RETURN to_jsonb(v_quote);
END;
$$;

-- 3. Founder Offer Quote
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
      expires_at_utc = now() + (GREATEST(1, LEAST(90, COALESCE(p_expiry_days, 14))) || ' days')::interval
  WHERE id = p_quote_id AND state = 'REQUESTED'
  RETURNING * INTO v_quote;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_TRANSITION: Quote not found or not REQUESTED.'; END IF;
  RETURN to_jsonb(v_quote);
END;
$$;

-- 4. Customer Accept Quote -> Order
CREATE OR REPLACE FUNCTION public.rpc_accept_quote(p_quote_id uuid, p_idempotency_key text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_quote public.quotes%ROWTYPE;
  v_policy text;
  v_order_id uuid;
  v_order_code text;
  v_lines jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED: Sign in required.'; END IF;
  SELECT * INTO v_quote FROM public.quotes WHERE id = p_quote_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Quote not found.'; END IF;
  IF v_quote.owner_id <> v_uid THEN RAISE EXCEPTION 'FORBIDDEN: Cannot accept another tenant quote.'; END IF;
  IF v_quote.state <> 'OFFERED' OR v_quote.offered_amount_minor IS NULL THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Quote is not in OFFERED state.';
  END IF;
  IF v_quote.expires_at_utc <= now() THEN
    UPDATE public.quotes SET state = 'EXPIRED' WHERE id = p_quote_id;
    RAISE EXCEPTION 'INVALID_TRANSITION: Quote offer expired.';
  END IF;

  SELECT universal_policy_version INTO v_policy FROM public.content_settings WHERE id = 1;
  v_order_code := 'MSIT-' || to_char(now(), 'YYYY') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  v_lines := jsonb_build_array(jsonb_build_object(
    'rate_id', v_quote.quote_code,
    'name_en', 'Accepted Custom Quote',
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
    'price_version', 'quote-accepted',
    'stale_price_detected', false,
    'warnings', '[]'::jsonb
  ));

  INSERT INTO public.orders (
    order_code, owner_id, business_name, state, lines,
    one_time_total_minor, recurring_monthly_total_minor, total_payable_minor,
    verified_paid_minor, balance_due_minor, policy_version, policy_accepted_at_utc,
    brief_summary, is_demo, idempotency_key
  ) VALUES (
    v_order_code, v_uid, v_quote.business_name, 'AWAITING_PAYMENT', v_lines,
    v_quote.offered_amount_minor, 0, v_quote.offered_amount_minor,
    0, v_quote.offered_amount_minor, COALESCE(v_policy, 'MSIT-POLICY-v1'), now(),
    v_quote.brief_notes, false, COALESCE(p_idempotency_key, 'qt-' || v_quote.id::text)
  )
  RETURNING id INTO v_order_id;

  UPDATE public.quotes SET state = 'ACCEPTED' WHERE id = p_quote_id;

  INSERT INTO public.order_events (order_id, from_state, to_state, actor_role, reason)
  VALUES (v_order_id, NULL, 'AWAITING_PAYMENT', 'CUSTOMER', 'Accepted founder quote ' || v_quote.quote_code);

  RETURN public.msit_hydrate_order_json(v_order_id);
END;
$$;

-- 5. Customer Submit Manual Payment Reference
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
  v_ord public.orders%ROWTYPE;
  v_existing public.payment_submissions%ROWTYPE;
  v_ref_norm text;
  v_method_enabled boolean;
  v_dup boolean := false;
  v_mismatch boolean := false;
  v_mismatch_type text := 'EXACT';
  v_pay public.payment_submissions%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED: Sign in required.'; END IF;
  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.payment_submissions WHERE idempotency_key = p_idempotency_key AND owner_id = v_uid;
    IF FOUND THEN RETURN to_jsonb(v_existing); END IF;
  END IF;

  SELECT * INTO v_ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Order not found.'; END IF;
  IF v_ord.owner_id <> v_uid THEN RAISE EXCEPTION 'FORBIDDEN: Cannot submit payment for another tenant order.'; END IF;
  IF v_ord.state NOT IN ('AWAITING_PAYMENT', 'PAYMENT_REVIEW', 'CONFIRMED') THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Order state % does not accept payments.', v_ord.state;
  END IF;

  SELECT enabled INTO v_method_enabled FROM public.payment_method_configs WHERE id = p_method_id;
  IF COALESCE(v_method_enabled, false) = false THEN
    RAISE EXCEPTION 'VALIDATION: Payment method % is not enabled.', p_method_id;
  END IF;

  v_ref_norm := upper(regexp_replace(trim(COALESCE(p_reference_raw, '')), '[^A-Za-z0-9-]', '', 'g'));
  IF char_length(v_ref_norm) < 4 THEN
    RAISE EXCEPTION 'VALIDATION: Reference must contain at least 4 alphanumeric characters.';
  END IF;
  IF p_submitted_amount_minor IS NULL OR p_submitted_amount_minor <= 0 THEN
    RAISE EXCEPTION 'VALIDATION: Submitted amount must be greater than zero.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.payment_submissions
    WHERE method_id = p_method_id AND reference_normalized = v_ref_norm AND status = 'VERIFIED'
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_REFERENCE: Reference already verified in ledger.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.payment_submissions
    WHERE method_id = p_method_id AND reference_normalized = v_ref_norm AND status IN ('SUBMITTED', 'UNDER_REVIEW')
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
    'SUBMITTED', v_dup, v_mismatch, v_mismatch_type, COALESCE(p_idempotency_key, gen_random_uuid()::text)
  )
  RETURNING * INTO v_pay;

  IF v_ord.state = 'AWAITING_PAYMENT' THEN
    UPDATE public.orders SET state = 'PAYMENT_REVIEW', updated_at_utc = now() WHERE id = p_order_id;
    INSERT INTO public.order_events (order_id, from_state, to_state, actor_role, reason)
    VALUES (p_order_id, v_ord.state, 'PAYMENT_REVIEW', 'CUSTOMER', 'Submitted manual reference ' || v_ref_norm);
  END IF;

  RETURN to_jsonb(v_pay);
END;
$$;

-- 6. Founder Atomic Payment Verification, Ledger Entry, Single Receipt & Linked Subscription Provisioning
CREATE OR REPLACE FUNCTION public.rpc_admin_verify_payment(
  p_payment_id uuid,
  p_verified_amount_minor bigint,
  p_ledger_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_pay public.payment_submissions%ROWTYPE;
  v_ord public.orders%ROWTYPE;
  v_rcpt public.receipts%ROWTYPE;
  v_new_paid bigint;
  v_new_due bigint;
  v_next_state text;
  v_line jsonb;
  v_plan public.rate_options%ROWTYPE;
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;
  IF char_length(trim(COALESCE(p_ledger_note, ''))) < 5 THEN
    RAISE EXCEPTION 'VALIDATION: Explicit ledger verification note required (min 5 chars).';
  END IF;
  IF p_verified_amount_minor IS NULL OR p_verified_amount_minor <= 0 THEN
    RAISE EXCEPTION 'VALIDATION: Verified amount must be positive.';
  END IF;

  SELECT * INTO v_pay FROM public.payment_submissions WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Payment submission not found.'; END IF;
  IF v_pay.status NOT IN ('SUBMITTED', 'UNDER_REVIEW') THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Payment already %.', v_pay.status;
  END IF;

  SELECT * INTO v_ord FROM public.orders WHERE id = v_pay.order_id FOR UPDATE;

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

  v_new_paid := v_ord.verified_paid_minor + p_verified_amount_minor;
  v_new_due := GREATEST(0, v_ord.total_payable_minor - v_new_paid);
  v_next_state := CASE WHEN v_new_due = 0 THEN 'CONFIRMED' ELSE 'AWAITING_PAYMENT' END;

  UPDATE public.orders
  SET verified_paid_minor = v_new_paid,
      balance_due_minor = v_new_due,
      state = v_next_state,
      updated_at_utc = now()
  WHERE id = v_ord.id;

  INSERT INTO public.order_events (order_id, from_state, to_state, actor_role, reason)
  VALUES (
    v_ord.id,
    v_ord.state,
    v_next_state,
    'FOUNDER_ADMIN',
    'Verified ' || v_pay.reference_normalized || ': ' || trim(p_ledger_note)
  );

  INSERT INTO public.receipts (
    receipt_number, order_id, payment_id, owner_id, verified_amount_minor, currency, watermark
  ) VALUES (
    'RCPT-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substring(replace(v_pay.id::text, '-', ''), 1, 6)),
    v_ord.id, v_pay.id, v_ord.owner_id, p_verified_amount_minor, 'BDT', 'VERIFIED_PAYMENT_RECEIPT'
  )
  RETURNING * INTO v_rcpt;

  -- Provision PENDING subscription rows for any verified recurring line when fully confirmed
  IF v_next_state = 'CONFIRMED' THEN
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
            allowance_summary_en, allowance_summary_bn, linked_order_id, renewal_requested, is_demo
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
            false
          );
        END IF;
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

  RETURN jsonb_build_object(
    'payment', to_jsonb(v_pay),
    'receipt', to_jsonb(v_rcpt),
    'order', public.msit_hydrate_order_json(v_ord.id)
  );
END;
$$;

-- 7. Founder Reject Payment
CREATE OR REPLACE FUNCTION public.rpc_admin_reject_payment(p_payment_id uuid, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_pay public.payment_submissions%ROWTYPE;
  v_ord public.orders%ROWTYPE;
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;
  IF char_length(trim(COALESCE(p_reason, ''))) < 5 THEN RAISE EXCEPTION 'VALIDATION: Rejection reason required.'; END IF;

  SELECT * INTO v_pay FROM public.payment_submissions WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Payment not found.'; END IF;
  IF v_pay.status NOT IN ('SUBMITTED', 'UNDER_REVIEW') THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Payment already %.', v_pay.status;
  END IF;

  SELECT * INTO v_ord FROM public.orders WHERE id = v_pay.order_id FOR UPDATE;

  UPDATE public.payment_submissions
  SET status = 'REJECTED', reviewed_at_utc = now(), review_note = trim(p_reason), review_actor_id = v_uid
  WHERE id = p_payment_id
  RETURNING * INTO v_pay;

  IF v_ord.verified_paid_minor = 0 THEN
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

  RETURN jsonb_build_object('payment', to_jsonb(v_pay), 'order', public.msit_hydrate_order_json(v_ord.id));
END;
$$;

-- 8. Founder Compensating Refund Ledger Entry
CREATE OR REPLACE FUNCTION public.rpc_admin_refund_payment(
  p_payment_id uuid,
  p_refund_amount_minor bigint,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_pay public.payment_submissions%ROWTYPE;
  v_ord public.orders%ROWTYPE;
  v_new_paid bigint;
  v_new_due bigint;
  v_next_state text;
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;
  IF char_length(trim(COALESCE(p_reason, ''))) < 5 THEN RAISE EXCEPTION 'VALIDATION: Refund reason required.'; END IF;

  SELECT * INTO v_pay FROM public.payment_submissions WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Payment not found.'; END IF;
  IF v_pay.status <> 'VERIFIED' THEN RAISE EXCEPTION 'INVALID_TRANSITION: Only VERIFIED payments can be refunded.'; END IF;

  IF p_refund_amount_minor IS NULL OR p_refund_amount_minor <= 0 OR p_refund_amount_minor > COALESCE(v_pay.verified_amount_minor, v_pay.submitted_amount_minor) THEN
    RAISE EXCEPTION 'VALIDATION: Invalid refund amount.';
  END IF;

  SELECT * INTO v_ord FROM public.orders WHERE id = v_pay.order_id FOR UPDATE;

  UPDATE public.payment_submissions
  SET status = 'REFUNDED', reviewed_at_utc = now(), review_note = 'REFUND: ' || trim(p_reason), review_actor_id = v_uid
  WHERE id = p_payment_id
  RETURNING * INTO v_pay;

  INSERT INTO public.verified_ledger_entries (order_id, payment_id, entry_type, amount_minor, note, actor_id)
  VALUES (v_ord.id, v_pay.id, 'DEBIT_REFUND', p_refund_amount_minor, trim(p_reason), v_uid);

  v_new_paid := GREATEST(0, v_ord.verified_paid_minor - p_refund_amount_minor);
  v_new_due := GREATEST(0, v_ord.total_payable_minor - v_new_paid);
  v_next_state := CASE WHEN v_new_paid = 0 THEN 'CANCELLED' ELSE 'AWAITING_PAYMENT' END;

  UPDATE public.orders
  SET verified_paid_minor = v_new_paid,
      balance_due_minor = v_new_due,
      state = v_next_state,
      updated_at_utc = now()
  WHERE id = v_ord.id;

  INSERT INTO public.order_events (order_id, from_state, to_state, actor_role, reason)
  VALUES (v_ord.id, v_ord.state, v_next_state, 'FOUNDER_ADMIN', 'Refund recorded: ' || trim(p_reason));

  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (v_uid, 'FOUNDER_ADMIN', 'PAYMENT_REFUNDED', 'PAYMENT', v_pay.id::text, trim(p_reason));

  RETURN jsonb_build_object('payment', to_jsonb(v_pay), 'order', public.msit_hydrate_order_json(v_ord.id));
END;
$$;

-- 9. Order State Transitions (Founder)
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

  UPDATE public.orders SET state = p_next_state, updated_at_utc = now() WHERE id = p_order_id;
  INSERT INTO public.order_events (order_id, from_state, to_state, actor_role, reason)
  VALUES (p_order_id, v_ord.state, p_next_state, 'FOUNDER_ADMIN', trim(COALESCE(p_reason, 'Admin update')));
  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (v_uid, 'FOUNDER_ADMIN', 'ORDER_STATE_CHANGED', 'ORDER', p_order_id::text, v_ord.state || ' -> ' || p_next_state);

  RETURN public.msit_hydrate_order_json(p_order_id);
END;
$$;

-- 10. Publish Delivery Version (Founder)
CREATE OR REPLACE FUNCTION public.rpc_admin_publish_delivery(
  p_order_id uuid,
  p_version_label text,
  p_file_name text,
  p_file_size_bytes bigint,
  p_storage_object_key text,
  p_notes text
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
  v_size_label text;
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;
  SELECT * INTO v_ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Order not found.'; END IF;

  v_size_label := CASE
    WHEN p_file_size_bytes >= 1048576 THEN round((p_file_size_bytes::numeric / 1048576.0), 1)::text || ' MB'
    ELSE GREATEST(1, round((p_file_size_bytes::numeric / 1024.0)))::text || ' KB'
  END;

  INSERT INTO public.delivery_versions (
    order_id, version_label, file_name, file_size_label, file_size_bytes,
    storage_object_key, notes, published, published_at_utc, customer_status
  ) VALUES (
    p_order_id, trim(p_version_label), trim(p_file_name), v_size_label, p_file_size_bytes,
    p_storage_object_key, trim(COALESCE(p_notes, '')), true, now(), 'PENDING_REVIEW'
  )
  RETURNING * INTO v_del;

  IF v_ord.state IN ('CONFIRMED', 'IN_PROGRESS', 'REVISION_REQUESTED') THEN
    UPDATE public.orders SET state = 'CLIENT_REVIEW', updated_at_utc = now() WHERE id = p_order_id;
    INSERT INTO public.order_events (order_id, from_state, to_state, actor_role, reason)
    VALUES (p_order_id, v_ord.state, 'CLIENT_REVIEW', 'FOUNDER_ADMIN', 'Published deliverable ' || trim(p_version_label));
  END IF;

  INSERT INTO public.notifications (
    recipient_id, event_id, type, title_en, title_bn, body_en, body_bn, target_route
  ) VALUES (
    v_ord.owner_id, 'del-' || v_del.id::text, 'DELIVERY',
    'Deliverable Ready — ' || v_ord.order_code, 'ডেলিভারি প্রস্তুত — ' || v_ord.order_code,
    trim(p_version_label) || ' published for review.', trim(p_version_label) || ' রিভিউয়ের জন্য প্রকাশিত হয়েছে।',
    '/app/orders/' || v_ord.id::text
  ) ON CONFLICT (recipient_id, event_id, type) DO NOTHING;

  RETURN to_jsonb(v_del);
END;
$$;

-- 11. Customer Delivery Review (Approve or Bounded Revision Request)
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
  SELECT * INTO v_ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Order not found.'; END IF;
  IF v_ord.owner_id <> v_uid THEN RAISE EXCEPTION 'FORBIDDEN: Not owner of order.'; END IF;

  SELECT * INTO v_del FROM public.delivery_versions WHERE id = p_delivery_id AND order_id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Delivery not found.'; END IF;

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
  VALUES (p_order_id, v_ord.state, v_next_state, 'CUSTOMER', trim(COALESCE(p_feedback, p_decision)));

  RETURN public.msit_hydrate_order_json(p_order_id);
END;
$$;

-- 12. Subscriptions (Manual Renewal Request & Founder Activation)
CREATE OR REPLACE FUNCTION public.rpc_request_subscription_renewal(p_subscription_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_sub public.subscriptions%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED: Sign in required.'; END IF;
  SELECT * INTO v_sub FROM public.subscriptions WHERE id = p_subscription_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Subscription not found.'; END IF;
  IF v_sub.owner_id <> v_uid THEN RAISE EXCEPTION 'FORBIDDEN: Not owner.'; END IF;

  UPDATE public.subscriptions SET renewal_requested = true WHERE id = p_subscription_id RETURNING * INTO v_sub;
  INSERT INTO public.renewal_requests (subscription_id, owner_id, status) VALUES (p_subscription_id, v_uid, 'PENDING');
  RETURN to_jsonb(v_sub);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_activate_subscription(p_subscription_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_sub public.subscriptions%ROWTYPE;
  v_ord public.orders%ROWTYPE;
  v_start timestamptz := now();
  v_end timestamptz := now() + interval '30 days';
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;
  SELECT * INTO v_sub FROM public.subscriptions WHERE id = p_subscription_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Subscription not found.'; END IF;

  IF v_sub.linked_order_id IS NOT NULL THEN
    SELECT * INTO v_ord FROM public.orders WHERE id = v_sub.linked_order_id;
    IF FOUND AND v_ord.verified_paid_minor <= 0 THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: Cannot activate subscription before linked order has verified payment.';
    END IF;
  END IF;

  UPDATE public.subscriptions
  SET status = 'ACTIVE', period_start_utc = v_start, period_end_utc = v_end, renewal_requested = false
  WHERE id = p_subscription_id
  RETURNING * INTO v_sub;

  UPDATE public.renewal_requests SET status = 'FULFILLED' WHERE subscription_id = p_subscription_id AND status = 'PENDING';
  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (v_uid, 'FOUNDER_ADMIN', 'SUBSCRIPTION_ACTIVATED', 'SUBSCRIPTION', p_subscription_id::text, 'Activated 30-day period');

  RETURN to_jsonb(v_sub);
END;
$$;

-- 13. Support Threads
CREATE OR REPLACE FUNCTION public.rpc_create_support_thread(
  p_subject text,
  p_body text,
  p_related_order_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text;
  v_tid uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED: Sign in required.'; END IF;
  SELECT display_name INTO v_name FROM public.profiles WHERE user_id = v_uid;

  INSERT INTO public.support_threads (owner_id, subject, related_order_id, status)
  VALUES (v_uid, trim(p_subject), p_related_order_id, 'OPEN')
  RETURNING id INTO v_tid;

  INSERT INTO public.support_messages (thread_id, sender_role, sender_name, body)
  VALUES (v_tid, 'CUSTOMER', COALESCE(v_name, 'Customer'), trim(p_body));

  RETURN (
    SELECT jsonb_build_object(
      'id', st.id, 'owner_id', st.owner_id, 'subject', st.subject,
      'related_order_id', st.related_order_id, 'status', st.status, 'updated_at_utc', st.updated_at_utc,
      'messages', COALESCE((SELECT jsonb_agg(to_jsonb(sm) ORDER BY sm.created_at_utc ASC) FROM public.support_messages sm WHERE sm.thread_id = st.id), '[]'::jsonb)
    ) FROM public.support_threads st WHERE st.id = v_tid
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_reply_support_thread(p_thread_id uuid, p_body text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_founder boolean := public.msit_is_founder_aal2();
  v_st public.support_threads%ROWTYPE;
  v_name text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED: Sign in required.'; END IF;
  SELECT * INTO v_st FROM public.support_threads WHERE id = p_thread_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Support thread not found.'; END IF;
  IF NOT v_is_founder AND v_st.owner_id <> v_uid THEN RAISE EXCEPTION 'FORBIDDEN: Access denied.'; END IF;

  SELECT display_name INTO v_name FROM public.profiles WHERE user_id = v_uid;
  INSERT INTO public.support_messages (thread_id, sender_role, sender_name, body)
  VALUES (p_thread_id, CASE WHEN v_is_founder THEN 'FOUNDER_ADMIN' ELSE 'CUSTOMER' END, COALESCE(v_name, 'User'), trim(p_body));

  UPDATE public.support_threads
  SET status = CASE WHEN v_is_founder THEN 'REPLIED' ELSE 'OPEN' END, updated_at_utc = now()
  WHERE id = p_thread_id;

  RETURN (
    SELECT jsonb_build_object(
      'id', st.id, 'owner_id', st.owner_id, 'subject', st.subject,
      'related_order_id', st.related_order_id, 'status', st.status, 'updated_at_utc', st.updated_at_utc,
      'messages', COALESCE((SELECT jsonb_agg(to_jsonb(sm) ORDER BY sm.created_at_utc ASC) FROM public.support_messages sm WHERE sm.thread_id = st.id), '[]'::jsonb)
    ) FROM public.support_threads st WHERE st.id = p_thread_id
  );
END;
$$;

-- 14. Founder Catalog, Rate Versioning, Content & Payment Method Governance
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
  v_new_ver text;
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;
  SELECT * INTO v_rate FROM public.rate_options WHERE id = p_rate_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Rate % not found.', p_rate_id; END IF;

  IF p_active = true AND (p_price_minor IS NULL OR p_release_status <> 'APPROVED') THEN
    RAISE EXCEPTION 'VALIDATION: Active rate requires non-null price_minor and APPROVED status.';
  END IF;

  v_new_ver := CASE
    WHEN v_rate.price_minor IS DISTINCT FROM p_price_minor OR v_rate.active IS DISTINCT FROM p_active
      THEN 'v' || to_char(now(), 'YYYYMMDDHH24MISS')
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

  INSERT INTO public.rate_versions (rate_id, price_version, price_minor, active, source_release_status, actor_id)
  VALUES (v_rate.id, v_new_ver, v_rate.price_minor, v_rate.active, v_rate.source_release_status, v_uid)
  ON CONFLICT (rate_id, price_version) DO NOTHING;

  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (v_uid, 'FOUNDER_ADMIN', 'RATE_UPDATED', 'RATE', v_rate.id, v_rate.source_release_status || ' active=' || v_rate.active::text);

  RETURN to_jsonb(v_rate);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_upsert_service_draft(
  p_service_id text,
  p_availability text,
  p_publication text,
  p_summary_en text DEFAULT NULL,
  p_summary_bn text DEFAULT NULL,
  p_draft_bn boolean DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_svc public.service_families%ROWTYPE;
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;
  UPDATE public.service_families
  SET availability = p_availability,
      publication = p_publication,
      summary_en = COALESCE(p_summary_en, summary_en),
      summary_bn = COALESCE(p_summary_bn, summary_bn),
      draft_bn = COALESCE(p_draft_bn, draft_bn)
  WHERE id = p_service_id
  RETURNING * INTO v_svc;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Service % not found.', p_service_id; END IF;

  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (v_uid, 'FOUNDER_ADMIN', 'SERVICE_UPDATED', 'SERVICE', v_svc.id, v_svc.availability || ' / ' || v_svc.publication);

  RETURN to_jsonb(v_svc);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_save_content(p_settings jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;
  UPDATE public.content_settings
  SET hero_headline_bn = COALESCE(p_settings ->> 'hero_headline_bn', hero_headline_bn),
      hero_headline_en = COALESCE(p_settings ->> 'hero_headline_en', hero_headline_en),
      launchsite_preview_enabled = COALESCE((p_settings ->> 'launchsite_preview_enabled')::boolean, launchsite_preview_enabled),
      updated_at_utc = now()
  WHERE id = 1;

  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (v_uid, 'FOUNDER_ADMIN', 'CONTENT_UPDATED', 'CONTENT', '1', 'Updated homepage content settings');

  RETURN (SELECT to_jsonb(v) FROM public.content_settings_public_view v LIMIT 1);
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
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;
  UPDATE public.payment_method_configs
  SET enabled = p_enabled, updated_at_utc = now()
  WHERE id = p_method_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Payment method % not found.', p_method_id; END IF;

  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (v_uid, 'FOUNDER_ADMIN', 'PAYMENT_METHOD_TOGGLED', 'PAYMENT_METHOD', p_method_id, 'enabled=' || p_enabled::text);

  RETURN (SELECT COALESCE(jsonb_agg(to_jsonb(v) ORDER BY v.id), '[]'::jsonb) FROM public.payment_methods_authorized_view v);
END;
$$;

-- Restrict direct PUBLIC execution and grant ONLY to authenticated role
REVOKE ALL ON FUNCTION public.msit_hydrate_order_json(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.msit_ensure_business(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_create_order(jsonb, text, boolean, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_request_quote(jsonb, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_admin_offer_quote(uuid, bigint, text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_accept_quote(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_submit_payment(uuid, text, text, bigint, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_admin_verify_payment(uuid, bigint, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_admin_reject_payment(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_admin_refund_payment(uuid, bigint, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_admin_update_order_state(uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_admin_publish_delivery(uuid, text, text, bigint, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_submit_delivery_feedback(uuid, uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_request_subscription_renewal(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_admin_activate_subscription(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_create_support_thread(text, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_reply_support_thread(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_admin_upsert_rate_draft(text, bigint, boolean, text, text, text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_admin_upsert_service_draft(text, text, text, text, text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_admin_save_content(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_admin_toggle_payment_method(text, boolean) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.rpc_create_order(jsonb, text, boolean, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_request_quote(jsonb, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_offer_quote(uuid, bigint, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_accept_quote(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_submit_payment(uuid, text, text, bigint, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_verify_payment(uuid, bigint, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_reject_payment(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_refund_payment(uuid, bigint, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_update_order_state(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_publish_delivery(uuid, text, text, bigint, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_submit_delivery_feedback(uuid, uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_request_subscription_renewal(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_activate_subscription(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_create_support_thread(text, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_reply_support_thread(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_upsert_rate_draft(text, bigint, boolean, text, text, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_upsert_service_draft(text, text, text, text, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_save_content(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_toggle_payment_method(text, boolean) TO authenticated;
