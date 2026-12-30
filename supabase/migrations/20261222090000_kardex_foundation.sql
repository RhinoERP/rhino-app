-- Kardex is independent of Consolidado de costos. All writes are part of the
-- corresponding inventory transaction; existing stock and pricing are untouched.
begin;

create table public.kardex_activations (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  started_at timestamptz not null default clock_timestamp(),
  created_by uuid not null references auth.users(id)
);

create table public.kardex_openings (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  lot_id uuid not null references public.product_lots(id),
  product_id uuid not null references public.products(id),
  warehouse_id uuid not null references public.warehouses(id),
  product_variant_id uuid references public.product_variants(id),
  quantity numeric not null,
  unit_quantity numeric not null,
  list_unit_cost numeric,
  list_currency text,
  captured_at timestamptz not null,
  primary key (organization_id, lot_id),
  check (quantity >= 0 and unit_quantity >= 0),
  check (list_unit_cost is null or list_unit_cost >= 0)
);
create index kardex_openings_product on public.kardex_openings
  (organization_id, product_id, warehouse_id);

-- Immutable prices at stock entry. The receipt cost is native to the receipt
-- currency; without a saved rate to ARS the ledger will mark it unresolved.
create table public.kardex_movement_costs (
  movement_id uuid primary key references public.stock_movements(id),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  lot_id uuid not null references public.product_lots(id),
  receipt_unit_cost numeric,
  receipt_currency text,
  list_unit_cost numeric,
  list_currency text,
  captured_at timestamptz not null default clock_timestamp(),
  check (receipt_unit_cost is null or receipt_unit_cost >= 0),
  check (list_unit_cost is null or list_unit_cost >= 0)
);
create index kardex_movement_costs_lot on public.kardex_movement_costs
  (organization_id, lot_id, captured_at);

-- Organizations without Consolidado can confirm a supplier invoice cost for
-- a lot without enabling the Consolidado UI or changing its legacy tables.
create table public.kardex_invoice_costs (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  lot_id uuid not null references public.product_lots(id),
  purchase_order_id uuid not null references public.purchase_orders(id),
  supplier_invoice_id uuid not null references public.supplier_invoices(id),
  received_quantity numeric not null check (received_quantity > 0),
  net_amount numeric not null check (net_amount >= 0),
  vat_amount numeric not null check (vat_amount >= 0),
  internal_tax_amount numeric not null check (internal_tax_amount >= 0),
  confirmed_at timestamptz not null default clock_timestamp(),
  confirmed_by uuid not null references auth.users(id),
  correction_reason text,
  primary key (organization_id, lot_id)
);
create table public.kardex_invoice_cost_history (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  lot_id uuid not null references public.product_lots(id),
  previous_confirmation jsonb not null,
  reason text not null,
  changed_at timestamptz not null default clock_timestamp(),
  changed_by uuid not null references auth.users(id)
);

alter table public.kardex_activations enable row level security;
alter table public.kardex_openings enable row level security;
alter table public.kardex_movement_costs enable row level security;
alter table public.kardex_invoice_costs enable row level security;
alter table public.kardex_invoice_cost_history enable row level security;
revoke all on public.kardex_activations, public.kardex_openings,
  public.kardex_movement_costs, public.kardex_invoice_costs,
  public.kardex_invoice_cost_history from public, anon, authenticated;
grant select on public.kardex_activations, public.kardex_openings,
  public.kardex_movement_costs, public.kardex_invoice_costs,
  public.kardex_invoice_cost_history to service_role;

-- Capture every movement after activation, including outbound, so the Kardex
-- never guesses which pre-activation movement is part of the opening balance.
create function public.capture_kardex_entry_cost()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_match_count bigint := 0;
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
    -- More than one matching purchase line is ambiguous; keep the captured
    -- list instead of assigning a random line's unit cost.
    select count(*), min(r.unit_cost), min(o.currency)
      into v_match_count, v_receipt_unit_cost, v_receipt_currency
    from public.purchase_receipt_items r
    join public.product_lots l on l.id = new.lot_id
      and l.organization_id = new.organization_id
      and l.product_id = r.product_id
    join public.purchase_orders o on o.id = r.purchase_order_id
      and o.organization_id = r.organization_id
    where r.receipt_id = new.purchase_receipt_id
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
    movement_id, organization_id, lot_id, receipt_unit_cost,
    receipt_currency, list_unit_cost, list_currency
  ) values (
    new.id, new.organization_id, new.lot_id,
    case when v_match_count = 1 then v_receipt_unit_cost end,
    case when v_match_count = 1 then v_receipt_currency end,
    case when v_list_currency = 'ARS' then v_list_unit_cost end,
    v_list_currency
  );
  return new;
end;
$$;
create trigger capture_kardex_entry_cost_on_movement
after insert on public.stock_movements for each row
execute function public.capture_kardex_entry_cost();

