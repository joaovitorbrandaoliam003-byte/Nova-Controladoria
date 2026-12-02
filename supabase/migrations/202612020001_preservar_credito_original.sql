alter table public.obra_movimentacoes_financeiras add column credito_original numeric(15,2);

create function public.registrar_credito_original() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.credito is distinct from new.credito then
    if old.credito is null or old.credito <= 0 or new.credito is null or new.credito <= 0 then
      raise exception 'A correção exige um recebimento com valor positivo.';
    end if;
    new.credito_original := coalesce(old.credito_original, old.credito);
  end if;
  return new;
end;
$$;

create trigger preservar_credito_original
before update of credito on public.obra_movimentacoes_financeiras
for each row execute function public.registrar_credito_original();

grant update (credito) on public.obra_movimentacoes_financeiras to authenticated;
