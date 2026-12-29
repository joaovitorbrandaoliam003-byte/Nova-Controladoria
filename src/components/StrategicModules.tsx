import React, {useMemo,useState,useRef} from 'react';
import { AlertCircle, ArrowUpRight, BarChart3, ClipboardCheck, FileText, ListChecks, Search, ShieldCheck, Wallet, Users, Download, Plus, X } from 'lucide-react';
import type {Lancamento,Obra} from '../types/construction';
import type {CashRow} from '../utils/cashProjection';
import {formatCurrency,formatDateBR} from '../utils/finance';
import {TreasuryMonthlyFlow} from './TreasuryMonthlyFlow';
import {budgetForCenter} from '../utils/strategicScope';
import {ALL_CENTERS,strategicLabels,scopeEntries,scopeImported,scopedReport,treasuryMetrics,auditMetrics,supplierMetrics,toCents,norm,type StrategicModule} from '../utils/strategicMetrics';
import {CostCenterFilter} from './CostCenterFilter';
import {suggestedInvestigation} from '../utils/costIntelligence';

type Props = {module:StrategicModule;obra:Obra;entries:Lancamento[];cashEntries:Lancamento[];imported:CashRow[];userScope:string;totals:{budget:number;spend:number;revenue:number;result:number;measured:number};onViewCategory:(nature:string)=>void;onViewWork:()=>void;onViewReport:()=>void};
const brl=(c:number)=>formatCurrency(c/100);
const pct=(n:number)=>n.toLocaleString('pt-BR',{maximumFractionDigits:1})+'%';
const date=(d:string)=>d&&/^\d{4}-\d{2}-\d{2}/.test(d)?formatDateBR(d.slice(0,10)):'—';
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const inputClass="block w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100";
const buttonClass="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50";
const primaryClass="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50";
const subtitles:Record<StrategicModule,string> = {
  controllership:'Orçamento, execução, resultado e pontos críticos por natureza.',
  treasury:'Acompanhe entradas, saídas, repasses e compromissos registrados.',
  audit:'Identifique registros que precisam de conferência documental.',
  suppliers:'Analise concentração de pagamentos e oportunidades de negociação.',
  performance:'Transforme gargalos em ações com responsáveis, prazos e acompanhamento.'
};
const icons={controllership:BarChart3,treasury:Wallet,audit:ClipboardCheck,suppliers:Users,performance:ListChecks};
type Report=ReturnType<typeof scopedReport>;
export function StrategicModules(p:Props) {
  const [center,setCenter]=useState(ALL_CENTERS);
  const entries=useMemo(()=>scopeEntries(p.obra,p.entries,center),[p.obra,p.entries,center]);
  const cash=useMemo(()=>scopeEntries(p.obra,p.cashEntries,center),[p.obra,p.cashEntries,center]);
  const manual=useMemo(()=>scopeEntries(p.obra,p.obra.reportingPendingReceipts&&p.obra.reportingPendingCosts?[...p.obra.reportingPendingReceipts,...p.obra.reportingPendingCosts]:p.obra.lancamentos,center),[p.obra,center]);
  const imported=useMemo(()=>scopeImported(p.obra,p.imported,center),[p.obra,p.imported,center]);
  const report=useMemo(()=>scopedReport(p.obra,p.entries,center,budgetForCenter(p.obra,center)),[p.obra,p.entries,center]);
  const Icon=icons[p.module], all=center===ALL_CENTERS;
  return <section className="strategic-module space-y-5" aria-label={strategicLabels[p.module]}>
    <header className="surface-card overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 p-5 sm:p-6">
        <div className="flex min-w-0 items-start gap-3">
          <div className="rounded-xl bg-blue-50 p-3 text-blue-700"><Icon className="h-6 w-6"/></div>
          <div><h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">{strategicLabels[p.module]}</h1><p className="mt-1 text-sm text-slate-600">{subtitles[p.module]}</p></div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800"><ShieldCheck className="h-4 w-4"/> Base financeira preservada</span>
      </div>
      <div className="p-4 sm:px-6"><CostCenterFilter obra={p.obra} value={center} onChange={setCenter}/></div>
    </header>
    {p.module==='controllership'&&<Control report={report} all={all} p={p}/>}
    {p.module==='treasury'&&<Treasury key={center} cash={cash} manual={manual} all={all}/>}
    {p.module==='audit'&&<Audit key={center} rows={imported}/>}
    {p.module==='suppliers'&&<Suppliers key={center} entries={entries}/>}
    {p.module==='performance'&&<Performance key={center} report={report} userScope={p.userScope} obraId={p.obra.id} center={center}/>}
  </section>;
}
function Panel({title,sub,children,tool}:{title:string;sub?:string;children:React.ReactNode;tool?:React.ReactNode}) {
  return <section className="surface-card min-w-0 p-4 sm:p-6"><div className="mb-4 flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-base font-bold text-slate-900">{title}</h2>{sub&&<p className="mt-1 text-xs text-slate-500">{sub}</p>}</div>{tool}</div>{children}</section>;
}
function Kpis({children}:{children:React.ReactNode}){return <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{children}</div>;}
function Kpi({label,value,caption,tone='neutral'}:{label:string;value:string;caption:string;tone?:'neutral'|'bad'|'good'}) {
  return <div className="surface-card min-w-0 p-4"><p className="text-xs font-semibold text-slate-600">{label}</p><p className={'mt-2 break-words text-xl font-bold tabular-nums '+(tone==='bad'?'text-rose-700':tone==='good'?'text-emerald-700':'text-slate-900')}>{value}</p><p className="mt-1 text-xs text-slate-500">{caption}</p></div>;
}
function Table({headers,children,tableClassName=''}:{headers:string[];children:React.ReactNode;tableClassName?:string}) {
  return <div className="max-h-[34rem] overflow-auto rounded-xl border border-slate-200"><table className={"w-full min-w-[760px] text-left "+tableClassName}><thead className="sticky top-0 z-[1] bg-slate-50 text-slate-600"><tr>{headers.map(h=><th className="px-3 py-3 font-semibold" key={h}>{h}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{children}</tbody></table></div>;
}
const cell='px-3 py-3 align-top text-slate-700';
const num='px-3 py-3 align-top whitespace-nowrap tabular-nums font-semibold text-slate-900';
function Empty({n,text='Nenhum registro neste escopo.'}:{n:number;text?:string}) {return <tr><td colSpan={n} className="p-8 text-center text-sm text-slate-500">{text}</td></tr>}
function Note({children}:{children:React.ReactNode}) {return <div className="flex items-start gap-2 rounded-xl border border-blue-100 bg-blue-50 p-3 text-xs leading-relaxed text-blue-900"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0"/><div>{children}</div></div>}
function Control({report,all,p}:{report:Report;all:boolean;p:Props}) {
  const budget=all?toCents(p.totals.budget):report.totalBudgetCents,spend=all?toCents(p.totals.spend):report.totalSpentCents;
  const risk=report.overrunCents+report.unbudgetedCents;
  return <>
    <Kpis><Kpi label="Orçamento vigente" value={brl(budget)} caption="Verba registrada no escopo"/><Kpi label="Gasto gerencial" value={brl(spend)} caption={budget>0?pct(spend/budget*100)+' da verba':'Sem verba registrada'}/><Kpi label="Saldo orçamentário" value={brl(budget-spend)} caption="Orçamento menos gasto" tone={budget-spend<0?'bad':'good'}/><Kpi label={all?'Resultado da obra':'Desvios para investigar'} value={brl(all?toCents(p.totals.result):risk)} caption={all?'Mesmo indicador do painel da obra':'Excessos e gastos sem verba'} tone={all?(p.totals.result<0?'bad':'good'):(risk>0?'bad':'neutral')}/></Kpis>
    {!all&&<Note>O resultado e as receitas da obra não são rateados automaticamente entre centros de custo. O orçamento por centro segue os vínculos cadastrados e as regras de orçamento vigente do sistema.</Note>}
    {all&&<div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><Kpi label="Receita recebida" value={formatCurrency(p.totals.revenue)} caption="Recebimentos registrados"/><Kpi label="Total medido" value={formatCurrency(p.totals.measured)} caption="Medições da obra"/></div>}
    <Panel title="Controle orçamentário por natureza" sub="Desvios positivos indicam verba disponível. Desvios negativos exigem investigação." tool={<button className={buttonClass} onClick={p.onViewReport}><FileText className="h-4 w-4"/> Relatório da obra</button>}>
      <Table headers={['Natureza','Orçamento','Gasto líquido','Saldo','Execução','Situação']}>{report.rows.map(row=><tr key={row.category} className="hover:bg-slate-50"><td className={cell}><button onClick={()=>p.onViewCategory(row.category)} className="text-left font-semibold text-blue-700 hover:underline">{row.category} <ArrowUpRight className="inline h-3 w-3"/></button></td><td className={num}>{brl(row.budgetCents)}</td><td className={num}>{brl(row.spentCents)}</td><td className={num+' '+(row.budgetCents-row.spentCents<0?'!text-rose-700':'!text-emerald-700')}>{brl(row.budgetCents-row.spentCents)}</td><td className={cell}>{row.consumption===null?'—':pct(row.consumption)}</td><td className={cell}><span className={'inline-flex rounded-full px-2 py-1 font-semibold '+(row.risk==='overrun'||row.risk==='unbudgeted'?'bg-rose-50 text-rose-800':row.risk==='watch'?'bg-amber-50 text-amber-800':'bg-emerald-50 text-emerald-800')}>{row.risk==='overrun'?'Acima da verba':row.risk==='unbudgeted'?'Sem orçamento':row.risk==='watch'?'Atenção':'Dentro da verba'}</span></td></tr>)}{!report.rows.length&&<Empty n={6}/>}</Table>
      <div className="mt-3 flex flex-wrap justify-between gap-2 text-xs text-slate-500"><span>{report.rows.length} naturezas · {brl(risk)} a investigar</span><button onClick={p.onViewWork} className="font-semibold text-blue-700 hover:underline">Ver painel completo da obra</button></div>
    </Panel>
  </>;
}
function Treasury({cash,manual,all}:{cash:Lancamento[];manual:Lancamento[];all:boolean}) {
  const [ref,setRef]=useState(today);
  const t=useMemo(()=>treasuryMetrics(cash,manual,ref),[cash,manual,ref]);
  return <>
    <Kpis><Kpi label="Entradas registradas" value={brl(t.inflow)} caption="Recebimentos identificados"/><Kpi label="Saídas registradas" value={brl(t.outflow)} caption="Inclui repasses de tributos"/><Kpi label="Fluxo líquido" value={brl(t.inflow-t.outflow)} caption="Entradas menos saídas; não é saldo bancário" tone={t.inflow-t.outflow<0?'bad':'good'}/><Kpi label="Impostos retidos" value={brl(t.tax)} caption="Repasses, não custo gerencial"/></Kpis>
    <Panel title="Fluxo mensal realizado" sub="Identifique os meses de maior pressão sobre o caixa da obra, conforme os registros por data de baixa.">
      <TreasuryMonthlyFlow flows={t.flows}/>
    </Panel>
      <Panel title="Compromissos em aberto" sub="Pendências no exercício selecionado, por vencimento e valor líquido disponível. Não inclui registros de orçamento.">
        <div className="grid grid-cols-2 gap-3"><div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-600">A pagar</p><p className="mt-1 font-bold text-rose-700">{brl(t.payable)}</p></div><div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-600">A receber</p><p className="mt-1 font-bold text-emerald-700">{brl(t.receivable)}</p></div></div>
        <label className="mt-4 block text-xs font-semibold text-slate-700">Data de referência<input type="date" className={inputClass+' mt-1'} value={ref} onChange={e=>setRef(e.target.value||today())}/></label>
        <div className="mt-4"><Table tableClassName="treasury-monthly-table" headers={['Faixa de datas','A pagar','A receber']}>{t.intervals.map(m=><tr key={m.label}><td className={cell+' font-medium'}>{m.label}</td><td className={num+' !text-rose-700'}>{brl(m.out)}</td><td className={num+' !text-emerald-700'}>{brl(m.in)}</td></tr>)}</Table></div>
        <p className="mt-3 text-xs text-slate-500">Agenda por data registrada do lançamento, não por vencimento confirmado.</p>
      </Panel>
    <Panel title="Detalhamento dos compromissos" sub="Revise os documentos e as datas antes de programar pagamentos."><Table headers={['Vencimento previsto','Contraparte','Descrição','Tipo','Valor em aberto']}>{t.pending.sort((a,b)=>a.date.localeCompare(b.date)).map(e=><tr key={e.id}><td className={cell}>{date(e.date)}</td><td className={cell}>{e.supplierOrClient||'—'}</td><td className={cell}>{e.description}</td><td className={cell}>{e.type==='receita'?'A receber':'A pagar'}</td><td className={num}>{brl(e.open)}</td></tr>)}{!t.pending.length&&<Empty n={5} text="Nenhum compromisso pendente cadastrado neste escopo."/>}</Table></Panel>
    <Note>Esta visão usa movimentações e registros disponíveis; não consulta extratos bancários nem confirma o saldo da conta.{!all?' Receitas não vinculadas ao centro não são rateadas.':''}</Note>
  </>;
}
function Audit({rows}:{rows:CashRow[]}) {
  const a=useMemo(()=>auditMetrics(rows),[rows]);
  const [kind,setKind]=useState<keyof typeof a>('unclassified');
  const detailRef=useRef<HTMLDivElement>(null);
  const openAudit=(next:keyof typeof a)=>{
    setKind(next);setQuery('');
    // The results stay mounted. Scroll and focus after React has applied the selection.
    requestAnimationFrame(()=>{
      const panel=detailRef.current;
      if(!panel)return;
      panel.focus({preventScroll:true});
      panel.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
    });
  };
  const [query,setQuery]=useState('');
  const labels={unclassified:'Vínculo orçamentário a conferir',duplicates:'Possíveis duplicidades',noDocument:'Sem documento',reversals:'Estornos e ajustes'};
  const filtered=a[kind].filter(r=>norm([r.contraparte,r.documento,r.plano_financeiro,r.item_orcamento].join(' ')).includes(norm(query)));
  return <>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{(Object.keys(labels) as (keyof typeof a)[]).map(k=><button type="button" key={k} aria-pressed={kind===k} aria-controls="audit-results" onClick={()=>openAudit(k)} className={'audit-card surface-card min-w-0 p-5 text-left transition-colors '+(kind===k?'audit-card-active':'hover:border-blue-400')}><p className="text-xs font-semibold text-slate-600">{labels[k]}</p><p className="mt-2 text-2xl font-bold text-slate-900">{a[k].length}</p><p className="mt-3 text-sm font-semibold text-blue-700">{kind===k?'Ver resultado selecionado':a[k].length?'Ver registros':'Ver resultado'} <ArrowUpRight className="inline h-4 w-4"/></p></button>)}</div>
    <Note>Os alertas são indícios para revisão, não erros confirmados. Registros podem aparecer em mais de um grupo; não serão excluídos nem descontabilizados automaticamente. Tributos retidos já identificados não são apontados como custo sem orçamento.</Note>
    <div id="audit-results" ref={detailRef} tabIndex={-1} className="audit-results scroll-mt-24 outline-none" aria-label={labels[kind]+': '+a[kind].length+' registros'}>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3" aria-live="polite"><span className="font-semibold text-blue-900">{labels[kind]}</span><span className="text-sm font-semibold text-blue-800">{a[kind].length} {a[kind].length===1?'registro encontrado':'registros encontrados'}</span></div>
    <Panel title={labels[kind]} sub={kind==='duplicates'?'Coincidências de data, contraparte, documento, parcela, plano e valores.':kind==='unclassified'?'Ausência de vínculo explícito ao item do orçamento, mesmo quando houver natureza.':kind==='noDocument'?'Movimentações com valor e documento em branco.':'Valores de débito ou crédito negativos para verificar a origem.'} tool={<label className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-400"/><input className={inputClass+' pl-9'} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar registro" aria-label="Buscar registro de auditoria"/></label>}>
      <Table headers={['Data','Contraparte / documento','Plano / natureza','Débito','Crédito','Título / parcela']}>{filtered.map(r=><tr key={r.id} className="hover:bg-slate-50"><td className={cell}>{date(r.data_baixa)}</td><td className={cell}><b>{r.contraparte||'—'}</b><p>{r.documento||'Sem documento'}</p></td><td className={cell}>{r.plano_financeiro}<p className="text-slate-500">{r.item_orcamento||r.categoria_controladoria||'—'}</p></td><td className={num}>{brl(toCents(r.debito))}</td><td className={num}>{brl(toCents(r.credito))}</td><td className={cell}>{r.titulo_parcela||'—'}</td></tr>)}{!filtered.length&&<Empty n={6} text={a[kind].length===0?'Nenhum registro identificado nesta verificação para a obra e centro selecionados.':'Nenhum registro corresponde à busca.'}/>}</Table>
      <p className="mt-3 text-sm text-slate-600">{filtered.length} registros exibidos · {rows.length} movimentações importadas no escopo</p>
    </Panel>
    </div>
  </>;
}
function Suppliers({entries}:{entries:Lancamento[]}) {
  const [all,setAll]=useState(false),[query,setQuery]=useState(''),[selected,setSelected]=useState('');
  const [reversalSelected,setReversalSelected]=useState('');
  const [reversalOpen,setReversalOpen]=useState(false);
  const [onlyReversals,setOnlyReversals]=useState(false);
  const reversalRef=useRef<HTMLDivElement>(null);
  const investigationRef=useRef<HTMLDivElement>(null);
  const list=useMemo(()=>supplierMetrics(entries,all),[entries,all]);
  const total=list.reduce((a,b)=>a+b.cents,0),top=list.slice(0,5).reduce((a,b)=>a+b.cents,0);
  const gross=list.reduce((a,b)=>a+b.gross,0),reversals=list.reduce((a,b)=>a+b.reversals,0);
  const reversalCount=list.reduce((a,b)=>a+b.reversalCount,0);
  const reversalGroups=list.filter(s=>s.reversalCount>0).sort((a,b)=>a.reversals-b.reversals||a.name.localeCompare(b.name,'pt-BR'));
  const reversalCurrent=reversalGroups.find(s=>s.name===reversalSelected);
  const reversalEntries=(reversalCurrent?reversalCurrent.entries:reversalGroups.flatMap(s=>s.entries)).filter(e=>toCents(e.amount)<0).sort((a,b)=>b.date.localeCompare(a.date)||a.amount-b.amount);
  const current=list.find(s=>s.name===selected);
  const filtered=list.filter(s=>(!onlyReversals||s.reversalCount>0)&&norm(s.name).includes(norm(query)));
  const openSupplier=(name:string)=>{
    setSelected(name);
    if(name)requestAnimationFrame(()=>investigationRef.current?.scrollIntoView({behavior:'smooth',block:'start'}));
  };
  const openReversals=(name:string)=>{
    setReversalSelected(name);setReversalOpen(true);
    requestAnimationFrame(()=>reversalRef.current?.scrollIntoView({behavior:'smooth',block:'start'}));
  };
  return <>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <Kpi label="Contrapartes identificadas" value={String(list.length)} caption="Nomes equivalentes consolidados"/>
      <Kpi label="Despesa bruta" value={brl(gross)} caption="Movimentações de custo positivas"/>
      <Kpi label="Estornos e devoluções" value={brl(Math.abs(reversals))} caption={reversalCount+' registros negativos · reduzem o custo'} tone="good"/>
      <Kpi label="Despesa líquida" value={brl(total)} caption="Despesa bruta menos estornos"/>
      <Kpi label="Concentração – 5 maiores" value={total>0?pct(top/total*100):'—'} caption={brl(top)}/>
      <Kpi label="Maior contraparte" value={brl(list[0]?.cents??0)} caption={list[0]?.name??'Sem registros'}/>
    </div>
    <Panel title="Estornos e devoluções" sub="Valores negativos já deduzidos do custo. Transferências internas permanecem identificadas pela origem e destino, sem atribuição indevida a fornecedores." tool={reversalGroups.length>0?<button type="button" className={buttonClass} onClick={()=>openReversals('')}>Ver todos os {reversalCount} estornos</button>:undefined}>
      <div className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div><p className="text-sm font-semibold text-emerald-900">Total de estornos no escopo</p><p className="text-xs text-emerald-800">{reversalCount} registros · {reversalGroups.length} contrapartes</p></div>
        <strong className="text-xl tabular-nums text-emerald-800">{brl(Math.abs(reversals))}</strong>
      </div>
      <Table headers={['Contraparte / transferência','Registros de estorno','Valor abatido','Detalhar']}>
        {reversalGroups.map(s=><tr key={s.name} className={reversalSelected===s.name?'bg-blue-50':'hover:bg-slate-50'}>
          <td className={cell}><b>{s.name}</b>{/^origem\s+\d+\s*[-–—]\s*destino\s+\d+/i.test(s.name)&&<p className="mt-1 text-xs text-slate-500">Transferência interna de almoxarifado</p>}</td>
          <td className={num}>{s.reversalCount}</td><td className={num+' text-emerald-700'}>{brl(Math.abs(s.reversals))}</td>
          <td className={cell}><button type="button" className={buttonClass} onClick={()=>openReversals(s.name)}>Ver registros</button></td>
        </tr>)}
        {!reversalGroups.length&&<Empty n={4} text="Nenhum estorno identificado no escopo selecionado."/>}
      </Table>
      {reversalEntries.length>0&&<div className="mt-4 rounded-lg border border-slate-200 bg-white">
        <button type="button" aria-expanded={reversalOpen} onClick={()=>setReversalOpen(v=>!v)} className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left font-semibold text-blue-800"><span>{reversalCurrent?reversalCurrent.name:'Todos os estornos'} · {reversalEntries.length} registros</span><span className="text-xs">{reversalOpen?'Recolher':'Expandir'}</span></button>
        {reversalOpen&&<div ref={reversalRef} className="scroll-mt-24 p-3 pt-0">
          {reversalCurrent&&<button type="button" className={buttonClass+' mb-3'} onClick={()=>openReversals('')}>Exibir todas as contrapartes</button>}
          <Table headers={['Data','Contraparte','Documento','Natureza','Descrição','Estorno']}>{reversalEntries.map(e=><tr key={e.id}><td className={cell}>{date(e.date)}</td><td className={cell}>{e.supplierOrClient}</td><td className={cell}>{e.documentNumber||'—'}</td><td className={cell}>{e.costCategory||'—'}</td><td className={cell}>{e.description}</td><td className={num+' text-emerald-700'}>{brl(toCents(e.amount))}</td></tr>)}</Table>
        </div>}
      </div>}
    </Panel>
    <Panel title="Ranking de pagamentos" sub="Valores positivos e estornos separados por contraparte; a despesa líquida já considera os abatimentos." tool={<label className="flex items-center gap-2 text-xs font-semibold text-slate-700"><input type="checkbox" checked={all} onChange={e=>{setAll(e.target.checked);setSelected('');setReversalSelected('')}}/>Incluir folha e tributos</label>}>
      <div className="mb-3 flex flex-wrap gap-3"><label className="relative min-w-[220px] flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-400"/><input className={inputClass+' pl-9'} placeholder="Buscar fornecedor" value={query} onChange={e=>setQuery(e.target.value)} aria-label="Buscar fornecedor"/></label><label className="min-w-[220px] flex-1"><select aria-label="Selecionar fornecedor" className={inputClass} value={selected} onChange={e=>openSupplier(e.target.value)}><option value="">Investigar contraparte…</option>{[...list].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')).map(s=><option key={s.name} value={s.name}>{s.name}</option>)}</select></label></div>
      <div className="mb-3 flex flex-wrap gap-2"><button type="button" aria-pressed={!onlyReversals} className={buttonClass+(!onlyReversals?' border-blue-700 bg-blue-50 text-blue-800':'')} onClick={()=>setOnlyReversals(false)}>Todas as contrapartes</button><button type="button" aria-pressed={onlyReversals} className={buttonClass+(onlyReversals?' border-blue-700 bg-blue-50 text-blue-800':'')} onClick={()=>{setOnlyReversals(true);setQuery('');setSelected('')}}>Com estornos ({reversalGroups.length})</button></div>
      <Table headers={['Contraparte','Mov. positivas','Despesa bruta','Qtde estornos','(-) Estornos','Líquido','Participação']}>{filtered.map(s=><tr key={s.name} className={'hover:bg-slate-50 '+(selected===s.name?'bg-blue-50':'')}><td className={cell}><button type="button" onClick={()=>openSupplier(s.name)} className="text-left font-semibold text-blue-700 hover:underline">{s.name}</button></td><td className={num}>{s.positiveCount}</td><td className={num}>{brl(s.gross)}</td><td className={num}>{s.reversalCount}</td><td className={num+(s.reversalCount?' text-emerald-700':'')}>{brl(s.reversals)}</td><td className={num}>{brl(s.cents)}</td><td className={num}>{total>0?pct(s.cents/total*100):'—'}</td></tr>)}{!filtered.length&&<Empty n={7}/>}</Table>
    </Panel>
    {current&&<div ref={investigationRef} className="scroll-mt-24"><Panel title={'Investigação: '+current.name} sub="Lançamentos disponíveis por magnitude; valores negativos são abatimentos." tool={<button type="button" className={buttonClass} onClick={()=>setSelected('')}><X className="h-4 w-4"/> Fechar</button>}><div className="mb-3 grid gap-3 sm:grid-cols-3"><Kpi label="Despesa bruta" value={brl(current.gross)} caption={current.positiveCount+' registros positivos'}/><Kpi label="Estornos" value={brl(Math.abs(current.reversals))} caption={current.reversalCount+' registros negativos'} tone="good"/><Kpi label="Despesa líquida" value={brl(current.cents)} caption="Bruto menos estornos"/></div><Table headers={['Data','Documento','Natureza','Descrição','Valor']}>{[...current.entries].sort((a,b)=>Math.abs(b.amount)-Math.abs(a.amount)).map(e=><tr key={e.id}><td className={cell}>{date(e.date)}</td><td className={cell}>{e.documentNumber||'—'}</td><td className={cell}>{e.costCategory||'—'}</td><td className={cell}>{e.description}</td><td className={num+(e.amount<0?' text-emerald-700':'')}>{formatCurrency(e.amount)}</td></tr>)}</Table></Panel></div>}
  </>;
}
type Action={id:string;nature:string;action:string;owner:string;due:string;status:'Aberta'|'Em andamento'|'Concluída';estimate:number;realized:number};
const blank:Omit<Action,'id'>={nature:'',action:'',owner:'',due:'',status:'Aberta',estimate:0,realized:0};
function Performance({report,userScope,obraId,center}:{report:Report;userScope:string;obraId:string;center:string}) {
  const key='nova-controladoria:planos:v1:'+JSON.stringify([userScope,obraId,center]);
  const [actions,setActions]=useState<Action[]>(()=>{try{const a=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(a)?a:[]}catch{return[]}});
  const [draft,setDraft]=useState(blank),[err,setErr]=useState('');
  const save=(next:Action[])=>{try{localStorage.setItem(key,JSON.stringify(next));setActions(next);setErr('');return true;}catch{setErr('Não foi possível salvar neste navegador.');return false;}};
  const update=(id:string,status:Action['status'])=>save(actions.map(a=>a.id===id?{...a,status}:a));
  const critical=report.rows.filter(r=>r.exposureCents>0);
  const overdue=actions.filter(a=>a.status!=='Concluída'&&a.due&&a.due<today()).length;
  const csv=()=>{const quote=(s:unknown)=>'"'+String(s??'').replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"';const csvText=[['Natureza','Ação','Responsável','Prazo','Status','Economia estimada (R$)','Economia declarada (R$)'],...actions.map(a=>[a.nature,a.action,a.owner,a.due,a.status,a.estimate,a.realized])].map(r=>r.map(quote).join(';')).join('\r\n');const url=URL.createObjectURL(new Blob(['\ufeff'+csvText],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='plano-de-melhorias.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  return <>
    <Kpis><Kpi label="Desvios financeiros" value={brl(report.overrunCents+report.unbudgetedCents)} caption={critical.length+' naturezas prioritárias'}/><Kpi label="Ações em aberto" value={String(actions.filter(a=>a.status!=='Concluída').length)} caption={overdue+' em atraso'} tone={overdue?'bad':'neutral'}/><Kpi label="Economia estimada" value={formatCurrency(actions.reduce((s,a)=>s+a.estimate,0))} caption="Estimativa informada, não garantida"/><Kpi label="Economia declarada" value={formatCurrency(actions.reduce((s,a)=>s+a.realized,0))} caption="Informada manualmente, não contabilizada"/></Kpis>
    <Note>Plano de ação salvo neste navegador, separado por usuário, obra e centro de custo. Não é compartilhado com a equipe nem modifica o resultado financeiro. Exporte o CSV para acompanhamento.</Note>
    <Panel title="Prioridades de investigação" sub="Compare a verba vigente com o gasto líquido e priorize o impacto financeiro."><Table tableClassName="priority-table" headers={['Natureza','Previsto vigente','Gasto líquido','Valor a investigar','Ação sugerida','Plano']}>{critical.map(r=><tr key={r.category}><td className={cell+' font-semibold'}>{r.category}</td><td className={num}>{brl(r.budgetCents)}</td><td className={num}>{brl(r.spentCents)}</td><td className={num+' !text-rose-700'}>{brl(r.exposureCents)}</td><td className={cell}>{suggestedInvestigation(r.category,r.risk)}</td><td className={cell}><button className={buttonClass} onClick={()=>setDraft({...blank,nature:r.category,action:suggestedInvestigation(r.category,r.risk)})}><Plus className="h-3 w-3"/> Planejar</button></td></tr>)}{!critical.length&&<Empty n={6} text="Nenhum excesso ou gasto sem verba identificado."/>}</Table></Panel>
    <Panel title="Plano de ação" sub="Defina o responsável, o prazo e a hipótese de economia." tool={<button className={buttonClass} onClick={csv}><Download className="h-4 w-4"/> Exportar CSV</button>}>
      <form onSubmit={e=>{e.preventDefault();if(!draft.action.trim()||!draft.owner.trim()||!draft.due)return;if(save([...actions,{...draft,id:crypto.randomUUID()}]))setDraft(blank);}} className="mb-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <label className="text-xs font-semibold text-slate-700">Natureza<select className={inputClass+' mt-1'} value={draft.nature} onChange={e=>setDraft({...draft,nature:e.target.value})}><option value="">Ação geral</option>{[...report.rows].sort((a,b)=>a.category.localeCompare(b.category,'pt-BR')).map(r=><option key={r.category} value={r.category}>{r.category}</option>)}</select></label>
          <label className="text-xs font-semibold text-slate-700">Responsável<input required className={inputClass+' mt-1'} value={draft.owner} onChange={e=>setDraft({...draft,owner:e.target.value})}/></label>
          <label className="text-xs font-semibold text-slate-700">Prazo<input type="date" required className={inputClass+' mt-1'} value={draft.due} onChange={e=>setDraft({...draft,due:e.target.value})}/></label>
          <label className="text-xs font-semibold text-slate-700">Economia estimada (R$)<input type="number" min="0" step="0.01" className={inputClass+' mt-1'} value={draft.estimate} onChange={e=>setDraft({...draft,estimate:Math.max(0,Number(e.target.value)||0)})}/></label>
          <label className="text-xs font-semibold text-slate-700 sm:col-span-2">Ação<input required className={inputClass+' mt-1'} value={draft.action} onChange={e=>setDraft({...draft,action:e.target.value})}/></label>
        </div>
        <button type="submit" className={primaryClass+' mt-4'}><Plus className="h-4 w-4"/> Adicionar ação</button>
        {err&&<p role="alert" className="mt-2 text-xs text-rose-700">{err}</p>}
      </form>
      <Table headers={['Ação / natureza','Responsável','Prazo','Economia estimada','Economia declarada','Situação','']}>{actions.map(a=><tr key={a.id}><td className={cell}><b>{a.action}</b><p className="text-slate-500">{a.nature||'Geral'}</p></td><td className={cell}>{a.owner}</td><td className={cell}>{date(a.due)}{a.status!=='Concluída'&&a.due<today()&&<p className="font-bold text-rose-700">Em atraso</p>}</td><td className={num}>{formatCurrency(a.estimate)}</td><td className={cell}><input aria-label={'Economia declarada para '+a.action} type="number" min="0" step="0.01" value={a.realized} onChange={e=>save(actions.map(x=>x.id===a.id?{...x,realized:Math.max(0,Number(e.target.value)||0)}:x))} className={inputClass+' w-28'}/></td><td className={cell}><select aria-label={'Situação de '+a.action} className={inputClass} value={a.status} onChange={e=>update(a.id,e.target.value as Action['status'])}><option>Aberta</option><option>Em andamento</option><option>Concluída</option></select></td><td className={cell}><button type="button" aria-label={'Excluir ação '+a.action} className={buttonClass} onClick={()=>{if(window.confirm('Excluir este plano de ação local?'))save(actions.filter(x=>x.id!==a.id));}}><X className="h-4 w-4"/></button></td></tr>)}{!actions.length&&<Empty n={7} text="Nenhuma ação registrada neste navegador."/>}</Table>
    </Panel>
  </>;
}