-- Opening and activation must be atomic relative to stock writes. This short
-- one-time table lock prevents a movement from falling between the snapshot
-- and turning on capture. Schedule activation outside peak traffic.
create function public.activate_kardex(p_org_id uuid, p_method text default 'LOTE')
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  v_started timestamptz;
begin
  if auth.uid() is null or not public.has_warehouse_admin_access(p_org_id) then
    raise exception using errcode = '42501', message = 'Solo un administrador puede activar Kardex';
  end if;
  if p_method is null or p_method not in ('LOTE', 'PPP', 'PEPS') then
    raise exception 'Método Kardex inválido';
  end if;
  lock table public.stock_movements, public.product_lots in share row exclusive mode;
  select started_at into v_started from public.kardex_activations
  where organization_id = p_org_id;
  if found then
    return v_started;
  end if;
  v_started := clock_timestamp();
  insert into public.kardex_openings (
    organization_id, lot_id, product_id, warehouse_id, product_variant_id,
    quantity, unit_quantity, list_unit_cost, list_currency, captured_at
  )
  select l.organization_id, l.id, l.product_id, l.warehouse_id,
    l.product_variant_id, l.quantity_available,
    coalesce(l.unit_quantity_available, 0),
    case when p.currency = 'ARS' then p.cost_price end,
    p.currency, v_started
  from public.product_lots l
  left join public.products_with_price p on p.id = l.product_id
    and p.organization_id = l.organization_id
  where l.organization_id = p_org_id;
  insert into public.kardex_activations (organization_id, started_at, created_by)
  values (p_org_id, v_started, auth.uid());
  insert into public.organization_settings (organization_id, settings)
  values (p_org_id, jsonb_build_object('kardex_enabled', true, 'kardex_method', p_method))
  on conflict (organization_id) do update
    set settings = coalesce(organization_settings.settings, '{}'::jsonb) ||
      jsonb_build_object('kardex_enabled', true, 'kardex_method', p_method),
        updated_at = now();
  return v_started;
end;
$$;

