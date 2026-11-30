-- 0001_core_identity_and_businesses.sql
-- Core identity, single-founder role governance, AAL2 MFA helper, and isolated tenant businesses.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Profiles (1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  display_name text NOT NULL DEFAULT 'Customer',
  created_at_utc timestamptz NOT NULL DEFAULT now(),
  updated_at_utc timestamptz NOT NULL DEFAULT now()
);

-- 2. Single-Founder Admin Role Registry (never self-editable)
CREATE TABLE IF NOT EXISTS public.founder_roles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'FOUNDER_ADMIN' CHECK (role = 'FOUNDER_ADMIN'),
  active boolean NOT NULL DEFAULT true,
  granted_at_utc timestamptz NOT NULL DEFAULT now()
);

-- Enforce single active founder admin at database level
CREATE UNIQUE INDEX IF NOT EXISTS uq_single_active_founder_admin
  ON public.founder_roles (role)
  WHERE active = true;

-- Helper: checks whether current JWT user is active FOUNDER_ADMIN
CREATE OR REPLACE FUNCTION public.msit_is_founder()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.founder_roles fr
    WHERE fr.user_id = auth.uid()
      AND fr.active = true
      AND fr.role = 'FOUNDER_ADMIN'
  );
$$;

-- Helper: checks active FOUNDER_ADMIN AND AAL2 MFA verification in JWT claims
CREATE OR REPLACE FUNCTION public.msit_is_founder_aal2()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT
    public.msit_is_founder()
    AND COALESCE((auth.jwt() ->> 'aal'), 'aal1') = 'aal2';
$$;

REVOKE ALL ON FUNCTION public.msit_is_founder() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.msit_is_founder_aal2() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.msit_is_founder() TO authenticated;
GRANT EXECUTE ON FUNCTION public.msit_is_founder_aal2() TO authenticated;

-- 3. Auto-provision profile on auth.users signup
CREATE OR REPLACE FUNCTION public.msit_handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_display text;
BEGIN
  v_display := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'display_name'), ''),
    split_part(COALESCE(NEW.email, 'customer'), '@', 1),
    'Customer'
  );
  INSERT INTO public.profiles (user_id, email, display_name)
  VALUES (NEW.id, COALESCE(NEW.email, ''), v_display)
  ON CONFLICT (user_id) DO UPDATE
    SET email = EXCLUDED.email,
        updated_at_utc = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_msit_on_auth_user_created ON auth.users;
CREATE TRIGGER trg_msit_on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.msit_handle_new_user();

-- 4. Single Business per Customer Account
CREATE TABLE IF NOT EXISTS public.businesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  business_name text NOT NULL CHECK (char_length(trim(business_name)) >= 2),
  industry text NOT NULL DEFAULT '',
  short_description text NOT NULL DEFAULT '',
  contact_email_placeholder text NOT NULL DEFAULT '',
  contact_phone_placeholder text NOT NULL DEFAULT '',
  brand_primary_hex text NOT NULL DEFAULT '#101114' CHECK (brand_primary_hex ~ '^#[0-9A-Fa-f]{6}$'),
  brand_accent_hex text NOT NULL DEFAULT '#2459E0' CHECK (brand_accent_hex ~ '^#[0-9A-Fa-f]{6}$'),
  updated_at_utc timestamptz NOT NULL DEFAULT now()
);

-- 5. Business Products (tenant-owned)
CREATE TABLE IF NOT EXISTS public.business_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) >= 1),
  sku text NOT NULL CHECK (char_length(trim(sku)) >= 1),
  price_minor bigint NOT NULL CHECK (price_minor >= 0 AND price_minor <= 1000000000),
  currency text NOT NULL DEFAULT 'BDT' CHECK (currency = 'BDT'),
  short_note text NOT NULL DEFAULT '',
  is_synthetic boolean NOT NULL DEFAULT false,
  created_at_utc timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_business_products_owner ON public.business_products(owner_id);

-- 6. Business Private Brand Assets (metadata pointing to msit-private bucket)
CREATE TABLE IF NOT EXISTS public.business_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  size_kb integer NOT NULL CHECK (size_kb >= 1),
  category text NOT NULL CHECK (category IN ('LOGO', 'PRODUCT_PHOTO', 'BRIEF_DOC', 'OTHER')),
  storage_object_key text NOT NULL,
  upload_status text NOT NULL DEFAULT 'UPLOADED' CHECK (upload_status IN ('UPLOADED', 'METADATA_ONLY')),
  uploaded_at_utc timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_business_assets_owner ON public.business_assets(owner_id);
