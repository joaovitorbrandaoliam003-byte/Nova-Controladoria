import {reserveAmounts} from '../utils/encargoReserve';
import {isTaxProvisionEntry} from '../utils/cashProjection';
import {ADVANCE,REPAYMENT,isAdvance} from '../utils/advances';
import type {FiscalMeasurement} from '../utils/portfolioFinancialView';
import {useFinancialYear} from './FinancialYear';
import {inFinancialYear} from '../utils/financialYear';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {resolveCashCostNature,resolveImportedCostNature,isTaxPassThroughRow,financialMovementRows,type MovementRow} from '../utils/cashProjection';
import {planningClient} from './ManagementView';
import {parseFinancial,exportFinancial,totals,rowKey,type FinancialRow} from '../utils/financialImport';
import {COST_CATEGORIES,type Obra,type Lancamento} from '../types/construction';
import {computeCategoryBreakdown,formatCurrency,formatDateBR} from '../utils/finance';
function valorEmCentavos(input:string):number|null {
 const raw=input.replace(/[\s\u200B-\u200F\uFEFF]/g,'').replace(/\u2212/g,'-').replace(/^([+-]?)R\$/i,'$1');
 const sign=raw.startsWith('-')?-1:1;
 const v=raw.replace(/^[+-]/,'');
 let amount:string;
 if (/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(v)) amount=v.replace(/\./g,'').replace(',','.');
 else if (/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(v)) amount=v.replace(/,/g,'');
 else if (/^[.,]\d{1,2}$/.test(v)) amount='0.'+v.slice(1);
 else return null;
 const [whole,frac='']=amount.split('.');
 const cents=Number(whole)*100+Number(frac.padEnd(2,'0'));
 return Number.isSafeInteger(cents)?sign*cents:null;
}
function filtroDeValor(input:string){
 const target=valorEmCentavos(input);
 return (...values:(number|string|null|undefined)[])=>!input.trim() || (target!==null && values.some(v=>v!=null && v!=='' && Math.round(Number(v)*100)===target));
}
function CampoValor({value,onChange}:{value:string;onChange:(v:string)=>void}){
 const invalid=!!value.trim()&&valorEmCentavos(value)===null;
 return <><input className={button} inputMode="decimal" aria-label="Valor exato em reais" placeholder="Valor exato (R$)" value={value} onChange={e=>onChange(e.target.value)} aria-invalid={invalid}/>{invalid&&<small className="self-center text-rose-700" role="status">Use 1.832,00 ou 1832.00.</small>}</>;
}
function suggestCategory(plan:string,categories:string[]):string {
 const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 const s=norm(plan);const exact=categories.find(c=>norm(c)===s);if(exact)return exact;
 const rules:[RegExp,string][]=[
 [/receita/,'Recebimento contratual'],[/epi|epc|sesmt|exames|treinamento/,'EPIs e Segurança do Trabalho'],[/ferramental/,'Ferramentas'],[/equipamentos e ferramentas/,'Equipamentos'],[/equip|mobilhas|moveis/,'Equipamentos'],[/combust/,'Combustíveis e Lubrificantes'],[/frete|transporte|veiculo/,'Fretes, Transportes e Mobilização'],[/encargo|fgts/,'Encargos'],[/salario|ordenado|ferias|rescis|bonifica|indeniza/,'Mão de Obra Direta e Indireta'],[/alimentacao|saude|vida|beneficio/,'Benefícios e Alimentação'],[/terceiro|empreiteiro/,'Serviços / Terceiros'],[/manuten|reforma/,'Manutenção e Peças'],[/material aplicado/,'Materiais de Construção'],[/insumo/,'Consumíveis de Obra'],[/hospedagem/,'Hospedagem, Viagens e Deslocamentos'],[/escritorio|grafica|bancaria/,'Despesas Administrativas'],[/seguro/,'Seguros e Garantias'],[/iss|ipva|tribut/,'Impostos e Tributos'],[/taxa|licenciamento/,'Taxas, Licenças e ART/RRT']];
 const result=rules.find(([re])=>re.test(s))?.[1]||'Geral';return categories.includes(result)?result:'';
}
type Batch={id:string;nome_arquivo:string;hash_arquivo:string;quantidade_lancamentos:number;created_at:string};
const button='rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold text-sm disabled:opacity-50';
// O Sienge grava devoluções como redução do custo. A projeção é exclusiva da consulta.
function isReturn(row: FinancialRow, obraId: string) {
  return obraId === 'obra-17b2805f' && !(row as MovementRow).manualId
    && Number(row.credito) === 0 && Number(row.debito) < 0
    && /^origem\s*304\s*[-–—]\s*destino\s*231$/i.test((row.contraparte ?? '').trim());
}
type FpgKey='ferias'|'decimo'|'inss';
type ConsultaRow=MovementRow & {pagamentoFpg?:string|null;rescisaoFpg?:number;fpgValor?:number;fpgTipo?:FpgKey};
const planosFpg={ferias:'Férias',decimo:'13º salário',inss:'INSS'};
function descricaoCurta(r:ConsultaRow){
 const d=(r.descricao_controladoria||'').trim();
 const p=(r.plano_financeiro||'').trim();
 if(p.startsWith('IPVA /') && d.startsWith('IPVA') && d.includes(' • integral R$')) return d.split(' • integral R$')[0];
 if(r.fpgTipo)return planosFpg[r.fpgTipo];
 if(/^Rescisão líquida/i.test(d)||p==='Rescisões')return 'Rescisão';
 if(/^Baixa gerencial pela planilha.*FPG|^Salário líquido.*FPG/i.test(d)||p==='Salários e Ordenados')return 'Salário';
 if(/^Multa.*40%/i.test(d))return 'Multa de 40%';
 if(p==='Encargos Sociais FGTS')return /^FGTS FOLHA\b/i.test(d)?'FGTS FOLHA':/^FGTS rescisório/i.test(d)?'FGTS rescisório':'FGTS';
 if(p==='Férias' && !r.manualId)return 'Férias (Sienge)';
 if(p==='Férias'||p==='13º salário')return p;
 return d&&d!==r.contraparte?d:p||'—';
}
// Mantém o plano Sienge original no lançamento; separa a consulta pela origem classificada.
const POOL_ORIGIN_FILTERS=['Insumo - PROJETELE','Insumo - Fornecedores','EPI/EPC - PROJETELE','EPI/EPC - Fornecedores'] as const;
function poolOriginFilter(row: FinancialRow, obraId:string):string|undefined {
 if(obraId!=='obra-659445b8')return undefined;
 const nature=row.categoria_controladoria?.trim();
 return POOL_ORIGIN_FILTERS.find(label=>label===nature);
}
function asMovement(row: FinancialRow, obraId: string) {
  return isReturn(row, obraId)
    ? {...row, credito: -Number(row.debito), debito: 0, status: 'Estorno de almoxarifado',
       documento: row.documento?.trim() ? `${row.documento.trim().replace(/\s*\/\s*devolução$/i, '')} / Devolução` : 'Devolução'}
    : row;
}

