alter table public.obra_movimentacoes_financeiras
  add column if not exists descricao_controladoria text,
  add column if not exists item_orcamento text;
