begin;

do $$
begin
  if to_regtype('public.purchase_discount_method') is null
    or to_regclass('public.supplier_invoice_purchase_orders') is null
    or to_regprocedure('public.purchase_item_tax_access(uuid,boolean)') is null
    or to_regprocedure('public.can_read_supplier_invoice(uuid,uuid)') is null
    or to_regprocedure('public.assert_supplier_invoice_write(uuid,uuid,boolean)') is null
    or to_regprocedure('public.get_current_user_warehouse_scope()') is null then
    raise exception 'Faltan las migraciones base de descuentos, facturas o depósitos';
  end if;
end;
$$;

-- Opt-in per organization. Capturing history never recalculates old lots.
create table public.purchase_cost_list_snapshots (
  organization_id uuid not null references public.organizations(id),
  purchase_order_id uuid not null references public.purchase_orders(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id),
  product_id uuid not null references public.products(id),
  purchase_date date not null,
  captured_at timestamptz not null default now(),
  price_list_id uuid,
  price_list_name text,
  valid_from date,
  currency text,
  list_price numeric,
  net_price numeric,
  habitual_discount_method public.purchase_discount_method,
  habitual_discounts numeric[],
  primary key (purchase_order_id, supplier_id, product_id)
);

create table public.lot_purchase_cost_snapshots (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  purchase_receipt_item_id uuid not null references public.purchase_receipt_items(id),
  product_id uuid not null references public.products(id),
  received_at timestamptz not null,
  quantity numeric not null check (quantity > 0 and quantity < 'Infinity'::numeric),
  stock_unit public.unit_of_measure_type not null,
  units_per_box numeric check (units_per_box > 0 and units_per_box < 'Infinity'::numeric),
  receipt_currency text not null,
  receipt_unit_cost numeric not null check (receipt_unit_cost >= 0 and receipt_unit_cost < 'Infinity'::numeric),
  volume_discount_percentage numeric not null check (volume_discount_percentage between 0 and 100),
  goods_discount_percentage numeric not null check (goods_discount_percentage between 0 and 100),
  prompt_payment_discount_percentage numeric not null check (prompt_payment_discount_percentage between 0 and 100),
  post_invoice_discounts_include_taxes boolean not null,
  list_reference jsonb check (list_reference is null or jsonb_typeof(list_reference) = 'object')
);

create table public.lot_purchase_cost_balances (
  lot_id uuid primary key references public.product_lots(id) on delete cascade,
  snapshot_id uuid not null references public.lot_purchase_cost_snapshots(id)
);
create index lot_purchase_cost_snapshots_receipt_idx
  on public.lot_purchase_cost_snapshots (purchase_receipt_item_id);
create index lot_purchase_cost_balances_snapshot_idx
  on public.lot_purchase_cost_balances (snapshot_id);

-- Invoice amounts are entered/confirmed independently of the receipt. Store the
-- exact amounts attributable to the original quantity of the snapshot, not values
-- recalculated from the currently available stock or from invoice header totals.
create table public.lot_purchase_invoice_costs (
  snapshot_id uuid primary key references public.lot_purchase_cost_snapshots(id),
  supplier_invoice_id uuid references public.supplier_invoices(id) on delete set null,
  invoice_reference text not null,
  invoice_date date not null,
  invoice_line_reference text not null check (btrim(invoice_line_reference) <> ''),
  currency text not null,
  net_amount numeric not null check (net_amount >= 0 and net_amount < 'Infinity'::numeric and net_amount = trunc(net_amount, 2)),
  vat_amount numeric not null check (vat_amount >= 0 and vat_amount < 'Infinity'::numeric and vat_amount = trunc(vat_amount, 2)),
  internal_tax_amount numeric not null check (internal_tax_amount >= 0 and internal_tax_amount < 'Infinity'::numeric and internal_tax_amount = trunc(internal_tax_amount, 2)),
  confirmed_by uuid not null references auth.users(id),
  confirmed_at timestamptz not null default now()
);
create index lot_purchase_invoice_costs_invoice_idx
  on public.lot_purchase_invoice_costs (supplier_invoice_id);

alter table public.purchase_cost_list_snapshots enable row level security;
alter table public.lot_purchase_cost_snapshots enable row level security;
alter table public.lot_purchase_cost_balances enable row level security;
alter table public.lot_purchase_invoice_costs enable row level security;
revoke all on public.purchase_cost_list_snapshots, public.lot_purchase_cost_snapshots,
  public.lot_purchase_cost_balances, public.lot_purchase_invoice_costs from public, anon, authenticated, service_role;
