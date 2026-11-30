-- 0007_rls_privileges_and_storage_hardening.sql
-- Forward-only C6 security & RLS hardening migration:
-- Addresses CIO-010 (revoke direct rate_options read bypass, column-level notification update,
-- explicit anon/PUBLIC revokes on all RPCs & helpers, immutability triggers on financial/audit tables),
-- CIO-013 (hardened private Storage bucket policies & file_objects checks),
-- plus RLS policies for newly added tables in migration 0006.

-- ============================================================================
-- 1. ENABLE RLS ON NEW 0006 TABLES
-- ============================================================================

ALTER TABLE public.idempotency_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verified_payment_references ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refund_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_billing_cycles ENABLE ROW LEVEL SECURITY;

-- Idempotency records: private to actor or founder AAL2 (writes via SECURITY DEFINER RPCs)
DROP POLICY IF EXISTS idempotency_self_or_founder_read ON public.idempotency_records;
CREATE POLICY idempotency_self_or_founder_read ON public.idempotency_records
  FOR SELECT TO authenticated
  USING (actor_id = auth.uid() OR public.msit_is_founder_aal2());

-- Verified payment references: founder AAL2 read-only (never exposed to customers to prevent cross-tenant ref probing)
DROP POLICY IF EXISTS verified_refs_founder_only_read ON public.verified_payment_references;
CREATE POLICY verified_refs_founder_only_read ON public.verified_payment_references
  FOR SELECT TO authenticated
  USING (public.msit_is_founder_aal2());

-- Refund records: readable by order owner or founder AAL2
DROP POLICY IF EXISTS refund_records_owner_or_founder_read ON public.refund_records;
CREATE POLICY refund_records_owner_or_founder_read ON public.refund_records
  FOR SELECT TO authenticated
  USING (
    public.msit_is_founder_aal2()
    OR EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = refund_records.order_id AND o.owner_id = auth.uid()
    )
  );

-- Subscription billing cycles: readable by subscription owner or founder AAL2
DROP POLICY IF EXISTS sub_cycles_owner_or_founder_read ON public.subscription_billing_cycles;
CREATE POLICY sub_cycles_owner_or_founder_read ON public.subscription_billing_cycles
  FOR SELECT TO authenticated
  USING (
    public.msit_is_founder_aal2()
    OR EXISTS (
      SELECT 1 FROM public.subscriptions s
      WHERE s.id = subscription_billing_cycles.subscription_id AND s.owner_id = auth.uid()
    )
  );

-- ============================================================================
-- 2. CLOSE DIRECT TABLE READ BYPASS ON rate_options (CIO-010)
-- ============================================================================

-- Previously rate_options_public_read allowed anon/authenticated to SELECT raw price_minor directly!
-- Restrict direct table access strictly to founder AAL2; public & customers must read rate_options_public_view.
DROP POLICY IF EXISTS rate_options_public_read ON public.rate_options;
DROP POLICY IF EXISTS rate_options_founder_only_read ON public.rate_options;
CREATE POLICY rate_options_founder_only_read ON public.rate_options
  FOR SELECT TO authenticated
  USING (public.msit_is_founder_aal2());

REVOKE SELECT ON public.rate_options FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.rate_options FROM anon, authenticated;

-- Ensure rate_options_public_view executes with view owner privileges (security_invoker = false)
-- so anon & authenticated can read ONLY masked public catalog fields while raw unapproved price_minor stays sealed.
CREATE OR REPLACE VIEW public.rate_options_public_view
WITH (security_invoker = false)
AS
SELECT
  ro.id,
  ro.parent_id,
  ro.kind,
  ro.name_en,
  ro.name_bn,
  ro.mode,
  ro.unit,
  ro.unit_bn,
  ro.quote_basis_qty,
  ro.scope_en,
  ro.scope_bn,
  ro.draft_bn,
  ro.source_release_status,
  ro.active,
  CASE
    WHEN ro.active = true AND ro.source_release_status = 'APPROVED' THEN ro.price_minor
    ELSE NULL
  END AS price_minor,
  ro.currency,
  ro.price_version,
  ro.is_recurring,
  ro.billing_period,
  ro.included_qty,
  ro.alias_of,
  ro.source_component_expression,
  ro.allowance_summary_en,
  ro.allowance_summary_bn
FROM public.rate_options ro;

