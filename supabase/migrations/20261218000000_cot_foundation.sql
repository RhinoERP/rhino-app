-- COT ARBA: esquema inicial. No cambia el despacho ni habilita COT en ninguna organización.
begin;

alter table public.organizations
  add column cot_enabled boolean not null default false;

-- Enforce same-organization references without changing existing primary keys.
create unique index cot_warehouses_org_id_key
  on public.warehouses (organization_id, id);
create unique index cot_carriers_org_id_key
  on public.carriers (organization_id, id);
create unique index cot_route_sheets_org_id_key
  on public.route_sheets (organization_id, id);
create unique index cot_sales_orders_org_id_key
  on public.sales_orders (organization_id, id);
-- Remittances already have UNIQUE (organization_id, id).

insert into public.permissions (key, description)
values ('cot.manage_settings', 'Administrar configuración y datos maestros de COT ARBA')
on conflict (key) do update set description = excluded.description;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.key = 'cot.manage_settings'
where r.key = 'admin'
  and not exists (
    select 1 from public.role_permissions rp
    where rp.role_id = r.id and rp.permission_id = p.id
  );

create table public.cot_settings (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  issuer_business_name text,
  default_departure_time time,
  -- FISCAL_INVOICES_ONLY reproduces Souverain's current process. This is not
  -- a legal COT exemption for other supporting documents.
  document_policy text not null default 'ALL_SUPPORTING_DOCUMENTS'
    check (document_policy in ('ALL_SUPPORTING_DOCUMENTS', 'FISCAL_INVOICES_ONLY')),
  dispatch_policy text not null default 'WARN'
    check (dispatch_policy in ('WARN', 'BLOCK')),
  updated_at timestamptz not null default now()
);

create table public.cot_origins (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  warehouse_id uuid,
  name text not null check (length(btrim(name)) > 0),
  street text not null check (length(btrim(street)) > 0),
  street_number text,
  street_complement text,
  postal_code text not null check (length(btrim(postal_code)) > 0),
  locality text not null check (length(btrim(locality)) > 0),
  province_code char(1) not null,
  plant_code char(3) not null default '000' check (plant_code ~ '^[0-9]{3}$'),
  door_code char(3) not null default '000' check (door_code ~ '^[0-9]{3}$'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, warehouse_id)
    references public.warehouses(organization_id, id)
);
create unique index cot_origins_org_warehouse_key
  on public.cot_origins (organization_id, warehouse_id)
  where warehouse_id is not null;

create table public.cot_regulation_periods (
  id uuid primary key default gen_random_uuid(),
  valid_from date not null unique,
  valid_until date not null check (valid_until >= valid_from),
  threshold_amount numeric(20,2) not null check (threshold_amount > 0),
  threshold_weight_kg numeric(20,2) not null check (threshold_weight_kg > 0),
  regulation_reference text not null,
  constraint cot_regulation_periods_no_overlap
    exclude using gist (daterange(valid_from, valid_until, '[]') with &&)
);
insert into public.cot_regulation_periods
  (valid_from, valid_until, threshold_amount, threshold_weight_kg, regulation_reference)
values
  ('2026-01-01', '2026-12-31', 9529691, 4500, 'RN 27/23 - actualización ARBA 2026'),
  ('2027-01-01', '2027-12-31', 12674489, 4500, 'RN 27/23 - actualización ARBA 2027');

alter table public.products
  add column cot_nomenclator_code text
    check (cot_nomenclator_code is null or cot_nomenclator_code ~ '^[0-9]{6}$'),
  add column cot_unit_code smallint
    check (cot_unit_code is null or cot_unit_code > 0);

alter table public.customer_sites
  add column cot_street text,
  add column cot_street_number text,
  add column cot_street_complement text,
  add column cot_locality text,
  add column cot_province_code char(1);

alter table public.customers
  add column cot_delivery_street text,
  add column cot_delivery_street_number text,
  add column cot_delivery_street_complement text,
  add column cot_delivery_postal_code text,
  add column cot_province_code char(1);

alter table public.carriers
  add column cuit text check (cuit is null or cuit ~ '^[0-9]{11}$'),
  add column is_own_fleet boolean;

create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  carrier_id text,
  plate text not null check (plate ~ '^([A-Z]{3}[0-9]{3}|[A-Z]{2}[0-9]{3}[A-Z]{2})$'),
  trailer_plate text check (
    trailer_plate is null or trailer_plate ~ '^([A-Z]{3}[0-9]{3}|[A-Z]{2}[0-9]{3}[A-Z]{2})$'
  ),
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, plate),
  foreign key (organization_id, carrier_id)
    references public.carriers(organization_id, id)
);

