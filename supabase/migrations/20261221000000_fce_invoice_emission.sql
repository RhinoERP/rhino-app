alter type public.invoice_type add value if not exists 'FACTURA_CREDITO_MIPYME_A';
alter type public.invoice_type add value if not exists 'FACTURA_CREDITO_MIPYME_B';

alter table public.organization_arca_settings
  add column if not exists fce_enabled boolean not null default false,
  add column if not exists fce_cbu text,
  add column if not exists fce_transfer_option text;

alter table public.organization_arca_settings
  add constraint organization_arca_settings_fce_cbu_check
    check (fce_cbu is null or fce_cbu ~ '^[0-9]{22}$'),
  add constraint organization_arca_settings_fce_transfer_option_check
    check (fce_transfer_option is null or fce_transfer_option in ('SCA', 'ADC')),
  add constraint organization_arca_settings_fce_enabled_check
    check (not fce_enabled or (fce_cbu is not null and fce_transfer_option is not null));
