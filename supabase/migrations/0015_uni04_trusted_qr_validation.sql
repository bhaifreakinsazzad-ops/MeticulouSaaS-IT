-- 0015_uni04_trusted_qr_validation.sql
-- Forward-only UNI-04 trusted backend QR validation & immutable asset registration:
-- 1. Create public.validated_qr_assets (writable ONLY by trusted backend / service_role).
-- 2. Require rpc_admin_configure_payment_method to reference an asset in validated_qr_assets
--    for the exact payment method, matching stored MIME & size (no manual-path bypass).

-- ============================================================================
-- 1. TRUSTED VALIDATED QR ASSETS REGISTRY
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.validated_qr_assets (
  object_key text PRIMARY KEY,
  method_id text NOT NULL REFERENCES public.payment_method_configs(id),
  bucket_id text NOT NULL DEFAULT 'msit-private',
  mime_type text NOT NULL CHECK (mime_type IN ('image/png', 'image/jpeg', 'image/webp')),
  size_bytes bigint NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 5242880),
  width_px integer NOT NULL CHECK (width_px > 0 AND width_px <= 4096),
  height_px integer NOT NULL CHECK (height_px > 0 AND height_px <= 4096),
  sha256_hex text NOT NULL CHECK (char_length(sha256_hex) = 64),
  validated_by uuid NOT NULL,
  validated_at_utc timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.validated_qr_assets ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.validated_qr_assets FROM anon, authenticated;
GRANT SELECT ON public.validated_qr_assets TO authenticated;

DROP POLICY IF EXISTS validated_qr_assets_founder_select ON public.validated_qr_assets;
CREATE POLICY validated_qr_assets_founder_select
  ON public.validated_qr_assets
  FOR SELECT
  TO authenticated
  USING (public.msit_is_founder_aal2());

-- ============================================================================
-- 2. ENFORCE TRUSTED VALIDATED QR IN rpc_admin_configure_payment_method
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
  v_validated public.validated_qr_assets%ROWTYPE;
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

    SELECT * INTO v_validated
    FROM public.validated_qr_assets vqa
    WHERE vqa.object_key = v_clean_qr;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'VALIDATION: Payment QR object % has not passed trusted backend validation.', v_clean_qr;
    END IF;
    IF v_validated.method_id <> p_method_id THEN
      RAISE EXCEPTION 'FORBIDDEN: Validated Payment QR object is bound to method %, not %.', v_validated.method_id, p_method_id;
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
    IF v_qr_size <> v_validated.size_bytes THEN
      RAISE EXCEPTION 'VALIDATION: Stored Payment QR size (% bytes) does not match validated asset (% bytes).', v_qr_size, v_validated.size_bytes;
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
    VALUES (v_uid, 'PAYMENT_QR', v_clean_qr, v_qr_file_name, v_validated.mime_type, v_validated.size_bytes)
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
      'account_type', pms.account_type,
      'destination_account', pms.destination_account,
      'destination_wallet_masked', pms.destination_wallet_masked,
      'destination_instructions_en', pms.destination_instructions_en,
      'destination_instructions_bn', pms.destination_instructions_bn,
      'qr_object_key', pms.qr_object_key,
      'founder_terms_confirmed', pms.founder_terms_confirmed,
      'founder_confirmed_at_utc', pms.founder_confirmed_at_utc,
      'is_demo_placeholder', pmc.is_demo_placeholder
    )
    FROM public.payment_method_configs pmc
    JOIN public.payment_method_secrets pms ON pms.method_id = pmc.id
    WHERE pmc.id = p_method_id
  );
END;
$$;
