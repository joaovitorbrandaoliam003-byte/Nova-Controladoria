-- Adiciona discriminação de unidade, quantidade e valor unitário aos lançamentos de gastos
alter table public.lancamentos
  add column if not exists unit text,
  add column if not exists quantity numeric(15, 4),
  add column if not exists unit_price numeric(15, 2);

alter table public.lancamentos
  drop constraint if exists lancamentos_unit_len_check,
  add constraint lancamentos_unit_len_check
    check (unit is null or char_length(trim(unit)) between 1 and 24);

alter table public.lancamentos
  drop constraint if exists lancamentos_quantity_positive_check,
  add constraint lancamentos_quantity_positive_check
    check (quantity is null or quantity > 0);

alter table public.lancamentos
  drop constraint if exists lancamentos_unit_price_non_negative_check,
  add constraint lancamentos_unit_price_non_negative_check
    check (unit_price is null or unit_price >= 0);
