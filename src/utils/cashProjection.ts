import type {Lancamento,Obra} from '../types/construction';
import type {FinancialRow} from './financialImport';
export type CashRow=FinancialRow & {id:string;obra_id:string};
export function obraFromCash(obra:Obra,rows:FinancialRow[]):Obra {
 const cents=(n:number)=>Math.round(Number(n)*100);
 const entries:Lancamento[]=rows.flatMap((r,i)=>(['credito','debito'] as const).filter(k=>cents(r[k])!==0).map((k):Lancamento=>({
 id:'imported-cash:'+i+':'+k,costCenterId:k==='debito'?(obra.costCenters.find(c=>c.category===r.categoria_controladoria)?.id??obra.costCenters[0]?.id??null):null,
 costCategory:r.categoria_controladoria||r.plano_financeiro||'Geral',type:k==='credito'?'receita':'custo_realizado',date:r.data_baixa,description:r.plano_financeiro,supplierOrClient:r.contraparte||'',documentNumber:r.documento||'',amount:cents(r[k])/100,status:'Pago'
 })));
 // The imported ledger is the source of settled cash for an obra with an import.
 // Never write this reporting projection to the manual ledger.
 const manual=obra.lancamentos.filter(l=>l.type==='custo_previsto'||(!rows.length&&l.status==='Pago'));
 return {...obra,lancamentos:[...manual,...entries]};
}
