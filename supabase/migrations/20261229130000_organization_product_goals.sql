-- Metas por producto compartidas por la organización; independientes de
-- seller_progress_goals, que conserva los objetivos mensuales por vendedor.
CREATE TABLE IF NOT EXISTS public.organization_product_goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id),
  category_id uuid NOT NULL REFERENCES public.categories(id),
  target_quantity numeric(18, 2) NOT NULL CHECK (target_quantity > 0),
  unit_of_measure text NOT NULL CHECK (unit_of_measure IN ('UN', 'CAJA', 'KG', 'LT', 'MT')),
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  alert_on_sale boolean NOT NULL DEFAULT false,
  alert_on_purchase boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (starts_on <= ends_on),
  CHECK (alert_on_sale OR alert_on_purchase),
  CHECK (unit_of_measure NOT IN ('UN', 'CAJA') OR target_quantity = trunc(target_quantity))
);

CREATE INDEX IF NOT EXISTS organization_product_goals_active_idx
  ON public.organization_product_goals (organization_id, starts_on, ends_on);

ALTER TABLE public.organization_product_goals ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'organization_product_goals'
      AND policyname = 'organization_product_goals_read'
  ) THEN
    CREATE POLICY organization_product_goals_read ON public.organization_product_goals
      FOR SELECT TO authenticated USING (
        EXISTS (
          SELECT 1 FROM public.organization_members AS member
          WHERE member.organization_id = organization_product_goals.organization_id
            AND member.user_id = (SELECT auth.uid())
            AND member.is_active = true
            AND member.disabled_at IS NULL
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'organization_product_goals'
      AND policyname = 'organization_product_goals_insert'
  ) THEN
    CREATE POLICY organization_product_goals_insert ON public.organization_product_goals
      FOR INSERT TO authenticated WITH CHECK (
        coalesce(public.user_has_org_permission('organization.admin', organization_id), false)
        AND EXISTS (
          SELECT 1 FROM public.products AS product
          WHERE product.id = organization_product_goals.product_id
            AND product.organization_id = organization_product_goals.organization_id
            AND product.supplier_id = organization_product_goals.supplier_id
            AND product.category_id = organization_product_goals.category_id
            AND (product.unit_of_measure::text = organization_product_goals.unit_of_measure
              OR (product.unit_of_measure::text = 'CAJA' AND organization_product_goals.unit_of_measure = 'UN'))
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'organization_product_goals'
      AND policyname = 'organization_product_goals_update'
  ) THEN
    CREATE POLICY organization_product_goals_update ON public.organization_product_goals
      FOR UPDATE TO authenticated
      USING (coalesce(public.user_has_org_permission('organization.admin', organization_id), false))
      WITH CHECK (
        coalesce(public.user_has_org_permission('organization.admin', organization_id), false)
        AND EXISTS (
          SELECT 1 FROM public.products AS product
          WHERE product.id = organization_product_goals.product_id
            AND product.organization_id = organization_product_goals.organization_id
            AND product.supplier_id = organization_product_goals.supplier_id
            AND product.category_id = organization_product_goals.category_id
            AND (product.unit_of_measure::text = organization_product_goals.unit_of_measure
              OR (product.unit_of_measure::text = 'CAJA' AND organization_product_goals.unit_of_measure = 'UN'))
        )
      );
  END IF;
END
$$;

GRANT SELECT, INSERT, UPDATE ON public.organization_product_goals TO authenticated;