create function public.confirm_kardex_invoice_cost(
  p_org_id uuid, p_lot_id uuid, p_purchase_order_id uuid,
  p_invoice_id uuid, p_quantity numeric, p_net numeric, p_vat numeric,
  p_internal_tax numeric, p_reason text default null,
  p_expected_at timestamptz default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_lot public.product_lots%rowtype;
  v_order public.purchase_orders%rowtype;
  v_invoice public.supplier_invoices%rowtype;
  v_existing public.kardex_invoice_costs%rowtype;
  v_actor uuid := auth.uid();
  v_allocated_net numeric;
  v_allocated_taxes numeric;
  v_received numeric;
begin
  if v_actor is null or not (
    public.has_warehouse_admin_access(p_org_id)
    or public.user_has_org_permission('purchases.manage', p_org_id)
    or public.user_has_org_permission('purchases.manage.all', p_org_id)
  ) then
    raise exception using errcode = '42501', message = 'Sin permiso para conciliar costos';
  end if;
  select * into v_lot from public.product_lots where id=p_lot_id
    and organization_id=p_org_id for share;
  if not found then
    raise exception using errcode='42501', message='Sin acceso al lote';
  end if;
  if not public.can_access_warehouse(p_org_id, v_lot.warehouse_id) then
    raise exception using errcode='42501', message='Sin acceso al lote';
  end if;
  if not exists (select 1 from public.kardex_activations a
      where a.organization_id=p_org_id) then
    raise exception 'Kardex no está activo';
  end if;
  if exists (select 1 from public.lot_purchase_cost_balances b
      where b.lot_id=p_lot_id) then
    raise exception 'Este lote se concilia desde Consolidado de costos';
  end if;
  select * into v_order from public.purchase_orders o
  where o.id=p_purchase_order_id and o.organization_id=p_org_id for share;
  if not found or v_order.supplier_id is null or not exists (
      select 1 from public.purchase_order_items i
      where i.purchase_order_id=v_order.id and i.product_id=v_lot.product_id
  ) then
    raise exception 'La compra no contiene el producto del lote';
  end if;
  select * into v_invoice from public.supplier_invoices i
  where i.id=p_invoice_id and i.organization_id=p_org_id
    and i.supplier_id=v_order.supplier_id and i.status='REGISTERED'
    and (i.purchase_order_id=v_order.id or exists (
      select 1 from public.supplier_invoice_purchase_orders link
      where link.supplier_invoice_id=i.id and link.purchase_order_id=v_order.id
        and link.organization_id=p_org_id
    )) for update;
  if not found then
    raise exception 'La factura no está registrada y vinculada a la compra';
  end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity >= 'Infinity'::numeric
    or p_net is null or p_net < 0 or p_net >= 'Infinity'::numeric
    or p_vat is null or p_vat < 0 or p_vat >= 'Infinity'::numeric
    or p_internal_tax is null or p_internal_tax < 0 or p_internal_tax >= 'Infinity'::numeric
    or p_net <> trunc(p_net, 2) or p_vat <> trunc(p_vat, 2)
    or p_internal_tax <> trunc(p_internal_tax, 2) then
    raise exception 'Cantidades o importes inválidos';
  end if;
  select coalesce(sum(m.new_stock-m.previous_stock),0) into v_received
  from public.stock_movements m
  where m.organization_id=p_org_id and m.lot_id=p_lot_id
    and m.new_stock>m.previous_stock and exists (
      select 1 from public.purchase_receipt_items r
      where r.receipt_id=m.purchase_receipt_id
        and r.product_id=v_lot.product_id
        and r.organization_id=p_org_id and r.purchase_order_id=v_order.id
    );
  if v_received > 0 and p_quantity > v_received then
    raise exception 'La cantidad confirmada excede los ingresos del lote';
  end if;
  if v_received = 0 and not exists (select 1 from public.kardex_openings o
      where o.organization_id=p_org_id and o.lot_id=p_lot_id
        and p_quantity<=o.quantity and o.quantity>0) then
    raise exception 'No hay cantidad de origen para esta conciliación';
  end if;
  select coalesce(sum(c.net_amount),0),
         coalesce(sum(c.vat_amount+c.internal_tax_amount),0)
    into v_allocated_net,v_allocated_taxes
  from public.kardex_invoice_costs c
  where c.organization_id=p_org_id and c.supplier_invoice_id=p_invoice_id
    and c.lot_id<>p_lot_id;
  v_allocated_net := v_allocated_net + coalesce((
    select sum(c.net_amount) from public.lot_purchase_invoice_costs c
    join public.lot_purchase_cost_snapshots s on s.id=c.snapshot_id
      and s.organization_id=p_org_id
    where c.supplier_invoice_id=p_invoice_id
  ),0);
  v_allocated_taxes := v_allocated_taxes + coalesce((
    select sum(c.vat_amount+c.internal_tax_amount)
    from public.lot_purchase_invoice_costs c
    join public.lot_purchase_cost_snapshots s on s.id=c.snapshot_id
      and s.organization_id=p_org_id
    where c.supplier_invoice_id=p_invoice_id
  ),0);
  if v_allocated_net+p_net>v_invoice.subtotal_amount
    or v_allocated_taxes+p_vat+p_internal_tax>v_invoice.tax_amount then
    raise exception 'Los importes asignados exceden la factura';
  end if;
  select * into v_existing from public.kardex_invoice_costs c
    where c.organization_id=p_org_id and c.lot_id=p_lot_id for update;
  if found then
    if v_existing.confirmed_at is distinct from p_expected_at then
      raise exception 'La conciliación cambió; actualizá el lote';
    end if;
    if nullif(btrim(p_reason), '') is null then
      raise exception 'La corrección requiere un motivo';
    end if;
    insert into public.kardex_invoice_cost_history
      (organization_id, lot_id, previous_confirmation, reason, changed_by)
    values (p_org_id, p_lot_id, to_jsonb(v_existing), p_reason, v_actor);
  elsif p_expected_at is not null then
    raise exception 'El lote aún no tiene costo facturado confirmado';
  end if;
  insert into public.kardex_invoice_costs (
    organization_id, lot_id, purchase_order_id, supplier_invoice_id,
    received_quantity, net_amount, vat_amount, internal_tax_amount,
    confirmed_by, correction_reason
  ) values (
    p_org_id,p_lot_id,p_purchase_order_id,p_invoice_id,p_quantity,p_net,
    p_vat,p_internal_tax,v_actor,nullif(btrim(p_reason),'')
  ) on conflict (organization_id,lot_id) do update set
    purchase_order_id=excluded.purchase_order_id,
    supplier_invoice_id=excluded.supplier_invoice_id,
    received_quantity=excluded.received_quantity,
    net_amount=excluded.net_amount,
    vat_amount=excluded.vat_amount,
    internal_tax_amount=excluded.internal_tax_amount,
    confirmed_at=clock_timestamp(),confirmed_by=excluded.confirmed_by,
    correction_reason=excluded.correction_reason;
end;
$$;

revoke all on function public.capture_kardex_entry_cost() from public, anon, authenticated;
revoke all on function public.activate_kardex(uuid, text) from public, anon, authenticated;
grant execute on function public.activate_kardex(uuid, text) to authenticated;
revoke all on function public.confirm_kardex_invoice_cost(
  uuid,uuid,uuid,uuid,numeric,numeric,numeric,numeric,text,timestamptz
) from public, anon, authenticated;
grant execute on function public.confirm_kardex_invoice_cost(
  uuid,uuid,uuid,uuid,numeric,numeric,numeric,numeric,text,timestamptz
) to authenticated;

commit;
