-- El alias pertenece a la membresía, no a la cuenta global del usuario.
ALTER TABLE public.organization_members
  ADD COLUMN alias text;

ALTER TABLE public.organization_members
  ADD CONSTRAINT organization_members_alias_length_check
  CHECK (alias IS NULL OR char_length(alias) <= 80);