grant select on public.lot_purchase_cost_snapshots, public.lot_purchase_cost_balances,
  public.lot_purchase_invoice_costs to authenticated, service_role;

create function public.capture_purchase_cost_list_snapshots(p_org_id uuid, p_order_id uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.purchase_cost_list_snapshots (
    organization_id, purchase_order_id, supplier_id, product_id, purchase_date,
    price_list_id, price_list_name, valid_from, currency, list_price, net_price,
    habitual_discount_method, habitual_discounts
  )
  select distinct o.organization_id, o.id, o.supplier_id, p.id, o.purchase_date,
    ref.id, ref.name, ref.valid_from, ref.currency, ref.list_price, ref.cost_price,
    ref.habitual_discount_method, ref.discounts
  from public.purchase_orders o
  join public.organization_settings st on st.organization_id = o.organization_id
    and st.settings->'lot_cost_tracking_enabled' = 'true'::jsonb
  join public.purchase_order_items line on line.purchase_order_id = o.id and line.organization_id = o.organization_id
  join public.products p on p.id = line.product_id and p.organization_id = o.organization_id
    and not coalesce(p.has_variants, false)
  left join lateral (
    select pl.id, pl.name, pl.valid_from, coalesce(li.currency, pl.currency) as currency,
      coalesce(li.list_price, li.cost_price) as list_price, li.cost_price, pl.habitual_discount_method,
      array[li.discount_1_percentage, li.discount_2_percentage, li.discount_3_percentage,
        li.discount_4_percentage, li.discount_5_percentage]::numeric[] as discounts
    from public.price_lists pl
    join public.price_list_items li on li.price_list_id = pl.id and li.product_id = p.id
    where pl.organization_id = o.organization_id and pl.supplier_id = o.supplier_id
      and pl.valid_from <= o.purchase_date and pl.replaced_by_list_id is null
      -- Do not reconstruct a past version from today's editable price rows.
      and o.purchase_date = (now() at time zone 'America/Argentina/Buenos_Aires')::date
    order by pl.valid_from desc, pl.created_at desc nulls last, pl.id desc, li.id desc
    limit 1
  ) ref on true
  where o.id = p_order_id and o.organization_id = p_org_id and o.status = 'ORDERED'
    and o.supplier_id is not null
  on conflict (purchase_order_id, supplier_id, product_id) do nothing;
$$;

create function public.capture_received_lot_cost(
  p_org_id uuid, p_receipt_id uuid, p_item_id uuid, p_lot_id uuid, p_quantity numeric
)
returns void language plpgsql security definer set search_path = '' as $$
declare v_snapshot_id uuid;
begin
  if not exists (select 1 from public.organization_settings st
    where st.organization_id = p_org_id and st.settings->'lot_cost_tracking_enabled' = 'true'::jsonb) then
    return;
  end if;
  insert into public.lot_purchase_cost_snapshots (
    organization_id, purchase_receipt_item_id, product_id, received_at, quantity,
    stock_unit, units_per_box, receipt_currency, receipt_unit_cost,
    volume_discount_percentage, goods_discount_percentage, prompt_payment_discount_percentage,
    post_invoice_discounts_include_taxes, list_reference
  )
  select r.organization_id, r.id, r.product_id, pr.received_at, p_quantity,
    p.unit_of_measure, case when p.unit_of_measure = 'CAJA' then p.units_per_box end, o.currency, r.unit_cost,
    line.post_invoice_volume_discount_percentage, line.post_invoice_goods_discount_percentage,
    line.post_invoice_prompt_payment_discount_percentage, line.post_invoice_discounts_include_taxes,
    case when ref.price_list_id is not null then
      to_jsonb(ref) - 'organization_id' - 'purchase_order_id' - 'supplier_id' - 'product_id' end
  from public.purchase_receipt_items r
  join public.purchase_receipts pr on pr.id = r.receipt_id and pr.organization_id = r.organization_id
  join public.purchase_orders o on o.id = r.purchase_order_id and o.organization_id = r.organization_id
  join public.purchase_order_items line on line.id = r.purchase_order_item_id
    and line.purchase_order_id = o.id and line.organization_id = o.organization_id and line.product_id = r.product_id
  join public.product_lots l on l.id = p_lot_id and l.product_id = r.product_id
    and l.organization_id = r.organization_id and l.warehouse_id = pr.warehouse_id and l.product_variant_id is null
  join public.products p on p.id = r.product_id and p.organization_id = r.organization_id
    and not coalesce(p.has_variants, false)
  left join public.purchase_cost_list_snapshots ref on ref.purchase_order_id = o.id
    and ref.organization_id = o.organization_id and ref.product_id = r.product_id and ref.supplier_id = o.supplier_id
    and ref.purchase_date = o.purchase_date
  where r.organization_id = p_org_id and r.receipt_id = p_receipt_id and r.purchase_order_item_id = p_item_id
  returning id into strict v_snapshot_id;

  insert into public.lot_purchase_cost_balances (lot_id, snapshot_id) values (p_lot_id, v_snapshot_id);
end;
$$;

-- Keep the reference attached to this lot identity. Splits between warehouses
-- are represented by new balances through the existing transfer transaction.
create function public.guard_lot_purchase_cost_identity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.organization_id, new.product_id, new.product_variant_id) is distinct from
     (old.organization_id, old.product_id, old.product_variant_id)
    and exists (select 1 from public.lot_purchase_cost_balances b where b.lot_id = old.id) then
    raise exception 'No se puede cambiar el producto u organización de un lote con costo histórico';
  end if;
  return new;
