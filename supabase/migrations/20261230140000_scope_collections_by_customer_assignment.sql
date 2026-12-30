-- Preserve document ownership for restricted readers and require a visible
-- customer assigned to the caller or to no seller. Apply before paging/counting.
create or replace function public.get_collections_page(
  p_org_id uuid, p_kind text, p_filters jsonb, p_page integer, p_size integer
) returns table(ids uuid[], total_count bigint)
language plpgsql stable security invoker set search_path = ''
as $$
declare
  slug_value text;
  actor uuid := auth.uid();
  permissions text[];
  read_all boolean;
  term text := lower(trim(coalesce(p_filters->>'search', '')));
  page_size integer := least(100, greatest(1, p_size));
  sort_order text;
  need_payment boolean;
  seller_ids uuid[] := '{}';
  seller_names text[] := '{}';
begin
  select o.slug into slug_value from public.organizations o
  where o.id = p_org_id and o.is_active;
  if actor is null or slug_value is null or p_kind not in ('receivable','payable') then
    raise insufficient_privilege;
  end if;

  permissions := coalesce(public.get_user_org_permissions_by_slug(slug_value), '{}');
  read_all := permissions && array['organization.admin','collections.manage','collections.read.all'];
  if not read_all and (not (permissions @> array['collections.read']) or p_kind = 'payable') then
    raise insufficient_privilege;
  end if;

  -- Only allow listed column names and constant directions in the ORDER BY.
  -- All user values, including the literal search term, are bound separately.
  select string_agg(format('%I %s nulls last', s->>'id',
           case when s->>'desc' = 'true' then 'desc' else 'asc' end), ', ' order by n)
  into sort_order
  from jsonb_array_elements(p_filters->'sort') with ordinality as sorts(s,n)
  where n <= 12 and s->>'id' in ('customer','empresa','seller','supplier','city',
    'invoice','created_at','dispatched_at','due_date','payment_date','pending_balance','total_amount');
  need_payment := coalesce(sort_order like '%payment_date%', false) or p_filters ? 'paymentDate';

  if p_kind = 'receivable' and (term <> '' or coalesce(sort_order like '%seller%', false)) then
    begin
      select array_agg(m.user_id order by m.user_id),
             array_agg(lower(m.full_name) order by m.user_id)
      into seller_ids, seller_names
      from public.get_organization_members_with_users(slug_value) m
      where m.organization_id = p_org_id;
    exception
      when insufficient_privilege then null;
      when raise_exception then
        if sqlerrm <> 'Not authorized to view organization members' then
          raise;
        end if;
    end;
  end if;

  sort_order := coalesce(sort_order, case when p_kind = 'receivable'
    then '(pending_balance <= 0), due_date' else 'due_date' end) || ', id';

  return query execute format($query$
    with accounts as (
      select a.id, a.created_at, a.due_date, a.pending_balance, a.total_amount,
        lower(coalesce(nullif(c.fantasy_name,''), c.business_name,'')) as customer,
        lower(c.business_name) as empresa, lower(c.city) as city,
        m.name as seller, null::text as supplier, s.dispatched_at,
        coalesce('F-' || s.invoice_number, 'R-' || s.remittance_number, '') as invoice,
        case when $5 then (select max(r.payment_date) from public.receivable_payments r
                           where r.account_receivable_id = a.id) end as payment_date
      from public.accounts_receivable a
      left join public.customers c on c.id = a.customer_id and c.organization_id = $4
      left join public.sales_orders s on s.id = a.sales_order_id and s.organization_id = $4
      left join public.manual_fiscal_invoices f on f.id = a.manual_fiscal_invoice_id and f.organization_id = $4
      left join unnest($1::uuid[], $2::text[]) as m(user_id, name) on m.user_id = s.user_id
      where $3 = 'receivable' and a.organization_id = $4 and not a.is_collection_deferred
        and s.status is distinct from 'CANCELLED'
        and (s.id is null or coalesce(nullif(s.document_type::text, ''), 'STANDARD') <> 'STANDARD'
          or s.status::text in ('DISPATCH', 'DELIVERED'))
        and ($6 or (c.id is not null and (c.assigned_seller_id is null or c.assigned_seller_id = $7)
          and (s.user_id = $7 or f.created_by = $7)))
        and ($8 = '' or strpos(lower(c.business_name), $8) > 0
          or strpos(lower(c.fantasy_name), $8) > 0 or strpos(m.name, $8) > 0
          or strpos(lower(s.invoice_number::text), $8) > 0
          or strpos(lower(s.remittance_number::text), $8) > 0
          or s.sale_number::text = coalesce(nullif(ltrim($8,'0'),''),'0'))
        and ($9->>'accountId' is null or a.id = ($9->>'accountId')::uuid)
        and ($9->>'customerId' is null or a.customer_id = ($9->>'customerId')::uuid)
        and (coalesce(jsonb_array_length($9->'customerIds'),0) = 0 or ($9->'customerIds') ? a.customer_id::text)
        and (coalesce(jsonb_array_length($9->'sellerIds'),0) = 0 or ($9->'sellerIds') ? s.user_id::text)
        and (coalesce(jsonb_array_length($9->'supplierIds'),0) = 0 or exists (
          select 1 from public.sales_order_items i where i.organization_id = $4
          and i.sales_order_id = a.sales_order_id and ($9->'supplierIds') ? i.product_supplier_id_snapshot::text))
      union all
      select a.id, a.created_at, a.due_date, a.pending_balance, a.total_amount,
        null, null, null, null, lower(v.name), null, null,
        payments.payment_date
      from public.accounts_payable a
      left join public.suppliers v on v.id = a.supplier_id and v.organization_id = $4
      left join (
        select p.account_payable_id, max(p.payment_date) as payment_date
        from public.payable_payments p where $5 and p.organization_id = $4
        group by p.account_payable_id
      ) payments on payments.account_payable_id = a.id
      where $3 = 'payable' and $6 and a.organization_id = $4
        and ($8 = '' or strpos(lower(v.name), $8) > 0)
        and ($9->>'supplierId' is null or a.supplier_id = ($9->>'supplierId')::uuid)
        and (coalesce(jsonb_array_length($9->'supplierIds'),0) = 0 or ($9->'supplierIds') ? a.supplier_id::text)
    ), filtered as materialized (
      select * from accounts where
        (($9->>'overdueOnly') is distinct from 'true'
          or (pending_balance > 0 and due_date < (now() at time zone 'UTC')::date))
        and
        ($9#>>'{createdAt,from}' is null or created_at >= ($9#>>'{createdAt,from}')::timestamptz)
        and ($9#>>'{createdAt,to}' is null or created_at <= ($9#>>'{createdAt,to}')::timestamptz)
        and ($9#>>'{dueDate,from}' is null or due_date >= ($9#>>'{dueDate,from}')::date)
        and ($9#>>'{dueDate,to}' is null or due_date <= ($9#>>'{dueDate,to}')::date)
        and ($9#>>'{paymentDate,from}' is null or payment_date >= ($9#>>'{paymentDate,from}')::date)
        and ($9#>>'{paymentDate,to}' is null or payment_date <= ($9#>>'{paymentDate,to}')::date)
        and ($9#>>'{dispatchedAt,from}' is null or dispatched_at >= ($9#>>'{dispatchedAt,from}')::timestamptz)
        and ($9#>>'{dispatchedAt,to}' is null or dispatched_at <= ($9#>>'{dispatchedAt,to}')::timestamptz)
        and (coalesce(jsonb_array_length($9->'statusFilter'),0) = 0 or ($9->'statusFilter') ?
          case when pending_balance <= 0 then 'PAID' when pending_balance < total_amount
            then 'PARTIAL' else 'PENDING' end)
    )
    select array(select id from filtered order by %s limit $10 offset $11),
           (select count(*) from filtered)
  $query$, sort_order)
  using seller_ids, seller_names, p_kind, p_org_id, need_payment, read_all,
    actor, term, p_filters, page_size, (greatest(1,p_page)::bigint - 1) * page_size;
end;
$$;

revoke all on function public.get_collections_page(uuid,text,jsonb,integer,integer) from public, anon;
grant execute on function public.get_collections_page(uuid,text,jsonb,integer,integer) to authenticated;
