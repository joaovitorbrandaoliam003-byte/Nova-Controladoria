alter table public.obra_movimentacoes_financeiras
  add column valor_medicao numeric(15,2),
  add constraint valor_medicao_recebimento check (valor_medicao is null or (valor_medicao > 0 and credito > 0));
grant update (valor_medicao) on public.obra_movimentacoes_financeiras to authenticated;