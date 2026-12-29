import {useFinancialYear} from './FinancialYear';
import {inFinancialYear} from '../utils/financialYear';
import React, { useState } from 'react';
import type {FinancialRow} from '../utils/financialImport';
import type {Obra} from '../types/construction';
import {paidMeasurementRows,manualCashRows,resolveImportedCostNature,isTaxPassThroughRow} from '../utils/cashProjection';
import {computeCategoryBreakdown,formatCurrency} from '../utils/finance';
export function ImportedFinancialSummary({rows:imported,mode,budget,onViewNature,obra,sourceObra=obra,paidSummary}:{rows:FinancialRow[];mode:string;paidSummary?:{count:number;revenue:number;spend:number;result:number;balance:number};contract:number;budget:number;obra:Obra;sourceObra?:Obra;onViewNature?:(nature:string)=>void}){
 const [dimension,setDimension]=useState<'nature'|'supplier'>('nature');
 const [filter,setFilter]=useState('Todos');
 const year=useFinancialYear();
 const rawRows:FinancialRow[] = [...paidMeasurementRows(sourceObra,imported),...manualCashRows(sourceObra,imported)].filter(r=>inFinancialYear(r.data_baixa,year));
 if(!rawRows.length)return null;
 const taxPassThrough = rawRows.reduce((sum,row)=>sum+(isTaxPassThroughRow(obra,row)?Math.round(Number(row.debito)*100):0),0)/100;
 const rows = rawRows.map(row=>isTaxPassThroughRow(obra,row)?{...row,debito:0}:row);
 const sum=(k:'credito'|'debito')=>rows.reduce((a,r)=>a+Math.round(Number(r[k])*100),0)/100;
 const credit=sum('credito'),debit=sum('debito');
 const by=(key:(r:FinancialRow)=>string, source = rows)=>{const m=new Map<string,{credit:number;debit:number}>();for(const r of source){const k=key(r)||'Não classificado';const x=m.get(k)||{credit:0,debit:0};x.credit+=Math.round(Number(r.credito)*100);x.debit+=Math.round(Number(r.debito)*100);m.set(k,x);}return [...m].map(([k,v])=>({k,credit:v.credit/100,debit:v.debit/100}));};
 const monthly=by(r=>r.data_baixa.slice(0,7)).sort((a,b)=>a.k.localeCompare(b.k));
 const paymentRows = rows.filter(row => Number(row.debito) !== 0);
 const natureOf = (row: FinancialRow) =>
   resolveImportedCostNature(obra, row);
 const cats = by(natureOf, paymentRows).sort((a, b) => b.debit - a.debit);
 const laborCategories = ['Mão de Obra Direta', 'Mão de Obra Indireta'];
 const combinedLabor = cats.find(item => item.k === 'Mão de Obra Direta e Indireta');
 const classifiedPayments = [
   ...cats.filter(item => item !== combinedLabor && !laborCategories.includes(item.k)),
   ...laborCategories.map(k => cats.find(item => item.k === k) ?? {k, credit: 0, debit: 0}),
 ];
 const budgetByNature = new Map(computeCategoryBreakdown([obra]).map(row => [row.category, row.previsto]));
 const classifiedTable = <div className="overflow-x-auto">
   <table className="w-full whitespace-nowrap text-sm">
     <thead><tr>{['Natureza','Valor previsto','Pagamentos classificados'].map((label, i) =>
       <th key={label} scope="col" className={'p-2 '+(i ? 'text-right' : 'text-left')}>{label}</th>)}</tr></thead>
     <tbody>{classifiedPayments.map(item => <tr key={item.k} className="border-t">
       <td className="p-2">{item.k}</td>
       <td className="p-2 text-right">{formatCurrency(budgetByNature.get(item.k) ?? 0)}</td>
       <td className="p-2 text-right">{combinedLabor && laborCategories.includes(item.k) && !cats.some(row => row.k === item.k)
         ? '—' : formatCurrency(item.debit)}</td>
     </tr>)}</tbody>
   </table>
   {combinedLabor && <p className="border-t px-3 py-2 text-xs text-slate-600">
     Pagamentos de mão de obra ainda sem separação entre direta e indireta: {formatCurrency(combinedLabor.debit)}.
   </p>}
 </div>;
 const plans = by(row => [row.codigo_plano?.trim(), row.plano_financeiro?.trim()].filter(Boolean).join(' — '))
   .sort((a, b) => a.k.localeCompare(b.k, 'pt-BR', { numeric: true }));
 const suppliers=by(r=>r.contraparte).filter(r=>r.debit!==0).sort((a,b)=>b.debit-a.debit);
 const money=formatCurrency;
 const table=(items:{k:string;credit:number;debit:number}[],abc=false)=>{let running=0;return <div className="overflow-auto"><table className="w-full text-sm"><thead><tr><th className="text-left p-2">Item</th>{!abc&&<th className="text-right">Recebimentos</th>}<th className="text-right">Pagamentos</th><th className="text-right">{abc?'Classe / participação':'Saldo'}</th></tr></thead><tbody>{items.map(x=>{const before=running;const share=debit?x.debit/debit*100:0;running+=share;return <tr key={x.k} className="border-t"><td className="p-2">{x.k}</td>{!abc&&<td className="text-right">{money(x.credit)}</td>}<td className="text-right">{money(x.debit)}</td><td className="text-right">{abc?(before<80?'A':before<95?'B':'C')+' · '+share.toFixed(2)+'%':money(x.credit-x.debit)}</td></tr>})}</tbody></table></div>};
 const collapsible = (title: string, items: { k: string; credit: number; debit: number }[], content?: React.ReactNode) => (
   <details className="group rounded-lg border border-slate-200">
     <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-3 font-semibold focus-visible:outline-2 focus-visible:outline-blue-600 [&::-webkit-details-marker]:hidden">
       <span>{title}</span>
       <span className="rounded-md border border-blue-300 bg-white px-3 py-1 text-sm text-blue-800 group-open:hidden">Expandir tabela</span>
       <span className="hidden rounded-md border border-blue-300 bg-white px-3 py-1 text-sm text-blue-800 group-open:inline-block">Recolher tabela</span>
     </summary>
     {content ?? table(items)}
   </details>
 );
 if(mode==='abc'){
   let accumulated=0;
   const items=(dimension==='nature'?cats:suppliers).map((item,index)=>{
     const previous=accumulated;
     accumulated+=Math.round(item.debit*100);
     const base=Math.round(debit*100);
     const share=base>0?Math.round(item.debit*100)/base*100:null;
     const cumulative=base>0?accumulated/base*100:null;
     const group=base<=0?'—':previous*100<base*80?'A':previous*100<base*95?'B':'C';
     return {...item,index,share,cumulative,group};
   });
   const percent=(value:number|null)=>value===null?'—':value.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';
   const colors:Record<string,string>={A:'bg-blue-100 text-blue-800',B:'bg-amber-100 text-amber-900',C:'bg-slate-100 text-slate-700'};
   return <section className="surface-card space-y-5 rounded-xl p-5">
     <header><h2 className="text-xl font-bold">Curva ABC de pagamentos</h2><p className="mt-1 text-sm text-slate-500">Custos pagos líquidos por data de baixa, sem repasses tributários · Total: <strong>{money(debit)}</strong></p></header>
     <div className="flex flex-wrap gap-2" aria-label="Agrupar pagamentos">
       {(['nature','supplier'] as const).map(key=><button key={key} type="button" aria-pressed={dimension===key} onClick={()=>{setDimension(key);setFilter('Todos');}} className={'rounded-lg border px-4 py-2 text-sm font-semibold '+(dimension===key?'border-blue-600 bg-blue-50 text-blue-800':'border-slate-200')}>{key==='nature'?'Por natureza':'Por fornecedor'}</button>)}
     </div>
     {debit>0 && <div className="grid gap-2 sm:grid-cols-3" aria-label="Filtrar por classe">
       {['A','B','C'].map(group=>{
         const records=items.filter(item=>item.group===group);
         return <button type="button" key={group} aria-pressed={filter===group} onClick={()=>setFilter(filter===group?'Todos':group)} className={'rounded-xl border p-3 text-left '+(filter===group?'border-blue-600':'border-transparent')+' '+colors[group]}>
           <span className="block text-sm font-semibold">Classe {group} · {records.length} {records.length===1?'item':'itens'}</span>
           <strong className="block text-lg">{money(records.reduce((sum,item)=>sum+Math.round(item.debit*100),0)/100)}</strong>
           <span className="text-xs">{percent(records.reduce((sum,item)=>sum+(item.share??0),0))} dos pagamentos</span>
         </button>;
       })}
     </div>}
     <p className="text-sm text-slate-600">{filter==='Todos'?'Classes A e B incluem o item que cruza os limites de 80% e 95% acumulados, respectivamente.': 'Exibindo classe '+filter+' · Clique na classe selecionada para mostrar todas.'}</p>
     <div className="overflow-x-auto rounded-xl border border-slate-200">
       <table className="w-full min-w-[740px] text-sm">
         <thead><tr>{['Posição',dimension==='nature'?'Natureza':'Fornecedor','Pagamentos','Participação','Acumulado','Classe'].map((label,index)=><th key={label} scope="col" className={'p-3 '+(index>1?'text-right':'text-left')}>{label}</th>)}</tr></thead>
         <tbody>{items.filter(item=>filter==='Todos'||item.group===filter).map(item=><tr key={item.k} className="border-t border-slate-100">
           <td className="p-3 tabular-nums">{item.index+1}</td>
           <td className="p-3 font-medium">{dimension==='nature'&&onViewNature?<button type="button" className="text-left text-blue-800 underline underline-offset-2" onClick={()=>onViewNature(item.k)}>{item.k}</button>:item.k}</td>
           <td className="p-3 text-right font-semibold tabular-nums">{money(item.debit)}</td>
           <td className="p-3 text-right tabular-nums">{percent(item.share)}<div aria-hidden="true" className="ml-auto mt-1 h-1.5 w-24 rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-600" style={{width:Math.max(0,Math.min(100,item.share??0))+'%'}}/></div></td>
           <td className="p-3 text-right tabular-nums">{percent(item.cumulative)}</td>
           <td className="p-3 text-right"><span className={'rounded-md px-2 py-1 font-semibold '+(colors[item.group]??'')}>{item.group}</span></td>
         </tr>)}
         {!items.some(item=>filter==='Todos'||item.group===filter)&&<tr><td colSpan={6} className="p-6 text-center text-slate-500">Nenhum pagamento nesta seleção.</td></tr>}</tbody>
       </table>
     </div>
   </section>;
 }
 const paid = mode==='summary' ? paidSummary : undefined;
 const indicators = paid ? [
   ['Valor recebido',paid.revenue],['Gasto líquido',paid.spend],['Resultado dos recebimentos',paid.result],['Previsto − gasto líquido',paid.balance]
 ] : [['Receitas recebidas',credit],['Despesas pagas',debit],[obra.id==='obra-17b2805f'?'Resultado dos recebimentos':'Saldo financeiro',credit-debit],['Orçamento menos pagamentos',budget-debit]];
  return <section className="surface-card rounded-xl p-5 space-y-4"><h2 className="text-lg font-bold">{paid?'Financeiro realizado — valor recebido':mode==='dre'?'Demonstrativo financeiro — regime de caixa':mode==='measurements'?'Recebimentos importados (não são medições físicas)':mode==='abc'?'Curva ABC de pagamentos realizados':mode==='cash' && obra.id==='obra-17b2805f'?'Recebimentos e despesas por mês':mode==='cash'?'Fluxo de caixa realizado e fechamento mensal':'Financeiro realizado — caixa consolidado'}</h2><p className="text-sm text-slate-500">{paid ? <>Valor recebido de {paid.count} medições já pagas, líquido das deduções no recebimento.</> : <>{rows.length} movimentações por data de baixa. Inclui pagamentos manuais conciliados e desconta devoluções.</>}</p>{taxPassThrough!==0&&<p className="text-sm text-slate-600">Imposto retido — repasse fora do custo: {money(taxPassThrough)}. O débito original permanece nas movimentações.</p>}<div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{indicators.map(([label,value])=><div key={String(label)} className="rounded-xl bg-slate-50 p-4"><p className="text-sm text-slate-500">{label}</p><p className="font-bold text-lg">{String(label).includes('Previsto −')||String(label).includes('Orçamento menos')?budget>0?money(Number(value)):'Não aplicável':money(Number(value))}</p></div>)}</div>
 {mode==='measurements'&&<div className="overflow-auto"><table className="w-full text-sm"><thead><tr><th className="text-left p-2">Data de baixa</th><th className="text-left">Cliente / contraparte</th><th className="text-left">Documento</th><th className="text-right">Recebido</th></tr></thead><tbody>{rows.filter(r=>r.credito!==0).map((r,i)=><tr key={i} className="border-t"><td className="p-2">{r.data_baixa}</td><td>{r.contraparte}</td><td>{r.documento}</td><td className="text-right">{money(r.credito)}</td></tr>)}</tbody></table></div>}
 {(mode === 'cash' || mode === 'dre') && collapsible('Fechamento mensal realizado', monthly)}
 {(mode === 'dre' || mode === 'summary') && collapsible('Pagamentos classificados por natureza', classifiedPayments, classifiedTable)}
 {(mode === 'dre' || mode === 'summary') && collapsible(paid?'Medições e despesas por plano financeiro':'Movimentações por plano financeiro', plans)}


 </section>;
}
