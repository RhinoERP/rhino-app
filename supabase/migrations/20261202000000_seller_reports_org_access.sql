-- La configuración de la organización habilita reportes para usuarios de ventas;
-- no amplía el acceso a las fuentes ni otorga reports.manage al rol vendedor.
CREATE OR REPLACE FUNCTION public.seller_reports_enabled_for_member(p_org uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members m
    JOIN public.organization_settings s ON s.organization_id = m.organization_id
    WHERE m.organization_id = p_org
      AND m.user_id = (SELECT auth.uid())
      AND m.is_active = true
      AND m.disabled_at IS NULL
      AND s.settings->>'seller_reports_enabled' = 'true'
      AND (
        public.user_has_org_permission('sales.read', p_org)
        OR public.user_has_org_permission('sales.read.all', p_org)
        OR public.user_has_org_permission('sales.manage', p_org)
        OR public.user_has_org_permission('sales.manage.all', p_org)
      )
  );
$$;

REVOKE ALL ON FUNCTION public.seller_reports_enabled_for_member(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.seller_reports_enabled_for_member(uuid) TO authenticated;

CREATE POLICY "report_saved_views_seller_select"
ON public.report_saved_views FOR SELECT TO authenticated
USING (
  (user_id = (SELECT auth.uid()) OR shared)
  AND public.seller_reports_enabled_for_member(organization_id)
);

CREATE POLICY "report_saved_views_seller_insert"
ON public.report_saved_views FOR INSERT TO authenticated
WITH CHECK (
  user_id = (SELECT auth.uid())
  AND public.seller_reports_enabled_for_member(organization_id)
);

CREATE POLICY "report_saved_views_seller_update"
ON public.report_saved_views FOR UPDATE TO authenticated
USING (
  user_id = (SELECT auth.uid())
  AND public.seller_reports_enabled_for_member(organization_id)
)
WITH CHECK (
  user_id = (SELECT auth.uid())
  AND public.seller_reports_enabled_for_member(organization_id)
);

CREATE POLICY "report_saved_views_seller_delete"
ON public.report_saved_views FOR DELETE TO authenticated
USING (
  user_id = (SELECT auth.uid())
  AND public.seller_reports_enabled_for_member(organization_id)
);
