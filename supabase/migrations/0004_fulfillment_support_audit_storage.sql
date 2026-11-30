-- 0004_fulfillment_support_audit_storage.sql
-- Delivery versions, private file index, support threads, deduplicated notifications,
-- audit log, comprehensive RLS policies across all tables, and private Storage bucket policies.

CREATE TABLE IF NOT EXISTS public.delivery_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  version_label text NOT NULL,
  file_name text NOT NULL,
  file_size_label text NOT NULL,
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0),
  storage_object_key text NOT NULL,
  checksum_sha256 text,
  notes text NOT NULL DEFAULT '',
  published boolean NOT NULL DEFAULT true,
  published_at_utc timestamptz DEFAULT now(),
  customer_status text NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (customer_status IN ('PENDING_REVIEW', 'APPROVED', 'REVISION_REQUESTED')),
  customer_feedback text
);

CREATE INDEX IF NOT EXISTS idx_deliveries_order ON public.delivery_versions(order_id);

CREATE TABLE IF NOT EXISTS public.file_objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('PROOF', 'ASSET', 'DELIVERY')),
  object_key text NOT NULL UNIQUE,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  created_at_utc timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.support_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subject text NOT NULL,
  related_order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'REPLIED', 'CLOSED')),
  updated_at_utc timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES public.support_threads(id) ON DELETE CASCADE,
  sender_role text NOT NULL CHECK (sender_role IN ('CUSTOMER', 'FOUNDER_ADMIN')),
  sender_name text NOT NULL,
  body text NOT NULL,
  created_at_utc timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_messages_thread ON public.support_messages(thread_id);

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_id text NOT NULL,
  type text NOT NULL CHECK (type IN ('ORDER', 'PAYMENT', 'DELIVERY', 'SUBSCRIPTION', 'SUPPORT')),
  title_en text NOT NULL,
  title_bn text NOT NULL,
  body_en text NOT NULL,
  body_bn text NOT NULL,
  target_route text NOT NULL,
  read_at_utc timestamptz,
  created_at_utc timestamptz NOT NULL DEFAULT now()
);

-- Deduplication guarantee per recipient/event/type
CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_dedup
  ON public.notifications (recipient_id, event_id, type);

CREATE TABLE IF NOT EXISTS public.audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES auth.users(id),
  actor_role text NOT NULL CHECK (actor_role IN ('CUSTOMER', 'FOUNDER_ADMIN', 'SYSTEM')),
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  summary text NOT NULL,
  created_at_utc timestamptz NOT NULL DEFAULT now()
);

-- Enable Row Level Security on EVERY public table
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.founder_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_families ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_candidate_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.addon_compatibility ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.solution_components ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staging_import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staging_import_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalog_publication_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.policy_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_method_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_method_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verified_ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.renewal_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.file_objects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;

-- Profiles & Founder Roles
DROP POLICY IF EXISTS profiles_self_or_founder_read ON public.profiles;
CREATE POLICY profiles_self_or_founder_read ON public.profiles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.msit_is_founder_aal2());

DROP POLICY IF EXISTS profiles_self_update ON public.profiles;
CREATE POLICY profiles_self_update ON public.profiles
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS founder_roles_self_read ON public.founder_roles;
CREATE POLICY founder_roles_self_read ON public.founder_roles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- Tenant Businesses, Products, Assets
DROP POLICY IF EXISTS businesses_owner_or_founder ON public.businesses;
CREATE POLICY businesses_owner_or_founder ON public.businesses
  FOR ALL TO authenticated
  USING (owner_id = auth.uid() OR public.msit_is_founder_aal2())
  WITH CHECK (owner_id = auth.uid() OR public.msit_is_founder_aal2());

DROP POLICY IF EXISTS products_owner_or_founder ON public.business_products;
CREATE POLICY products_owner_or_founder ON public.business_products
  FOR ALL TO authenticated
  USING (owner_id = auth.uid() OR public.msit_is_founder_aal2())
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS assets_owner_or_founder ON public.business_assets;
CREATE POLICY assets_owner_or_founder ON public.business_assets
  FOR ALL TO authenticated
  USING (owner_id = auth.uid() OR public.msit_is_founder_aal2())
  WITH CHECK (owner_id = auth.uid());

-- Catalog Taxonomy (public read; founder AAL2 write via RPC)
DROP POLICY IF EXISTS departments_public_read ON public.departments;
CREATE POLICY departments_public_read ON public.departments
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS services_public_read ON public.service_families;
CREATE POLICY services_public_read ON public.service_families
  FOR SELECT TO anon, authenticated
  USING (publication <> 'ARCHIVED' OR public.msit_is_founder_aal2());