export function FinancialMovements({fiscal=[],onRemoveManual,obra,customCategories=[],selectedFile,onFileConsumed,onChanged,natureFilter,onClearNature,onEditEntry,onAddEntry}:{fiscal?:FiscalMeasurement[];onRemoveManual?:(id:string)=>Promise<void>;obra:Obra;onEditEntry:(entry:Lancamento)=>void;onAddEntry?:()=>void;customCategories?:string[];selectedFile?:File|null;onFileConsumed?:()=>void;onChanged?:()=>void;natureFilter?:string;onClearNature?:()=>void}){
 const year=useFinancialYear();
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
 const [modo,setModo]=useState<'auto'|'folha'|'demais'|'fgts'|'adiantamento'|'ferias'|'decimo'|'inss'|'provisaoImpostos'|'fgtsFolha'>('auto');
 useEffect(()=>{let alive=true;setFolha([]);setFolhaErro('');(async()=>{const db=await planningClient();const r=await db.from('obra_folha_liquida').select('competencia,funcionario,natureza,valor').eq('obra_id',obraId).order('competencia').order('funcionario');if(r.error)throw r.error;if(alive)setFolha(r.data??[]);})().catch(e=>{if(alive)setFolhaErro(e.message||String(e));});return()=>{alive=false;};},[obraId]);
 const natureOf = (row: FinancialRow) => {
  if(isAdvance(row))return ADVANCE;
  if((row as ConsultaRow).fpgTipo)return row.item_orcamento?.trim()||row.categoria_controladoria?.trim()||'A classificar';
  const nature = row.categoria_controladoria || row.plano_financeiro || 'Geral';
  return (Number(row.debito) !== 0 || (row as MovementRow).manualId) ? resolveImportedCostNature(obra, row) : nature.trim();
 };
 const [editing,setEditing]=useState<{id:string;category:string;originalCategory:string;description:string;budgetItem:string;documento:string;plano:string;credito:string;debito:string;linha:string}|null>(null);
 const [mapping,setMapping]=useState<Record<string,string>>({});
 const categories=Array.from(new Set<string>([...COST_CATEGORIES,...COST_CATEGORIES.map(category => resolveCashCostNature(obra, category)),...customCategories,...(obraId==='obra-659445b8'?POOL_ORIGIN_FILTERS:[]),...Object.keys(obra.approvedBudget??{}),...obra.costCenters.map(c=>c.category),...obra.lancamentos.map(l=>l.costCategory||'').filter(Boolean),ADVANCE,REPAYMENT,obraId==='obra-17b2805f'?'Mobilização':'Fretes e Carretos','Recebimento contratual','Multa','Indenização']));
 const budgetItems = [...new Set([...Object.keys(obra.approvedBudget ?? {}),
  ...obra.lancamentos.flatMap(l=>l.type==='custo_previsto' && l.amount===0 && l.costCategory?.trim() ? [l.costCategory.trim()] : []),
  ...computeCategoryBreakdown([obra]).filter(row => row.previsto !== 0).map(row => row.category)])]
  .sort((a,b) => a.localeCompare(b,'pt-BR'));
 const [rows,setRows]=useState<FinancialRow[]>([]),[batches,setBatches]=useState<Batch[]>([]),[preview,setPreview]=useState<{rows:FinancialRow[];warnings:string[];hash:string;name:string}|null>(null);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false),[search,setSearch]=useState(''),[from,setFrom]=useState(''),[to,setTo]=useState(''),[kind,setKind]=useState(''),[plan,setPlan]=useState(''),[descricaoFiltro,setDescricaoFiltro]=useState(''),[budgetFilter,setBudgetFilter]=useState(''),[page,setPage]=useState(0),[pageSize,setPageSize]=useState('100');
 const refresh=async()=>{setLoaded(false);const db=await planningClient();const b=await db.from('obra_importacoes_financeiras').select('*').eq('obra_id',obraId).order('created_at',{ascending:false});if(b.error)throw b.error;const all:FinancialRow[]=[];for(let start=0;;start+=500){const r=await db.from('obra_movimentacoes_financeiras').select('*').eq('obra_id',obraId).order('data_baixa').order('id').range(start,start+499);if(r.error)throw r.error;all.push(...r.data);if(r.data.length<500)break;}setRows(all);setBatches(b.data);setLoaded(true);};
 const fail=(e:unknown)=>setError((e as {message?:string})?.message||String(e));
 useEffect(()=>{setPreview(null);setError('');setSyncedAt('');setRows([]);setBatches([]);refresh().catch(fail);},[obraId]); 
 const [syncVersion,setSyncVersion]=useState(0);
 const [syncedAt,setSyncedAt]=useState('');
 const latestRows=useRef(rows);
 latestRows.current=rows;
 const notifyDashboard=useRef(onChanged);
 notifyDashboard.current=onChanged;
 useEffect(()=>{
   if(!loaded||busy||preview||editing)return;
   let live=true, running=false;
   const sync=async()=>{
     if(running||document.hidden)return;
     running=true;
     try{
       const db=await planningClient();
       const fresh:FinancialRow[]=[];
       for(let start=0;live;start+=500){
         const result=await db.from('obra_movimentacoes_financeiras').select('*',{count:'exact'}).eq('obra_id',obraId).order('data_baixa').order('id').range(start,start+499);
         if(result.error)throw result.error;
         fresh.push(...result.data);
         if(result.data.length<500){
           if(result.count!=null&&fresh.length!==result.count)throw new Error('Dados incompletos. Atualize a tabela.');
           break;
         }
       }
       if(!live)return;
       if(JSON.stringify(fresh)!==JSON.stringify(latestRows.current)){
         setRows(fresh);
         notifyDashboard.current?.();
       }
       setSyncedAt(new Date().toLocaleTimeString('pt-BR'));
     }catch(e){if(live)fail(e);}finally{running=false;}
   };
   const timer=window.setInterval(sync,60000);
   const immediate=window.setTimeout(sync,0);
   return ()=>{live=false;window.clearInterval(timer);window.clearTimeout(immediate);};
 },[obraId,loaded,busy,preview,editing,syncVersion]);
 useEffect(()=>{
   if(!loaded||preview||search.trim().length<5)return;
   const timer=window.setTimeout(()=>setSyncVersion(v=>v+1),550);
   return ()=>window.clearTimeout(timer);
 },[search,loaded,preview]);
 const choose=async(file:File)=>{setBusy(true);setError('');setPreview(null);try{if(file.size>20*1024*1024)throw new Error('Arquivo acima de 20 MB');const buffer=await file.arrayBuffer();const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),x=>x.toString(16).padStart(2,'0')).join('');if(batches.some(b=>b.hash_arquivo===hash))throw new Error('Este arquivo já foi importado nesta obra.');const p=await parseFinancial(buffer);setMapping(Object.fromEntries([...new Set(p.rows.map(r=>r.plano_financeiro))].map(plan=>[plan, /^fretes? e carretos?$/i.test(plan.trim())?resolveCashCostNature(obra,plan):resolveCashCostNature(obra,suggestCategory(plan,categories), p.rows.find(row => row.plano_financeiro === plan)?.codigo_plano)])));setPreview({...p,hash,name:file.name});}catch(e){fail(e);}finally{setBusy(false);}};
 useEffect(()=>{if(selectedFile&&loaded&&!busy){onFileConsumed?.();void choose(selectedFile);}},[selectedFile,loaded,busy]);
 const duplicates=useMemo(()=>{const keys=new Set(rows.map(rowKey));return preview?.rows.filter(r=>keys.has(rowKey(r))).length??0;},[rows,preview]);
 const manualMatches=useMemo(()=>preview?.rows.filter(r=>obra.lancamentos.some(l=>l.type!=='custo_previsto' && Math.round(l.amount*100)===Math.round(Math.abs(r.credito||r.debito)*100) && ((r.credito!==0)===(l.type==='receita')) && ((r.documento&&l.documentNumber===r.documento)||(l.date===r.data_baixa&&l.supplierOrClient.trim().toLowerCase()===r.contraparte.trim().toLowerCase())))).length??0,[preview,obra.lancamentos]);
 const confirm=async()=>{if(!preview||!preview.rows.length||!loaded||Object.values(mapping).some(v=>!v))return;if(!window.confirm('Importar '+preview.rows.length+' lançamentos individuais? '+duplicates+' coincidem com lotes anteriores; confira antes de prosseguir. '+preview.warnings.length+' inconsistências sinalizadas; confira os ajustes excluídos e vencimentos inválidos.'))return;setBusy(true);setError('');try{const db=await planningClient();const r=await db.rpc('importar_movimentacoes',{p_obra:obraId,p_nome:preview.name,p_hash:preview.hash,p_rows:preview.rows.map(r=>({...r,categoria_controladoria:resolveCashCostNature(obra, mapping[r.plano_financeiro], r.codigo_plano),item_orcamento:Number(r.debito)!==0?resolveCashCostNature(obra,mapping[r.plano_financeiro],r.codigo_plano):null}))});if(r.error)throw r.error;setPreview(null);await refresh();onChanged?.();}catch(e){fail(e);}finally{setBusy(false);}};
 const undo=async(id:string)=>{if(!window.confirm('Desfazer somente este lote importado?'))return;setBusy(true);try{const db=await planningClient();const r=await db.from('obra_importacoes_financeiras').delete().eq('id',id).eq('obra_id',obraId).select('id');if(r.error)throw r.error;if(!r.data.length)throw new Error('Sem permissão para desfazer este lote.');await refresh();onChanged?.();}catch(e){fail(e);}finally{setBusy(false);}}; 
 async function removeMovement(r:ConsultaRow,manual?:Lancamento){
   if(busy||preview||r.fpgTipo)return;
   const source=rows.find(row=>(row as MovementRow).id===r.id);
   if(!source&&!manual)return;
   const amount=Number(r.pendingAmount??r.debito)||Number(r.credito);
   if(!window.confirm(['Excluir somente este lançamento?',formatDateBR(r.data_baixa),r.contraparte,r.documento,r.plano_financeiro,formatCurrency(amount),'A exclusão altera os totais da obra.'].join('\\n')))return;
   setBusy(true); setError('');
   try{
     const db=await planningClient();
     if(source && r.id){
       if(manual)throw new Error('Este lançamento está conciliado com um registro manual. Revise o vínculo primeiro.');
       const result=await db.rpc('excluir_movimento_individual',{p_obra:obraId,p_id:r.id,p_linha:source});
       if(result.error||result.data!==true)throw new Error(result.error?.message||'Não foi possível excluir.');
     }else if(manual&&onRemoveManual){
       const linked=await db.from('obra_rescisoes_fpg').select('pagamento_id').eq('obra_id',obraId).eq('pagamento_id',manual.id).limit(1);
       if(linked.error)throw linked.error;
       if(linked.data?.length||manual.id.startsWith('quit-fpg-'))throw new Error('Baixa vinculada à folha. Revise o vínculo antes de excluir.');
       await onRemoveManual(manual.id);
     }else return;
     onChanged?.();await refresh();
   }catch(err){fail(err);}finally{setBusy(false);}
 }
 const normalizeSearch = (value: string) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
 const searchText = normalizeSearch(search);
 const [valueFilter, setValueFilter] = useState('');
 const matchesValue=filtroDeValor(valueFilter);

 const budgetItemOf = natureOf;
 const [fpgRows,setFpgRows]=useState<ConsultaRow[]>([]);
 const selectedCategory=natureFilter||budgetFilter;
 function selectCategory(value:string){
   if(natureFilter)onClearNature?.();
   setBudgetFilter(value);
   setPage(0);
 }
 const mostrarFpg=obraId==='obra-17b2805f'&&modo==='auto'&&!preview;
 const revisaoFpg=useAtualizacaoFpg(mostrarFpg);
 useEffect(()=>{
   if(!mostrarFpg)return;
   let live=true;
   (async()=>{
     const db=await planningClient();
     const res=await db.from('obra_provisoes_conciliadas').select('caixa_ferias_id,caixa_decimo_id,pago_ferias,pago_decimo,quitacao_confirmada_em,baixa,vinc_ferias,vinc_decimo,documento,origem,liquido,mes,competencia,funcionario,natureza,ferias,decimo,inss,item_ferias,item_decimo,item_inss,linha_ferias,linha_decimo,linha_inss').eq('obra_id',obraId).order('competencia').order('funcionario');
     if(res.error)throw res.error;
     const result=new Map<string,ConsultaRow>();
     for(const r of (res.data??[]) as EncargoFPG[]){
       for(const k of ['ferias','decimo','inss'] as const){
         if(!registroFpg(r,k))continue;
         const id=JSON.stringify(['fpg',r.competencia,r.funcionario,k]);
         result.set(id,{id,pagamentoFpg:k==='ferias'?r.caixa_ferias_id:k==='decimo'?r.caixa_decimo_id:null,rescisaoFpg:Number(k==='ferias'?r.vinc_ferias:k==='decimo'?r.vinc_decimo:0),fpgTipo:k,fpgValor:Number(r[k]??0),data_baixa:(k!=='inss' && r.baixa && saldoFpg(r,k)===0 ? r.baixa : r.competencia),contraparte:r.funcionario,
           documento:'FPG '+r.competencia.slice(2,7).replace('-','.'),plano_financeiro:planosFpg[k],
           categoria_controladoria:r.natureza,item_orcamento:r[('item_'+k) as 'item_ferias'|'item_decimo'|'item_inss'],
           linha_origem:r[('linha_'+k) as 'linha_ferias'|'linha_decimo'|'linha_inss']??0,
           credito:0,debito:0,titulo_parcela:'',codigo_plano:'',vencimento:null,saldo_origem:null,pagina_pdf:null});
       }
     }
     if(live){const fresh=[...result.values()];setFpgRows(previous=>JSON.stringify(previous)===JSON.stringify(fresh)?previous:fresh);}
   })().catch(e=>{if(live)setError('Falha ao carregar competências FPG. '+String(e.message||e))});
   return ()=>{live=false};
 },[mostrarFpg,obraId,revisaoFpg]);
 const combined=useMemo<ConsultaRow[]>(()=>{if(!loaded)return [];
   const caixa=financialMovementRows(obra,rows).map(r =>
     obra.id==='obra-17b2805f' && r.manualId==='folha-gildo-202604' && Number(r.debito)===1490.63
       ? {...r,descricao_controladoria:'Rescisão líquida — FPG 26.04 — baixa manual gerencial'} : r);
   if(!mostrarFpg)return caixa;
   const pagamentos=new Map(caixa.filter(r=>r.manualId?.startsWith('quit-fpg-')).map(r=>[r.manualId,r] as const));
   const usadas=new Set<string>();
   const parcelas=fpgRows.map(r=>{
     const id=r.pagamentoFpg;
     if(!id||usadas.has(id))return r;
     const pagamento=pagamentos.get(id);
     if(!pagamento)return r;
     usadas.add(id);
     return {...r,debito:pagamento.debito,data_baixa:pagamento.data_baixa,status:pagamento.status};
   });
   return [...caixa.filter(r=>!r.manualId||!usadas.has(r.manualId)),...parcelas].sort((a,b)=>a.data_baixa.localeCompare(b.data_baixa));
 },[obra,rows,loaded,mostrarFpg,fpgRows]);
 const matchesRemainingSalary = (row: MovementRow) => modo !== 'demais' || (
   row.plano_financeiro === 'Salários e Ordenados'
   && ['Mão de Obra Direta', 'Mão de Obra Indireta'].includes(resolveImportedCostNature(obra, row))
   && Number(row.debito) !== 0
   && !/^Salário líquido — FPG .* — conciliado com folha$/.test(row.descricao_controladoria ?? '')
 );
 const display = (row: FinancialRow) => asMovement(row, obraId);
 const isTaxProvision=(r:ConsultaRow)=>!r.fpgTipo && (r.status==='Reservado'||(Number(r.debito)!==0||Number(r.pendingAmount)>0)
   && (normalizeSearch(r.contraparte)==='provisaodeimpostos'
      ||normalizeSearch(r.documento).startsWith('provimpostos')
      ||normalizeSearch(r.descricao_controladoria ?? '').startsWith('provisaodeimpostos')));
 const descriptionFilterOf=(row:ConsultaRow)=>isTaxProvision(row)?'Provisionamento de encargos':poolOriginFilter(row,obraId)??descricaoCurta(row);
 const planFilterOf=(row:ConsultaRow)=>poolOriginFilter(row,obraId)??row.plano_financeiro;
 const originOptions=obraId==='obra-659445b8'?[...POOL_ORIGIN_FILTERS]:[];
 const uniqueFilterOptions=(values:string[])=>Array.from(new Set([...values,...originOptions])).sort((a,b)=>a.localeCompare(b,'pt-BR',{numeric:true,sensitivity:'base'}));
 const descricoes=uniqueFilterOptions(combined.map(descriptionFilterOf));
 const planos=uniqueFilterOptions(combined.map(planFilterOf));
 const isFgtsFolha=(r:ConsultaRow)=>!r.fpgTipo && r.plano_financeiro==='Encargos Sociais FGTS' && descricaoCurta(r)==='FGTS FOLHA' && Number(r.debito)!==0;
 const options=[...new Set([...budgetItems,...combined.map(natureOf),...folha.map(r=>r.natureza),selectedCategory].filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
 const categoryOptions=[...new Set([...categories,...options,editing?.category].filter((c):c is string=>!!c))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
 const matchesSearch=(r:ConsultaRow)=>normalizeSearch([r.contraparte,display(r).documento,r.documento,descricaoCurta(r),r.plano_financeiro,r.categoria_controladoria,r.descricao_controladoria,r.fpgTipo?'Folha de pagamento':'',natureOf(r),r.item_orcamento].join(' ')).includes(searchText);
 const searchResults=searchText?combined.filter(matchesSearch):combined;
 const matchingRows=searchResults.filter(r=>(modo!=='fgts'||r.plano_financeiro==='Encargos Sociais FGTS')&&(modo!=='provisaoImpostos'||isTaxProvision(r))&&(modo!=='fgtsFolha'||isFgtsFolha(r))&&matchesRemainingSalary(r)&&matchesValue(r.fpgValor ?? r.reservedAmount ?? r.pendingAmount ?? (Number(display(r).debito)!==0 ? display(r).debito : undefined), Number(display(r).credito)!==0 ? display(r).credito : undefined)&&(!from||r.data_baixa>=from)&&(!to||r.data_baixa<=to)&&(!kind|| (kind==='fpg'?!!r.fpgTipo:kind==='c'?display(r).credito!==0:(r.fpgValor!=null||display(r).debito!==0||r.pendingAmount!==undefined||r.reservedAmount!==undefined)))&&(!descricaoFiltro||descriptionFilterOf(r)===descricaoFiltro)&&(!plan||planFilterOf(r)===plan)&&(!selectedCategory||natureOf(r)===selectedCategory));
 const filtered=searchText||year==='all'?matchingRows:matchingRows.filter(r=>inFinancialYear(r.data_baixa,year));
 const hiddenHere=searchText?searchResults.length-matchingRows.length:0;
 const showFolha = !preview && modo==='folha';
 const showTaxProvision = !preview && modo==='provisaoImpostos';
 const showFgtsFolha = !preview && modo==='fgtsFolha';
 const showAdvances=!preview && modo==='adiantamento' && obraId==='obra-17b2805f';
 const folhaVisivel = folha.filter(r=>inFinancialYear(r.competencia,year)&&matchesValue(Number(r.valor))&&(!from||r.competencia.slice(0,7)>=from.slice(0,7))&&(!to||r.competencia.slice(0,7)<=to.slice(0,7))&&(!selectedCategory||r.natureza===selectedCategory)&&normalizeSearch(r.funcionario).includes(searchText));
 const folhaTotal = folhaVisivel.reduce((sum,r)=>sum+Math.round(Number(r.valor)*100),0)/100;
 const active:ConsultaRow[]=preview?.rows??filtered;
 const competencias=active.filter(r=>r.fpgTipo);
 const somaFpg=competencias.reduce((s,r)=>s+Math.round((r.fpgValor??0)*100),0)/100;
 // As devoluções já são débitos negativos na origem. Só a tabela as exibe como créditos.
 const gerencial = obraId==='obra-17b2805f' && !preview;
 const t=totals(active);
 const advanced=active.filter(isAdvance).reduce((n,r)=>n+Math.round(r.credito*100),0);
 const credited=t.credito;
 const reservedTax=active.filter(isTaxProvision).reduce((s,r)=>s+Math.round(Number(r.reservedAmount??r.pendingAmount??r.debito)*100),0);
 const commitments=active.filter(r=>!isTaxProvision(r)).reduce((s,r)=>s+Math.round((r.pendingAmount??0)*100),0);
 const porVerba=!preview && active.length>0 && active.every(r=>r.fpgTipo==='ferias'||r.fpgTipo==='decimo');
 const repassesRetidos = preview ? 0 : active.reduce((sum,r)=>sum+(isTaxPassThroughRow(obra,r)?Math.round(Number(r.debito)*100):0),0);
 const despesasLiquidas=active.reduce((sum,r)=>sum+(!preview&&isTaxPassThroughRow(obra,r)?0:Math.round(r.debito*100)),0);
 const totalTaxProvision=(nature?:string)=>active.reduce((sum,r)=>sum+(!nature||natureOf(r)===nature?Math.round(Number(r.reservedAmount??r.pendingAmount??r.debito)*100):0),0)/100;
 const estornos=active.reduce((sum,r)=>sum+(isReturn(r,obraId)?Math.round(-Number(r.debito)*100):0),0);
 const [nameOrder,setNameOrder]=useState('');
 const orderedRows=!preview && nameOrder ? [...active] : active;
 if(!preview && nameOrder){
   const collator=new Intl.Collator('pt-BR',{sensitivity:'base',numeric:true});
   orderedRows.sort((a,b)=>{
     const left=(a.contraparte??'').trim(), right=(b.contraparte??'').trim();
     if(!left||!right)return Number(!left)-Number(!right);
     return (nameOrder==='az'?1:-1)*collator.compare(left,right);
   });
 }
 const perPage=pageSize==='all'?Math.max(1,active.length):Number(pageSize);const tableRows=orderedRows.slice(page*perPage,(page+1)*perPage);useEffect(()=>setPage(0),[preview,modo,search,valueFilter,from,to,kind,plan,descricaoFiltro,budgetFilter,natureFilter,pageSize]);
 useEffect(()=>setPage(previous=>Math.min(previous,Math.max(0,Math.ceil(active.length/perPage)-1))),[active.length,perPage]);
 const editor = useRef<HTMLDialogElement>(null);
 const editingRow = rows.find(row => (row as FinancialRow & {id?: string}).id === editing?.id);
 const editingOpen = Boolean(editing && editingRow);
 useEffect(() => {
   const dialog = editor.current;
   if (editingOpen && dialog && !dialog.open) dialog.showModal();
   if (!editingOpen && dialog?.open) dialog.close();
 }, [editingOpen]);

 async function saveCategory(){
  if(!editing || !editingRow || busy || (!editing.category || !categoryOptions.includes(editing.category)))return;
  const parseAmount = (input: string) => {
    const value = input.trim();
    if (!value) return 0;
    if (!/^-?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(value)) return NaN;
    return Number(value.replace(/\./g, '').replace(',', '.'));
  };
  const estorno = isReturn(editingRow, obraId);
  const valorCredito = parseAmount(editing.credito);
  if (estorno && valorCredito < 0) { setError('Informe o estorno como crédito positivo.'); return; }
  const credito = estorno ? 0 : valorCredito;
  const debito = estorno ? -valorCredito : parseAmount(editing.debito);
  const linha = Number(editing.linha);
  if (!Number.isFinite(credito) || !Number.isFinite(debito)) {
    setError('Informe crédito e débito em reais, no formato 1.234,56.');
    return;
  }
  if (!/^\d+$/.test(editing.linha.trim()) || !Number.isSafeInteger(linha) || linha > 2147483647) {
    setError('Informe um número inteiro válido para a linha.');
    return;
  }
  setBusy(true);setError('');
  try{
   const db=await planningClient();
   const result=await db.from('obra_movimentacoes_financeiras').update({
     ...(editing.category !== editingRow.categoria_controladoria && {categoria_controladoria:editing.category}),
     ...(editing.documento !== (editingRow.documento ?? '') && {documento:editing.documento.trim()}),
     ...(editing.plano !== (editingRow.plano_financeiro ?? '') && {plano_financeiro:editing.plano.trim()}),
     ...(credito !== Number(editingRow.credito) && {credito}),
     ...(debito !== Number(editingRow.debito) && {debito}),
     ...(linha !== Number(editingRow.linha_origem) && {linha_origem:linha}),
     descricao_controladoria:editing.description.trim() || null,
     item_orcamento:Number(editingRow.debito)!==0 ? editing.category : editingRow.item_orcamento??null,
   }).eq('obra_id',obraId).eq('id',editing.id).select('id').maybeSingle();
   if(result.error)throw result.error;
   if(!result.data)throw new Error('Sem permissão para editar este lançamento.');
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
     <div className="grid gap-3 sm:grid-cols-2">
       <label className="block text-xs font-semibold">Documento
         <input className={button+' w-full'} value={editing.documento} onChange={e=>setEditing({...editing,documento:e.target.value})} />
       </label>
       <label className="block text-xs font-semibold">Plano financeiro
         <input className={button+' w-full'} value={editing.plano} onChange={e=>setEditing({...editing,plano:e.target.value})} />
       </label>
       <label className="block text-xs font-semibold">Crédito (R$)
         <input className={button+' w-full'} inputMode="decimal" value={editing.credito} onChange={e=>setEditing({...editing,credito:e.target.value})} />
       </label>
       <label className="block text-xs font-semibold">Débito (R$)
         <input className={button+' w-full'} inputMode="decimal" disabled={isReturn(editingRow,obraId)} value={editing.debito} onChange={e=>setEditing({...editing,debito:e.target.value})} />
       </label>
       <label className="block text-xs font-semibold">Linha
         <input className={button+' w-full'} inputMode="numeric" value={editing.linha} onChange={e=>setEditing({...editing,linha:e.target.value})} />
       </label>
     </div>
     <label className="block text-xs font-semibold">Natureza / Item do orçamento<select aria-label="Nova natureza do lançamento" className={button+' w-full'} value={editing.category} onChange={e=>setEditing({...editing,category:e.target.value})}>
                   <option value="">Selecione</option>
                   {categoryOptions.map(c=><option key={c}>{c}</option>)}
                 </select></label>
                 <label className="block text-xs font-semibold">
                   Descrição na Controladoria
                   <input className={button+' w-full'} value={editing.description} onChange={e=>setEditing({...editing,description:e.target.value})} placeholder={editingRow.contraparte} />
                 </label>
                 <p className="text-xs text-slate-600">A classificação escolhida vale para Natureza e Item do orçamento.</p>
                 <button type="button" className="mr-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50" disabled={busy} onClick={saveCategory}>{busy ? "Salvando…" : "Salvar alterações"}</button>
                 <button type="button" className={button} disabled={busy} onClick={()=>setEditing(null)}>Cancelar</button>
               
   </div>}
 </dialog>
 <div className="flex flex-wrap justify-between gap-3"><div><h2 className="text-xl font-bold">Movimentações Financeiras</h2><p className="text-sm text-slate-500">{mostrarFpg?"A coluna Débito mostra o valor original da FPG, inclusive nas parcelas já baixadas. Por verba, o valor bruto inclui parcelas vinculadas às rescisões. No caixa geral, cada rescisão entra uma vez pelo líquido. Férias (Sienge) ficam em filtro próprio.":"Lançamentos Sienge e manuais."} O total de despesas inclui os lançamentos manuais uma única vez. {gerencial?'O resumo usa os valores efetivamente recebidos. Repasses retidos não integram o gasto líquido.':'O saldo financeiro considera apenas as baixas efetivas.'}</p></div><div className="flex gap-2">{onAddEntry && <button type="button" className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white" onClick={onAddEntry}>Novo lançamento</button>}<label className={button+' cursor-pointer'}>Importar Excel<input className="sr-only" type="file" accept=".xlsx" disabled={busy||!loaded} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void choose(f);}}/></label>{!showTaxProvision && !showAdvances && modo!=="ferias" && modo!=="decimo" && modo!=="inss" && <button className={button} disabled={showFolha||busy||!filtered.length} onClick={()=>exportFinancial(filtered).catch(fail)}>Exportar Excel</button>}</div></div>
 {error&&<p role="alert" className="text-red-700">{error}</p>}{busy&&<p>Processando...</p>}{!loaded&&!error&&<p>Carregando movimentações...</p>}
 {preview&&<div className="rounded-xl bg-amber-50 p-4 space-y-2"><h3 className="font-bold">Prévia — {preview.name}</h3><p>{duplicates} registros coincidem com importações anteriores. Repetições da própria planilha serão preservadas.</p>{preview.warnings.length>0&&<details open><summary>{preview.warnings.length} inconsistências / ajustes para conferência</summary><ul className="max-h-40 overflow-auto">{preview.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul></details>}<p className="font-semibold">{manualMatches} possíveis coincidências com lançamentos manuais. Os valores não serão adicionados novamente aos lançamentos por competência.</p><details open><summary className="font-semibold">Classificar planos financeiros nas categorias existentes</summary><div className="max-h-80 overflow-auto space-y-2">{Object.entries(mapping).map(([p,v])=><div key={p} className="grid grid-cols-2 gap-2 items-center"><span>{p||'Sem plano financeiro'}</span><select className={button} value={v} onChange={e=>setMapping(m=>({...m,[p]:e.target.value}))}><option value="">Selecione a categoria</option>{categories.map(cat=><option key={cat}>{cat}</option>)}</select></div>)}</div></details><button className={button} disabled={busy||!preview.rows.length||Object.values(mapping).some(v=>!v)} onClick={confirm}>Confirmar importação</button> <button className={button} onClick={()=>setPreview(null)}>Cancelar</button></div>}
 {!preview && <div className="flex flex-wrap items-center gap-2"><label className="text-sm font-semibold">Base de consulta</label><select aria-label="Base de consulta" className={button} value={modo} onChange={e=>{setModo(e.target.value as typeof modo);setPlan('');setDescricaoFiltro('');setKind('');setBudgetFilter('');if(e.target.value==='provisaoImpostos'||e.target.value==='fgtsFolha'){setSearch('');setValueFilter('');setFrom('');setTo('');}onClearNature?.();}}><option value="auto">Todos os lançamentos</option><option value="folha">Folha líquida — competência</option>{obraId==='obra-17b2805f' && <option value="adiantamento">Adiantamento</option>}<option value="demais">Salário - Por fora</option>{obraId==='obra-17b2805f' && <><option value="fgtsFolha">FGTS FOLHA</option><option value="inss">INSS patronal — folha individual</option><option value="ferias">Provisão de férias — 11,11%</option><option value="decimo">Provisão de 13º salário — 8,33%</option></>}<option value="provisaoImpostos">Provisionamento de encargos — Reservado no caixa</option>{obraId!=='obra-17b2805f' && <option value="fgts">Encargos Sociais FGTS</option>}</select>

 {folhaErro&&<span role="alert" className="text-sm text-rose-700">Folha: {folhaErro}</span>}</div>}
 {!preview && (modo==="ferias" || modo==="decimo" || modo==="inss") && obraId==="obra-17b2805f" ? <EncargosFPG key={modo} plano={modo} budgetItems={budgetItems}/> : showAdvances ? <Advances rows={rows} loaded={loaded} obraId={obraId}/> : showTaxProvision ? <ReservePanel obra={obra} onEdit={onEditEntry} onRemove={onRemoveManual}/> : <>
 {!showFolha && estornos > 0 && <p className="text-sm text-emerald-800">Devoluções 304 → 231 aparecem como crédito de estorno. Reduzem o custo da obra e ficam fora dos recebimentos de clientes.</p>}
 {showFolha ? <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3"><p className="text-sm text-slate-500">Salário líquido da folha</p><p className="text-xl font-bold">{formatCurrency(folhaTotal)}</p></div><div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3"><p className="text-sm text-slate-500">Registros individuais por competência</p><p className="text-xl font-bold">{folhaVisivel.length}</p></div></div> : <div className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${porVerba ? "xl:grid-cols-3" : "xl:grid-cols-4"}`}>{(showTaxProvision || showFgtsFolha ? [[showFgtsFolha?'FGTS FOLHA — total':'Provisão de impostos — total',formatCurrency(totalTaxProvision())],['Mão de Obra Direta',formatCurrency(totalTaxProvision('Mão de Obra Direta'))],['Mão de Obra Indireta',formatCurrency(totalTaxProvision('Mão de Obra Indireta'))],['Lançamentos',active.length]] : porVerba ? [["Total",formatCurrency(somaFpg)],...["Mão de Obra Direta","Mão de Obra Indireta"].map(n=>[n,formatCurrency(competencias.reduce((a,r)=>a+(r.categoria_controladoria===n?Math.round((r.fpgValor??0)*100):0),0)/100)])] : [[advanced?'Recebimentos de clientes':'Recebimentos',formatCurrency((credited-advanced)/100)],...(advanced?[[ADVANCE,formatCurrency(advanced/100)]]:[]),...(reservedTax?[['Reservado no caixa — encargos',formatCurrency(reservedTax/100)]]:[]),...(commitments?[['A desembolsar',formatCurrency(commitments/100)]]:[]),...(estornos ? [['Estornos já descontados',formatCurrency(estornos/100)]] : []),[estornos?'Desembolsos líquidos':'Desembolsos (total)',formatCurrency(despesasLiquidas/100)],...(repassesRetidos?[['Imposto retido — repasse sem custo',formatCurrency(repassesRetidos/100)]]:[]),[repassesRetidos?'Saídas de caixa (inclui repasses)':estornos?'Pagamentos líquidos':'Pagamentos efetivos',formatCurrency(t.debito/100)],['Saldo de caixa da obra',formatCurrency((credited-t.debito+repassesRetidos)/100)],['Lançamentos',active.length]]).map(([k,v])=><div key={k} className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3"><p className="text-sm text-slate-500">{k}</p><p className="mt-1 text-xl font-bold tabular-nums text-slate-900">{v}</p></div>)}</div>}
 {!preview&&<div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
   <div className="grid gap-3 md:grid-cols-3">
    <label className="text-xs font-semibold">Fornecedor ou documento
      <input className={button+' mt-1 w-full'} placeholder="Nome, NF ou descrição" aria-label="Pesquisar movimentações" value={search} onChange={e=>setSearch(e.target.value)}/>
    </label>
    {['Natureza','Item do orçamento'].map(label=><label key={label} className="text-xs font-semibold">{label}
     <select className={button+' mt-1 w-full'} aria-label={label} value={selectedCategory} onChange={e=>selectCategory(e.target.value)}>
       <option value="">{label==='Natureza'?'Todas as naturezas':'Todos os itens'}</option>
       {options.map(item=><option key={item} value={item}>{item}</option>)}
     </select>
    </label>)}
   </div>
   <div className="flex flex-wrap items-center justify-between gap-2">
     <span className="text-sm font-medium">{showFolha?folhaVisivel.length:filtered.length} lançamentos · {searchText&&!showFolha?'Busca em todos os anos':year==='all'?'Todos os anos':year}</span>
     <span className="text-xs text-slate-600">Natureza e item usam a mesma classificação.</span>
     <button type="button" className={button} onClick={()=>{setModo('auto');setSearch('');setValueFilter('');setFrom('');setTo('');setKind('');setPlan('');setDescricaoFiltro('');setBudgetFilter('');setPage(0);onClearNature?.();}}>Limpar filtros</button>
   </div>
   <details><summary className="cursor-pointer text-sm font-semibold text-blue-800">Mais filtros{(valueFilter||from||to||kind||descricaoFiltro||plan)?' · ativos':''}</summary><div className="mt-2 flex flex-wrap gap-2"><CampoValor value={valueFilter} onChange={setValueFilter}/><input className={button} aria-label="De" type="date" value={from} onChange={e=>setFrom(e.target.value)}/><input className={button} aria-label="Até" type="date" value={to} onChange={e=>setTo(e.target.value)}/><select disabled={showFolha} className={button} value={kind} onChange={e=>setKind(e.target.value)}><option value="">Todos os tipos</option><option value="c">Crédito</option><option value="d">Débito</option>{mostrarFpg&&<option value="fpg">Competência FPG</option>}</select><select disabled={showFolha} aria-label="Descrição / plano financeiro" title="Descrição / plano financeiro" className={button+' max-w-full sm:max-w-xs'} value={descricaoFiltro} onChange={e=>setDescricaoFiltro(e.target.value)}><option value="">Descrição / plano financeiro</option>{descricoes.map(d=><option key={d} value={d}>{d}</option>)}</select><select disabled={showFolha} aria-label="Filtrar plano financeiro" className={button} value={plan} onChange={e=>setPlan(e.target.value)}><option value="">Todos os planos</option>{planos.map(p=><option key={p} value={p}>{p}</option>)}</select></div></details>
   {!showFolha&&hiddenHere>0&&<button type="button" className="text-sm text-blue-700 underline" onClick={()=>{setModo('auto');setFrom('');setTo('');setKind('');setPlan('');setDescricaoFiltro('');setValueFilter('');selectCategory('')}}>Mostrar mais {hiddenHere} resultado(s) da busca ocultos pelos filtros</button>}
 </div>}
 {showFolha ? <section className="rounded-xl border border-slate-200 overflow-hidden"><div className="p-4"><h3 className="font-bold">Folha líquida por competência — PDF/Excel</h3><p className="text-xs text-slate-600">Valores da coluna Salário líquido; não representam baixas financeiras e não são somados novamente ao caixa. O período filtra a competência mensal.</p></div><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-100"><tr>{['Competência','Funcionário','Item do orçamento','Salário líquido','Ações'].map(h=><th key={h} className="p-3">{h}</th>)}</tr></thead><tbody>{folhaVisivel.map(r=><tr key={r.competencia+'|'+r.funcionario} className="border-t border-slate-100"><td className="p-3">{r.competencia.slice(5,7)}/{r.competencia.slice(0,4)}</td><td className="p-3">{r.funcionario}</td><td className="p-3">{r.natureza}</td><td className="p-3 font-semibold">{formatCurrency(Number(r.valor))}</td><td className="p-3"><button type="button" className={button} onClick={()=>{setFolhaErro('');setFolhaEdit({...r,valor:Number(r.valor).toFixed(2)});}}>Editar</button></td></tr>)}</tbody></table>{!folhaVisivel.length&&<p className="p-4 text-slate-500">Nenhum registro de folha neste filtro.</p>}</div></section> : <details open className="group overflow-hidden rounded-2xl border border-slate-200 shadow-sm">
   <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-3 font-semibold text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-600 [&::-webkit-details-marker]:hidden">
          <span>Tabela de movimentações financeiras</span>
          {!preview && <span className="ml-auto flex items-center gap-2 text-xs text-slate-500" aria-live="polite">
            {syncedAt && 'Conferido às '+syncedAt}
            <button type="button" disabled={busy||!!editing} className={button} onClick={e=>{e.preventDefault();e.stopPropagation();setError('');setSyncedAt('');if(!loaded)void refresh().catch(fail);else setSyncVersion(v=>v+1);}}>Atualizar dados</button>
          </span>}
          <span className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-blue-800 group-open:hidden">Expandir tabela</span>
          <span className="hidden rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-blue-800 group-open:inline-block">Recolher tabela</span>
        </summary>
   {!preview && <label className="flex flex-wrap items-center gap-2 px-4 pb-3 text-sm font-medium text-slate-700">
     Ordenar por
     <select className={button} value={nameOrder} onChange={e=>{setNameOrder(e.target.value);setPage(0)}}>
       <option value="">Ordem original</option>
       <option value="az">Contraparte de A a Z</option>
       <option value="za">Contraparte de Z a A</option>
     </select>
   </label>}
   <div className="max-h-[65vh] min-w-0 overflow-auto overscroll-x-contain border-t border-slate-200 bg-white focus-visible:outline-2 focus-visible:outline-blue-500" role="region" aria-label="Tabela de movimentações financeiras" tabIndex={0}>
      <table className={'w-full table-fixed border-separate border-spacing-0 text-sm '+(preview?'min-w-[1200px]':'min-w-[1660px]')}>
        <colgroup>
          <col style={{width:104}} />
          <col style={{width:220}} />
          <col style={{width:136}} />
          <col />
          <col style={{width:170}} />
          <col style={{width:115}} />
          <col style={{width:120}} />
          <col style={{width:64}} />
          {!preview && <><col style={{width:172}} /><col style={{width:96}} /><col style={{width:166}} /></>}
        </colgroup>
        <thead className="sticky top-0 z-20 bg-slate-100 text-xs text-slate-700">
          <tr>
           {[showTaxProvision?'Competência':'Data','Contraparte','Documento','Descrição / plano financeiro','Natureza','Crédito',showTaxProvision?'Valor provisionado':'Débito / valor em aberto','Linha',...(!preview ? ['Item do orçamento','Origem','Ações'] : [])].map((label,index)=>
             <th key={label} scope="col" className={'border-b border-slate-200 px-3 py-3.5 font-semibold leading-4 whitespace-normal '+(index>=5&&index<=7?'text-right':index===10?'text-center':'text-left')+(index===0?' lg:sticky lg:left-0 lg:z-30 lg:bg-slate-100':index===1?' lg:sticky lg:left-[104px] lg:z-30 lg:bg-slate-100 lg:border-r lg:border-slate-200':'')}>{label}</th>
           )}
         </tr>
       </thead>
       <tbody>
         {tableRows.length===0 && <tr><td colSpan={preview ? 8 : 11} className="px-4 py-10 text-center text-slate-600">{loaded ? 'Nenhuma movimentação encontrada.' : 'Carregando movimentações…'}</td></tr>}
         {tableRows.map((r,index)=>{
           const id=(r as FinancialRow & {id?:string}).id;
           const category=preview ? mapping[r.plano_financeiro] : natureOf(r);
           const manualId=(r as FinancialRow & {manualId?:string}).manualId;
           const {credito: displayCredit,debito}=display(r);
           const displayDebit=r.fpgValor ?? r.reservedAmount ?? r.pendingAmount ?? debito;
           const manualEntry=manualId ? obra.lancamentos.find(l=>l.id===manualId) : undefined;
           return <tr key={id ?? index} className="bg-white even:bg-slate-50 hover:bg-blue-50 [&>td]:border-b [&>td]:border-slate-200/70 [&>td]:px-3 [&>td]:py-3.5 [&>td]:align-middle [&>td]:leading-5">
             <td className="whitespace-nowrap tabular-nums text-slate-700 lg:sticky lg:left-0 lg:z-[2] lg:bg-inherit">{formatDateBR(r.data_baixa)}
              {!preview&&!r.fpgTipo&&<span className="block text-xs font-semibold">{isTaxProvision(r)?(r.reservedAmount===0?'Reserva liberada':'Reservado no caixa'):r.pendingAmount!=null?'Pendente':display(r).credito?'Recebido':'Pago'}</span>}
             </td>
             <td className="[overflow-wrap:anywhere] font-semibold text-slate-900 lg:sticky lg:left-[104px] lg:z-[2] lg:border-r lg:border-slate-200 lg:bg-inherit">{r.contraparte || '—'}</td>
             <td className="[overflow-wrap:anywhere] text-xs font-medium text-slate-600">{display(r).documento || '—'}</td>
             <td className="[overflow-wrap:anywhere] text-slate-700">{isAdvance(r)?ADVANCE:descricaoCurta(r)}</td>
             <td className="[overflow-wrap:anywhere]"><span className="inline-block max-w-full rounded-md bg-slate-100 px-2 py-1 text-xs font-medium leading-5 text-slate-700">{category || 'A classificar'}</span></td>
             <td className="whitespace-nowrap text-right tabular-nums">{displayCredit===0 ? <span className="text-slate-400" aria-label={formatCurrency(0)}>—</span> : <strong className="text-emerald-800">{formatCurrency(displayCredit)}</strong>}{isReturn(r,obraId) && <span className="block text-xs text-emerald-700">Estorno</span>}</td>
             <td className="whitespace-nowrap text-right tabular-nums"><strong className="text-slate-900">{isTaxProvision(r)?'—':formatCurrency(displayDebit)}</strong>{isTaxProvision(r)&&<span className="block text-xs text-slate-600">Reserva: {formatCurrency(displayDebit)} · sem saída de caixa</span>}</td>

             <td className="text-right text-xs tabular-nums text-slate-600">{r.fpgTipo&&!r.linha_origem?'—':id?.startsWith('manual:') ? '—' : r.linha_origem}</td>
             {!preview && <td className="[overflow-wrap:anywhere] text-sm text-slate-700">{budgetItemOf(r)}</td>}
             {!preview && <td className="text-xs font-semibold">{r.fpgTipo?(r.pagamentoFpg?'FPG / Manual':r.linha_origem?'FPG':'Ajuste FPG'):manualId ? (id?.startsWith('manual:')?'Manual':'Sienge / Manual') : 'Sienge'}</td>}
             {!preview && <td><div className="flex items-center justify-center gap-2 whitespace-nowrap">{r.fpgTipo?<button type="button" className="rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50" onClick={()=>{if(r.fpgTipo)setModo(r.fpgTipo)}}>Ver na FPG</button>:manualEntry ? <button type="button" aria-label="Editar lançamento" title="Editar lançamento" className="rounded-md border border-blue-200 bg-white px-2.5 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-50" onClick={()=>onEditEntry(manualEntry)}>Editar</button> : id && <button type="button" aria-label="Editar lançamento" title="Editar lançamento" className="rounded-md border border-blue-200 bg-white px-2.5 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50" disabled={busy} onClick={()=>{setError("");setEditing({id,category:natureOf(r),originalCategory:r.categoria_controladoria ?? '',description:r.descricao_controladoria ?? '',budgetItem:r.item_orcamento ?? '',documento:r.documento ?? '',plano:r.plano_financeiro ?? '',credito:Number(displayCredit).toFixed(2).replace('.',','),debito:Number(debito).toFixed(2).replace('.',','),linha:String(r.linha_origem ?? 0)});}}>Editar</button>}{!r.fpgTipo && (manualEntry ? !!onRemoveManual : !!id) && <button type="button" className="rounded-md border border-rose-200 bg-white px-2.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50" disabled={busy} onClick={()=>void removeMovement(r,manualEntry)}>Excluir</button>}</div></td>}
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
 </>}
 <details><summary className="font-semibold">Histórico de importações ({batches.length})</summary>{batches.map(b=><div key={b.id} className="flex justify-between gap-2 border-t p-2"><span>{b.nome_arquivo} — {b.quantidade_lancamentos} registros — {new Date(b.created_at).toLocaleString('pt-BR')}</span><button disabled={busy} className={button} onClick={()=>undo(b.id)}>Desfazer lote</button></div>)}</details>
 </section>;
}


type Advance={competencia:string;funcionario:string;natureza:string;valor:number;movimento_id:string|null};
function Advances({rows,loaded,obraId}:{rows:FinancialRow[];loaded:boolean;obraId:string}){
 const [data,setData]=useState<Advance[]|null>(null);
 const [error,setError]=useState('');
 const [search,setSearch]=useState('');
 const [valorBusca,setValorBusca]=useState('');
 const porValor=filtroDeValor(valorBusca);
 const [month,setMonth]=useState('');
 const [status,setStatus]=useState('');
 useEffect(()=>{
   let alive=true;
   (async()=>{
     const db=await planningClient();
     const result=await db.from('obra_adiantamentos_fpg').select('competencia,funcionario,natureza,valor,movimento_id').eq('obra_id',obraId).order('competencia').order('funcionario');
     if(result.error)throw result.error;
     if(alive)setData(result.data??[]);
   })().catch(e=>{if(alive)setError(e.message||String(e))});
   return ()=>{alive=false};
 },[obraId]);
 if(error)return <p role="alert">{error}</p>;
 if(!data||!loaded)return <p>Carregando adiantamentos…</p>;
 if(!data.length)return <p>Nenhum adiantamento disponível para este acesso.</p>;
 const map=new Map<string,FinancialRow>();
 for(const row of rows)map.set(String((row as FinancialRow & {id?:string}).id),row);
 const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 const list=data.map(a=>{
   const r=a.movimento_id?map.get(a.movimento_id):undefined;
   const cents=Math.round(Number(a.valor)*100);
   const delta=r?Math.round(Number(r.debito)*100)-cents:null;
   const state=delta===null?'Sem baixa vinculada':delta===0?'Valor igual':delta>0&&delta<100&&Number.isInteger(Number(r?.debito))?'Arredondamento possível':'Valor divergente';
   const fpg='FPG '+a.competencia.slice(2,7).replace('-','.');
   const values=[fpg,a.funcionario,a.natureza,cents/100,r?.documento??'',r?.data_baixa?.split('-').reverse().join('/')??'',r?.linha_origem??'',r?Number(r.debito):null,delta===null?null:delta/100,state];
   return {values,fpg,state,cents,delta};
 });
 const items=list.filter(i=>porValor(i.cents/100,i.values[7],i.values[8])&&(!month||month===i.fpg)&&(!status||status===i.state)&&normalize(i.values.join(' ')).includes(normalize(search)));
 const headers=['FPG','Funcionário','Mão de obra','Desconto','Documento','Baixa','Linha','Sienge','Sienge − FPG','Conferência'];
 const download=async()=>{
   const ExcelJS=(await import('exceljs')).default;
   const book=new ExcelJS.Workbook();
   const sheet=book.addWorksheet('Adiantamentos');
   sheet.addRow(headers).font={bold:true};
   items.forEach(i=>sheet.addRow(i.values));
   [15,42,26,16,22,16,12,16,18,32].forEach((w,j)=>sheet.getColumn(j+1).width=w);
   for(const j of [4,8,9])sheet.getColumn(j).numFmt='#,##0.00';
   const url=URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()]));
   const link=document.createElement('a');
   link.href=url;link.download='Adiantamentos-ANGLOGOLD.xlsx';link.click();
   setTimeout(()=>URL.revokeObjectURL(url),30000);
 };
 const pending=items.filter(i=>i.delta===null);
 const sum=(group:typeof items)=>formatCurrency(group.reduce((s,i)=>s+i.cents,0)/100);
 return <section className="space-y-3">
   <h3 className="font-bold">Adiantamento salarial · ANGLOGOLD (150) · Rubrica 901</h3>
   <p className="text-sm text-slate-600">Descontos positivos da folha. Correspondências sugeridas por nome, competência e valor igual ou arredondado para cima até o próximo real. A consulta não gera despesas.</p>
   <div className="flex flex-wrap gap-2">
     <CampoValor value={valorBusca} onChange={setValorBusca}/><input className={button} aria-label="Pesquisar adiantamentos" placeholder="Nome, documento ou linha" value={search} onChange={e=>setSearch(e.target.value)}/>
     <select className={button} aria-label="Competência" value={month} onChange={e=>setMonth(e.target.value)}><option value="">Todas as FPGs</option>{Array.from(new Set(list.map(i=>i.fpg))).map(m=><option key={m}>{m}</option>)}</select>
     <select className={button} aria-label="Conferência" value={status} onChange={e=>setStatus(e.target.value)}><option value="">Todas as situações</option>{Array.from(new Set(list.map(i=>i.state))).map(m=><option key={m}>{m}</option>)}</select>
     <button className={button} onClick={()=>{setSearch('');setValorBusca('');setMonth('');setStatus('')}}>Limpar filtros</button>
     <button className={button} disabled={!items.length} onClick={()=>download().catch(e=>window.alert(String(e)))}>Exportar Excel</button>
   </div>
   <div className="flex flex-wrap gap-5 rounded-xl bg-slate-50 p-4 font-semibold"><span>Folha ({items.length}) · {sum(items)}</span><span>CCH ({items.length-pending.length}) · {formatCurrency(items.reduce((s,i)=>i.delta===null?s:s+i.cents+i.delta,0)/100)}</span><span className="text-amber-800">Sem baixa vinculada ({pending.length}) · {sum(pending)}</span></div>
   <div className="overflow-auto max-h-[65vh]"><table className="w-full text-sm whitespace-nowrap"><thead className="sticky top-0 bg-slate-100"><tr>{headers.map(h=><th key={h} className="p-3 text-left">{h}</th>)}</tr></thead>
   <tbody>{items.map(i=><tr key={i.fpg+String(i.values[1])} className="border-b">{i.values.map((v,j)=><td key={j} className={j===9&&i.delta===null?'p-3 bg-amber-100':'p-3'}>{v==null||v===''?'—':[3,7,8].includes(j)?formatCurrency(Number(v)):v}</td>)}</tr>)}</tbody></table></div>
 </section>;
}

type EncargoFPG={caixa_ferias_id?:string|null;caixa_decimo_id?:string|null;pago_ferias?:number;pago_decimo?:number;quitacao_confirmada_em?:string|null;baixa:string|null;vinc_ferias:number;vinc_decimo:number;documento:string|null;origem:string|null;liquido:number|null;mes:string|null;inss:number|null;item_inss:string|null;linha_inss:number|null;total_inss_competencia:number|null;base_decimo:number|null;competencia:string;funcionario:string;natureza:string;ferias:number|null;decimo:number|null;item_ferias:string|null;item_decimo:string|null;linha_ferias:number|null;linha_decimo:number|null};
function saldoFpg(r:EncargoFPG,k:FpgKey){
 const original=Math.round(Number(r[k])*100);
 const linked=Math.round(Number(k==='ferias'?r.vinc_ferias:k==='decimo'?r.vinc_decimo:0)*100);
 const saldo=(original-linked)/100;
 return saldo;
}
function registroFpg(r:EncargoFPG,k:FpgKey){
 if(r[k]==null)return false;
 if(k==='inss'||r.competencia<'2025-09-01'||r.competencia>'2026-09-30')return true;
 return Number(k==='ferias'?r.linha_ferias:r.linha_decimo)>0;
}
function useAtualizacaoFpg(ativo:boolean){
 const [versao,setVersao]=useState(0);
 useEffect(()=>{
   if(!ativo)return;
   const atualizar=()=>setVersao(v=>v+1);
   window.addEventListener('online',atualizar);
   return ()=>{window.removeEventListener('online',atualizar)};
 },[ativo]);
 return versao;
}
function EncargosFPG({plano,budgetItems}:{plano:'ferias'|'decimo'|'inss';budgetItems:string[]}){
 const item=plano==='inss'?'item_inss':plano==='ferias'?'item_ferias':'item_decimo';
 const linha=plano==='inss'?'linha_inss':plano==='ferias'?'linha_ferias':'linha_decimo';
 const [edit,setEdit]=useState<EncargoFPG|null>(null);
 const [draft,setDraft]=useState('');
 const [saving,setSaving]=useState(false);
 const [filtro,setFiltro]=useState('');
 const [msg,setMsg]=useState('');
 async function salvar(r:EncargoFPG){
   setSaving(true);setMsg('');
   try{
     const db=await planningClient();
     let q=db.from('obra_encargos_fpg').update({[item]:draft||null}).eq('obra_id','obra-17b2805f').eq('competencia',r.competencia).eq('funcionario',r.funcionario);
     const result=await (r[item]==null?q.is(item,null):q.eq(item,r[item])).select('item_ferias,item_decimo,item_inss').single();
     if(result.error||!result.data)throw new Error('Não foi possível salvar. Verifique o acesso ou recarregue para conferir alterações recentes.');
     setData(old=>old?.map(x=>x===r?{...x,...result.data}:x)??null);
     setEdit(null);setMsg('Vínculo atualizado para '+r.funcionario+' • '+r.competencia.split('-').reverse().join('/'));
   }catch(e){setMsg((e as Error).message)}finally{setSaving(false)}
 }
 const [data,setData]=useState<EncargoFPG[]|null>(null);
 const [erro,setErro]=useState('');
 const [mes,setMes]=useState('');
 const revisao=useAtualizacaoFpg(!edit&&!saving);
 const [tipo,setTipo]=useState('');
 const [nome,setNome]=useState('');
 const [valorBusca,setValorBusca]=useState('');
 const porValor=filtroDeValor(valorBusca);
 useEffect(()=>{
   let active=true;
   setErro('');
   (async()=>{
     const db=await planningClient();
     const r=await db.from('obra_provisoes_conciliadas').select('caixa_ferias_id,caixa_decimo_id,pago_ferias,pago_decimo,quitacao_confirmada_em,baixa,vinc_ferias,vinc_decimo,documento,origem,liquido,mes,competencia,funcionario,natureza,ferias,decimo,item_ferias,item_decimo,item_inss,linha_ferias,linha_decimo,inss,linha_inss,total_inss_competencia,base_decimo').eq('obra_id','obra-17b2805f').order('competencia').order('funcionario');
     if(r.error)throw r.error;
     if(active){const fresh=((r.data??[]) as EncargoFPG[]).filter(row=>registroFpg(row,plano));setData(previous=>JSON.stringify(previous)===JSON.stringify(fresh)?previous:fresh);}
   })().catch(e=>{if(active)setErro(e.message||String(e))});
   return ()=>{active=false};
 },[revisao,plano]);
 if(erro)return <p role="alert">{erro}</p>;
 if(!data)return <p>Carregando encargos…</p>;
 if(!data.length)return <p>Nenhum registro disponível para este acesso.</p>;
 const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const itens=Array.from(new Set([...budgetItems,...data.map(r=>r[item]||"").filter(Boolean)]));
 const list=data.filter(r=>porValor(r[plano])&&(!filtro||(r[item]||"A classificar")===filtro)&&(!mes||r.competencia===mes)&&(!tipo||r.natureza===tipo)&&norm(r.funcionario).includes(norm(nome.trim())));
 const centro='9 — ANGLOGOLD (150)';
 const labels=planosFpg;
 const linhas=list.map(r=>({r,k:plano,valor:Number(r[plano]??0),saldo:saldoFpg(r,plano)}));
 const totalProvisao=(natureza?:string)=>linhas.reduce((s,{r,valor})=>s+(!natureza||r.natureza===natureza?Math.round(valor*100):0),0)/100;
 const total=totalProvisao();



 const resumo=[
   [plano==='inss'?'INSS patronal':plano==='ferias'?'Férias + 1/3 na FPG':'13º salário na FPG',formatCurrency(total)],
   
   ['Mão de Obra Direta',formatCurrency(totalProvisao('Mão de Obra Direta'))],
   ['Mão de Obra Indireta',formatCurrency(totalProvisao('Mão de Obra Indireta'))],




 ] as const;
 const origem=(_r:EncargoFPG)=>'Folha de pagamento';
 const documento=(r:EncargoFPG)=>'FPG '+r.competencia.slice(2,7).replace('-','.');
 const headers=['Data','Contraparte','Documento','Descrição / plano financeiro','Natureza','Crédito','Débito','Linha','Item do orçamento','Origem','Centro de custo'];
 async function exportar(){
   const ExcelJS=(await import('exceljs')).default;
   const book=new ExcelJS.Workbook();
   const sheet=book.addWorksheet(plano==='inss'?'INSS':plano==='ferias'?'Férias':'13º salário',{views:[{state:'frozen',ySplit:1}]});
   if(plano==='inss'){
     sheet.columns=[{header:'FPG',width:15},{header:'NOME',width:44},{header:'MÃO DE OBRA',width:20},{header:'INSS PATRONAL',width:22}];
     for(const {r,valor} of linhas)sheet.addRow([r.competencia.slice(2,7).replace('-','.'),r.funcionario,r.natureza==='Mão de Obra Direta'?'Direta':r.natureza==='Mão de Obra Indireta'?'Indireta':r.natureza,valor]);
     sheet.autoFilter='A1:D'+sheet.rowCount;
     sheet.getColumn(4).numFmt='"R$" #,##0.00';
     sheet.addRow(['TOTAL',null,null,{formula:'SUBTOTAL(109,D2:D'+sheet.rowCount+')',result:total}]).font={bold:true};
     sheet.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};
     sheet.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF1E293B'}};
   }else{
     sheet.columns=headers.map((header,i)=>({header,width:[16,44,17,39,26,17,19,11,40,23,29][i]}));
     sheet.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};
     sheet.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF1E293B'}};
     for(const {r,valor} of linhas)sheet.addRow([new Date(r.competencia+'T00:00:00Z'),r.funcionario,documento(r),labels[plano],r.natureza,0,valor,r[linha],r[item]||"A classificar",origem(r),centro]);
     sheet.autoFilter='A1:K'+sheet.rowCount;
     sheet.getColumn(1).numFmt='dd/mm/yyyy';
     sheet.getColumn(6).numFmt='"R$" #,##0.00';
     sheet.getColumn(7).numFmt='"R$" #,##0.00';
     sheet.addRow(['Total',null,null,null,null,0,{formula:'SUBTOTAL(109,G2:G'+sheet.rowCount+')',result:total}]).font={bold:true};
   }
   const link=document.createElement('a');
   link.href=URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
   link.download='AngloGold-'+plano+'.xlsx';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),10000);
 }
 return <section className="space-y-3">
 {plano!=='inss'&&<p className="text-sm text-slate-600">Competência da folha • Débito original da FPG, inclusive nas parcelas já baixadas. {labels[plano]}</p>}
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" aria-live="polite">
 {resumo.map(([titulo,valor])=><div key={titulo} className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
   <p className="text-sm text-slate-500">{titulo}</p>
   <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">{valor}</p>
 </div>)}
 </div>
 <div className="flex flex-wrap gap-2">
 <CampoValor value={valorBusca} onChange={setValorBusca}/><input className={button} placeholder="Buscar funcionário" aria-label="Funcionário" value={nome} onChange={e=>setNome(e.target.value)}/>
 <select className={button} aria-label="Competência" value={mes} onChange={e=>setMes(e.target.value)}><option value="">Todos os meses</option>{Array.from(new Set(data.map(r=>r.competencia))).map(d=><option key={d} value={d}>{d.slice(5,7)}/{d.slice(0,4)}</option>)}</select>
 <select className={button} aria-label="Mão de obra" value={tipo} onChange={e=>setTipo(e.target.value)}><option value="">Toda mão de obra</option><option>Mão de Obra Direta</option><option>Mão de Obra Indireta</option></select>
 <select className={button} aria-label="Filtrar item do orçamento" value={filtro} onChange={e=>setFiltro(e.target.value)}><option value="">Todos os itens do orçamento</option><option>A classificar</option>{itens.filter(x=>x!=='A classificar').map(x=><option key={x}>{x}</option>)}</select>
 <button className={button} disabled={!linhas.length} onClick={()=>void exportar().catch(e=>window.alert(String(e)))}>Exportar Excel</button>
 </div>
 {msg&&<p role="status" className="text-sm font-semibold">{msg}</p>}

 {plano!=='inss'&&<p className="text-xs text-slate-600">{plano==='decimo'?'Seção 4 • Provisão de 13º salário':'Seção 3 • Férias com 1/3 constitucional'} — a coluna Linha indica a posição na aba FPG de origem.</p>}
 {plano==='inss'?<div className="max-h-[65vh] overflow-auto"><table className="w-full whitespace-nowrap text-sm text-left">
 <thead className="sticky top-0 z-10 bg-slate-800 text-white"><tr><th className="p-3">FPG</th><th className="p-3">NOME</th><th className="p-3">MÃO DE OBRA</th><th className="p-3 text-right">INSS PATRONAL</th></tr></thead>
 <tbody>{linhas.map(({r,valor})=><tr className="border-b even:bg-slate-50" key={r.competencia+r.funcionario}><td className="p-3">{r.competencia.slice(2,7).replace('-','.')}</td><td className="p-3">{r.funcionario}</td><td className="p-3">{r.natureza==='Mão de Obra Direta'?'Direta':r.natureza==='Mão de Obra Indireta'?'Indireta':r.natureza}</td><td className="p-3 text-right font-semibold tabular-nums">{valor===0?'—':formatCurrency(valor)}</td></tr>)}</tbody>
 <tfoot className="sticky bottom-0 bg-blue-50 font-bold"><tr><td colSpan={3} className="p-3">TOTAL</td><td className="p-3 text-right">{formatCurrency(total)}</td></tr></tfoot>
 </table></div>:<div className="max-h-[65vh] overflow-auto"><table className="w-full whitespace-nowrap text-sm text-left">
 <thead className="sticky top-0 z-10 bg-slate-800 text-white"><tr>{[...headers,'Ações'].map((s,i)=><th key={s} className={[5,6,7].includes(i)?'p-3 text-right':'p-3'}>{s}</th>)}</tr></thead>
 <tbody>{linhas.map(({r,k,valor})=><tr className="border-b even:bg-slate-50" key={r.competencia+r.funcionario+k}>
 <td className="p-3">{r.competencia.split('-').reverse().join('/')}</td><td className="p-3">{r.funcionario}</td><td className="p-3">{documento(r)}</td><td className="p-3">{labels[k]}</td><td className="p-3">{r.natureza}</td>
 <td className="p-3 text-right">{formatCurrency(0)}</td><td className="p-3 text-right font-semibold tabular-nums">{formatCurrency(valor)}</td><td className="p-3 text-right">{r[linha]??'—'}</td>
 <td className="p-3">{edit===r?<select aria-label="Item do orçamento" className={button+' max-w-xs'} value={draft} disabled={saving} onChange={e=>setDraft(e.target.value)}><option value="">A classificar</option>{itens.filter(x=>x!=='A classificar').map(x=><option key={x}>{x}</option>)}</select>:r[item]||'A classificar'}</td>
 <td className="p-3">{origem(r)}</td><td className="p-3">{centro}</td>
 <td className="p-3">{edit===r?<div className="flex gap-2"><button className={button} disabled={saving} onClick={()=>void salvar(r)}>{saving?'Salvando…':'Salvar'}</button><button className={button} disabled={saving} onClick={()=>setEdit(null)}>Cancelar</button></div>:<button className={button} disabled={saving} onClick={()=>{setMsg('');setDraft(r[item]||'');setEdit(r)}}>{r[item]?'Editar vínculo':'Vincular'}</button>}</td>
 </tr>)}</tbody>
 <tfoot className="sticky bottom-0 bg-blue-50 font-bold"><tr><td colSpan={5} className="p-3">Total • {linhas.length} registros</td><td className="p-3 text-right">{formatCurrency(0)}</td><td className="p-3 text-right">{formatCurrency(total)}</td><td colSpan={5}/></tr></tfoot>
 </table></div>}</section>;
}


function ReservePanel({obra,onEdit,onRemove}:{obra:Obra;onEdit:(entry:Lancamento)=>void;onRemove?:(id:string)=>Promise<void>}){
 const [month,setMonth]=useState(''); const [nature,setNature]=useState(''); const [busy,setBusy]=useState(false); const [error,setError]=useState('');
 const all=obra.lancamentos.filter(isTaxProvisionEntry).sort((a,b)=>(a.competenceDate||a.date).localeCompare(b.competenceDate||b.date)||(a.costCategory||'').localeCompare(b.costCategory||''));
 const visible=all.filter(r=>(!month||(r.competenceDate||r.date).slice(0,7)===month)&&(!nature||r.costCategory===nature));
 const sum=(list:Lancamento[])=>list.reduce((t,r)=>{const a=reserveAmounts(r);return {total:t.total+a.total,vacation:t.vacation+a.vacation,bonus:t.bonus+a.bonus,unclassified:t.unclassified+a.unclassified,released:t.released+a.released,remaining:t.remaining+a.remaining};},{total:0,vacation:0,bonus:0,unclassified:0,released:0,remaining:0});
 const totals=sum(visible), grand=sum(all); const fmt=(c:number)=>formatCurrency(c/100);
 return <div className="space-y-4"><div className="rounded-xl border border-blue-200 bg-blue-50 p-4"><h3 className="font-bold text-blue-900">Provisionamento de encargos</h3><p className="text-sm text-slate-700">Histórico de todas as competências da obra. Reservas não são despesas, contas a pagar ou baixas bancárias. A liberação exige conciliação documentada; não registra pagamento.</p><p className="mt-2 font-semibold">Saldo total reservado na obra: {fmt(grand.remaining)}</p></div>
 <div className="flex flex-wrap gap-3"><label className="grid gap-1 text-sm">Competência<select className={button} value={month} onChange={e=>setMonth(e.target.value)}><option value="">Todas</option>{[...new Set(all.map(r=>(r.competenceDate||r.date).slice(0,7)))].map(m=><option key={m} value={m}>{m.slice(5)}/{m.slice(0,4)}</option>)}</select></label><label className="grid gap-1 text-sm">Mão de obra<select className={button} value={nature} onChange={e=>setNature(e.target.value)}><option value="">Todas</option>{[...new Set(all.map(r=>r.costCategory||''))].filter(Boolean).map(n=><option key={n}>{n}</option>)}</select></label><button className={button+' self-end'} onClick={()=>{setMonth('');setNature('')}}>Limpar filtros</button></div>
 <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[['Total provisionado',totals.total],['Encargos de férias reservados',totals.vacation],['Encargos de 13º reservados',totals.bonus],['Saldo reservado',totals.remaining],['Reservas liberadas',totals.released],['Saldo MOD',sum(visible.filter(r=>r.costCategory==='Mão de Obra Direta')).remaining],['Saldo MOI',sum(visible.filter(r=>r.costCategory==='Mão de Obra Indireta')).remaining],...(totals.unclassified?[['Sem discriminação',totals.unclassified]]:[])].map(([label,value])=><div key={String(label)} className="rounded-lg border p-3"><p className="text-xs text-slate-600">{label}</p><strong className="text-lg tabular-nums">{fmt(Number(value))}</strong></div>)}</div>
 {error&&<p role="alert" className="text-red-700">{error}</p>}
 <div className="overflow-auto rounded-lg border"><table className="w-full text-sm"><thead className="bg-slate-100"><tr>{['Competência','Natureza / FPG','Encargos férias (original)','Encargos 13º (original)','Total original','Liberado','Reservado no caixa','Situação / ações'].map(v=><th key={v} className="px-3 py-3 text-left">{v}</th>)}</tr></thead><tbody>{visible.map(r=>{const a=reserveAmounts(r);const d=r.reserveBreakdown;return <tr key={r.id} className="border-t even:bg-slate-50"><td className="p-3 whitespace-nowrap">{formatDateBR(r.competenceDate||r.date)}</td><td className="p-3">{r.costCategory}<span className="block text-xs text-slate-500">{r.documentNumber}</span></td><td className="p-3 text-right whitespace-nowrap">{d?fmt(d.vacationCents):'—'}</td><td className="p-3 text-right whitespace-nowrap">{d?fmt(d.bonusCents):'—'}</td><td className="p-3 text-right whitespace-nowrap">{fmt(a.total)}</td><td className="p-3 text-right">{fmt(a.released)}{d?.vacationReleasedOn&&<small className="block">Férias: {formatDateBR(d.vacationReleasedOn)} · {d.vacationReference}</small>}{d?.bonusReleasedOn&&<small className="block">13º: {formatDateBR(d.bonusReleasedOn)} · {d.bonusReference}</small>}</td><td className="p-3 text-right font-bold whitespace-nowrap">{fmt(a.remaining)}</td><td className="p-3"><span className="block text-xs font-semibold">{a.remaining?'Reservado no caixa':'Reserva liberada'}</span><div className="flex gap-2 mt-1"><button className={button} disabled={busy} onClick={()=>onEdit(r)}>Editar / liberar</button>{onRemove&&<button className={button+' text-rose-700'} disabled={busy} onClick={async()=>{if(!window.confirm('Excluir este provisionamento? O histórico de auditoria registrará a exclusão.'))return;setBusy(true);setError('');try{await onRemove(r.id);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}>Excluir</button>}</div></td></tr>})}{!visible.length&&<tr><td colSpan={8} className="p-6 text-center">Nenhum provisionamento neste filtro.</td></tr>}</tbody></table></div><p className="text-xs text-slate-600">Para registros históricos do SV05: discriminação proporcional às férias e ao 13º das FPGs de 09/2025 a 09/2026, à taxa gerencial de 35,3%; arredondamento em centavos preserva cada lançamento. Não comprova pagamento. Para cadastrar, use Novo lançamento e selecione Reservado no caixa — encargos.</p></div>;
}
