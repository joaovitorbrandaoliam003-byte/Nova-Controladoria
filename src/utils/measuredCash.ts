import type { ExpenseReportFilter, Obra } from '../types/construction';
import { enumerateMonthKeys } from './finance';

export function receiptShare(spent: number, receipts: number) {
  return receipts > 0 ? (100 * spent / receipts).toLocaleString('pt-BR', {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  }) + '%' : '—';
}

// Input is the reconciled cash view. Its dates are settlement dates and amounts are net.
export function measuredCash(obra: Obra, filter: ExpenseReportFilter = {}) {
  if (obra.contractMode !== 'variable' || obra.financialBasis !== 'cash' ||
      (filter.obraId && filter.obraId !== 'todas' && filter.obraId !== obra.id) ||
      (filter.status && !['todos','Pago'].includes(filter.status)) ||
      filter.entryType === 'custo_previsto') return null;
  const months = new Map<string,{received:number;spent:number}>();
  const groups = new Map<string,{name:string;spent:number;monthly:Map<string,number>}>();
  let received = 0, spent = 0;
  for (const entry of obra.lancamentos) {
    if (entry.status !== 'Pago' || entry.type === 'custo_previsto') continue;
    const key = entry.date.slice(0,7);
    if ((filter.monthFrom && key < filter.monthFrom) || (filter.monthTo && key > filter.monthTo)) continue;
    const cents = Math.round(entry.amount * 100);
    const month = months.get(key) ?? {received:0,spent:0};
    months.set(key,month);
    if (entry.type === 'receita') {
      month.received += cents;
      received += cents;
      continue;
    }
    const name = entry.costCategory?.trim() || obra.costCenters.find(c=>c.id===entry.costCenterId)?.category || 'Geral';
    if (filter.category && filter.category !== 'todas' && filter.category !== name) continue;
    const group = groups.get(name) ?? {name,spent:0,monthly:new Map<string,number>()};
    group.monthly.set(key,(group.monthly.get(key) ?? 0) + cents);
    group.spent += cents;
    groups.set(name,group);
    month.spent += cents;
    spent += cents;
  }
  const dates = [...months.keys()].sort();
  if (!dates.length) return null;
  const keys = [...new Set([...enumerateMonthKeys(dates[0],dates[dates.length-1]), ...dates])].sort();
  const series = keys.map(key=>({key,...(months.get(key) ?? {spent:0,received:0})}));
  const rows = [...groups.values()].sort((a,b)=>b.spent-a.spent || a.name.localeCompare(b.name,'pt-BR'));
  return {received,spent,series,rows};
}
