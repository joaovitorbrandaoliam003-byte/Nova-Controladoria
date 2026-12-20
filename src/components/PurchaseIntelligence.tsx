import {useEffect,useId,useMemo,useRef,useState} from 'react';
import {Search, Target, ShoppingCart, X} from 'lucide-react';
import type {CentroCusto,Lancamento} from '../types/construction';
import type {CashRow} from '../utils/cashProjection';
import {buildPurchaseIntelligence,normalizePurchase,type PurchaseMovement} from '../utils/purchaseIntelligence';
import {formatCurrency,formatDateBR} from '../utils/finance';

const money=(n:number)=>formatCurrency(n/100);
const pct=(n:number)=>n.toLocaleString('pt-BR',{maximumFractionDigits:1})+'%';
const qty=(n:number)=>n.toLocaleString('pt-BR',{maximumFractionDigits:3});
const unitMoney=(n:number)=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL',minimumFractionDigits:2,maximumFractionDigits:4});
const month=(value:string)=>value.slice(5,7)+'/'+value.slice(0,4);
const cell='px-4 py-3 whitespace-normal text-sm';
const number='px-4 py-3 text-right whitespace-nowrap tabular-nums text-sm';
const header='px-4 py-3 text-left text-xs font-semibold text-slate-600';
const rightHeader='px-4 py-3 text-right whitespace-nowrap text-xs font-semibold text-slate-600';
const button='rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50';
const table='w-full min-w-[950px] text-left';

