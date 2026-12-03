begin;

do $$
begin
  if to_regclass('public.permissions') is null
    or to_regclass('public.roles') is null
    or to_regclass('public.role_permissions') is null then
    raise exception 'Falta el esquema base de permisos; aplicá primero las migraciones de organizaciones';
  end if;
end;
$$;

-- The existing permission trigger grants newly created permissions to admin
-- roles. This explicit insert also repairs that assignment on safe re-runs if
-- the permission row already existed before the trigger was installed.
insert into public.permissions (key, description)
values (
  'sales.lot_costs.read',
  'Ver el costo de los lotes que se asignarían al confirmar una preventa'
)
on conflict (key) do update set description = excluded.description;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.key = 'sales.lot_costs.read'
where r.key = 'admin'
  and not exists (
    select 1 from public.role_permissions rp
    where rp.role_id = r.id and rp.permission_id = p.id
  );

commit;
