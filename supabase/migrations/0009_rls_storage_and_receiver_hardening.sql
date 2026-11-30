-- 0009_rls_storage_and_receiver_hardening.sql
-- Forward-only C7 authorization, private storage & payment receiver security migration:
-- 1. Separate public/anon RLS policies from founder AAL2 policies on service_families & policy_versions (C7-008).
-- 2. Restrict storage_owner_delete_own_orphan strictly to unreferenced orphan objects (never submitted proofs/deliveries) (C7-009).
-- 3. Verify private storage object existence in storage.objects before linking payment proofs, deliveries, or payment QRs (C7-010)
--    and upgrade rpc_submit_payment & rpc_admin_publish_delivery to atomic advisory-lock idempotency (C7-001).
-- 4. Provider-appropriate payment receiver validation & immutable payment_method_secret_history audit log (C7-011).

-- ============================================================================
-- 1. SEPARATE PUBLIC vs FOUNDER AAL2 RLS POLICIES (C7-008)
--    Migration 0007 intentionally revoked EXECUTE on msit_is_founder_aal2() from anon.
--    Splitting public-read policies from founder-read policies ensures anon never
--    evaluates msit_is_founder_aal2() even when archived/inactive rows exist.
-- ============================================================================

DROP POLICY IF EXISTS services_public_read ON public.service_families;
CREATE POLICY services_public_read ON public.service_families
  FOR SELECT TO anon, authenticated
  USING (publication <> 'ARCHIVED');

DROP POLICY IF EXISTS services_founder_read_all ON public.service_families;
CREATE POLICY services_founder_read_all ON public.service_families
  FOR SELECT TO authenticated
  USING (public.msit_is_founder_aal2());

DROP POLICY IF EXISTS policy_versions_public_read ON public.policy_versions;
CREATE POLICY policy_versions_public_read ON public.policy_versions
  FOR SELECT TO anon, authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS policy_versions_founder_read_all ON public.policy_versions;
CREATE POLICY policy_versions_founder_read_all ON public.policy_versions
  FOR SELECT TO authenticated
  USING (public.msit_is_founder_aal2());

