import type {Lancamento} from '../types/construction';
import type {FinancialRow} from './financialImport';

export const ADVANCE='Adiantamento de Empreitada Global';
export const REPAYMENT='Devolução de adiantamento ao banco';
export const invoiceNumber=(s:string)=>String(s??'').trim().replace(/^NF[.\s:#-]*/i,'').toUpperCase();
export function isAdvance(r:FinancialRow){
  return Number(r.credito)>0 && (r.categoria_controladoria===ADVANCE || r.plano_financeiro===ADVANCE ||
    ((!r.categoria_controladoria || /^antecipa[cç][aã]o provis[oó]ria$/i.test(r.categoria_controladoria)) && r.codigo_plano==='1.05.03' && /^antecipa[cç][aã]o provis[oó]ria$/i.test(r.plano_financeiro.trim())));
}
export function advanceEntry(e:Lancamento){return e.type==='receita' && e.costCategory===ADVANCE}
export function repaymentEntry(e:Lancamento){return e.type==='custo_realizado' && e.costCategory===REPAYMENT}
const cents=(v:number)=>Math.round(v*100);

// Movimentos reais permanecem no extrato. Só o crédito do cliente quita a NF.
// O principal recebido do cliente fica reservado até o débito efetivo do banco.
export function bankPosition(entries:Lancamento[],year:string){
  const period=(e:Lancamento)=>year==='all'||e.date.slice(0,4)===year;
  const through=(e:Lancamento)=>year==='all'||e.date.slice(0,4)<=year;
  const paid=entries.filter(e=>e.status==='Pago'&&through(e)).sort((a,b)=>a.date.localeCompare(b.date));
  const accounts=new Map<string,{nf:string;date:string;principal:number;customer:number;returned:number;reservedBefore:number;activity:boolean}>();
  for(const e of paid.filter(advanceEntry)){
    const nf=invoiceNumber(e.documentNumber);
    if(!nf || !/\d/.test(nf))continue;
    if(!accounts.has(nf))accounts.set(nf,{nf,date:e.date,principal:0,customer:0,returned:0,reservedBefore:0,activity:false});
  }
  const reserved=(a:{principal:number;customer:number;returned:number})=>Math.max(0,Math.min(a.principal,a.customer)-a.returned);
  for(const e of paid){
    const a=accounts.get(invoiceNumber(e.documentNumber));
    if(!a||e.date<a.date)continue;
    if(advanceEntry(e))a.principal+=cents(e.amount);
    else if(repaymentEntry(e))a.returned+=cents(e.amount);
    else if(e.type==='receita')a.customer+=cents(e.amount);
    else continue;
    if(period(e))a.activity=true;
    else a.reservedBefore=reserved(a);
  }
  const details=[...accounts.values()].filter(a=>a.activity||a.returned<a.principal).map(a=>({
    ...a,remaining:Math.max(0,a.principal-a.returned),reserved:reserved(a)
  }));
  const total=(fn:(e:Lancamento)=>boolean)=>paid.filter(e=>period(e)&&fn(e)).reduce((n,e)=>n+cents(e.amount),0);
  const advanced=total(advanceEntry),returned=total(repaymentEntry);
  const customers=total(e=>e.type==='receita'&&!advanceEntry(e));
  const reservedChange=details.reduce((n,a)=>n+a.reserved-a.reservedBefore,0);
  return {advanced,returned,customers,details,reservedChange};
}