alter table public.route_sheets
  add column vehicle_id uuid,
  add column departure_at timestamptz,
  add column cot_origin_id uuid,
  add constraint route_sheets_cot_vehicle_org_fk
    foreign key (organization_id, vehicle_id) references public.vehicles(organization_id, id),
  add constraint route_sheets_cot_origin_org_fk
    foreign key (organization_id, cot_origin_id) references public.cot_origins(organization_id, id);

create table public.cot_evaluations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  route_sheet_id uuid not null,
  departure_at timestamptz,
  regulation_period_id uuid references public.cot_regulation_periods(id),
  net_amount_ars numeric(20,2) check (net_amount_ars >= 0),
  known_weight_kg numeric(20,3) check (known_weight_kg >= 0),
  required_by_amount boolean not null default false,
  required_by_weight boolean not null default false,
  required_by_special_regime boolean not null default false,
  result text not null check (
    result in ('NOT_REQUIRED', 'REQUIRED', 'INDETERMINATE', 'OUT_OF_SCOPE')
  ),
  issues jsonb not null default '[]'::jsonb check (jsonb_typeof(issues) = 'array'),
  source_fingerprint text not null check (length(btrim(source_fingerprint)) > 0),
  evaluated_at timestamptz not null default now(),
  evaluated_by uuid references auth.users(id),
  unique (organization_id, id),
  unique (organization_id, route_sheet_id, id),
  foreign key (organization_id, route_sheet_id)
    references public.route_sheets(organization_id, id)
);
create index cot_evaluations_route_date_idx
  on public.cot_evaluations (organization_id, route_sheet_id, evaluated_at desc);

create table public.cot_submissions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  route_sheet_id uuid not null,
  evaluation_id uuid,
  origin_id uuid not null,
  environment text not null check (environment in ('test', 'production')),
  mode text not null check (mode in ('TXT_DOWNLOAD', 'WEB_SERVICE')),
  status text not null default 'GENERATED' check (
    status in ('GENERATED', 'SUBMITTED', 'ACCEPTED', 'PARTIAL',
               'REJECTED', 'UNKNOWN', 'STALE', 'SUPERSEDED')
  ),
  file_name text not null check (length(btrim(file_name)) > 0),
  file_sequence integer not null check (file_sequence between 1 and 999999),
  file_path text,
  file_hash text not null check (length(btrim(file_hash)) > 0),
  source_snapshot jsonb not null check (jsonb_typeof(source_snapshot) = 'object'),
  arba_receipt_number text,
  arba_integrity_code text,
  response_raw text,
  error_message text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  submitted_at timestamptz,
  resolved_at timestamptz,
  unique (organization_id, id),
  unique (environment, file_name),
  foreign key (organization_id, route_sheet_id)
    references public.route_sheets(organization_id, id),
  foreign key (organization_id, route_sheet_id, evaluation_id)
    references public.cot_evaluations(organization_id, route_sheet_id, id),
  foreign key (organization_id, origin_id)
    references public.cot_origins(organization_id, id)
);
create index cot_submissions_route_date_idx
  on public.cot_submissions (organization_id, route_sheet_id, created_at desc);

create table public.cot_submission_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  submission_id uuid not null,
  -- The backed voucher may be a fiscal invoice or an issued remittance.
  sales_order_id uuid,
  order_remittance_id uuid,
  voucher_type char(3) not null check (voucher_type ~ '^[0-9]{3}$'),
  point_of_sale char(5) not null check (point_of_sale ~ '^[0-9]{5}$'),
  voucher_number char(8) not null check (voucher_number ~ '^[0-9]{8}$'),
  voucher_unique_code char(16) generated always as
    (voucher_type || point_of_sale || voucher_number) stored,
  declared_amount numeric(20,2) not null check (declared_amount >= 0),
  cot_number text,
  status text not null default 'PENDING'
    check (status in ('PENDING', 'ACCEPTED', 'REJECTED', 'SUPERSEDED')),
  errors jsonb not null default '[]'::jsonb check (jsonb_typeof(errors) = 'array'),
  valid_until date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cot_submission_document_source_check
    check (num_nonnulls(sales_order_id, order_remittance_id) = 1),
  unique (organization_id, submission_id, voucher_unique_code),
  foreign key (organization_id, submission_id)
    references public.cot_submissions(organization_id, id),
  foreign key (organization_id, sales_order_id)
    references public.sales_orders(organization_id, id),
  foreign key (organization_id, order_remittance_id)
    references public.order_remittances(organization_id, id)
);
create index cot_submission_documents_sale_idx
  on public.cot_submission_documents (organization_id, sales_order_id);
create index cot_submission_documents_remittance_idx
  on public.cot_submission_documents (organization_id, order_remittance_id);

create table public.cot_file_sequences (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  environment text not null check (environment in ('test', 'production')),
  issuer_cuit char(11) not null check (issuer_cuit ~ '^[0-9]{11}$'),
  plant_code char(3) not null check (plant_code ~ '^[0-9]{3}$'),
  door_code char(3) not null check (door_code ~ '^[0-9]{3}$'),
  sequence_date date not null,
  last_sequence integer not null check (last_sequence between 1 and 999999),
  primary key (organization_id, environment, issuer_cuit, plant_code, door_code, sequence_date)
);

