import type { Obra } from '../types/construction';
import { computePortfolioKpiMetrics } from './finance';

export const labels = { fixed:'Valor global', hh:'Fornecimento de HH', unit:'Preços unitários', mixed:'Misto ou híbrido' };
export const modeName = (o:Obra) => o.modality ? labels[o.modality] : 'Modalidade a validar';
export type Scenario = 'base'|'low'|'high';
export interface Plan {
  kind:'fixed'|'hh'|'unit';
  unit:string;
  base:number; low?:number; high?:number; cost:number;
  planned?:number; executed?:number; measured?:number; approved?:number; invoiced?:number;
  unbillable?:number; staff?:number; actualStaff?:number; allocated?:number;
  documents?:string; note:string;
}
export interface Revision { obra_id:string; mes:string; componente:string; revisao:number; dados:Plan; criado_em?:string }
const cents=(v:number)=>Math.round(v*100);
export const docKey=(s:string)=>s.trim().toUpperCase().replace(/^NF[. :#-]*/,'');
export function current(rows:Revision[]) {
  const last=new Map<string,Revision>();
  for(const r of rows){
    const key=JSON.stringify([r.obra_id,r.mes,r.componente]);
    if((last.get(key)?.revisao??0)<r.revisao) last.set(key,r);
  }
  return [...last.values()];
}
export function validatePlan(r:Revision,rows:Revision[],obra:Obra) {
  const d=r.dados;
  if(!r.componente || !/^\d{4}-(0[1-9]|1[0-2])-01$/.test(r.mes) || !d.unit.trim()) return 'Confira competência, componente e unidade.';
  if(obra.modality!=='mixed' && d.kind!==obra.modality)return 'Componente incompatível com a obra.';
  if(Object.values(d).some(n=>typeof n==='number'&&(!Number.isFinite(n)||n<0||n>1e12)))return 'Quantidade ou valor inválido.';
  if((d.low??d.base)>d.base||(d.high??d.base)<d.base)return 'O cenário base deve ficar entre o conservador e o otimista.';
  if((d.unbillable??0)>(d.executed??0))return 'A quantidade não faturável supera a executada.';
  if((d.approved??0)>(d.measured??0)||(d.invoiced??0)>(d.approved??0))return 'Confira as quantidades medidas, aprovadas e faturadas.';
  const docs=(d.documents||'').split(',').map(docKey).filter(Boolean);
  if(new Set(docs).size!==docs.length)return 'Nota repetida no mesmo componente.';
  for(const a of current(rows).filter(a=>a.obra_id===r.obra_id)){
    if(a.componente===r.componente && a.mes===r.mes)continue;
    if((a.dados.documents||'').split(',').map(docKey).some(k=>docs.includes(k)))return 'NF já vinculada a outro componente ou mês.';
  }
  return '';
}
export function production(obra:Obra,r:Revision){
  const d=r.dados;
  const docs=(d.documents||'').split(',').map(docKey).filter(Boolean);
  const measured=(obra.reportingMeasurements??[]).filter(e=>e.date.startsWith(r.mes.slice(0,7))&&docs.includes(docKey(e.documentNumber||'')));
  const net=docs.length && docs.every(k=>measured.filter(e=>docKey(e.documentNumber||'')===k).length===1)
    ? measured.reduce((s,e)=>s+cents(e.expectedNetAmount??e.amount),0)/100 : null;
  return {
    avg:net!=null&&d.measured?net/d.measured:null,
    unitCost:d.allocated!=null&&d.executed?d.allocated/d.executed:null,
    utilization:d.executed&&d.unbillable!=null?(d.executed-d.unbillable)*100/d.executed:null,
    variance:d.actualStaff!=null&&d.staff!=null?d.actualStaff-d.staff:null,
    margin:net!=null&&d.allocated!=null&&d.executed&&d.measured===d.executed?(net-d.allocated)/d.executed:null
  };
}
// Each plan is a total cash target by month, inclusive of open items.
// Never add the same target to cash or receivables already covered.
export function report(views:Obra[], history:Revision[], scenario:Scenario='base'){
  const k=computePortfolioKpiMetrics(views);
  let forecastIn=0,forecastOut=0,extraIn=0,extraOut=0;
  const plans=current(history);
  let missing=0;
  for(const o of views){
    const own=plans.filter(p=>p.obra_id===o.id);
    if(!own.length)missing++;
    for(const month of new Set(own.map(p=>p.mes.slice(0,7)))){
      const part=own.filter(p=>p.mes.startsWith(month));
      const targetIn=part.reduce((s,p)=>s+cents(p.dados[scenario]??p.dados.base),0);
      const targetOut=part.reduce((s,p)=>s+cents(p.dados.cost),0);
      let coveredIn=0,coveredOut=0;
      for(const e of o.lancamentos){
        if(!e.date.startsWith(month)||e.status!=='Pago')continue;
        if(e.type==='receita')coveredIn+=cents(e.receivedAmount??e.amount);
        if(e.type==='custo_realizado')coveredOut+=cents(e.amount);
      }
      for(const e of o.reportingPendingReceipts??[])if((e.receivableDate||e.dueDate||e.date).startsWith(month))coveredIn+=cents(e.receivableAmount??0);
      for(const e of o.reportingPendingCosts??[])if((e.dueDate||e.date).startsWith(month))coveredOut+=cents(e.amount);
      forecastIn+=targetIn;forecastOut+=targetOut;
      extraIn+=Math.max(0,targetIn-Math.max(0,coveredIn));
      extraOut+=Math.max(0,targetOut-Math.max(0,coveredOut));
    }
  }
  const incoming=cents(k.receitaRecebida)+cents(k.receitaAReceber)+extraIn;
  const outgoing=cents(k.custoPago)+cents(k.custoAPagar)+extraOut;
  const complete=views.length>0&&!missing;
  return {k,missing,margin:k.receitaRecebida>0?k.caixaReal*100/k.receitaRecebida:null,
    forecastIn:complete?forecastIn/100:null,forecastOut:complete?forecastOut/100:null,
    incoming:complete?incoming/100:null,outgoing:complete?outgoing/100:null,
    result:complete?(incoming-outgoing)/100:null};
}
export type Scheduled = {obra_id:string;planned_date:string;planned_revenue:number;planned_cost:number;receipt_days:number;payment_days:number};
export function scheduleTargets(stages:Scheduled[],rows:Revision[]):Revision[]{
  const result=new Map<string,Revision>();
  for(const s of stages){
    for(const side of ['base','cost'] as const){
      const date=new Date(s.planned_date+'T00:00:00Z');
      const days=side==='base'?s.receipt_days:s.payment_days;
      date.setUTCDate(date.getUTCDate()+Number(days||0));
      const mes=date.toISOString().slice(0,7)+'-01';
      if(rows.some(r=>r.obra_id===s.obra_id&&r.mes===mes))continue;
      const key=s.obra_id+'|'+mes;
      const r=result.get(key)??{obra_id:s.obra_id,mes,componente:'cronograma',revisao:0,
        dados:{kind:'fixed',unit:'etapa',note:'Previsão do cronograma com prazos de caixa',base:0,cost:0}};
      const value=Number(side==='base'?s.planned_revenue:s.planned_cost);
      if(!value)continue;
      r.dados[side]=(cents(r.dados[side])+cents(value))/100;
      result.set(key,r);
    }
  }
  return [...result.values()];
}
