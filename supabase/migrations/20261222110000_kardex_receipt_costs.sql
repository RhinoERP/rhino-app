-- Kardex invoice allocations belong to purchase-receipt lines, not product lots.
-- A receipt line may fan out to multiple lots or variants with the same unit cost.
begin;

alter table public.kardex_movement_costs
  add column purchase_receipt_item_id uuid
    references public.purchase_receipt_items(id);

create index kardex_movement_costs_receipt_item
  on public.kardex_movement_costs (organization_id, purchase_receipt_item_id)
  where purchase_receipt_item_id is not null;

-- purchase_receipt_movement_index is assigned in the same deterministic order
-- as apply_warehouse_purchase_receipt: purchase line, then variants/lots.
create function public.kardex_receipt_item_for_movement(
  p_receipt_id uuid, p_movement_index integer
) returns uuid language sql stable security definer set search_path = '' as $$
  with item_counts as (
    select r.id, r.purchase_order_item_id,
      case
        when r.variant_stocks <> '{}'::jsonb then (
          select count(*)::integer
          from jsonb_each(r.variant_stocks) color
          cross join lateral jsonb_each(color.value) size
        )
        when jsonb_typeof(r.lots) = 'array' then jsonb_array_length(r.lots)
        else 0
      end as movement_count
    from public.purchase_receipt_items r
    where r.receipt_id = p_receipt_id
  ), offsets as (
    select id, movement_count,
      sum(movement_count) over (
        order by purchase_order_item_id, id
        rows between unbounded preceding and current row
      ) as movement_end
    from item_counts
  )
  select id from offsets
  where p_movement_index > movement_end - movement_count
    and p_movement_index <= movement_end
$$;

revoke all on function public.kardex_receipt_item_for_movement(uuid, integer)
  from public, anon, authenticated;

create table public.kardex_receipt_invoice_costs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  purchase_receipt_item_id uuid not null references public.purchase_receipt_items(id),
  supplier_invoice_id uuid not null references public.supplier_invoices(id),
  invoice_line_reference text not null check (btrim(invoice_line_reference) <> ''),
  received_quantity numeric not null check (received_quantity > 0 and received_quantity < 'Infinity'::numeric),
  net_amount numeric not null check (net_amount >= 0 and net_amount < 'Infinity'::numeric and net_amount = trunc(net_amount, 2)),
  vat_amount numeric not null check (vat_amount >= 0 and vat_amount < 'Infinity'::numeric and vat_amount = trunc(vat_amount, 2)),
  internal_tax_amount numeric not null check (internal_tax_amount >= 0 and internal_tax_amount < 'Infinity'::numeric and internal_tax_amount = trunc(internal_tax_amount, 2)),
  confirmed_at timestamptz not null default clock_timestamp(),
  confirmed_by uuid not null references auth.users(id),
  correction_reason text,
  unique (organization_id, purchase_receipt_item_id, supplier_invoice_id, invoice_line_reference)
);
create index kardex_receipt_invoice_costs_invoice
  on public.kardex_receipt_invoice_costs (organization_id, supplier_invoice_id);

create table public.kardex_receipt_invoice_cost_history (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  receipt_invoice_cost_id uuid not null,
  previous_confirmation jsonb not null,
  reason text not null check (btrim(reason) <> ''),
  changed_at timestamptz not null default clock_timestamp(),
  changed_by uuid not null references auth.users(id)
);

alter table public.kardex_receipt_invoice_costs enable row level security;
alter table public.kardex_receipt_invoice_cost_history enable row level security;
revoke all on public.kardex_receipt_invoice_costs,
  public.kardex_receipt_invoice_cost_history from public, anon, authenticated, service_role;
grant select on public.kardex_receipt_invoice_costs,
  public.kardex_receipt_invoice_cost_history to service_role;

-- The server-role client reads these tables; all writes stay inside the
-- security-definer inventory/RPC transactions below.
revoke all on public.kardex_activations, public.kardex_openings,
  public.kardex_movement_costs, public.kardex_invoice_costs,
  public.kardex_invoice_cost_history, public.kardex_receipt_invoice_costs,
  public.kardex_receipt_invoice_cost_history from service_role;
grant select on public.kardex_activations, public.kardex_openings,
  public.kardex_movement_costs, public.kardex_invoice_costs,
  public.kardex_invoice_cost_history, public.kardex_receipt_invoice_costs,
  public.kardex_receipt_invoice_cost_history to service_role;

