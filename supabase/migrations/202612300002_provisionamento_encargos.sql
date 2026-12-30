-- Classificação explícita da reserva; não modifica valores originais.
ALTER TABLE public.lancamentos ADD COLUMN IF NOT EXISTS reserve_breakdown jsonb;
ALTER TABLE public.lancamentos DROP CONSTRAINT IF EXISTS lancamentos_status_check;
ALTER TABLE public.lancamentos ADD CONSTRAINT lancamentos_status_check CHECK (status IN ('Pago','Pendente','Previsto','Reservado'));
ALTER TABLE public.lancamentos ADD CONSTRAINT lancamentos_reserva_consistencia CHECK (
 status <> 'Reservado' OR (
 type='custo_realizado' AND cost_category IN ('Mão de Obra Direta','Mão de Obra Indireta')
 AND competence_date IS NOT NULL AND settlement_date IS NULL AND due_date IS NULL
 AND reserve_breakdown IS NOT NULL AND jsonb_typeof(reserve_breakdown)='object'
 AND reserve_breakdown ?& array['vacationCents','bonusCents']
 AND jsonb_typeof(reserve_breakdown->'vacationCents')='number' AND jsonb_typeof(reserve_breakdown->'bonusCents')='number'
 AND (reserve_breakdown->>'vacationCents')::numeric>=0 AND (reserve_breakdown->>'bonusCents')::numeric>=0
 AND trunc((reserve_breakdown->>'vacationCents')::numeric)=(reserve_breakdown->>'vacationCents')::numeric
 AND trunc((reserve_breakdown->>'bonusCents')::numeric)=(reserve_breakdown->>'bonusCents')::numeric
 AND (reserve_breakdown->>'vacationCents')::numeric+(reserve_breakdown->>'bonusCents')::numeric=round(amount*100)
 )
);
WITH base AS (
 SELECT l.id,l.amount,sum(p.ferias) f,sum(p.decimo) d
 FROM public.lancamentos l JOIN public.obra_provisoes_conciliadas p
 ON p.obra_id=l.obra_id AND date_trunc('month',p.competencia)=date_trunc('month',l.competence_date) AND p.natureza=l.cost_category
 WHERE l.id LIKE 'prov-impostos-anglogold-%' AND l.status='Pendente' AND l.type='custo_realizado'
 AND l.description LIKE 'Provisão de impostos — Encargos sobre férias e 13º salário (35,3%)%'
 AND l.settlement_date IS NULL
 GROUP BY l.id,l.amount HAVING sum(p.ferias+p.decimo)>0
), breakdown AS (
 SELECT id, amount, round(amount*100*f/(f+d)) vacation_cents FROM base
)
UPDATE public.lancamentos l SET status='Reservado',due_date=NULL,
 reserve_breakdown=jsonb_build_object('vacationCents',b.vacation_cents,'bonusCents',round(b.amount*100)-b.vacation_cents,
 'source','FPG original: rateio proporcional aos valores de férias e 13º da competência e natureza, taxa de 35,3%; arredondamento preserva o valor original.')
FROM breakdown b WHERE l.id=b.id AND l.amount=b.amount AND l.status='Pendente';
NOTIFY pgrst,'reload schema';