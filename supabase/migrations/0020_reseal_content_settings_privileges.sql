-- Forward-only repair of hosted privilege/policy drift observed on 2026-12-05.
-- Preserve the published projection and Founder AAL2 path from 0018.
-- No catalog activation, payment changes, or customer data mutation.

ALTER TABLE public.content_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS content_settings_public_read ON public.content_settings;
DROP POLICY IF EXISTS content_settings_founder_only_read ON public.content_settings;
CREATE POLICY content_settings_founder_only_read ON public.content_settings
  FOR SELECT TO authenticated
  USING (public.msit_is_founder_aal2());

REVOKE ALL ON TABLE public.content_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.content_settings TO authenticated;

-- Trigger functions are internal; execution by a table trigger is unaffected.
REVOKE ALL ON FUNCTION public.msit_sync_published_rate() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.msit_sync_published_content_settings() FROM PUBLIC, anon, authenticated;

-- Reassert the sanitized public read path and reject drift rather than hide it.
ALTER TABLE public.published_content_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.published_content_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.published_content_settings TO anon, authenticated;
REVOKE ALL ON public.content_settings_public_view FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.content_settings_public_view TO anon, authenticated;

DO $$
BEGIN
  IF has_table_privilege('anon', 'public.content_settings', 'SELECT')
     OR has_any_column_privilege('anon', 'public.content_settings', 'SELECT') THEN
    RAISE EXCEPTION 'Raw content_settings remains readable by anon';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'content_settings'
      AND cmd IN ('SELECT', 'ALL')
      AND policyname <> 'content_settings_founder_only_read'
  ) THEN
    RAISE EXCEPTION 'Unexpected raw content_settings read policy';
  END IF;
  IF NOT has_table_privilege('anon', 'public.published_content_settings', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.content_settings_public_view', 'SELECT') THEN
    RAISE EXCEPTION 'Sanitized public content read path missing';
  END IF;
END $$;
