import {advanceEntry,bankPosition,isAdvance} from './advances';
import { annualBudget, inFinancialYear, competenceDate, dueDate } from './financialYear';
import type { Lancamento, Obra } from '../types/construction';
import { obraFromCash, isTaxPassThroughNature, resolveCashCostNature, measurementReceivedAmount, isTaxProvisionEntry, isObsoleteGerPayrollEntry, type CashRow } from './cashProjection';

export interface FiscalMeasurement {
  obra_id: string;
  nf: string;
  valor_liquido: number | null;
  competencia: string | null;
  emissao: string | null;
  vencimento?: string | null;
}

const nfKey = (value: string) => String(value ?? '').replace(/^NF[.\s:-]*/i, '').trim();
const cents = (value: number) => Math.round(Number(value) * 100);

/** A single matching fiscal NF, net amount and credit are required.
 * Preserve originals and never infer a settlement from an estimate. */
export function reconcile(obra:Obra,rows:CashRow[],fiscal:FiscalMeasurement[]) {
  const matched=new Set<string>();
  const documents:string[]=[];
  const credits=rows.filter(r=>Number(r.credito)>0&&!isAdvance(r));
  const mapped=rows.map(r=>{
    if(isAdvance(r)||!(Number(r.credito)>0))return r;
    const key=nfKey(r.documento);
    if(!key || !key.match(/\d/) || credits.filter(c=>nfKey(c.documento)===key).length!==1)return r;
    const manual=obra.lancamentos.filter(e=>e.type==='receita' && nfKey(e.documentNumber)===key);
    if(manual.length!==1 || manual[0].status==='Pago' || manual[0].receivedAmount)return r;
    const e=manual[0];
    const invoices=fiscal.filter(f=>f.obra_id===obra.id && nfKey(f.nf)===key);
    if(invoices.length>1)return r;
    const net=invoices[0]?.valor_liquido??e.expectedNetAmount;
    if(net==null||cents(net)!==cents(r.credito)||r.data_baixa<(invoices[0]?.emissao||e.date))return r;
    matched.add(e.id);
    documents.push(r.documento);
    return {...r,valor_medicao:e.amount,originalDate:e.competenceDate||e.date};
  });
  return {mapped,matched,documents};
}

/** Read-only report projections. Cash uses actual credits and dates of baixa;
 * measured revenue uses the gross measurement and fiscal competence/emission when known. */
export function portfolioFinancialView(obra: Obra, rows: CashRow[], fiscal: FiscalMeasurement[], cashBasis: boolean, year = 'all'): Obra {
  const {mapped,matched,documents}=reconcile(obra,rows,fiscal);
  rows=mapped;
  const cash = obraFromCash(obra, rows);
  cash.bank=bankPosition(cash.lancamentos,year);
  cash.review={
    estimated:obra.lancamentos.filter(e=>e.status==='Pago'&&!e.settlementDate&&inFinancialYear(e.date,year)).length,
    unlinked:rows.filter(r=>!isAdvance(r) && obra.id==='obra-659445b8' && Number(r.credito)>0 && !(Number(r.valor_medicao)>0) && inFinancialYear(r.data_baixa,year))
      .map(r=>({document:r.documento,date:r.data_baixa,amount:Number(r.credito)})),
    reconciled:documents.filter(doc=>rows.some(r=>r.documento===doc&&inFinancialYear(r.data_baixa,year)))
  };
  const byId = new Map(rows.map(row => ['imported-cash:' + row.id + ':credito', row]));
  const fiscalByNf = new Map(fiscal.filter(row => row.obra_id === obra.id).map(row => [nfKey(row.nf), row]));
  const cashIds = new Set(cash.lancamentos.map(entry => entry.id));
  const measurements: Lancamento[] = [
    ...obra.lancamentos.filter(entry => entry.type === 'receita' && !matched.has(entry.id) && (cashIds.has(entry.id) || entry.status !== 'Pago' && !entry.receivedAmount)),
    ...cash.lancamentos.filter(entry => entry.type === 'receita' && !advanceEntry(entry) && byId.has(entry.id) && (obra.id!=='obra-659445b8'||Number(byId.get(entry.id)?.valor_medicao)>0)).map(entry => {
      const row = byId.get(entry.id)!;
      return { ...entry, competenceDate:(row as CashRow & {originalDate?:string}).originalDate, amount: Number(row.valor_medicao ?? entry.amount), receivedAmount: entry.amount };
    }),
  ].map(entry => {
    const invoice = fiscalByNf.get(nfKey(entry.documentNumber));
    const received = measurementReceivedAmount(entry);
    const net = invoice?.valor_liquido == null ? entry.expectedNetAmount ?? entry.amount : Number(invoice.valor_liquido);
    return {
      ...entry,
      date: invoice?.competencia || entry.competenceDate || invoice?.emissao || entry.date,
      receivedAmount: received,
      receivableDate: invoice?.vencimento || entry.dueDate || entry.date,
      expectedNetAmount: net,
      settlementDate: entry.status === 'Pago' || received > 0 ? entry.settlementDate || entry.date : undefined,
      receivableAmount: entry.status === 'Pago' ? 0 : Math.max(0, cents(net) - cents(received)) / 100,
    };
  });
  const pendingCosts = obra.lancamentos.filter(entry => entry.type === 'custo_realizado' && entry.status !== 'Pago' && !isTaxProvisionEntry(entry) && !isObsoleteGerPayrollEntry(obra.id,entry)).map(entry => ({
    ...entry,
    costCategory: resolveCashCostNature(obra, entry.costCategory || obra.costCenters.find(center => center.id === entry.costCenterId)?.category || 'Geral'),
  })).filter(entry => !isTaxPassThroughNature(entry.costCategory));
  const scopedCash = cash.lancamentos.filter(entry => inFinancialYear(entry.type==='custo_previsto' ? competenceDate(entry) : entry.date, year));
  const scopedMeasurements = measurements.filter(entry => inFinancialYear(entry.date,year));
  const scopedPending = pendingCosts.filter(entry=>inFinancialYear(dueDate(entry),year));
  const scopedReceivable = measurements.filter(entry=>entry.status!=='Pago' && (entry.receivableAmount??0)>0 && inFinancialYear(dueDate(entry),year));
  if (cashBasis) return annualBudget({ ...cash, lancamentos:scopedCash, reportingMeasurements: scopedMeasurements, reportingPendingReceipts:scopedReceivable, reportingPendingCosts: scopedPending },year);
  return annualBudget({
    ...obra,
    financialBasis: undefined,
    reportingCashReceipts:scopedCash.filter(e=>e.type==='receita'),
    reportingPendingReceipts:scopedReceivable,
    lancamentos: [...scopedCash.filter(entry => entry.type !== 'receita'), ...pendingCosts.filter(entry=>inFinancialYear(competenceDate(entry),year)), ...scopedMeasurements],
  },year);
}

export function grossMeasured(obra: Obra): number {
  return (obra.reportingMeasurements ?? obra.lancamentos).filter(entry => entry.type === 'receita')
    .reduce((sum, entry) => sum + cents(entry.amount), 0) / 100;
}
