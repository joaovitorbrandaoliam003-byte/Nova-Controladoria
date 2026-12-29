import {advanceEntry,ADVANCE} from '../utils/advances';
import React, { useMemo, useState } from 'react';
import { Search, ArrowUpRight, BarChart2 } from 'lucide-react';
import type { Lancamento, Obra } from '../types/construction';
import { formatCurrency, formatDateBR } from '../utils/finance';
import { portfolioFinancialView } from '../utils/portfolioFinancialView';
import { dueDate } from '../utils/financialYear';
import { usePortfolioFinancialData } from './usePortfolioFinancialData';
import { useFinancialYear } from './FinancialYear';

type Kind = 'paid' | 'received' | 'measured' | 'receivable' | 'payable' | 'planned';
const labels: Record<Kind,string> = {paid:'Pagamentos',received:'Entradas de caixa',measured:'Medições / faturamento',receivable:'A receber',payable:'A pagar',planned:'Custos previstos'};
const colors:Record<Kind,string>={paid:'text-slate-900',received:'text-emerald-700',measured:'text-blue-700',receivable:'text-amber-700',payable:'text-amber-700',planned:'text-blue-700'};
type LedgerRow={obra:Obra; entry:Lancamento; kind:Kind; date:string; value:number; category:string};
interface GlobalLedgerViewProps { obras:Obra[]; customCategories?:string[]; onSelectObra:(id:string)=>void; onViewReports?:()=>void }
export function GlobalLedgerView({obras,onSelectObra,onViewReports}:GlobalLedgerViewProps) {
  const year=useFinancialYear();
  const {cashRows,fiscalRows,cashError,financialReady}=usePortfolioFinancialData(obras);
  const [obraFilter,setObraFilter]=useState('todas'),[category,setCategory]=useState('todas'),[kind,setKind]=useState<Kind|'all'>('all'),[search,setSearch]=useState(''),[page,setPage]=useState(0);
  const all=useMemo(()=>obras.flatMap(obra=>{
    const view=portfolioFinancialView(obra,cashRows.filter(r=>r.obra_id===obra.id),fiscalRows,true,year);
    const row=(entry:Lancamento,kind:Kind,date=entry.date,value=entry.amount):LedgerRow=>({obra,entry,kind,date,value,category:advanceEntry(entry)?ADVANCE:entry.type==='receita'?'Medição / Recebimento':entry.costCategory||obra.costCenters.find(c=>c.id===entry.costCenterId)?.category||'Geral'});
    return [
      ...view.lancamentos.map(e=>row(e,e.type==='receita'?'received':e.type==='custo_realizado'?'paid':'planned')),
      ...(view.reportingMeasurements||[]).map(e=>row(e,'measured')),
      ...(view.reportingPendingReceipts||[]).map(e=>row(e,'receivable',dueDate(e),e.receivableAmount||0)),
      ...(view.reportingPendingCosts||[]).map(e=>row(e,'payable',dueDate(e))),
    ];
  }).sort((a,b)=>b.date.localeCompare(a.date)),[obras,cashRows,fiscalRows,year]);
  const cats=Array.from(new Set(all.map(r=>r.category))).sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const scoped=all.filter(r=>(obraFilter==='todas'||r.obra.id===obraFilter)&&(category==='todas'||r.category===category)&&(!search||[r.entry.description,r.entry.documentNumber,r.entry.supplierOrClient,r.obra.code,r.obra.name,r.category].join(' ').toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR'))));
  const filtered=scoped.filter(r=>kind==='all'||r.kind===kind), total=(k:Kind)=>scoped.filter(r=>r.kind===k).reduce((s,r)=>s+Math.round(r.value*100),0)/100;
  const perPage=100, pages=Math.max(1,Math.ceil(filtered.length/perPage)), actualPage=Math.min(page,pages-1);
  if(!financialReady) return <div className="surface-card p-8 text-center" role={cashError?'alert':'status'}>{cashError?'Falha ao consultar o razão: '+cashError:'Carregando baixas, medições e lançamentos…'}</div>;
  return <div className="space-y-5">
    <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">{(Object.keys(labels) as Kind[]).map(k=><button key={k} onClick={()=>{setKind(k===kind?'all':k);setPage(0)}} className={'surface-card p-4 text-left '+(k===kind?'ring-2 ring-blue-600':'')}><p className="text-xs text-slate-600 font-semibold">{labels[k]}</p><p className={'mt-2 text-xl font-bold tabular-nums '+colors[k]}>{formatCurrency(total(k))}</p></button>)}</div>
    <div className="surface-card p-4 flex flex-wrap justify-between gap-3"><div><h2 className="font-semibold">Resultado financeiro · {year==='all'?'Todos os anos':year}</h2><p className="text-xs text-slate-500">Recebido menos pago. Medições, previsões e pendências não são caixa realizado.</p></div><strong className={'text-xl tabular-nums '+(total('received')-total('paid')>=0?'text-emerald-700':'text-rose-700')}>{formatCurrency(total('received')-total('paid'))}</strong></div>
    <section className="surface-card rounded-xl overflow-hidden">
      <div className="border-b p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Livro Razão Financeiro</h2><p className="text-xs text-slate-500">Baixas importadas e manuais conciliadas, faturamento por competência (emissão quando indisponível) e valores em aberto por vencimento. Impostos retidos de repasse não são despesas gerenciais.</p></div>{onViewReports&&<button className="rounded-lg border px-3 py-2 text-xs flex items-center gap-2" onClick={onViewReports}><BarChart2 size={15}/> Relatórios Gerenciais</button>}</div>
      <div className="flex flex-wrap gap-2"><div className="relative"><Search className="absolute left-3 top-3 text-slate-400" size={14}/><input className="rounded-lg border pl-8 pr-3 py-2 text-sm" placeholder="Descrição, NF ou obra" value={search} onChange={e=>{setSearch(e.target.value);setPage(0)}}/></div>
      <select aria-label="Obra" className="rounded-lg border p-2 text-sm" value={obraFilter} onChange={e=>{setObraFilter(e.target.value);setPage(0)}}><option value="todas">Todas as obras</option>{obras.map(o=><option key={o.id} value={o.id}>{o.code} — {o.name}</option>)}</select>
      <select aria-label="Natureza" className="rounded-lg border p-2 text-sm" value={category} onChange={e=>{setCategory(e.target.value);setPage(0)}}><option value="todas">Todas as naturezas</option>{cats.map(c=><option key={c}>{c}</option>)}</select>
      <select aria-label="Item do orçamento" className="rounded-lg border p-2 text-sm" value={category} onChange={e=>{setCategory(e.target.value);setPage(0)}}><option value="todas">Todos os itens do orçamento</option>{cats.map(c=><option key={c}>{c}</option>)}</select>
      <select aria-label="Tipo de movimento" className="rounded-lg border p-2 text-sm" value={kind} onChange={e=>{setKind(e.target.value as Kind|'all');setPage(0)}}><option value="all">Todas as visões</option>{(Object.keys(labels) as Kind[]).map(k=><option key={k} value={k}>{labels[k]}</option>)}</select>
      </div></div>
      <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead className="bg-slate-50 text-slate-600"><tr>{['Data de referência','Obra','Natureza / Item do orçamento','Descrição / documento','Origem','Valor'].map(l=><th key={l} className="p-3 whitespace-nowrap">{l}</th>)}</tr></thead><tbody className="divide-y">{filtered.slice(actualPage*perPage,(actualPage+1)*perPage).map(r=><tr key={r.obra.id+':'+r.kind+':'+r.entry.id} className="hover:bg-blue-50/40"><td className="p-3 whitespace-nowrap">{formatDateBR(r.date)}<span className="block text-slate-500">{r.kind==='received'||r.kind==='paid'?'Baixa':r.kind==='receivable'||r.kind==='payable'?'Vencimento':r.kind==='measured'?'Competência / emissão':'Previsão'}</span></td><td className="p-3"><button className="text-blue-700 font-semibold inline-flex gap-1 items-center" onClick={()=>onSelectObra(r.obra.id)}>{r.obra.code} {r.obra.name}<ArrowUpRight size={12}/></button></td><td className="p-3">{r.category}<span className={'block font-semibold '+colors[r.kind]}>{labels[r.kind]}</span></td><td className="p-3">{r.entry.description}<span className="block text-slate-500">{r.entry.supplierOrClient} · {r.entry.documentNumber}</span></td><td className="p-3">{r.entry.id.startsWith('imported-cash:')?'Importado':'Manual'}</td><td className={'p-3 whitespace-nowrap font-semibold text-right tabular-nums '+colors[r.kind]}>{formatCurrency(r.value)}</td></tr>)}</tbody></table></div>
      {!filtered.length&&<p className="p-10 text-center text-slate-500">Nenhum movimento neste exercício e filtro.</p>}
      <div className="p-4 border-t flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600"><span>{filtered.length} eventos · Página {actualPage+1} de {pages}. Uma medição pode aparecer também como recebimento ou pendência; as colunas não devem ser somadas.</span><div className="flex gap-2"><button disabled={actualPage===0} onClick={()=>setPage(actualPage-1)} className="border rounded px-3 py-1.5 disabled:opacity-40">Anterior</button><button disabled={actualPage+1>=pages} onClick={()=>setPage(actualPage+1)} className="border rounded px-3 py-1.5 disabled:opacity-40">Próxima</button></div></div>
    </section>
  </div>
}
