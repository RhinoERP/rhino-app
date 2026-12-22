-- Run against a disposable database after applying 20261218000000_cot_foundation.sql:
-- psql -v ON_ERROR_STOP=1 -f supabase/tests/cot-foundation.sql
\set ON_ERROR_STOP on
begin;

insert into public.organizations (id, name, slug, cot_enabled)
values
  (md5('cot-foundation-a')::uuid, 'COT test A', 'cot-foundation-test-a', true),
  (md5('cot-foundation-b')::uuid, 'COT test B', 'cot-foundation-test-b', false);

insert into public.warehouses (id, organization_id, name)
values (md5('cot-foundation-warehouse')::uuid, md5('cot-foundation-a')::uuid, 'Origen A');

insert into public.cot_origins
  (organization_id, warehouse_id, name, street, postal_code, locality, province_code)
values
  (md5('cot-foundation-a')::uuid, md5('cot-foundation-warehouse')::uuid,
   'Origen A', 'Calle', '1000', 'Ciudad', 'B');

insert into public.cot_settings (organization_id, document_policy)
values (md5('cot-foundation-a')::uuid, 'FISCAL_INVOICES_ONLY');
insert into public.cot_settings (organization_id)
values (md5('cot-foundation-b')::uuid);

do $$
declare v_org uuid := md5('cot-foundation-a')::uuid;
begin
  if (select threshold_amount from public.cot_regulation_periods
      where valid_from = '2026-01-01') <> 9529691
     or (select threshold_amount from public.cot_regulation_periods
         where valid_from = '2027-01-01') <> 12674489 then
    raise exception 'Umbrales de ARBA incorrectos';
  end if;

  if (select document_policy from public.cot_settings where organization_id = v_org)
      <> 'FISCAL_INVOICES_ONLY'
     or (select document_policy from public.cot_settings
         where organization_id = md5('cot-foundation-b')::uuid)
      <> 'ALL_SUPPORTING_DOCUMENTS' then
    raise exception 'La política documental de Souverain se aplicó globalmente';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.cot_submission_documents'::regclass
      and conname = 'cot_submission_document_source_check'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'cot_submission_documents'
      and column_name = 'sales_order_id'
  ) then
    raise exception 'Falta el vínculo de los COT con las facturas fiscales';
  end if;

  if public.reserve_cot_file_sequence(
      v_org, 'production', '30111111118', '000', '000', '2026-12-18'
    ) <> 1
     or public.reserve_cot_file_sequence(
      v_org, 'production', '30111111118', '000', '000', '2026-12-18'
    ) <> 2
     or public.reserve_cot_file_sequence(
      v_org, 'test', '30111111118', '000', '000', '2026-12-18'
    ) <> 1 then
    raise exception 'La secuencia no es correlativa y separada por ambiente';
  end if;

  begin
    perform public.reserve_cot_file_sequence(
      md5('cot-foundation-b')::uuid, 'production', '30111111118', '000', '000', '2026-12-18'
    );
    raise exception 'La secuencia permitió operar con COT deshabilitado';
  exception when raise_exception then
    if sqlerrm = 'La secuencia permitió operar con COT deshabilitado' then
      raise;
    end if;
  end;

  begin
    insert into public.cot_origins
      (organization_id, warehouse_id, name, street, postal_code, locality, province_code)
    values
      (md5('cot-foundation-b')::uuid, md5('cot-foundation-warehouse')::uuid,
       'Origen ajeno', 'Calle', '1000', 'Ciudad', 'B');
    raise exception 'Se permitió vincular un depósito de otra organización';
  exception when foreign_key_violation then
    null;
  end;

  begin
    insert into public.cot_regulation_periods
      (valid_from, valid_until, threshold_amount, threshold_weight_kg, regulation_reference)
    values ('2026-12-01', '2027-01-31', 10, 4500, 'Intervalo superpuesto');
    raise exception 'Se permitió superponer dos períodos normativos';
  exception when exclusion_violation then
    null;
  end;
end;
$$;

-- No authenticated user is a member of either test organization.
set local role authenticated;
do $$
begin
  if exists (
    select 1 from public.cot_origins
    where organization_id = md5('cot-foundation-a')::uuid
  ) or public.can_read_cot(md5('cot-foundation-a')::uuid) then
    raise exception 'Se filtraron datos COT a un usuario no miembro';
  end if;
end;
$$;
reset role;
rollback;
