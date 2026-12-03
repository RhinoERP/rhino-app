-- Las políticas permisivas previas de reportes guardados admiten
-- organization.admin/reports.manage. Si alguien conserva el rol vendedor y
-- recibe esos permisos, la opción de Reportes de la organización sigue
-- siendo obligatoria también al acceder directamente por Supabase.
-- La política restrictiva se combina con todas las políticas existentes.
CREATE OR REPLACE FUNCTION public.report_saved_view_role_allowed(p_org uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT NOT EXISTS (
    SELECT 1
    FROM public.organization_members m
    JOIN public.roles r
      ON r.id = m.role_id AND r.organization_id = m.organization_id
    WHERE m.organization_id = p_org
      AND m.user_id = (SELECT auth.uid())
      AND m.is_active = true
      AND m.disabled_at IS NULL
      AND r.key = 'vendedor'
  ) OR public.seller_reports_enabled_for_member(p_org);
$$;

REVOKE ALL ON FUNCTION public.report_saved_view_role_allowed(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.report_saved_view_role_allowed(uuid) TO authenticated;

CREATE POLICY "report_saved_views_seller_role_select"
ON public.report_saved_views AS RESTRICTIVE FOR SELECT TO authenticated
USING (public.report_saved_view_role_allowed(organization_id));

CREATE POLICY "report_saved_views_seller_role_insert"
ON public.report_saved_views AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (public.report_saved_view_role_allowed(organization_id));

CREATE POLICY "report_saved_views_seller_role_update"
ON public.report_saved_views AS RESTRICTIVE FOR UPDATE TO authenticated
USING (public.report_saved_view_role_allowed(organization_id))
WITH CHECK (public.report_saved_view_role_allowed(organization_id));

CREATE POLICY "report_saved_views_seller_role_delete"
ON public.report_saved_views AS RESTRICTIVE FOR DELETE TO authenticated
USING (public.report_saved_view_role_allowed(organization_id));
