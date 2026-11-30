-- 0003_commerce_ledger_and_subscriptions.sql
-- Policy versions, public content settings, manual payment methods (with secret separation),
-- quotes, orders, immutable ledger, unique watermarked receipts, and manual subscriptions.

CREATE TABLE IF NOT EXISTS public.policy_versions (
  version text PRIMARY KEY,
  summary_en text NOT NULL,
  summary_bn text NOT NULL,
  is_active boolean NOT NULL DEFAULT false,
  created_at_utc timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_single_active_policy
  ON public.policy_versions (is_active)
  WHERE is_active = true;

CREATE TABLE IF NOT EXISTS public.content_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  hero_headline_bn text NOT NULL,
  hero_headline_en text NOT NULL,
  featured_solution_ids text[] NOT NULL DEFAULT ARRAY['K01', 'K03', 'K04', 'K07'],
  launchsite_preview_enabled boolean NOT NULL DEFAULT true,
  universal_policy_version text NOT NULL REFERENCES public.policy_versions(version),
  updated_at_utc timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE VIEW public.content_settings_public_view AS
SELECT
  cs.hero_headline_bn,
  cs.hero_headline_en,
  cs.featured_solution_ids,
  cs.launchsite_preview_enabled,
  cs.universal_policy_version,
  pv.summary_en AS universal_policy_summary_en,
  pv.summary_bn AS universal_policy_summary_bn
FROM public.content_settings cs
JOIN public.policy_versions pv ON pv.version = cs.universal_policy_version;

CREATE TABLE IF NOT EXISTS public.payment_method_configs (
  id text PRIMARY KEY CHECK (id IN ('bkash', 'nagad', 'upay', 'rocket', 'pathao_pay_qr')),
  label_en text NOT NULL,
  label_bn text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  account_hint_en text NOT NULL DEFAULT '',
  account_hint_bn text NOT NULL DEFAULT '',
  is_demo_placeholder boolean NOT NULL DEFAULT false,
  updated_at_utc timestamptz NOT NULL DEFAULT now()
);

-- Private founder-only wallet / QR destination details (never exposed to public/guests)
CREATE TABLE IF NOT EXISTS public.payment_method_secrets (
  method_id text PRIMARY KEY REFERENCES public.payment_method_configs(id) ON DELETE CASCADE,
  destination_wallet_masked text NOT NULL DEFAULT '',
  destination_instructions_en text NOT NULL DEFAULT '',
  destination_instructions_bn text NOT NULL DEFAULT '',
  updated_at_utc timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE VIEW public.payment_methods_authorized_view AS
SELECT
  pmc.id,
  pmc.label_en,
  pmc.label_bn,
  pmc.enabled,
  pmc.account_hint_en,
  pmc.account_hint_bn,
  pmc.is_demo_placeholder
FROM public.payment_method_configs pmc;

CREATE TABLE IF NOT EXISTS public.quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_code text NOT NULL UNIQUE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  business_name text NOT NULL,
  state text NOT NULL DEFAULT 'REQUESTED' CHECK (state IN ('REQUESTED', 'OFFERED', 'ACCEPTED', 'EXPIRED')),
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  brief_notes text NOT NULL,
  offered_amount_minor bigint CHECK (offered_amount_minor IS NULL OR offered_amount_minor > 0),
  offer_notes text,
  expires_at_utc timestamptz NOT NULL,
  created_at_utc timestamptz NOT NULL DEFAULT now(),
  is_demo boolean NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS idx_quotes_owner ON public.quotes(owner_id);

CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_code text NOT NULL UNIQUE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  business_name text NOT NULL,
  state text NOT NULL DEFAULT 'AWAITING_PAYMENT' CHECK (
    state IN (
      'DRAFT', 'AWAITING_PAYMENT', 'PAYMENT_REVIEW', 'CONFIRMED',
      'IN_PROGRESS', 'CLIENT_REVIEW', 'REVISION_REQUESTED', 'COMPLETED', 'CANCELLED'
    )
  ),
  lines jsonb NOT NULL DEFAULT '[]'::jsonb,
  one_time_total_minor bigint NOT NULL CHECK (one_time_total_minor >= 0),
  recurring_monthly_total_minor bigint NOT NULL CHECK (recurring_monthly_total_minor >= 0),
  total_payable_minor bigint NOT NULL CHECK (total_payable_minor > 0),
  verified_paid_minor bigint NOT NULL DEFAULT 0 CHECK (verified_paid_minor >= 0),
  balance_due_minor bigint NOT NULL CHECK (balance_due_minor >= 0),
  policy_version text NOT NULL,
  policy_accepted_at_utc timestamptz NOT NULL,
  brief_summary text NOT NULL,
  is_demo boolean NOT NULL DEFAULT false,
  revision_allowance integer NOT NULL DEFAULT 2 CHECK (revision_allowance >= 0),
  revisions_used integer NOT NULL DEFAULT 0 CHECK (revisions_used >= 0),
  idempotency_key text UNIQUE,
  created_at_utc timestamptz NOT NULL DEFAULT now(),
  updated_at_utc timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orders_owner ON public.orders(owner_id);

CREATE TABLE IF NOT EXISTS public.order_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  rate_id text NOT NULL,
  name_en text NOT NULL,
  mode text NOT NULL,
  unit text NOT NULL,
  requested_qty integer NOT NULL CHECK (requested_qty >= 1),
  included_qty integer NOT NULL DEFAULT 0,
  billable_qty integer NOT NULL CHECK (billable_qty >= 0),
  unit_price_minor bigint NOT NULL CHECK (unit_price_minor >= 0),
  line_total_minor bigint NOT NULL CHECK (line_total_minor >= 0),
  price_version text NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_order_lines_order ON public.order_lines(order_id);

CREATE TABLE IF NOT EXISTS public.order_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  from_state text,
  to_state text NOT NULL,
  actor_role text NOT NULL CHECK (actor_role IN ('CUSTOMER', 'FOUNDER_ADMIN', 'SYSTEM')),
  reason text NOT NULL,
  created_at_utc timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_events_order ON public.order_events(order_id);

CREATE TABLE IF NOT EXISTS public.payment_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  method_id text NOT NULL REFERENCES public.payment_method_configs(id),
  reference_raw text NOT NULL,
  reference_normalized text NOT NULL,
  submitted_amount_minor bigint NOT NULL CHECK (submitted_amount_minor > 0),
  expected_amount_minor bigint NOT NULL CHECK (expected_amount_minor >= 0),
  verified_amount_minor bigint CHECK (verified_amount_minor IS NULL OR verified_amount_minor > 0),
  proof_file_name text,
  proof_object_key text,
  status text NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED', 'REFUNDED')),
  duplicate_warning boolean NOT NULL DEFAULT false,
  amount_mismatch_warning boolean NOT NULL DEFAULT false,
  mismatch_type text CHECK (mismatch_type IN ('UNDERPAYMENT', 'OVERPAYMENT', 'EXACT')),
  submitted_at_utc timestamptz NOT NULL DEFAULT now(),
  reviewed_at_utc timestamptz,
  review_note text,
  review_actor_id uuid REFERENCES auth.users(id),
  idempotency_key text NOT NULL UNIQUE
);

CREATE INDEX IF NOT EXISTS idx_payment_submissions_order ON public.payment_submissions(order_id);
CREATE INDEX IF NOT EXISTS idx_payment_submissions_owner ON public.payment_submissions(owner_id);

-- Concurrency-safe unique verified transaction reference per payment method
CREATE UNIQUE INDEX IF NOT EXISTS uq_verified_payment_reference
  ON public.payment_submissions (method_id, reference_normalized)
  WHERE status = 'VERIFIED';

-- Append-only immutable payment & refund ledger
CREATE TABLE IF NOT EXISTS public.verified_ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  payment_id uuid NOT NULL REFERENCES public.payment_submissions(id) ON DELETE RESTRICT,
  entry_type text NOT NULL CHECK (entry_type IN ('CREDIT_VERIFIED', 'DEBIT_REFUND')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  note text NOT NULL,
  actor_id uuid NOT NULL REFERENCES auth.users(id),
  created_at_utc timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ledger_order ON public.verified_ledger_entries(order_id);

CREATE TABLE IF NOT EXISTS public.receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number text NOT NULL UNIQUE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  payment_id uuid NOT NULL UNIQUE REFERENCES public.payment_submissions(id) ON DELETE RESTRICT,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  verified_amount_minor bigint NOT NULL CHECK (verified_amount_minor > 0),
  currency text NOT NULL DEFAULT 'BDT' CHECK (currency = 'BDT'),
  issued_at_utc timestamptz NOT NULL DEFAULT now(),
  watermark text NOT NULL DEFAULT 'VERIFIED_PAYMENT_RECEIPT' CHECK (watermark IN ('VERIFIED_PAYMENT_RECEIPT', 'DEMO_NON_LEGAL_RECEIPT'))
);

CREATE INDEX IF NOT EXISTS idx_receipts_owner ON public.receipts(owner_id);

CREATE TABLE IF NOT EXISTS public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  plan_id text NOT NULL,
  plan_name_en text NOT NULL,
  plan_name_bn text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACTIVE', 'EXPIRED', 'CANCELLED')),
  monthly_amount_minor bigint NOT NULL CHECK (monthly_amount_minor > 0),
  period_start_utc timestamptz,
  period_end_utc timestamptz,
  allowance_summary_en text NOT NULL DEFAULT '',
  allowance_summary_bn text NOT NULL DEFAULT '',
  linked_order_id uuid REFERENCES public.orders(id) ON DELETE RESTRICT,
  renewal_requested boolean NOT NULL DEFAULT false,
  is_demo boolean NOT NULL DEFAULT false,
  created_at_utc timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_owner ON public.subscriptions(owner_id);

CREATE TABLE IF NOT EXISTS public.renewal_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES public.subscriptions(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'FULFILLED', 'CANCELLED')),
  requested_at_utc timestamptz NOT NULL DEFAULT now()
);
