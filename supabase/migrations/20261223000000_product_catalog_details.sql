begin;

create type public.product_content_unit as enum ('LT', 'KG', 'UN');

create table public.product_presentations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null check (code = upper(btrim(code)) and length(code) between 1 and 20),
  name text not null check (length(btrim(name)) between 1 and 100),
  unique (organization_id, code),
  unique (organization_id, id)
);

create function public.seed_product_presentations(p_org_id uuid)
returns void language sql set search_path = '' as $$
  insert into public.product_presentations(organization_id, code, name)
  values (p_org_id,'BT','Botella'), (p_org_id,'CA','Caja'),
         (p_org_id,'ES','Caja estuche'), (p_org_id,'LA','Lata'),
         (p_org_id,'PA','Pack'), (p_org_id,'TA','Tableta')
  on conflict (organization_id, code) do nothing;
$$;
revoke all on function public.seed_product_presentations(uuid) from public, anon, authenticated;
create function public.seed_new_org_presentations()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.seed_product_presentations(new.id);
  return new;
end;
$$;
revoke all on function public.seed_new_org_presentations() from public, anon, authenticated;
create trigger seed_new_org_presentations after insert on public.organizations
  for each row execute function public.seed_new_org_presentations();
select public.seed_product_presentations(id) from public.organizations;

-- No defaults or backfill: unknown flags are different from an explicit NO.
alter table public.products
  add column is_alcoholic boolean,
  add column is_mobile_enabled boolean,
  add column box_barcode text,
  add column box_presentation_id uuid,
  add column unit_presentation_id uuid,
  add column content_unit public.product_content_unit,
  add column content_per_unit numeric(20,8) check (content_per_unit > 0 and content_per_unit <> 'NaN'),
  add column content_per_box numeric(20,8) check (content_per_box > 0 and content_per_box <> 'NaN'),
  add column weight_per_box numeric(20,8) check (weight_per_box > 0 and weight_per_box <> 'NaN'),
  add column original_created_at date,
  add constraint products_organization_id_box_presentation_id_fkey
    foreign key (organization_id, box_presentation_id) references public.product_presentations(organization_id,id),
  add constraint products_organization_id_unit_presentation_id_fkey
    foreign key (organization_id, unit_presentation_id) references public.product_presentations(organization_id,id);

create unique index if not exists products_org_catalog_id on public.products(organization_id,id);
create unique index if not exists suppliers_org_catalog_id on public.suppliers(organization_id,id);
create table public.product_suppliers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  product_id uuid not null,
  supplier_id uuid not null,
  supplier_product_code text not null check (length(btrim(supplier_product_code)) between 1 and 120),
  unique (organization_id, product_id, supplier_id),
  foreign key (organization_id, product_id) references public.products(organization_id,id) on delete cascade,
  foreign key (organization_id, supplier_id) references public.suppliers(organization_id,id) on delete cascade
);

