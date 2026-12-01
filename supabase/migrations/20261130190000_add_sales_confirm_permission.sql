-- Crear y editar preventas no implica poder confirmarlas.
-- El trigger grant_new_permission_to_admin_roles asigna este permiso
-- a los roles admin, pero no a los roles vendedor.
INSERT INTO public.permissions (key, description)
VALUES ('sales.confirm', 'Confirmar preventas y convertirlas en ventas')
ON CONFLICT (key) DO NOTHING;