DROP POLICY IF EXISTS rate_options_public_read ON public.rate_options;
CREATE POLICY rate_options_public_read ON public.rate_options
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS compat_public_read ON public.addon_compatibility;
CREATE POLICY compat_public_read ON public.addon_compatibility
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS solution_comp_public_read ON public.solution_components;
CREATE POLICY solution_comp_public_read ON public.solution_components
  FOR SELECT TO anon, authenticated
  USING (true);

-- Founder-only internal pricing, versions, imports, secrets, and audit logs
DROP POLICY IF EXISTS candidate_prices_founder_only ON public.rate_candidate_prices;
CREATE POLICY candidate_prices_founder_only ON public.rate_candidate_prices
  FOR ALL TO authenticated
  USING (public.msit_is_founder_aal2())
  WITH CHECK (public.msit_is_founder_aal2());

DROP POLICY IF EXISTS rate_versions_founder_only ON public.rate_versions;
CREATE POLICY rate_versions_founder_only ON public.rate_versions
  FOR SELECT TO authenticated
  USING (public.msit_is_founder_aal2());

DROP POLICY IF EXISTS import_batches_founder_only ON public.staging_import_batches;
CREATE POLICY import_batches_founder_only ON public.staging_import_batches
  FOR ALL TO authenticated
  USING (public.msit_is_founder_aal2())
  WITH CHECK (public.msit_is_founder_aal2());

DROP POLICY IF EXISTS import_rows_founder_only ON public.staging_import_rows;
CREATE POLICY import_rows_founder_only ON public.staging_import_rows
  FOR ALL TO authenticated
  USING (public.msit_is_founder_aal2())
  WITH CHECK (public.msit_is_founder_aal2());

DROP POLICY IF EXISTS pub_events_founder_only ON public.catalog_publication_events;
CREATE POLICY pub_events_founder_only ON public.catalog_publication_events
  FOR SELECT TO authenticated
  USING (public.msit_is_founder_aal2());

DROP POLICY IF EXISTS policy_versions_public_read ON public.policy_versions;
CREATE POLICY policy_versions_public_read ON public.policy_versions
  FOR SELECT TO anon, authenticated
  USING (is_active = true OR public.msit_is_founder_aal2());

DROP POLICY IF EXISTS content_settings_public_read ON public.content_settings;
CREATE POLICY content_settings_public_read ON public.content_settings
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS payment_methods_auth_read ON public.payment_method_configs;
CREATE POLICY payment_methods_auth_read ON public.payment_method_configs
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS payment_secrets_founder_only ON public.payment_method_secrets;
CREATE POLICY payment_secrets_founder_only ON public.payment_method_secrets
  FOR ALL TO authenticated
  USING (public.msit_is_founder_aal2())
  WITH CHECK (public.msit_is_founder_aal2());

-- Commerce & Financial Records (Read-only to owner or founder AAL2; writes strictly via SECURITY DEFINER RPCs)
DROP POLICY IF EXISTS quotes_owner_or_founder_read ON public.quotes;
CREATE POLICY quotes_owner_or_founder_read ON public.quotes
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.msit_is_founder_aal2());

DROP POLICY IF EXISTS orders_owner_or_founder_read ON public.orders;
CREATE POLICY orders_owner_or_founder_read ON public.orders
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.msit_is_founder_aal2());

DROP POLICY IF EXISTS order_lines_owner_or_founder_read ON public.order_lines;
CREATE POLICY order_lines_owner_or_founder_read ON public.order_lines
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_lines.order_id
        AND (o.owner_id = auth.uid() OR public.msit_is_founder_aal2())
    )
  );

DROP POLICY IF EXISTS order_events_owner_or_founder_read ON public.order_events;
CREATE POLICY order_events_owner_or_founder_read ON public.order_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_events.order_id
        AND (o.owner_id = auth.uid() OR public.msit_is_founder_aal2())
    )
  );

DROP POLICY IF EXISTS payments_owner_or_founder_read ON public.payment_submissions;
CREATE POLICY payments_owner_or_founder_read ON public.payment_submissions
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.msit_is_founder_aal2());

DROP POLICY IF EXISTS ledger_founder_only_read ON public.verified_ledger_entries;
CREATE POLICY ledger_founder_only_read ON public.verified_ledger_entries
  FOR SELECT TO authenticated
  USING (public.msit_is_founder_aal2());

