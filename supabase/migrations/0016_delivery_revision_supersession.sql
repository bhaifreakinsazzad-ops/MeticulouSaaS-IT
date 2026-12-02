-- R17: a corrected publication supersedes the delivery that the customer
-- explicitly returned for revision, as well as any still-pending publication.
-- Keep this invariant at the table boundary so every trusted write path agrees.

CREATE OR REPLACE FUNCTION public.msit_supersede_prior_delivery_versions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.delivery_versions
  SET superseded = true
  WHERE order_id = NEW.order_id
    AND id <> NEW.id
    AND published = true
    AND customer_status IN ('PENDING_REVIEW', 'REVISION_REQUESTED')
    AND superseded = false;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.msit_supersede_prior_delivery_versions() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_supersede_prior_delivery_versions ON public.delivery_versions;
CREATE TRIGGER trg_supersede_prior_delivery_versions
BEFORE INSERT ON public.delivery_versions
FOR EACH ROW
EXECUTE FUNCTION public.msit_supersede_prior_delivery_versions();
