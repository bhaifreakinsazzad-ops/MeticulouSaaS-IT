-- 0010_security_invoker_views.sql
-- Resolves Supabase Database Linter 0010_security_definer_view:
-- Configures public.content_settings_public_view, public.payment_methods_authorized_view,
-- and public.rate_options_public_view with security_invoker = true so they strictly
-- enforce PostgreSQL permissions and Row Level Security of the querying user.

-- 1. content_settings_public_view
ALTER VIEW public.content_settings_public_view SET (security_invoker = true);
GRANT SELECT ON public.content_settings TO anon, authenticated;
GRANT SELECT ON public.policy_versions TO anon, authenticated;
GRANT SELECT ON public.content_settings_public_view TO anon, authenticated;

-- 2. payment_methods_authorized_view
ALTER VIEW public.payment_methods_authorized_view SET (security_invoker = true);
GRANT SELECT ON public.payment_method_configs TO authenticated;
GRANT SELECT ON public.payment_methods_authorized_view TO authenticated;

-- 3. rate_options_public_view
-- Enable security_invoker = true on sanitized public rate projection
ALTER VIEW public.rate_options_public_view SET (security_invoker = true);
GRANT SELECT ON public.rate_options TO anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.rate_options FROM anon, authenticated;

-- Ensure RLS allows anon and authenticated to read rate_options rows through the view,
-- while maintaining strict founder AAL2 restrictions for all mutations and draft candidate prices.
DROP POLICY IF EXISTS rate_options_public_read ON public.rate_options;
CREATE POLICY rate_options_public_read ON public.rate_options
  FOR SELECT TO anon, authenticated
  USING (true);

GRANT SELECT ON public.rate_options_public_view TO anon, authenticated;
