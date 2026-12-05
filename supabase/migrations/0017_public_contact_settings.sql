-- 0017_public_contact_settings.sql
-- Founder-governed optional public contact metadata on content_settings,
-- strictly fail-closed until explicitly enabled, with HTTPS WhatsApp validation.

ALTER TABLE public.content_settings
  ADD COLUMN IF NOT EXISTS public_contact_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS public_contact_email text,
  ADD COLUMN IF NOT EXISTS public_contact_whatsapp_url text,
  ADD COLUMN IF NOT EXISTS public_contact_hours text;

ALTER TABLE public.content_settings
  DROP CONSTRAINT IF EXISTS chk_content_settings_public_email,
  ADD CONSTRAINT chk_content_settings_public_email CHECK (
    public_contact_email IS NULL OR public_contact_email ~* '^[^\s@]+@[^\s@]+\.[^\s@]+$'
  );

ALTER TABLE public.content_settings
  DROP CONSTRAINT IF EXISTS chk_content_settings_whatsapp_url,
  ADD CONSTRAINT chk_content_settings_whatsapp_url CHECK (
    public_contact_whatsapp_url IS NULL
    OR public_contact_whatsapp_url ~* '^https://(wa\.me/[0-9]{7,15}|api\.whatsapp\.com/send\?phone=[0-9]{7,15})([&#?].*)?$'
  );

ALTER TABLE public.content_settings
  DROP CONSTRAINT IF EXISTS chk_content_settings_contact_hours,
  ADD CONSTRAINT chk_content_settings_contact_hours CHECK (
    public_contact_hours IS NULL OR char_length(public_contact_hours) <= 120
  );

CREATE OR REPLACE VIEW public.content_settings_public_view
WITH (security_invoker = true) AS
SELECT
  cs.hero_headline_bn,
  cs.hero_headline_en,
  cs.featured_solution_ids,
  cs.launchsite_preview_enabled,
  cs.universal_policy_version,
  pv.summary_en AS universal_policy_summary_en,
  pv.summary_bn AS universal_policy_summary_bn,
  cs.public_contact_enabled,
  CASE WHEN cs.public_contact_enabled THEN cs.public_contact_email ELSE NULL END AS public_contact_email,
  CASE WHEN cs.public_contact_enabled THEN cs.public_contact_whatsapp_url ELSE NULL END AS public_contact_whatsapp_url,
  CASE WHEN cs.public_contact_enabled THEN cs.public_contact_hours ELSE NULL END AS public_contact_hours
FROM public.content_settings cs
JOIN public.policy_versions pv ON pv.version = cs.universal_policy_version;

GRANT SELECT ON public.content_settings_public_view TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.rpc_admin_save_content(p_settings jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_contact_enabled boolean;
  v_contact_email text;
  v_whatsapp_url text;
  v_contact_hours text;
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN
    RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.';
  END IF;

  v_contact_enabled := COALESCE(
    (p_settings ->> 'public_contact_enabled')::boolean,
    (SELECT cs.public_contact_enabled FROM public.content_settings cs WHERE cs.id = 1),
    false
  );

  IF p_settings ? 'public_contact_email' THEN
    v_contact_email := NULLIF(btrim(COALESCE(p_settings ->> 'public_contact_email', '')), '');
  ELSE
    SELECT cs.public_contact_email INTO v_contact_email FROM public.content_settings cs WHERE cs.id = 1;
  END IF;

  IF p_settings ? 'public_contact_whatsapp_url' THEN
    v_whatsapp_url := NULLIF(btrim(COALESCE(p_settings ->> 'public_contact_whatsapp_url', '')), '');
  ELSE
    SELECT cs.public_contact_whatsapp_url INTO v_whatsapp_url FROM public.content_settings cs WHERE cs.id = 1;
  END IF;

  IF p_settings ? 'public_contact_hours' THEN
    v_contact_hours := NULLIF(btrim(COALESCE(p_settings ->> 'public_contact_hours', '')), '');
  ELSE
    SELECT cs.public_contact_hours INTO v_contact_hours FROM public.content_settings cs WHERE cs.id = 1;
  END IF;

  IF v_contact_email IS NOT NULL AND v_contact_email !~* '^[^\s@]+@[^\s@]+\.[^\s@]+$' THEN
    RAISE EXCEPTION 'VALIDATION: Invalid public contact email format.';
  END IF;

  IF v_whatsapp_url IS NOT NULL AND v_whatsapp_url !~* '^https://(wa\.me/[0-9]{7,15}|api\.whatsapp\.com/send\?phone=[0-9]{7,15})([&#?].*)?$' THEN
    RAISE EXCEPTION 'VALIDATION: WhatsApp URL must use HTTPS wa.me/<digits> or api.whatsapp.com/send?phone=<digits>.';
  END IF;

  IF v_contact_hours IS NOT NULL AND char_length(v_contact_hours) > 120 THEN
    RAISE EXCEPTION 'VALIDATION: Public contact hours must be 120 characters or fewer.';
  END IF;

  UPDATE public.content_settings
  SET hero_headline_bn = COALESCE(p_settings ->> 'hero_headline_bn', hero_headline_bn),
      hero_headline_en = COALESCE(p_settings ->> 'hero_headline_en', hero_headline_en),
      launchsite_preview_enabled = COALESCE((p_settings ->> 'launchsite_preview_enabled')::boolean, launchsite_preview_enabled),
      public_contact_enabled = v_contact_enabled,
      public_contact_email = v_contact_email,
      public_contact_whatsapp_url = v_whatsapp_url,
      public_contact_hours = v_contact_hours,
      updated_at_utc = now()
  WHERE id = 1;

  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (
    v_uid,
    'FOUNDER_ADMIN',
    'CONTENT_UPDATED',
    'CONTENT',
    '1',
    'Updated homepage content and public contact settings (contact_enabled=' || v_contact_enabled::text || ')'
  );

  RETURN (SELECT to_jsonb(v) FROM public.content_settings_public_view v LIMIT 1);
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_admin_save_content(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_save_content(jsonb) TO authenticated;
