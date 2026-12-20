import React from 'react';
import type { Obra } from '../types/construction';
import { ALL_CENTERS, NO_CENTER } from '../utils/strategicMetrics';
export function CostCenterFilter({obra,value,onChange}:{obra:Obra;value:string;onChange:(v:string)=>void}) {
  return <div className="flex flex-wrap items-end gap-3">
    <label className="min-w-[220px] flex-1 text-xs font-semibold text-slate-700">Filtrar centro de custo
      <select aria-label="Filtrar centro de custo" value={value} onChange={e=>onChange(e.target.value)} className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900">
        <option value={ALL_CENTERS}>Todos os centros da obra</option>
        {[...obra.costCenters].sort((a,b)=>(a.code+' '+a.name).localeCompare(b.code+' '+b.name,'pt-BR',{numeric:true})).map(c=><option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
        <option value={NO_CENTER}>Sem centro identificado</option>
      </select>
    </label>
    {value!==ALL_CENTERS&&<button type="button" onClick={()=>onChange(ALL_CENTERS)} className="rounded-lg border border-slate-300 px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">Limpar filtro</button>}
    {obra.costCenters.length>1&&<p className="w-full text-xs text-slate-500">Importações sem identificação de centro ficam em “Sem centro identificado”, sem rateio presumido.</p>}
  </div>;
}
