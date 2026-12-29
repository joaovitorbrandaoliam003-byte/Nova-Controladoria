import type { Lancamento, Obra } from '../types/construction';
export const inFinancialYear = (date: string | null | undefined, year: string) => year === 'all' || !!date && date.slice(0,4) === year;
export const cashDate = (entry: Lancamento) => entry.settlementDate || entry.date;
export const dueDate = (entry: Lancamento) => entry.receivableDate || entry.dueDate || entry.date;
export const competenceDate = (entry: Lancamento) => entry.competenceDate || entry.date;
/** Global contract and budget are not annual forecasts. Only dated allocations enter an annual budget. */
export function annualBudget(obra: Obra, year: string): Obra {
  if (year === 'all') return obra;
  return {...obra, reportingYear:year, approvedBudget:undefined, costCenters:obra.costCenters.map(c=>({...c,plannedBudget:0,monthlyTargets:Object.fromEntries(Object.entries(c.monthlyTargets||{}).filter(([month])=>inFinancialYear(month,year)))}))};
}

// A obra mantém o ano de origem mesmo quando há baixas em outro exercício.
export function belongsToYear(view: Obra, year: string) {
  return year === 'all' || inFinancialYear(view.startDate, year) ||
    view.lancamentos.length > 0 || !!view.reportingMeasurements?.length ||
    !!view.reportingPendingReceipts?.length || !!view.reportingPendingCosts?.length ||
    view.costCenters.some(c => Object.keys(c.monthlyTargets ?? {}).some(m => inFinancialYear(m, year)));
}
