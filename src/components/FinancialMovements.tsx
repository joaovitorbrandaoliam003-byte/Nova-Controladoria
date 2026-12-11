import React,{useEffect,useMemo,useRef,useState} from 'react';
import {resolveCashCostNature,resolveImportedCostNature,financialMovementRows,type MovementRow} from '../utils/cashProjection';
import {planningClient} from './ManagementView';
import {parseFinancial,exportFinancial,totals,rowKey,type FinancialRow} from '../utils/financialImport';
import {COST_CATEGORIES,type Obra,type Lancamento} from '../types/construction';
import {computeCategoryBreakdown,formatCurrency,formatDateBR} from '../utils/finance';
function suggestCategory(plan:string,categories:string[]):string {
 const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 const s=norm(plan);const exact=categories.find(c=>norm(c)===s);if(exact)return exact;
 const rules:[RegExp,string][]=[
 [/receita/,'Recebimento contratual'],[/epi|epc|sesmt|exames|treinamento/,'EPIs e Segurança do Trabalho'],[/ferramental/,'Ferramentas'],[/equipamentos e ferramentas/,'Equipamentos'],[/equip|mobilhas|moveis/,'Equipamentos'],[/combust/,'Combustíveis e Lubrificantes'],[/frete|transporte|veiculo/,'Fretes, Transportes e Mobilização'],[/encargo|fgts/,'Encargos'],[/salario|ordenado|ferias|rescis|bonifica|indeniza/,'Mão de Obra Direta e Indireta'],[/alimentacao|saude|vida|beneficio/,'Benefícios e Alimentação'],[/terceiro|empreiteiro/,'Serviços / Terceiros'],[/manuten|reforma/,'Manutenção e Peças'],[/material aplicado/,'Materiais de Construção'],[/insumo/,'Consumíveis de Obra'],[/hospedagem/,'Hospedagem, Viagens e Deslocamentos'],[/escritorio|grafica|bancaria/,'Despesas Administrativas'],[/seguro/,'Seguros e Garantias'],[/iss|ipva|tribut/,'Impostos e Tributos'],[/taxa|licenciamento/,'Taxas, Licenças e ART/RRT']];
 const result=rules.find(([re])=>re.test(s))?.[1]||'Geral';return categories.includes(result)?result:'';
}
type Batch={id:string;nome_arquivo:string;hash_arquivo:string;quantidade_lancamentos:number;created_at:string};
const button='rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold text-sm disabled:opacity-50';
export function FinancialMovements({obra,customCategories=[],selectedFile,onFileConsumed,onChanged,natureFilter,onClearNature,onEditEntry}:{obra:Obra;onEditEntry:(entry:Lancamento)=>void;customCategories?:string[];selectedFile?:File|null;onFileConsumed?:()=>void;onChanged?:()=>void;natureFilter?:string;onClearNature?:()=>void}){
 const obraId=obra.id;
 const [folha,setFolha]=useState<{competencia:string;funcionario:string;natureza:string;valor:number}[]>([]);
 const [folhaErro,setFolhaErro]=useState('');
 const [folhaEdit,setFolhaEdit]=useState<{competencia:string;funcionario:string;natureza:string;valor:string}|null>(null);
 const [folhaSaving,setFolhaSaving]=useState(false);
 async function saveFolha(){
   if(!folhaEdit || folhaSaving)return;
   const valor=Number(folhaEdit.valor.replace(',','.'));
   if(!folhaEdit.valor.trim()||!Number.isFinite(valor)||valor<0){setFolhaErro('Informe um valor válido.');return;}
   setFolhaSaving(true);setFolhaErro('');
   try{const db=await planningClient();const r=await db.from('obra_folha_liquida').update({natureza:folhaEdit.natureza,valor:Math.round(valor*100)/100}).eq('obra_id',obraId).eq('competencia',folhaEdit.competencia).eq('funcionario',folhaEdit.funcionario).select('competencia,funcionario,natureza,valor').maybeSingle();if(r.error)throw r.error;if(!r.data)throw new Error('Sem permissão para editar a folha.');const saved=r.data;setFolha(old=>old.map(row=>row.competencia===saved.competencia&&row.funcionario===saved.funcionario?saved:row));setFolhaEdit(null);}catch(e){setFolhaErro((e as Error).message||String(e));}finally{setFolhaSaving(false);}
 }
 const [modo,setModo]=useState<'auto'|'caixa'|'folha'>('auto');
 useEffect(()=>{let alive=true;setFolha([]);setFolhaErro('');(async()=>{const db=await planningClient();const r=await db.from('obra_folha_liquida').select('competencia,funcionario,natureza,valor').eq('obra_id',obraId).order('competencia').order('funcionario');if(r.error)throw r.error;if(alive)setFolha(r.data??[]);})().catch(e=>{if(alive)setFolhaErro(e.message||String(e));});return()=>{alive=false;};},[obraId]);
 const natureOf = (row: FinancialRow) => {
  const nature = row.categoria_controladoria || row.plano_financeiro || 'Geral';
  return (Number(row.debito) !== 0 || (row as MovementRow).manualId) ? resolveImportedCostNature(obra, row) : nature.trim();
 };
 const [editing,setEditing]=useState<{id:string;category:string;originalCategory:string;description:string;budgetItem:string}|null>(null);
 const [mapping,setMapping]=useState<Record<string,string>>({});
 const categories=Array.from(new Set<string>([...COST_CATEGORIES,...COST_CATEGORIES.map(category => resolveCashCostNature(obra, category)),...customCategories,...Object.keys(obra.approvedBudget??{}),...obra.costCenters.map(c=>c.category),...obra.lancamentos.map(l=>l.costCategory||'').filter(Boolean),'Recebimento contratual','Multa','Indenização']));
 const budgetItems = [...new Set([...Object.keys(obra.approvedBudget ?? {}),
  ...computeCategoryBreakdown([obra]).filter(row => row.previsto !== 0).map(row => row.category)])]
  .sort((a,b) => a.localeCompare(b,'pt-BR'));
 const [rows,setRows]=useState<FinancialRow[]>([]),[batches,setBatches]=useState<Batch[]>([]),[preview,setPreview]=useState<{rows:FinancialRow[];warnings:string[];hash:string;name:string}|null>(null);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false),[search,setSearch]=useState(''),[from,setFrom]=useState(''),[to,setTo]=useState(''),[kind,setKind]=useState(''),[plan,setPlan]=useState(''),[budgetFilter,setBudgetFilter]=useState(''),[page,setPage]=useState(0),[pageSize,setPageSize]=useState('100');
 const refresh=async()=>{setLoaded(false);const db=await planningClient();const b=await db.from('obra_importacoes_financeiras').select('*').eq('obra_id',obraId).order('created_at',{ascending:false});if(b.error)throw b.error;const all:FinancialRow[]=[];for(let start=0;;start+=500){const r=await db.from('obra_movimentacoes_financeiras').select('*').eq('obra_id',obraId).order('data_baixa').order('id').range(start,start+499);if(r.error)throw r.error;all.push(...r.data);if(r.data.length<500)break;}setRows(all);setBatches(b.data);setLoaded(true);};
 const fail=(e:unknown)=>setError((e as {message?:string})?.message||String(e));
 useEffect(()=>{setPreview(null);setError('');setRows([]);setBatches([]);refresh().catch(fail);},[obraId]);
 const choose=async(file:File)=>{setBusy(true);setError('');setPreview(null);try{if(file.size>20*1024*1024)throw new Error('Arquivo acima de 20 MB');const buffer=await file.arrayBuffer();const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),x=>x.toString(16).padStart(2,'0')).join('');if(batches.some(b=>b.hash_arquivo===hash))throw new Error('Este arquivo já foi importado nesta obra.');const p=await parseFinancial(buffer);setMapping(Object.fromEntries([...new Set(p.rows.map(r=>r.plano_financeiro))].map(plan=>[plan, resolveCashCostNature(obra,suggestCategory(plan,categories), p.rows.find(row => row.plano_financeiro === plan)?.codigo_plano)])));setPreview({...p,hash,name:file.name});}catch(e){fail(e);}finally{setBusy(false);}};
 useEffect(()=>{if(selectedFile&&loaded&&!busy){onFileConsumed?.();void choose(selectedFile);}},[selectedFile,loaded,busy]);
 const duplicates=useMemo(()=>{const keys=new Set(rows.map(rowKey));return preview?.rows.filter(r=>keys.has(rowKey(r))).length??0;},[rows,preview]);
 const manualMatches=useMemo(()=>preview?.rows.filter(r=>obra.lancamentos.some(l=>l.type!=='custo_previsto' && Math.round(l.amount*100)===Math.round(Math.abs(r.credito||r.debito)*100) && ((r.credito!==0)===(l.type==='receita')) && ((r.documento&&l.documentNumber===r.documento)||(l.date===r.data_baixa&&l.supplierOrClient.trim().toLowerCase()===r.contraparte.trim().toLowerCase())))).length??0,[preview,obra.lancamentos]);
 const confirm=async()=>{if(!preview||!preview.rows.length||!loaded||Object.values(mapping).some(v=>!v))return;if(!window.confirm('Importar '+preview.rows.length+' lançamentos individuais? '+duplicates+' coincidem com lotes anteriores; confira antes de prosseguir. '+preview.warnings.length+' inconsistências sinalizadas; confira os ajustes excluídos e vencimentos inválidos.'))return;setBusy(true);setError('');try{const db=await planningClient();const r=await db.rpc('importar_movimentacoes',{p_obra:obraId,p_nome:preview.name,p_hash:preview.hash,p_rows:preview.rows.map(r=>({...r,categoria_controladoria:resolveCashCostNature(obra, mapping[r.plano_financeiro], r.codigo_plano)}))});if(r.error)throw r.error;setPreview(null);await refresh();onChanged?.();}catch(e){fail(e);}finally{setBusy(false);}};
 const undo=async(id:string)=>{if(!window.confirm('Desfazer somente este lote importado?'))return;setBusy(true);try{const db=await planningClient();const r=await db.from('obra_importacoes_financeiras').delete().eq('id',id).eq('obra_id',obraId).select('id');if(r.error)throw r.error;if(!r.data.length)throw new Error('Sem permissão para desfazer este lote.');await refresh();onChanged?.();}catch(e){fail(e);}finally{setBusy(false);}};
 const normalizeSearch = (value: string) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
 const searchText = normalizeSearch(search);
 const budgetItemOf = (row: FinancialRow) => (Number(row.debito) !== 0 || (row as MovementRow).manualId) ? (row.item_orcamento || (budgetItems.includes(natureOf(row)) ? natureOf(row) : 'A classificar')) : '—';
 const manualBudgetItem = (entry: Lancamento) => {
   const nature = entry.costCategory || obra.costCenters.find(center => center.id === entry.costCenterId)?.category || 'Geral';
   return budgetItems.includes(nature) ? nature : 'A classificar';
 };
 const budgetFilterOptions = [...new Set([...budgetItems,...rows.map(budgetItemOf),...obra.lancamentos.filter(e=>e.type==='custo_realizado').map(manualBudgetItem),'A classificar'])].filter(item=>item!=='—').sort((a,b)=>a.localeCompare(b,'pt-BR'));
 const [manualSearch,setManualSearch]=useState('');
 const [manualMonth,setManualMonth]=useState('');
 const [manualStatus,setManualStatus]=useState('');
 const [manualNature,setManualNature]=useState('');
 const manualEntries=obra.lancamentos.filter(entry=>entry.type==='custo_realizado'&&['Pago','Pendente'].includes(entry.status));
 const manualNatures=[...new Set(manualEntries.map(manualBudgetItem))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
 const manualMonths=[...new Set(manualEntries.map(entry=>entry.date.slice(0,7)))].sort().reverse();
 const manualPayments = manualEntries.filter(entry => {
   const nature=manualBudgetItem(entry);
   return (!manualMonth||entry.date.slice(0,7)===manualMonth)&&(!manualStatus||entry.status===manualStatus)&&(!manualNature||nature===manualNature)&&normalizeSearch([entry.description,entry.documentNumber,entry.supplierOrClient,nature].join(' ')).includes(normalizeSearch(manualSearch));
 });
 const [statusFilter,setStatusFilter]=useState('');
 const combined=useMemo(()=>loaded ? financialMovementRows(obra,rows) : [],[obra,rows,loaded]);
 const filtered=combined.filter(r=>(!statusFilter||r.status===statusFilter)&&(!natureFilter || natureOf(r)===natureFilter)&&(!from||r.data_baixa>=from)&&(!to||r.data_baixa<=to)&&(!kind||(kind==='c'?r.credito!==0:(r.debito!==0||r.pendingAmount!==undefined)))&&(!plan||r.plano_financeiro===plan)&&(!budgetFilter||budgetItemOf(r)===budgetFilter)&&normalizeSearch([r.contraparte, r.documento, r.plano_financeiro, r.categoria_controladoria, r.descricao_controladoria, natureOf(r)].join(' ')).includes(searchText));
 const showFolha = !preview && modo==='folha';
 const folhaVisivel = folha.filter(r=>(!from||r.competencia.slice(0,7)>=from.slice(0,7))&&(!to||r.competencia.slice(0,7)<=to.slice(0,7))&&(!budgetFilter||r.natureza===budgetFilter)&&(!natureFilter||r.natureza===natureFilter)&&normalizeSearch(r.funcionario).includes(searchText));
 const folhaTotal = folhaVisivel.reduce((sum,r)=>sum+Math.round(Number(r.valor)*100),0)/100;
 const active=preview?.rows??filtered;const t=totals(active);const perPage=pageSize==='all'?Math.max(1,active.length):Number(pageSize);const tableRows=active.slice(page*perPage,(page+1)*perPage);useEffect(()=>setPage(0),[preview,search,from,to,kind,plan,budgetFilter,rows,natureFilter,pageSize,statusFilter,obra.lancamentos]);
 const editor = useRef<HTMLDialogElement>(null);
 const editingRow = rows.find(row => (row as FinancialRow & {id?: string}).id === editing?.id);
 const editingOpen = Boolean(editing && editingRow);
 useEffect(() => {
   const dialog = editor.current;
   if (editingOpen && dialog && !dialog.open) dialog.showModal();
   if (!editingOpen && dialog?.open) dialog.close();
 }, [editingOpen]);

 async function saveCategory(){
  if(!editing || (editing.category !== editing.originalCategory && !categories.includes(editing.category)))return;
  setBusy(true);setError('');
  try{
   const db=await planningClient();
   const result=await db.from('obra_movimentacoes_financeiras').update({
     ...(editing.category !== editing.originalCategory && {categoria_controladoria:editing.category}),
     descricao_controladoria:editing.description.trim() || null,
     item_orcamento:editing.budgetItem || null,
   }).eq('obra_id',obraId).eq('id',editing.id).select('id').maybeSingle();
   if(result.error)throw result.error;
   if(!result.data)throw new Error('Sem permissão para editar a classificação deste lançamento.');
   setEditing(null);onChanged?.();await refresh();
  }catch(e){fail(e);}finally{setBusy(false);}
 }
 return <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 space-y-4">
 {folhaEdit && <div role="dialog" aria-label="Editar folha líquida" className="rounded-xl border border-blue-200 bg-blue-50 p-4 space-y-3"><h3 className="font-bold">Editar folha líquida — {folhaEdit.funcionario}</h3><p className="text-sm">Competência: {folhaEdit.competencia.slice(0,7)}. A alteração não modifica o caixa.</p><div className="flex flex-wrap gap-3"><label className="grid gap-1 text-sm">Item do orçamento<select className={button} value={folhaEdit.natureza} onChange={e=>setFolhaEdit({...folhaEdit,natureza:e.target.value})}><option>Mão de Obra Direta</option><option>Mão de Obra Indireta</option></select></label><label className="grid gap-1 text-sm">Salário líquido<input className={button} inputMode="decimal" value={folhaEdit.valor} onChange={e=>setFolhaEdit({...folhaEdit,valor:e.target.value})}/></label></div><button className={button} disabled={folhaSaving} onClick={()=>void saveFolha()}>Salvar alterações</button> <button className={button} disabled={folhaSaving} onClick={()=>setFolhaEdit(null)}>Cancelar</button>{folhaErro&&<p role="alert" className="text-red-700">{folhaErro}</p>}</div>}
 <dialog ref={editor} aria-labelledby="movement-editor-title" onCancel={event => { event.preventDefault(); if (!busy) setEditing(null); }} className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-slate-200 bg-white p-0 shadow-xl backdrop:bg-slate-950/40">
   {editing && editingRow && <div className="space-y-4 p-5 sm:p-6">
     <header className="border-b border-slate-200 pb-4">
       <h3 id="movement-editor-title" className="text-lg font-bold text-slate-900">Editar lançamento</h3>
       <p className="mt-1 text-sm text-slate-600">{editingRow.documento || 'Sem documento'} · {formatDateBR(editingRow.data_baixa)}</p>
       <p className="mt-2 [overflow-wrap:anywhere] text-sm font-medium text-slate-900">{editingRow.contraparte}</p>
     </header>
     {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
     <label className="block text-xs font-semibold">Natureza<select aria-label="Nova natureza do lançamento" className={button+' w-full'} value={editing.category} onChange={e=>setEditing({...editing,category:e.target.value})}>
                   <option value="">Selecione</option>
                   {[...new Set([...categories,editing.originalCategory].filter(Boolean))].map(c=><option key={c}>{c}</option>)}
                 </select></label>
                 <label className="block text-xs font-semibold">
                   Descrição na Controladoria
                   <input className={button+' w-full'} value={editing.description} onChange={e=>setEditing({...editing,description:e.target.value})} placeholder={editingRow.contraparte} />
                 </label>
                 <label className="block text-xs font-semibold">
                   Item do orçamento
                   <select className={button+' w-full'} value={editing.budgetItem} onChange={e=>setEditing({...editing,budgetItem:e.target.value})}>
                     <option value="">Sem vínculo manual</option>
                     {[...new Set([...budgetItems,editingRow.item_orcamento].filter(Boolean))].map(item=><option key={item}>{item}</option>)}
                   </select>
                 </label>
                 <button type="button" className="mr-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50" disabled={busy} onClick={saveCategory}>{busy ? "Salvando…" : "Salvar alterações"}</button>
                 <button type="button" className={button} disabled={busy} onClick={()=>setEditing(null)}>Cancelar</button>
               
   </div>}
 </dialog>
 <div className="flex flex-wrap justify-between gap-3"><div><h2 className="text-xl font-bold">Movimentações Financeiras</h2><p className="text-sm text-slate-500">Lançamentos Sienge e manuais em uma tabela. Pendentes não compõem o caixa.</p></div><div className="flex gap-2"><label className={button+' cursor-pointer'}>Importar Excel<input className="sr-only" type="file" accept=".xlsx" disabled={busy||!loaded} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void choose(f);}}/></label><button className={button} disabled={showFolha||busy||!filtered.length} onClick={()=>exportFinancial(filtered).catch(fail)}>Exportar Excel</button></div></div>
 {error&&<p role="alert" className="text-red-700">{error}</p>}{busy&&<p>Processando...</p>}{!loaded&&!error&&<p>Carregando movimentações...</p>}
 {preview&&<div className="rounded-xl bg-amber-50 p-4 space-y-2"><h3 className="font-bold">Prévia — {preview.name}</h3><p>{duplicates} registros coincidem com importações anteriores. Repetições da própria planilha serão preservadas.</p>{preview.warnings.length>0&&<details open><summary>{preview.warnings.length} inconsistências / ajustes para conferência</summary><ul className="max-h-40 overflow-auto">{preview.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul></details>}<p className="font-semibold">{manualMatches} possíveis coincidências com lançamentos manuais. Os valores não serão adicionados novamente aos lançamentos por competência.</p><details open><summary className="font-semibold">Classificar planos financeiros nas categorias existentes</summary><div className="max-h-80 overflow-auto space-y-2">{Object.entries(mapping).map(([p,v])=><div key={p} className="grid grid-cols-2 gap-2 items-center"><span>{p||'Sem plano financeiro'}</span><select className={button} value={v} onChange={e=>setMapping(m=>({...m,[p]:e.target.value}))}><option value="">Selecione a categoria</option>{categories.map(cat=><option key={cat}>{cat}</option>)}</select></div>)}</div></details><button className={button} disabled={busy||!preview.rows.length||Object.values(mapping).some(v=>!v)} onClick={confirm}>Confirmar importação</button> <button className={button} onClick={()=>setPreview(null)}>Cancelar</button></div>}
 {!preview && <div className="flex flex-wrap items-center gap-2"><label className="text-sm font-semibold">Base de consulta</label><select aria-label="Base de consulta" className={button} value={modo} onChange={e=>setModo(e.target.value as 'auto'|'caixa'|'folha')}><option value="auto">Todos os lançamentos</option><option value="folha">Folha líquida — competência</option></select>{folhaErro&&<span role="alert" className="text-sm text-rose-700">Folha: {folhaErro}</span>}</div>}
 {showFolha ? <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3"><p className="text-sm text-slate-500">Salário líquido da folha</p><p className="text-xl font-bold">{formatCurrency(folhaTotal)}</p></div><div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3"><p className="text-sm text-slate-500">Registros individuais por competência</p><p className="text-xl font-bold">{folhaVisivel.length}</p></div></div> : <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{[['Recebimentos',formatCurrency(t.credito/100)],['Pagamentos',formatCurrency(t.debito/100)],['Saldo financeiro',formatCurrency((t.credito-t.debito)/100)],['Pendentes',formatCurrency(filtered.reduce((sum,r)=>sum+(r.pendingAmount??0),0))],['Lançamentos',active.length]].map(([k,v])=><div key={k} className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3"><p className="text-sm text-slate-500">{k}</p><p className="mt-1 text-xl font-bold tabular-nums text-slate-900">{v}</p></div>)}</div>}
 {!preview && <details open className="group overflow-hidden rounded-xl border border-slate-200">
   <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 bg-slate-50 px-4 py-3 group-open:border-b group-open:border-slate-200 [&::-webkit-details-marker]:hidden">
     <span className="text-sm font-semibold text-slate-900">Lançamentos manuais — pagos e pendentes</span>
     <span className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-blue-800">
       <span className="group-open:hidden">Expandir tabela</span>
       <span className="hidden group-open:inline">Recolher tabela</span>
     </span>
   </summary>
   <p className="px-4 pt-2 text-xs text-slate-600">Registros originais da Controladoria. Pagos e pendentes também aparecem na tabela financeira. Esta seção é apenas uma visão dos mesmos registros; seu subtotal não é somado novamente ao caixa.</p>
   <div className="flex flex-wrap items-center gap-2 px-4 py-3"><input className={button} aria-label="Buscar lançamento manual" placeholder="Buscar nome ou documento" value={manualSearch} onChange={e=>setManualSearch(e.target.value)}/><select className={button} aria-label="Mês do lançamento manual" value={manualMonth} onChange={e=>setManualMonth(e.target.value)}><option value="">Todos os meses</option>{manualMonths.map(m=><option key={m} value={m}>{m.slice(5)}/{m.slice(0,4)}</option>)}</select><select className={button} aria-label="Situação do lançamento manual" value={manualStatus} onChange={e=>setManualStatus(e.target.value)}><option value="">Todas as situações</option><option>Pago</option><option>Pendente</option></select><select className={button} aria-label="Natureza do lançamento manual" value={manualNature} onChange={e=>setManualNature(e.target.value)}><option value="">Todas as naturezas</option>{manualNatures.map(n=><option key={n}>{n}</option>)}</select><button type="button" className={button} onClick={()=>{setManualSearch('');setManualMonth('');setManualStatus('');setManualNature('');}}>Limpar filtros</button><span className="text-sm font-semibold text-slate-700">{manualPayments.length} registros · {formatCurrency(manualPayments.reduce((sum,r)=>sum+Math.round(r.amount*100),0)/100)}</span></div>
   <div className="overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-sm">
     <thead className="text-xs text-slate-600"><tr>{['Data','Funcionário / contraparte','Descrição','Natureza','Documento','Situação','Valor','Ações'].map(label => <th key={label} scope="col" className="px-4 py-2">{label}</th>)}</tr></thead>
     <tbody>{manualPayments.map(entry => <tr key={entry.id} className="border-t border-slate-100">
       <td className="px-4 py-2">{formatDateBR(entry.date)}</td>
       <td className="px-4 py-2 font-medium">{entry.supplierOrClient}</td><td className="px-4 py-2">{entry.description}</td>
       <td className="px-4 py-2">{entry.costCategory || obra.costCenters.find(center => center.id === entry.costCenterId)?.category || 'Geral'}</td>
       <td className="px-4 py-2">{entry.documentNumber || '—'}</td>
       <td className="px-4 py-2">{entry.status}</td><td className="px-4 py-2 font-semibold tabular-nums">{formatCurrency(entry.amount)}</td>
       <td className="px-4 py-2"><button type="button" className="rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100" onClick={()=>onEditEntry(entry)}>Editar</button></td>
     </tr>)}</tbody>
   </table>{!manualPayments.length&&<p className="p-4 text-sm text-slate-500">Nenhum lançamento manual neste filtro.</p>}</div>
 </details>}
 {!preview&&natureFilter&&<p className="text-sm font-semibold">Natureza: {natureFilter} <button type="button" className="ml-2 underline" onClick={onClearNature}>Limpar filtro</button></p>}
 {!preview&&<div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3"><input className={button} placeholder="Buscar fornecedor ou documento" aria-label="Pesquisar movimentações" value={search} onChange={e=>setSearch(e.target.value)}/><input className={button} aria-label="De" type="date" value={from} onChange={e=>setFrom(e.target.value)}/><input className={button} aria-label="Até" type="date" value={to} onChange={e=>setTo(e.target.value)}/><select disabled={showFolha} className={button} value={kind} onChange={e=>setKind(e.target.value)}><option value="">Todos os tipos</option><option value="c">Crédito</option><option value="d">Débito</option></select><select disabled={showFolha} className={button} value={plan} onChange={e=>setPlan(e.target.value)}><option value="">Todos os planos</option>{[...new Set(combined.map(r=>r.plano_financeiro))].sort().map(p=><option key={p}>{p}</option>)}</select><select className={button} aria-label="Filtrar item do orçamento" value={budgetFilter} onChange={e=>setBudgetFilter(e.target.value)}><option value="">Todos os itens do orçamento</option>{budgetFilterOptions.map(item=><option key={item} value={item}>{item}</option>)}</select><select className={button} aria-label="Situação" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="">Todas as situações</option><option>Pago</option><option>Pendente</option></select><button type="button" className={button} onClick={()=>{setSearch('');setFrom('');setTo('');setKind('');setPlan('');setBudgetFilter('');setStatusFilter('');setPage(0);onClearNature?.();}}>Limpar filtros</button></div>}
 {showFolha ? <section className="rounded-xl border border-slate-200 overflow-hidden"><div className="p-4"><h3 className="font-bold">Folha líquida por competência — PDF/Excel</h3><p className="text-xs text-slate-600">Valores da coluna Salário líquido; não representam baixas financeiras e não são somados novamente ao caixa. O período filtra a competência mensal.</p></div><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-100"><tr>{['Competência','Funcionário','Item do orçamento','Salário líquido','Ações'].map(h=><th key={h} className="p-3">{h}</th>)}</tr></thead><tbody>{folhaVisivel.map(r=><tr key={r.competencia+'|'+r.funcionario} className="border-t border-slate-100"><td className="p-3">{r.competencia.slice(5,7)}/{r.competencia.slice(0,4)}</td><td className="p-3">{r.funcionario}</td><td className="p-3">{r.natureza}</td><td className="p-3 font-semibold">{formatCurrency(Number(r.valor))}</td><td className="p-3"><button type="button" className={button} onClick={()=>{setFolhaErro('');setFolhaEdit({...r,valor:Number(r.valor).toFixed(2)});}}>Editar</button></td></tr>)}</tbody></table>{!folhaVisivel.length&&<p className="p-4 text-slate-500">Nenhum registro de folha neste filtro.</p>}</div></section> : <details open className="group overflow-hidden rounded-2xl border border-slate-200 shadow-sm">
   <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-3 font-semibold text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-600 [&::-webkit-details-marker]:hidden">
          <span>Tabela de movimentações financeiras</span>
          <span className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-blue-800 group-open:hidden">Expandir tabela</span>
          <span className="hidden rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-blue-800 group-open:inline-block">Recolher tabela</span>
        </summary>
   <div className="max-h-[65vh] overflow-auto" role="region" aria-label="Tabela de movimentações financeiras" tabIndex={0}>
     <table className="w-full min-w-[1900px] table-fixed border-separate border-spacing-0 text-sm">
       <colgroup>
         <col className="w-27" />
         <col className="w-[13%]" />
         <col className="w-32" />
         <col className="w-[12%]" />
         <col className="w-[12%]" />
         <col className="w-27" />
         <col className="w-27" />
         <col className="w-16" />
         {!preview && <><col className="w-[12%]" /><col className="w-28" /><col className="w-28" /><col className="w-32" /><col className="w-40" /></>}
       </colgroup>
       <thead className="sticky top-0 z-10 bg-slate-100 text-xs text-slate-700">
         <tr>
           {['Data','Contraparte','Documento','Descrição / plano financeiro','Natureza','Crédito','Débito','Linha',...(!preview ? ['Item do orçamento','Origem','Situação','Valor pendente','Ações'] : [])].map((label,index)=>
             <th key={label} scope="col" className={'border-b border-slate-200 px-4 py-3 font-semibold whitespace-nowrap '+(index>=5&&index<=7?'text-right':'text-left')}>{label}</th>
           )}
         </tr>
       </thead>
       <tbody>
         {tableRows.length===0 && <tr><td colSpan={preview ? 8 : 13} className="px-4 py-10 text-center text-slate-600">{loaded ? 'Nenhuma movimentação encontrada.' : 'Carregando movimentações…'}</td></tr>}
         {tableRows.map((r,index)=>{
           const id=(r as FinancialRow & {id?:string}).id;
           const category=preview ? mapping[r.plano_financeiro] : natureOf(r);
           const manualId=(r as FinancialRow & {manualId?:string}).manualId;
           const manualEntry=manualId ? obra.lancamentos.find(l=>l.id===manualId) : undefined;
           return <tr key={id ?? index} className="bg-white even:bg-slate-50/70 hover:bg-blue-50/60 [&>td]:border-b [&>td]:border-slate-100 [&>td]:px-4 [&>td]:py-3 [&>td]:align-top [&>td]:leading-5">
             <td className="whitespace-nowrap tabular-nums text-slate-700">{formatDateBR(r.data_baixa)}</td>
             <td className="[overflow-wrap:anywhere] font-semibold text-slate-900">{r.contraparte || '—'}</td>
             <td className="[overflow-wrap:anywhere] text-xs font-medium text-slate-600">{r.documento || '—'}</td>
             <td className="[overflow-wrap:anywhere] text-slate-700">{r.descricao_controladoria && r.descricao_controladoria!==r.contraparte ? r.descricao_controladoria : r.plano_financeiro || '—'}</td>
             <td className="[overflow-wrap:anywhere]"><span className="inline-block max-w-full rounded-md bg-slate-100 px-2 py-1 text-xs font-medium leading-5 text-slate-700">{(preview ? category : r.categoria_controladoria || category) || 'A classificar'}</span></td>
             <td className="whitespace-nowrap text-right tabular-nums">{r.credito===0 ? <span className="text-slate-400" aria-label={formatCurrency(0)}>—</span> : <strong className="text-emerald-800">{formatCurrency(r.credito)}</strong>}</td>
             <td className="whitespace-nowrap text-right tabular-nums">{r.debito===0 ? <span className="text-slate-400" aria-label={formatCurrency(0)}>—</span> : <strong className="text-slate-900">{formatCurrency(r.debito)}</strong>}</td>
             <td className="text-right text-xs tabular-nums text-slate-600">{id?.startsWith('manual:') ? '—' : r.linha_origem}</td>
             {!preview && <td className="[overflow-wrap:anywhere] text-sm text-slate-700">{budgetItemOf(r)}</td>}
             {!preview && <td className="text-xs font-semibold">{manualId ? (id?.startsWith('manual:')?'Manual':'Sienge / Manual') : 'Sienge'}</td>}
             {!preview && <td className="text-xs font-semibold">{(r as MovementRow).status}</td>}
             {!preview && <td className="text-right tabular-nums">{(r as MovementRow).status==='Pendente'?formatCurrency((r as MovementRow).pendingAmount??0):'—'}</td>}
             {!preview && <td className="whitespace-nowrap">{manualEntry ? <button type="button" className={button} onClick={()=>onEditEntry(manualEntry)}>Editar lançamento</button> : id && <button type="button" className="rounded-md border border-blue-200 bg-white px-2 py-1 text-xs font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50" disabled={busy} onClick={()=>{setError("");setEditing({id,category:r.categoria_controladoria ?? '',originalCategory:r.categoria_controladoria ?? '',description:r.descricao_controladoria ?? '',budgetItem:r.item_orcamento ?? ''});}}>Editar lançamento</button>}</td>}
           </tr>;
         })}
       </tbody>
     </table>
   </div>
   <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 py-3">
     <span className="text-xs text-slate-600">{active.length ? page*perPage+1 : 0}–{Math.min((page+1)*perPage,active.length)} de {active.length} lançamentos</span>
     <nav aria-label="Paginação de movimentações" className="flex flex-wrap items-center gap-2"><label className="flex items-center gap-2 text-xs text-slate-600">Por página<select className={button} aria-label="Lançamentos por página" value={pageSize} onChange={e=>{setPageSize(e.target.value);setPage(0);}}><option value="30">30</option><option value="50">50</option><option value="100">100</option><option value="200">200</option><option value="500">500</option><option value="all">Todos</option></select></label>
       <button type="button" className={button} disabled={page===0} onClick={()=>setPage(p=>p-1)}>Anterior</button>
       <span className="whitespace-nowrap text-xs tabular-nums text-slate-600">{page+1} / {Math.max(1,Math.ceil(active.length/perPage))}</span>
       <button type="button" className={button} disabled={(page+1)*perPage>=active.length} onClick={()=>setPage(p=>p+1)}>Próxima</button>
     </nav>
   </div>
 </details>}
 <details><summary className="font-semibold">Histórico de importações ({batches.length})</summary>{batches.map(b=><div key={b.id} className="flex justify-between gap-2 border-t p-2"><span>{b.nome_arquivo} — {b.quantidade_lancamentos} registros — {new Date(b.created_at).toLocaleString('pt-BR')}</span><button disabled={busy} className={button} onClick={()=>undo(b.id)}>Desfazer lote</button></div>)}</details>
 </section>;
}
