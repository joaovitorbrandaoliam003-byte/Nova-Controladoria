import React,{useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import {compareBudgetNatures, LABOR_COST_CATEGORIES, type Obra} from '../types/construction';
import {computeCategoryBreakdown,formatCurrency} from '../utils/finance';
import {planningClient} from './ManagementView';
type Approval='nao_definido'|'pendente'|'aprovado'|'reprovado';
const approvalLabels:Record<Approval,string>={nao_definido:'⚪ Não definido',pendente:'🟡 Pendente de aprovação',aprovado:'🟢 Aprovado',reprovado:'🔴 Reprovado'};
const approvalColors:Record<Approval,string>={nao_definido:'bg-slate-100 text-slate-600',pendente:'bg-amber-100 text-amber-800',aprovado:'bg-emerald-100 text-emerald-800',reprovado:'bg-rose-100 text-rose-800'};
type Control={aprovacao?:Approval;decisao_em?:string|null;decisao_por?:string|null;obra_id:string;natureza:string;original:number;revisado:number;contratado:number;vinculos:string[];justificativa:string};
const money=formatCurrency;
function parseBudgetAmount(text: string): number {
 const value = text.trim();
 if (/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(value)) {
   return Number(value.replace(/\./g, '').replace(',', '.'));
 }
 return /^\d+\.\d{1,2}$/.test(value) ? Number(value) : NaN;
}
const field='w-full rounded-lg border border-slate-300 p-2 text-sm';
type PaymentDetail = { id:string; date:string; supplierOrClient?:string|null; documentNumber?:string|null; amount:number };
function ProvisionRow({kind,nature,cents,spent,other,reference,entries=[]}:{kind:'provision'|'other';entries?:readonly PaymentDetail[];nature:string;cents:number;spent:number;other:number;reference:number}) {
 const [expanded,setExpanded]=useState(false);
 const [showEntries,setShowEntries]=useState(false);
 const paid=Math.round(spent*100)-cents;
 const sumMatching = (pattern: RegExp) => entries.filter(e => pattern.test(e.documentNumber ?? '')).reduce((sum,e)=>sum+Math.round(e.amount*100),0);
 const inss = sumMatching(/^INSS PATRONAL\s*\//i);
 const taxProvision = sumMatching(/^PROV\. IMPOSTOS\s*\//i);
 return <>
   {kind === 'provision' ? <>
   <tr className="border-b border-slate-200/70 bg-white even:bg-slate-50/70 hover:bg-slate-100/80">
     <td className="px-2.5 py-1.5 font-medium">Férias e 13º — {nature === 'Mão de Obra Direta' ? 'MOD' : 'MOI'}</td>
     <td className="px-2.5 py-1.5 text-slate-700">—</td>
     <td className="px-2.5 py-1.5 text-slate-700">—</td>
     <td className="px-2.5 py-1.5 bg-blue-50 font-semibold text-blue-950">—</td>
     <td className="px-2.5 py-1.5 whitespace-nowrap tabular-nums bg-slate-100/80 font-medium text-slate-900">{money(cents/100)}</td>
     <td className="px-2.5 py-1.5 font-medium text-slate-700">—</td>
     <td className="px-2.5 py-1.5 font-semibold text-slate-700">—</td>
     <td className="px-2.5 py-1.5"><span className="inline-flex rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap bg-slate-100 text-slate-700">Incluído no gasto</span></td>
     <td className="px-2.5 py-1.5 text-slate-700">—</td>
     <td className="px-2.5 py-1.5"><button type="button" className="text-blue-700 font-medium" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?'Ocultar composição':'Ver composição'}</button></td>
   </tr>
   {expanded && <tr className="border-b border-slate-200/70"><td colSpan={10} className="px-2.5 py-3 whitespace-normal text-sm text-slate-700">
     <strong>{nature}</strong> · Folha líquida baixada {money((paid-other)/100)} · Outros pagamentos {money(other/100)} · Férias e 13º {money(cents/100)} · Total {money(spent)}
     {reference!==paid-other && <p>Folha líquida de referência {money(reference/100)}</p>}
   </td></tr>}
   </> : <>
   <tr className="border-b border-slate-200/70 bg-white even:bg-slate-50/70 hover:bg-slate-100/80">
     <td className="px-2.5 py-1.5 pl-6 font-medium text-slate-600">{nature === 'Mão de Obra Direta' ? 'Demais baixas — MOD' : 'Demais baixas — MOI'}</td>
     <td className="px-2.5 py-1.5 text-slate-700">—</td>
     <td className="px-2.5 py-1.5 text-slate-700">—</td>
     <td className="px-2.5 py-1.5 bg-blue-50 font-semibold text-blue-950">—</td>
     <td className="px-2.5 py-1.5 whitespace-nowrap tabular-nums bg-slate-100/80 font-medium text-slate-900"><span>{money(other/100)}</span>{inss !== 0 && <span className="block text-xs font-normal text-slate-600">INSS patronal: {money(inss/100)}</span>}{taxProvision !== 0 && <span className="block text-xs font-normal text-slate-600">Provisão de impostos: {money(taxProvision/100)}</span>}</td>
     <td className="px-2.5 py-1.5 font-medium text-slate-700">—</td>
     <td className="px-2.5 py-1.5 font-semibold text-slate-700">—</td>
     <td className="px-2.5 py-1.5"><span className="inline-flex rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap bg-slate-100 text-slate-700">Incluído no gasto</span></td>
     <td className="px-2.5 py-1.5 text-slate-700">—</td>
     <td className="px-2.5 py-1.5"><button type="button" className="text-blue-700 font-medium" aria-expanded={showEntries} onClick={()=>setShowEntries(v=>!v)}>{showEntries?'Ocultar lançamentos':'Ver lançamentos'}</button></td>
   </tr>
   {showEntries && <tr><td colSpan={10} className="p-3">
     <table className="w-full text-left text-sm">
       <caption className="py-2 text-left font-semibold">Outros pagamentos — {nature} · {entries.length} lançamentos</caption>
       <thead className="bg-slate-100"><tr>{['Data','Contraparte','Documento','Débito'].map(h=><th key={h} className="p-2">{h}</th>)}</tr></thead>
       <tbody>{entries.map(e=><tr key={e.id} className="border-b border-slate-200"><td className="p-2">{e.date.slice(0,10).split('-').reverse().join('/')}</td><td className="p-2">{e.supplierOrClient || '—'}</td><td className="p-2">{e.documentNumber || '—'}</td><td className="p-2 tabular-nums">{money(e.amount)}</td></tr>)}</tbody>
     </table>
   </td></tr>}
   </>}
 </>;
}

export function BudgetControl({obra,customCategories=[],paidByCategory,provisions,onViewEntries,transportBreakdown,payrollBreakdown}:{obra:Obra;customCategories?:string[];provisions?:ReadonlyMap<string,number>;paidByCategory?:ReadonlyMap<string,number>;onViewEntries?:(nature:string)=>void;transportBreakdown?:{gross:number;reversals:number};payrollBreakdown?:readonly {nature:string;total:number;other:number;otherEntries?:readonly PaymentDetail[]}[]}){
 const [records,setRecords]=useState<Control[]>([]),[ready,setReady]=useState(false),[loading,setLoading]=useState(true),[loadAttempt,setLoadAttempt]=useState(0),[approvalReady,setApprovalReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[draft,setDraft]=useState<Control|null>(null);
 useEffect(()=>{let alive=true;setReady(false);setLoading(true);setApprovalReady(false);setError('');void (async()=>{try{const db=await planningClient();const {data,error}=await db.from('obra_controle_orcamentario').select('*').eq('obra_id',obra.id);if(error)throw error;if(alive){setRecords(data||[]);setReady(true);const check=await db.from('obra_controle_orcamentario').select('aprovacao').eq('obra_id',obra.id).limit(1);if(alive)setApprovalReady(!check.error)}}catch(e){if(alive)setError((e as {message?:string})?.message||String(e))}finally{if(alive)setLoading(false)}})();return()=>{alive=false}},[obra.id,loadAttempt]);
 const [revisedInput, setRevisedInput] = useState('');
 function openRevision(record: Control) {
   if (ready) setError('');
   setNotice('');
   setRevisedInput(Number(record.revisado).toFixed(2).replace('.', ','));
   setDraft({...record});
 }
 useEffect(()=>{setDraft(null)},[obra.id]);
 const categories=computeCategoryBreakdown([{...obra,approvedBudget:undefined}],customCategories);
 const keys=[...new Set([...categories.filter(c=>c.previsto||c.realizado).map(c=>c.category),...records.map(r=>r.natureza),...Object.keys(obra.approvedBudget ?? {}),...Array.from(paidByCategory?.keys() ?? []),...LABOR_COST_CATEGORIES])].sort(compareBudgetNatures);
 const rows=keys.map(natureza=>{const c=categories.find(c=>c.category===natureza);const saved=records.find(r=>r.natureza===natureza);const value=saved?Number(saved.original):Number(c?.previsto||0);const record:Control={obra_id:obra.id,natureza,original:value,revisado:saved?Number(saved.revisado):value,contratado:Number(saved?.contratado||0),vinculos:saved?.vinculos||[],justificativa:saved?.justificativa||'',aprovacao:saved?.aprovacao||'nao_definido',decisao_em:saved?.decisao_em,decisao_por:saved?.decisao_por};const spent=paidByCategory ? (paidByCategory.get(natureza) ?? 0) / 100 : Number(c?.realizado||0);const effective=Number(obra.approvedBudget?.[natureza]??c?.previsto??0);return {record,spent,effective,available:effective-spent,saved:!!saved};});
 const totals=rows.reduce((a,r)=>({original:a.original+r.record.original,revisado:a.revisado+r.record.revisado,effective:a.effective+r.effective,spent:a.spent+r.spent,available:a.available+r.available}),{original:0,revisado:0,effective:0,spent:0,available:0});
 async function save(){if(!draft||!ready||loading)return;setBusy(true);setError('');setNotice('');try{const revisado=parseBudgetAmount(revisedInput);if(![draft.original,revisado].every(x=>Number.isFinite(x)&&x>=0))throw new Error('Informe um valor válido para o orçamento revisado, como 1.234,56.');if(revisado!==draft.original&&!draft.justificativa.trim())throw new Error('Justifique a revisão do orçamento.');const db=await planningClient();const {aprovacao,decisao_em,decisao_por,...fields}=draft;const existing=records.find(r=>r.natureza===draft.natureza);const changed=existing?Number(existing.revisado)!==revisado: revisado!==draft.original;const {data,error}=await db.from('obra_controle_orcamentario').upsert({...fields,revisado,...(approvalReady?{aprovacao:changed?'pendente':aprovacao}:{}),updated_at:new Date().toISOString()},{onConflict:'obra_id,natureza'}).select();if(error?.code==='42501'||(!error&&!data?.length))throw new Error('Somente o responsável cadastrado pela obra pode salvar esta revisão.');if(error)throw error;setRecords(prev=>[...prev.filter(r=>r.natureza!==draft.natureza),data[0]]);setDraft(null);window.dispatchEvent(new Event('budget-control-updated'));setNotice('Controle atualizado.')}catch(e){setError((e as {message?:string})?.message||String(e))}finally{setBusy(false)}}
 return <section className="surface-card p-5 space-y-4"><div><h2 className="text-lg font-bold">Controle orçamentário por natureza</h2><p className="text-xs text-slate-500">{provisions?.size ? 'Valor gasto inclui pagamentos e provisões de férias e 13º por item. As linhas de detalhe já estão no total.' : paidByCategory ? 'Valor gasto soma todos os pagamentos vinculados ao item do orçamento, inclusive lançamentos manuais. As linhas de detalhe já estão no total.' : 'Compare o orçamento original e revisado com os gastos já lançados.'} Na primeira revisão, o Valor Previsto atual é salvo como referência original. O saldo é calculado automaticamente. Somente revisões aprovadas alteram o orçamento vigente; propostas pendentes não alteram o saldo.</p></div>{!ready&&<p className="text-sm text-amber-700">{loading?'Carregando orçamento…':'Não foi possível carregar os dados do orçamento.'}</p>}{ready&&!approvalReady&&<p className="text-xs text-amber-700">Execute a migração de aprovação orçamentária para habilitar o status.</p>}{error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}{notice&&<p role="status" className="text-sm text-emerald-700">{notice}</p>}
 <div className="overflow-x-auto rounded-xl border border-slate-200"><table className="w-full min-w-max whitespace-nowrap text-sm leading-tight"><thead className="bg-slate-900 text-white"><tr>{['Natureza','Original','Revisado','Vigente','Valor gasto','Saldo disponível','Consumo (%)','Situação orçamentária','Aprovação','Ação'].map(h=><th key={h} className="px-2.5 py-2 text-left text-xs font-semibold">{h}</th>)}</tr></thead><tbody>{rows.map(r=>{const payroll = payrollBreakdown?.find(row => row.nature === r.record.natureza);const p=r.effective>0?r.spent/r.effective*100:null;return <React.Fragment key={r.record.natureza}><tr className="border-b border-slate-200/70 bg-white even:bg-slate-50/70 hover:bg-slate-100/80"><td className="px-2.5 py-1.5 font-medium">{r.record.natureza === 'Mão de Obra Direta e Indireta' ? 'Mão de obra sem divisão' : r.record.natureza}{r.record.justificativa&&<p className="max-w-[28rem] whitespace-normal text-xs text-slate-500">{r.record.justificativa}</p>}</td>{[r.record.original,r.record.revisado,r.effective,r.spent,r.available].map((v,i)=><td key={i} className={'px-2.5 py-1.5 whitespace-nowrap tabular-nums '+(i===2?'bg-blue-50 font-semibold text-blue-950':i===3?'bg-slate-100/80 font-medium text-slate-900':i===4?(v<0?'bg-rose-50 font-semibold text-rose-800':'bg-emerald-50 font-medium text-emerald-900'):'text-slate-700')}>{i===3 && r.record.natureza==='Fretes, Transportes e Mobilização' && transportBreakdown ? <><span>{money(transportBreakdown.gross)}</span><span className="block text-xs text-slate-600">Estornos: {money(transportBreakdown.reversals)}</span><span className="block text-xs text-slate-600">Líquido: {money(v)}</span></> : money(v)}
 </td>)}<td className={'px-2.5 py-1.5 font-semibold '+(r.available<0?'text-rose-700':p!==null&&p>=80?'text-amber-700':'text-slate-700')}>{p===null?(r.available<0?'Sem orçamento':'—'):p.toFixed(1)+'%'}</td><td className="px-2.5 py-1.5"><span className={'inline-flex rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap '+(r.available<0?'bg-rose-100 text-rose-800':p!==null&&p>=80?'bg-amber-100 text-amber-800':r.effective===0?'bg-slate-100 text-slate-600':'bg-emerald-100 text-emerald-800')}>{r.effective===0&&r.spent>0?'🔴 Gasto sem orçamento':r.available<0?'🔴 Orçamento ultrapassado':p!==null&&p>=100?'🟡 Limite atingido':p!==null&&p>=80?'🟡 Atenção':r.effective===0?'⚪ Sem orçamento':'🟢 Dentro do orçamento'}</span></td><td className="px-2.5 py-1.5"><span className={'inline-flex rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap '+approvalColors[r.record.aprovacao||'nao_definido']}>{approvalLabels[r.record.aprovacao||'nao_definido']}</span>{r.record.decisao_em&&<p className="text-xs text-slate-500 mt-1">{new Date(r.record.decisao_em).toLocaleDateString('pt-BR')}</p>}</td><td className="px-2.5 py-1.5"><button type="button" onClick={()=>openRevision(r.record)} className="text-blue-700 font-medium disabled:opacity-40">Revisar orçamento</button>{onViewEntries&&paidByCategory?.has(r.record.natureza)&&<button type="button" className="block mt-0.5 text-blue-700 underline" onClick={()=>onViewEntries(r.record.natureza)}>Ver lançamentos</button>}</td></tr>
 {payroll && (() => {
    const remainingProvision = provisions?.get(r.record.natureza) ?? 0;
    const paidPayroll = Math.round(r.spent * 100) - payroll.other - remainingProvision;
    return <>
      {paidPayroll !== 0 && <tr className="border-b border-slate-200/70 bg-slate-50">
        <th scope="row" className="px-2.5 py-1.5 pl-6 text-left font-medium text-slate-600">Folha líquida baixada</th>
        <td colSpan={3}/>
        <td className="px-2.5 py-1.5 tabular-nums text-slate-700">{money(paidPayroll / 100)}</td>
        <td colSpan={2}/>
        <td className="px-2.5 py-1.5 text-xs text-slate-600" colSpan={3}>Incluído no gasto total</td>
      </tr>}
      {(payroll.other !== 0 || Boolean(payroll.otherEntries?.length)) && <ProvisionRow kind="other" entries={payroll.otherEntries} nature={r.record.natureza} cents={remainingProvision} spent={r.spent} other={payroll.other} reference={payroll.total}/>}
      {remainingProvision !== 0 && <ProvisionRow kind="provision" nature={r.record.natureza} cents={remainingProvision} spent={r.spent} other={payroll.other} reference={payroll.total}/>}
    </>;
  })()}</React.Fragment>})}</tbody><tfoot><tr className="border-t border-slate-300 bg-slate-100 font-bold text-slate-900"><td className="px-2.5 py-1.5">Total</td>{Object.values(totals).map((v,i)=><td key={i} className="px-2.5 py-1.5 whitespace-nowrap">{money(v)}</td>)}<td/><td/><td/><td/></tr></tfoot></table></div>
 {draft&&createPortal(<div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4" onClick={()=>{if(!busy)setDraft(null)}}><div role="dialog" aria-modal="true" aria-label="Revisar orçamento" className="w-full max-w-3xl max-h-[90dvh] overflow-y-auto rounded-xl bg-white p-6 space-y-4 shadow-2xl" onClick={e=>e.stopPropagation()}><div className="flex items-center justify-between"><div><h3 className="text-lg font-bold">Revisar orçamento</h3><p className="text-sm text-slate-500">{draft.natureza}</p></div><button aria-label="Fechar" disabled={busy} onClick={()=>setDraft(null)} className="text-xl text-slate-500">×</button></div>{!ready&&<div role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800"><p>{loading?'Carregando orçamento…':'Não foi possível confirmar os dados existentes. A gravação está bloqueada para preservar o orçamento.'}</p>{!loading&&<button type="button" className="mt-2 font-semibold underline" onClick={()=>{setDraft(null);setLoadAttempt(n=>n+1)}}>Tentar carregar novamente</button>}</div>}{error&&<p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}<div className="grid grid-cols-1 sm:grid-cols-2 gap-3"><label className="text-sm font-medium">Orçamento original<input className={field} readOnly value={money(draft.original)}/></label><label className="text-sm font-medium">Orçamento revisado<input autoFocus className={field} inputMode="decimal" disabled={busy} value={revisedInput} onChange={e=>setRevisedInput(e.target.value)}/></label></div><label className="text-sm font-medium block">Situação de aprovação<select className={field} disabled={!approvalReady} value={draft.aprovacao||'nao_definido'} onChange={e=>setDraft({...draft,aprovacao:e.target.value as Approval})}>{Object.entries(approvalLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><p className="text-xs text-slate-500">O orçamento original é preservado automaticamente. Ao alterar o valor revisado, a aprovação volta automaticamente para pendente. Salve a revisão antes de registrar uma nova decisão.</p><label className="text-sm font-medium block">Justificativa<textarea className={field} value={draft.justificativa} onChange={e=>setDraft({...draft,justificativa:e.target.value})}/></label><div className="flex gap-3"><button type="button" disabled={busy||!ready||loading} onClick={()=>void save()} className="rounded-lg bg-blue-700 text-white px-4 py-2 font-semibold text-sm">Salvar</button><button disabled={busy} onClick={()=>setDraft(null)} className="text-sm text-slate-600">Cancelar</button></div></div></div>,document.body)}
 </section>
}