-- ============================================================================
-- 2. TRUE ORPHAN-ONLY STORAGE DELETE POLICY (C7-009)
--    Customers may NEVER delete submitted payment proofs, published deliveries,
--    or payment QR assets after reference linkage.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.msit_is_storage_object_referenced(p_object_key text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT
    EXISTS (SELECT 1 FROM public.payment_submissions ps WHERE ps.proof_object_key = p_object_key)
    OR EXISTS (SELECT 1 FROM public.delivery_versions dv WHERE dv.storage_object_key = p_object_key)
    OR EXISTS (SELECT 1 FROM public.payment_method_secrets pms WHERE pms.qr_object_key = p_object_key)
    OR EXISTS (
      SELECT 1 FROM public.file_objects fo
      WHERE fo.object_key = p_object_key
        AND fo.purpose IN ('PROOF', 'DELIVERY', 'PAYMENT_QR')
    );
$$;

REVOKE ALL ON FUNCTION public.msit_is_storage_object_referenced(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.msit_is_storage_object_referenced(text) TO authenticated;

DROP POLICY IF EXISTS storage_owner_delete_own_orphan ON storage.objects;
CREATE POLICY storage_owner_delete_own_orphan ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'msit-private'
    AND position('..' IN name) = 0
    AND (storage.foldername(name))[1] = 'owners'
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND NOT public.msit_is_storage_object_referenced(name)
  );

-- ============================================================================
-- 3. STORAGE OBJECT EXISTENCE HELPER & ATOMIC IDEMPOTENT PROOF/DELIVERY RPCs
--    (C7-001, C7-010)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.msit_storage_object_exists(p_object_key text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, storage, auth, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM storage.objects so
    WHERE so.bucket_id = 'msit-private'
      AND so.name = p_object_key
  );
$$;

REVOKE ALL ON FUNCTION public.msit_storage_object_exists(text) FROM PUBLIC, anon, authenticated;

-- Upgrade rpc_submit_payment with atomic advisory-lock idempotency + storage object existence check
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
  v_cached jsonb;
  v_ord public.orders%ROWTYPE;
  v_ref_norm text;
  v_method_enabled boolean;
  v_dup boolean := false;
  v_mismatch boolean := false;
  v_mismatch_type text := 'EXACT';
  v_pay public.payment_submissions%ROWTYPE;
  v_expected_prefix text;
  v_clean_proof_key text := NULLIF(trim(COALESCE(p_proof_object_key, '')), '');
  v_response jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED: Sign in required.'; END IF;

  v_payload_hash := public.msit_payload_hash(jsonb_build_object(
    'order_id', p_order_id,
    'method_id', p_method_id,
    'reference_raw', trim(COALESCE(p_reference_raw, '')),
    'submitted_amount_minor', p_submitted_amount_minor,
    'proof_object_key', COALESCE(v_clean_proof_key, '')
  ));
  v_cached := public.msit_acquire_idempotency(v_uid, 'SUBMIT_PAYMENT', p_idempotency_key, v_payload_hash);
  IF v_cached IS NOT NULL THEN
    RETURN v_cached;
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

  -- Strictly validate proof object key scope, extension, AND real existence in private storage
  IF v_clean_proof_key IS NOT NULL THEN
    v_expected_prefix := 'owners/' || v_uid::text || '/orders/' || p_order_id::text || '/proofs/';
    IF position('..' IN v_clean_proof_key) > 0
       OR position('\' IN v_clean_proof_key) > 0
       OR left(v_clean_proof_key, char_length(v_expected_prefix)) <> v_expected_prefix THEN
      RAISE EXCEPTION 'FORBIDDEN: Invalid proof storage object path.';
    END IF;
    IF lower(v_clean_proof_key) !~ '\.(png|jpg|jpeg|webp|pdf)$' THEN
      RAISE EXCEPTION 'VALIDATION: Proof file extension is not permitted.';
    END IF;
    IF NOT public.msit_storage_object_exists(v_clean_proof_key) THEN
      RAISE EXCEPTION 'NOT_FOUND: Uploaded payment proof object was not found in private storage.';
    END IF;
  END IF;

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
    p_submitted_amount_minor, v_ord.balance_due_minor, p_proof_file_name, v_clean_proof_key,
    'SUBMITTED', v_dup, v_mismatch, v_mismatch_type,
    COALESCE(NULLIF(trim(COALESCE(p_idempotency_key, '')), ''), gen_random_uuid()::text)
  )
  RETURNING * INTO v_pay;

  IF v_clean_proof_key IS NOT NULL THEN
    INSERT INTO public.file_objects (owner_id, purpose, object_key, file_name, mime_type, size_bytes)
    VALUES (
      v_uid, 'PROOF', v_clean_proof_key,
      COALESCE(NULLIF(trim(COALESCE(p_proof_file_name, '')), ''), 'proof'),
      CASE WHEN lower(v_clean_proof_key) LIKE '%.pdf' THEN 'application/pdf' ELSE 'image/png' END,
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
  PERFORM public.msit_store_idempotency(v_uid, 'SUBMIT_PAYMENT', p_idempotency_key, v_payload_hash, v_response);
  RETURN v_response;
END;
$$;

-- Upgrade rpc_admin_publish_delivery with atomic advisory-lock idempotency + storage existence check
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
  v_cached jsonb;
  v_ord public.orders%ROWTYPE;
  v_del public.delivery_versions%ROWTYPE;
  v_size_label text;
  v_clean_key text := trim(COALESCE(p_storage_object_key, ''));
  v_response jsonb;
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;

  v_payload_hash := public.msit_payload_hash(jsonb_build_object(
    'order_id', p_order_id,
    'version_label', trim(COALESCE(p_version_label, '')),
    'file_name', trim(COALESCE(p_file_name, '')),
    'storage_object_key', v_clean_key
  ));
  v_cached := public.msit_acquire_idempotency(v_uid, 'ADMIN_PUBLISH_DELIVERY', p_idempotency_key, v_payload_hash);
  IF v_cached IS NOT NULL THEN
    RETURN v_cached;
  END IF;

  SELECT * INTO v_ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Order not found.'; END IF;

  IF v_ord.state NOT IN ('CONFIRMED', 'IN_PROGRESS', 'REVISION_REQUESTED', 'CLIENT_REVIEW') THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Cannot publish deliverable for order in % state.', v_ord.state;
  END IF;
  IF char_length(trim(COALESCE(p_version_label, ''))) < 1 OR char_length(trim(COALESCE(p_file_name, ''))) < 1 THEN
    RAISE EXCEPTION 'VALIDATION: Delivery version label and file name are required.';
  END IF;
  IF p_file_size_bytes IS NULL OR p_file_size_bytes <= 0 OR p_file_size_bytes > 26214400 THEN
    RAISE EXCEPTION 'VALIDATION: Delivery file size must be between 1 byte and 25 MB.';
  END IF;
  IF char_length(v_clean_key) < 5
     OR position('..' IN v_clean_key) > 0
     OR position('\' IN v_clean_key) > 0
     OR left(v_clean_key, char_length('deliveries/' || p_order_id::text || '/')) <> ('deliveries/' || p_order_id::text || '/') THEN
    RAISE EXCEPTION 'VALIDATION: Delivery storage_object_key must reside under deliveries/<order_id>/.';
  END IF;
  IF lower(v_clean_key) !~ '\.(zip|pdf|png|jpg|jpeg|webp|txt)$' THEN
    RAISE EXCEPTION 'VALIDATION: Delivery file extension is not permitted.';
  END IF;
  IF NOT public.msit_storage_object_exists(v_clean_key) THEN
    RAISE EXCEPTION 'NOT_FOUND: Delivery object % does not exist in private storage.', v_clean_key;
  END IF;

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
    v_clean_key, trim(COALESCE(p_notes, '')), true, now(), 'PENDING_REVIEW', false
  )
  RETURNING * INTO v_del;

  INSERT INTO public.file_objects (owner_id, purpose, object_key, file_name, mime_type, size_bytes)
  VALUES (
    v_ord.owner_id, 'DELIVERY', v_clean_key, trim(p_file_name),
    CASE WHEN lower(v_clean_key) LIKE '%.zip' THEN 'application/zip'
         WHEN lower(v_clean_key) LIKE '%.pdf' THEN 'application/pdf'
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
  PERFORM public.msit_store_idempotency(v_uid, 'ADMIN_PUBLISH_DELIVERY', p_idempotency_key, v_payload_hash, v_response);
  RETURN v_response;
END;
$$;

-- ============================================================================
-- 4. PROVIDER-APPROPRIATE PAYMENT RECEIVER VALIDATION & IMMUTABLE HISTORY (C7-011)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.payment_method_secret_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  method_id text NOT NULL REFERENCES public.payment_method_configs(id),
  account_type text NOT NULL,
  destination_wallet_masked text NOT NULL,
  qr_object_key text,
  founder_terms_confirmed boolean NOT NULL,
  enabled boolean NOT NULL,
  changed_by uuid NOT NULL REFERENCES auth.users(id),
  changed_at_utc timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_secret_history_method ON public.payment_method_secret_history(method_id, changed_at_utc DESC);

ALTER TABLE public.payment_method_secret_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payment_secret_history_founder_only ON public.payment_method_secret_history;
CREATE POLICY payment_secret_history_founder_only ON public.payment_method_secret_history
  FOR SELECT TO authenticated
  USING (public.msit_is_founder_aal2());

DROP TRIGGER IF EXISTS trg_immutable_payment_secret_history ON public.payment_method_secret_history;
CREATE TRIGGER trg_immutable_payment_secret_history
  BEFORE UPDATE OR DELETE ON public.payment_method_secret_history
  FOR EACH ROW EXECUTE FUNCTION public.msit_prevent_immutable_mutation();

REVOKE ALL ON TABLE public.payment_method_secret_history FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.payment_method_secret_history FROM authenticated;
GRANT SELECT ON TABLE public.payment_method_secret_history TO authenticated;

CREATE OR REPLACE FUNCTION public.msit_validate_payment_receiver_format(
  p_method_id text,
  p_account_type text,
  p_destination_account text,
  p_qr_object_key text
)
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_clean text := trim(COALESCE(p_destination_account, ''));
  v_digits text := regexp_replace(v_clean, '[^0-9]', '', 'g');
  v_clean_qr text := NULLIF(trim(COALESCE(p_qr_object_key, '')), '');
BEGIN
  IF char_length(v_clean) < 6 THEN
    RAISE EXCEPTION 'VALIDATION: Destination receiver identifier is too short.';
  END IF;
  IF lower(v_clean) IN ('000000', '00000000000', '123456', '12345678', '01700000000', 'test', 'placeholder', 'demo') THEN
    RAISE EXCEPTION 'VALIDATION: Placeholder or trivial payment receiver value is not allowed.';
  END IF;

  IF p_account_type = 'PAYMENT_GATEWAY_QR' THEN
    IF v_clean_qr IS NULL THEN
      RAISE EXCEPTION 'VALIDATION: PAYMENT_GATEWAY_QR rail requires a private QR asset under payment-qr/.';
    END IF;
    IF position('..' IN v_clean_qr) > 0 OR left(v_clean_qr, 11) <> 'payment-qr/' THEN
      RAISE EXCEPTION 'VALIDATION: Payment QR object key must reside under payment-qr/.';
    END IF;
    IF lower(v_clean_qr) !~ '\.(png|jpg|jpeg|webp)$' THEN
      RAISE EXCEPTION 'VALIDATION: Payment QR must be a PNG, JPG, or WEBP image.';
    END IF;
    IF NOT public.msit_storage_object_exists(v_clean_qr) THEN
      RAISE EXCEPTION 'NOT_FOUND: Uploaded payment QR object % was not found in private storage.', v_clean_qr;
    END IF;
    RETURN;
  END IF;

  IF p_account_type = 'BANK' THEN
    IF char_length(v_clean) < 8 OR char_length(v_digits) < 6 THEN
      RAISE EXCEPTION 'VALIDATION: Bank account receiver requires at least 8 characters including 6 digits.';
    END IF;
    RETURN;
  END IF;

  -- MFS rails (bKash, Nagad, Upay, Rocket) in MERCHANT or PERSONAL mode
  IF p_method_id IN ('bkash', 'nagad', 'upay', 'rocket') THEN
    -- Accept standard 11-digit BD mobile wallet (013..019 + 8 digits), 12-digit Rocket DBBL account,
    -- or structured merchant code (6-24 alphanumeric/hyphen with >=4 digits).
    IF v_clean !~ '^01[3-9][0-9]{8,9}$'
       AND NOT (p_account_type = 'MERCHANT' AND v_clean ~ '^[A-Za-z0-9-]{6,24}$' AND char_length(v_digits) >= 4) THEN
      RAISE EXCEPTION 'VALIDATION: % receiver must be a valid Bangladesh 11-digit MFS wallet (013-019...) or structured merchant code.', p_method_id;
    END IF;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.msit_validate_payment_receiver_format(text, text, text, text) FROM PUBLIC, anon, authenticated;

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
  v_clean_qr text := NULLIF(trim(COALESCE(p_qr_object_key, '')), '');
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.payment_method_configs WHERE id = p_method_id) THEN
    RAISE EXCEPTION 'NOT_FOUND: Payment method % not found.', p_method_id;
  END IF;
  IF p_account_type NOT IN ('MERCHANT', 'PERSONAL', 'PAYMENT_GATEWAY_QR', 'BANK') THEN
    RAISE EXCEPTION 'VALIDATION: Invalid payment account type.';
  END IF;

  IF v_clean_qr IS NOT NULL THEN
    IF position('..' IN v_clean_qr) > 0 OR position('\' IN v_clean_qr) > 0 OR left(v_clean_qr, 11) <> 'payment-qr/' THEN
      RAISE EXCEPTION 'VALIDATION: Payment QR object key must reside under payment-qr/.';
    END IF;
    IF lower(v_clean_qr) !~ '\.(png|jpg|jpeg|webp)$' THEN
      RAISE EXCEPTION 'VALIDATION: Payment QR must be a PNG, JPG, or WEBP image.';
    END IF;
    IF NOT public.msit_storage_object_exists(v_clean_qr) THEN
      RAISE EXCEPTION 'NOT_FOUND: Payment QR object % was not found in private storage.', v_clean_qr;
    END IF;
  END IF;

  IF p_enabled = true THEN
    IF p_founder_terms_confirmed IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'VALIDATION: Founder must confirm commercial/provider eligibility terms before enabling a payment rail.';
    END IF;
    PERFORM public.msit_validate_payment_receiver_format(p_method_id, p_account_type, v_clean_acct, v_clean_qr);
  ELSIF char_length(v_clean_acct) > 0 THEN
    PERFORM public.msit_validate_payment_receiver_format(p_method_id, p_account_type, v_clean_acct, v_clean_qr);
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
    v_clean_qr,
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

  IF v_clean_qr IS NOT NULL THEN
    INSERT INTO public.file_objects (owner_id, purpose, object_key, file_name, mime_type, size_bytes)
    VALUES (v_uid, 'PAYMENT_QR', v_clean_qr, p_method_id || '-qr', 'image/png', 1)
    ON CONFLICT (object_key) DO NOTHING;
  END IF;

  INSERT INTO public.payment_method_secret_history (
    method_id, account_type, destination_wallet_masked, qr_object_key,
    founder_terms_confirmed, enabled, changed_by
  ) VALUES (
    p_method_id, p_account_type, v_masked, v_clean_qr,
    COALESCE(p_founder_terms_confirmed, false), p_enabled, v_uid
  );

  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (v_uid, 'FOUNDER_ADMIN', 'PAYMENT_METHOD_CONFIGURED', 'PAYMENT_METHOD', p_method_id, 'enabled=' || p_enabled::text || ' type=' || p_account_type || ' masked=' || v_masked);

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

  SELECT * INTO v_sec FROM public.payment_method_secrets WHERE method_id = p_method_id;
  IF p_enabled = true THEN
    IF NOT FOUND OR v_sec.founder_terms_confirmed IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'VALIDATION: Configure destination receiver details and confirm commercial terms before enabling %.', p_method_id;
    END IF;
    PERFORM public.msit_validate_payment_receiver_format(
      p_method_id,
      v_sec.account_type,
      v_sec.destination_account,
      v_sec.qr_object_key
    );
  END IF;

  UPDATE public.payment_method_configs
  SET enabled = p_enabled, updated_at_utc = now()
  WHERE id = p_method_id;

  IF FOUND AND v_sec.method_id IS NOT NULL THEN
    INSERT INTO public.payment_method_secret_history (
      method_id, account_type, destination_wallet_masked, qr_object_key,
      founder_terms_confirmed, enabled, changed_by
    ) VALUES (
      p_method_id, v_sec.account_type, v_sec.destination_wallet_masked, v_sec.qr_object_key,
      v_sec.founder_terms_confirmed, p_enabled, v_uid
    );
  END IF;

  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (v_uid, 'FOUNDER_ADMIN', 'PAYMENT_METHOD_TOGGLED', 'PAYMENT_METHOD', p_method_id, 'enabled=' || p_enabled::text);

  RETURN (SELECT COALESCE(jsonb_agg(to_jsonb(v) ORDER BY v.id), '[]'::jsonb) FROM public.payment_methods_authorized_view v);
END;
$$;
