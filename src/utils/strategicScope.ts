import type { Obra } from '../types/construction';
import { computeCategoryBreakdown, withApprovedBudget } from './finance';
import { ALL_CENTERS, reportCenter } from './strategicMetrics';
export function budgetForCenter(obra:Obra, center:string) {
  if(center===ALL_CENTERS) return computeCategoryBreakdown([obra]);
  // Keep approved budget as one work-wide adjustment before filtering.
  const approved=withApprovedBudget(obra);
  return computeCategoryBreakdown([{...approved,costCenters:approved.costCenters.filter(c=>c.id===center),lancamentos:approved.lancamentos.filter(e=>reportCenter(obra,e)===center)}]);
}
