import type { Lancamento, Obra } from '../types/construction';
import { obraFromCash, isTaxPassThroughNature, resolveCashCostNature, measurementReceivedAmount, type CashRow } from './cashProjection';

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

/** Read-only report projections. Cash uses actual credits and dates of baixa;
 * measured revenue uses the gross measurement and fiscal competence/emission when known. */
export function portfolioFinancialView(obra: Obra, rows: CashRow[], fiscal: FiscalMeasurement[], cashBasis: boolean): Obra {
  const cash = obraFromCash(obra, rows);
  const byId = new Map(rows.map(row => ['imported-cash:' + row.id + ':credito', row]));
  const fiscalByNf = new Map(fiscal.filter(row => row.obra_id === obra.id).map(row => [nfKey(row.nf), row]));
  const cashIds = new Set(cash.lancamentos.map(entry => entry.id));
  const measurements: Lancamento[] = [
    ...obra.lancamentos.filter(entry => entry.type === 'receita' && (cashIds.has(entry.id) || entry.status !== 'Pago' && !entry.receivedAmount)),
    ...cash.lancamentos.filter(entry => entry.type === 'receita' && byId.has(entry.id)).map(entry => {
      const row = byId.get(entry.id)!;
      return { ...entry, amount: Number(row.valor_medicao ?? entry.amount), receivedAmount: entry.amount };
    }),
  ].map(entry => {
    const invoice = fiscalByNf.get(nfKey(entry.documentNumber));
    const received = measurementReceivedAmount(entry);
    const net = invoice?.valor_liquido == null ? entry.amount : Number(invoice.valor_liquido);
    return {
      ...entry,
      date: invoice?.competencia || invoice?.emissao || entry.date,
      receivedAmount: received,
      receivableDate: invoice?.vencimento || entry.date,
      receivableAmount: entry.status === 'Pago' ? 0 : Math.max(0, cents(net) - cents(received)) / 100,
    };
  });
  const pendingCosts = obra.lancamentos.filter(entry => entry.type === 'custo_realizado' && entry.status !== 'Pago').map(entry => ({
    ...entry,
    costCategory: resolveCashCostNature(obra, entry.costCategory || obra.costCenters.find(center => center.id === entry.costCenterId)?.category || 'Geral'),
  })).filter(entry => !isTaxPassThroughNature(entry.costCategory));
  if (cashBasis) return { ...cash, reportingMeasurements: measurements, reportingPendingCosts: pendingCosts };
  return {
    ...obra,
    financialBasis: undefined,
    lancamentos: [...cash.lancamentos.filter(entry => entry.type !== 'receita'), ...pendingCosts, ...measurements],
  };
}

export function grossMeasured(obra: Obra): number {
  return (obra.reportingMeasurements ?? obra.lancamentos).filter(entry => entry.type === 'receita')
    .reduce((sum, entry) => sum + cents(entry.amount), 0) / 100;
}