create function public.can_manage_product_catalog(p_org_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.has_warehouse_admin_access(p_org_id) or exists (
    select 1 from public.organization_members m
    join public.roles r on r.id = m.role_id and r.organization_id = m.organization_id
    join public.role_permissions rp on rp.role_id = r.id
    join public.permissions p on p.id = rp.permission_id
    where m.organization_id = p_org_id and m.user_id = (select auth.uid())
      and m.is_active and p.key = 'inventory.manage'
  );
$$;
revoke all on function public.can_manage_product_catalog(uuid) from public, anon;
grant execute on function public.can_manage_product_catalog(uuid) to authenticated, service_role;

alter table public.product_presentations enable row level security;
alter table public.product_suppliers enable row level security;
revoke all on public.product_presentations, public.product_suppliers from public, anon, authenticated;
grant select, insert, update, delete on public.product_presentations, public.product_suppliers to authenticated, service_role;
create policy presentation_read on public.product_presentations for select to authenticated
  using (exists (select 1 from public.organization_members m where m.organization_id = product_presentations.organization_id
    and m.user_id = (select auth.uid()) and m.is_active));
create policy presentation_manage on public.product_presentations for all to authenticated
  using (public.can_manage_product_catalog(organization_id))
  with check (public.can_manage_product_catalog(organization_id));
create policy supplier_code_access on public.product_suppliers for all to authenticated
  using (public.can_manage_product_catalog(organization_id) and exists (
    select 1 from public.products p where p.id = product_suppliers.product_id
      and p.organization_id = product_suppliers.organization_id
  ));

-- Reuse the standard creation transaction (lots, variants, taxes and CAJA).
-- On edit, only fields explicitly sent by the caller are changed.
create function public.save_inventory_product_catalog(
  p_org_id uuid, p_product jsonb, p_details jsonb,
  p_product_id uuid default null, p_variants jsonb default '[]', p_tax_ids uuid[] default null
) returns setof public.products language plpgsql security invoker set search_path = '' as $$
declare
  v_product public.products;
  v_columns text;
  v_patch jsonb;
  v_allowed text[] := array['is_alcoholic','is_mobile_enabled','box_barcode',
    'box_presentation_id','unit_presentation_id','content_unit','content_per_unit',
    'content_per_box','weight_per_box','original_created_at'];
begin
  if public.can_manage_product_catalog(p_org_id) is not true then
    raise exception 'Sin permiso para gestionar productos' using errcode = '42501';
  end if;
  v_patch := p_details - 'supplier_codes';
  if p_product_id is null then
    select * into strict v_product from public.create_inventory_product(p_org_id,p_product,p_variants,p_tax_ids);
  else
    select * into strict v_product from public.products
      where id = p_product_id and organization_id = p_org_id for update;
    v_patch := v_patch || p_product;
    v_allowed := v_allowed || array['name','sku','barcode','description','brand','accounting_account_code',
      'profit_margin','min_stock','sale_price','category_id','supplier_id','unit_of_measure','units_per_box',
      'boxes_per_pallet','weight_per_unit','image_url','is_active','tracks_stock_units','has_variants','updated_at'];
    if p_product ->> 'supplier_id' is not null and not exists (
      select 1 from public.suppliers where organization_id = p_org_id and id = (p_product->>'supplier_id')::uuid
    ) then raise exception 'Proveedor inválido'; end if;
    if p_product ->> 'category_id' is not null and not exists (
      select 1 from public.categories where organization_id = p_org_id and id = (p_product->>'category_id')::uuid
    ) then raise exception 'Categoría inválida'; end if;
  end if;
  -- Only constant identifiers from v_allowed are interpolated; values are bound.
  select string_agg(quote_ident(k), ',') into v_columns from unnest(v_allowed) k where v_patch ? k;
  if v_columns is not null then
    execute format('update public.products set (%1$s) = (select %1$s from jsonb_populate_record(null::public.products,$1))
      where organization_id = $2 and id = $3 returning *',v_columns)
      into strict v_product using v_patch, p_org_id, v_product.id;
  end if;
  if p_details ? 'supplier_codes' then
    delete from public.product_suppliers s where s.organization_id = p_org_id and s.product_id = v_product.id
      and not exists (select 1 from jsonb_array_elements(p_details->'supplier_codes') e
        where (e->>'supplier_id')::uuid = s.supplier_id);
    insert into public.product_suppliers(organization_id,product_id,supplier_id,supplier_product_code)
      select p_org_id, v_product.id, supplier_id, btrim(supplier_product_code)
      from jsonb_to_recordset(p_details->'supplier_codes') as r(supplier_id uuid,supplier_product_code text)
      on conflict (organization_id,product_id,supplier_id) do update
        set supplier_product_code = excluded.supplier_product_code;
  end if;
  return next v_product;
end;
$$;
revoke all on function public.save_inventory_product_catalog(uuid,jsonb,jsonb,uuid,jsonb,uuid[]) from public, anon;
grant execute on function public.save_inventory_product_catalog(uuid,jsonb,jsonb,uuid,jsonb,uuid[]) to authenticated;

-- Store only the object path in image_url. Private downloads follow product RLS.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values ('product-images','product-images',false,5242880,array['image/jpeg','image/png','image/webp']);
create policy product_image_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and exists (
    select 1 from public.organizations o where o.id::text = split_part(storage.objects.name,'/',1)
    and public.can_manage_product_catalog(o.id)
  ));
create policy product_image_read on storage.objects for select to authenticated
  using (bucket_id = 'product-images' and exists (
    select 1 from public.products p where p.image_url = storage.objects.name
      and p.organization_id::text = split_part(storage.objects.name,'/',1)
  ));
create function public.can_remove_product_image(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.organizations o where o.id::text = split_part(p_path,'/',1)
    and public.can_manage_product_catalog(o.id)
    and not exists (select 1 from public.products p where p.organization_id = o.id and p.image_url = p_path));
$$;
revoke all on function public.can_remove_product_image(text) from public, anon;
grant execute on function public.can_remove_product_image(text) to authenticated;
create policy product_image_unused_read on storage.objects for select to authenticated
  using (bucket_id = 'product-images' and public.can_remove_product_image(name));
create policy product_image_delete on storage.objects for delete to authenticated
  using (bucket_id = 'product-images' and public.can_remove_product_image(name));
commit;