-- Replace the original trigger so it stores an exact purchase-receipt item for
-- each inbound movement. Ambiguous/unmapped movement indexes remain unresolved.
create or replace function public.capture_kardex_entry_cost()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_receipt_item_id uuid;
  v_receipt_unit_cost numeric;
  v_receipt_currency text;
  v_list_unit_cost numeric;
  v_list_currency text;
begin
  if not exists (
    select 1 from public.kardex_activations a
    where a.organization_id = new.organization_id
  ) then
    return new;
  end if;

  if new.new_stock > new.previous_stock and new.purchase_receipt_id is not null then
    v_receipt_item_id := public.kardex_receipt_item_for_movement(
      new.purchase_receipt_id, new.purchase_receipt_movement_index
    );
    select r.id, r.unit_cost, o.currency
      into v_receipt_item_id, v_receipt_unit_cost, v_receipt_currency
    from public.purchase_receipt_items r
    join public.purchase_orders o on o.id = r.purchase_order_id
      and o.organization_id = r.organization_id
    where r.id = v_receipt_item_id
      and r.organization_id = new.organization_id;
  end if;
  if new.new_stock > new.previous_stock then
    select p.cost_price, p.currency into v_list_unit_cost, v_list_currency
    from public.product_lots l
    join public.products_with_price p on p.id = l.product_id
      and p.organization_id = l.organization_id
    where l.id = new.lot_id and l.organization_id = new.organization_id;
  end if;

  insert into public.kardex_movement_costs (
    movement_id, organization_id, lot_id, purchase_receipt_item_id,
    receipt_unit_cost, receipt_currency, list_unit_cost, list_currency
  ) values (
    new.id, new.organization_id, new.lot_id, v_receipt_item_id,
    v_receipt_unit_cost, v_receipt_currency,
    case when v_list_currency = 'ARS' then v_list_unit_cost end,
    v_list_currency
  );
  return new;
end;
$$;

-- Backfill capture identities created by the earlier Kardex migration. If an
-- old lot-level confirmation maps to multiple receipt items, abort instead of
-- silently choosing a receipt or reclassifying it as opening stock.
update public.kardex_movement_costs c
set purchase_receipt_item_id = public.kardex_receipt_item_for_movement(
  m.purchase_receipt_id, m.purchase_receipt_movement_index
)
from public.stock_movements m
where m.id = c.movement_id
  and c.purchase_receipt_item_id is null
  and m.purchase_receipt_id is not null
  and m.new_stock > m.previous_stock;

do $$
begin
  if exists (
    select 1 from public.kardex_movement_costs c
    join public.stock_movements m on m.id = c.movement_id
    where m.purchase_receipt_id is not null
      and m.new_stock > m.previous_stock
      and c.purchase_receipt_item_id is null
  ) then
    raise exception 'No se pudieron identificar todos los renglones de recepción Kardex; revisar índices de movimiento antes de migrar';
  end if;
end;
$$;

create temporary table kardex_legacy_receipt_costs on commit drop as
select c.*, min(mc.purchase_receipt_item_id::text)::uuid as mapped_receipt_item_id,
  count(distinct mc.purchase_receipt_item_id) as mapped_item_count,
  min(case when ri.unit_quantity > 0 then ri.unit_quantity else ri.quantity end)
    as mapped_receipt_quantity
from public.kardex_invoice_costs c
join public.kardex_movement_costs mc on mc.organization_id = c.organization_id
  and mc.lot_id = c.lot_id and mc.purchase_receipt_item_id is not null
join public.purchase_receipt_items ri on ri.id = mc.purchase_receipt_item_id
  and ri.organization_id = c.organization_id
  and ri.purchase_order_id = c.purchase_order_id
group by c.organization_id, c.lot_id, c.purchase_order_id,
  c.supplier_invoice_id, c.received_quantity, c.net_amount, c.vat_amount,
  c.internal_tax_amount, c.confirmed_at, c.confirmed_by, c.correction_reason;

