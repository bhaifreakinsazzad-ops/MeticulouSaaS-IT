-- 0018_public_contact_security_boundary.sql
-- Closes direct PostgREST SELECT bypass on public.content_settings by moving public reads
-- to a synchronized projection table (public.published_content_settings) that masks private
-- draft contact channels whenever public_contact_enabled = false, while keeping unmasked
-- reads and writes strictly behind msit_is_founder_aal2().

-- 1. Create dedicated sanitized public projection table
CREATE TABLE IF NOT EXISTS public.published_content_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  hero_headline_bn text NOT NULL,
  hero_headline_en text NOT NULL,
  featured_solution_ids text[] NOT NULL DEFAULT ARRAY['K01', 'K03', 'K04', 'K07'],
  launchsite_preview_enabled boolean NOT NULL DEFAULT true,
  universal_policy_version text NOT NULL REFERENCES public.policy_versions(version),
  public_contact_enabled boolean NOT NULL DEFAULT false,
  public_contact_email text,
  public_contact_whatsapp_url text,
  public_contact_hours text,
  updated_at_utc timestamptz NOT NULL DEFAULT now()
);

-- 2. Trigger function to atomically synchronize published_content_settings on content_settings mutations
CREATE OR REPLACE FUNCTION public.msit_sync_published_content_settings()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.published_content_settings WHERE id = OLD.id;
    RETURN OLD;
  ELSIF TG_OP = 'INSERT' OR TG_OP = 'UPDATE' THEN
    INSERT INTO public.published_content_settings (
      id,
      hero_headline_bn,
      hero_headline_en,
      featured_solution_ids,
      launchsite_preview_enabled,
      universal_policy_version,
      public_contact_enabled,
      public_contact_email,
      public_contact_whatsapp_url,
      public_contact_hours,
      updated_at_utc
    ) VALUES (
      NEW.id,
      NEW.hero_headline_bn,
      NEW.hero_headline_en,
      NEW.featured_solution_ids,
      NEW.launchsite_preview_enabled,
      NEW.universal_policy_version,
      NEW.public_contact_enabled,
      CASE WHEN NEW.public_contact_enabled THEN NEW.public_contact_email ELSE NULL END,
      CASE WHEN NEW.public_contact_enabled THEN NEW.public_contact_whatsapp_url ELSE NULL END,
      CASE WHEN NEW.public_contact_enabled THEN NEW.public_contact_hours ELSE NULL END,
      now()
    )
    ON CONFLICT (id) DO UPDATE SET
      hero_headline_bn = EXCLUDED.hero_headline_bn,
      hero_headline_en = EXCLUDED.hero_headline_en,
      featured_solution_ids = EXCLUDED.featured_solution_ids,
      launchsite_preview_enabled = EXCLUDED.launchsite_preview_enabled,
      universal_policy_version = EXCLUDED.universal_policy_version,
      public_contact_enabled = EXCLUDED.public_contact_enabled,
      public_contact_email = EXCLUDED.public_contact_email,
      public_contact_whatsapp_url = EXCLUDED.public_contact_whatsapp_url,
      public_contact_hours = EXCLUDED.public_contact_hours,
      updated_at_utc = now();
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_msit_sync_published_content_settings ON public.content_settings;
CREATE TRIGGER trg_msit_sync_published_content_settings
  AFTER INSERT OR UPDATE OR DELETE ON public.content_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.msit_sync_published_content_settings();

-- 3. Seed initial sanitized snapshot into published_content_settings
INSERT INTO public.published_content_settings (
  id,
  hero_headline_bn,
  hero_headline_en,
  featured_solution_ids,
  launchsite_preview_enabled,
  universal_policy_version,
  public_contact_enabled,
  public_contact_email,
  public_contact_whatsapp_url,
  public_contact_hours,
  updated_at_utc
)
SELECT
  cs.id,
  cs.hero_headline_bn,
  cs.hero_headline_en,
  cs.featured_solution_ids,
  cs.launchsite_preview_enabled,
  cs.universal_policy_version,
  cs.public_contact_enabled,
  CASE WHEN cs.public_contact_enabled THEN cs.public_contact_email ELSE NULL END,
  CASE WHEN cs.public_contact_enabled THEN cs.public_contact_whatsapp_url ELSE NULL END,
  CASE WHEN cs.public_contact_enabled THEN cs.public_contact_hours ELSE NULL END,
  cs.updated_at_utc
FROM public.content_settings cs
ON CONFLICT (id) DO UPDATE SET
  hero_headline_bn = EXCLUDED.hero_headline_bn,
  hero_headline_en = EXCLUDED.hero_headline_en,
  featured_solution_ids = EXCLUDED.featured_solution_ids,
  launchsite_preview_enabled = EXCLUDED.launchsite_preview_enabled,
  universal_policy_version = EXCLUDED.universal_policy_version,
  public_contact_enabled = EXCLUDED.public_contact_enabled,
  public_contact_email = EXCLUDED.public_contact_email,
  public_contact_whatsapp_url = EXCLUDED.public_contact_whatsapp_url,
  public_contact_hours = EXCLUDED.public_contact_hours,
  updated_at_utc = now();

