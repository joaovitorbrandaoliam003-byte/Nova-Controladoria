import React, { useMemo, useState, useRef } from 'react';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, BarChart3, ChevronRight, Search, ShieldCheck, Target } from 'lucide-react';
import type { Lancamento, Obra } from '../types/construction';
import { formatCurrency, formatDateBR } from '../utils/finance';
import { diagnoseCosts, suggestedInvestigation, type CostDiagnostic, type CostRisk } from '../utils/costIntelligence';

import { CostCenterFilter } from './CostCenterFilter';
import { PurchaseIntelligence } from './PurchaseIntelligence';
import type { CashRow } from '../utils/cashProjection';
import { scopeEntries, ALL_CENTERS } from '../utils/strategicMetrics';
import { budgetForCenter } from '../utils/strategicScope';

type Filter = 'all' | CostRisk;
type Props = {
  obra: Obra;
  entries: readonly Lancamento[];
  imported?: readonly CashRow[];
  onViewCategory: (category: string) => void;
};

const money = (value: number) => formatCurrency(value / 100);
const percent = (value: number | null) => value === null ? '—' : value.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
const labels: Record<CostRisk, string> = {
  overrun: 'Acima da verba', unbudgeted: 'Sem orçamento', watch: 'Atenção', within: 'Dentro da verba',
};
const colors: Record<CostRisk, string> = {
  overrun: 'bg-rose-50 text-rose-800 ring-1 ring-rose-200',
  unbudgeted: 'bg-orange-50 text-orange-800 ring-1 ring-orange-200',
  watch: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  within: 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200',
};

