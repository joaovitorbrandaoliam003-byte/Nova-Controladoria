import {ADVANCE,REPAYMENT} from '../utils/advances';
import React,{createContext,useContext,useState,useEffect} from 'react';
import {planningClient} from './ManagementView';
import {formatCurrency,formatPercent} from '../utils/finance';
import {scheduleTargets,current,labels,modeName,production,report,validatePlan,type Plan,type Revision,type Scenario} from '../utils/operation';
import type {Obra} from '../types/construction';
import {useFinancialYear,currentFinancialYear} from './FinancialYear';

export function useOperations(obras:Obra[]){
  const key=JSON.stringify(obras.map(o=>o.id).sort());
  const [version,refresh]=React.useReducer(x=>x+1,0);
  const [state,set]=useState<{key:string;rows:Revision[];error?:string}>({key:'',rows:[]});
  useEffect(()=>{
    let active=true;
    const ids:string[]=JSON.parse(key);
    if(!ids.length){set({key,rows:[]});return;}
    (async()=>{
      const db=await planningClient();
      const rows:Revision[]=[];
      for(let i=0;active;i+=500){
        const {data,error}=await db.from('obra_revisoes_operacionais').select('obra_id,mes,componente,revisao,dados,criado_em').in('obra_id',ids)
          .order('obra_id').order('mes').order('componente').order('revisao').range(i,i+499);
        if(error)throw error;
        rows.push(...data);
        if(data.length<500)break;
      }
      const stages:import('../utils/operation').Scheduled[]=[];
      const monthly:{obra_id:string;month:string;cost:number;revenue:number;receipt_days:number;payment_days:number}[]=[];
      for(const table of ['obra_cronograma_etapas','obra_cronograma_mensal']){
        for(let i=0;active;i+=500){
          const stage=table==='obra_cronograma_etapas';
          const {data,error}=await db.from(table).select('*').in('obra_id',ids).order('obra_id').order(stage?'id':'month').range(i,i+499);
          if(error)throw error;
          (stage?stages:monthly).push(...data);
          if(data.length<500)break;
        }
      }
      const scheduled=stages.concat(monthly.filter(m=>!stages.some(t=>t.obra_id===m.obra_id&&t.planned_date.slice(0,7)===m.month.slice(0,7)))
        .map(m=>({...m,planned_date:m.month,planned_cost:m.cost,planned_revenue:m.revenue})));
      if(active)set({key,rows:[...rows,...scheduleTargets(scheduled,rows)]});
    })().catch(()=>{if(active)set({key,rows:[],error:'Não foi possível consultar as revisões.'})});
    return ()=>{active=false};
  },[key,version]);
  return {rows:state.key===key?state.rows:[],ready:state.key===key&&!state.error,error:state.error,refresh};
}
export const OperationContext=createContext<ReturnType<typeof useOperations>|null>(null);
const money=(v:number|null)=>v==null?'—':formatCurrency(v);
const pct=(v:number|null)=>v==null?'—':formatPercent(v);
const fields=[
 ['planned','Quantidade prevista'],['executed','Executada'],['measured','Medida'],['approved','Aprovada'],
 ['invoiced','Faturada'],['unbillable','Não faturável'],['staff','Efetivo previsto'],['actualStaff','Efetivo realizado'],
 ['allocated','Custo gerencial apropriado (R$)']
] as const;
function Editor({obra,rows,refresh}:{obra:Obra;rows:Revision[];refresh:()=>void}){
  const year=useFinancialYear();
  const [editing,edit]=useState<Revision>();
  const [busy,wait]=useState(false);
  const [message,notify]=useState('');
  const [kind,change]=useState<Plan['kind']>(obra.modality==='mixed'?'hh':obra.modality||'fixed');
  const p=editing?.dados;
  const variable=kind!=='fixed';
  const css='block w-full rounded-lg border border-slate-300 bg-white p-2 mt-1 text-sm';
  async function save(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(busy)return;
    const form=e.currentTarget;
    const f=new FormData(form);
    const str=(key:string)=>String(f.get(key)??'').trim();
    const number=(key:string)=>str(key)===''?undefined:Number(str(key));
    const dados:Plan={kind,unit:kind==='hh'?'HH':kind==='fixed'?'etapa':str('unit'),
      base:Number(str('base')),cost:Number(str('cost')),low:number('low'),high:number('high'),
      note:str('note'),documents:str('documents')};
    for(const [key] of fields)dados[key]=number(key);
    const r:Revision={obra_id:obra.id,mes:str('month')+'-01',componente:str('component').toLowerCase().replace(/\s+/g,' '),revisao:(editing?.revisao??0)+1,dados};
    const problem=validatePlan(r,rows,obra);
    if(problem){notify(problem);return;}
    if(!editing&&rows.some(a=>a.mes===r.mes&&a.componente===r.componente)){notify('Já existe previsão para esse componente. Use Revisar.');return;}
    wait(true);
    try{
      const db=await planningClient();
      const {error}=await db.from('obra_revisoes_operacionais').insert(r);
      if(error)throw error;
      form.reset();edit(undefined);refresh();notify('Revisão salva. O histórico foi preservado.');
    }catch{notify('Não foi possível salvar. Recarregue e confira se outra revisão já foi registrada.');refresh()}
    finally{wait(false)}
  }
  return <div className="space-y-4">
    <h3 className="font-bold">Planejamento mensal e produção · opcional</h3>
    <p className="text-sm text-slate-600">Informe os totais líquidos esperados no mês de caixa, incluindo valores já baixados e em aberto. Use a competência da produção para quantidades e custos gerenciais. Vincule cada NF uma única vez. A previsão não cria lançamentos. Ao salvar um mês, inclua todas as atividades do período. O total revisado substitui a previsão do cronograma naquele mês.</p>
    <form key={(editing?.mes??'')+':'+editing?.componente+':'+editing?.revisao} onSubmit={save} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs font-medium">
      <label>Mês<input className={css} type="month" name="month" required readOnly={!!editing} min={year==='all'?undefined:year+'-01'} max={year==='all'?undefined:year+'-12'} defaultValue={editing?.mes.slice(0,7)??(year==='all'?currentFinancialYear():year)+'-01'}/></label>
      <label>Componente ou atividade<input className={css} name="component" maxLength={90} required readOnly={!!editing} placeholder="Ex. montagem" defaultValue={editing?.componente}/></label>
      {obra.modality==='mixed'&&<label>Modalidade do componente<select className={css} disabled={!!editing} value={kind} onChange={e=>change(e.target.value as Plan['kind'])}>{(['fixed','hh','unit'] as const).map(k=><option key={k} value={k}>{labels[k]}</option>)}</select></label>}
      {kind==='unit'&&<label>Unidade<input name="unit" required className={css} defaultValue={p?.unit} placeholder="m², kg, diária, hora-máquina…" maxLength={25}/></label>}
      {([['base','Recebimentos previstos'],['cost','Desembolsos previstos'],['low','Recebimentos conservadores'],['high','Recebimentos otimistas']] as const).map(([k,l],i)=>i<2||variable?<label key={k}>{l} (R$)<input className={css} type="number" name={k} step=".01" min="0" required={i<2} defaultValue={p?.[k]} placeholder={i>=2?'Usar base':undefined}/></label>:null)}
      {variable&&fields.map(([k,l])=><label key={k}>{l}{kind==='hh'&& !['staff','actualStaff','allocated'].includes(k)?' (HH)':''}<input className={css} type="number" min="0" step={k==='allocated'?'.01':k==='staff'||k==='actualStaff'?'1':'.0001'} name={k} defaultValue={p?.[k]}/></label>)}
      <label>Notas da competência<input name="documents" className={css} defaultValue={p?.documents} placeholder="Números separados por vírgula" maxLength={600}/></label>
      <label>Premissas e motivo da revisão<input className={css} required={!!editing} name="note" maxLength={400}/></label>
      <div className="flex items-end gap-3"><button disabled={busy} className="rounded-lg bg-blue-700 p-3 text-white">{editing?'Salvar nova revisão':'Salvar previsão'}</button>{editing&&<button type="button" onClick={()=>edit(undefined)}>Cancelar</button>}</div>
    </form>
    <p role="status" className="text-sm">{message}</p>
    {current(rows).map(r=><button className="mr-2 rounded border p-2 text-sm text-blue-800" type="button" key={r.mes+r.componente} onClick={()=>{edit(r);change(r.dados.kind);notify('')}}>Revisar {r.componente} · {r.mes.slice(0,7)}</button>)}
    <details><summary className="cursor-pointer font-semibold">Histórico de previsões ({rows.length})</summary>{rows.map(r=><p key={r.mes+r.componente+r.revisao} className="border-b py-2 text-sm">{r.mes.slice(0,7)} · {r.componente} · {r.revisao===1?'Original':'Revisão '+(r.revisao-1)} · Recebimentos {money(r.dados.base)} · Desembolsos {money(r.dados.cost)} · {r.dados.note}</p>)}</details>
  </div>
}
export function OperationPanel({views,editor=false}:{views:Obra[];editor?:boolean}){
  const state=useContext(OperationContext)!;
  const year=useFinancialYear();
  useEffect(()=>{state.refresh()},[editor]);
  const [scenario,choose]=useState<Scenario>('base');
  const variable=views.some(o=>o.contractMode==='variable');
  const rows=state.rows.filter(r=>views.some(o=>o.id===r.obra_id)&&(year==='all'||r.mes.startsWith(year)));
  const a=report(views,rows,variable?scenario:'base'),k=a.k;
  const single=views.length===1?views[0]:undefined;
  const monthly=current(rows);
  const periods=[...new Set(monthly.map(r=>r.mes.slice(0,7)))].sort();
  const bank=views.flatMap(o=>o.bank?.details.length?[{o,b:o.bank}]:[]);
  const advanceTotal=bank.reduce((s,{b})=>s+b.advanced,0)/100;
  const reservedChange=bank.reduce((s,{b})=>s+b.reservedChange,0)/100;
  const returnedTotal=bank.reduce((s,{b})=>s+b.returned,0)/100;
  const cards=[
    [advanceTotal?'Entradas de caixa':'Recebimentos',money(k.receitaRecebida)],[returnedTotal?'Saídas de caixa':'Desembolsos',money(k.custoPago)],[bank.length?'Variação de caixa disponível':'Saldo de caixa',money(k.caixaReal-reservedChange)],[bank.length?'Margem sem financiamento':'Margem financeira',pct(bank.length?(k.receitaRecebida>advanceTotal?(k.caixaReal-advanceTotal+returnedTotal)*100/(k.receitaRecebida-advanceTotal):null):a.margin)],
    ['A receber',money(k.receitaAReceber)],['A desembolsar',money(k.custoAPagar)],
    ['Recebimentos previstos',money(a.forecastIn)],['Desembolsos previstos',money(a.forecastOut)],
    ['Recebimentos projetados',money(a.incoming)],['Desembolsos projetados',money(a.outgoing)],['Resultado projetado',money(a.result)],
    ['Medições por competência',money(k.receitaMedida)]];
  return <section className="surface-card space-y-4 p-5">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold text-slate-900">Caixa e projeções · {year==='all'?'Todos os anos':year}</h2>
    <p className="text-sm text-slate-600">{single?modeName(single):'Consolidado por obra'}{single?.contractMode==='variable'?' · Saldo global não aplicável':''}</p></div>
    {variable&&<label className="text-sm">Cenário <select className="rounded-lg border p-2" value={scenario} onChange={e=>choose(e.target.value as Scenario)}><option value="low">Conservador</option><option value="base">Base</option><option value="high">Otimista</option></select></label>}</header>
    <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{cards.map(([label,value],i)=><div key={label} className={i===2||i===10?'rounded-xl bg-slate-900 p-3 text-white':'rounded-xl bg-slate-50 p-3 text-slate-800'}><dt className="text-xs">{label}</dt><dd className="mt-1 text-lg font-bold tabular-nums">{i>=6&&i<=10&&!state.ready?'—':value}</dd></div>)}</dl>
    {bank.length>0&&<section className="rounded-xl border border-blue-200 bg-blue-50 p-4 space-y-3">
      <h3 className="font-bold text-blue-950">{ADVANCE}</h3>
      <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div><dt>Recebimentos de clientes</dt><dd className="font-bold">{money(k.receitaRecebida-advanceTotal)}</dd></div>
        <div><dt>Adiantamentos no período</dt><dd className="font-bold">{money(advanceTotal)}</dd></div>
        <div><dt>Principal devolvido ao banco</dt><dd className="font-bold">{money(returnedTotal)}</dd></div>
        <div><dt>Resultado sem financiamento</dt><dd className="font-bold">{money(k.caixaReal-advanceTotal+returnedTotal)}</dd></div>
      </dl>
      {bank.map(({o,b})=>b.details.map(d=><div key={o.id+d.nf} className="rounded-lg bg-white p-3 text-sm">
        <strong>{o.code} · NF {d.nf} · {d.date.split('-').reverse().join('/')}</strong>
        <p>Adiantado {money(d.principal/100)} · Recebido do cliente {money(d.customer/100)} · Devolvido {money(d.returned/100)}</p>
        <p className="font-semibold">{d.remaining?'Devolução a conferir · '+money(d.remaining/100):d.returned===d.principal?'Principal liquidado':'Conferir débito superior ao principal'}</p>
        {d.reserved>0&&<p>Reservado para o banco · {money(d.reserved/100)}</p>}
      </div>))}
      <p className="text-sm">Saldo de caixa antes da reserva · <strong>{money(k.caixaReal)}</strong></p>
      <p className="text-xs text-slate-600">O crédito do banco não quita a nota. O pagamento do cliente entra no extrato e fica reservado até a devolução do principal. Para conciliar, classifique o débito em Movimentações Financeiras como “{REPAYMENT}” com o número da NF. Lance juros separadamente.</p>
    </section>}
    {views.map(o=>o.review&&<div key={o.id} className="text-sm space-y-2">
      {!!o.review.reconciled.length&&<p className="text-teal-800">{o.code} · Baixa conciliada pelo documento e valor líquido no extrato: {o.review.reconciled.join(', ')}.</p>}
      {!!o.review.unlinked.length&&<details className="rounded-lg bg-blue-50 p-3 text-blue-950"><summary className="cursor-pointer">{o.code} · {o.review.unlinked.length} recebimentos incluídos no caixa sem medição vinculada · {money(o.review.unlinked.reduce((a,b)=>a+Math.round(b.amount*100),0)/100)}</summary>
        {o.review.unlinked.map((e,i)=><p key={i}>{e.date.split('-').reverse().join('/')} · {e.document} · {money(e.amount)}</p>)}
      </details>}
    </div>)}
    {state.error?<p role="alert">{state.error} <button onClick={state.refresh}>Tentar novamente</button></p>:!state.ready?<p>Carregando previsões…</p>:a.missing>0?(editor?<p className="text-sm text-slate-500">Projeção opcional. Nenhuma previsão cadastrada neste período.</p>:null):<p className="text-xs text-slate-500">Projeção do período com baixas, vencimentos e parcela ainda não coberta das metas mensais. Cenários sem previsão própria usam a base.</p>}
    {periods.length>0&&<details className="overflow-x-auto rounded-lg border p-3 text-sm">
      <summary className="cursor-pointer font-semibold">Orçamento mensal de desembolsos · original e revisado</summary>
      <table className="mt-3 w-full text-right tabular-nums"><thead><tr>{['Mês','Original','Vigente','Desembolsos','A desembolsar','Disponível'].map(h=><th key={h} className="p-2">{h}</th>)}</tr></thead>
      <tbody>{periods.map(m=>{
        const sum=(v:number[])=>v.reduce((n,x)=>n+Math.round(x*100),0)/100;
        const original=sum(rows.filter(r=>r.mes.startsWith(m)&&r.revisao<=1).map(r=>r.dados.cost));
        const revised=sum(monthly.filter(r=>r.mes.startsWith(m)).map(r=>r.dados.cost));
        const paid=sum(views.flatMap(o=>o.lancamentos.filter(e=>e.type==='custo_realizado'&&e.date.startsWith(m)).map(e=>e.amount)));
        const due=sum(views.flatMap(o=>(o.reportingPendingCosts??[]).filter(e=>(e.dueDate||e.date).startsWith(m)).map(e=>e.amount)));
        return <tr key={m} className="border-t"><td>{m}</td>{[original,revised,paid,due,revised-paid-due].map((n,i)=><td className="whitespace-nowrap p-2" key={i}>{money(n)}</td>)}</tr>
      })}</tbody></table>
    </details>}
    {monthly.map(r=>{
      const o=views.find(x=>x.id===r.obra_id)!;
      const m=production(o,r),d=r.dados;
      return <details key={r.obra_id+r.mes+r.componente} className="rounded-lg border p-3 text-sm"><summary className="cursor-pointer font-semibold">{o.code} · {r.mes.slice(0,7)} · {r.componente} · {labels[d.kind]}</summary>
        <p className="my-2">Previsão de recebimentos {money(d.base)} · Desembolsos {money(d.cost)} · {d.note}</p>
        {d.kind!=='fixed'&&<div className="grid gap-2 sm:grid-cols-3">{fields.map(([k,l])=><p key={k}>{l} <b>{k==='allocated'?money(d.allocated??null):d[k]??'—'}</b></p>)}<p>Aproveitamento {pct(m.utilization)}</p><p>Desvio do efetivo {m.variance??'—'}</p><p>Líquido por {d.unit} {money(m.avg)}</p><p>Custo gerencial por {d.unit} {money(m.unitCost)}</p><p>Margem por {d.unit} {money(m.margin)}</p></div>}
      </details>
    })}
    {editor&&single&&state.ready&&single.modality&&<Editor obra={single} rows={state.rows.filter(r=>r.obra_id===single.id && r.revisao>0 && (year==='all'||r.mes.startsWith(year)))} refresh={state.refresh}/>}
  </section>
}