end;
$$;
create trigger guard_lot_purchase_cost_identity
before update of organization_id, product_id, product_variant_id on public.product_lots
for each row execute function public.guard_lot_purchase_cost_identity();

revoke all on function public.capture_purchase_cost_list_snapshots(uuid, uuid),
  public.capture_received_lot_cost(uuid, uuid, uuid, uuid, numeric),
  public.guard_lot_purchase_cost_identity()
  from public, anon, authenticated, service_role;

-- Retain the deployed RPC signatures, permission checks and transactional flow.
-- Each anchor must match exactly once; drift aborts the migration atomically.
do $migration$
declare
  v_definition text;
  v_pattern text;
  v_count integer;
begin
  v_definition := pg_get_functiondef('public.persist_purchase_fiscal_state(uuid,uuid,text,jsonb,jsonb,jsonb,numeric,numeric,numeric,numeric,numeric,jsonb,uuid,date,date,text,public.purchase_order_status,date)'::regprocedure);
  v_pattern := '\mreturn\s+v_order\s*;';
  select count(*) into v_count from regexp_matches(v_definition, v_pattern, 'gi');
  if v_count <> 1 or position('public.persist_purchase_line_discounts(' in v_definition) = 0 then
    raise exception 'Falta la integración de descuentos o cambió el cierre fiscal de compra';
  end if;
  execute regexp_replace(v_definition, v_pattern, $replacement$
    if p_mode in ('replace', 'confirm') then
      perform public.capture_purchase_cost_list_snapshots(p_org_id, p_purchase_order_id);
    end if;
    return v_order;
  $replacement$, 'i');

  v_definition := pg_get_functiondef('public.apply_warehouse_purchase_receipt(uuid,uuid,uuid,uuid,jsonb,boolean,jsonb)'::regprocedure);
  v_pattern := '(v_actor,\s*''PURCHASE'',\s*p_receipt_id,\s*v_index\s*\);\s*end loop;\s*end if;\s*end loop;)';
  select count(*) into v_count from regexp_matches(v_definition, v_pattern, 'gi');
  if v_count <> 1 then raise exception 'Cambió el registro del lote simple en la recepción'; end if;
  execute regexp_replace(v_definition, v_pattern, $replacement$
    v_actor, 'PURCHASE', p_receipt_id, v_index
    );
    perform public.capture_received_lot_cost(p_org_id, p_receipt_id, v_line.item_id, v_lot.id, v_quantity);
    end loop;
    end if;
    end loop;
  $replacement$, 'i');

  v_definition := pg_get_functiondef('public.create_stock_transfer(uuid,uuid,uuid,jsonb,text,uuid)'::regprocedure);
  v_pattern := '\mv_source_stock\s+numeric\s*;';
  select count(*) into v_count from regexp_matches(v_definition, v_pattern, 'gi');
  if v_count <> 1 then raise exception 'Cambió la declaración de la transferencia de stock'; end if;
  v_definition := regexp_replace(v_definition, v_pattern,
    'v_source_stock numeric; v_cost_snapshot_id uuid;', 'i');
  v_pattern := '\mselect\s+count\(\*\)\s+from\s+public[.]product_lots\s+where';
  select count(*) into v_count from regexp_matches(v_definition, v_pattern, 'gi');
  if v_count <> 1 then raise exception 'Cambió la selección de saldos de destino'; end if;
  v_definition := regexp_replace(v_definition, '(if\s+\(select\s+count\(\*\)\s+from\s+public[.]product_lots)', $replacement$
    select b.snapshot_id into v_cost_snapshot_id from public.lot_purchase_cost_balances b where b.lot_id = v_source.id;
    \1
  $replacement$, 'i');
  v_pattern := 'expiration_date\s+is\s+not\s+distinct\s+from\s+v_source[.]expiration_date';
  select count(*) into v_count from regexp_matches(v_definition, v_pattern, 'gi');
  if v_count <> 2 then raise exception 'Cambió la identidad del lote de destino'; end if;
  v_definition := regexp_replace(v_definition, v_pattern, $replacement$
    expiration_date is not distinct from v_source.expiration_date
    and (select b.snapshot_id from public.lot_purchase_cost_balances b where b.lot_id = product_lots.id)
      is not distinct from v_cost_snapshot_id
  $replacement$, 'gi');
  v_pattern := 'returning\s+\*\s+into\s+v_destination\s*;';
  select count(*) into v_count from regexp_matches(v_definition, v_pattern, 'gi');
  if v_count <> 1 then raise exception 'Cambió el alta del saldo de destino'; end if;
  execute regexp_replace(v_definition, v_pattern, $replacement$
    returning * into v_destination;
    if v_cost_snapshot_id is not null then
      insert into public.lot_purchase_cost_balances (lot_id, snapshot_id) values (v_destination.id, v_cost_snapshot_id);
    end if;
  $replacement$, 'i');

  -- Returns already target the original lot when its warehouse is active.
  -- In the fallback path they must choose a balance with the same cost origin.
  v_definition := pg_get_functiondef('public.apply_stock_reentries(uuid,uuid,jsonb,boolean)'::regprocedure);
  v_pattern := '\mv_candidate_count\s+bigint\s*;';
  select count(*) into v_count from regexp_matches(v_definition, v_pattern, 'gi');
  if v_count <> 1 then raise exception 'Cambió la declaración de reingresos de stock'; end if;
  v_definition := regexp_replace(v_definition, v_pattern,
    'v_candidate_count bigint; v_cost_snapshot_id uuid;', 'i');
  v_pattern := 'select\s+count\(\*\)\s+into\s+v_candidate_count\s+from\s+public[.]product_lots';
  select count(*) into v_count from regexp_matches(v_definition, v_pattern, 'gi');
  if v_count <> 1 then raise exception 'Cambió la selección de saldos de reingreso'; end if;
  v_definition := regexp_replace(v_definition, '(' || v_pattern || ')', $replacement$
    select b.snapshot_id into v_cost_snapshot_id from public.lot_purchase_cost_balances b where b.lot_id = v_source.id;
    \1
  $replacement$, 'i');
  v_pattern := 'expiration_date\s+is\s+not\s+distinct\s+from\s+v_source[.]expiration_date';
  select count(*) into v_count from regexp_matches(v_definition, v_pattern, 'gi');
  if v_count <> 2 then raise exception 'Cambió la identidad del lote de reingreso'; end if;
  v_definition := regexp_replace(v_definition, v_pattern, $replacement$
    expiration_date is not distinct from v_source.expiration_date
    and (select b.snapshot_id from public.lot_purchase_cost_balances b where b.lot_id = product_lots.id)
      is not distinct from v_cost_snapshot_id
  $replacement$, 'gi');
  v_pattern := 'returning\s+\*\s+into\s+v_destination\s*;';
  select count(*) into v_count from regexp_matches(v_definition, v_pattern, 'gi');
  if v_count <> 1 then raise exception 'Cambió el alta del lote de reingreso'; end if;
  execute regexp_replace(v_definition, v_pattern, $replacement$
    returning * into v_destination;
    if v_cost_snapshot_id is not null then
      insert into public.lot_purchase_cost_balances (lot_id, snapshot_id) values (v_destination.id, v_cost_snapshot_id);
    end if;
  $replacement$, 'i');