do $$
begin
  if exists (
    select 1 from kardex_legacy_receipt_costs where mapped_item_count > 1
  ) then
    raise exception 'Hay conciliaciones antiguas asociadas a varias recepciones del mismo lote; requieren asignación manual antes de migrar';
  end if;
  if exists (
    select 1 from kardex_legacy_receipt_costs
    where mapped_item_count = 1 and received_quantity <> mapped_receipt_quantity
  ) then
    raise exception 'Una conciliación antigua no cubre exactamente la cantidad de su recepción; requiere revisión antes de migrar';
  end if;
end;
$$;

with inserted as (
  insert into public.kardex_receipt_invoice_costs (
    organization_id, purchase_receipt_item_id, supplier_invoice_id,
    invoice_line_reference, received_quantity, net_amount, vat_amount,
    internal_tax_amount, confirmed_at, confirmed_by, correction_reason
  )
  select organization_id, mapped_receipt_item_id, supplier_invoice_id,
    'MIGRADO-LOTE-' || lot_id::text, received_quantity, net_amount,
    vat_amount, internal_tax_amount, confirmed_at, confirmed_by,
    correction_reason
  from kardex_legacy_receipt_costs where mapped_item_count = 1
  returning id, organization_id, purchase_receipt_item_id,
    supplier_invoice_id, invoice_line_reference
)
insert into public.kardex_receipt_invoice_cost_history (
  organization_id, receipt_invoice_cost_id, previous_confirmation,
  reason, changed_by
)
select inserted.organization_id, inserted.id, to_jsonb(legacy),
  'Migración desde conciliación anterior por lote a recepción identificada',
  legacy.confirmed_by
from inserted
join kardex_legacy_receipt_costs legacy
  on legacy.organization_id = inserted.organization_id
  and legacy.mapped_receipt_item_id = inserted.purchase_receipt_item_id
  and legacy.supplier_invoice_id = inserted.supplier_invoice_id
  and 'MIGRADO-LOTE-' || legacy.lot_id::text = inserted.invoice_line_reference;

delete from public.kardex_invoice_costs c
using kardex_legacy_receipt_costs legacy
where legacy.mapped_item_count = 1
  and c.organization_id = legacy.organization_id
  and c.lot_id = legacy.lot_id;

