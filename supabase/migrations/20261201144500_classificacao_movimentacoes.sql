alter table public.obra_movimentacoes_financeiras add column categoria_controladoria text;
create or replace function public.importar_movimentacoes(p_obra text,p_nome text,p_hash text,p_rows jsonb) returns uuid language plpgsql security invoker set search_path=public as $$
declare lote uuid;
begin
 if jsonb_array_length(p_rows)<1 or jsonb_array_length(p_rows)>25000 then raise exception 'Quantidade inválida'; end if;
 insert into obra_importacoes_financeiras(obra_id,nome_arquivo,hash_arquivo,quantidade_lancamentos,total_credito,total_debito)
 select p_obra,p_nome,p_hash,count(*),sum((r->>'credito')::numeric),sum((r->>'debito')::numeric) from jsonb_array_elements(p_rows) r returning id into lote;
 insert into obra_movimentacoes_financeiras(obra_id,lote_id,data_baixa,vencimento,contraparte,titulo_parcela,documento,codigo_plano,plano_financeiro,credito,debito,saldo_origem,pagina_pdf,linha_origem,categoria_controladoria)
 select p_obra,lote,r.data_baixa,r.vencimento,r.contraparte,r.titulo_parcela,r.documento,r.codigo_plano,r.plano_financeiro,r.credito,r.debito,r.saldo_origem,r.pagina_pdf,r.linha_origem,r.categoria_controladoria from jsonb_to_recordset(p_rows) as r(data_baixa date,vencimento date,contraparte text,titulo_parcela text,documento text,codigo_plano text,plano_financeiro text,credito numeric,debito numeric,saldo_origem numeric,pagina_pdf int,linha_origem int,categoria_controladoria text);
 return lote;
end $$;
revoke all on function public.importar_movimentacoes(text,text,text,jsonb) from public;
grant execute on function public.importar_movimentacoes(text,text,text,jsonb) to authenticated;