-- Objetivos de kilos y cajas del Tablero comercial (migración incremental).
-- Aplicar después de 20261202010000_reports_commercial_dashboard.sql.
ALTER TABLE public.report_dashboard_kpi_goals
  DROP CONSTRAINT IF EXISTS report_dashboard_kpi_goals_kind_check;

ALTER TABLE public.report_dashboard_kpi_goals
  ADD CONSTRAINT report_dashboard_kpi_goals_kind_check CHECK (kind IN (
    'unidades', 'puntos_venta', 'kilos', 'cajas', 'categoria',
    'proveedor_clientes', 'marca_clientes', 'marca_unidades'
  ));
