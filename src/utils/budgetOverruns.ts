/** Reporting only: values are cents from the currently visible budget. */
export interface BudgetOverrunInput {
  id: string;
  description: string;
  nature: string;
  plannedCents: number;
  spentCents: number;
}

export interface BudgetOverrunRow extends BudgetOverrunInput {
  excessCents: number;
  excessPercent: number | null;
}

export interface BudgetOverrunSummary {
  rows: BudgetOverrunRow[];
  plannedCents: number;
  spentCents: number;
  excessCents: number;
  excessPercent: number | null;
}

export function computeBudgetOverruns(items: BudgetOverrunInput[]): BudgetOverrunSummary {
  const rows = items
    .filter(item => item.spentCents > item.plannedCents && item.spentCents > 0)
    .map(item => {
      const excessCents = item.spentCents - item.plannedCents;
      return {
        ...item, excessCents,
        excessPercent: item.plannedCents > 0 ? excessCents / item.plannedCents * 100 : null,
      };
    })
    .sort((a, b) => b.excessCents - a.excessCents || a.description.localeCompare(b.description, 'pt-BR'));
  const totals = rows.reduce((sum, row) => ({
    plannedCents: sum.plannedCents + row.plannedCents,
    spentCents: sum.spentCents + row.spentCents,
    excessCents: sum.excessCents + row.excessCents,
  }), { plannedCents: 0, spentCents: 0, excessCents: 0 });
  return {
    rows, ...totals,
    excessPercent: totals.plannedCents > 0 ? totals.excessCents / totals.plannedCents * 100 : null,
  };
}

export function formatOverrunPercent(value: number): string {
  return value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
}

/** PDF-only supplement for a nature that has expenses but no corresponding budget line.
 * Does not create budget entries or alter any financial movement.
 */
export function unbudgetedReportRows(
  entries: readonly import('../types/construction').Lancamento[],
  allBudgetEntries: readonly import('../types/construction').Lancamento[],
  centers: ReadonlyMap<string, import('../types/construction').CentroCusto>,
  targetNature: string | undefined,
  search = '',
) {
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
  const categoryOf = (entry: import('../types/construction').Lancamento) =>
    entry.costCategory?.trim() || (entry.costCenterId ? centers.get(entry.costCenterId)?.category?.trim() : '') || 'Geral';
  const key = (entry: import('../types/construction').Lancamento) => JSON.stringify([entry.costCenterId, categoryOf(entry)]);
  const plannedKeys = new Set(allBudgetEntries.filter(entry => entry.type === 'custo_previsto').map(key));
  const result = new Map<string, BudgetOverrunInput & { centerId: string | null; count: number }>();
  const q = normalize(search);
  for (const entry of entries) {
    const nature = categoryOf(entry);
    if (entry.type !== 'custo_realizado' || entry.status !== 'Pago') continue;
    if (targetNature && normalize(nature) !== normalize(targetNature)) continue;
    if (q && !normalize(nature + ' gasto sem orçamento').includes(q)) continue;
    const groupKey = key(entry);
    if (plannedKeys.has(groupKey)) continue;
    const group = result.get(groupKey) ?? {
      id: 'pdf-unbudgeted:' + groupKey, description: nature, nature,
      centerId: entry.costCenterId, count: 0, plannedCents: 0, spentCents: 0,
    };
    group.spentCents += Math.round(entry.amount * 100);
    group.count += 1;
    result.set(groupKey, group);
  }
  return Array.from(result.values()).filter(row => row.spentCents !== 0)
    .sort((a,b) => a.nature.localeCompare(b.nature,'pt-BR'));
}