end;
$migration$;

-- BEGIN lot cost lifecycle (also applied to dev, where the base already exists).
-- Keep capture conditional without changing the stock operations themselves.
do $capture$
declare v_definition text;
begin
  v_definition := pg_get_functiondef('public.capture_purchase_cost_list_snapshots(uuid,uuid)'::regprocedure);
  if strpos(v_definition, 'from public.purchase_orders o') = 0 then
    raise exception 'Cambió la función de captura de lista';
  end if;
  execute replace(v_definition, 'from public.purchase_orders o',
    'from public.purchase_orders o join public.organizations org on org.id = o.organization_id and org.is_active');

  v_definition := pg_get_functiondef('public.capture_received_lot_cost(uuid,uuid,uuid,uuid,numeric)'::regprocedure);
  if strpos(v_definition, 'from public.organization_settings st') = 0 then
    raise exception 'Cambió la función de captura de recepción';
  end if;
  execute replace(v_definition, 'from public.organization_settings st',
    'from public.organization_settings st join public.organizations org on org.id = st.organization_id and org.is_active');
end;
$capture$;

create table public.lot_purchase_invoice_cost_history (
  id bigint generated always as identity primary key,
  snapshot_id uuid not null references public.lot_purchase_cost_snapshots(id),
  previous_confirmation jsonb not null,
  changed_by uuid not null,
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  changed_at timestamptz not null default clock_timestamp()
);
create index lot_purchase_invoice_cost_history_snapshot_idx
  on public.lot_purchase_invoice_cost_history (snapshot_id, id);
