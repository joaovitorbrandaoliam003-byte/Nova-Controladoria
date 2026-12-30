import {reserveAmounts} from './encargoReserve';
import {ADVANCE,REPAYMENT,isAdvance} from './advances';
import type {Lancamento,Obra} from '../types/construction';
import type {FinancialRow} from './financialImport';
export type CashRow=FinancialRow & {id:string;obra_id:string};

// The explicit received amount (including zero) takes precedence over the gross measurement.
export function measurementReceivedAmount(entry: Pick<Lancamento, 'amount' | 'receivedAmount' | 'status'>): number {
 return entry.receivedAmount ?? (entry.status === 'Pago' ? entry.amount : 0);
}
export function measurementReceivedTotal(entries: Pick<Lancamento, 'amount' | 'receivedAmount' | 'status'>[]): number {
 return entries.reduce((sum, entry) => sum + Math.round(measurementReceivedAmount(entry) * 100), 0) / 100;
}
const pr2024273CostNatures = new Map([
 ['Materiais de Construção', 'Fornecimento de Materiais'],
]);

export function resolveCashCostNature(obra: Obra, nature: string, sourcePlanCode?: string): string {
 const category = nature.trim();
 if (obra.id==='obra-17b2805f' && (/^fretes? e carretos?$/i.test(category) ||
     (sourcePlanCode?.trim()==='2.01.03.02' && (!category || /^(fretes, transportes e mobilização|geral)$/i.test(category))))) return 'Mobilização';
 if (!/^PR[\s-]*2024[\s-]*273$/i.test(obra.code.trim())) return category;
 const planCode = sourcePlanCode?.trim();
 if (planCode === '2.01.02.03') return 'Vale Transporte';
 if (planCode === '2.01.03.07') return 'Transporte de Pessoal';
 if (/^(ferramentas|ferramental)$/i.test(category)) return 'Ferramentas';
 if (sourcePlanCode?.trim() === '2.01.04.48' || /^insumos?$/i.test(category)) return 'Insumo';
 const isVehicle = sourcePlanCode?.trim() === '2.05.01' || /^ve[ií]culos?( utilit[aá]rios?)?$/i.test(category);
 const target = isVehicle ? 'Veiculo' : /^servi[cç]os?\s*\/\s*terceiros?$/i.test(category)
  ? 'Terceiros'
  : pr2024273CostNatures.get(category);
 if (!target) return category;
 const matches = (name: string) => isVehicle
  ? /^ve[ií]culos?( utilit[aá]rios?)?$/i.test(name.trim())
  : name.trim().toLocaleLowerCase('pt-BR') === target.toLocaleLowerCase('pt-BR');
 return Object.keys(obra.approvedBudget ?? {}).find(matches)
  ?? obra.lancamentos.find(entry => entry.type === 'custo_previsto' && entry.costCategory && matches(entry.costCategory))?.costCategory?.trim()
  ?? obra.costCenters.find(center => matches(center.category))?.category.trim()
  ?? target;
}

export function resolveImportedCostNature(obra: Obra, row: FinancialRow): string {
 if(row.categoria_controladoria===REPAYMENT)return REPAYMENT;
 const linkedItem = row.item_orcamento?.trim();
 if (linkedItem) return linkedItem;
 const nature = row.categoria_controladoria || row.plano_financeiro || 'Geral';
 if (/^PR[\s-]*2024[\s-]*273$/i.test(obra.code.trim()) && row.codigo_plano?.trim() === '2.01.05.07'
     && (!row.categoria_controladoria || /^consum[ií]veis de obra$/i.test(row.categoria_controladoria.trim()))) {
  return 'A classificar';
 }
 return resolveCashCostNature(obra, nature, row.codigo_plano);
}

// Tributos retidos de terceiros são repasses: saem do caixa, mas não são custo da obra.
export function isTaxPassThroughNature(nature: string | null | undefined): boolean {
 return (nature ?? '').trim().toLocaleUpperCase('pt-BR') === 'IMPOSTO RETIDO';
}
export function isTaxPassThroughRow(obra: Obra, row: FinancialRow): boolean {
 return isTaxPassThroughNature(resolveImportedCostNature(obra, row));
}

/** A provisão de encargos é reserva informativa, nunca baixa de caixa. */
export function isTaxProvisionEntry(entry: Pick<Lancamento,'type'|'description'|'documentNumber'|'supplierOrClient'|'status'>): boolean {
 const norm=(v:string)=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
 return entry.type==='custo_realizado' && (entry.status==='Reservado'||norm(entry.supplierOrClient)==='provisaodeimpostos'||norm(entry.documentNumber).startsWith('provimpostos')||norm(entry.description).startsWith('provisaodeimpostos'));
}

