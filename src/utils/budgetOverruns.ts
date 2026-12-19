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
