-- 0021_canonical_commercial_context_and_k02_requirements.sql
-- Forward-only MED-06 security, schema-hardening & canonical commercial integrity migration:
-- 1. Fix missing SET search_path across all remaining functions (Supabase Security Advisor).
-- 2. Harden public.msit_sanitize_commercial_context(jsonb) as STABLE SECURITY DEFINER with
--    strict allowlisted keys, canonical catalog existence checks, enum checks, and key stripping.
-- 3. Replace regex/brief-text heuristic in public.msit_provision_order_requirements(uuid) with
--    authoritative DB-driven derivation from orders.lines, accepted quotes.items,
--    solution_components, and rate_options (fixing K02 creative/docs scope vs storefront SKUs
--    and computing the true UNION of requirement tracks for composite solutions/bundles).
-- 4. Update public.rpc_accept_quote to re-run msit_provision_order_requirements AFTER setting
--    quotes.accepted_order_id so accepted quotes expand quotes.items accurately.
-- 5. Perform safe forward-only reconciliation for open orders (removing only unsubmitted stale
--    requirement rows that no longer apply while preserving all customer/founder-touched rows).

-- ============================================================================
-- 1. SECURITY ADVISOR: EXPLICIT search_path ON ALL REMAINING FUNCTIONS
-- ============================================================================

ALTER FUNCTION public.msit_payload_hash(jsonb) SET search_path = public, pg_temp;
ALTER FUNCTION public.msit_guard_notification_update() SET search_path = public, pg_temp;
ALTER FUNCTION public.msit_prevent_immutable_mutation() SET search_path = public, pg_temp;

