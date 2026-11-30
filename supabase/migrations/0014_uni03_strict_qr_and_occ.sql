-- 0014_uni03_strict_qr_and_occ.sql
-- Forward-only UNI-03 fail-closed security & concurrency migration:
-- 1. Fail-closed QR storage metadata validation in rpc_admin_configure_payment_method:
--    require non-empty validated MIME (image/png|image/jpeg|image/webp) and real size 1..5242880 bytes
--    (removes extension-derived MIME fallback and GREATEST(size, 1) synthesis).
-- 2. Mandatory optimistic concurrency control in rpc_admin_upsert_rate_draft:
--    require non-empty p_expected_price_version and reject stale/missing versions.

-- ============================================================================
-- 1. FAIL-CLOSED QR STORAGE METADATA VALIDATION
-- ============================================================================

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
SET search_path = public, storage, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_masked text;
  v_clean_acct text := trim(COALESCE(p_destination_account, ''));
  v_clean_qr text := NULLIF(trim(COALESCE(p_qr_object_key, '')), '');
  v_prefix_dash text := 'payment-qr/' || p_method_id || '-';
  v_prefix_slash text := 'payment-qr/' || p_method_id || '/';
  v_qr_mime text;
  v_qr_size bigint;
  v_qr_file_name text;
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
    IF left(v_clean_qr, char_length(v_prefix_dash)) <> v_prefix_dash
       AND left(v_clean_qr, char_length(v_prefix_slash)) <> v_prefix_slash THEN
      RAISE EXCEPTION 'FORBIDDEN: Payment QR object key must be scoped to payment method %.', p_method_id;
    END IF;
    IF lower(v_clean_qr) !~ '\.(png|jpg|jpeg|webp)$' THEN
      RAISE EXCEPTION 'VALIDATION: Payment QR must be a PNG, JPG, or WEBP image.';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.payment_method_secrets pms
      WHERE pms.qr_object_key = v_clean_qr
        AND pms.method_id <> p_method_id
    ) THEN
      RAISE EXCEPTION 'FORBIDDEN: Payment QR object is already bound to another payment method.';
    END IF;

    SELECT
      lower(COALESCE(so.metadata->>'mimetype', '')),
      COALESCE(NULLIF(so.metadata->>'size', '')::bigint, 0)
    INTO v_qr_mime, v_qr_size
    FROM storage.objects so
    WHERE so.bucket_id = 'msit-private'
      AND so.name = v_clean_qr;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'NOT_FOUND: Payment QR object % was not found in private storage.', v_clean_qr;
    END IF;
    IF v_qr_mime NOT IN ('image/png', 'image/jpeg', 'image/webp') THEN
      RAISE EXCEPTION 'VALIDATION: Stored Payment QR MIME metadata (%) is missing or not permitted.', COALESCE(NULLIF(v_qr_mime, ''), 'empty');
    END IF;
    IF v_qr_size <= 0 OR v_qr_size > 5242880 THEN
      RAISE EXCEPTION 'VALIDATION: Stored Payment QR size (% bytes) must be between 1 byte and 5 MB.', v_qr_size;
    END IF;

    v_qr_file_name := regexp_replace(v_clean_qr, '^.*/', '');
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
    VALUES (v_uid, 'PAYMENT_QR', v_clean_qr, v_qr_file_name, v_qr_mime, v_qr_size)
    ON CONFLICT (object_key) DO UPDATE SET
      file_name = EXCLUDED.file_name,
      mime_type = EXCLUDED.mime_type,
      size_bytes = EXCLUDED.size_bytes;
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

REVOKE ALL ON FUNCTION public.rpc_admin_configure_payment_method(text, text, text, text, text, text, text, text, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_configure_payment_method(text, text, text, text, text, text, text, text, boolean, boolean) TO authenticated;

-- ============================================================================
-- 2. MANDATORY OPTIMISTIC CONCURRENCY CONTROL IN rpc_admin_upsert_rate_draft
-- ============================================================================

CREATE OR REPLACE FUNCTION public.rpc_admin_upsert_rate_draft(
  p_rate_id text,
  p_price_minor bigint,
  p_active boolean,
  p_release_status text,
  p_scope_en text DEFAULT NULL,
  p_scope_bn text DEFAULT NULL,
  p_draft_bn boolean DEFAULT NULL,
  p_expected_price_version text DEFAULT NULL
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
  v_expected_ver text := NULLIF(trim(COALESCE(p_expected_price_version, '')), '');
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.'; END IF;
  IF v_expected_ver IS NULL THEN
    RAISE EXCEPTION 'VALIDATION: expected_price_version is required for founder rate updates.';
  END IF;

  SELECT * INTO v_rate FROM public.rate_options WHERE id = p_rate_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Rate % not found.', p_rate_id; END IF;

  IF v_rate.price_version IS DISTINCT FROM v_expected_ver THEN
    RAISE EXCEPTION 'CONFLICT: Rate draft % was modified concurrently (expected %, current %). Reload and retry.', p_rate_id, v_expected_ver, v_rate.price_version;
  END IF;

  IF p_active = true AND (p_price_minor IS NULL OR p_release_status <> 'APPROVED') THEN
    RAISE EXCEPTION 'VALIDATION: Active rate requires non-null price_minor and APPROVED status.';
  END IF;

  v_changed :=
    v_rate.price_minor IS DISTINCT FROM p_price_minor
    OR v_rate.active IS DISTINCT FROM p_active
    OR v_rate.source_release_status IS DISTINCT FROM p_release_status
    OR (p_scope_en IS NOT NULL AND v_rate.scope_en IS DISTINCT FROM p_scope_en)
    OR (p_scope_bn IS NOT NULL AND v_rate.scope_bn IS DISTINCT FROM p_scope_bn)
    OR (p_draft_bn IS NOT NULL AND v_rate.draft_bn IS DISTINCT FROM p_draft_bn);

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

REVOKE ALL ON FUNCTION public.rpc_admin_upsert_rate_draft(text, bigint, boolean, text, text, text, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_upsert_rate_draft(text, bigint, boolean, text, text, text, boolean, text) TO authenticated;