alter table public.lot_purchase_invoice_cost_history enable row level security;
revoke all on public.lot_purchase_invoice_cost_history from public, anon, authenticated, service_role;

create function public.can_read_lot_purchase_cost(p_snapshot_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.lot_purchase_cost_snapshots s
    join public.purchase_receipt_items r on r.id = s.purchase_receipt_item_id
      and r.organization_id = s.organization_id
    join public.purchase_orders po on po.id = r.purchase_order_id and po.organization_id = s.organization_id
    join public.organizations o on o.id = s.organization_id and o.is_active
    join public.organization_settings st on st.organization_id = o.id
      and st.settings->'lot_cost_tracking_enabled' = 'true'::jsonb
    where s.id = p_snapshot_id and public.can_read_supplier_invoice(o.id, po.created_by)
      and exists (
        select 1 from public.lot_purchase_cost_balances b
        join public.product_lots l on l.id = b.lot_id and l.organization_id = s.organization_id
          and l.product_id = s.product_id
        join public.get_current_user_warehouse_scope() w
          on w.organization_id = l.organization_id and w.warehouse_id = l.warehouse_id
        where b.snapshot_id = s.id
      )
  );
$$;
revoke all on function public.can_read_lot_purchase_cost(uuid) from public, anon, authenticated, service_role;
grant execute on function public.can_read_lot_purchase_cost(uuid) to authenticated;

create policy lot_purchase_cost_balances_read on public.lot_purchase_cost_balances
  for select to authenticated using (
    exists (select 1 from public.product_lots l
      join public.get_current_user_warehouse_scope() w
        on w.organization_id = l.organization_id and w.warehouse_id = l.warehouse_id
      where l.id = lot_purchase_cost_balances.lot_id)
    and public.can_read_lot_purchase_cost(snapshot_id)
  );

create policy lot_purchase_cost_snapshots_read on public.lot_purchase_cost_snapshots
  for select to authenticated using (exists (
    select 1 from public.lot_purchase_cost_balances b where b.snapshot_id = lot_purchase_cost_snapshots.id
  ));

create policy lot_purchase_invoice_costs_read on public.lot_purchase_invoice_costs
  for select to authenticated using (exists (
    select 1 from public.lot_purchase_cost_snapshots s
    join public.purchase_receipt_items r on r.id = s.purchase_receipt_item_id and r.organization_id = s.organization_id
    join public.purchase_orders o on o.id = r.purchase_order_id and o.organization_id = r.organization_id
    join public.supplier_invoices i on i.id = lot_purchase_invoice_costs.supplier_invoice_id
      and i.organization_id = s.organization_id and i.supplier_id = o.supplier_id and i.status = 'REGISTERED'
    where s.id = lot_purchase_invoice_costs.snapshot_id
      and public.can_read_supplier_invoice(i.organization_id, i.created_by)
      and (i.purchase_order_id = o.id or exists (
        select 1 from public.supplier_invoice_purchase_orders link
        where link.supplier_invoice_id = i.id and link.purchase_order_id = o.id
          and link.organization_id = s.organization_id))
  ));