export function PurchaseIntelligence({entries,imported,centers,onViewCategory}:{
  entries:readonly Lancamento[];imported:readonly CashRow[];centers:readonly CentroCusto[];onViewCategory:(category:string)=>void;
}) {
 const [tab,setTab]=useState<'suppliers'|'price'|'monthly'>('suppliers');
 const [nature,setNature]=useState('');
 const [from,setFrom]=useState(''),[to,setTo]=useState('');
 const [search,setSearch]=useState('');
 const [order,setOrder]=useState<'spend'|'gap'|'concentration'>('spend');
 const [selected,setSelected]=useState('');
 const [selectedSupplier,setSelectedSupplier]=useState('');
 const [allEvidence,setAllEvidence]=useState(false);
 const detailRef=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(selected)detailRef.current?.scrollIntoView({behavior:'smooth',block:'start'});},[selected,tab]);
 const report=useMemo(()=>buildPurchaseIntelligence(entries,imported,centers,from&&to&&from>to?to:from,from&&to&&from>to?from:to),[entries,imported,centers,from,to]);
 const matches=(text:string,category:string)=> (!nature||category===nature)&&normalizePurchase(text).includes(normalizePurchase(search));
 const groups=report.groups.filter(g=>matches([g.category,g.plan,...g.suppliers.map(s=>s.name)].join(' '),g.category));
 if(order==='gap') groups.sort((a,b)=>(b.spread??-1)-(a.spread??-1)||b.cents-a.cents);
 if(order==='concentration') groups.sort((a,b)=>(b.topShare??0)-(a.topShare??0)||b.cents-a.cents);
 const units=report.units.filter(g=>matches([g.category,g.item,...g.suppliers.map(s=>s.name)].join(' '),g.category));
 const recurring=report.recurring.filter(g=>matches([g.category,g.item,g.supplier].join(' '),g.category));
 const selectedGroup=groups.find(g=>g.id===selected);
 const supplierEvidence=selectedGroup?.suppliers.find(s=>s.name===selectedSupplier);
 const selectedUnit=units.find(g=>g.id===selected);
 const selectedRecurring=recurring.find(g=>g.id===selected);
 const competitive=groups.filter(g=>g.low&&g.high).length;
 const clear=()=>{setSelected('');setSelectedSupplier('');setAllEvidence(false);};
 const select=(id:string)=>{setSelected(prev=>prev===id?'':id);setSelectedSupplier('');setAllEvidence(false);};
 const changeTab=(value:typeof tab)=>{setTab(value);clear();};
 return <section className="surface-card min-w-0 overflow-hidden" aria-label="Compras e negociação">
  <div className="p-5 sm:p-6">
   <div className="flex flex-wrap items-start justify-between gap-4">
    <div><div className="flex items-center gap-2"><ShoppingCart className="h-5 w-5 text-blue-700"/><h3 className="text-xl font-bold text-slate-900">Compras e negociação</h3></div>
    <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-600">Identifique os grupos de compra de maior impacto, compare fornecedores e investigue diferenças antes de negociar.</p></div>
    <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700">Base conciliada · leitura</span>
   </div>
   <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
    <Summary label="Despesas externas analisáveis" value={money(report.externalCents)} note={report.eligibleCount+' lançamentos positivos no centro e período'}/>
    <Summary label="Grupos com comparação" value={String(competitive)} note="2 ou mais fornecedores com amostra"/>
    <Summary label="Itens com preços comparáveis" value={String(units.length)} note={report.unitCount+' registros com quantidade e unidade válidas'}/>
    <Summary label="Locações recorrentes" value={String(recurring.length)} note="Histórico de valores mensais"/>
   </div>
   <div className="mt-5 flex flex-wrap items-end gap-3">
    <label className="flex min-w-[180px] flex-1 flex-col gap-1.5 text-sm font-semibold text-slate-700">Natureza
     <select value={nature} onChange={e=>{setNature(e.target.value);clear();}} className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal"><option value="">Todas as naturezas</option>{report.categories.map(c=><option key={c}>{c}</option>)}</select>
    </label>
    <label className="flex min-w-[230px] flex-1 flex-col gap-1.5 text-sm font-semibold text-slate-700">Fornecedor ou item
     <span className="flex h-10 items-center gap-2 rounded-lg border border-slate-300 px-3"><Search className="h-4 w-4 text-slate-400"/><input value={search} onChange={e=>{setSearch(e.target.value);clear();}} className="w-full min-w-0 text-sm font-normal outline-none" placeholder="Buscar fornecedor, plano ou item"/></span>
    </label>
    <label className="flex flex-col gap-1.5 text-sm font-semibold text-slate-700">De<input type="date" value={from} onChange={e=>{setFrom(e.target.value);clear();}} className="h-10 rounded-lg border border-slate-300 px-3 text-sm font-normal"/></label>
    <label className="flex flex-col gap-1.5 text-sm font-semibold text-slate-700">Até<input type="date" value={to} onChange={e=>{setTo(e.target.value);clear();}} className="h-10 rounded-lg border border-slate-300 px-3 text-sm font-normal"/></label>
    {(nature||search||from||to)&&<button type="button" className={button+' h-10'} onClick={()=>{setNature('');setSearch('');setFrom('');setTo('');clear();}}>Limpar</button>}
   </div>
   <p className="mt-2 text-xs text-slate-500">{from&&to&&from>to?'Datas invertidas; considerando o intervalo em ordem cronológica. ':'Período por data registrada. ' }Estornos reduzem o gasto líquido; não participam da mediana de valores positivos.</p>
  </div>
  <div className="flex flex-wrap gap-2 border-y border-slate-200 bg-slate-50 px-5 py-3 sm:px-6" role="group" aria-label="Tipo de análise">
   {([['suppliers','Fornecedores e valores'],['price','Preço unitário'],['monthly','Locações e recorrências']] as const).map(([value,label])=><button type="button" key={value} aria-pressed={tab===value} onClick={()=>changeTab(value)} className={'rounded-lg px-4 py-2.5 text-sm font-semibold transition '+(tab===value?'bg-blue-700 text-white shadow-sm':'text-slate-700 hover:bg-white')}>{label}</button>)}
  </div>
  <div className="space-y-5 p-5 sm:p-6">
  {tab==='suppliers'&&<>
   <div className="flex flex-wrap items-start justify-between gap-4">
    <div><h4 className="text-lg font-bold text-slate-900">Onde concentrar as negociações</h4><p className="mt-1 text-sm leading-relaxed text-slate-600 max-w-3xl">Compare contrapartes dentro da mesma natureza e plano financeiro. A mediana é o valor típico de um lançamento positivo, <strong>não o preço unitário</strong>. Diferenças podem refletir volumes, escopo ou parcelamento.</p></div>
    <label className="text-sm font-semibold text-slate-700">Ordenar por <select value={order} onChange={e=>setOrder(e.target.value as typeof order)} className="ml-2 rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal"><option value="spend">Maior gasto</option><option value="gap">Maior diferença típica</option><option value="concentration">Maior concentração</option></select></label>
   </div>
   {groups.length>0&&<div className="grid gap-3 lg:grid-cols-3">
      {[...groups].filter(g=>g.cents>0).sort((a,b)=>b.cents-a.cents).slice(0,3).map(g=><button key={g.id} type="button" onClick={()=>select(g.id)} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-left transition hover:border-blue-300 hover:bg-blue-50">
        <p className="text-xs font-semibold text-blue-700">{g.suppliers.length===1?'Cotar alternativa':(g.topShare??0)>=60?'Revisar concentração':'Revisar negociação'}</p>
        <p className="mt-2 text-base font-bold leading-snug text-slate-900">{g.plan}</p>
        <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">{money(g.cents)}</p>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">Maior contraparte: {g.suppliers[0]?.name??'—'} {g.topShare!==null?'· '+pct(g.topShare)+' da soma líquida positiva':''}.</p>
        <p className="mt-3 text-sm font-semibold text-blue-700">Investigar fornecedores →</p>
      </button>)}
    </div>}
   <div className="max-h-[36rem] overflow-auto rounded-xl border border-slate-200"><table className={table}>
    <thead className="sticky top-0 z-10 bg-slate-50"><tr><th className={header}>Natureza / grupo de compra</th><th className={rightHeader}>Gasto líquido</th><th className={rightHeader}>Fornecedores</th><th className={header}>Menor mediana</th><th className={header}>Maior mediana</th><th className={rightHeader}>Diferença</th><th className={header}>Ação</th></tr></thead>
    <tbody className="divide-y divide-slate-100">{groups.map(g=><tr key={g.id} className={selected===g.id?'bg-blue-50':'hover:bg-slate-50'}>
      <td className={cell+' min-w-[210px]'}><div className="font-semibold text-slate-900">{g.plan}</div><div className="mt-1 text-xs text-slate-500">{g.category} · {g.count} registros positivos</div></td>
      <td className={number+' font-bold text-slate-900'}>{money(g.cents)}</td><td className={number}>{g.suppliers.length}<div className="mt-1 text-xs text-slate-500">{g.topShare!==null?pct(g.topShare)+' no maior':'—'}</div></td>
      <td className={cell+' min-w-[160px]'}>{g.low?<><span className="font-bold text-emerald-700">{money(g.low.medianCents)}</span><p className="mt-1 text-xs text-slate-600 break-words">{g.low.name} · {g.low.count} reg.</p></>:<span className="text-xs text-slate-500">Amostra insuficiente</span>}</td>
      <td className={cell+' min-w-[160px]'}>{g.high?<><span className="font-bold text-amber-800">{money(g.high.medianCents)}</span><p className="mt-1 text-xs text-slate-600 break-words">{g.high.name} · {g.high.count} reg.</p></>:<span className="text-slate-400">—</span>}</td>
      <td className={number+' font-semibold text-amber-800'}>{g.spread===null?'—':'+'+pct(g.spread)}</td>
      <td className={cell}><button type="button" aria-expanded={selected===g.id} onClick={()=>select(g.id)} className={button+' whitespace-nowrap'}>{selected===g.id?'Fechar':'Comparar'}</button></td>
    </tr>)}{!groups.length&&<tr><td colSpan={7} className="p-8 text-center text-sm text-slate-500">Nenhum grupo de compra com fornecedor externo no filtro.</td></tr>}</tbody>
   </table></div>
   {selectedGroup&&<div ref={detailRef} className="scroll-mt-24 rounded-xl border border-blue-200 bg-blue-50/40 p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h5 className="text-base font-bold text-slate-900">{selectedGroup.plan}</h5><p className="mt-1 text-sm text-slate-600">{selectedGroup.category} · {selectedGroup.suppliers.length} contrapartes · {money(selectedGroup.cents)} líquido</p></div><button className={button} onClick={()=>onViewCategory(selectedGroup.category)} type="button">Ver movimentações da natureza</button></div>
    <div className="mt-4 rounded-lg border border-slate-200 bg-white p-3 text-sm leading-relaxed text-slate-700"><Target className="mr-1 inline h-4 w-4 text-blue-700"/><strong>Próxima ação:</strong> {selectedGroup.suppliers.length===1?'Solicitar cotação alternativa para avaliar dependência de fornecedor.':selectedGroup.low&&selectedGroup.high?'Solicitar as NFs/medições de '+selectedGroup.high.name+' e '+selectedGroup.low.name+'; comparar especificação, quantidade, prazo, frete e condições antes de negociar.':'Reunir mais compras comparáveis e solicitar cotações com a mesma especificação.'}</div>
    <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200 bg-white"><table className="w-full min-w-[760px]"><thead className="bg-slate-50"><tr><th className={header}>Contraparte</th><th className={rightHeader}>Gasto líquido</th><th className={rightHeader}>Mov. positivas</th><th className={rightHeader}>Menor valor</th><th className={rightHeader}>Mediana</th><th className={rightHeader}>Maior valor</th><th className={header}>Evidências</th></tr></thead><tbody className="divide-y divide-slate-100">
      {selectedGroup.suppliers.map(s=><tr key={s.name} className={selectedSupplier===s.name?'bg-blue-50':''}><td className={cell+' font-medium text-slate-900'}>{s.name}</td><td className={number}>{money(s.cents)}</td><td className={number}>{s.count}</td><td className={number}>{s.count?money(s.minCents):'—'}</td><td className={number+' font-semibold'}>{s.count?money(s.medianCents):'—'}</td><td className={number}>{s.count?money(s.maxCents):'—'}</td><td className={cell}><button type="button" className={button+' whitespace-nowrap'} aria-haspopup="dialog" aria-label={'Ver registros de '+s.name} onClick={()=>setSelectedSupplier(s.name)}>Ver registros</button></td></tr>)}
    </tbody></table></div>
    <Evidence movements={selectedGroup.suppliers.flatMap(s=>s.movements)} title="Lançamentos do grupo" all={allEvidence} onToggle={()=>setAllEvidence(v=>!v)}/>
    {supplierEvidence&&<SupplierRecordsDialog key={supplierEvidence.name} supplier={supplierEvidence.name} group={selectedGroup.plan} nature={selectedGroup.category} movements={supplierEvidence.movements} onDismiss={()=>setSelectedSupplier('')}/>}
   </div>}
   <p className="text-xs leading-relaxed text-slate-500">A comparação de valores exclui folha, impostos, repasses internos identificados, apropriações sem confirmação e contrapartes não informadas. Internos identificados: {money(report.excludedInternalCents)}. Referências gerenciais: {money(report.excludedReferenceCents)}. Sem contraparte: {money(report.missingSupplierCents)}. Nenhuma exclusão altera o custo da obra.</p>
  </>}
  {tab==='price'&&<>
   <div><h4 className="text-lg font-bold text-slate-900">Onde o preço unitário é menor ou maior</h4><p className="mt-1 text-sm text-slate-600">Somente registros com descrição correspondente, quantidade, unidade e preço coerentes, em pelo menos dois fornecedores. Comparação pelo preço médio ponderado no período.</p></div>
   {!units.length?<div className="rounded-xl border border-amber-200 bg-amber-50 p-5"><h5 className="font-semibold text-amber-900">Os dados ainda não permitem afirmar quem vende mais barato.</h5><p className="mt-2 text-sm leading-relaxed text-amber-900">A base financeira pode registrar o total da nota ou da parcela, e lançamentos com “1 un” genérico não comprovam a quantidade real. Para comparar preços de compra, é necessário registrar os itens das NFs com especificação, unidade, quantidade e valor unitário. Use a aba Fornecedores e valores para identificar as prioridades enquanto isso.</p><button type="button" onClick={()=>changeTab('suppliers')} className="mt-3 rounded-lg bg-amber-900 px-3 py-2 text-sm font-semibold text-white">Ver fornecedores e valores</button></div>:<>
    <div className="overflow-x-auto rounded-lg border border-slate-200"><table className={table}><thead className="bg-slate-50"><tr><th className={header}>Item / unidade</th><th className={header}>Menor preço médio</th><th className={header}>Maior preço médio</th><th className={rightHeader}>Diferença</th><th className={rightHeader}>Cenário de economia*</th><th className={header}>Detalhar</th></tr></thead><tbody className="divide-y divide-slate-100">
     {units.map(g=><tr key={g.id} className={selected===g.id?'bg-blue-50':'hover:bg-slate-50'}><td className={cell+' min-w-[200px] font-semibold'}>{g.item}<span className="block text-xs font-normal text-slate-500">{g.category} · {g.unit}</span></td><td className={cell+' text-emerald-700'}><b>{unitMoney(g.low.unitCents)}</b><span className="block text-xs text-slate-600">{g.low.name}</span></td><td className={cell+' text-rose-700'}><b>{unitMoney(g.high.unitCents)}</b><span className="block text-xs text-slate-600">{g.high.name}</span></td><td className={number}>+{pct(g.spread)}</td><td className={number+' font-bold text-emerald-700'}>{money(g.scenarioCents)}</td><td className={cell}><button className={button} type="button" onClick={()=>select(g.id)}>{selected===g.id?'Fechar':'Ver compras'}</button></td></tr>)}
    </tbody></table></div>
    {selectedUnit&&<div ref={detailRef} className="scroll-mt-24 rounded-xl border border-blue-200 p-4"><h5 className="font-bold">{selectedUnit.item}</h5><div className="mt-3 overflow-x-auto"><table className="w-full min-w-[580px]"><thead className="bg-slate-50"><tr><th className={header}>Fornecedor</th><th className={rightHeader}>Quantidade</th><th className={rightHeader}>Total</th><th className={rightHeader}>Preço médio</th><th className={rightHeader}>Registros</th></tr></thead><tbody className="divide-y divide-slate-100">{selectedUnit.suppliers.map(s=><tr key={s.name}><td className={cell}>{s.name}</td><td className={number}>{qty(s.quantity)} {selectedUnit.unit}</td><td className={number}>{money(s.cents)}</td><td className={number}>{unitMoney(s.unitCents)}</td><td className={number}>{s.count}</td></tr>)}</tbody></table></div><Evidence title="Compras comparadas" movements={selectedUnit.suppliers.flatMap(s=>s.movements)} all={allEvidence} onToggle={()=>setAllEvidence(v=>!v)}/></div>}
    <p className="text-xs text-slate-500">* Cenário hipotético: mesmas quantidades ao menor preço médio observado no filtro. Não é economia realizada nem garantia de condições equivalentes; confira qualidade, tributação, frete e datas.</p>
   </>}
  </>}
  {tab==='monthly'&&<>
    <div><h4 className="text-lg font-bold text-slate-900">Custos recorrentes por contrato ou bem</h4><p className="mt-1 text-sm text-slate-600">Locações identificadas com descrição explícita e ao menos dois meses com valor positivo. Valores mensais são históricos de lançamentos, não necessariamente mensalidades contratadas ou pagamentos comprovados.</p></div>
    <div className="overflow-x-auto rounded-xl border border-slate-200"><table className={table}><thead className="bg-slate-50"><tr><th className={header}>Contrato / bem</th><th className={header}>Contraparte</th><th className={rightHeader}>Meses</th><th className={rightHeader}>Total lançado</th><th className={rightHeader}>Menor mês</th><th className={rightHeader}>Maior mês</th><th className={rightHeader}>Último valor</th><th className={header}>Histórico</th></tr></thead><tbody className="divide-y divide-slate-100">
     {recurring.map(g=><tr key={g.id} className={selected===g.id?'bg-blue-50':'hover:bg-slate-50'}><td className={cell+' min-w-[230px] font-semibold'}>{g.item}<div className="mt-1 text-xs font-normal text-slate-500">{g.category}{g.reference?' · referência gerencial':''}</div></td><td className={cell}>{g.supplier}</td><td className={number}>{g.months.length}</td><td className={number+' font-bold'}>{money(g.totalCents)}</td><td className={number}>{money(g.minCents)}</td><td className={number}>{money(g.maxCents)}</td><td className={number+' font-semibold'}>{money(g.lastCents)}</td><td className={cell}><button className={button} type="button" onClick={()=>select(g.id)}>{selected===g.id?'Fechar':'Ver meses'}</button></td></tr>)}{!recurring.length&&<tr><td colSpan={8} className="p-8 text-center text-sm text-slate-500">Nenhuma locação recorrente identificada no período pelos dados registrados.</td></tr>}
    </tbody></table></div>
    {selectedRecurring&&<div ref={detailRef} className="scroll-mt-24 rounded-xl border border-blue-200 p-4"><div className="flex flex-wrap justify-between gap-2"><h5 className="font-bold">{selectedRecurring.item} · histórico</h5><button type="button" className={button} onClick={()=>onViewCategory(selectedRecurring.category)}>Ver movimentações da natureza</button></div><div className="my-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{selectedRecurring.months.map(m=><div key={m.month} className="rounded-lg border border-slate-200 p-3"><span className="text-sm text-slate-600">{month(m.month)}</span><strong className="ml-3 text-sm tabular-nums">{money(m.cents)}</strong></div>)}</div><p className="text-sm text-slate-600">Cruze os valores com contrato, utilização, devoluções e prazo. Bens e condições diferentes não constituem comparação de preço equivalente.</p><Evidence title="Lançamentos mensais" movements={selectedRecurring.months.flatMap(m=>m.movements)} all={allEvidence} onToggle={()=>setAllEvidence(v=>!v)}/></div>}
  </>}
  </div>
 </section>;
}

