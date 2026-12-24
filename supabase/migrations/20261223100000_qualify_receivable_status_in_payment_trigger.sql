BEGIN;

-- This legacy payment trigger also runs inside
-- mutate_receivable_withholding_payment(), whose search_path is empty. Qualify
-- the enum so payment registration does not depend on the caller's search_path.
CREATE OR REPLACE FUNCTION public.handle_new_receivable_payment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.accounts_receivable
  SET pending_balance = pending_balance - NEW.amount,
      updated_at = now()
  WHERE id = NEW.account_receivable_id;

  UPDATE public.accounts_receivable
  SET status = CASE
    WHEN pending_balance <= 0 THEN 'PAID'::public.receivable_status
    WHEN pending_balance < total_amount THEN 'PARTIALLY_PAID'::public.receivable_status
    ELSE 'PENDING'::public.receivable_status
  END
  WHERE id = NEW.account_receivable_id;

  RETURN NEW;
END;
$$;

COMMIT;