create function public.confirm_lot_purchase_invoice_cost(
  p_snapshot_id uuid, p_supplier_invoice_id uuid, p_invoice_line_reference text,
  p_net_amount numeric, p_vat_amount numeric, p_internal_tax_amount numeric,
  p_reason text default null, p_expected_confirmed_at timestamptz default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_snapshot public.lot_purchase_cost_snapshots%rowtype;
  v_invoice public.supplier_invoices%rowtype;
  v_order public.purchase_orders%rowtype;
  v_saved public.lot_purchase_invoice_costs%rowtype;
  v_allocated_net numeric;
  v_allocated_tax numeric;
  v_actor uuid := auth.uid();
  v_line text := nullif(btrim(p_invoice_line_reference), '');
  v_reason text := nullif(btrim(p_reason), '');
  v_now timestamptz;
begin
  if v_actor is null or not public.can_read_lot_purchase_cost(p_snapshot_id) then
    raise exception using errcode = '42501', message = 'Sin acceso al costo del lote';
  end if;
  select * into strict v_snapshot from public.lot_purchase_cost_snapshots where id = p_snapshot_id for update;
  if not public.purchase_item_tax_access(v_snapshot.organization_id, true)
    or not exists (select 1 from public.lot_purchase_cost_balances b
      join public.product_lots l on l.id = b.lot_id and l.organization_id = v_snapshot.organization_id
        and l.product_id = v_snapshot.product_id
      join public.get_current_user_warehouse_scope() w on w.organization_id = l.organization_id and w.warehouse_id = l.warehouse_id
      where b.snapshot_id = v_snapshot.id and l.quantity_available > 0) then
    raise exception using errcode = '42501', message = 'Sin acceso a un saldo del lote con stock';
  end if;
  if v_line is null or char_length(v_line) > 100 or char_length(v_reason) > 500
    or exists (select 1 from unnest(array[p_net_amount, p_vat_amount, p_internal_tax_amount]) amount
      where amount is null or amount < 0 or amount >= 'Infinity'::numeric or amount <> trunc(amount, 2)) then
    raise exception 'Renglón, importes o motivo inválidos';
  end if;

  -- Match the purchase-before-invoice lock order of invoice registration, relinking and deletion.
  select o.* into strict v_order from public.purchase_receipt_items r
  join public.purchase_orders o on o.id = r.purchase_order_id and o.organization_id = r.organization_id
  where r.id = v_snapshot.purchase_receipt_item_id and r.organization_id = v_snapshot.organization_id
  for update of o;
  if not public.can_read_lot_purchase_cost(p_snapshot_id) then
    raise exception using errcode = '42501', message = 'Sin acceso al costo del lote';
  end if;
  perform public.assert_supplier_invoice_write(v_order.organization_id, v_order.created_by, true);
  select * into v_saved from public.lot_purchase_invoice_costs where snapshot_id = p_snapshot_id;
  perform 1 from public.supplier_invoices i where i.organization_id = v_order.organization_id
    and i.id in (p_supplier_invoice_id, v_saved.supplier_invoice_id) order by i.id for update;
  select * into v_saved from public.lot_purchase_invoice_costs where snapshot_id = p_snapshot_id;
  select * into v_invoice from public.supplier_invoices i where i.id = p_supplier_invoice_id
    and i.organization_id = v_order.organization_id and i.supplier_id = v_order.supplier_id
    and i.status = 'REGISTERED';
  if not found or not public.can_read_supplier_invoice(v_invoice.organization_id, v_invoice.created_by)
    or not (v_invoice.purchase_order_id is not distinct from v_order.id or exists (
      select 1 from public.supplier_invoice_purchase_orders link
      where link.supplier_invoice_id = v_invoice.id and link.purchase_order_id = v_order.id
        and link.organization_id = v_order.organization_id)) then
    raise exception 'La factura registrada debe estar vinculada a la compra del lote';
  end if;
  perform public.assert_supplier_invoice_write(v_invoice.organization_id, v_invoice.created_by, true);

  if v_saved.snapshot_id is not null then
    if (v_saved.supplier_invoice_id, v_saved.invoice_line_reference, v_saved.net_amount,
        v_saved.vat_amount, v_saved.internal_tax_amount) is not distinct from
       (v_invoice.id, v_line, p_net_amount, p_vat_amount, p_internal_tax_amount) then
      return;
    end if;
    if p_expected_confirmed_at is distinct from v_saved.confirmed_at and (
      p_expected_confirmed_at is not null or exists (
        select 1 from public.supplier_invoices previous
        where previous.id = v_saved.supplier_invoice_id and previous.organization_id = v_order.organization_id
          and previous.supplier_id = v_order.supplier_id and previous.status = 'REGISTERED'
          and (previous.purchase_order_id = v_order.id or exists (
            select 1 from public.supplier_invoice_purchase_orders link
            where link.supplier_invoice_id = previous.id and link.purchase_order_id = v_order.id
              and link.organization_id = v_order.organization_id))
      )) then
      raise exception 'La confirmación anterior no está disponible o cambió; actualizá el detalle';
    end if;
    if v_reason is null then raise exception 'Indicá el motivo para corregir el costo facturado'; end if;
    if exists (select 1 from public.supplier_invoices previous
      where previous.id = v_saved.supplier_invoice_id and previous.organization_id = v_order.organization_id
        and not public.can_read_supplier_invoice(previous.organization_id, previous.created_by)) then
      raise exception using errcode = '42501', message = 'Sin acceso a la factura de la confirmación anterior';
    end if;
  elsif p_expected_confirmed_at is not null then
    raise exception 'La confirmación cambió; actualizá el detalle';
  end if;

  -- Keep existing allocations reserved even if a link is temporarily removed:
  -- relinking it must not make the invoice exceed its ceiling. A correction
  -- replaces its own amounts rather than consuming the ceiling twice.
  select coalesce(sum(c.net_amount), 0), coalesce(sum(c.vat_amount + c.internal_tax_amount), 0)
  into v_allocated_net, v_allocated_tax from public.lot_purchase_invoice_costs c
  join public.lot_purchase_cost_snapshots s on s.id = c.snapshot_id and s.organization_id = v_order.organization_id
  where c.supplier_invoice_id = v_invoice.id and c.snapshot_id <> v_snapshot.id;
  if v_allocated_net + p_net_amount > v_invoice.subtotal_amount
    or v_allocated_tax + p_vat_amount + p_internal_tax_amount > v_invoice.tax_amount then
    raise exception 'Los costos asignados superan el neto o los impuestos de la factura';
  end if;

  v_now := clock_timestamp();
  if v_saved.snapshot_id is not null then
    insert into public.lot_purchase_invoice_cost_history (snapshot_id, previous_confirmation, changed_by, reason, changed_at)
    values (v_snapshot.id, to_jsonb(v_saved), v_actor, v_reason, v_now);
  end if;
  insert into public.lot_purchase_invoice_costs (snapshot_id, supplier_invoice_id, invoice_reference,
    invoice_date, invoice_line_reference, currency, net_amount, vat_amount, internal_tax_amount, confirmed_by, confirmed_at)
  values (v_snapshot.id, v_invoice.id, concat_ws('-', v_invoice.invoice_type, v_invoice.point_of_sale,
    v_invoice.invoice_number), v_invoice.invoice_date, v_line, v_invoice.currency,
    p_net_amount, p_vat_amount, p_internal_tax_amount, v_actor, v_now)
  on conflict (snapshot_id) do update set supplier_invoice_id = excluded.supplier_invoice_id,
    invoice_reference = excluded.invoice_reference, invoice_date = excluded.invoice_date,
    invoice_line_reference = excluded.invoice_line_reference, currency = excluded.currency,
    net_amount = excluded.net_amount, vat_amount = excluded.vat_amount, internal_tax_amount = excluded.internal_tax_amount,
    confirmed_by = excluded.confirmed_by, confirmed_at = excluded.confirmed_at;
end;
$$;
revoke all on function public.confirm_lot_purchase_invoice_cost(uuid, uuid, text, numeric, numeric, numeric, text, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.confirm_lot_purchase_invoice_cost(uuid, uuid, text, numeric, numeric, numeric, text, timestamptz)
  to authenticated;
-- END lot cost lifecycle

commit;