/** Lote gerencial indevido do SV05, que não representa recibos ou baixas bancárias. */
export function isObsoleteGerPayrollEntry(obraId:string, entry:Pick<Lancamento,'id'|'type'|'description'|'documentNumber'|'date'|'settlementDate'>):boolean {
 return obraId==='obra-17b2805f' && entry.type==='custo_realizado' && entry.id.startsWith('quit-fpg-') &&
  /^FPG \d{2}\.\d{2}\s*\/\s*[FD]\s*\/\s*GER$/i.test(entry.documentNumber||'') &&
  ['Férias','13º salário'].includes(entry.description) &&
  ['2026-12-16','2026-12-17'].includes(entry.settlementDate||entry.date);
}

// Créditos do extrato entram na data da baixa, com ou sem medição.
export function obraFromCash(obra:Obra,rows:FinancialRow[],includeTaxPassThrough = false):Obra {
 const cents=(n:number)=>Math.round(Number(n)*100);
 const natureOf = (row: FinancialRow) => resolveImportedCostNature(obra, row);
 const entries:Lancamento[]=rows.flatMap((r,i)=>(['credito','debito'] as const).filter(k=>cents(r[k])!==0).map((k):Lancamento=>({
 id:'imported-cash:'+((r as Partial<CashRow>).id??i)+':'+k,costCenterId:k==='debito'?(obra.costCenters.find(c=>c.category===natureOf(r))?.id??obra.costCenters[0]?.id??null):null,
 costCategory:k==='debito'?natureOf(r):isAdvance(r)?ADVANCE:r.categoria_controladoria||r.plano_financeiro||'Geral',type:k==='credito'?'receita':'custo_realizado',date:r.data_baixa,settlementDate:r.data_baixa,dueDate:r.vencimento||undefined,description:k==='credito'&&isAdvance(r)?ADVANCE:r.plano_financeiro,supplierOrClient:r.contraparte||'',documentNumber:r.documento||'',amount:cents(r[k])/100,status:'Pago'
 })));
 // The imported ledger is the source of settled cash for an obra with an import.
 // Never write this reporting projection to the manual ledger.
 const normalize=(s:string)=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const references=new Set<string>(); const settlements=new Set<string>();
 for(const e of [...entries.filter(e=>e.costCategory!==ADVANCE),...rows.filter(r=>!isAdvance(r)&&r.credito_original!=null).map(r=>({type:'receita',amount:Number(r.credito_original),documentNumber:r.documento,date:r.data_baixa,supplierOrClient:r.contraparte}))]){const base=e.type+'|'+cents(e.amount)+'|';const doc=normalize(e.documentNumber), name=normalize(e.supplierOrClient);if(doc)references.add(base+doc);if(name)settlements.add(base+e.date+'|'+name);}
 const manual=obra.lancamentos.filter(l=>{if(isTaxProvisionEntry(l)||isObsoleteGerPayrollEntry(obra.id,l))return false;if(l.type==='custo_previsto')return true;const received=l.type==='receita'?l.receivedAmount:undefined;if(l.status!=='Pago'&&!(received&&received>0))return false;const base=l.type+'|'+cents(received??l.amount)+'|';const doc=normalize(l.documentNumber), name=normalize(l.supplierOrClient);return !(doc&&references.has(base+doc))&&!(name&&settlements.has(base+(l.settlementDate||l.date)+'|'+name));});
 const projectedManual = manual.map(l => {
  if (l.type === 'receita' && l.receivedAmount !== undefined) return {...l, date:l.settlementDate||l.date, amount:l.receivedAmount, status:'Pago' as const};
  if (l.type !== 'custo_realizado') return l.type==='receita'?{...l,date:l.settlementDate||l.date}:l;
  const nature = l.costCategory?.trim() || obra.costCenters.find(c => c.id === l.costCenterId)?.category?.trim() || 'Geral';
  return {...l, date:l.settlementDate||l.date, costCategory:resolveCashCostNature(obra, nature)};
 });
 // Preserve all entries for duplicate reconciliation; remove only cost projection after reconciliation.
 const reconciled = [...projectedManual,...entries];
 return {...obra,financialBasis:'cash',lancamentos:includeTaxPassThrough ? reconciled : reconciled.filter(
  entry => entry.type !== 'custo_realizado' || !isTaxPassThroughNature(entry.costCategory)
 )};
}

