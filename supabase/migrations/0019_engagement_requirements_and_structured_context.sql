-- 0019_engagement_requirements_and_structured_context.sql
-- Forward-only MED-04 release completion migration:
-- 1. Revoke direct execution on internal trigger function msit_sync_published_content_settings() from 0018.
-- 2. Persist canonical structured `commercial_context` JSONB on quotes and orders.
-- 3. Add persisted per-engagement onboarding table `public.engagement_requirements` with strict tenant
--    ownership & cross-tenant asset/product ownership enforcement, auto-provisioning from order scope,
--    and customer/founder RPCs (`rpc_submit_engagement_requirement`, `rpc_admin_review_engagement_requirement`).
-- 4. Update `msit_hydrate_order_json`, `rpc_request_quote`, `rpc_create_order`, and `rpc_accept_quote`
--    preserving all 0008 concurrency, advisory-lock idempotency, FOR SHARE, and anti-double-billing invariants.

-- ============================================================================
-- 1. DEFENSE-IN-DEPTH FUNCTION PRIVILEGE HARDENING (0018 follow-up)
-- ============================================================================

REVOKE ALL ON FUNCTION public.msit_sync_published_content_settings() FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 2. STRUCTURED COMMERCIAL CONTEXT ON QUOTES & ORDERS
-- ============================================================================

ALTER TABLE public.quotes
  ADD COLUMN IF NOT EXISTS commercial_context jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS commercial_context jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE OR REPLACE FUNCTION public.msit_sanitize_commercial_context(p_ctx jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_clean jsonb := COALESCE(p_ctx, '{}'::jsonb);
BEGIN
  IF jsonb_typeof(v_clean) <> 'object' THEN
    RAISE EXCEPTION 'VALIDATION: commercial_context must be a JSON object.';
  END IF;
  IF octet_length(v_clean::text) > 8192 THEN
    RAISE EXCEPTION 'VALIDATION: commercial_context exceeds 8 KB maximum size.';
  END IF;
  RETURN v_clean;
END;
$$;

REVOKE ALL ON FUNCTION public.msit_sanitize_commercial_context(jsonb) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 3. PERSISTED ENGAGEMENT REQUIREMENTS TABLE + OWNERSHIP GUARDRAILS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.engagement_requirements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  order_id uuid NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  quote_id uuid NULL REFERENCES public.quotes(id) ON DELETE CASCADE,
  requirement_key text NOT NULL CHECK (char_length(trim(requirement_key)) >= 2),
  category text NOT NULL CHECK (
    category IN (
      'PROFILE',
      'BRAND_LOGO',
      'PRODUCT_SKU',
      'DOMAIN_ACCESS',
      'COPY_DECK',
      'GOAL_BRIEF',
      'TRACKING_CONSENT',
      'CUSTOM'
    )
  ),
  title_en text NOT NULL,
  title_bn text NOT NULL,
  guidance_en text NOT NULL DEFAULT '',
  guidance_bn text NOT NULL DEFAULT '',
  required boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'REQUIRED' CHECK (
    status IN (
      'NOT_REQUIRED',
      'REQUIRED',
      'SUBMITTED',
      'REVIEW_PENDING',
      'APPROVED',
      'REJECTED',
      'COMPLETED',
      'BLOCKED'
    )
  ),
  linked_asset_id uuid NULL REFERENCES public.business_assets(id) ON DELETE SET NULL,
  linked_product_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  submission_note text NOT NULL DEFAULT '',
  review_note text NOT NULL DEFAULT '',
  submitted_at_utc timestamptz NULL,
  reviewed_at_utc timestamptz NULL,
  reviewed_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at_utc timestamptz NOT NULL DEFAULT now(),
  updated_at_utc timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_eng_req_parent CHECK (order_id IS NOT NULL OR quote_id IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_eng_req_order_key
  ON public.engagement_requirements (order_id, requirement_key)
  WHERE order_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_eng_req_quote_key
  ON public.engagement_requirements (quote_id, requirement_key)
  WHERE quote_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_eng_req_owner
  ON public.engagement_requirements (owner_id, updated_at_utc DESC);

ALTER TABLE public.engagement_requirements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS engagement_requirements_owner_or_founder_read ON public.engagement_requirements;
CREATE POLICY engagement_requirements_owner_or_founder_read ON public.engagement_requirements
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.msit_is_founder_aal2());

REVOKE ALL ON TABLE public.engagement_requirements FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.engagement_requirements FROM authenticated;
GRANT SELECT ON TABLE public.engagement_requirements TO authenticated;

-- Enforce cross-tenant isolation on linked_asset_id & linked_product_ids at DB level
CREATE OR REPLACE FUNCTION public.msit_guard_engagement_requirement_links()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_prod_id uuid;
BEGIN
  IF NEW.order_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.orders o WHERE o.id = NEW.order_id AND o.owner_id = NEW.owner_id
    ) THEN
      RAISE EXCEPTION 'FORBIDDEN: Engagement requirement owner mismatch with order.';
    END IF;
  END IF;

  IF NEW.quote_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.quotes q WHERE q.id = NEW.quote_id AND q.owner_id = NEW.owner_id
    ) THEN
      RAISE EXCEPTION 'FORBIDDEN: Engagement requirement owner mismatch with quote.';
    END IF;
  END IF;

  IF NEW.linked_asset_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.business_assets ba
      WHERE ba.id = NEW.linked_asset_id AND ba.owner_id = NEW.owner_id
    ) THEN
      RAISE EXCEPTION 'FORBIDDEN: Linked asset does not belong to requirement owner.';
    END IF;
  END IF;

  IF NEW.linked_product_ids IS NOT NULL AND array_length(NEW.linked_product_ids, 1) IS NOT NULL THEN
    FOREACH v_prod_id IN ARRAY NEW.linked_product_ids
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM public.business_products bp
        WHERE bp.id = v_prod_id AND bp.owner_id = NEW.owner_id
      ) THEN
        RAISE EXCEPTION 'FORBIDDEN: Linked product SKU % does not belong to requirement owner.', v_prod_id;
      END IF;
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.msit_guard_engagement_requirement_links() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_msit_guard_engagement_requirement_links ON public.engagement_requirements;
CREATE TRIGGER trg_msit_guard_engagement_requirement_links
  BEFORE INSERT OR UPDATE ON public.engagement_requirements
  FOR EACH ROW EXECUTE FUNCTION public.msit_guard_engagement_requirement_links();

