begin;

-- NULL marks old lines that can use the current catalog factor as an estimate.
-- Zero on new lines means there was no usable factor when the line was saved.
alter table public.sales_order_items
  add column product_weight_per_unit_snapshot numeric;

-- The atomic sale editor deletes and reinserts lines with their original IDs.
-- Keep the captured factor for the lifetime of the sale, not the physical row.
create schema if not exists private;

create table private.sales_line_weight_snapshots (
  organization_id uuid not null,
  sales_order_id uuid not null,
  line_id uuid not null,
  product_id uuid not null,
  weight_per_unit numeric not null,
  primary key (organization_id, sales_order_id, line_id),
  foreign key (organization_id, sales_order_id)
    references public.sales_orders (organization_id, id) on delete cascade
);

alter table private.sales_line_weight_snapshots enable row level security;
revoke all on table private.sales_line_weight_snapshots
  from public, anon, authenticated, service_role;

create function public.snapshot_sales_line_weight_per_unit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_factor numeric;
begin
  if tg_op = 'UPDATE' then
    if new.product_id is not distinct from old.product_id
       and new.sales_order_id is not distinct from old.sales_order_id
       and new.organization_id is not distinct from old.organization_id then
      new.product_weight_per_unit_snapshot := old.product_weight_per_unit_snapshot;
      return new;
    end if;
  end if;

  if new.product_id is null then
    new.product_weight_per_unit_snapshot := 0;
    return new;
  end if;

  select w.weight_per_unit into new.product_weight_per_unit_snapshot
    from private.sales_line_weight_snapshots w
   where w.organization_id = new.organization_id
     and w.sales_order_id = new.sales_order_id
     and w.line_id = new.id
     and w.product_id = new.product_id;

  if found then
    return new;
  end if;

  select p.weight_per_unit
    into current_factor
    from public.products p
   where p.id = new.product_id
     and p.organization_id = new.organization_id
     and p.weight_per_unit > 0
     and p.weight_per_unit < 'Infinity'::numeric;

  insert into private.sales_line_weight_snapshots as w (
    organization_id, sales_order_id, line_id, product_id, weight_per_unit
  ) values (
    new.organization_id, new.sales_order_id, new.id, new.product_id,
    coalesce(current_factor, 0)
  )
  on conflict (organization_id, sales_order_id, line_id) do update set
    product_id = excluded.product_id,
    weight_per_unit = case when w.product_id = excluded.product_id
      then w.weight_per_unit else excluded.weight_per_unit end
  returning w.weight_per_unit into new.product_weight_per_unit_snapshot;

  return new;
end;
$$;

revoke all on function public.snapshot_sales_line_weight_per_unit()
  from public, anon, authenticated;

create trigger snapshot_sales_line_weight_per_unit
before insert or update of id, product_id, organization_id, sales_order_id, product_weight_per_unit_snapshot
on public.sales_order_items
for each row execute function public.snapshot_sales_line_weight_per_unit();

notify pgrst, 'reload schema';

commit;
