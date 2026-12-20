import React,{useMemo,useState} from 'react';
import {Bar,BarChart,CartesianGrid,Cell,ReferenceLine,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts';
import {BarChart3,ChartColumn,Table2} from 'lucide-react';
import {formatCurrency,formatCompactCurrency} from '../utils/finance';
import {buildTreasuryStatement,type MonthlyCashFlow,type MonthlyStatementRow} from '../utils/treasuryStatement';

const brl=(value:number)=>formatCurrency(value/100);
const signedColor=(value:number)=>value<0?'text-rose-700':value>0?'text-emerald-700':'text-slate-700';
const positive='#059669',negative='#dc2626',neutral='#94a3b8',outgoing='#64748b';
type View='net'|'compare'|'table';
const choices=[{id:'net',label:'Saldo mensal',icon:ChartColumn},{id:'compare',label:'Entradas × saídas',icon:BarChart3},{id:'table',label:'Somente tabela',icon:Table2}] as const;

function MonthlyTooltip({active,payload}:{active?:boolean;payload?:readonly any[]}) {
  const row:MonthlyStatementRow|undefined=payload?.[0]?.payload;
  if(!active||!row)return null;
  return <div className="min-w-[220px] rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-xl">
    <p className="mb-3 border-b border-slate-200 pb-2 font-bold text-slate-900">{row.label}</p>
    <div className="space-y-2">
      <div className="flex justify-between gap-5"><span className="text-slate-600">Entradas</span><b className="tabular-nums text-slate-900">{brl(row.inflow)}</b></div>
      <div className="flex justify-between gap-5"><span className="text-slate-600">Saídas</span><b className="tabular-nums text-slate-900">{brl(row.outflow)}</b></div>
      <div className="flex justify-between gap-5 border-t border-slate-200 pt-2"><span className="font-semibold text-slate-700">Saldo do mês</span><b className={'tabular-nums '+signedColor(row.net)}>{brl(row.net)}</b></div>
      <div className="flex justify-between gap-5"><span className="text-slate-600">Fluxo acumulado</span><b className="tabular-nums">{row.accumulated===null?'—':brl(row.accumulated)}</b></div>
    </div>
  </div>;
}

export function TreasuryMonthlyFlow({flows}:{flows:readonly MonthlyCashFlow[]}) {
  const [view,setView]=useState<View>('net');
  const statement=useMemo(()=>buildTreasuryStatement(flows),[flows]);
  const {dated,rows,positiveCount,negativeCount,neutralCount,worst}=statement;
  const comparing=view==='compare';
  const hasChart=view!=='table'&&dated.length>0;
  return <div className="space-y-5">
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
        <p className="text-sm font-semibold text-emerald-800">Meses com entradas superiores às saídas</p>
        <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-800">{positiveCount}</p>
      </div>
      <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-4 py-3">
        <p className="text-sm font-semibold text-rose-800">Meses com saídas superiores às entradas</p>
        <p className="mt-1 text-2xl font-bold tabular-nums text-rose-800">{negativeCount}</p>
      </div>
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
        <p className="text-sm font-semibold text-slate-600">Maior déficit mensal</p>
        <p className={'mt-1 text-xl font-bold tabular-nums '+(worst?'text-rose-700':'text-slate-600')}>{worst?brl(worst.net):'—'}</p>
        <p className="mt-1 text-xs text-slate-600">{worst?worst.label:'Nenhum mês negativo identificado'}</p>
      </div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="inline-flex max-w-full flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1" role="group" aria-label="Visualização do fluxo mensal">
        {choices.map(({id,label,icon:Icon})=><button key={id} type="button" onClick={()=>setView(id)} aria-pressed={view===id} className={'inline-flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-colors '+(view===id?'bg-white text-blue-800 shadow-sm ring-1 ring-slate-200':'text-slate-600 hover:bg-white/70 hover:text-slate-900')}><Icon className="h-4 w-4 shrink-0"/>{label}</button>)}
      </div>
      <p className="text-xs text-slate-500">{dated.length} mês(es) com registro{neutralCount>0?' · '+neutralCount+' equilibrado(s)':''}</p>
    </div>
    {hasChart&&<div className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div><h3 className="text-base font-bold text-slate-900">{comparing?'Entradas e saídas por mês':'Resultado de caixa por mês'}</h3><p className="mt-1 text-xs text-slate-600">{comparing?'Compare as duas movimentações líquidas, sem sobrepor uma linha de saldo.':'Acima de zero: entradas maiores que saídas. Abaixo de zero: saídas maiores que entradas.'}</p></div>
        <div className="flex flex-wrap gap-3 text-xs font-medium text-slate-700">
          {comparing?<><span className="inline-flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm" style={{background:positive}}/>Entradas</span><span className="inline-flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm" style={{background:outgoing}}/>Saídas</span></>:<><span className="inline-flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm" style={{background:positive}}/>Saldo positivo</span><span className="inline-flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm" style={{background:negative}}/>Saldo negativo</span></>}
        </div>
      </div>
      <div className="w-full overflow-x-auto" role="region" aria-label={comparing?'Comparação das entradas e saídas mensais':'Gráfico do saldo mensal positivo ou negativo'} tabIndex={0}>
        <div style={{minWidth:Math.max(520,dated.length*(comparing?57:44)+90)}} className="h-[320px] sm:h-[355px]">
          <ResponsiveContainer width="100%" height="100%" debounce={100}>
            <BarChart data={dated} margin={{top:12,right:10,left:0,bottom:8}} barCategoryGap={comparing?'20%':'28%'} barGap={3} accessibilityLayer>
              <CartesianGrid stroke="#e5ebf2" strokeDasharray="3 3" vertical={false}/>
              <XAxis dataKey="shortLabel" tick={{fontSize:12,fill:'#475569'}} tickLine={false} axisLine={{stroke:'#cbd5e1'}} interval={0} height={36}/>
              <YAxis domain={[(min:number)=>Math.min(0,min),(max:number)=>Math.max(0,max)]} tickFormatter={(value:number)=>formatCompactCurrency(value/100)} tick={{fontSize:12,fill:'#475569'}} tickLine={false} axisLine={false} width={99}/>
              <Tooltip content={<MonthlyTooltip/>} cursor={{fill:'#f1f5f9',opacity:.8}}/>
              <ReferenceLine y={0} stroke="#64748b" strokeWidth={1.5}/>
              {comparing?<><Bar name="Entradas" dataKey="inflow" fill={positive} maxBarSize={34} radius={3} isAnimationActive={false}/><Bar name="Saídas" dataKey="outflow" fill={outgoing} maxBarSize={34} radius={3} isAnimationActive={false}/></>:<Bar name="Saldo do mês" dataKey="net" maxBarSize={46} radius={3} isAnimationActive={false}>{dated.map(m=><Cell key={m.month} fill={m.net<0?negative:m.net>0?positive:neutral}/>)}</Bar>}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
      <p className="mt-1 text-xs text-slate-500">Passe o cursor sobre um mês para ver os valores exatos. Todos estão disponíveis na tabela.</p>
    </div>}
    {!dated.length&&view!=='table'&&<div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-center text-sm text-slate-600">Nenhum mês com data válida neste escopo.</div>}
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="text-base font-bold text-slate-900">Demonstrativo do fluxo de caixa</h3><p className="text-xs text-slate-600">Acumulado desde o primeiro mês exibido; não é saldo bancário.</p></div>
      <div className="overflow-x-auto rounded-xl border border-slate-200" role="region" tabIndex={0} aria-label="Demonstrativo mensal de entradas, saídas, saldo e fluxo acumulado">
        <table className="treasury-monthly-table treasury-statement-table w-full min-w-[790px] text-left">
          <thead className="bg-slate-50 text-slate-700"><tr>{['Mês','Entradas','Saídas','Saldo do mês','Fluxo acumulado'].map(label=><th key={label} scope="col" className="p-3 font-semibold">{label}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map(m=><tr key={m.month} className={m.net<0?'treasury-month-deficit':''}><td className="p-3 font-semibold text-slate-800"><span className="inline-flex items-center gap-2"><i aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{background:m.net<0?negative:m.net>0?positive:neutral}}/>{m.label}</span></td><td className="p-3 tabular-nums text-slate-800">{brl(m.inflow)}</td><td className="p-3 tabular-nums text-slate-800">{brl(m.outflow)}</td><td className={'p-3 font-bold tabular-nums '+signedColor(m.net)}>{brl(m.net)}</td><td className={'p-3 font-semibold tabular-nums '+(m.accumulated===null?'text-slate-500':signedColor(m.accumulated))}>{m.accumulated===null?'—':brl(m.accumulated)}</td></tr>)}
            {!rows.length&&<tr><td colSpan={5} className="p-8 text-center text-sm text-slate-500">Sem movimentações realizadas no escopo selecionado.</td></tr>}
          </tbody>
          {!!rows.length&&<tfoot><tr className="treasury-total"><td className="p-3 font-bold text-slate-900">Total registrado</td><td className="p-3 font-bold tabular-nums">{brl(statement.inflow)}</td><td className="p-3 font-bold tabular-nums">{brl(statement.outflow)}</td><td className={'p-3 font-bold tabular-nums '+signedColor(statement.net)}>{brl(statement.net)}</td><td className={'p-3 font-bold tabular-nums '+(statement.accumulated===null?'text-slate-500':signedColor(statement.accumulated))}>{statement.accumulated===null?'—':brl(statement.accumulated)}</td></tr></tfoot>}
        </table>
      </div>
      {statement.undated&&<p className="mt-2 text-xs text-amber-800">Registros sem data válida integram o total registrado, mas não entram no gráfico nem no acumulado cronológico.</p>}
    </div>
  </div>;
}
