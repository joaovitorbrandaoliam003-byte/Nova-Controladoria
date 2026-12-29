alter table public.lancamentos
  add column if not exists competence_date date,
  add column if not exists due_date date,
  add column if not exists settlement_date date,
  add column if not exists expected_net_amount numeric check (expected_net_amount >= 0);