-- ============================================================================
-- 2. CANONICAL COMMERCIAL CONTEXT SANITIZER (ALLOWLIST + DB VALIDATION)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.msit_sanitize_commercial_context(p_ctx jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_raw jsonb := COALESCE(p_ctx, '{}'::jsonb);
  v_out jsonb := '{}'::jsonb;
  v_val text;
  v_addon_elem jsonb;
  v_addon_id text;
  v_clean_addons text[] := ARRAY[]::text[];
  v_allowed_scalar_keys text[] := ARRAY[
    'dept',
    'service_id',
    'rate_id',
    'solution_id',
    'plan_id',
    'objective',
    'mode',
    'complexity',
    'budget',
    'timeline',
    'scope_track',
    'canonical_scope_focus',
    'context_signature',
    'source_route'
  ];
  v_key text;
BEGIN
  IF jsonb_typeof(v_raw) <> 'object' THEN
    RAISE EXCEPTION 'VALIDATION: commercial_context must be a JSON object.';
  END IF;
  IF octet_length(v_raw::text) > 8192 THEN
    RAISE EXCEPTION 'VALIDATION: commercial_context exceeds 8 KB maximum size.';
  END IF;

  -- Strip unrecognized keys automatically by constructing v_out only from allowlisted keys
  FOREACH v_key IN ARRAY v_allowed_scalar_keys
  LOOP
    IF v_raw ? v_key AND jsonb_typeof(v_raw -> v_key) <> 'null' THEN
      IF jsonb_typeof(v_raw -> v_key) <> 'string' THEN
        RAISE EXCEPTION 'VALIDATION: commercial_context field % must be a string.', v_key;
      END IF;
      v_val := NULLIF(trim(v_raw ->> v_key), '');
      IF v_val IS NULL THEN
        CONTINUE;
      END IF;

      IF v_key = 'dept' THEN
        IF NOT EXISTS (SELECT 1 FROM public.departments d WHERE d.id = v_val) THEN
          RAISE EXCEPTION 'VALIDATION: Unknown department % in commercial_context.', v_val;
        END IF;
      ELSIF v_key = 'service_id' THEN
        IF NOT EXISTS (
          SELECT 1 FROM public.service_families sf
          WHERE sf.id = v_val AND sf.publication <> 'ARCHIVED'
        ) THEN
          RAISE EXCEPTION 'VALIDATION: Invalid service_id % in commercial_context.', v_val;
        END IF;
      ELSIF v_key = 'rate_id' THEN
        IF NOT EXISTS (
          SELECT 1 FROM public.rate_options ro
          WHERE ro.id = v_val AND ro.kind <> 'ADDON'
        ) THEN
          RAISE EXCEPTION 'VALIDATION: Invalid rate_id % in commercial_context.', v_val;
        END IF;
      ELSIF v_key = 'solution_id' THEN
        IF NOT EXISTS (
          SELECT 1 FROM public.rate_options ro
          WHERE ro.id = v_val AND ro.kind = 'SOLUTION'
        ) THEN
          RAISE EXCEPTION 'VALIDATION: Invalid solution_id % in commercial_context.', v_val;
        END IF;
      ELSIF v_key = 'plan_id' THEN
        IF NOT EXISTS (
          SELECT 1 FROM public.rate_options ro
          WHERE ro.id = v_val AND ro.kind = 'PLAN_TIER'
        ) THEN
          RAISE EXCEPTION 'VALIDATION: Invalid plan_id % in commercial_context.', v_val;
        END IF;
      ELSIF v_key = 'objective' THEN
        IF v_val NOT IN (
          'LAUNCH_PRESENCE',
          'SCALE_COMMERCE',
          'AUTOMATE_AI',
          'BRAND_CREATIVE',
          'GROWTH_MARKETING',
          'STRATEGY_INTEL',
          'DOCS_PITCH'
        ) THEN
          RAISE EXCEPTION 'VALIDATION: Invalid objective % in commercial_context.', v_val;
        END IF;
      ELSIF v_key = 'mode' THEN
        IF v_val NOT IN ('ONE_TIME', 'MANAGED', 'EITHER') THEN
          RAISE EXCEPTION 'VALIDATION: Invalid mode % in commercial_context.', v_val;
        END IF;
      ELSIF v_key = 'complexity' THEN
        IF v_val NOT IN ('STARTER', 'STANDARD', 'ENTERPRISE') THEN
          RAISE EXCEPTION 'VALIDATION: Invalid complexity % in commercial_context.', v_val;
        END IF;
      ELSIF v_key = 'budget' THEN
        IF v_val NOT IN ('ANY', 'LEAN', 'GROWTH', 'CUSTOM') THEN
          RAISE EXCEPTION 'VALIDATION: Invalid budget % in commercial_context.', v_val;
        END IF;
      ELSIF v_key = 'timeline' THEN
        IF v_val NOT IN ('ANY', 'URGENT_7D', 'STANDARD_30D', 'FLEXIBLE') THEN
          RAISE EXCEPTION 'VALIDATION: Invalid timeline % in commercial_context.', v_val;
        END IF;
      ELSIF v_key = 'scope_track' THEN
        IF v_val NOT IN ('ENGINEERING', 'CREATIVE', 'GROWTH', 'DOCUMENTATION') THEN
          RAISE EXCEPTION 'VALIDATION: Invalid scope_track % in commercial_context.', v_val;
        END IF;
      ELSIF v_key = 'canonical_scope_focus' THEN
        IF char_length(v_val) > 200 THEN
          RAISE EXCEPTION 'VALIDATION: canonical_scope_focus exceeds 200 characters.';
        END IF;
      ELSIF v_key = 'context_signature' THEN
        IF char_length(v_val) > 256 THEN
          RAISE EXCEPTION 'VALIDATION: context_signature exceeds 256 characters.';
        END IF;
      ELSIF v_key = 'source_route' THEN
        IF char_length(v_val) > 128 OR left(v_val, 1) <> '/' THEN
          RAISE EXCEPTION 'VALIDATION: source_route must be a relative route starting with /.';
        END IF;
      END IF;

      v_out := v_out || jsonb_build_object(v_key, v_val);
    END IF;
  END LOOP;

  IF v_raw ? 'addon_ids' AND jsonb_typeof(v_raw -> 'addon_ids') <> 'null' THEN
    IF jsonb_typeof(v_raw -> 'addon_ids') <> 'array' THEN
      RAISE EXCEPTION 'VALIDATION: commercial_context.addon_ids must be a JSON array.';
    END IF;
    IF jsonb_array_length(v_raw -> 'addon_ids') > 25 THEN
      RAISE EXCEPTION 'VALIDATION: commercial_context.addon_ids exceeds 25 entries.';
    END IF;
    FOR v_addon_elem IN SELECT * FROM jsonb_array_elements(v_raw -> 'addon_ids')
    LOOP
      IF jsonb_typeof(v_addon_elem) <> 'string' THEN
        RAISE EXCEPTION 'VALIDATION: Each commercial_context.addon_ids entry must be a string.';
      END IF;
      v_addon_id := NULLIF(trim(v_addon_elem #>> '{}'), '');
      IF v_addon_id IS NULL THEN
        CONTINUE;
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM public.rate_options ro
        WHERE ro.id = v_addon_id AND ro.kind = 'ADDON'
      ) THEN
        RAISE EXCEPTION 'VALIDATION: Invalid addon_id % in commercial_context.', v_addon_id;
      END IF;
      IF NOT (v_addon_id = ANY(v_clean_addons)) THEN
        v_clean_addons := array_append(v_clean_addons, v_addon_id);
      END IF;
    END LOOP;
    IF COALESCE(array_length(v_clean_addons, 1), 0) > 0 THEN
      v_out := v_out || jsonb_build_object('addon_ids', to_jsonb(v_clean_addons));
    END IF;
  END IF;

  RETURN v_out;
END;
$$;

REVOKE ALL ON FUNCTION public.msit_sanitize_commercial_context(jsonb) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 3. AUTHORITATIVE UNION PROVISIONING (ELIMINATES K02 SKU LEAK & REGEX GUESSING)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.msit_provision_order_requirements(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_ord public.orders%ROWTYPE;
  v_quote public.quotes%ROWTYPE;
  v_biz public.businesses%ROWTYPE;
  v_profile_complete boolean := false;

  v_direct_ids text[] := ARRAY[]::text[];
  v_expanded_ids text[] := ARRAY[]::text[];
  v_parent_ids text[] := ARRAY[]::text[];

  v_item jsonb;
  v_addon jsonb;
  v_tok text;
  v_parent text;

  v_needs_storefront boolean := false;
  v_needs_web boolean := false;
  v_needs_creative boolean := false;
  v_needs_growth boolean := false;
  v_needs_generic boolean := false;

  v_keep_keys text[] := ARRAY['BUSINESS_PROFILE'];
BEGIN
  SELECT * INTO v_ord FROM public.orders WHERE id = p_order_id;
  IF NOT FOUND OR v_ord.state = 'CANCELLED' THEN
    RETURN;
  END IF;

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

  -- 1. Extract canonical rate/service IDs from structured orders.lines
  IF jsonb_typeof(v_ord.lines) = 'array' THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(v_ord.lines)
    LOOP
      v_tok := NULLIF(upper(trim(COALESCE(v_item ->> 'rate_id', ''))), '');
      IF v_tok IS NOT NULL AND NOT (v_tok = ANY(v_direct_ids)) THEN
        v_direct_ids := array_append(v_direct_ids, v_tok);
      END IF;
    END LOOP;
  END IF;

  -- 2. If created from an accepted quote, also extract items from quotes.items
  SELECT * INTO v_quote
  FROM public.quotes q
  WHERE q.accepted_order_id = p_order_id
  ORDER BY q.created_at_utc DESC
  LIMIT 1;

  IF FOUND AND jsonb_typeof(v_quote.items) = 'array' THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(v_quote.items)
    LOOP
      v_tok := NULLIF(upper(trim(COALESCE(v_item ->> 'rate_id', ''))), '');
      IF v_tok IS NOT NULL AND NOT (v_tok = ANY(v_direct_ids)) THEN
        v_direct_ids := array_append(v_direct_ids, v_tok);
      END IF;
      v_tok := NULLIF(upper(trim(COALESCE(v_item ->> 'parent_id', ''))), '');
      IF v_tok IS NOT NULL AND NOT (v_tok = ANY(v_direct_ids)) THEN
        v_direct_ids := array_append(v_direct_ids, v_tok);
      END IF;
      IF v_item ? 'addons' AND jsonb_typeof(v_item -> 'addons') = 'array' THEN
        FOR v_addon IN SELECT * FROM jsonb_array_elements(v_item -> 'addons')
        LOOP
          v_tok := NULLIF(upper(trim(COALESCE(v_addon ->> 'addon_id', ''))), '');
          IF v_tok IS NOT NULL AND NOT (v_tok = ANY(v_direct_ids)) THEN
            v_direct_ids := array_append(v_direct_ids, v_tok);
          END IF;
        END LOOP;
      END IF;
    END LOOP;
  END IF;

  -- 3. Check sanitized commercial_context ONLY when no catalog tokens were resolved from lines/items
  IF COALESCE(array_length(v_direct_ids, 1), 0) = 0
     OR (
       NOT EXISTS (SELECT 1 FROM public.rate_options ro WHERE upper(ro.id) = ANY(v_direct_ids))
       AND NOT EXISTS (SELECT 1 FROM public.service_families sf WHERE upper(sf.id) = ANY(v_direct_ids))
     ) THEN
    IF jsonb_typeof(v_ord.commercial_context) = 'object' THEN
      FOR v_tok IN
        SELECT upper(trim(x))
        FROM unnest(ARRAY[
          v_ord.commercial_context ->> 'service_id',
          v_ord.commercial_context ->> 'rate_id',
          v_ord.commercial_context ->> 'solution_id',
          v_ord.commercial_context ->> 'plan_id'
        ]) AS t(x)
        WHERE NULLIF(trim(COALESCE(x, '')), '') IS NOT NULL
      LOOP
        IF NOT (v_tok = ANY(v_direct_ids)) THEN
          v_direct_ids := array_append(v_direct_ids, v_tok);
        END IF;
      END LOOP;
    END IF;
  END IF;

  -- 4. Expand solution_components (e.g. K01..K14) + resolve canonical rate_options.parent_id
  v_expanded_ids := COALESCE(v_direct_ids, ARRAY[]::text[]);
  IF COALESCE(array_length(v_direct_ids, 1), 0) > 0 THEN
    FOR v_tok IN
      SELECT DISTINCT upper(sc.component_rate_id)
      FROM public.solution_components sc
      WHERE upper(sc.solution_id) = ANY(v_direct_ids)
    LOOP
      IF v_tok IS NOT NULL AND NOT (v_tok = ANY(v_expanded_ids)) THEN
        v_expanded_ids := array_append(v_expanded_ids, v_tok);
      END IF;
    END LOOP;

    FOR v_parent IN
      SELECT DISTINCT upper(ro.parent_id)
      FROM public.rate_options ro
      WHERE upper(ro.id) = ANY(v_expanded_ids)
        AND NULLIF(trim(COALESCE(ro.parent_id, '')), '') IS NOT NULL
    LOOP
      IF NOT (v_parent = ANY(v_parent_ids)) THEN
        v_parent_ids := array_append(v_parent_ids, v_parent);
      END IF;
    END LOOP;
  END IF;

  -- Merge expanded IDs and resolved parent service/plan family IDs for deterministic scope matching
  FOR v_tok IN
    SELECT DISTINCT val
    FROM unnest(v_expanded_ids || v_parent_ids) AS u(val)
    WHERE val IS NOT NULL AND val <> ''
  LOOP
    -- Note: K02 expands to B01-LOGO, B01-GUIDE, D03-PROFILE, D04-KB, D05-COPY (parents B01, D03, D04, D05)
    -- and MUST NEVER trigger Storefront SKUs.
    IF v_tok ~ '^W03($|-)' THEN
      v_needs_storefront := true;
    ELSIF v_tok ~ '^(W01|W02|W04|P06)($|-)' THEN
      v_needs_web := true;
    ELSIF v_tok ~ '^(B0[1-7]|D0[1-6]|P07)($|-)' THEN
      v_needs_creative := true;
    ELSIF v_tok ~ '^(G0[1-6]|P0[1-5]|AD011|AD049|AD05[0-4])($|-)' THEN
      v_needs_growth := true;
    ELSIF v_tok ~ '^(T0[1-7]|A0[1-5]|S0[1-4]|P08|P09)($|-)' THEN
      v_needs_generic := true;
    END IF;
  END LOOP;

  -- Fallback to generic scope brief only when no specific catalog scope matched (e.g. custom briefs)
  IF NOT (v_needs_storefront OR v_needs_web OR v_needs_creative OR v_needs_growth OR v_needs_generic) THEN
    v_needs_generic := true;
  END IF;

  -- 5. Compute expected requirement keys & insert UNION of all matching tracks
  IF v_needs_storefront THEN
    v_keep_keys := v_keep_keys || ARRAY['STOREFRONT_BRAND_LOGO', 'STOREFRONT_CATALOG_SKUS', 'STOREFRONT_LAUNCH_BRIEF'];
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
  END IF;

  IF v_needs_web THEN
    v_keep_keys := v_keep_keys || ARRAY['WEB_BRAND_ASSETS', 'WEB_COPY_GOAL_BRIEF'];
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
  END IF;

  IF v_needs_creative THEN
    v_keep_keys := v_keep_keys || ARRAY['CREATIVE_SOURCE_ASSETS', 'CREATIVE_COPY_OUTLINE'];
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
      false, 'REQUIRED'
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
  END IF;

  IF v_needs_growth THEN
    v_keep_keys := v_keep_keys || ARRAY['GROWTH_TRACKING_ACCESS'];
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
  END IF;

  IF v_needs_generic THEN
    v_keep_keys := v_keep_keys || ARRAY['SCOPE_REQUIREMENTS_BRIEF', 'OPTIONAL_SUPPORTING_FILES'];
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

  -- 6. Remove ONLY unsubmitted auto-provisioned rows that no longer apply to this order's
  --    authoritative scope on active/open orders (never touches submitted/reviewed/approved rows).
  IF v_ord.state NOT IN ('CANCELLED', 'COMPLETED') THEN
    DELETE FROM public.engagement_requirements er
    WHERE er.order_id = v_ord.id
      AND NOT (er.requirement_key = ANY(v_keep_keys))
      AND er.status IN ('REQUIRED', 'NOT_REQUIRED')
      AND trim(COALESCE(er.submission_note, '')) = ''
      AND er.linked_asset_id IS NULL
      AND COALESCE(cardinality(er.linked_product_ids), 0) = 0;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.msit_provision_order_requirements(uuid) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 4. QUOTE ACCEPTANCE: RE-PROVISION AFTER quotes.accepted_order_id IS LINKED
-- ============================================================================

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

  -- Re-provision AFTER quotes.accepted_order_id is written so quotes.items + solution_components expand accurately
  PERFORM public.msit_provision_order_requirements(v_order_id);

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

-- ============================================================================
-- 5. SAFE FORWARD-ONLY BACKFILL FOR OPEN ORDERS (RECONCILES K02 & COMPOSITE BUNDLES)
-- ============================================================================

DO $$
DECLARE
  v_ord_id uuid;
BEGIN
  FOR v_ord_id IN
    SELECT id
    FROM public.orders
    WHERE state NOT IN ('CANCELLED', 'COMPLETED')
  LOOP
    PERFORM public.msit_provision_order_requirements(v_ord_id);
  END LOOP;
END $$;