function SupplierRecordsDialog({supplier,group,nature,movements,onDismiss}:{
 supplier:string;group:string;nature:string;movements:PurchaseMovement[];onDismiss:()=>void;
}){
 const dialogRef=useRef<HTMLDialogElement>(null);
 const headingId=useId();
 // Show all registers on opening, including adjustments; a long list scrolls in the dialog.
 const [all,setAll]=useState(true);
 useEffect(()=>{
   const dialog=dialogRef.current;
   if(dialog&&!dialog.open)dialog.showModal();
 },[]);
 const net=movements.reduce((sum,m)=>sum+m.cents,0);
 const positive=movements.filter(m=>m.cents>0);
 const adjustments=movements.filter(m=>m.cents<0);
 return <dialog ref={dialogRef} aria-labelledby={headingId} onClose={onDismiss}
   onClick={event=>{if(event.target===event.currentTarget)dialogRef.current?.close();}}
   className="m-auto w-[calc(100%-2rem)] max-w-6xl max-h-[92vh] overflow-auto rounded-xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/55">
   <div className="flex flex-col">
     <header className="sticky top-0 z-20 flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4 sm:px-6">
       <div className="min-w-0">
         <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Registros da contraparte</p>
         <h3 id={headingId} className="mt-1 break-words text-lg font-bold sm:text-xl">{supplier}</h3>
         <p className="mt-1 text-sm text-slate-600">{nature} · {group}</p>
       </div>
       <button type="button" aria-label="Fechar registros" title="Fechar" className="shrink-0 rounded-lg border border-slate-200 p-2.5 text-slate-600 hover:bg-slate-100" onClick={()=>dialogRef.current?.close()} autoFocus><X className="h-5 w-5"/></button>
     </header>
     <div className="p-5 sm:p-6">
       <div className="grid gap-3 sm:grid-cols-3">
         <Summary label="Gasto líquido" value={money(net)} note="Soma dos registros exibidos"/>
         <Summary label="Lançamentos positivos" value={String(positive.length)} note={money(positive.reduce((sum,m)=>sum+m.cents,0))}/>
         <Summary label="Estornos e ajustes" value={String(adjustments.length)} note={money(adjustments.reduce((sum,m)=>sum+m.cents,0))}/>
       </div>
       {movements.length?<Evidence title="Movimentações da contraparte" movements={movements} all={all} onToggle={()=>setAll(v=>!v)}/>:<p className="mt-5 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">Nenhum registro encontrado no escopo atual.</p>}
     </div>
     <footer className="flex justify-end border-t border-slate-200 px-5 py-3 sm:px-6">
       <button className={button} type="button" onClick={()=>dialogRef.current?.close()}>Fechar</button>
     </footer>
   </div>
 </dialog>;
}

