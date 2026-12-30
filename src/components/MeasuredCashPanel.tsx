import {useMemo,useState} from 'react';
import type {ExpenseReportFilter,Obra} from '../types/construction';
import {formatCurrency,formatMonthLabel} from '../utils/finance';
import {measuredCash,receiptShare} from '../utils/measuredCash';

const money=(cents:number)=>formatCurrency(cents/100);

export function MeasuredCashPanel({obra,filter}:{obra:Obra;filter?:ExpenseReportFilter}) {
  const data=useMemo(()=>measuredCash(obra,filter),[obra,filter]);
  const [expanded,setExpanded]=useState(false);
  const [month,setMonth]=useState('');
  if(!data) return null;
  const {rows,series}=data;
  const selected=series.find(m=>m.key===month);
  const {received,spent}=selected??data;
  const amount=(row:typeof rows[number])=>selected?(row.monthly.get(selected.key)??0):row.spent;
  const ordered=selected?[...rows].sort((a,b)=>amount(b)-amount(a)):rows;
  const shown=expanded?ordered:ordered.slice(0,5);
  const cell='px-3 py-2.5 whitespace-nowrap text-right tabular-nums';
  return <section className="surface-card min-w-0 overflow-hidden rounded-xl" aria-label={'Desembolsos por natureza de '+obra.code}>
    <div className="flex flex-wrap justify-between items-start gap-3 p-5">
      <div><p className="text-xs font-semibold text-blue-700">{obra.code} · {obra.name}</p>
        <h2 className="mt-1 text-lg font-semibold text-slate-900">Desembolsos por natureza</h2>
        <p className="text-xs text-slate-600">Participação sobre os recebimentos da obra. A evolução mensal segue a data de baixa.</p>
      </div>
      <label className="text-xs font-medium text-slate-600">Período de comparação
        <select className="block mt-1 rounded-lg border bg-white px-3 py-2 text-sm" value={selected?.key??''} onChange={e=>setMonth(e.target.value)}>
          <option value="">Período completo</option>
          {series.map(m=><option key={m.key} value={m.key}>{formatMonthLabel(m.key)}</option>)}
        </select>
      </label>
    </div>
    <div className="mx-5 mb-4 grid gap-3 rounded-lg bg-slate-50 p-4 sm:grid-cols-3">
      {['Recebimentos','Desembolsos','% dos recebimentos'].map((label,i)=><div key={label}><p className="text-xs text-slate-600">{label}</p>
      <strong className="text-base tabular-nums text-slate-900">{[money(received),money(spent),receiptShare(spent,received)][i]}</strong></div>)}
    </div>
    <div className="overflow-auto max-h-[34rem]">
      <table className="w-full text-xs text-slate-700">
        <thead className="sticky top-0 z-10 bg-slate-100"><tr>
          <th className="sticky left-0 z-10 bg-slate-100 px-4 py-3 text-left">Natureza</th>
          <th className={cell}>Desembolsos</th><th className={cell}>% dos recebimentos</th>
          {series.map(m=><th key={m.key} className={cell+(selected===m?' bg-blue-100':'')}>{formatMonthLabel(m.key)}</th>)}
        </tr></thead>
        <tbody>{shown.map(row=><tr key={row.name} className="border-b border-slate-100 hover:bg-blue-50">
          <th className="sticky left-0 min-w-40 max-w-60 bg-white px-4 py-3 text-left font-medium">{row.name}</th>
          <td className={cell+' font-semibold'}>{money(amount(row))}</td><td className={cell+' font-semibold text-blue-700'}>{receiptShare(amount(row),received)}</td>
          {series.map(m=><td key={m.key} className={cell+(selected===m?' bg-blue-50':'')}>{money(row.monthly.get(m.key)??0)}</td>)}
        </tr>)}</tbody>
        <tfoot className="bg-slate-100 font-semibold">{['spent','received'].map((kind,i)=><tr key={kind}>
          <th className="sticky left-0 bg-slate-100 px-4 text-left">{i?'Recebimentos':'Total de desembolsos'}</th>
          <td className={cell}>{money(i?received:spent)}</td><td className={cell}>{i?'':receiptShare(spent,received)}</td>
          {series.map(m=><td key={m.key} className={cell}>{money(i?m.received:m.spent)}</td>)}
        </tr>)}</tfoot>
      </table>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs text-slate-600">
      <span>{shown.length} de {rows.length} naturezas · — indica período sem recebimentos positivos.</span>
      {rows.length>5&&<button className="font-semibold text-blue-700" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?'Mostrar as 5 maiores':'Ver todas as naturezas'}</button>}
    </div>
  </section>
}