DROP POLICY IF EXISTS receipts_owner_or_founder_read ON public.receipts;
CREATE POLICY receipts_owner_or_founder_read ON public.receipts
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.msit_is_founder_aal2());

DROP POLICY IF EXISTS subscriptions_owner_or_founder_read ON public.subscriptions;
CREATE POLICY subscriptions_owner_or_founder_read ON public.subscriptions
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.msit_is_founder_aal2());

DROP POLICY IF EXISTS renewal_requests_owner_or_founder_read ON public.renewal_requests;
CREATE POLICY renewal_requests_owner_or_founder_read ON public.renewal_requests
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.msit_is_founder_aal2());

-- Deliveries (only published deliverables visible to owner; unpublished visible only to founder)
DROP POLICY IF EXISTS deliveries_owner_published_or_founder ON public.delivery_versions;
CREATE POLICY deliveries_owner_published_or_founder ON public.delivery_versions
  FOR SELECT TO authenticated
  USING (
    public.msit_is_founder_aal2()
    OR (
      published = true
      AND EXISTS (
        SELECT 1 FROM public.orders o
        WHERE o.id = delivery_versions.order_id AND o.owner_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS file_objects_owner_or_founder ON public.file_objects;
CREATE POLICY file_objects_owner_or_founder ON public.file_objects
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.msit_is_founder_aal2());

-- Support & Notifications
DROP POLICY IF EXISTS support_threads_owner_or_founder_read ON public.support_threads;
CREATE POLICY support_threads_owner_or_founder_read ON public.support_threads
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.msit_is_founder_aal2());

DROP POLICY IF EXISTS support_messages_owner_or_founder_read ON public.support_messages;
CREATE POLICY support_messages_owner_or_founder_read ON public.support_messages
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.support_threads st
      WHERE st.id = support_messages.thread_id
        AND (st.owner_id = auth.uid() OR public.msit_is_founder_aal2())
    )
  );

DROP POLICY IF EXISTS notifications_recipient_read ON public.notifications;
CREATE POLICY notifications_recipient_read ON public.notifications
  FOR SELECT TO authenticated
  USING (recipient_id = auth.uid());

DROP POLICY IF EXISTS notifications_recipient_mark_read ON public.notifications;
CREATE POLICY notifications_recipient_mark_read ON public.notifications
  FOR UPDATE TO authenticated
  USING (recipient_id = auth.uid())
  WITH CHECK (recipient_id = auth.uid());

DROP POLICY IF EXISTS audit_events_founder_only ON public.audit_events;
CREATE POLICY audit_events_founder_only ON public.audit_events
  FOR SELECT TO authenticated
  USING (public.msit_is_founder_aal2());

-- Revoke public anon table access on sensitive views; keep safe views readable
REVOKE ALL ON public.rate_options_public_view FROM PUBLIC;
GRANT SELECT ON public.rate_options_public_view TO anon, authenticated;

REVOKE ALL ON public.content_settings_public_view FROM PUBLIC;
GRANT SELECT ON public.content_settings_public_view TO anon, authenticated;

REVOKE ALL ON public.payment_methods_authorized_view FROM PUBLIC;
GRANT SELECT ON public.payment_methods_authorized_view TO authenticated;

-- Private Storage Bucket ('msit-private')
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'msit-private',
  'msit-private',
  false,
  26214400,
  ARRAY['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'text/plain', 'application/zip', 'application/x-zip-compressed']
)
ON CONFLICT (id) DO UPDATE
  SET public = false,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Storage RLS: tenant owners upload/read strictly inside owners/<auth.uid()>/...; founder AAL2 manages all
DROP POLICY IF EXISTS storage_owner_insert ON storage.objects;
CREATE POLICY storage_owner_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'msit-private'
    AND (
      public.msit_is_founder_aal2()
      OR (
        (storage.foldername(name))[1] = 'owners'
        AND (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  );

DROP POLICY IF EXISTS storage_owner_or_founder_read ON storage.objects;
CREATE POLICY storage_owner_or_founder_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'msit-private'
    AND (
      public.msit_is_founder_aal2()
      OR (
        (storage.foldername(name))[1] = 'owners'
        AND (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  );

DROP POLICY IF EXISTS storage_founder_delete ON storage.objects;
CREATE POLICY storage_founder_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'msit-private'
    AND public.msit_is_founder_aal2()
  );
