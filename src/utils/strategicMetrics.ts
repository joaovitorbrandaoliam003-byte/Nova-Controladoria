import type { Lancamento, Obra } from '../types/construction';
import type { CashRow } from './cashProjection';
import { diagnoseCosts } from './costIntelligence.ts';
import { canonicalCounterpartyName } from './counterparty.ts';

export const ALL_CENTERS = '__all__';
export const NO_CENTER = '__unassigned__';
export type StrategicModule = 'controllership'|'treasury'|'audit'|'suppliers'|'performance';
export const strategicLabels: Record<StrategicModule,string> = {
  controllership:'Controladoria', treasury:'Tesouraria', audit:'Auditoria Financeira', suppliers:'Gestão de Fornecedores', performance:'Desempenho e Melhorias'
};
export const norm = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLocaleLowerCase('pt-BR');
export const toCents = (value: unknown) => Number.isFinite(Number(value)) ? Math.round(Number(value)*100) : 0;
export function reportCenter(obra: Obra, entry: Lancamento): string {
  // Imports do not carry a cost-center field. The existing projection supplies a
  // default center; do not present that default as verified allocation when several exist.
  if (entry.id.startsWith('imported-cash:')) {
    if (obra.costCenters.length === 1) return obra.costCenters[0].id;
    return NO_CENTER;
  }
  if (obra.costCenters.some(c=>c.id===entry.costCenterId)) return entry.costCenterId!;
  if (obra.costCenters.length === 1 && entry.type !== 'receita') return obra.costCenters[0].id;
  return NO_CENTER;
}
export function scopeEntries(obra: Obra, entries: readonly Lancamento[], center: string): Lancamento[] {
  return center === ALL_CENTERS ? [...entries] : entries.filter(e=>reportCenter(obra,e)===center);
}
export function scopeImported(obra: Obra, rows: readonly CashRow[], center: string): CashRow[] {
  return center===ALL_CENTERS || (obra.costCenters.length===1 && center===obra.costCenters[0].id) || (obra.costCenters.length!==1 && center===NO_CENTER) ? [...rows] : [];
}
export function scopedReport(obra:Obra, entries:readonly Lancamento[], center:string, budgets:readonly {category:string;previsto:number}[]) {
  return diagnoseCosts(budgets,scopeEntries(obra,entries,center),obra.costCenters);
}
export function treasuryMetrics(cash:readonly Lancamento[], manual:readonly Lancamento[], ref:string) {
  const months = new Map<string,{month:string;inflow:number;outflow:number;tax:number}>();
  for(const e of cash) {
    if(e.type==='custo_previsto' || e.status!=='Pago') continue;
    const month=/^\d{4}-\d{2}/.test(e.date)?e.date.slice(0,7):'Sem data';
    const item=months.get(month)??{month,inflow:0,outflow:0,tax:0};
    if(e.type==='receita') item.inflow+=toCents(e.amount); else {item.outflow+=toCents(e.amount);if(norm(e.costCategory)==='imposto retido') item.tax+=toCents(e.amount);}
    months.set(month,item);
  }
  const flows=[...months.values()].sort((a,b)=>a.month.localeCompare(b.month));
  const inflow=flows.reduce((s,m)=>s+m.inflow,0),outflow=flows.reduce((s,m)=>s+m.outflow,0),tax=flows.reduce((s,m)=>s+m.tax,0);
  const pending=manual.filter(e=>e.type!=='custo_previsto'&&e.status==='Pendente').map(e=>({...e,date:e.receivableDate||e.dueDate||e.date,open:e.type==='receita'&&e.receivableAmount!=null?toCents(e.receivableAmount):Math.max(0,toCents(e.amount)-(e.type==='receita'?toCents(e.receivedAmount):0))})).filter(e=>e.open>0);
  const payable=pending.filter(e=>e.type==='custo_realizado').reduce((s,e)=>s+e.open,0);
  const receivable=pending.filter(e=>e.type==='receita').reduce((s,e)=>s+e.open,0);
  const intervals=[{label:'Anterior à referência',days:-1},{label:'Próximos 30 dias',days:30},{label:'31 a 60 dias',days:60},{label:'61 a 90 dias',days:90},{label:'Após 90 dias / sem data',days:Infinity}].map(x=>({...x,out:0,in:0}));
  for(const e of pending) {
    const days=(Date.parse(e.date)-Date.parse(ref))/86400000;
    const i=!Number.isFinite(days)?4:days<0?0:days<=30?1:days<=60?2:days<=90?3:4;
    if(e.type==='receita') intervals[i].in+=e.open;else intervals[i].out+=e.open;
  }
  return {flows,inflow,outflow,tax,payable,receivable,pending,intervals};
}
export function auditMetrics(rows:readonly CashRow[]) {
  const groups=new Map<string,CashRow[]>();
  for(const r of rows) {
    if(!toCents(r.debito)&&!toCents(r.credito)) continue;
    const key=JSON.stringify([r.data_baixa,norm(r.contraparte),norm(r.documento),norm(r.titulo_parcela),norm(r.codigo_plano),toCents(r.debito),toCents(r.credito)]);
    const g=groups.get(key)??[];g.push(r);groups.set(key,g);
  }
  return {
    duplicates:[...groups.values()].filter(g=>g.length>1).flat(),
    unclassified:rows.filter(r=>toCents(r.debito)>0 && (!r.item_orcamento?.trim() || norm(r.item_orcamento)==='a classificar') && norm(r.categoria_controladoria)!=='imposto retido'),
    noDocument:rows.filter(r=>!r.documento?.trim() && (toCents(r.debito)!==0 || toCents(r.credito)!==0)),
    reversals:rows.filter(r=>toCents(r.debito)<0 || toCents(r.credito)<0),
  };
}
export function supplierMetrics(entries:readonly Lancamento[], includeAll:boolean) {
  const people=new Map<string,{name:string;cents:number;gross:number;reversals:number;count:number;positiveCount:number;reversalCount:number;entries:Lancamento[]}>();
  for(const e of entries) {
    if(e.type!=='custo_realizado'||!e.supplierOrClient?.trim()||norm(e.costCategory)==='imposto retido'||e.id.startsWith('provision-fpg:')) continue;
    if(!includeAll && /mao de obra|salario|folha|encargo|ferias|13[ºo]|inss|fgts|darf|imposto|tributo|rescisao|ad(iantamento)? salarial/.test(norm(e.costCategory)+' '+norm(e.description))) continue;
    const name=canonicalCounterpartyName(e.supplierOrClient);
    const key=norm(name);
    const item=people.get(key)??{name,cents:0,gross:0,reversals:0,count:0,positiveCount:0,reversalCount:0,entries:[]};
    const v=toCents(e.amount);item.cents+=v;item.gross+=Math.max(v,0);item.reversals+=Math.min(v,0);item.count++;
    if(v>0)item.positiveCount++;if(v<0)item.reversalCount++;
    item.entries.push(e);people.set(key,item);
  }
  return [...people.values()].sort((a,b)=>b.cents-a.cents||a.name.localeCompare(b.name,'pt-BR'));
}