-- Atomic reservation; only the server's service role can invoke this function.
create function public.reserve_cot_file_sequence(
  p_organization_id uuid, p_environment text, p_issuer_cuit text,
  p_plant_code text, p_door_code text, p_sequence_date date
) returns integer
language plpgsql security definer set search_path = ''
as $$
declare v_sequence integer;
begin
  if not exists (
    select 1 from public.organizations
    where id = p_organization_id and cot_enabled
  ) then
    raise exception 'COT no está habilitado para esta organización';
  end if;

  insert into public.cot_file_sequences
    (organization_id, environment, issuer_cuit, plant_code, door_code, sequence_date, last_sequence)
  values
    (p_organization_id, p_environment, p_issuer_cuit, p_plant_code, p_door_code, p_sequence_date, 1)
  on conflict (organization_id, environment, issuer_cuit, plant_code, door_code, sequence_date)
  do update set last_sequence = public.cot_file_sequences.last_sequence + 1
  returning last_sequence into v_sequence;
  return v_sequence;
end;
$$;
revoke all on function public.reserve_cot_file_sequence(uuid, text, text, text, text, date)
  from public, anon, authenticated;
grant execute on function public.reserve_cot_file_sequence(uuid, text, text, text, text, date)
  to service_role;

-- Public reads require active membership; only settings/origins/vehicles are
-- directly writable, and only by admins with the specific permission.
alter table public.cot_settings enable row level security;
alter table public.cot_origins enable row level security;
alter table public.cot_regulation_periods enable row level security;
alter table public.vehicles enable row level security;
alter table public.cot_evaluations enable row level security;
alter table public.cot_submissions enable row level security;
alter table public.cot_submission_documents enable row level security;
alter table public.cot_file_sequences enable row level security;

revoke all on public.cot_settings, public.cot_origins, public.cot_regulation_periods,
  public.vehicles, public.cot_evaluations, public.cot_submissions,
  public.cot_submission_documents, public.cot_file_sequences
  from public, anon, authenticated;
grant select, insert, update, delete on public.cot_settings, public.cot_origins, public.vehicles
  to authenticated;
grant select on public.cot_regulation_periods, public.cot_evaluations,
  public.cot_submissions, public.cot_submission_documents to authenticated;
grant all on public.cot_settings, public.cot_origins, public.cot_regulation_periods,
  public.vehicles, public.cot_evaluations, public.cot_submissions,
  public.cot_submission_documents, public.cot_file_sequences to service_role;

create function public.can_read_cot(p_organization_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = p_organization_id
      and m.user_id = (select auth.uid())
      and m.is_active
  );
$$;
revoke all on function public.can_read_cot(uuid) from public, anon;
grant execute on function public.can_read_cot(uuid) to authenticated;

create function public.can_manage_cot_settings(p_organization_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.can_read_cot(p_organization_id)
    and public.user_has_org_permission('cot.manage_settings', p_organization_id);
$$;
revoke all on function public.can_manage_cot_settings(uuid) from public, anon;
grant execute on function public.can_manage_cot_settings(uuid) to authenticated;

create policy cot_settings_read on public.cot_settings
  for select to authenticated using (public.can_read_cot(organization_id));
create policy cot_settings_write on public.cot_settings
  for all to authenticated
  using (public.can_manage_cot_settings(organization_id))
  with check (public.can_manage_cot_settings(organization_id));
create policy cot_origins_read on public.cot_origins
  for select to authenticated using (public.can_read_cot(organization_id));
create policy cot_origins_write on public.cot_origins
  for all to authenticated
  using (public.can_manage_cot_settings(organization_id))
  with check (public.can_manage_cot_settings(organization_id));
create policy vehicles_read on public.vehicles
  for select to authenticated using (public.can_read_cot(organization_id));
create policy vehicles_write on public.vehicles
  for all to authenticated
  using (public.can_manage_cot_settings(organization_id))
  with check (public.can_manage_cot_settings(organization_id));
create policy cot_regulation_periods_read on public.cot_regulation_periods
  for select to authenticated using (true);
create policy cot_evaluations_read on public.cot_evaluations
  for select to authenticated using (public.can_read_cot(organization_id));
create policy cot_submissions_read on public.cot_submissions
  for select to authenticated using (public.can_read_cot(organization_id));
create policy cot_submission_documents_read on public.cot_submission_documents
  for select to authenticated using (public.can_read_cot(organization_id));

-- No client-side storage policies: objects are uploaded by the server and
-- downloaded via short-lived signed URLs only after organization authorization.
insert into storage.buckets (id, name, public)
values ('cot-submissions', 'cot-submissions', false)
on conflict (id) do nothing;

commit;
