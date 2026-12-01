-- Los vendedores pueden cargar cantidades con el precio calculado sin
-- poder reemplazarlo manualmente. El trigger de permisos nuevos lo asigna
-- automáticamente a los roles admin, no al rol vendedor.
INSERT INTO public.permissions (key, description)
VALUES ('sales.price.edit', 'Modificar manualmente precios unitarios en preventas')
ON CONFLICT (key) DO NOTHING;