-- Provision scoped onboarding requirements automatically per order scope & commercial context
CREATE OR REPLACE FUNCTION public.msit_provision_order_requirements(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_ord public.orders%ROWTYPE;
  v_scope_text text := '';
  v_biz public.businesses%ROWTYPE;
  v_profile_complete boolean := false;
BEGIN
  SELECT * INTO v_ord FROM public.orders WHERE id = p_order_id;
  IF NOT FOUND OR v_ord.state = 'CANCELLED' THEN
    RETURN;
  END IF;

  v_scope_text := upper(
    COALESCE(v_ord.lines::text, '') || ' ' ||
    COALESCE(v_ord.commercial_context::text, '') || ' ' ||
    COALESCE(v_ord.brief_summary, '')
  );

  SELECT * INTO v_biz FROM public.businesses WHERE owner_id = v_ord.owner_id;
  v_profile_complete := FOUND
    AND char_length(trim(COALESCE(v_biz.business_name, ''))) >= 2
    AND trim(COALESCE(v_biz.industry, '')) <> '';

  INSERT INTO public.engagement_requirements (
    owner_id, order_id, requirement_key, category,
    title_en, title_bn, guidance_en, guidance_bn,
    required, status, submission_note, submitted_at_utc
  ) VALUES (
    v_ord.owner_id,
    v_ord.id,
    'BUSINESS_PROFILE',
    'PROFILE',
    'Complete business profile and contact identity',
    'ব্যবসার প্রোফাইল ও যোগাযোগের তথ্য সম্পন্ন করুন',
    'Confirm official business name, industry, and primary contact channels in Business Profile.',
    'আপনার ব্যবসার নাম, খাত এবং প্রাথমিক যোগাযোগ মাধ্যম বিজনেস প্রোফাইলে সংরক্ষণ করুন।',
    true,
    CASE WHEN v_profile_complete THEN 'COMPLETED' ELSE 'REQUIRED' END,
    CASE WHEN v_profile_complete THEN 'Verified from saved business profile.' ELSE '' END,
    CASE WHEN v_profile_complete THEN now() ELSE NULL END
  ) ON CONFLICT (order_id, requirement_key) WHERE order_id IS NOT NULL DO NOTHING;

  IF v_scope_text ~ '(W03|K01|K02|LAUNCHSITE|STOREFRONT|COMMERCE)' THEN
    INSERT INTO public.engagement_requirements (
      owner_id, order_id, requirement_key, category,
      title_en, title_bn, guidance_en, guidance_bn, required, status
    ) VALUES
    (
      v_ord.owner_id, v_ord.id, 'STOREFRONT_BRAND_LOGO', 'BRAND_LOGO',
      'Upload and link brand logo / storefront visual mark',
      'স্টোরফ্রন্টের ব্র্যান্ড লোগো আপলোড ও সংযুক্ত করুন',
      'Upload your PNG/JPG/WEBP brand logo in Assets & SKUs and bind it to this order.',
      'Assets & SKUs-এ ব্র্যান্ড লোগো আপলোড করে এই অর্ডারের সাথে যুক্ত করুন।',
      true, 'REQUIRED'
    ),
    (
      v_ord.owner_id, v_ord.id, 'STOREFRONT_CATALOG_SKUS', 'PRODUCT_SKU',
      'Add and link starter product SKUs (up to 6 for LaunchSite)',
      'স্টার্টার পণ্যের তালিকা (সর্বোচ্চ ৬টি SKU) যুক্ত করুন',
      'Create product entries with BDT prices and attach them to unlock storefront build.',
      'BDT মূল্যসহ পণ্যের তথ্য যোগ করে এই অর্ডারে সংযুক্ত করুন।',
      true, 'REQUIRED'
    ),
    (
      v_ord.owner_id, v_ord.id, 'STOREFRONT_LAUNCH_BRIEF', 'GOAL_BRIEF',
      'Confirm storefront delivery areas, hero copy, and tone',
      'ডেলিভারি এলাকা ও স্টোরফ্রন্টের লক্ষ্য নিশ্চিত করুন',
      'Provide target customer geography, payment instructions copy preference, and launch notes.',
      'ক্রেতার এলাকা ও স্টোরফ্রন্ট কপি নির্দেশনা জমা দিন।',
      true, 'REQUIRED'
    )
    ON CONFLICT (order_id, requirement_key) WHERE order_id IS NOT NULL DO NOTHING;
  ELSIF v_scope_text ~ '(W01|W02|W04|P06|WEBSITE|LANDING|BOOKING)' THEN
    INSERT INTO public.engagement_requirements (
      owner_id, order_id, requirement_key, category,
      title_en, title_bn, guidance_en, guidance_bn, required, status
    ) VALUES
    (
      v_ord.owner_id, v_ord.id, 'WEB_BRAND_ASSETS', 'BRAND_LOGO',
      'Provide primary brand logo or reference visual',
      'মূল ব্র্যান্ড লোগো বা রেফারেন্স ফাইল জমা দিন',
      'Attach your logo or brand reference file for consistent typography and palette setup.',
      'সঠিক রঙ ও লোগো সেটআপের জন্য ব্র্যান্ড ফাইল সংযুক্ত করুন।',
      true, 'REQUIRED'
    ),
    (
      v_ord.owner_id, v_ord.id, 'WEB_COPY_GOAL_BRIEF', 'COPY_DECK',
      'Submit page sections copy outline and primary CTA goals',
      'পেজের সেকশন কপি ও মূল CTA লক্ষ্য জমা দিন',
      'Share headline direction, key offerings, and lead/booking call-to-action instructions.',
      'শিরোনাম, প্রধান সেবা এবং বুকিং/লিড ফর্মের নির্দেশনা দিন।',
      true, 'REQUIRED'
    )
    ON CONFLICT (order_id, requirement_key) WHERE order_id IS NOT NULL DO NOTHING;
  ELSIF v_scope_text ~ '(B0[1-6]|D0[1-4]|K08|K09|BRAND|LOGO|PITCH|DECK|SLIDE)' THEN
    INSERT INTO public.engagement_requirements (
      owner_id, order_id, requirement_key, category,
      title_en, title_bn, guidance_en, guidance_bn, required, status
    ) VALUES
    (
      v_ord.owner_id, v_ord.id, 'CREATIVE_SOURCE_ASSETS', 'BRAND_LOGO',
      'Upload source brand guidelines or visual references',
      'সোর্স ব্র্যান্ড গাইড বা ভিজ্যুয়াল রেফারেন্স আপলোড করুন',
      'Attach existing brand marks, mood references, or style preferences.',
      'বিদ্যমান লোগো, ফন্ট বা ভিজ্যুয়াল রেফারেন্স ফাইল সংযুক্ত করুন।',
      true, 'REQUIRED'
    ),
    (
      v_ord.owner_id, v_ord.id, 'CREATIVE_COPY_OUTLINE', 'COPY_DECK',
      'Provide structured deck or brand messaging notes',
      'ডেক বা ব্র্যান্ড বার্তার কাঠামো জমা দিন',
      'Summarize target audience, key slides/deliverables, and bilingual copy expectations.',
      'টার্গেট অডিয়েন্স ও মূল বার্তার বিস্তারিত দিন।',
      true, 'REQUIRED'
    )
    ON CONFLICT (order_id, requirement_key) WHERE order_id IS NOT NULL DO NOTHING;
  ELSIF v_scope_text ~ '(G0[1-6]|AD011|P0[1-5]|PIXEL|SEO|GROWTH|TRACKING)' THEN
    INSERT INTO public.engagement_requirements (
      owner_id, order_id, requirement_key, category,
      title_en, title_bn, guidance_en, guidance_bn, required, status
    ) VALUES
    (
      v_ord.owner_id, v_ord.id, 'GROWTH_TRACKING_ACCESS', 'TRACKING_CONSENT',
      'Confirm analytics/ad account domain ownership & campaign scope',
      'অ্যানালিটিক্স বা ডোমেইন অ্যাক্সেস ও ক্যাম্পেইন লক্ষ্য নিশ্চিত করুন',
      'Confirm domain property access plan, target KPIs, and compliance constraints (no secrets in notes).',
      'ডোমেইন যাচাই পদ্ধতি ও লক্ষ্যমাত্রা লিখুন (কোনো পাসওয়ার্ড বা গোপন কী লিখবেন না)।',
      true, 'REQUIRED'
    )
    ON CONFLICT (order_id, requirement_key) WHERE order_id IS NOT NULL DO NOTHING;
  ELSE
    INSERT INTO public.engagement_requirements (
      owner_id, order_id, requirement_key, category,
      title_en, title_bn, guidance_en, guidance_bn, required, status
    ) VALUES
    (
      v_ord.owner_id, v_ord.id, 'SCOPE_REQUIREMENTS_BRIEF', 'GOAL_BRIEF',
      'Confirm operational workflow scope & acceptance checklist',
      'কাজের পরিধি ও গ্রহণযোগ্যতা চেকলিস্ট নিশ্চিত করুন',
      'Document primary business users, workflow rules, and milestone acceptance criteria.',
      'মূল ব্যবহারকারী, কার্যপ্রণালী এবং মাইলফলক শর্তসমূহ নিশ্চিত করুন।',
      true, 'REQUIRED'
    ),
    (
      v_ord.owner_id, v_ord.id, 'OPTIONAL_SUPPORTING_FILES', 'CUSTOM',
      'Optional supporting specification or reference attachment',
      'ঐচ্ছিক সহায়ক ডকুমেন্ট বা রেফারেন্স ফাইল',
      'Optional: link any supporting PDF brief or screenshot from your private asset vault.',
      'ঐচ্ছিক: প্রয়োজনে অতিরিক্ত ডকুমেন্ট বা স্ক্রিনশট সংযুক্ত করুন।',
      false, 'NOT_REQUIRED'
    )
    ON CONFLICT (order_id, requirement_key) WHERE order_id IS NOT NULL DO NOTHING;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.msit_provision_order_requirements(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.msit_trg_provision_order_requirements()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  PERFORM public.msit_provision_order_requirements(NEW.id);
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.msit_trg_provision_order_requirements() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_msit_provision_order_requirements ON public.orders;
CREATE TRIGGER trg_msit_provision_order_requirements
  AFTER INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.msit_trg_provision_order_requirements();

-- Idempotent backfill for existing non-cancelled orders created prior to 0019
DO $$
DECLARE
  v_ord_id uuid;
BEGIN
  FOR v_ord_id IN SELECT id FROM public.orders WHERE state <> 'CANCELLED'
  LOOP
    PERFORM public.msit_provision_order_requirements(v_ord_id);
  END LOOP;
END $$;

-- ============================================================================
-- 4. ENGAGEMENT REQUIREMENT SUBMISSION & FOUNDER REVIEW RPCs
-- ============================================================================

CREATE OR REPLACE FUNCTION public.rpc_submit_engagement_requirement(
  p_requirement_id uuid,
  p_submission_note text DEFAULT '',
  p_linked_asset_id uuid DEFAULT NULL,
  p_linked_product_ids uuid[] DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_req public.engagement_requirements%ROWTYPE;
  v_ord public.orders%ROWTYPE;
  v_clean_note text := trim(COALESCE(p_submission_note, ''));
  v_next_products uuid[];
  v_prod_id uuid;
  v_next_status text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED: Sign in required.';
  END IF;

  SELECT * INTO v_req FROM public.engagement_requirements WHERE id = p_requirement_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Engagement requirement not found.';
  END IF;
  IF v_req.owner_id <> v_uid THEN
    RAISE EXCEPTION 'FORBIDDEN: Cannot modify another tenant requirement.';
  END IF;

  IF v_req.order_id IS NOT NULL THEN
    SELECT * INTO v_ord FROM public.orders WHERE id = v_req.order_id;
    IF FOUND AND v_ord.state IN ('CANCELLED', 'COMPLETED') THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: Requirements for % order cannot be edited.', v_ord.state;
    END IF;
  END IF;

  IF p_linked_asset_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.business_assets ba WHERE ba.id = p_linked_asset_id AND ba.owner_id = v_uid
    ) THEN
      RAISE EXCEPTION 'FORBIDDEN: Linked asset does not belong to current account.';
    END IF;
  END IF;

  v_next_products := COALESCE(p_linked_product_ids, ARRAY[]::uuid[]);
  IF array_length(v_next_products, 1) IS NOT NULL THEN
    IF array_length(v_next_products, 1) > 25 THEN
      RAISE EXCEPTION 'VALIDATION: Too many product SKUs linked (max 25).';
    END IF;
    FOREACH v_prod_id IN ARRAY v_next_products
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM public.business_products bp WHERE bp.id = v_prod_id AND bp.owner_id = v_uid
      ) THEN
        RAISE EXCEPTION 'FORBIDDEN: Linked product SKU % does not belong to current account.', v_prod_id;
      END IF;
    END LOOP;
  END IF;

  IF char_length(v_clean_note) < 3
     AND p_linked_asset_id IS NULL
     AND COALESCE(array_length(v_next_products, 1), 0) = 0 THEN
    RAISE EXCEPTION 'VALIDATION: Provide a submission note (min 3 chars) or attach an asset/SKU.';
  END IF;

  v_next_status := CASE
    WHEN v_req.required THEN 'REVIEW_PENDING'
    ELSE 'SUBMITTED'
  END;

  UPDATE public.engagement_requirements
  SET status = v_next_status,
      linked_asset_id = p_linked_asset_id,
      linked_product_ids = v_next_products,
      submission_note = v_clean_note,
      submitted_at_utc = now(),
      updated_at_utc = now()
  WHERE id = p_requirement_id
  RETURNING * INTO v_req;

  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (
    v_uid,
    'CUSTOMER',
    'ENGAGEMENT_REQUIREMENT_SUBMITTED',
    'ENGAGEMENT_REQUIREMENT',
    v_req.id::text,
    'Submitted onboarding requirement ' || v_req.requirement_key || ' (' || v_req.status || ')'
  );

  RETURN to_jsonb(v_req);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_review_engagement_requirement(
  p_requirement_id uuid,
  p_decision text,
  p_review_note text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_req public.engagement_requirements%ROWTYPE;
  v_clean_note text := trim(COALESCE(p_review_note, ''));
BEGIN
  IF NOT public.msit_is_founder_aal2() THEN
    RAISE EXCEPTION 'FORBIDDEN: Founder AAL2 MFA required.';
  END IF;

  IF p_decision NOT IN ('APPROVED', 'COMPLETED', 'REJECTED', 'BLOCKED') THEN
    RAISE EXCEPTION 'VALIDATION: Invalid requirement review decision %.', COALESCE(p_decision, 'null');
  END IF;

  IF p_decision IN ('REJECTED', 'BLOCKED') AND char_length(v_clean_note) < 5 THEN
    RAISE EXCEPTION 'VALIDATION: Rejection/blocker note requires at least 5 characters.';
  END IF;

  SELECT * INTO v_req FROM public.engagement_requirements WHERE id = p_requirement_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Engagement requirement not found.';
  END IF;

  UPDATE public.engagement_requirements
  SET status = p_decision,
      review_note = v_clean_note,
      reviewed_at_utc = now(),
      reviewed_by = v_uid,
      updated_at_utc = now()
  WHERE id = p_requirement_id
  RETURNING * INTO v_req;

  IF v_req.order_id IS NOT NULL THEN
    INSERT INTO public.notifications (
      recipient_id, event_id, type, title_en, title_bn, body_en, body_bn, target_route
    ) VALUES (
      v_req.owner_id,
      v_req.id::text || '-' || p_decision || '-' || extract(epoch FROM now())::bigint::text,
      'ORDER',
      CASE
        WHEN p_decision IN ('APPROVED', 'COMPLETED') THEN 'Onboarding Input Approved — ' || v_req.title_en
        ELSE 'Action Needed on Onboarding Input — ' || v_req.title_en
      END,
      CASE
        WHEN p_decision IN ('APPROVED', 'COMPLETED') THEN 'অনবোর্ডিং তথ্য অনুমোদিত — ' || v_req.title_bn
        ELSE 'অনবোর্ডিং তথ্যে সংশোধন প্রয়োজন — ' || v_req.title_bn
      END,
      CASE
        WHEN v_clean_note <> '' THEN v_clean_note
        ELSE 'Status updated to ' || p_decision || '.'
      END,
      CASE
        WHEN v_clean_note <> '' THEN v_clean_note
        ELSE 'বর্তমান অবস্থা: ' || p_decision
      END,
      '/app/orders/' || v_req.order_id::text
    ) ON CONFLICT (recipient_id, event_id, type) DO NOTHING;
  END IF;

  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (
    v_uid,
    'FOUNDER_ADMIN',
    'ENGAGEMENT_REQUIREMENT_' || p_decision,
    'ENGAGEMENT_REQUIREMENT',
    v_req.id::text,
    'Reviewed ' || v_req.requirement_key || ' -> ' || p_decision ||
    CASE WHEN v_clean_note <> '' THEN ' (' || v_clean_note || ')' ELSE '' END
  );

  RETURN to_jsonb(v_req);
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_submit_engagement_requirement(uuid, text, uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_submit_engagement_requirement(uuid, text, uuid, uuid[]) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_admin_review_engagement_requirement(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_review_engagement_requirement(uuid, text, text) TO authenticated;

-- ============================================================================
-- 5. HYDRATION & QUOTE/ORDER RPC UPGRADES (STRUCTURED CONTEXT + REQUIREMENTS)
-- ============================================================================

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
    'overpayment_minor', o.overpayment_minor,
    'refunded_total_minor', COALESCE((
      SELECT SUM(le.amount_minor)::bigint
      FROM public.verified_ledger_entries le
      WHERE le.order_id = o.id AND le.entry_type = 'DEBIT_REFUND'
    ), 0),
    'policy_version', o.policy_version,
    'policy_accepted_at_utc', o.policy_accepted_at_utc,
    'brief_summary', o.brief_summary,
    'commercial_context', COALESCE(o.commercial_context, '{}'::jsonb),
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
    ), '[]'::jsonb),
    'requirements', COALESCE((
      SELECT jsonb_agg(to_jsonb(r) ORDER BY r.required DESC, r.created_at_utc ASC)
      FROM public.engagement_requirements r WHERE r.order_id = o.id
    ), '[]'::jsonb)
  )
  FROM public.orders o
  WHERE o.id = p_order_id;
$$;

REVOKE ALL ON FUNCTION public.msit_hydrate_order_json(uuid) FROM PUBLIC, anon, authenticated;

DROP FUNCTION IF EXISTS public.rpc_request_quote(jsonb, text);
CREATE OR REPLACE FUNCTION public.rpc_request_quote(
  p_items jsonb,
  p_brief_notes text,
  p_commercial_context jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_biz text;
  v_ctx jsonb;
  v_quote public.quotes%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED: Sign in required.'; END IF;
  IF char_length(trim(COALESCE(p_brief_notes, ''))) < 5 THEN
    RAISE EXCEPTION 'VALIDATION: Quote brief must be at least 5 characters.';
  END IF;
  v_ctx := public.msit_sanitize_commercial_context(p_commercial_context);
  v_biz := public.msit_ensure_business(v_uid);

  INSERT INTO public.quotes (
    quote_code, owner_id, business_name, state, items, brief_notes, commercial_context, expires_at_utc, is_demo
  )
  VALUES (
    'QT-' || to_char(now(), 'YYYY') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 5)),
    v_uid, v_biz, 'REQUESTED', COALESCE(p_items, '[]'::jsonb), trim(p_brief_notes), v_ctx, now() + interval '14 days', false
  )
  RETURNING * INTO v_quote;

  RETURN to_jsonb(v_quote);
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_request_quote(jsonb, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_request_quote(jsonb, text, jsonb) TO authenticated;

-- Upgrade rpc_create_order to persist structured commercial_context alongside p_items
DROP FUNCTION IF EXISTS public.rpc_create_order(jsonb, text, boolean, text, text);
CREATE OR REPLACE FUNCTION public.rpc_create_order(
  p_items jsonb,
  p_brief_summary text,
  p_policy_accepted boolean,
  p_policy_version text,
  p_idempotency_key text DEFAULT NULL,
  p_commercial_context jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clean_ctx jsonb;
  v_payload_hash text;
  v_cached jsonb;
  v_active_policy text;
  v_biz_name text;
  v_item jsonb;
  v_rate public.rate_options%ROWTYPE;
  v_svc public.service_families%ROWTYPE;
  v_addon jsonb;
  v_addon_row public.rate_options%ROWTYPE;
  v_qty_text text;
  v_qty integer;
  v_billable integer;
  v_unit_minor bigint;
  v_line_total bigint;
  v_one_time_total bigint := 0;
  v_monthly_total bigint := 0;
  v_lines jsonb := '[]'::jsonb;
  v_total_line_count integer := 0;
  v_seen_rates text[] := ARRAY[]::text[];
  v_seen_canonicals text[] := ARRAY[]::text[];
  v_seen_scope_keys text[] := ARRAY[]::text[];
  v_seen_addons text[];
  v_has_launchsite boolean := false;
  v_solution_comp_ids text[] := ARRAY[]::text[];
  v_solution_comp_canonicals text[] := ARRAY[]::text[];
  v_this_sol_comps text[];
  v_comp_id text;
  v_comp_canonical text;
  v_canonical_id text;
  v_requested_rate_ids text[] := ARRAY[]::text[];
  v_order_id uuid;
  v_order_code text;
  v_total_payable bigint;
  v_response jsonb;
  v_safe_max_minor constant bigint := 100000000000;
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

  v_clean_ctx := public.msit_sanitize_commercial_context(p_commercial_context);

  v_payload_hash := public.msit_payload_hash(jsonb_build_object(
    'items', p_items,
    'brief_summary', trim(p_brief_summary),
    'policy_accepted', p_policy_accepted,
    'policy_version', p_policy_version,
    'commercial_context', v_clean_ctx
  ));
  v_cached := public.msit_acquire_idempotency(v_uid, 'CREATE_ORDER', p_idempotency_key, v_payload_hash);
  IF v_cached IS NOT NULL THEN
    RETURN v_cached;
  END IF;

  SELECT universal_policy_version INTO v_active_policy FROM public.content_settings WHERE id = 1;
  IF v_active_policy IS NULL OR p_policy_version IS DISTINCT FROM v_active_policy THEN
    RAISE EXCEPTION 'PRICE_CHANGED: Active policy version mismatch.';
  END IF;

  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'VALIDATION: Cart cannot be empty.';
  END IF;
  IF jsonb_array_length(p_items) > 25 THEN
    RAISE EXCEPTION 'VALIDATION: Cart exceeds maximum limit of 25 items.';
  END IF;

  v_biz_name := public.msit_ensure_business(v_uid);

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    IF (v_item ->> 'rate_id') IS NOT NULL THEN
      v_requested_rate_ids := array_append(v_requested_rate_ids, v_item ->> 'rate_id');
    END IF;
    IF v_item ? 'addons' AND jsonb_typeof(v_item -> 'addons') = 'array' THEN
      IF jsonb_array_length(v_item -> 'addons') > 25 THEN
        RAISE EXCEPTION 'VALIDATION: Item % exceeds maximum limit of 25 add-ons.', COALESCE(v_item ->> 'rate_id', 'unknown');
      END IF;
      FOR v_addon IN SELECT * FROM jsonb_array_elements(v_item -> 'addons')
      LOOP
        IF (v_addon ->> 'addon_id') IS NOT NULL THEN
          v_requested_rate_ids := array_append(v_requested_rate_ids, v_addon ->> 'addon_id');
        END IF;
      END LOOP;
    END IF;
  END LOOP;

  IF array_length(v_requested_rate_ids, 1) > 0 THEN
    PERFORM 1
    FROM public.rate_options
    WHERE id = ANY(v_requested_rate_ids)
    ORDER BY id ASC
    FOR SHARE;
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    IF (v_item ->> 'rate_id') IS NOT NULL THEN
      SELECT array_agg(sc.component_rate_id) INTO v_this_sol_comps
      FROM public.solution_components sc
      WHERE sc.solution_id = (v_item ->> 'rate_id');

      IF v_this_sol_comps IS NOT NULL THEN
        FOREACH v_comp_id IN ARRAY v_this_sol_comps
        LOOP
          SELECT COALESCE(ro.alias_of, ro.id) INTO v_comp_canonical
          FROM public.rate_options ro WHERE ro.id = v_comp_id;
          v_comp_canonical := COALESCE(v_comp_canonical, v_comp_id);

          IF v_comp_id = ANY(v_solution_comp_ids) OR v_comp_canonical = ANY(v_solution_comp_canonicals) THEN
            RAISE EXCEPTION 'CONFLICT: Selected signature solutions overlap on component %.', v_comp_id;
          END IF;

          v_solution_comp_ids := array_append(v_solution_comp_ids, v_comp_id);
          v_solution_comp_canonicals := array_append(v_solution_comp_canonicals, v_comp_canonical);
        END LOOP;
      END IF;
    END IF;
  END LOOP;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    IF COALESCE((v_item ->> 'discount_percent')::numeric, 0) <> 0
       OR COALESCE((v_item ->> 'external_cost_minor')::numeric, 0) <> 0
       OR COALESCE((v_item ->> 'tax_minor')::numeric, 0) <> 0 THEN
      RAISE EXCEPTION 'VALIDATION: Client-supplied discount, tax, or external cost overrides are not allowed.';
    END IF;

    SELECT * INTO v_rate FROM public.rate_options WHERE id = (v_item ->> 'rate_id');
    IF NOT FOUND THEN
      RAISE EXCEPTION 'NOT_FOUND: Rate % does not exist.', COALESCE(v_item ->> 'rate_id', 'unknown');
    END IF;
    IF v_rate.kind = 'ADDON' THEN
      RAISE EXCEPTION 'VALIDATION: Add-on % must be attached to a compatible parent service.', v_rate.id;
    END IF;

    IF v_rate.id = ANY(v_seen_rates) THEN
      RAISE EXCEPTION 'CONFLICT: Duplicate rate_id % in cart.', v_rate.id;
    END IF;
    v_seen_rates := array_append(v_seen_rates, v_rate.id);

    IF v_rate.id IN ('K01', 'W03-LAUNCHSITE') OR COALESCE(v_rate.alias_of, '') IN ('K01', 'W03-LAUNCHSITE') THEN
      IF v_has_launchsite THEN
        RAISE EXCEPTION 'CONFLICT: K01 (LaunchSite) and W03-LAUNCHSITE cannot be billed together.';
      END IF;
      v_has_launchsite := true;
    END IF;

    v_canonical_id := COALESCE(NULLIF(trim(COALESCE(v_rate.alias_of, '')), ''), v_rate.id);
    IF v_canonical_id = ANY(v_seen_canonicals) THEN
      RAISE EXCEPTION 'CONFLICT: Rate % duplicates canonical scope % already present in cart.', v_rate.id, v_canonical_id;
    END IF;
    v_seen_canonicals := array_append(v_seen_canonicals, v_canonical_id);

    IF v_rate.kind <> 'SOLUTION' AND (v_rate.id = ANY(v_solution_comp_ids) OR v_canonical_id = ANY(v_solution_comp_canonicals)) THEN
      RAISE EXCEPTION 'CONFLICT: Rate % is already included inside a selected signature solution.', v_rate.id;
    END IF;

    IF NULLIF(trim(COALESCE(v_item ->> 'scope_key', '')), '') IS NOT NULL THEN
      IF trim(v_item ->> 'scope_key') = ANY(v_seen_scope_keys) THEN
        RAISE EXCEPTION 'CONFLICT: Duplicate scope key % cannot be billed twice.', trim(v_item ->> 'scope_key');
      END IF;
      v_seen_scope_keys := array_append(v_seen_scope_keys, trim(v_item ->> 'scope_key'));
    END IF;

    IF v_rate.parent_id <> COALESCE(v_item ->> 'parent_id', '') THEN
      RAISE EXCEPTION 'VALIDATION: Parent mismatch for rate %.', v_rate.id;
    END IF;

    IF v_rate.kind = 'CORE' THEN
      SELECT * INTO v_svc FROM public.service_families WHERE id = v_rate.parent_id;
      IF NOT FOUND OR v_svc.availability <> 'ACTIVE' OR v_svc.publication <> 'PUBLISHED' THEN
        RAISE EXCEPTION 'RATE_NOT_APPROVED: Parent service % is not active and published for checkout.', v_rate.parent_id;
      END IF;
    END IF;

    IF v_rate.active IS DISTINCT FROM true OR v_rate.source_release_status <> 'APPROVED' OR v_rate.price_minor IS NULL THEN
      RAISE EXCEPTION 'RATE_NOT_APPROVED: Rate % is not approved for instant checkout.', v_rate.id;
    END IF;
    IF v_rate.mode NOT IN ('fixed', 'unit', 'hourly') THEN
      RAISE EXCEPTION 'RATE_NOT_APPROVED: Rate mode % requires quote workflow.', v_rate.mode;
    END IF;
    IF (v_item ->> 'snapshot_price_version') IS DISTINCT FROM v_rate.price_version
       OR (v_item ->> 'snapshot_unit_price_minor') IS NULL
       OR (v_item ->> 'snapshot_unit_price_minor') !~ '^\d+$'
       OR (v_item ->> 'snapshot_unit_price_minor')::bigint IS DISTINCT FROM v_rate.price_minor THEN
      RAISE EXCEPTION 'PRICE_CHANGED: Snapshot mismatch for %.', v_rate.id;
    END IF;

    v_qty_text := v_item ->> 'requested_qty';
    IF v_qty_text IS NULL OR v_qty_text !~ '^[1-9][0-9]*$' THEN
      RAISE EXCEPTION 'VALIDATION: Invalid requested_qty for %; must be a positive integer.', v_rate.id;
    END IF;
    v_qty := v_qty_text::integer;
    IF v_qty < 1 OR v_qty > 10000 THEN
      RAISE EXCEPTION 'VALIDATION: requested_qty for % must be between 1 and 10000.', v_rate.id;
    END IF;

    v_billable := GREATEST(0, v_qty - COALESCE(v_rate.included_qty, 0));
    v_unit_minor := v_rate.price_minor;
    IF v_unit_minor < 0 OR (v_billable > 0 AND v_unit_minor > (v_safe_max_minor / v_billable)) THEN
      RAISE EXCEPTION 'VALIDATION: Price calculation overflow for %.', v_rate.id;
    END IF;
    v_line_total := v_unit_minor * v_billable;

    IF v_rate.is_recurring OR v_rate.billing_period = 'month' THEN
      IF v_monthly_total > v_safe_max_minor - v_line_total THEN
        RAISE EXCEPTION 'VALIDATION: Cumulative recurring total exceeds safe commercial limit.';
      END IF;
      v_monthly_total := v_monthly_total + v_line_total;
    ELSE
      IF v_one_time_total > v_safe_max_minor - v_line_total THEN
        RAISE EXCEPTION 'VALIDATION: Cumulative one-time total exceeds safe commercial limit.';
      END IF;
      v_one_time_total := v_one_time_total + v_line_total;
    END IF;

    v_total_line_count := v_total_line_count + 1;
    IF v_total_line_count > 100 THEN
      RAISE EXCEPTION 'VALIDATION: Order exceeds maximum of 100 total commercial lines.';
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
      'is_recurring', (v_rate.is_recurring OR v_rate.billing_period = 'month'),
      'instant_checkout_eligible', true,
      'requires_quote', false,
      'price_version', v_rate.price_version,
      'stale_price_detected', false,
      'warnings', '[]'::jsonb
    ));

    v_seen_addons := ARRAY[]::text[];
    IF v_item ? 'addons' AND jsonb_typeof(v_item -> 'addons') = 'array' THEN
      FOR v_addon IN SELECT * FROM jsonb_array_elements(v_item -> 'addons')
      LOOP
        SELECT * INTO v_addon_row FROM public.rate_options WHERE id = (v_addon ->> 'addon_id') AND kind = 'ADDON';
        IF NOT FOUND THEN
          RAISE EXCEPTION 'NOT_FOUND: Add-on % does not exist.', COALESCE(v_addon ->> 'addon_id', 'unknown');
        END IF;
        IF v_addon_row.id = ANY(v_seen_addons) THEN
          RAISE EXCEPTION 'CONFLICT: Duplicate add-on % on item %.', v_addon_row.id, v_rate.id;
        END IF;
        v_seen_addons := array_append(v_seen_addons, v_addon_row.id);

        IF v_addon_row.id = ANY(v_solution_comp_ids)
           OR COALESCE(NULLIF(trim(COALESCE(v_addon_row.alias_of, '')), ''), v_addon_row.id) = ANY(v_solution_comp_canonicals) THEN
          RAISE EXCEPTION 'CONFLICT: Add-on % is already included inside a selected signature solution.', v_addon_row.id;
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
        IF v_addon_row.mode NOT IN ('fixed', 'unit', 'hourly') THEN
          RAISE EXCEPTION 'RATE_NOT_APPROVED: Add-on mode % requires quote workflow.', v_addon_row.mode;
        END IF;

        IF (v_addon ->> 'snapshot_price_version') IS DISTINCT FROM v_addon_row.price_version
           OR (v_addon ->> 'snapshot_unit_price_minor') IS NULL
           OR (v_addon ->> 'snapshot_unit_price_minor') !~ '^\d+$'
           OR (v_addon ->> 'snapshot_unit_price_minor')::bigint IS DISTINCT FROM v_addon_row.price_minor THEN
          RAISE EXCEPTION 'PRICE_CHANGED: Snapshot mismatch for add-on %.', v_addon_row.id;
        END IF;

        v_qty_text := v_addon ->> 'requested_qty';
        IF v_qty_text IS NULL OR v_qty_text !~ '^[1-9][0-9]*$' THEN
          RAISE EXCEPTION 'VALIDATION: Invalid requested_qty for add-on %.', v_addon_row.id;
        END IF;
        v_qty := v_qty_text::integer;
        IF v_qty < 1 OR v_qty > 1000 THEN
          RAISE EXCEPTION 'VALIDATION: requested_qty for add-on % must be between 1 and 1000.', v_addon_row.id;
        END IF;

        v_billable := GREATEST(0, v_qty - COALESCE(v_addon_row.included_qty, 0));
        IF v_addon_row.price_minor < 0 OR (v_billable > 0 AND v_addon_row.price_minor > (v_safe_max_minor / v_billable)) THEN
          RAISE EXCEPTION 'VALIDATION: Price calculation overflow for add-on %.', v_addon_row.id;
        END IF;
        v_line_total := v_addon_row.price_minor * v_billable;

        IF v_addon_row.is_recurring OR v_addon_row.billing_period = 'month' THEN
          IF v_monthly_total > v_safe_max_minor - v_line_total THEN
            RAISE EXCEPTION 'VALIDATION: Cumulative recurring total exceeds safe commercial limit.';
          END IF;
          v_monthly_total := v_monthly_total + v_line_total;
        ELSE
          IF v_one_time_total > v_safe_max_minor - v_line_total THEN
            RAISE EXCEPTION 'VALIDATION: Cumulative one-time total exceeds safe commercial limit.';
          END IF;
          v_one_time_total := v_one_time_total + v_line_total;
        END IF;

        v_total_line_count := v_total_line_count + 1;
        IF v_total_line_count > 100 THEN
          RAISE EXCEPTION 'VALIDATION: Order exceeds maximum of 100 total commercial lines.';
        END IF;

        v_lines := v_lines || jsonb_build_array(jsonb_build_object(
          'rate_id', v_addon_row.id,
          'name_en', '+ ' || v_addon_row.name_en,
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
          'is_recurring', (v_addon_row.is_recurring OR v_addon_row.billing_period = 'month'),
          'instant_checkout_eligible', true,
          'requires_quote', false,
          'price_version', v_addon_row.price_version,
          'stale_price_detected', false,
          'warnings', '[]'::jsonb
        ));
      END LOOP;
    END IF;
  END LOOP;

  IF v_one_time_total > v_safe_max_minor - v_monthly_total THEN
    RAISE EXCEPTION 'VALIDATION: Total payable exceeds safe commercial limit.';
  END IF;
  v_total_payable := v_one_time_total + v_monthly_total;
  IF v_total_payable <= 0 THEN
    RAISE EXCEPTION 'VALIDATION: Payable order total must exceed zero.';
  END IF;

  v_order_code := 'MSIT-' || to_char(now(), 'YYYY') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO public.orders (
    order_code, owner_id, business_name, state, lines,
    one_time_total_minor, recurring_monthly_total_minor, total_payable_minor,
    verified_paid_minor, balance_due_minor, overpayment_minor, policy_version, policy_accepted_at_utc,
    brief_summary, commercial_context, is_demo, idempotency_key
  )
  VALUES (
    v_order_code, v_uid, v_biz_name, 'AWAITING_PAYMENT', v_lines,
    v_one_time_total, v_monthly_total, v_total_payable,
    0, v_total_payable, 0, p_policy_version, now(),
    trim(p_brief_summary), v_clean_ctx, false, NULLIF(trim(COALESCE(p_idempotency_key, '')), '')
  )
  RETURNING id INTO v_order_id;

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

  v_response := public.msit_hydrate_order_json(v_order_id);
  PERFORM public.msit_store_idempotency(v_uid, 'CREATE_ORDER', p_idempotency_key, v_payload_hash, v_response);
  RETURN v_response;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_create_order(jsonb, text, boolean, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_create_order(jsonb, text, boolean, text, text, jsonb) TO authenticated;

-- Upgrade rpc_accept_quote to preserve quote commercial_context -> order.commercial_context
CREATE OR REPLACE FUNCTION public.rpc_accept_quote(
  p_quote_id uuid,
  p_policy_accepted boolean,
  p_policy_version text,
  p_expected_offer_version integer DEFAULT NULL,
  p_expected_amount_minor bigint DEFAULT NULL,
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
  v_quote public.quotes%ROWTYPE;
  v_active_policy text;
  v_order_id uuid;
  v_order_code text;
  v_lines jsonb;
  v_response jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED: Sign in required.'; END IF;
  IF p_policy_accepted IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'VALIDATION: Explicit policy consent is required to accept a quote.';
  END IF;

  v_payload_hash := public.msit_payload_hash(jsonb_build_object(
    'quote_id', p_quote_id,
    'policy_accepted', p_policy_accepted,
    'policy_version', p_policy_version,
    'expected_offer_version', p_expected_offer_version,
    'expected_amount_minor', p_expected_amount_minor
  ));
  v_cached := public.msit_acquire_idempotency(v_uid, 'ACCEPT_QUOTE', p_idempotency_key, v_payload_hash);
  IF v_cached IS NOT NULL THEN
    RETURN v_cached;
  END IF;

  SELECT universal_policy_version INTO v_active_policy FROM public.content_settings WHERE id = 1;
  IF v_active_policy IS NULL OR p_policy_version IS DISTINCT FROM v_active_policy THEN
    RAISE EXCEPTION 'PRICE_CHANGED: Active policy version mismatch.';
  END IF;

  SELECT * INTO v_quote FROM public.quotes WHERE id = p_quote_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Quote not found.'; END IF;
  IF v_quote.owner_id <> v_uid THEN RAISE EXCEPTION 'FORBIDDEN: Cannot accept another tenant quote.'; END IF;
  IF v_quote.state <> 'OFFERED' OR v_quote.offered_amount_minor IS NULL THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Quote is not in OFFERED state.';
  END IF;
  IF v_quote.expires_at_utc <= now() THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Quote offer expired on %.', v_quote.expires_at_utc;
  END IF;
  IF p_expected_offer_version IS NOT NULL AND p_expected_offer_version <> v_quote.offer_version THEN
    RAISE EXCEPTION 'PRICE_CHANGED: Quote offer version changed; refresh before accepting.';
  END IF;
  IF p_expected_amount_minor IS NOT NULL AND p_expected_amount_minor <> v_quote.offered_amount_minor THEN
    RAISE EXCEPTION 'PRICE_CHANGED: Quote offered amount changed; refresh before accepting.';
  END IF;

  v_order_code := 'MSIT-' || to_char(now(), 'YYYY') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  v_lines := jsonb_build_array(jsonb_build_object(
    'rate_id', v_quote.quote_code,
    'name_en', 'Accepted Custom Quote (v' || v_quote.offer_version::text || ')',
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
    'price_version', 'quote-v' || v_quote.offer_version::text,
    'stale_price_detected', false,
    'warnings', '[]'::jsonb
  ));

  INSERT INTO public.orders (
    order_code, owner_id, business_name, state, lines,
    one_time_total_minor, recurring_monthly_total_minor, total_payable_minor,
    verified_paid_minor, balance_due_minor, overpayment_minor, policy_version, policy_accepted_at_utc,
    brief_summary, commercial_context, is_demo, idempotency_key
  ) VALUES (
    v_order_code, v_uid, v_quote.business_name, 'AWAITING_PAYMENT', v_lines,
    v_quote.offered_amount_minor, 0, v_quote.offered_amount_minor,
    0, v_quote.offered_amount_minor, 0, p_policy_version, now(),
    v_quote.brief_notes, COALESCE(v_quote.commercial_context, '{}'::jsonb), false,
    COALESCE(NULLIF(trim(COALESCE(p_idempotency_key, '')), ''), 'qt-' || v_quote.id::text)
  )
  RETURNING id INTO v_order_id;

  INSERT INTO public.order_lines (
    order_id, rate_id, name_en, mode, unit, requested_qty,
    included_qty, billable_qty, unit_price_minor, line_total_minor, price_version
  ) VALUES (
    v_order_id, v_quote.quote_code, 'Accepted Custom Quote (v' || v_quote.offer_version::text || ')',
    'quote', 'project', 1, 0, 1, v_quote.offered_amount_minor, v_quote.offered_amount_minor,
    'quote-v' || v_quote.offer_version::text
  );

  UPDATE public.quotes
  SET state = 'ACCEPTED',
      policy_version = p_policy_version,
      policy_accepted_at_utc = now(),
      accepted_order_id = v_order_id,
      accepted_snapshot_json = jsonb_build_object(
        'offer_version', v_quote.offer_version,
        'offered_amount_minor', v_quote.offered_amount_minor,
        'offer_notes', COALESCE(v_quote.offer_notes, ''),
        'items', v_quote.items,
        'commercial_context', COALESCE(v_quote.commercial_context, '{}'::jsonb),
        'policy_version', p_policy_version,
        'accepted_at_utc', now()
      )
  WHERE id = p_quote_id;

  INSERT INTO public.order_events (order_id, from_state, to_state, actor_role, reason)
  VALUES (v_order_id, NULL, 'AWAITING_PAYMENT', 'CUSTOMER', 'Accepted founder quote ' || v_quote.quote_code || ' (v' || v_quote.offer_version::text || ')');

  INSERT INTO public.audit_events (actor_id, actor_role, action, entity_type, entity_id, summary)
  VALUES (v_uid, 'CUSTOMER', 'QUOTE_ACCEPTED', 'QUOTE', v_quote.id::text, 'Accepted ' || v_quote.quote_code || ' -> ' || v_order_code);

  v_response := public.msit_hydrate_order_json(v_order_id);
  PERFORM public.msit_store_idempotency(v_uid, 'ACCEPT_QUOTE', p_idempotency_key, v_payload_hash, v_response);
  RETURN v_response;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_accept_quote(uuid, boolean, text, integer, bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_accept_quote(uuid, boolean, text, integer, bigint, text) TO authenticated;