create function public.confirm_kardex_receipt_invoice_cost(
  p_org_id uuid,
  p_receipt_item_id uuid,
  p_invoice_id uuid,
  p_invoice_line_reference text,
  p_net numeric,
  p_vat numeric,
  p_internal_tax numeric,
  p_reason text default null,
  p_expected_at timestamptz default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_item public.purchase_receipt_items%rowtype;
  v_receipt public.purchase_receipts%rowtype;
  v_order public.purchase_orders%rowtype;
  v_invoice public.supplier_invoices%rowtype;
  v_existing public.kardex_receipt_invoice_costs%rowtype;
  v_received numeric;
  v_allocated_net numeric;
  v_allocated_taxes numeric;
  v_key_exists boolean;
begin
  if v_actor is null or not (
    public.has_warehouse_admin_access(p_org_id)
    or public.user_has_org_permission('purchases.manage', p_org_id)
    or public.user_has_org_permission('purchases.manage.all', p_org_id)
  ) then
    raise exception using errcode = '42501', message = 'Sin permiso para conciliar costos';
  end if;
  if not exists (select 1 from public.kardex_activations a
      where a.organization_id = p_org_id) then
    raise exception 'Kardex no está activo';
  end if;
  select * into v_item from public.purchase_receipt_items r
    where r.id = p_receipt_item_id and r.organization_id = p_org_id for share;
  if not found then
    raise exception using errcode = '42501', message = 'Recepción no encontrada';
  end if;
  if not exists (
    select 1 from public.kardex_movement_costs c
    where c.organization_id = p_org_id
      and c.purchase_receipt_item_id = p_receipt_item_id
  ) then
    raise exception 'La recepción todavía no forma parte del Kardex activo';
  end if;
  select * into v_receipt from public.purchase_receipts r
    where r.id = v_item.receipt_id and r.organization_id = p_org_id for share;
  if not found or not public.can_access_warehouse(p_org_id, v_receipt.warehouse_id) then
    raise exception using errcode = '42501', message = 'Sin acceso a la recepción';
  end if;
  if exists (
    select 1 from public.lot_purchase_cost_snapshots s
    where s.organization_id = p_org_id
      and s.purchase_receipt_item_id = p_receipt_item_id
  ) then
    raise exception 'Este renglón se concilia desde Consolidado de costos';
  end if;
  select * into v_order from public.purchase_orders o
    where o.id = v_item.purchase_order_id and o.organization_id = p_org_id for share;
  if not found then
    raise exception 'Compra de la recepción no encontrada';
  end if;
  select * into v_invoice from public.supplier_invoices i
    where i.id = p_invoice_id and i.organization_id = p_org_id
      and i.supplier_id = v_order.supplier_id and i.status = 'REGISTERED'
      and (i.purchase_order_id = v_order.id or exists (
        select 1 from public.supplier_invoice_purchase_orders link
        where link.supplier_invoice_id = i.id
          and link.purchase_order_id = v_order.id
          and link.organization_id = p_org_id
      )) for update;
  if not found then
    raise exception 'La factura no está registrada y vinculada a la compra de esta recepción';
  end if;
  v_received := case when v_item.unit_quantity > 0
    then v_item.unit_quantity else v_item.quantity end;
  if v_received is null or v_received <= 0 or v_received >= 'Infinity'::numeric
    or p_net is null or p_net < 0 or p_net >= 'Infinity'::numeric
    or p_vat is null or p_vat < 0 or p_vat >= 'Infinity'::numeric
    or p_internal_tax is null or p_internal_tax < 0 or p_internal_tax >= 'Infinity'::numeric
    or p_net <> trunc(p_net, 2) or p_vat <> trunc(p_vat, 2)
    or p_internal_tax <> trunc(p_internal_tax, 2)
    or nullif(btrim(p_invoice_line_reference), '') is null then
    raise exception 'Cantidad, renglón o importes inválidos';
  end if;

  select * into v_existing from public.kardex_receipt_invoice_costs c
    where c.organization_id = p_org_id
      and c.purchase_receipt_item_id = p_receipt_item_id
      and c.supplier_invoice_id = p_invoice_id
      and c.invoice_line_reference = btrim(p_invoice_line_reference)
    for update;
  v_key_exists := found;
  if v_key_exists then
    if v_existing.confirmed_at is distinct from p_expected_at then
      raise exception 'La asignación cambió; actualizá la recepción';
    end if;
    if nullif(btrim(p_reason), '') is null then
      raise exception 'La corrección requiere un motivo';
    end if;
  elsif p_expected_at is not null then
    raise exception 'La asignación todavía no existe';
  end if;

  select coalesce(sum(c.net_amount), 0),
         coalesce(sum(c.vat_amount + c.internal_tax_amount), 0)
    into v_allocated_net, v_allocated_taxes
  from public.kardex_receipt_invoice_costs c
  where c.organization_id = p_org_id and c.supplier_invoice_id = p_invoice_id
    and c.id is distinct from v_existing.id;
  v_allocated_net := v_allocated_net + coalesce((
    select sum(c.net_amount) from public.kardex_invoice_costs c
    where c.organization_id = p_org_id and c.supplier_invoice_id = p_invoice_id
  ), 0) + coalesce((
    select sum(c.net_amount) from public.lot_purchase_invoice_costs c
    join public.lot_purchase_cost_snapshots s on s.id = c.snapshot_id
      and s.organization_id = p_org_id
    where c.supplier_invoice_id = p_invoice_id
  ), 0);
  v_allocated_taxes := v_allocated_taxes + coalesce((
    select sum(c.vat_amount + c.internal_tax_amount)
    from public.kardex_invoice_costs c
    where c.organization_id = p_org_id and c.supplier_invoice_id = p_invoice_id
  ), 0) + coalesce((
    select sum(c.vat_amount + c.internal_tax_amount)
    from public.lot_purchase_invoice_costs c
    join public.lot_purchase_cost_snapshots s on s.id = c.snapshot_id
      and s.organization_id = p_org_id
    where c.supplier_invoice_id = p_invoice_id
  ), 0);
  if v_allocated_net + p_net > v_invoice.subtotal_amount
    or v_allocated_taxes + p_vat + p_internal_tax > v_invoice.tax_amount then
    raise exception 'Los importes asignados exceden la factura';
  end if;

  if v_key_exists then
    insert into public.kardex_receipt_invoice_cost_history (
      organization_id, receipt_invoice_cost_id, previous_confirmation,
      reason, changed_by
    ) values (p_org_id, v_existing.id, to_jsonb(v_existing), btrim(p_reason), v_actor);
  end if;
  insert into public.kardex_receipt_invoice_costs (
    organization_id, purchase_receipt_item_id, supplier_invoice_id,
    invoice_line_reference, received_quantity, net_amount, vat_amount,
    internal_tax_amount, confirmed_by, correction_reason
  ) values (
    p_org_id, p_receipt_item_id, p_invoice_id, btrim(p_invoice_line_reference),
    v_received, p_net, p_vat, p_internal_tax, v_actor, nullif(btrim(p_reason), '')
  ) on conflict (organization_id, purchase_receipt_item_id,
    supplier_invoice_id, invoice_line_reference) do update set
    received_quantity = excluded.received_quantity,
    net_amount = excluded.net_amount,
    vat_amount = excluded.vat_amount,
    internal_tax_amount = excluded.internal_tax_amount,
    confirmed_at = clock_timestamp(),
    confirmed_by = excluded.confirmed_by,
    correction_reason = excluded.correction_reason;
end;
$$;

create function public.confirm_kardex_opening_invoice_cost(
  p_org_id uuid, p_lot_id uuid, p_purchase_order_id uuid,
  p_invoice_id uuid, p_quantity numeric, p_net numeric, p_vat numeric,
  p_internal_tax numeric, p_reason text default null,
  p_expected_at timestamptz default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_lot public.product_lots%rowtype;
  v_opening public.kardex_openings%rowtype;
  v_order public.purchase_orders%rowtype;
  v_invoice public.supplier_invoices%rowtype;
  v_existing public.kardex_invoice_costs%rowtype;
  v_allocated_net numeric;
  v_allocated_taxes numeric;
begin
  if v_actor is null or not (
    public.has_warehouse_admin_access(p_org_id)
    or public.user_has_org_permission('purchases.manage', p_org_id)
    or public.user_has_org_permission('purchases.manage.all', p_org_id)
  ) then
    raise exception using errcode = '42501', message = 'Sin permiso para conciliar costos';
  end if;
  select * into v_lot from public.product_lots l
    where l.id = p_lot_id and l.organization_id = p_org_id for share;
  if not found or not public.can_access_warehouse(p_org_id, v_lot.warehouse_id) then
    raise exception using errcode = '42501', message = 'Sin acceso al lote';
  end if;
  select * into v_opening from public.kardex_openings o
    where o.organization_id = p_org_id and o.lot_id = p_lot_id for share;
  if not found or v_opening.quantity <= 0 then
    raise exception 'El lote no tiene cantidad de apertura para conciliar';
  end if;
  if exists (select 1 from public.lot_purchase_cost_balances b where b.lot_id = p_lot_id) then
    raise exception 'Este lote se concilia desde Consolidado de costos';
  end if;
  select * into v_order from public.purchase_orders o
    where o.id = p_purchase_order_id and o.organization_id = p_org_id for share;
  if not found or v_order.supplier_id is null or not exists (
    select 1 from public.purchase_order_items i
    where i.purchase_order_id = v_order.id and i.product_id = v_lot.product_id
  ) then
    raise exception 'La compra no contiene el producto del lote';
  end if;
  select * into v_invoice from public.supplier_invoices i
    where i.id = p_invoice_id and i.organization_id = p_org_id
      and i.supplier_id = v_order.supplier_id and i.status = 'REGISTERED'
      and (i.purchase_order_id = v_order.id or exists (
        select 1 from public.supplier_invoice_purchase_orders link
        where link.supplier_invoice_id = i.id
          and link.purchase_order_id = v_order.id and link.organization_id = p_org_id
      )) for update;
  if not found then
    raise exception 'La factura no está registrada y vinculada a la compra';
  end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity >= 'Infinity'::numeric
    or p_quantity <> v_opening.quantity
    or p_net is null or p_net < 0 or p_net >= 'Infinity'::numeric
    or p_vat is null or p_vat < 0 or p_vat >= 'Infinity'::numeric
    or p_internal_tax is null or p_internal_tax < 0 or p_internal_tax >= 'Infinity'::numeric
    or p_net <> trunc(p_net, 2) or p_vat <> trunc(p_vat, 2)
    or p_internal_tax <> trunc(p_internal_tax, 2) then
    raise exception 'Cantidad o importes de apertura inválidos';
  end if;
  select * into v_existing from public.kardex_invoice_costs c
    where c.organization_id = p_org_id and c.lot_id = p_lot_id for update;
  if found then
    if v_existing.confirmed_at is distinct from p_expected_at then
      raise exception 'La asignación cambió; actualizá el lote';
    end if;
    if nullif(btrim(p_reason), '') is null then
      raise exception 'La corrección requiere un motivo';
    end if;
    insert into public.kardex_invoice_cost_history (
      organization_id, lot_id, previous_confirmation, reason, changed_by
    ) values (p_org_id, p_lot_id, to_jsonb(v_existing), btrim(p_reason), v_actor);
  elsif p_expected_at is not null then
    raise exception 'La asignación todavía no existe';
  end if;
  select coalesce(sum(c.net_amount), 0),
         coalesce(sum(c.vat_amount + c.internal_tax_amount), 0)
    into v_allocated_net, v_allocated_taxes
  from public.kardex_invoice_costs c
  where c.organization_id = p_org_id and c.supplier_invoice_id = p_invoice_id
    and c.lot_id <> p_lot_id;
  v_allocated_net := v_allocated_net + coalesce((
    select sum(c.net_amount) from public.kardex_receipt_invoice_costs c
    where c.organization_id = p_org_id and c.supplier_invoice_id = p_invoice_id
  ), 0) + coalesce((
    select sum(c.net_amount) from public.lot_purchase_invoice_costs c
    join public.lot_purchase_cost_snapshots s on s.id = c.snapshot_id
      and s.organization_id = p_org_id where c.supplier_invoice_id = p_invoice_id
  ), 0);
  v_allocated_taxes := v_allocated_taxes + coalesce((
    select sum(c.vat_amount + c.internal_tax_amount)
    from public.kardex_receipt_invoice_costs c
    where c.organization_id = p_org_id and c.supplier_invoice_id = p_invoice_id
  ), 0) + coalesce((
    select sum(c.vat_amount + c.internal_tax_amount)
    from public.lot_purchase_invoice_costs c
    join public.lot_purchase_cost_snapshots s on s.id = c.snapshot_id
      and s.organization_id = p_org_id where c.supplier_invoice_id = p_invoice_id
  ), 0);
  if v_allocated_net + p_net > v_invoice.subtotal_amount
    or v_allocated_taxes + p_vat + p_internal_tax > v_invoice.tax_amount then
    raise exception 'Los importes asignados exceden la factura';
  end if;
  insert into public.kardex_invoice_costs (
    organization_id, lot_id, purchase_order_id, supplier_invoice_id,
    received_quantity, net_amount, vat_amount, internal_tax_amount,
    confirmed_by, correction_reason
  ) values (
    p_org_id, p_lot_id, p_purchase_order_id, p_invoice_id,
    p_quantity, p_net, p_vat, p_internal_tax, v_actor, nullif(btrim(p_reason), '')
  ) on conflict (organization_id, lot_id) do update set
    purchase_order_id = excluded.purchase_order_id,
    supplier_invoice_id = excluded.supplier_invoice_id,
    received_quantity = excluded.received_quantity,
    net_amount = excluded.net_amount,
    vat_amount = excluded.vat_amount,
    internal_tax_amount = excluded.internal_tax_amount,
    confirmed_at = clock_timestamp(),
    confirmed_by = excluded.confirmed_by,
    correction_reason = excluded.correction_reason;
end;
$$;

revoke all on function public.confirm_kardex_invoice_cost(
  uuid, uuid, uuid, uuid, numeric, numeric, numeric, numeric, text, timestamptz
) from public, anon, authenticated;
revoke all on function public.confirm_kardex_receipt_invoice_cost(
  uuid, uuid, uuid, text, numeric, numeric, numeric, text, timestamptz
) from public, anon, authenticated;
revoke all on function public.confirm_kardex_opening_invoice_cost(
  uuid, uuid, uuid, uuid, numeric, numeric, numeric, numeric, text, timestamptz
) from public, anon, authenticated;
grant execute on function public.confirm_kardex_receipt_invoice_cost(
  uuid, uuid, uuid, text, numeric, numeric, numeric, text, timestamptz
) to authenticated;
grant execute on function public.confirm_kardex_opening_invoice_cost(
  uuid, uuid, uuid, uuid, numeric, numeric, numeric, numeric, text, timestamptz
) to authenticated;

commit;
