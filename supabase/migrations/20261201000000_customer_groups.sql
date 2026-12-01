-- Los grupos son agrupaciones comerciales; las cuentas siguen perteneciendo a cada cliente.
-- La FK compuesta exige un índice único sobre ambas columnas en customers.
-- id ya es PK, así que esta combinación también es única.
create unique index if not exists customers_id_organization_id_key
  on public.customers (id, organization_id);

create table if not exists public.customer_groups (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 120),
  created_at timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, name)
);

create table if not exists public.customer_group_members (
  customer_id uuid primary key,
  group_id uuid not null,
  organization_id uuid not null,
  foreign key (customer_id, organization_id) references public.customers(id, organization_id) on delete cascade,
  foreign key (group_id, organization_id) references public.customer_groups(id, organization_id) on delete cascade
);
create index if not exists customer_group_members_group_idx on public.customer_group_members(group_id);

create or replace function public.can_manage_customer_groups(p_organization_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.organization_members om
    left join public.role_permissions rp on rp.role_id = om.role_id
    left join public.permissions p on p.id = rp.permission_id
    where om.organization_id = p_organization_id
      and om.user_id = auth.uid() and om.is_active = true
      and (om.is_owner = true or p.key in ('organization.admin', 'customers.manage'))
  );
$$;

alter table public.customer_groups enable row level security;
alter table public.customer_group_members enable row level security;

drop policy if exists customer_groups_read on public.customer_groups;
drop policy if exists customer_groups_insert on public.customer_groups;
drop policy if exists customer_groups_update on public.customer_groups;
drop policy if exists customer_groups_delete on public.customer_groups;
drop policy if exists customer_group_members_read on public.customer_group_members;
drop policy if exists customer_group_members_insert on public.customer_group_members;
drop policy if exists customer_group_members_delete on public.customer_group_members;

create policy customer_groups_read on public.customer_groups for select to authenticated
  using (exists (select 1 from public.organization_members om
    where om.organization_id = customer_groups.organization_id and om.user_id = auth.uid() and om.is_active = true));
create policy customer_groups_insert on public.customer_groups for insert to authenticated
  with check (public.can_manage_customer_groups(organization_id));
create policy customer_groups_update on public.customer_groups for update to authenticated
  using (public.can_manage_customer_groups(organization_id))
  with check (public.can_manage_customer_groups(organization_id));
create policy customer_groups_delete on public.customer_groups for delete to authenticated
  using (public.can_manage_customer_groups(organization_id));

create policy customer_group_members_read on public.customer_group_members for select to authenticated
  using (exists (select 1 from public.organization_members om
    where om.organization_id = customer_group_members.organization_id and om.user_id = auth.uid() and om.is_active = true));
create policy customer_group_members_insert on public.customer_group_members for insert to authenticated
  with check (public.can_manage_customer_groups(organization_id));
create policy customer_group_members_delete on public.customer_group_members for delete to authenticated
  using (public.can_manage_customer_groups(organization_id));
