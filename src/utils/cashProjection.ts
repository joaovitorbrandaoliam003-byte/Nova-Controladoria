import type {Lancamento,Obra} from '../types/construction';
import type {FinancialRow} from './financialImport';
export type CashRow=FinancialRow & {id:string;obra_id:string};
const pr2024273CostNatures = new Map([
 ['Materiais de Construção', 'Fornecimento de Materiais'],
]);

export function resolveCashCostNature(obra: Obra, nature: string): string {
 const category = nature.trim();
 if (!/^PR[\s-]*2024[\s-]*273$/i.test(obra.code.trim())) return category;
 const isTooling = (name: string) => /^(ferramentas|ferramental)$/i.test(name.trim());
 if (isTooling(category)) {
  const approved = Object.entries(obra.approvedBudget ?? {});
  const planned = obra.lancamentos.find(entry => entry.type === 'custo_previsto'
   && entry.amount > 0
   && isTooling(entry.costCategory || obra.costCenters.find(center => center.id === entry.costCenterId)?.category || ''));
  return approved.find(([name, amount]) => amount > 0 && isTooling(name))?.[0]
   ?? (planned?.costCategory || obra.costCenters.find(center => center.id === planned?.costCenterId)?.category)?.trim()
   ?? approved.find(([name]) => isTooling(name))?.[0]
   ?? 'Ferramentas';
 }
 const target = /^servi[cç]os?\s*\/\s*terceiros?$/i.test(category)
  ? 'Terceiros'
  : pr2024273CostNatures.get(category);
 if (!target) return category;
 const matches = (name: string) => name.trim().toLocaleLowerCase('pt-BR') === target.toLocaleLowerCase('pt-BR');
 return Object.keys(obra.approvedBudget ?? {}).find(matches)
  ?? obra.lancamentos.find(entry => entry.type === 'custo_previsto' && entry.costCategory && matches(entry.costCategory))?.costCategory?.trim()
  ?? obra.costCenters.find(center => matches(center.category))?.category.trim()
  ?? target;
}

export function obraFromCash(obra:Obra,rows:FinancialRow[]):Obra {
 const cents=(n:number)=>Math.round(Number(n)*100);
 const natureOf = (row: FinancialRow) => resolveCashCostNature(obra, row.categoria_controladoria || row.plano_financeiro || 'Geral');
 const entries:Lancamento[]=rows.flatMap((r,i)=>(['credito','debito'] as const).filter(k=>cents(r[k])!==0).map((k):Lancamento=>({
 id:'imported-cash:'+((r as Partial<CashRow>).id??i)+':'+k,costCenterId:k==='debito'?(obra.costCenters.find(c=>c.category===natureOf(r))?.id??obra.costCenters[0]?.id??null):null,
 costCategory:k==='debito'?natureOf(r):r.categoria_controladoria||r.plano_financeiro||'Geral',type:k==='credito'?'receita':'custo_realizado',date:r.data_baixa,description:r.plano_financeiro,supplierOrClient:r.contraparte||'',documentNumber:r.documento||'',amount:cents(r[k])/100,status:'Pago'
 })));
 // The imported ledger is the source of settled cash for an obra with an import.
 // Never write this reporting projection to the manual ledger.
 const normalize=(s:string)=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const references=new Set<string>(); const settlements=new Set<string>();
 for(const e of [...entries,...rows.filter(r=>r.credito_original!=null).map(r=>({type:'receita',amount:Number(r.credito_original),documentNumber:r.documento,date:r.data_baixa,supplierOrClient:r.contraparte}))]){const base=e.type+'|'+cents(e.amount)+'|';const doc=normalize(e.documentNumber), name=normalize(e.supplierOrClient);if(doc)references.add(base+doc);if(name)settlements.add(base+e.date+'|'+name);}
 const manual=obra.lancamentos.filter(l=>{if(l.type==='custo_previsto')return true;const received=l.type==='receita'?l.receivedAmount:undefined;if(l.status!=='Pago'&&!(received&&received>0))return false;const base=l.type+'|'+cents(received??l.amount)+'|';const doc=normalize(l.documentNumber), name=normalize(l.supplierOrClient);return !(doc&&references.has(base+doc))&&!(name&&settlements.has(base+l.date+'|'+name));});
 return {...obra,lancamentos:[...manual.map(l=>l.type==='receita'&&l.receivedAmount!==undefined?{...l,amount:l.receivedAmount,status:'Pago' as const}:l),...entries]};
}