export function CostIntelligence({ obra, entries, imported = [], onViewCategory }: Props) {
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'priority' | 'spend' | 'budget'>('priority');
  const [selected, setSelected] = useState<string>();
  const [center,setCenter] = useState(ALL_CENTERS);
  const investigationRef = useRef<HTMLDivElement>(null);
  const scopedEntries = useMemo(() => scopeEntries(obra,entries,center), [obra,entries,center]);
  const report = useMemo(() => diagnoseCosts(budgetForCenter(obra,center), scopedEntries, obra.costCenters), [obra, scopedEntries,center]);
  const selectNature = (category:string) => {setSelected(category); investigationRef.current?.scrollIntoView({behavior:'smooth',block:'start'});};
  const visible = useMemo(() => {
    const rows = report.rows.filter(row => (filter === 'all' || row.risk === filter) && row.category.toLocaleLowerCase('pt-BR').includes(query.trim().toLocaleLowerCase('pt-BR')));
    if (sort === 'spend') rows.sort((a,b) => b.spentCents - a.spentCents);
    if (sort === 'budget') rows.sort((a,b) => b.budgetCents - a.budgetCents);
    return rows;
  }, [report, filter, query, sort]);
  const detail = report.rows.find(row => row.category === selected);
  const investigated = report.overrunCents + report.unbudgetedCents;
  const top = [...report.rows].filter(row => row.spentCents > 0).sort((a,b) => b.spentCents - a.spentCents).slice(0, 5);
  const consumption = report.totalBudgetCents > 0 ? report.totalSpentCents / report.totalBudgetCents * 100 : null;

  return <section className="cost-intelligence space-y-5" aria-label="Inteligência de Custos">
    <div className="surface-card p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-slate-900"><Target className="h-5 w-5 text-blue-700"/><h2 className="text-xl font-bold">Inteligência de Custos</h2></div>
          <p className="mt-1 text-sm text-slate-600">Priorize gargalos por impacto financeiro e investigue os lançamentos que explicam cada desvio.</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800"><ShieldCheck className="h-4 w-4"/> Somente análise</span>
      </div>
      <div className="mt-5"><CostCenterFilter obra={obra} value={center} onChange={value=>{setCenter(value);setSelected(undefined);}}/></div>
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Gasto gerencial" amount={money(report.totalSpentCents)} caption={percent(consumption) + ' do orçamento por natureza'} tone="neutral"/>
        <Kpi label="Excesso de orçamento" amount={money(report.overrunCents)} caption={report.overrunCount + ' item(ns) acima da verba'} tone="danger"/>
        <Kpi label="Gasto sem orçamento" amount={money(report.unbudgetedCents)} caption={report.unbudgetedCount + ' natureza(s) sem verba'} tone="warning"/>
        <Kpi label="Valor a investigar" amount={money(investigated)} caption="Excessos + gastos sem verba" tone="neutral"/>
      </div>
      <p className="mt-3 text-xs text-slate-500">Escopo selecionado: pagamentos conciliados e provisões gerenciais disponíveis, deduzidos os estornos. O valor a investigar não representa economia já realizada ou garantida.</p>
    </div>

    <PurchaseIntelligence key={center} entries={scopedEntries} imported={imported} centers={obra.costCenters} onViewCategory={onViewCategory}/>

    <div className="grid grid-cols-1 gap-5">
      <div className="surface-card min-w-0 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h3 className="text-xl font-bold text-slate-900">Mapa de gargalos</h3><p className="text-xs text-slate-500">Orçamento vigente e gasto líquido por natureza.</p></div>
          <label className="text-xs font-medium text-slate-600">Ordenar por
            <select className="ml-2 rounded-lg border border-slate-300 bg-white py-1.5 px-2 text-xs text-slate-800" value={sort} onChange={event => setSort(event.target.value as typeof sort)}>
              <option value="priority">Prioridade</option><option value="spend">Maior gasto</option><option value="budget">Maior verba</option>
            </select>
          </label>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {([['all', 'Todos', report.rows.length], ['overrun', 'Acima da verba', report.overrunCount], ['unbudgeted', 'Sem orçamento', report.unbudgetedCount], ['watch', 'Atenção ≥ 80%', report.watchCount]] as const).map(([value, label, count]) =>
            <button key={value} type="button" aria-pressed={filter === value} onClick={() => {setFilter(value); setSelected(undefined);}} className={'rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ' + (filter === value ? 'border-blue-700 bg-blue-50 text-blue-800' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50')}>{label} <span className="ml-1 tabular-nums">{count}</span></button>
          )}
        </div>
        <label className="mt-3 flex items-center gap-2 rounded-lg border border-slate-300 px-3">
          <Search className="h-4 w-4 text-slate-400 shrink-0"/>
          <input aria-label="Pesquisar natureza" className="w-full min-w-0 py-2 text-sm outline-none" placeholder="Pesquisar natureza" value={query} onChange={event => {setQuery(event.target.value); setSelected(undefined);}}/>
        </label>
        <div className="cost-map-scroll mt-4 overflow-auto rounded-xl border border-slate-200" role="region" aria-label="Tabela do mapa de gargalos" tabIndex={0}>
          <table className="cost-map-table w-full text-left">
            <thead className="sticky top-0 bg-slate-50 font-semibold text-slate-600"><tr><th className="p-3">Natureza</th><th className="p-3 text-right">Previsto vigente</th><th className="p-3 text-right">Gasto líquido</th><th className="p-3 text-right">Saldo</th><th className="p-3">Situação</th><th className="p-3"><span className="sr-only">Detalhes</span></th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map(row => <tr className={detail?.category === row.category ? 'bg-blue-50/50' : 'hover:bg-slate-50'} key={row.category}>
                <td className="p-3 font-medium text-slate-900"><button type="button" className="text-left hover:text-blue-700 hover:underline" onClick={() => selectNature(row.category)}>{row.category}</button></td>
                <td className="p-3 text-right whitespace-nowrap tabular-nums">{money(row.budgetCents)}</td>
                <td className="p-3 text-right whitespace-nowrap font-semibold tabular-nums">{money(row.spentCents)}</td>
                <td className={'p-3 text-right whitespace-nowrap tabular-nums ' + (row.budgetCents - row.spentCents < 0 ? 'font-semibold text-rose-700' : 'text-emerald-700')}>{money(row.budgetCents-row.spentCents)}</td>
                <td className="p-3"><span className={'inline-block whitespace-nowrap cost-risk-tag rounded-full px-3 py-1.5 font-semibold ' + colors[row.risk]}>{labels[row.risk]}</span><span className="mt-1 block text-sm text-slate-600">{percent(row.consumption)}</span></td>
                <td className="p-3"><button type="button" onClick={() => selectNature(row.category)} aria-label={'Investigar ' + row.category} className="cost-investigate-button rounded-lg border border-blue-200 bg-blue-50 p-2 text-blue-700 hover:bg-blue-100 hover:border-blue-300"><ChevronRight className="h-5 w-5"/></button></td>
              </tr>)}
              {visible.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-sm text-slate-500">Nenhum item correspondente aos filtros.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-500">{visible.length} de {report.rows.length} naturezas • Clique em uma natureza para investigar.</p>
      </div>

    </div>
    <div ref={investigationRef} className="surface-card scroll-mt-20 p-4 sm:p-6">
      <h3 className="text-lg font-bold text-slate-900">Investigação da natureza</h3>
      <label className="mt-3 block max-w-2xl text-sm font-semibold text-slate-700">Selecione a natureza que deseja investigar
        <select aria-label="Selecionar natureza para investigação" className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white p-3 text-sm" value={detail?.category??''} onChange={e=>setSelected(e.target.value||undefined)}>
          <option value="">Selecione uma natureza…</option>
          {[...report.rows].sort((a,b)=>a.category.localeCompare(b.category,'pt-BR')).map(row=><option key={row.category} value={row.category}>{row.category} · {money(row.spentCents)} · {labels[row.risk]}</option>)}
        </select>
      </label>
      {!detail&&<p className="mt-3 text-sm text-slate-500">Escolha qualquer natureza acima ou clique em uma linha do mapa de gargalos para abrir seus fornecedores, evolução e lançamentos.</p>}
    </div>
    {detail && <Investigation key={center+':'+detail.category} row={detail} onViewCategory={onViewCategory} scoped={center!==ALL_CENTERS}/>}
    <div className="surface-card min-w-0 p-4 sm:p-5">
        <div className="flex items-center gap-2"><BarChart3 className="h-4 w-4 text-blue-700"/><h3 className="text-lg font-bold text-slate-900">Concentração de despesas</h3></div>
        <p className="mt-1 text-xs text-slate-500">Maiores naturezas por valor líquido, sem pressupor desperdício.</p>
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {top.map(row => <button key={row.category} type="button" className="block w-full min-w-0 rounded-lg border border-slate-200 p-3 text-left hover:border-blue-300 hover:bg-slate-50" onClick={() => {setFilter('all');setQuery('');selectNature(row.category);}}>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span className="font-medium text-slate-800">{row.category}</span><span className="font-semibold tabular-nums whitespace-nowrap">{money(row.spentCents)}</span></div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100"><div className={'h-full rounded-full ' + (row.risk === 'overrun' ? 'bg-rose-500' : 'bg-blue-600')} style={{ width: Math.min(100, row.spentCents / top[0].spentCents * 100) + '%' }}/></div>
            <div className="mt-1 text-xs text-slate-500">{report.totalSpentCents > 0 ? percent(row.spentCents / report.totalSpentCents * 100) + ' dos gastos líquidos' : '—'}</div>
          </button>)}
          {!top.length && <p className="text-sm text-slate-500">Sem despesas líquidas positivas para exibir.</p>}
        </div>
      </div>
  </section>;
}

function Kpi({label,amount,caption,tone}: {label: string; amount: string; caption: string; tone: 'neutral'|'danger'|'warning'}) {
  return <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
    <p className="text-xs font-semibold text-slate-600">{label}</p>
    <p className={'mt-2 break-words text-xl font-bold tabular-nums ' + (tone === 'danger' ? 'text-rose-700' : tone === 'warning' ? 'text-orange-700' : 'text-slate-900')}>{amount}</p>
    <p className="mt-1 text-xs text-slate-500">{caption}</p>
  </div>;
}

function Investigation({ row, onViewCategory, scoped }: { row: CostDiagnostic; onViewCategory: Props['onViewCategory']; scoped:boolean }) {
  const [showAll, setShowAll] = useState(false);
  const monthly = row.months.slice(-8);
  const monthMax = Math.max(1, ...monthly.map(item => Math.abs(item.cents)));
  return <div className="surface-card min-w-0 p-4 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="text-xs font-semibold text-blue-700">Investigação da natureza</p>
        <h3 className="mt-1 text-lg font-bold text-slate-900">{row.category}</h3>
        <p className="mt-1 text-sm text-slate-600">{row.entries.length} lançamento(s) • Gasto líquido {money(row.spentCents)}</p>
      </div>
      <button type="button" onClick={() => onViewCategory(row.category)} className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-100">{scoped ? "Abrir movimentações da natureza (obra)" : "Abrir movimentações"} <span aria-hidden="true">›</span></button>
    </div>
    <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"/>
      <div><p className="text-xs font-bold text-amber-900">Próximo passo sugerido</p><p className="mt-1 text-sm text-amber-900">{suggestedInvestigation(row.category, row.risk)}</p></div>
    </div>
    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
      <Kpi label="Despesa bruta" amount={money(row.grossCents)} caption="Lançamentos positivos" tone="neutral"/>
      <Kpi label="Estornos" amount={money(row.reversalsCents)} caption="Já deduzidos do custo líquido" tone="neutral"/>
      <Kpi label="Desvio a investigar" amount={money(row.exposureCents)} caption={labels[row.risk]} tone={row.exposureCents ? 'danger' : 'neutral'}/>
    </div>
    <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
      <div className="min-w-0">
        <h4 className="text-sm font-bold text-slate-900">Principais contrapartes</h4>
        <p className="mt-1 text-xs text-slate-500">Inclui fornecedores, funcionários e demais registros.</p>
        <div className="mt-3 divide-y divide-slate-100">
          {row.counterparts.slice(0, 6).map(item => <div key={item.name} className="flex items-start justify-between gap-2 py-2.5 text-sm"><div className="min-w-0"><p className="break-words font-medium text-slate-800">{item.name}</p><p className="text-xs text-slate-500">{item.count} registro(s)</p></div><span className="font-semibold tabular-nums whitespace-nowrap">{money(item.cents)}</span></div>)}
          {!row.counterparts.length && <p className="py-2 text-sm text-slate-500">Nenhum lançamento para esta natureza.</p>}
        </div>
      </div>
      <div className="min-w-0">
        <h4 className="text-sm font-bold text-slate-900">Evolução mensal dos gastos</h4>
        <p className="mt-1 text-xs text-slate-500">Até 8 meses com movimentações, por data registrada.</p>
        <div className="mt-3 space-y-2.5">
          {monthly.map(item => <div key={item.month} className="grid grid-cols-[3.75rem_minmax(0,1fr)_auto] items-center gap-2 text-xs">
            <span className="text-slate-600">{item.month === 'Sem data' ? item.month : item.month.slice(5)+'/'+item.month.slice(0,4)}</span>
            <div className="h-2 rounded-full bg-slate-100"><div className={'h-2 rounded-full ' + (item.cents < 0 ? 'bg-emerald-500' : 'bg-blue-600')} style={{width: Math.abs(item.cents)/monthMax*100+'%'}}/></div>
            <span className="font-medium tabular-nums whitespace-nowrap">{money(item.cents)}</span>
          </div>)}
          {!monthly.length && <p className="text-sm text-slate-500">Sem movimentações nesse item.</p>}
        </div>
      </div>
    </div>
    <div className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-bold text-slate-900">Lançamentos por impacto financeiro</h4>{row.entries.length > 10 && <button type="button" onClick={() => setShowAll(prev => !prev)} className="text-xs font-semibold text-blue-700 underline">{showAll ? 'Mostrar 10 maiores' : 'Exibir todos (' + row.entries.length + ')'}</button>}</div>
      <div className="mt-3 overflow-auto max-h-[42rem] rounded-xl border border-slate-200">
        <table className="w-full min-w-[850px] text-left">
          <thead className="sticky top-0 bg-slate-50 text-slate-600"><tr><th className="p-3">Data</th><th className="p-3">Contraparte / documento</th><th className="p-3">Descrição</th><th className="p-3 text-right">Valor</th></tr></thead>
          <tbody className="divide-y divide-slate-100">{(showAll ? row.entries : row.entries.slice(0,10)).map(entry => <tr key={entry.id} className="hover:bg-slate-50">
            <td className="p-3 whitespace-nowrap text-slate-600">{entry.date ? formatDateBR(entry.date) : '—'}</td><td className="p-3 font-medium text-slate-800">{entry.counterpart}<span className="block text-xs font-normal text-slate-500">{entry.document}</span></td>
            <td className="p-3 text-slate-700">{entry.description}{entry.provision && <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">Provisão</span>}</td>
            <td className="p-3 text-right whitespace-nowrap font-semibold tabular-nums"><span className={'inline-flex items-center gap-1 '+(entry.cents < 0 ? 'text-emerald-700' : 'text-slate-900')}>{entry.cents < 0 ? <ArrowDownRight className="h-3 w-3"/> : <ArrowUpRight className="h-3 w-3 text-slate-400"/>}{money(entry.cents)}</span></td>
          </tr>)}
          {!row.entries.length && <tr><td colSpan={4} className="p-6 text-center text-slate-500">Não existem gastos registrados para esta natureza.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  </div>;
}



