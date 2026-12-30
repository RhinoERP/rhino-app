-- Run with psql -v ON_ERROR_STOP=1 in an EMPTY disposable PostgreSQL database.
begin;
set local time zone 'UTC';
create role anon;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql as
  $$ select md5('actor')::uuid $$;
create function public.get_user_org_permissions_by_slug(text) returns text[] language sql as
  $$ select array[current_setting('test.permission')] $$;
create function public.get_organization_members_with_users(text)
returns table(user_id uuid, full_name text, organization_id uuid) language sql as
  $$ select md5('seller')::uuid, 'María'::text, md5('org')::uuid $$;
create table organizations(id uuid, slug text, is_active boolean);
create table customers(id uuid, organization_id uuid, business_name text, fantasy_name text, city text);
create table suppliers(id uuid, organization_id uuid, name text);
create table sales_orders(id uuid, organization_id uuid, user_id uuid, status text,
  dispatched_at timestamptz, invoice_number text, remittance_number text, sale_number int, document_type text);
create table manual_fiscal_invoices(id uuid, organization_id uuid, created_by uuid);
create table sales_order_items(organization_id uuid, sales_order_id uuid, product_supplier_id_snapshot uuid);
create table accounts_receivable(id uuid, organization_id uuid, customer_id uuid, sales_order_id uuid,
  manual_fiscal_invoice_id uuid, is_collection_deferred boolean, pending_balance numeric,
  total_amount numeric, created_at timestamptz, due_date date);
create table accounts_payable(id uuid, organization_id uuid, supplier_id uuid, pending_balance numeric,
  total_amount numeric, created_at timestamptz, due_date date);
create table receivable_payments(account_receivable_id uuid, payment_date date);
create table payable_payments(account_payable_id uuid, payment_date date, organization_id uuid);

\ir ../migrations/20261229120000_collections_page.sql
\ir ../migrations/20261230120000_collections_visibility.sql

insert into organizations values (md5('org')::uuid, 'org', true);
insert into customers values (md5('c')::uuid, md5('org')::uuid, 'Comercio', 'Local 100%', 'Sur');
insert into sales_orders
select md5(i::text)::uuid, md5('org')::uuid, md5('seller')::uuid,
  case when i = 2001 then 'CANCELLED' else 'DELIVERED' end,
  now(), 'F-'||i, 'R-'||i, i, 'STANDARD' from generate_series(1,2002) i;
insert into accounts_receivable
select id, organization_id, md5('c')::uuid, id, null, sale_number=2002,
  sale_number, 2000, now(), current_date from sales_orders;
insert into manual_fiscal_invoices values (md5('manual')::uuid, md5('org')::uuid, auth.uid());
insert into accounts_receivable values
  (md5('own')::uuid, md5('org')::uuid, null, null, md5('manual')::uuid, false, 0, 25, now(), current_date),
  (md5('other')::uuid, md5('other')::uuid, null, null, null, false, 1, 1, now(), current_date);
insert into sales_order_items values
  (md5('org')::uuid, md5('1')::uuid, md5('v')::uuid),
  (md5('org')::uuid, md5('1')::uuid, md5('w')::uuid),
  (md5('org')::uuid, md5('2')::uuid, md5('w')::uuid);
insert into suppliers values (md5('v')::uuid, md5('org')::uuid, 'Mayorista');
insert into accounts_payable
select md5(i::text)::uuid, md5('org')::uuid, md5('v')::uuid, 1, 2, now(), current_date
from generate_series(1,1200) i;

set local test.permission = 'collections.read.all';
do $$
declare
  org uuid := md5('org')::uuid;
  r record;
begin
  select * into r from get_collections_page(org,'receivable',
    '{"search":"ma","sort":[{"id":"pending_balance","desc":true}]}',2,20);
  assert r.total_count = 2000 and cardinality(r.ids) = 20 and r.ids[1] = md5('1980')::uuid;
  select * into r from get_collections_page(org,'receivable','{"search":"a"}',101,20);
  assert r.total_count = 2000 and cardinality(r.ids) = 0;
  select * into r from get_collections_page(org,'receivable','{"search":"100%"}',1,20);
  assert r.total_count = 2000;
  select * into r from get_collections_page(org,'receivable','{"search":"R-1999"}',1,20);
  assert r.ids = array[md5('1999')::uuid];
  select * into r from get_collections_page(org,'receivable',
    jsonb_build_object('supplierIds',array[md5('w')::uuid],'sort','[{"id":"pending_balance"}]'::jsonb),1,1);
  assert r.total_count = 2 and r.ids = array[md5('1')::uuid];
  select * into r from get_collections_page(org,'receivable','{"statusFilter":["PAID"]}',1,20);
  assert r.ids = array[md5('own')::uuid];
  select * into r from get_collections_page(org,'payable','{"search":"ma"}',1,500);
  assert r.total_count = 1200 and cardinality(r.ids) = 100;
  update sales_orders set status = 'PENDING' where sale_number in (1,2);
  update sales_orders set document_type = 'DIRECT' where sale_number = 2;
  update sales_orders set status = 'DISPATCH' where sale_number = 3;
  update accounts_receivable set due_date = current_date - 1
    where id in (md5('1')::uuid,md5('2')::uuid,md5('3')::uuid,md5('own')::uuid);
  select * into r from get_collections_page(org,'receivable','{}',1,20);
  assert r.total_count = 2000;
  select * into r from get_collections_page(org,'receivable',
    '{"overdueOnly":true,"sort":[{"id":"pending_balance"}]}',2,1);
  assert r.total_count = 2 and r.ids = array[md5('3')::uuid];
  update accounts_payable set due_date = current_date - 1 where id = md5('1')::uuid;
  select * into r from get_collections_page(org,'payable','{"overdueOnly":true}',1,20);
  assert r.total_count = 1 and r.ids = array[md5('1')::uuid];
  set local test.permission = 'collections.read';
  select * into r from get_collections_page(org,'receivable','{}',1,20);
  assert r.ids = array[md5('own')::uuid];
  begin
    perform get_collections_page(org,'payable','{}',1,20);
    raise exception 'payable scope violation';
  exception when insufficient_privilege then null;
  end;
  set local test.permission = 'other';
  begin
    perform get_collections_page(org,'receivable','{}',1,20);
    raise exception 'receivable scope violation';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