function Summary({label,value,note}:{label:string;value:string;note:string}){
 return <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-sm font-medium text-slate-600">{label}</p><p className="mt-2 break-words text-2xl font-bold tabular-nums text-slate-900">{value}</p><p className="mt-1.5 text-xs leading-relaxed text-slate-500">{note}</p></div>;
}
function Evidence({movements,title,all,onToggle}:{movements:PurchaseMovement[];title:string;all:boolean;onToggle:()=>void}){
 const sorted=[...movements].sort((a,b)=>Math.abs(b.cents)-Math.abs(a.cents)||b.date.localeCompare(a.date));
 return <div className="mt-4"><div className="flex flex-wrap items-center justify-between gap-2"><h6 className="font-semibold text-slate-800">{title} · {movements.length} registros</h6>{movements.length>12&&<button className={button} type="button" onClick={onToggle}>{all?'Mostrar 12 maiores':'Mostrar todos'}</button>}</div><div className="mt-2 max-h-[32rem] overflow-auto rounded-lg border border-slate-200 bg-white"><table className="w-full min-w-[740px] text-left"><thead className="sticky top-0 bg-slate-50"><tr><th className={header}>Data</th><th className={header}>Contraparte / documento</th><th className={header}>Descrição</th><th className={rightHeader}>Quantidade / preço</th><th className={rightHeader}>Valor registrado</th></tr></thead><tbody className="divide-y divide-slate-100">{(all?sorted:sorted.slice(0,12)).map(m=><tr key={m.id}><td className={cell+' whitespace-nowrap'}>{formatDateBR(m.date)}</td><td className={cell}><b>{m.supplier}</b><div className="text-xs text-slate-500">{m.document}</div></td><td className={cell}>{m.description}</td><td className={number}>{m.quantity&&m.unitCents?<>{qty(m.quantity)} {m.unit}<div className="text-xs">{unitMoney(m.unitCents)}</div></>:'—'}</td><td className={number+' font-semibold '+(m.cents<0?'text-emerald-700':'text-slate-900')}>{money(m.cents)}</td></tr>)}</tbody></table></div></div>;
}