/** Read-only display projection: same duplicate reconciliation as every cash indicator. */
export function manualCashRows(obra: Obra, imported: FinancialRow[]): (FinancialRow & {manualId:string; id:string})[] {
 const originals = new Map(obra.lancamentos.map(l => [l.id,l]));
 return obraFromCash(obra, imported, true).lancamentos.filter(l => originals.has(l.id) && l.type === 'custo_realizado' && l.status === 'Pago' && l.amount !== 0).map(l => {
  const nature = resolveCashCostNature(obra,l.costCategory || obra.costCenters.find(c => c.id === l.costCenterId)?.category || 'Geral');
  return {id:'manual:'+l.id,manualId:l.id,data_baixa:l.settlementDate||l.date,vencimento:l.dueDate||null,contraparte:l.supplierOrClient||l.description,titulo_parcela:'',documento:l.documentNumber||'',codigo_plano:'',plano_financeiro:'Lançamento manual',categoria_controladoria:nature,descricao_controladoria:l.description,item_orcamento:nature,credito:0,debito:l.amount,saldo_origem:null,pagina_pdf:null,linha_origem:0};
 });
}

/** Unified ledger presentation; pending amounts never enter cash totals. */
export type MovementRow = FinancialRow & {id?:string;manualId?:string;status?:'Pago'|'Pendente'|'Reservado';pendingAmount?:number;reservedAmount?:number};
export function financialMovementRows(obra:Obra, imported:FinancialRow[]):MovementRow[] {
 const paid = manualCashRows(obra, imported);
 const visible = new Set(paid.map(r=>r.manualId));
 const result:MovementRow[] = imported.map(r=>({...r,status:'Pago'}));
 const norm=(s:string)=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
 for(const entry of obra.lancamentos.filter(l=>l.type==='custo_realizado' && ['Pago','Pendente','Reservado'].includes(l.status) && !isObsoleteGerPayrollEntry(obra.id,l))){
  if(visible.has(entry.id)) continue;
  const provision=isTaxProvisionEntry(entry);
  if(entry.status==='Pago'&&!provision){
   const match=result.find(r=>!r.manualId && Math.round(r.debito*100)===Math.round(entry.amount*100) && ((norm(entry.documentNumber)&&norm(entry.documentNumber)===norm(r.documento))||(norm(entry.supplierOrClient)&&norm(entry.supplierOrClient)===norm(r.contraparte)&&(entry.settlementDate||entry.date)===r.data_baixa)));
   if(match){match.manualId=entry.id;continue;}
   if(entry.amount!==0) continue;
  }
  const nature=resolveCashCostNature(obra,entry.costCategory||obra.costCenters.find(c=>c.id===entry.costCenterId)?.category||'Geral');
  result.push({id:'manual:'+entry.id,manualId:entry.id,status:provision?'Reservado':entry.status==='Pago'?'Pago':'Pendente',...(provision?{reservedAmount:reserveAmounts(entry).remaining/100}:{pendingAmount:entry.status==='Pendente'?entry.amount:undefined}),data_baixa:provision?(entry.competenceDate||entry.date):entry.status==='Pago'?(entry.settlementDate||entry.date):(entry.dueDate||entry.date),vencimento:entry.dueDate||null,contraparte:entry.supplierOrClient||entry.description,titulo_parcela:'',documento:entry.documentNumber||'',codigo_plano:'',plano_financeiro:'Lançamento manual',categoria_controladoria:nature,descricao_controladoria:entry.description,item_orcamento:nature,credito:0,debito:0,saldo_origem:null,pagina_pdf:null,linha_origem:0});
 }
 for (const e of obraFromCash(obra,imported,true).lancamentos) {
   if(e.type!=='receita'||e.id.startsWith('imported-cash:')||!e.amount)continue;
   result.push({id:'manual:'+e.id,manualId:e.id,status:'Pago',data_baixa:e.date,vencimento:e.dueDate||null,
    contraparte:e.supplierOrClient||'',titulo_parcela:'',documento:e.documentNumber||'',codigo_plano:'',
    plano_financeiro:'Recebimento de NF',categoria_controladoria:'Recebimento',descricao_controladoria:e.description,
    credito:e.amount,debito:0,saldo_origem:null,pagina_pdf:null,linha_origem:0});
 }
 return [...result,...paid.map(r=>({...r,status:'Pago' as const}))].sort((a,b)=>a.data_baixa.localeCompare(b.data_baixa));
}

// Recebimentos da PR 2024 273: preservar o crédito efetivo; a medição bruta fica em valor_medicao.
export function paidMeasurementRows(obra: Obra, imported: FinancialRow[]): FinancialRow[] {
  const rows = [...imported];
  const original = new Map(obra.lancamentos.map(l => [l.id,l]));
  for (const e of obraFromCash(obra, imported).lancamentos) {
    const m = original.get(e.id);
    if (!m || m.type !== 'receita' || e.amount === 0) continue;
    rows.push({data_baixa:m.settlementDate||m.date, vencimento:m.dueDate||null, contraparte:m.supplierOrClient || m.description,
      titulo_parcela:'', documento:m.documentNumber || '', codigo_plano:'', plano_financeiro:'Medição paga',
      credito:e.amount, valor_medicao:m.amount, debito:0, saldo_origem:null, pagina_pdf:null, linha_origem:0});
  }
  return rows;
}