REVOKE ALL ON public.rate_options_public_view FROM PUBLIC;
GRANT SELECT ON public.rate_options_public_view TO anon, authenticated;

-- Also restrict direct reads on payment_method_secrets and rate_candidate_prices from anon
REVOKE ALL ON public.payment_method_secrets FROM PUBLIC, anon;
REVOKE ALL ON public.rate_candidate_prices FROM PUBLIC, anon;
REVOKE ALL ON public.verified_payment_references FROM PUBLIC, anon;
REVOKE ALL ON public.verified_ledger_entries FROM PUBLIC, anon;
REVOKE ALL ON public.audit_events FROM PUBLIC, anon;

-- ============================================================================
-- 3. COLUMN-LEVEL NOTIFICATION UPDATE RESTRICTION (CIO-010)
-- ============================================================================

REVOKE UPDATE ON public.notifications FROM authenticated;
GRANT UPDATE (read_at_utc) ON public.notifications TO authenticated;

CREATE OR REPLACE FUNCTION public.msit_guard_notification_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.recipient_id IS DISTINCT FROM OLD.recipient_id
     OR NEW.event_id IS DISTINCT FROM OLD.event_id
     OR NEW.type IS DISTINCT FROM OLD.type
     OR NEW.title_en IS DISTINCT FROM OLD.title_en
     OR NEW.title_bn IS DISTINCT FROM OLD.title_bn
     OR NEW.body_en IS DISTINCT FROM OLD.body_en
     OR NEW.body_bn IS DISTINCT FROM OLD.body_bn
     OR NEW.target_route IS DISTINCT FROM OLD.target_route
     OR NEW.created_at_utc IS DISTINCT FROM OLD.created_at_utc THEN
    RAISE EXCEPTION 'FORBIDDEN: Only read_at_utc may be updated on notifications.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_msit_guard_notification_update ON public.notifications;
CREATE TRIGGER trg_msit_guard_notification_update
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.msit_guard_notification_update();

-- ============================================================================
-- 4. IMMUTABILITY TRIGGERS ON LEDGER, RECEIPTS, AUDIT & VERIFIED REFERENCES (CIO-010)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.msit_prevent_immutable_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'FORBIDDEN: Table % is append-only/immutable; % operations are prohibited.', TG_TABLE_NAME, TG_OP;
END;
$$;

DROP TRIGGER IF EXISTS trg_immutable_ledger ON public.verified_ledger_entries;
CREATE TRIGGER trg_immutable_ledger
  BEFORE UPDATE OR DELETE ON public.verified_ledger_entries
  FOR EACH ROW EXECUTE FUNCTION public.msit_prevent_immutable_mutation();

DROP TRIGGER IF EXISTS trg_immutable_receipts ON public.receipts;
CREATE TRIGGER trg_immutable_receipts
  BEFORE UPDATE OR DELETE ON public.receipts
  FOR EACH ROW EXECUTE FUNCTION public.msit_prevent_immutable_mutation();

DROP TRIGGER IF EXISTS trg_immutable_audit_events ON public.audit_events;
CREATE TRIGGER trg_immutable_audit_events
  BEFORE UPDATE OR DELETE ON public.audit_events
  FOR EACH ROW EXECUTE FUNCTION public.msit_prevent_immutable_mutation();

DROP TRIGGER IF EXISTS trg_immutable_verified_refs ON public.verified_payment_references;
CREATE TRIGGER trg_immutable_verified_refs
  BEFORE UPDATE OR DELETE ON public.verified_payment_references
  FOR EACH ROW EXECUTE FUNCTION public.msit_prevent_immutable_mutation();

DROP TRIGGER IF EXISTS trg_immutable_rate_versions ON public.rate_versions;
CREATE TRIGGER trg_immutable_rate_versions
  BEFORE UPDATE OR DELETE ON public.rate_versions
  FOR EACH ROW EXECUTE FUNCTION public.msit_prevent_immutable_mutation();

DROP TRIGGER IF EXISTS trg_immutable_refund_records ON public.refund_records;
CREATE TRIGGER trg_immutable_refund_records
  BEFORE UPDATE OR DELETE ON public.refund_records
  FOR EACH ROW EXECUTE FUNCTION public.msit_prevent_immutable_mutation();

