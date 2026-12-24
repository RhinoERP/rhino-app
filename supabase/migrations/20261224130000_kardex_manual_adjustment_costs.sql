begin;

do $$
begin
  if to_regclass('public.kardex_movement_costs') is null then
    raise exception 'Falta la migración base de Kardex en esta base de datos'
      using hint = 'Verificá la branch de Supabase. Aplicá primero 20261222090000_kardex_foundation.sql, luego 20261222110000_kardex_receipt_costs.sql y 20261224120000_kardex_recorded_history.sql.';
  end if;
  if to_regprocedure('public.backfill_kardex_recorded_history(uuid,timestamptz)') is null then
    raise exception 'Falta la migración de historial de Kardex en esta base de datos'
      using hint = 'Completá las migraciones previas en orden: 20261222110000_kardex_receipt_costs.sql y 20261224120000_kardex_recorded_history.sql. Omití las que ya estén aplicadas.';
  end if;
end;
$$;

create table public.kardex_manual_adjustment_costs (
  movement_id uuid primary key references public.kardex_movement_costs(movement_id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  revision_id uuid not null default gen_random_uuid(),
  unit_cost_ars numeric(18,4) not null check (unit_cost_ars between 0 and 999999999999),
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  recorded_by uuid not null,
  recorded_at timestamptz not null default clock_timestamp()
);

create table public.kardex_manual_adjustment_cost_history (
  revision_id uuid primary key,
  movement_id uuid not null references public.kardex_manual_adjustment_costs(movement_id) on delete cascade,
  previous_value jsonb not null
);

alter table public.kardex_manual_adjustment_costs enable row level security;
alter table public.kardex_manual_adjustment_cost_history enable row level security;
revoke all on public.kardex_manual_adjustment_costs, public.kardex_manual_adjustment_cost_history
  from public, anon, authenticated, service_role;
grant select on public.kardex_manual_adjustment_costs, public.kardex_manual_adjustment_cost_history to service_role;

create function public.record_kardex_manual_adjustment_cost(
  p_org_id uuid, p_movement_id uuid, p_unit_cost_ars numeric, p_reason text,
  p_expected_revision uuid default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_movement public.stock_movements%rowtype;
  v_previous public.kardex_manual_adjustment_costs%rowtype;
begin
  if v_actor is null or not (
    public.has_warehouse_admin_access(p_org_id)
    or public.user_has_org_permission('inventory.manage', p_org_id)
  ) then
    raise exception using errcode = '42501', message = 'Sin permiso para informar costos de ajustes';
  end if;
  if p_unit_cost_ars is null or not (p_unit_cost_ars between 0 and 999999999999)
    or p_unit_cost_ars <> trunc(p_unit_cost_ars, 4)
    or coalesce(char_length(btrim(p_reason)), 0) not between 1 and 500 then
    raise exception 'Indicá un costo unitario en ARS y un motivo válido';
  end if;

  select m.* into v_movement
  from public.stock_movements m
  join public.kardex_movement_costs c on c.movement_id = m.id and c.organization_id = m.organization_id
  join public.kardex_activations a on a.organization_id = m.organization_id
  join public.product_lots l on l.id = m.lot_id and l.organization_id = m.organization_id
    and l.warehouse_id = m.warehouse_id
  join public.products p on p.id = l.product_id and p.organization_id = m.organization_id
  where m.id = p_movement_id and m.organization_id = p_org_id
    and (not coalesce(p.is_invisible, false) or public.can_view_invisible_products(p_org_id))
    and public.can_access_warehouse(p_org_id, m.warehouse_id)
    and m.type::text in ('ADJUSTMENT', 'INBOUND') and m.source::text = 'MANUAL'
    and m.new_stock > m.previous_stock
    and m.purchase_receipt_id is null and m.transfer_id is null
    and m.reentry_source_lot_id is null and m.sales_return_item_id is null
    and m.mercadolibre_return_item_id is null and m.mercadolibre_sale_item_id is null
    and m.pos_sale_item_id is null
  for update of m;
  if not found then
    raise exception using errcode = '42501', message = 'El movimiento no es un ajuste de entrada autorizado en Kardex';
  end if;

  select * into v_previous from public.kardex_manual_adjustment_costs where movement_id = p_movement_id;
  if v_previous.revision_id is distinct from p_expected_revision then
    raise exception 'El costo cambió. Actualizá Kardex antes de volver a guardar';
  end if;
  if v_previous.revision_id is not null then
    insert into public.kardex_manual_adjustment_cost_history (revision_id, movement_id, previous_value)
    values (v_previous.revision_id, p_movement_id, to_jsonb(v_previous));
  end if;

  insert into public.kardex_manual_adjustment_costs (movement_id, organization_id, unit_cost_ars, reason, recorded_by)
  values (p_movement_id, p_org_id, p_unit_cost_ars, btrim(p_reason), v_actor)
  on conflict (movement_id) do update set
    unit_cost_ars = excluded.unit_cost_ars, reason = excluded.reason, recorded_by = excluded.recorded_by,
    revision_id = excluded.revision_id, recorded_at = excluded.recorded_at;
end;
$$;

-- Keep the existing stock RPC contract. The wrapper records both changes in
-- the same transaction and uses the same stock validation and warehouse scope.
create function public.apply_kardex_costed_adjustment(
  p_org_id uuid, p_warehouse_id uuid, p_product_id uuid, p_lot_id uuid,
  p_quantity numeric, p_unit_cost_ars numeric, p_cost_reason text,
  p_unit_quantity numeric default null, p_reason text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_movement_id uuid;
begin
  if p_quantity is null or not (p_quantity > 0 and p_quantity < 'Infinity'::numeric) then
    raise exception 'El costo manual solo se puede informar en un aumento de stock';
  end if;
  v_movement_id := public.apply_warehouse_stock_movement(
    p_org_id, p_warehouse_id, p_product_id, p_lot_id,
    'ADJUSTMENT'::public.stock_movement_type, p_quantity, p_unit_quantity, p_reason, 'MANUAL'
  );
  perform public.record_kardex_manual_adjustment_cost(p_org_id, v_movement_id, p_unit_cost_ars, p_cost_reason);
  return v_movement_id;
end;
$$;

revoke all on function public.record_kardex_manual_adjustment_cost(uuid, uuid, numeric, text, uuid),
  public.apply_kardex_costed_adjustment(uuid, uuid, uuid, uuid, numeric, numeric, text, numeric, text)
  from public, anon, authenticated, service_role;
grant execute on function public.record_kardex_manual_adjustment_cost(uuid, uuid, numeric, text, uuid),
  public.apply_kardex_costed_adjustment(uuid, uuid, uuid, uuid, numeric, numeric, text, numeric, text)
  to authenticated;

commit;