-- 4. Recreate content_settings_public_view selecting from published_content_settings with security_invoker = true
CREATE OR REPLACE VIEW public.content_settings_public_view
WITH (security_invoker = true) AS
SELECT
  pcs.hero_headline_bn,
  pcs.hero_headline_en,
  pcs.featured_solution_ids,
  pcs.launchsite_preview_enabled,
  pcs.universal_policy_version,
  pv.summary_en AS universal_policy_summary_en,
  pv.summary_bn AS universal_policy_summary_bn,
  pcs.public_contact_enabled,
  CASE WHEN pcs.public_contact_enabled THEN pcs.public_contact_email ELSE NULL END AS public_contact_email,
  CASE WHEN pcs.public_contact_enabled THEN pcs.public_contact_whatsapp_url ELSE NULL END AS public_contact_whatsapp_url,
  CASE WHEN pcs.public_contact_enabled THEN pcs.public_contact_hours ELSE NULL END AS public_contact_hours
FROM public.published_content_settings pcs
JOIN public.policy_versions pv ON pv.version = pcs.universal_policy_version;

-- 5. Enable RLS and strict read-only grants on published_content_settings & public view
ALTER TABLE public.published_content_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS published_content_settings_public_read ON public.published_content_settings;
CREATE POLICY published_content_settings_public_read ON public.published_content_settings
  FOR SELECT TO anon, authenticated
  USING (true);

REVOKE ALL ON public.published_content_settings FROM PUBLIC;
REVOKE INSERT, UPDATE, DELETE ON public.published_content_settings FROM anon, authenticated;
GRANT SELECT ON public.published_content_settings TO anon, authenticated;

REVOKE ALL ON public.content_settings_public_view FROM PUBLIC;
GRANT SELECT ON public.content_settings_public_view TO anon, authenticated;

-- 6. SECURITY RESEAL: Restrict raw public.content_settings strictly to Founder AAL2
DROP POLICY IF EXISTS content_settings_public_read ON public.content_settings;
DROP POLICY IF EXISTS content_settings_founder_only_read ON public.content_settings;
CREATE POLICY content_settings_founder_only_read ON public.content_settings
  FOR SELECT TO authenticated
  USING (public.msit_is_founder_aal2());

REVOKE SELECT ON public.content_settings FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.content_settings FROM anon, authenticated;

-- 7. Founder AAL2 RPC to read unmasked draft content settings
CREATE OR REPLACE FUNCTION public.rpc_admin_get_content()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN
    RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.';
  END IF;

  SELECT jsonb_build_object(
    'hero_headline_bn', cs.hero_headline_bn,
    'hero_headline_en', cs.hero_headline_en,
    'featured_solution_ids', cs.featured_solution_ids,
    'launchsite_preview_enabled', cs.launchsite_preview_enabled,
    'universal_policy_version', cs.universal_policy_version,
    'universal_policy_summary_en', pv.summary_en,
    'universal_policy_summary_bn', pv.summary_bn,
    'public_contact_enabled', cs.public_contact_enabled,
    'public_contact_email', cs.public_contact_email,
    'public_contact_whatsapp_url', cs.public_contact_whatsapp_url,
    'public_contact_hours', cs.public_contact_hours
  )
  INTO v_result
  FROM public.content_settings cs
  JOIN public.policy_versions pv ON pv.version = cs.universal_policy_version
  WHERE cs.id = 1;

  IF v_result IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: Content settings record missing.';
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_admin_get_content() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_get_content() TO authenticated;

-- 8. Update rpc_admin_save_content to return the unmasked founder record (via rpc_admin_get_content semantics)
-- instead of the public masked view, preventing draft contact metadata loss in founder UI reloads.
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
  v_result jsonb;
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

  SELECT jsonb_build_object(
    'hero_headline_bn', cs.hero_headline_bn,
    'hero_headline_en', cs.hero_headline_en,
    'featured_solution_ids', cs.featured_solution_ids,
    'launchsite_preview_enabled', cs.launchsite_preview_enabled,
    'universal_policy_version', cs.universal_policy_version,
    'universal_policy_summary_en', pv.summary_en,
    'universal_policy_summary_bn', pv.summary_bn,
    'public_contact_enabled', cs.public_contact_enabled,
    'public_contact_email', cs.public_contact_email,
    'public_contact_whatsapp_url', cs.public_contact_whatsapp_url,
    'public_contact_hours', cs.public_contact_hours
  )
  INTO v_result
  FROM public.content_settings cs
  JOIN public.policy_versions pv ON pv.version = cs.universal_policy_version
  WHERE cs.id = 1;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_admin_save_content(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_save_content(jsonb) TO authenticated;