-- ============================================================================
-- 5. EXPLICIT FUNCTION EXECUTION PRIVILEGE HARDENING (REVOKE FROM PUBLIC AND anon)
-- ============================================================================

-- Internal helpers: not directly callable by anon or authenticated
REVOKE ALL ON FUNCTION public.msit_hydrate_order_json(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.msit_hydrate_subscription_json(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.msit_ensure_business(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.msit_payload_hash(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.msit_normalize_payment_reference(text, text) FROM PUBLIC, anon;

-- Auth role helpers
REVOKE ALL ON FUNCTION public.msit_is_founder() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.msit_is_founder_aal2() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.msit_is_founder() TO authenticated;
GRANT EXECUTE ON FUNCTION public.msit_is_founder_aal2() TO authenticated;

-- All business RPCs: explicitly revoke PUBLIC AND anon, grant ONLY to authenticated
REVOKE ALL ON FUNCTION public.rpc_create_order(jsonb, text, boolean, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_request_quote(jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_admin_offer_quote(uuid, bigint, text, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_accept_quote(uuid, boolean, text, integer, bigint, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_submit_payment(uuid, text, text, bigint, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_admin_verify_payment(uuid, bigint, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_admin_reject_payment(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_admin_refund_payment(uuid, bigint, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_admin_update_order_state(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_admin_publish_delivery(uuid, text, text, bigint, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_submit_delivery_feedback(uuid, uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_request_subscription_renewal(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_admin_activate_subscription(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_create_support_thread(text, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_reply_support_thread(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_admin_upsert_rate_draft(text, bigint, boolean, text, text, text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_admin_upsert_service_draft(text, text, text, text, text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_admin_save_content(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_admin_configure_payment_method(text, text, text, text, text, text, text, text, boolean, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_admin_toggle_payment_method(text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_get_order_payment_instructions(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_admin_apply_catalog_import(jsonb, text, text, boolean, boolean, uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.rpc_create_order(jsonb, text, boolean, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_request_quote(jsonb, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_offer_quote(uuid, bigint, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_accept_quote(uuid, boolean, text, integer, bigint, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_submit_payment(uuid, text, text, bigint, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_verify_payment(uuid, bigint, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_reject_payment(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_refund_payment(uuid, bigint, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_update_order_state(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_publish_delivery(uuid, text, text, bigint, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_submit_delivery_feedback(uuid, uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_request_subscription_renewal(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_activate_subscription(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_create_support_thread(text, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_reply_support_thread(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_upsert_rate_draft(text, bigint, boolean, text, text, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_upsert_service_draft(text, text, text, text, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_save_content(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_configure_payment_method(text, text, text, text, text, text, text, text, boolean, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_toggle_payment_method(text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_get_order_payment_instructions(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_apply_catalog_import(jsonb, text, text, boolean, boolean, uuid) TO authenticated;

-- ============================================================================
-- 6. HARDENED PRIVATE STORAGE POLICIES (CIO-013)
-- ============================================================================

DROP POLICY IF EXISTS storage_owner_insert ON storage.objects;
CREATE POLICY storage_owner_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'msit-private'
    AND position('..' IN name) = 0
    AND lower(name) !~ '\.(svg|html|htm|js|mjs|cjs|exe|sh|bat|php)$'
    AND (
      public.msit_is_founder_aal2()
      OR (
        (storage.foldername(name))[1] = 'owners'
        AND (storage.foldername(name))[2] = auth.uid()::text
        AND (
          (storage.foldername(name))[3] = 'assets'
          OR (
            (storage.foldername(name))[3] = 'orders'
            AND (storage.foldername(name))[5] = 'proofs'
          )
        )
      )
    )
  );

DROP POLICY IF EXISTS storage_owner_or_founder_read ON storage.objects;
CREATE POLICY storage_owner_or_founder_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'msit-private'
    AND position('..' IN name) = 0
    AND (
      public.msit_is_founder_aal2()
      OR (
        (storage.foldername(name))[1] = 'owners'
        AND (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  );

DROP POLICY IF EXISTS storage_owner_delete_own_orphan ON storage.objects;
CREATE POLICY storage_owner_delete_own_orphan ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'msit-private'
    AND position('..' IN name) = 0
    AND (
      public.msit_is_founder_aal2()
      OR (
        (storage.foldername(name))[1] = 'owners'
        AND (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  );
