-- PostgREST infers many-to-many relationships between purchase_orders/suppliers
-- and products/suppliers from purchase_cost_list_snapshots. This table is only
-- used by SECURITY DEFINER functions, so moving it out of the exposed schema
-- removes the ambiguous relationships without changing the API queries.
begin;

create schema if not exists private;

do $$
declare
  v_definition text;
begin
  if to_regclass('public.purchase_cost_list_snapshots') is not null
     and to_regclass('private.purchase_cost_list_snapshots') is not null then
    raise exception 'purchase_cost_list_snapshots existe en public y private; resolver manualmente';
  end if;

  if to_regclass('public.purchase_cost_list_snapshots') is not null then
    execute 'alter table public.purchase_cost_list_snapshots set schema private';
  end if;

  if to_regclass('private.purchase_cost_list_snapshots') is null then
    raise notice 'purchase_cost_list_snapshots no existe; migración sin cambios';
    return;
  end if;

  if to_regprocedure('public.capture_purchase_cost_list_snapshots(uuid,uuid)') is not null then
    v_definition := pg_get_functiondef('public.capture_purchase_cost_list_snapshots(uuid,uuid)'::regprocedure);
    if position('public.purchase_cost_list_snapshots' in v_definition) > 0 then
      execute replace(v_definition, 'public.purchase_cost_list_snapshots', 'private.purchase_cost_list_snapshots');
    end if;
    execute 'revoke all on function public.capture_purchase_cost_list_snapshots(uuid, uuid) from public, anon, authenticated, service_role';
  end if;

  if to_regprocedure('public.capture_received_lot_cost(uuid,uuid,uuid,uuid,numeric)') is not null then
    v_definition := pg_get_functiondef('public.capture_received_lot_cost(uuid,uuid,uuid,uuid,numeric)'::regprocedure);
    if position('public.purchase_cost_list_snapshots' in v_definition) > 0 then
      execute replace(v_definition, 'public.purchase_cost_list_snapshots', 'private.purchase_cost_list_snapshots');
    end if;
    execute 'revoke all on function public.capture_received_lot_cost(uuid, uuid, uuid, uuid, numeric) from public, anon, authenticated, service_role';
  end if;

  execute 'revoke all on table private.purchase_cost_list_snapshots from public, anon, authenticated, service_role';
end;
$$;

notify pgrst, 'reload schema';

commit;
