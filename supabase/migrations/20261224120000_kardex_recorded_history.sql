-- Register existing movements for active Kardex organizations without changing
-- stock, activation snapshots or any already captured valuation evidence.
begin;

create function public.backfill_kardex_recorded_history(
  p_org_id uuid, p_cutoff timestamptz
) returns void language sql security definer set search_path = '' as $$
  insert into public.kardex_movement_costs (
    movement_id, organization_id, lot_id, purchase_receipt_item_id,
    receipt_unit_cost, receipt_currency, captured_at
  )
  select m.id, m.organization_id, m.lot_id, item.id,
    case when item.unit_cost >= 0 and item.unit_cost < 'Infinity'::numeric
      then item.unit_cost end,
    orders.currency, m.created_at
  from public.stock_movements m
  join public.product_lots lot on lot.id = m.lot_id
    and lot.organization_id = m.organization_id
    and lot.warehouse_id = m.warehouse_id
  left join public.purchase_receipts receipt on m.new_stock > m.previous_stock
    and receipt.id = m.purchase_receipt_id
    and receipt.organization_id = m.organization_id
    and receipt.warehouse_id = m.warehouse_id
    and receipt.received_at <= p_cutoff
  left join public.purchase_receipt_items item on item.id =
    public.kardex_receipt_item_for_movement(receipt.id, m.purchase_receipt_movement_index)
    and item.receipt_id = receipt.id
    and item.organization_id = m.organization_id
    and item.purchase_order_id = receipt.purchase_order_id
    and item.product_id = lot.product_id
  left join public.purchase_orders orders on orders.id = item.purchase_order_id
    and orders.organization_id = item.organization_id
  where m.organization_id = p_org_id and m.created_at < p_cutoff
    and not exists (select 1 from public.kardex_movement_costs c where c.movement_id = m.id)
  on conflict (movement_id) do nothing;
$$;

create function public.backfill_kardex_history_on_activation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.backfill_kardex_recorded_history(new.organization_id, new.started_at);
  return new;
end;
$$;

revoke all on function public.backfill_kardex_recorded_history(uuid, timestamptz)
  from public, anon, authenticated, service_role;
revoke all on function public.backfill_kardex_history_on_activation()
  from public, anon, authenticated, service_role;

create trigger backfill_kardex_history_on_activation
  after insert on public.kardex_activations for each row
  execute function public.backfill_kardex_history_on_activation();

-- The old manual opening RPC values the activation photo, not the balance
-- before the first movement. Keep existing confirmations for audit, but stop
-- new assignments to a photo that the replay no longer uses.
create function public.guard_kardex_historical_opening_allocation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.kardex_movement_costs c
    join public.kardex_activations a on a.organization_id = c.organization_id
    where c.organization_id = new.organization_id and c.lot_id = new.lot_id
      and c.captured_at < a.started_at
  ) then
    raise exception 'El saldo histórico anterior al primer movimiento no se puede conciliar contra la foto de activación';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_kardex_historical_opening_allocation()
  from public, anon, authenticated, service_role;

create trigger guard_kardex_historical_opening_allocation
  before insert or update on public.kardex_invoice_costs for each row
  execute function public.guard_kardex_historical_opening_allocation();

do $$
declare activation record;
begin
  for activation in select organization_id, started_at from public.kardex_activations
  loop
    perform public.backfill_kardex_recorded_history(activation.organization_id, activation.started_at);
  end loop;
end;
$$;

commit;
